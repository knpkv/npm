import { NodeServices } from "@effect/platform-node"
import { assert, it } from "@effect/vitest"
import { AwsProfileName, PullRequestId, RepositoryName } from "@knpkv/codecommit-core/Domain.js"
import { GitCheckoutDirtyError, GitCheckoutHeadMismatchError } from "@knpkv/codecommit-core/ProfileGitCheckout.js"
import { CodeCommitCommitId } from "@knpkv/codecommit-core/ReadClient.js"
import {
  type CodeCommitReviewAction,
  CodeCommitReviewClient,
  CodeCommitReviewProvider
} from "@knpkv/codecommit-core/ReviewClient.js"
import { Array, Effect, Layer, Ref, Result } from "effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"

import {
  type ApprovalChange,
  ApprovalConsent,
  ApprovalDeclinedError,
  changeApproval,
  NotAReviewCheckoutError,
  ReviewedHeadChangedError
} from "../src/Approval.js"
import { type CheckoutState, ReviewCheckout } from "../src/ReviewCheckout.js"
import { ReviewMetadata, writeReviewMetadata } from "../src/ReviewMetadata.js"
import { checkout, clientLayer, provider, rawPullRequest, region, unused } from "./fixtures.js"

type ApprovalAction = Extract<CodeCommitReviewAction, { readonly _tag: "approve" | "revoke-approval" }>

const metadata = new ReviewMetadata({
  profile: AwsProfileName.make("team-a.reviewer"),
  region,
  accountId: "111111111111",
  repositoryName: RepositoryName.make("payments-api"),
  pullRequestId: PullRequestId.make("42"),
  title: "Review in code-server",
  sourceReference: "refs/heads/feature/review",
  sourceCommit: CodeCommitCommitId.make("head-commit-42"),
  baseCommit: CodeCommitCommitId.make("merge-base-42")
})

/** PR 42 as CodeCommit shows it now: at the reviewed head, or after the author pushed `head-commit-43`. */
const currentPullRequest = ({ pushedSince }: { readonly pushedSince: boolean }) => {
  const raw = rawPullRequest({ mergeBase: "merge-base-42" })
  if (!pushedSince) return raw
  return {
    pullRequest: {
      ...raw.pullRequest,
      revisionId: "revision-43",
      pullRequestTargets: raw.pullRequest.pullRequestTargets.map((target) => ({
        ...target,
        sourceCommit: "head-commit-43"
      }))
    }
  }
}

const agrees = ApprovalConsent.of({ confirm: () => Effect.void })
const declines = ApprovalConsent.of({
  confirm: ({ change, metadata: asked }) =>
    Effect.fail(new ApprovalDeclinedError({ change, pullRequestId: asked.pullRequestId }))
})

/**
 * Runs one approval change against a temp checkout, with CodeCommit's reads and mutations faked.
 * Returns the outcome, what the approval provider was sent and how often the PR was read.
 */
const changeIn = Effect.fn("changeIn")(function*(
  {
    change,
    consent = agrees,
    gitState = { head: metadata.sourceCommit, changedPaths: [] },
    pushedSince = false,
    shownCommit = metadata.sourceCommit,
    withRecord = true
  }: {
    readonly change: ApprovalChange
    readonly consent?: ApprovalConsent["Service"]
    /** What git reports for the checkout: its HEAD and tracked files with local changes. */
    readonly gitState?: CheckoutState
    readonly pushedSince?: boolean
    readonly shownCommit?: string
    readonly withRecord?: boolean
  }
) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const checkoutPath = yield* fs.makeTempDirectoryScoped({ prefix: "codecommit-approval-" })
  if (withRecord) {
    yield* fs.makeDirectory(path.join(checkoutPath, ".git"))
    yield* writeReviewMetadata({ checkoutPath, metadata })
  }
  const sent = yield* Ref.make<ReadonlyArray<ApprovalAction>>([])
  const reads = yield* Ref.make(0)
  const readProvider = provider({
    getPullRequest: () => Ref.update(reads, (n) => n + 1).pipe(Effect.as(currentPullRequest({ pushedSince })))
  })
  const reviewProvider = CodeCommitReviewProvider.of({
    postComment: unused("postComment"),
    updateComment: unused("updateComment"),
    postReply: unused("postReply"),
    updateApprovalState: (action) => Ref.update(sent, Array.append(action)).pipe(Effect.as({})),
    mergePullRequest: unused("mergePullRequest"),
    getApprovalStates: unused("getApprovalStates"),
    getCommentsPage: unused("getCommentsPage")
  })
  const read = clientLayer(readProvider)
  const review = CodeCommitReviewClient.layer.pipe(
    Layer.provide(read),
    Layer.provide(Layer.succeed(CodeCommitReviewProvider, reviewProvider))
  )
  const services = yield* Layer.build(Layer.mergeAll(
    read,
    review,
    Layer.succeed(ApprovalConsent, consent),
    Layer.succeed(ReviewCheckout, checkout({ state: () => Effect.succeed(gitState) }))
  ))
  const result = yield* changeApproval({ checkoutPath, change, shownCommit }).pipe(
    Effect.provideContext(services),
    Effect.result
  )
  return { checkoutPath, result, sent: yield* Ref.get(sent), reads: yield* Ref.get(reads) }
})

