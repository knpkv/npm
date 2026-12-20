/**
 * Turn a CodeCommit console URL into a local checkout at the pull request's head, with the record
 * the reopened window needs to show the pull request's changes.
 *
 * The URL names region, repository and id but not the account, so every enabled account in that
 * region is asked; when several hold a match, the person picks.
 */
import { CodeCommitPullRequestUrl } from "@knpkv/codecommit-core/Domain.js"
import { codeCommitCloneUrl } from "@knpkv/codecommit-core/ProfileGitCheckout.js"
import {
  type CodeCommitPullRequestRevision,
  type CodeCommitReadAccount,
  CodeCommitReadClient,
  PullRequestAccountResolution,
  type PullRequestAccountUnreachable,
  resolvePullRequestAccount
} from "@knpkv/codecommit-core/ReadClient.js"
import { Effect, Option, Schema } from "effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"

import { AccountPicker } from "./AccountPicker.js"
import { withCheckoutLock } from "./CheckoutLock.js"
import { OpenConsent } from "./OpenConsent.js"
import { branchOfReference, ReviewCheckout, type ReviewCheckoutService } from "./ReviewCheckout.js"
import { reviewCheckoutPath, ReviewMetadata, writeReviewMetadata } from "./ReviewMetadata.js"

/** The text is not a CodeCommit console pull request URL. */
export class InvalidPullRequestUrlError extends Schema.TaggedError<InvalidPullRequestUrlError>()(
  "InvalidPullRequestUrlError",
  { url: Schema.String }
) {}

/**
 * CodeCommit reported no merge base. The diff would have to guess its left side, and a guess against
 * the destination tip shows changes the pull request did not make, so the open stops instead.
 */
export class MergeBaseMissingError extends Schema.TaggedError<MergeBaseMissingError>()(
  "MergeBaseMissingError",
  { repositoryName: Schema.String, pullRequestId: Schema.String }
) {}

/** What {@link openPullRequest} needs: the URL, the accounts to ask, and where checkouts live. */
export interface OpenPullRequestInput {
  readonly url: string
  readonly candidates: ReadonlyArray<CodeCommitReadAccount>
  readonly reviewRoot: string
}

/** A checkout ready to open as the window's folder. */
export interface OpenedPullRequest {
  readonly checkoutPath: string
  readonly metadata: ReviewMetadata
  readonly cloned: boolean
  /** The branch `origin/HEAD` now names; none when the destination is no branch or git refused. */
  readonly originHead: Option.Option<string>
  /** Accounts that could not be asked; a match there was not ruled out. */
  readonly unreachable: ReadonlyArray<PullRequestAccountUnreachable>
}

const OWNER_ONLY = 0o700

/**
 * Points the clone's `origin/HEAD` at the pull request's destination branch, so tools that compare
 * against the default branch, such as GitLens, use the destination rather than the remote's default.
 * Optional: git refusing or failing to start leaves `origin/HEAD` as it was and the open goes on.
 */
const pointOriginHeadAtDestination = (
  checkout: ReviewCheckoutService,
  checkoutPath: string,
  metadata: ReviewMetadata
) =>
  Option.match(Option.flatMap(Option.fromUndefinedOr(metadata.destinationReference), branchOfReference), {
    onNone: () => Effect.succeed(Option.none<string>()),
    onSome: (branch) =>
      checkout.pointOriginHead(checkoutPath, branch).pipe(
        Effect.catchTag("GitSpawnError", () => Effect.succeed(false)),
        Effect.map((pointed) => (pointed ? Option.some(branch) : Option.none()))
      )
  })

const mergeBaseOf = (pullRequest: CodeCommitPullRequestRevision) =>
  pullRequest.mergeBase === null
    ? Effect.fail(
      new MergeBaseMissingError({
        repositoryName: pullRequest.repositoryName,
        pullRequestId: pullRequest.pullRequestId
      })
    )
    : Effect.succeed(pullRequest.mergeBase)

