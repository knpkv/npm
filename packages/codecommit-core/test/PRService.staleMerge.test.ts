/**
 * A merged pull request drops off the OPEN listing, so the refresh learns of the merge only from its
 * stale pass, which re-reads the cached OPEN row. A subscribed pull request is announced from that
 * re-read, once; an unsubscribed one, or one that is still open, is not.
 */
import * as NodeServices from "@effect/platform-node/NodeServices"
import { describe, expect, it } from "@effect/vitest"
import { ConfigProvider, Effect, FileSystem, Layer, Ref, Schema, Stream, SubscriptionRef } from "effect"
import { AwsClient } from "../src/AwsClient/index.js"
import { PullRequestDetail } from "../src/AwsClient/internal.js"
import { DatabaseLive } from "../src/CacheService/Database.js"
import type { NewNotification } from "../src/CacheService/diff.js"
import { NotificationRepo } from "../src/CacheService/repos/NotificationRepo.js"
import { PullRequestRepo, UpsertInput } from "../src/CacheService/repos/PullRequestRepo/index.js"
import { SubscriptionRepo } from "../src/CacheService/repos/SubscriptionRepo.js"
import { AccountConfig } from "../src/ConfigService/internal.js"
import type { AppState } from "../src/Domain.js"
import { fetchAndUpsertPRs } from "../src/PRService/refreshFetch.js"
import { subscriptionKey } from "../src/PRService/refreshResolve.js"

const awsAccountId = "123456789012"
const account = Schema.decodeSync(AccountConfig)({ profile: "test-profile", regions: ["us-east-1"], enabled: true })

/** A cached OPEN, mergeable row as the last listing left it, at `lastModifiedDate`. */
const openRow = (id: string, lastModifiedDate = "2026-08-01T00:00:00.000Z") =>
  Schema.decodeSync(UpsertInput)({
    id,
    awsAccountId,
    repoAccountId: null,
    accountProfile: "test-profile",
    accountRegion: "us-east-1",
    title: `PR ${id}`,
    description: null,
    author: "author",
    repositoryName: "payments",
    creationDate: "2026-08-01T00:00:00.000Z",
    lastModifiedDate,
    status: "OPEN",
    sourceBranch: "feature",
    destinationBranch: "main",
    isMergeable: 1,
    isApproved: 0,
    approvalUnknownReason: null,
    commentCount: 0,
    link: `https://example.invalid/pr/${id}`,
    approvedBy: [],
    approvedByArns: [],
    approversUnknown: false,
    approvalRules: []
  })

/** The provider's re-read of pull request `id`: the same title and details, in `status`. */
const reread = (id: string, status: "OPEN" | "MERGED") =>
  Schema.decodeSync(PullRequestDetail)({
    revisionId: "revision",
    sourceCommit: "a".repeat(40),
    title: `PR ${id}`,
    author: "author",
    status,
    repositoryName: "payments",
    sourceBranch: "feature",
    destinationBranch: "main",
    creationDate: new Date("2026-08-01T00:00:00.000Z"),
    lastActivityDate: new Date("2026-08-02T00:00:00.000Z"),
    approvedBy: [],
    approvedByArns: [],
    isMergeable: status === "OPEN",
    approvalRules: []
  })

/** One refresh listing nothing, re-reading each stale row in `status`; returns the notifications it added. */
const refresh = (subscribed: ReadonlyArray<string>, status: "OPEN" | "MERGED") =>
  Effect.gen(function*() {
    const added = yield* Ref.make<ReadonlyArray<NewNotification>>([])
    const state = yield* SubscriptionRef.make<AppState>({ pullRequests: [], accounts: [], status: "loading" })
    const providers = yield* Layer.build(Layer.mergeAll(
      Layer.mock(AwsClient, {
        getPullRequests: () => Stream.empty,
        getPullRequest: ({ pullRequestId }) => Effect.succeed(reread(pullRequestId, status))
      }),
      Layer.mock(NotificationRepo, {
        add: (n) => Ref.update(added, (all) => [...all, n]),
        addSystem: () => Effect.void
      }),
      Layer.mock(SubscriptionRepo, {})
    ))
    yield* fetchAndUpsertPRs({
      state,
      enabledAccounts: [account],
      accountIdMap: new Map([["test-profile", awsAccountId]]),
      subscribedRef: yield* Ref.make(
        new Set(subscribed.map((id) => subscriptionKey(awsAccountId, id, "payments", "us-east-1")))
      ),
      currentUser: undefined,
      identityGeneration: 1,
      staleThreshold: "9999-12-31T23:59:59Z"
    }).pipe(Effect.provideContext(providers))
    return (yield* Ref.get(added)).map((n) => ({
      id: n.pullRequestId,
      type: n.type
    }))
  }).pipe(Effect.scoped)

const withCache = <A, E>(body: Effect.Effect<A, E, PullRequestRepo>) =>
  Effect.gen(function*() {
    const node = yield* Layer.build(NodeServices.layer)
    return yield* Effect.gen(function*() {
      const fileSystem = yield* FileSystem.FileSystem
      const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "codecommit-stale-merge-" })
      const services = Layer.mergeAll(PullRequestRepo.Default, DatabaseLive).pipe(
        Layer.provideMerge(NodeServices.layer),
        Layer.provideMerge(ConfigProvider.layer(ConfigProvider.fromEnv({ env: { HOME: root } })))
      )
      return yield* body.pipe(Effect.provideContext(yield* Layer.build(services)))
    }).pipe(Effect.provideContext(node))
  }).pipe(Effect.scoped)

const seed = (ids: ReadonlyArray<string>, lastModifiedDate?: string) =>
  Effect.gen(function*() {
    const repo = yield* PullRequestRepo
    for (const id of ids) yield* repo.upsert(openRow(id, lastModifiedDate), yield* repo.observe())
  })

describe("stale pass merge notifications", () => {
  it.effect("announces a subscribed pull request merged off the listing, once", () =>
    withCache(Effect.gen(function*() {
      yield* seed(["42", "43"])
      expect(yield* refresh(["42"], "MERGED")).toEqual([{ id: "42", type: "pr_merged" }])
      // The row is MERGED now, so the stale pass no longer re-reads it.
      expect(yield* refresh(["42"], "MERGED")).toEqual([])
    })))

  // The re-read (last activity 08-02) is older than the cached row (08-03): the cache keeps its row, and
  // what the re-read saw isn't current.
  it.effect("announces nothing for a re-read older than the cached row", () =>
    withCache(Effect.gen(function*() {
      yield* seed(["45"], "2026-08-03T00:00:00.000Z")
      expect(yield* refresh(["45"], "MERGED")).toEqual([])
    })))

  it.effect("announces nothing for a stale re-read that is still open", () =>
    withCache(Effect.gen(function*() {
      yield* seed(["44"])
      expect(yield* refresh(["44"], "OPEN")).toEqual([])
    })))
})