it.layer(NodeServices.layer)("changeApproval", (it) => {
  it.effect("approves the revision at the head the checkout was cloned at", () =>
    Effect.gen(function*() {
      const { result, sent } = yield* changeIn({ change: "approve" })

      assert.deepStrictEqual(result, Result.succeed("Pull request revision approved"))
      assert.deepStrictEqual(sent, [{
        _tag: "approve",
        target: {
          account: { profile: metadata.profile, region },
          repositoryName: metadata.repositoryName,
          pullRequestId: metadata.pullRequestId,
          revisionId: "revision-42",
          sourceCommit: metadata.sourceCommit,
          destinationCommit: CodeCommitCommitId.make("destination-commit-42"),
          destinationReference: "refs/heads/main"
        }
      }])
    }))

  it.effect("revokes with the same exact target", () =>
    Effect.gen(function*() {
      const { result, sent } = yield* changeIn({ change: "revoke-approval" })

      assert.deepStrictEqual(result, Result.succeed("Pull request approval revoked"))
      assert.deepStrictEqual(sent.map((action) => [action._tag, action.target.sourceCommit]), [
        ["revoke-approval", "head-commit-42"]
      ])
    }))

  it.effect("approves nothing when the author pushed after the checkout", () =>
    Effect.gen(function*() {
      const { result, sent } = yield* changeIn({ change: "approve", pushedSince: true })

      assert.isTrue(Result.isFailure(result))
      if (Result.isFailure(result)) {
        assert.strictEqual(result.failure._tag, "CodeCommitReviewConflictError")
        if (result.failure._tag === "CodeCommitReviewConflictError") {
          assert.strictEqual(result.failure.reason, "source-commit-changed")
        }
      }
      assert.deepStrictEqual(sent, [])
    }))

  /**
   * Another open of the same PR moved the shared checkout to a newer head after this window listed its
   * files: the window must not approve a head it never showed, and must not even ask.
   */
  it.effect("refuses, before asking, when the checkout moved past the head the view showed", () =>
    Effect.gen(function*() {
      const { reads, result, sent } = yield* changeIn({
        change: "approve",
        consent: declines,
        shownCommit: "head-commit-41"
      })

      assert.deepStrictEqual(
        result,
        Result.fail(
          new ReviewedHeadChangedError({
            pullRequestId: "42",
            shownCommit: "head-commit-41",
            checkoutCommit: "head-commit-42"
          })
        )
      )
      assert.strictEqual(reads, 0)
      assert.deepStrictEqual(sent, [])
    }))

  /**
   * The diff's right side is the working file: a checkout moved off the recorded head, or with an
   * edited tracked file, showed something other than the PR. `declines` proves the person is not asked.
   */
  it.effect("refuses, before asking, when git's HEAD is not the recorded head", () =>
    Effect.gen(function*() {
      const { checkoutPath, reads, result, sent } = yield* changeIn({
        change: "approve",
        consent: declines,
        gitState: { head: "local-commit-1", changedPaths: [] }
      })

      assert.deepStrictEqual(
        result,
        Result.fail(
          new GitCheckoutHeadMismatchError({ path: checkoutPath, expected: "head-commit-42", actual: "local-commit-1" })
        )
      )
      assert.strictEqual(reads, 0)
      assert.deepStrictEqual(sent, [])
    }))

  it.effect("refuses, before asking, when a tracked file has local changes", () =>
    Effect.gen(function*() {
      const { checkoutPath, reads, result, sent } = yield* changeIn({
        change: "revoke-approval",
        consent: declines,
        gitState: { head: "head-commit-42", changedPaths: ["src/a.ts"] }
      })

      assert.deepStrictEqual(
        result,
        Result.fail(new GitCheckoutDirtyError({ path: checkoutPath, changedPaths: ["src/a.ts"] }))
      )
      assert.strictEqual(reads, 0)
      assert.deepStrictEqual(sent, [])
    }))

  it.effect("asks first, and neither reads nor approves when the person declines", () =>
    Effect.gen(function*() {
      const { reads, result, sent } = yield* changeIn({ change: "approve", consent: declines })

      assert.deepStrictEqual(
        result,
        Result.fail(new ApprovalDeclinedError({ change: "approve", pullRequestId: "42" }))
      )
      assert.strictEqual(reads, 0)
      assert.deepStrictEqual(sent, [])
    }))

  it.effect("refuses a folder that is not a review checkout", () =>
    Effect.gen(function*() {
      const { result, sent } = yield* changeIn({ change: "approve", withRecord: false })

      assert.isTrue(Result.isFailure(result))
      if (Result.isFailure(result)) assert.instanceOf(result.failure, NotAReviewCheckoutError)
      assert.deepStrictEqual(sent, [])
    }))
})
