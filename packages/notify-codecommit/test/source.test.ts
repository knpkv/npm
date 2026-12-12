/**
 * The source against scripted read clients: a merged pull request that left the open list is still read
 * through the recall and its merge told, until a day after it closed; an expired session is `auth` with
 * the login command.
 */
import { describe, expect, it } from "@effect/vitest"
import { AwsCredentialError } from "@knpkv/codecommit-core/Errors.js"
import type {
  CodeCommitActivityClientService,
  CodeCommitPullRequestRevision,
  CodeCommitReadClientService
} from "@knpkv/codecommit-core/ReadClient.js"
import {
  CodeCommitAccountIdentity,
  CodeCommitActivityClient,
  CodeCommitReadClient
} from "@knpkv/codecommit-core/ReadClient.js"
import { Effect, Stream } from "effect"
import { TestClock } from "effect/testing"
import { makeCodeCommitSource } from "../src/index.js"
import { account, ANN, base, event, ME, revision } from "./fixtures.js"

const unused = () => Effect.die("not used by the source")
const unusedStream = () => Stream.die("not used by the source")

/** A read client that knows one closed pull request and no open ones, or whose STS call fails. */
const readClient = (closed: CodeCommitPullRequestRevision, expired = false): CodeCommitReadClientService => ({
  discoverAccount: () =>
    expired
      ? Effect.fail(new AwsCredentialError({ profile: account.profile, region: account.region, cause: "expired" }))
      : Effect.succeed(new CodeCommitAccountIdentity({ accountId: "111122223333", arn: ME })),
  streamPullRequests: () => Stream.empty,
  getPullRequest: () => Effect.succeed(closed),
  listRepositoriesPage: unused,
  getBlob: unused,
  getCommit: unused,
  listPullRequestsPage: unused,
  listPullRequestIdsPage: unused,
  getRepositoryIdentity: unused,
  getChangedFilesPage: unused,
  streamChangedFiles: unusedStream
})

const merged = event({
  _tag: "MergeStateChanged",
  ...base(ANN, "2026-12-01T11:02:00Z"),
  repositoryName: "payments",
  destinationReference: "refs/heads/main",
  isMerged: true,
  mergedByArn: ANN,
  mergeCommitId: "c".repeat(40)
})

const activityClient: CodeCommitActivityClientService = {
  streamRepositories: () => Stream.make(revision({ authorArn: ME }).repositoryName),
  streamPullRequestEvents: () => Stream.make(merged),
  streamPullRequestComments: () => Stream.empty,
  listPullRequestEventsPage: unused,
  listPullRequestCommentsPage: unused
}

const pollAt = (iso: string, closed: CodeCommitPullRequestRevision, expired = false) =>
  Effect.gen(function*() {
    yield* TestClock.setTime(Date.parse(iso))
    const source = yield* makeCodeCommitSource({ accounts: [account] })
    return yield* Effect.result(source.poll({ keys: ["work/eu-west-1/42", "ABC-7"] }))
  }).pipe(
    Effect.provideService(CodeCommitReadClient, readClient(closed, expired)),
    Effect.provideService(CodeCommitActivityClient, activityClient)
  )

const mergedPr = revision({ authorArn: ME, status: "MERGED", lastActivity: "2026-12-01T11:02:00Z" })

describe("makeCodeCommitSource", () => {
  it.effect("a recalled pull request that was merged is read by id and its merge told", () =>
    Effect.gen(function*() {
      const result = yield* pollAt("2026-12-01T13:00:00Z", mergedPr)
      expect(result._tag).toBe("Success")
      if (result._tag !== "Success") return
      expect(result.success.map((item) => [item.key, item.events.map((e) => e.text)])).toEqual([
        ["work/eu-west-1/42", ["ann@example.test merged it"]]
      ])
    }))

  it.effect("a day after it closed, a recalled pull request is no longer returned", () =>
    Effect.gen(function*() {
      const result = yield* pollAt("2026-12-02T11:03:00Z", mergedPr)
      expect(result).toMatchObject({ _tag: "Success", success: [] })
    }))

  it.effect("an expired session is `auth` for its profile, with the login to run", () =>
    Effect.gen(function*() {
      const result = yield* pollAt("2026-12-01T13:00:00Z", mergedPr, true)
      expect(result._tag).toBe("Failure")
      if (result._tag !== "Failure") return
      expect(result.failure).toMatchObject({ reason: "auth:work", fix: "aws sso login --profile work" })
    }))
})
