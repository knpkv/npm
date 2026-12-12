/**
 * The source against scripted read clients: a merged pull request that left the open list is still read
 * through the recall and its merge told, until a day after it closed; an expired session is `auth` with
 * the login command; a pull request the caller does not follow has no activity read; one source per
 * account keeps an expired profile from holding back the others.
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
  CodeCommitReadAccount,
  CodeCommitReadClient
} from "@knpkv/codecommit-core/ReadClient.js"
import { Effect, Schema, Stream } from "effect"
import { TestClock } from "effect/testing"
import { makeCodeCommitSource, makeCodeCommitSources } from "../src/index.js"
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

  it.effect("an open pull request the caller does not follow has no activity read", () =>
    Effect.gen(function*() {
      const source = yield* makeCodeCommitSource({ accounts: [account] })
      const result = yield* Effect.result(source.poll({ keys: [] }))
      expect(result).toMatchObject({ _tag: "Success" })
      if (result._tag !== "Success") return
      expect(result.success.map((item) => item.key)).toEqual(["work/eu-west-1/42"])
    }).pipe(
      Effect.provideService(CodeCommitReadClient, {
        ...readClient(mergedPr),
        streamPullRequests: () =>
          Stream.make(
            revision({ authorArn: ME, pullRequestId: "42" }),
            revision({ authorArn: ANN, pullRequestId: "43" })
          )
      }),
      Effect.provideService(CodeCommitActivityClient, {
        ...activityClient,
        streamPullRequestEvents: ({ pullRequestId }) =>
          pullRequestId === "42" ? Stream.make(merged) : Stream.die("activity read for an unfollowed pull request")
      })
    ))

  it.effect("one source per account: an expired profile fails alone and the other still reads", () => {
    const other = Schema.decodeSync(CodeCommitReadAccount)({ profile: "other", region: "eu-west-1" })
    return Effect.gen(function*() {
      yield* TestClock.setTime(Date.parse("2026-12-01T13:00:00Z"))
      const sources = yield* makeCodeCommitSources({ accounts: [account, other] })
      expect(sources.map((source) => source.name)).toEqual(["codecommit:work", "codecommit:other"])
      const [work, rest] = yield* Effect.forEach(sources, (source) => Effect.result(source.poll({ keys: [] })))
      expect(work).toMatchObject({ _tag: "Failure", failure: { reason: "auth:work" } })
      expect(rest).toMatchObject({ _tag: "Success" })
    }).pipe(
      Effect.provideService(CodeCommitReadClient, {
        ...readClient(mergedPr),
        discoverAccount: (target) =>
          target.profile === "work"
            ? Effect.fail(new AwsCredentialError({ profile: target.profile, region: target.region, cause: "expired" }))
            : Effect.succeed(new CodeCommitAccountIdentity({ accountId: "111122223333", arn: ME }))
      }),
      Effect.provideService(CodeCommitActivityClient, activityClient)
    )
  })

  it.effect("one account keeps the plain name; a profile in two regions is told apart by region", () =>
    Effect.gen(function*() {
      const east = Schema.decodeSync(CodeCommitReadAccount)({ profile: "work", region: "us-east-1" })
      const one = yield* makeCodeCommitSources({ accounts: [account] })
      const two = yield* makeCodeCommitSources({ name: "cc", accounts: [account, east] })
      expect(one.map((source) => source.name)).toEqual(["codecommit"])
      expect(two.map((source) => source.name)).toEqual(["cc:work/eu-west-1", "cc:work/us-east-1"])
    }).pipe(
      Effect.provideService(CodeCommitReadClient, readClient(mergedPr)),
      Effect.provideService(CodeCommitActivityClient, activityClient)
    ))
})
