import { assert, describe, it } from "@effect/vitest"
import { Effect, Layer, Result, Schema, Stream } from "effect"
import * as Ref from "effect/Ref"

import { AwsProfileName, AwsRegion, RepositoryName } from "../src/Domain.js"
import { AwsApiError, AwsCredentialError, AwsThrottleError } from "../src/Errors.js"
import { CodeCommitActivityClient } from "../src/ReadClient/ActivityClient.js"
import {
  CodeCommitActivityProvider,
  type CodeCommitActivityProviderService,
  type PullRequestActivityProviderPageRequest
} from "../src/ReadClient/ActivityProvider.js"
import { CodeCommitMalformedResponseError, CodeCommitReadNotFoundError } from "../src/ReadClient/errors.js"
import { CodeCommitReadClient } from "../src/ReadClient/ReadClient.js"
import { CodeCommitReadProvider, type CodeCommitReadProviderService } from "../src/ReadClient/ReadProvider.js"

const account = {
  profile: Schema.decodeUnknownSync(AwsProfileName)("production"),
  region: Schema.decodeUnknownSync(AwsRegion)("eu-west-1")
}

const alice = "arn:aws:sts::123456789012:assumed-role/Developer/alice"
const at = (minute: number) => new Date(`2026-12-01T10:${String(minute).padStart(2, "0")}:00.000Z`)

const unusedProvider: CodeCommitActivityProviderService = {
  describePullRequestEventsPage: () => Effect.die("describePullRequestEventsPage not expected"),
  getCommentsForPullRequestPage: () => Effect.die("getCommentsForPullRequestPage not expected")
}

// The real read client over a raw provider that only answers repository listing.
const readClientWithRepositories = (
  pages: Record<string, { readonly repositories: ReadonlyArray<string>; readonly nextToken?: string }>
) => {
  const unexpected = (operation: string) => () => Effect.die(`${operation} not expected`)
  const provider: CodeCommitReadProviderService = {
    getCallerIdentity: unexpected("getCallerIdentity"),
    getBlob: unexpected("getBlob"),
    getCommit: unexpected("getCommit"),
    listPullRequestsPage: unexpected("listPullRequestsPage"),
    getPullRequest: unexpected("getPullRequest"),
    getRepository: unexpected("getRepository"),
    getDifferencesPage: unexpected("getDifferencesPage"),
    listRepositoriesPage: ({ nextToken }) => {
      const page = pages[nextToken ?? "first"]
      return page === undefined
        ? Effect.die(`unexpected repository token ${nextToken}`)
        : Effect.succeed({
          repositories: page.repositories.map((repositoryName) => ({ repositoryName })),
          nextToken: page.nextToken
        })
    }
  }
  return CodeCommitReadClient.layer.pipe(Layer.provide(Layer.succeed(CodeCommitReadProvider, provider)))
}

const run = <A, E>(
  provider: Partial<CodeCommitActivityProviderService>,
  effect: Effect.Effect<A, E, CodeCommitActivityClient>,
  readClient = readClientWithRepositories({ first: { repositories: [] } })
) =>
  Layer.build(
    CodeCommitActivityClient.layer.pipe(
      Layer.provide([Layer.succeed(CodeCommitActivityProvider, { ...unusedProvider, ...provider }), readClient])
    )
  ).pipe(
    Effect.flatMap((context) => Effect.provideContext(effect, context)),
    Effect.scoped
  )

const apiError = (tag: string) =>
  new AwsApiError({ operation: "describePullRequestEventsPage", ...account, cause: { _tag: tag } })

const failureOf = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.result,
    Effect.map((result) => Result.isFailure(result) ? result.failure : undefined)
  )

