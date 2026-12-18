import { assert, describe, it } from "@effect/vitest"
import { AwsProfileName, PullRequestId, RepositoryName } from "@knpkv/codecommit-core/Domain.js"
import { CodeCommitCommitId } from "@knpkv/codecommit-core/ReadClient.js"
import { Effect, Ref } from "effect"

import {
  GITLENS_COMPARE_COMMAND,
  type GitLensCompareArgs,
  GitLensCompareResult,
  GitLensHost,
  openGitLensCompare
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
  baseCommit: CodeCommitCommitId.make("merge-base-42")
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

const compare = (host: GitLensHost["Service"], commits: ReadonlySet<string>) =>
  openGitLensCompare({ checkoutPath, metadata }).pipe(
    Effect.provideService(GitLensHost, host),
    Effect.provideService(
      ReviewCheckout,
      checkout({ hasCommit: (_path, commit) => Effect.succeed(commits.has(commit)) })
    )
  )

const bothCommits = new Set(["merge-base-42", "head-commit-42"])

describe("openGitLensCompare", () => {
  it("names GitLens 19.8.0's compare command", () => {
    assert.strictEqual(GITLENS_COMPARE_COMMAND, "gitlens.compareWith")
  })

  it.effect("compares the PR head with the merge base, not the destination tip", () =>
    Effect.gen(function*() {
      const { calls, host } = yield* recordingHost(true)
      const result = yield* compare(host, bothCommits)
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
