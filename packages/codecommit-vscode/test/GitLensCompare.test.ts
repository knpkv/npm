import { assert, describe, it } from "@effect/vitest"
import { AwsProfileName, PullRequestId, RepositoryName } from "@knpkv/codecommit-core/Domain.js"
import { CodeCommitCommitId } from "@knpkv/codecommit-core/ReadClient.js"
import { Effect, Option, Ref } from "effect"

import {
  GITLENS_COMPARE_COMMAND,
  type GitLensCompareArgs,
  GitLensCompareResult,
  GitLensHost,
  openGitLensCompare,
  remoteTrackingName
} from "../src/GitLensCompare.js"
import { ReviewCheckout } from "../src/ReviewCheckout.js"
import { ReviewMetadata } from "../src/ReviewMetadata.js"
import { checkout, region } from "./fixtures.js"

const checkoutPath = "/review/111111111111/eu-west-1/payments-api/pr-42"

const metadata = new ReviewMetadata({
  profile: AwsProfileName.make("team-a.reviewer"),
  region,
  accountId: "111111111111",
  repositoryName: RepositoryName.make("payments-api"),
  pullRequestId: PullRequestId.make("42"),
  title: "Review in code-server",
  sourceReference: "refs/heads/feature/review",
  sourceCommit: CodeCommitCommitId.make("head-commit-42"),
  baseCommit: CodeCommitCommitId.make("merge-base-42"),
  destinationReference: "refs/heads/main"
})

/** A GitLens host that records each compare call; `installed` says whether GitLens is there. */
const recordingHost = (installed: boolean) =>
  Effect.map(Ref.make<ReadonlyArray<GitLensCompareArgs>>([]), (calls) => ({
    calls,
    host: GitLensHost.of({
      installed: Effect.succeed(installed),
      compare: (args) => Ref.update(calls, (earlier) => [...earlier, args])
    })
  }))

/** Compare with the clone holding `commits`; `refs` maps the ref names the clone resolves. */
const compare = (
  host: GitLensHost["Service"],
  commits: ReadonlySet<string>,
  refs: ReadonlyMap<string, string> = new Map(),
  review: ReviewMetadata = metadata
) =>
  openGitLensCompare({ checkoutPath, metadata: review }).pipe(
    Effect.provideService(GitLensHost, host),
    Effect.provideService(
      ReviewCheckout,
      checkout({
        hasCommit: (_path, commit) => Effect.succeed(commits.has(commit)),
        resolveCommit: (_path, ref) => Effect.succeed(Option.fromUndefinedOr(refs.get(ref)))
      })
    )
  )

const bothCommits = new Set(["merge-base-42", "head-commit-42"])

describe("openGitLensCompare", () => {
  it("names GitLens 19.8.0's compare command", () => {
    assert.strictEqual(GITLENS_COMPARE_COMMAND, "gitlens.compareWith")
  })

  it("names a branch reference by its remote-tracking branch, and nothing else", () => {
    assert.deepStrictEqual(remoteTrackingName("refs/heads/main"), Option.some("origin/main"))
    assert.deepStrictEqual(remoteTrackingName("refs/heads/release/2.0"), Option.some("origin/release/2.0"))
    assert.deepStrictEqual(remoteTrackingName("refs/heads/"), Option.none())
    assert.deepStrictEqual(remoteTrackingName("refs/tags/v1"), Option.none())
  })

  it.effect("names the merge base origin/main while origin/main still points at it", () =>
    Effect.gen(function*() {
      const { calls, host } = yield* recordingHost(true)
      const result = yield* compare(host, bothCommits, new Map([["origin/main", "merge-base-42"]]))
      const expected = { repoPath: checkoutPath, ref1: "head-commit-42", ref2: "origin/main" }
      const recorded = yield* Ref.get(calls)

      assert.deepStrictEqual(recorded, [expected])
      assert.deepStrictEqual(result, GitLensCompareResult.Opened({ args: expected }))
    }))

  it.effect("keeps the merge base's SHA when a record has no destination reference", () =>
    Effect.gen(function*() {
      const { calls, host } = yield* recordingHost(true)
      const { destinationReference: _dropped, ...older } = metadata
      yield* compare(host, bothCommits, new Map([["origin/main", "merge-base-42"]]), new ReviewMetadata(older))
      const recorded = yield* Ref.get(calls)

      assert.deepStrictEqual(recorded.map((args) => args.ref2), ["merge-base-42"])
    }))

  it.effect("compares the PR head with the merge base's SHA once origin/main has moved on", () =>
    Effect.gen(function*() {
      const { calls, host } = yield* recordingHost(true)
      const result = yield* compare(host, bothCommits, new Map([["origin/main", "destination-tip-43"]]))
      const expected = { repoPath: checkoutPath, ref1: "head-commit-42", ref2: "merge-base-42" }
      const recorded = yield* Ref.get(calls)

      assert.deepStrictEqual(recorded, [expected])
      assert.deepStrictEqual(result, GitLensCompareResult.Opened({ args: expected }))
    }))

  it.effect("skips with NotInstalled and calls nothing when GitLens is missing", () =>
    Effect.gen(function*() {
      const { calls, host } = yield* recordingHost(false)
      const result = yield* compare(host, bothCommits)
      const recorded = yield* Ref.get(calls)

      assert.deepStrictEqual(recorded, [])
      assert.deepStrictEqual(result, GitLensCompareResult.NotInstalled())
    }))

  it.effect("skips with CommitMissing when the clone lacks the merge base", () =>
    Effect.gen(function*() {
      const { calls, host } = yield* recordingHost(true)
      const result = yield* compare(host, new Set(["head-commit-42"]))
      const recorded = yield* Ref.get(calls)

      assert.deepStrictEqual(recorded, [])
      assert.deepStrictEqual(result, GitLensCompareResult.CommitMissing({ commit: "merge-base-42" }))
    }))
})