const everyEventType = [
  {
    eventDate: at(1),
    pullRequestEventType: "PULL_REQUEST_CREATED",
    actorArn: alice,
    pullRequestCreatedEventMetadata: {
      repositoryName: "payments-api",
      sourceCommitId: "head-1",
      destinationCommitId: "base-1",
      mergeBase: "base-1"
    }
  },
  {
    eventDate: at(2),
    pullRequestEventType: "PULL_REQUEST_APPROVAL_RULE_CREATED",
    actorArn: alice,
    approvalRuleEventMetadata: { approvalRuleName: "two-reviewers", approvalRuleId: "rule-1" }
  },
  {
    eventDate: at(3),
    pullRequestEventType: "PULL_REQUEST_APPROVAL_RULE_UPDATED",
    actorArn: alice,
    approvalRuleEventMetadata: { approvalRuleName: "two-reviewers" }
  },
  {
    eventDate: at(4),
    pullRequestEventType: "PULL_REQUEST_SOURCE_REFERENCE_UPDATED",
    actorArn: alice,
    pullRequestSourceReferenceUpdatedEventMetadata: {
      repositoryName: "payments-api",
      beforeCommitId: "head-1",
      afterCommitId: "head-2"
    }
  },
  {
    eventDate: at(5),
    pullRequestEventType: "PULL_REQUEST_APPROVAL_STATE_CHANGED",
    actorArn: "arn:aws:sts::123456789012:assumed-role/Developer/bob",
    approvalStateChangedEventMetadata: { revisionId: "revision-2", approvalStatus: "APPROVE" }
  },
  {
    eventDate: at(6),
    pullRequestEventType: "PULL_REQUEST_APPROVAL_RULE_OVERRIDDEN",
    actorArn: alice,
    approvalRuleOverriddenEventMetadata: { revisionId: "revision-2", overrideStatus: "OVERRIDE" }
  },
  {
    eventDate: at(7),
    pullRequestEventType: "PULL_REQUEST_APPROVAL_RULE_DELETED",
    approvalRuleEventMetadata: { approvalRuleName: "two-reviewers" }
  },
  {
    eventDate: at(8),
    pullRequestEventType: "PULL_REQUEST_MERGE_STATE_CHANGED",
    actorArn: alice,
    pullRequestMergedStateChangedEventMetadata: {
      repositoryName: "payments-api",
      destinationReference: "refs/heads/main",
      mergeMetadata: { isMerged: true, mergedBy: alice, mergeCommitId: "merge-1", mergeOption: "SQUASH_MERGE" }
    }
  },
  {
    eventDate: at(9),
    pullRequestEventType: "PULL_REQUEST_STATUS_CHANGED",
    actorArn: alice,
    pullRequestStatusChangedEventMetadata: { pullRequestStatus: "CLOSED" }
  }
]