/**
 * Whether any account already holds a review clone of this pull request, read from disk alone: the
 * account is not known before the AWS reads the person has not agreed to yet.
 */
const anyCheckoutOf = Effect.fnUntraced(function*(
  reviewRoot: string,
  pullRequest: { readonly region: string; readonly repositoryName: string; readonly pullRequestId: string }
) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  if (!(yield* fs.exists(reviewRoot))) return false
  const accounts = yield* fs.readDirectory(reviewRoot)
  const found = yield* Effect.forEach(
    accounts,
    (accountId) => fs.exists(reviewCheckoutPath(path, { reviewRoot, accountId, ...pullRequest }))
  )
  return found.includes(true)
})

/**
 * Decode the URL, ask the person, find the account, then clone at the head and record the review
 * while holding the checkout's lock. Nothing reads AWS before the person agrees.
 */
export const openPullRequest = Effect.fn("openPullRequest")(function*(input: OpenPullRequestInput) {
  const client = yield* CodeCommitReadClient
  const picker = yield* AccountPicker
  const consent = yield* OpenConsent
  const checkout = yield* ReviewCheckout
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path

  // Pasted URLs often carry a trailing newline or space.
  const locator = yield* Schema.decodeEffect(CodeCommitPullRequestUrl)(input.url.trim()).pipe(
    Effect.mapError(() => new InvalidPullRequestUrlError({ url: input.url }))
  )
  const named = {
    repositoryName: locator.repositoryName,
    pullRequestId: locator.pullRequestId,
    region: locator.region
  }
  const existing = yield* anyCheckoutOf(input.reviewRoot, named)
  yield* consent.confirm({ ...named, checkout: existing ? "existing" : "new" })

  const resolution = yield* resolvePullRequestAccount(locator, input.candidates)
  const match = yield* PullRequestAccountResolution.$match(resolution, {
    Found: (found) => Effect.succeed(found.match),
    Ambiguous: (ambiguous) => picker.pick(ambiguous.matches)
  })
  const { account, pullRequest } = match
  const baseCommit = yield* mergeBaseOf(pullRequest)
  const identity = yield* client.discoverAccount(account)

  const checkoutPath = reviewCheckoutPath(path, {
    reviewRoot: input.reviewRoot,
    accountId: identity.accountId,
    region: account.region,
    repositoryName: locator.repositoryName,
    pullRequestId: locator.pullRequestId
  })
  // The clone found on disk may belong to another account than the one holding the pull request;
  // then the open clones after all, and the person was told it would not.
  if (existing && !(yield* fs.exists(checkoutPath))) {
    yield* consent.confirm({ ...named, checkout: "new" })
  }

  const metadata = new ReviewMetadata({
    profile: account.profile,
    region: account.region,
    accountId: identity.accountId,
    repositoryName: pullRequest.repositoryName,
    pullRequestId: pullRequest.pullRequestId,
    title: pullRequest.title,
    sourceReference: pullRequest.sourceReference,
    sourceCommit: pullRequest.sourceCommit,
    baseCommit,
    destinationReference: pullRequest.destinationReference
  })
  yield* fs.makeDirectory(input.reviewRoot, { recursive: true, mode: OWNER_ONLY })
  const { cloned, originHead } = yield* withCheckoutLock(
    checkoutPath,
    Effect.gen(function*() {
      const placed = yield* checkout.ensure({
        account,
        remote: codeCommitCloneUrl(locator),
        path: checkoutPath,
        sourceReference: pullRequest.sourceReference,
        sourceCommit: pullRequest.sourceCommit
      })
      yield* writeReviewMetadata({ checkoutPath, metadata })
      const originHead = yield* pointOriginHeadAtDestination(checkout, checkoutPath, metadata)
      return { cloned: placed.cloned, originHead }
    })
  )

  return {
    checkoutPath,
    metadata,
    cloned,
    originHead,
    unreachable: resolution.unreachable
  } satisfies OpenedPullRequest
})