describe("CodeCommitActivityClient", () => {
  it.effect("streams every event across pages as tagged cases, requesting full provider pages", () =>
    Effect.gen(function*() {
      const requests = yield* Ref.make<ReadonlyArray<PullRequestActivityProviderPageRequest>>([])
      const events = yield* run(
        {
          describePullRequestEventsPage: (request) =>
            Ref.update(requests, (all) => [...all, request]).pipe(
              Effect.as(
                request.nextToken === null
                  ? { pullRequestEvents: everyEventType.slice(0, 4), nextToken: "events-page-2" }
                  : { pullRequestEvents: everyEventType.slice(4) }
              )
            )
        },
        Effect.gen(function*() {
          const client = yield* CodeCommitActivityClient
          return yield* Stream.runCollect(client.streamPullRequestEvents({ account, pullRequestId: "42" }))
        })
      )

      assert.deepStrictEqual(events.map((event) => event._tag), [
        "Created",
        "ApprovalRuleCreated",
        "ApprovalRuleUpdated",
        "SourceReferenceUpdated",
        "ApprovalStateChanged",
        "ApprovalRuleOverridden",
        "ApprovalRuleDeleted",
        "MergeStateChanged",
        "StatusChanged"
      ])
      assert.deepStrictEqual(
        (yield* Ref.get(requests)).map(({ maximumResults, nextToken }) => ({
          maximumResults,
          nextToken
        })),
        [{ maximumResults: 100, nextToken: null }, { maximumResults: 100, nextToken: "events-page-2" }]
      )

      const approval = events[4]
      assert.strictEqual(approval?._tag, "ApprovalStateChanged")
      if (approval?._tag === "ApprovalStateChanged") {
        assert.strictEqual(approval.approvalStatus, "APPROVE")
        assert.strictEqual(approval.revisionId, "revision-2")
        assert.strictEqual(approval.actorArn, "arn:aws:sts::123456789012:assumed-role/Developer/bob")
        assert.strictEqual(approval.pullRequestId, "42")
        assert.deepStrictEqual(approval.eventDate, at(5))
      }
      const merged = events[7]
      if (merged?._tag !== "MergeStateChanged") return assert.fail("expected MergeStateChanged")
      assert.isTrue(merged.isMerged)
      assert.strictEqual(merged.mergedByArn, alice)
      assert.strictEqual(merged.mergeCommitId, "merge-1")
      const status = events[8]
      if (status?._tag !== "StatusChanged") return assert.fail("expected StatusChanged")
      assert.strictEqual(status.status, "CLOSED")
      assert.strictEqual(events[6]?.actorArn, null)
    }))

  it.effect("rejects an event missing the metadata its type requires", () =>
    Effect.gen(function*() {
      const failure = yield* failureOf(run(
        {
          describePullRequestEventsPage: () =>
            Effect.succeed({
              pullRequestEvents: [{
                eventDate: at(1),
                pullRequestEventType: "PULL_REQUEST_APPROVAL_STATE_CHANGED",
                actorArn: alice,
                approvalStateChangedEventMetadata: { revisionId: "revision-1" }
              }]
            })
        },
        CodeCommitActivityClient.use((client) =>
          client.listPullRequestEventsPage({ account, pullRequestId: "42", nextToken: null })
        )
      ))
      assert.instanceOf(failure, CodeCommitMalformedResponseError)
      assert.strictEqual(failure?.operation, "describe-pull-request-events")
    }))

  it.effect("keeps an event type CodeCommit adds later as Unknown instead of failing or dropping it", () =>
    Effect.gen(function*() {
      const page = yield* run(
        {
          describePullRequestEventsPage: () =>
            Effect.succeed({
              pullRequestEvents: [{ eventDate: at(1), pullRequestEventType: "PULL_REQUEST_LABELLED", actorArn: alice }]
            })
        },
        CodeCommitActivityClient.use((client) =>
          client.listPullRequestEventsPage({ account, pullRequestId: "42", nextToken: null })
        )
      )
      const event = page.events[0]
      assert.strictEqual(event?._tag, "Unknown")
      assert.strictEqual(event?._tag === "Unknown" ? event.eventType : undefined, "PULL_REQUEST_LABELLED")
      assert.strictEqual(event?.actorArn, alice)
    }))

  it.effect("rejects an event without a type", () =>
    Effect.gen(function*() {
      const failure = yield* failureOf(run(
        {
          describePullRequestEventsPage: () =>
            Effect.succeed({ pullRequestEvents: [{ eventDate: at(1), pullRequestEventType: " ", actorArn: alice }] })
        },
        CodeCommitActivityClient.use((client) =>
          client.listPullRequestEventsPage({ account, pullRequestId: "42", nextToken: null })
        )
      ))
      assert.instanceOf(failure, CodeCommitMalformedResponseError)
    }))

  it.effect("fails a stream whose provider repeats a page token", () =>
    Effect.gen(function*() {
      const failure = yield* failureOf(run(
        {
          describePullRequestEventsPage: () =>
            Effect.succeed({ pullRequestEvents: everyEventType.slice(0, 1), nextToken: "same-token" })
        },
        CodeCommitActivityClient.use((client) =>
          Stream.runCollect(client.streamPullRequestEvents({ account, pullRequestId: "42" }))
        )
      ))
      assert.instanceOf(failure, CodeCommitMalformedResponseError)
      if (failure?._tag === "CodeCommitMalformedResponseError") {
        assert.strictEqual(failure.diagnosticCode, "repeated-page-token")
      }
    }))

  it.effect("classifies provider failures a caller acts on differently", () =>
    Effect.gen(function*() {
      const failWith = (tag: string) =>
        failureOf(run(
          { describePullRequestEventsPage: () => Effect.fail(apiError(tag)) },
          CodeCommitActivityClient.use((client) =>
            client.listPullRequestEventsPage({ account, pullRequestId: "42", nextToken: null })
          )
        ))

      const notFound = yield* failWith("PullRequestDoesNotExistException")
      assert.instanceOf(notFound, CodeCommitReadNotFoundError)

      const throttled = yield* failWith("ThrottlingException")
      assert.instanceOf(throttled, AwsThrottleError)
      if (throttled?._tag === "AwsThrottleError") {
        assert.strictEqual(throttled.operation, "describe-pull-request-events")
        assert.strictEqual(throttled.retryCount, 8)
      }

      const expired = yield* failWith("ExpiredTokenException")
      assert.instanceOf(expired, AwsCredentialError)
      if (expired?._tag === "AwsCredentialError") assert.strictEqual(expired.profile, account.profile)

      const denied = yield* failWith("AccessDeniedException")
      assert.instanceOf(denied, AwsApiError)
    }))

  it.effect("streams comments flattened across locations, with deleted and general comments", () =>
    Effect.gen(function*() {
      const comments = yield* run(
        {
          getCommentsForPullRequestPage: ({ nextToken, pullRequestId }) =>
            Effect.succeed(
              nextToken === null
                ? {
                  commentsForPullRequestData: [
                    {
                      pullRequestId,
                      repositoryName: "payments-api",
                      location: { filePath: "src/pay.ts", filePosition: 12, relativeFileVersion: "AFTER" },
                      comments: [
                        {
                          commentId: "c1",
                          content: "Guard the null case",
                          authorArn: alice,
                          creationDate: at(1),
                          lastModifiedDate: at(1),
                          deleted: false
                        },
                        {
                          commentId: "c2",
                          inReplyTo: "c1",
                          authorArn: "arn:aws:sts::123456789012:assumed-role/Developer/bob",
                          creationDate: at(2),
                          lastModifiedDate: at(3),
                          deleted: true
                        }
                      ]
                    }
                  ],
                  nextToken: "comments-page-2"
                }
                : {
                  commentsForPullRequestData: [{
                    pullRequestId,
                    comments: [{
                      commentId: "c3",
                      content: "Looks good overall",
                      authorArn: alice,
                      creationDate: at(4),
                      lastModifiedDate: at(4)
                    }]
                  }]
                }
            )
        },
        CodeCommitActivityClient.use((client) =>
          Stream.runCollect(client.streamPullRequestComments({ account, pullRequestId: "42" }))
        )
      )

      assert.deepStrictEqual(comments.map(({ commentId }) => commentId), ["c1", "c2", "c3"])
      const [first, reply, general] = comments
      assert.strictEqual(first?.location?.filePath, "src/pay.ts")
      assert.strictEqual(first?.location?.filePosition, 12)
      assert.strictEqual(first?.location?.relativeFileVersion, "AFTER")
      assert.strictEqual(reply?.inReplyTo, "c1")
      assert.isTrue(reply?.deleted)
      assert.strictEqual(reply?.content, "")
      assert.strictEqual(general?.location, null)
      assert.isFalse(general?.deleted)
      assert.strictEqual(general?.pullRequestId, "42")
    }))

  it.effect("rejects a comment without a creation date", () =>
    Effect.gen(function*() {
      const failure = yield* failureOf(run(
        {
          getCommentsForPullRequestPage: () =>
            Effect.succeed({
              commentsForPullRequestData: [{ comments: [{ commentId: "c1", content: "x", lastModifiedDate: at(1) }] }]
            })
        },
        CodeCommitActivityClient.use((client) =>
          client.listPullRequestCommentsPage({ account, pullRequestId: "42", nextToken: null })
        )
      ))
      assert.instanceOf(failure, CodeCommitMalformedResponseError)
      assert.strictEqual(failure?.operation, "get-comments-for-pull-request")
    }))

  it.effect("rejects a comment page longer than the requested page size", () =>
    Effect.gen(function*() {
      const comments = Array.from({ length: 101 }, (_, index) => ({
        commentId: `c${index}`,
        content: "x",
        creationDate: at(1),
        lastModifiedDate: at(1)
      }))
      const failure = yield* failureOf(run(
        { getCommentsForPullRequestPage: () => Effect.succeed({ commentsForPullRequestData: [{ comments }] }) },
        CodeCommitActivityClient.use((client) =>
          client.listPullRequestCommentsPage({ account, pullRequestId: "42", nextToken: null })
        )
      ))
      assert.instanceOf(failure, CodeCommitMalformedResponseError)
    }))

  it.effect("rejects a comment page whose location groups add up to more than the page size", () =>
    Effect.gen(function*() {
      const group = (prefix: string, length: number) => ({
        comments: Array.from({ length }, (_, index) => ({
          commentId: `${prefix}${index}`,
          content: "x",
          creationDate: at(1),
          lastModifiedDate: at(1)
        }))
      })
      const pageOf = (length: number) =>
        run(
          {
            getCommentsForPullRequestPage: () =>
              Effect.succeed({ commentsForPullRequestData: [group("a", length), group("b", length)] })
          },
          CodeCommitActivityClient.use((client) =>
            client.listPullRequestCommentsPage({ account, pullRequestId: "42", nextToken: null })
          )
        )
      const full = yield* pageOf(50)
      assert.strictEqual(full.comments.length, 100)
      assert.instanceOf(yield* failureOf(pageOf(51)), CodeCommitMalformedResponseError)
    }))

  it.effect("streams every repository name across pages", () =>
    Effect.gen(function*() {
      const names = yield* run(
        {},
        CodeCommitActivityClient.use((client) => Stream.runCollect(client.streamRepositories(account))),
        readClientWithRepositories({
          first: { repositories: ["payments-api", "risk-engine"], nextToken: "repos-2" },
          "repos-2": { repositories: ["ledger"] }
        })
      )
      assert.deepStrictEqual(names, ["payments-api", "risk-engine", "ledger"].map((name) => RepositoryName.make(name)))
    }))
})
