/**
 * Schema-decoded CodeCommit pull-request activity: repositories, events and comments.
 *
 * Kept apart from {@link CodeCommitReadClient} so the read client's interface, and every gated
 * wrapper and fake of it, stays unchanged. Failures use the same {@link CodeCommitReadError} union:
 * an expired SSO session arrives as `AwsCredentialError`, throttling that outlasted
 * @distilled.cloud/aws's own retries as `AwsThrottleError`.
 *
 * @example
 * ```typescript
 * import { ReadClient } from "@knpkv/codecommit-core"
 *
 * const program = Effect.gen(function*() {
 *   const activity = yield* ReadClient.CodeCommitActivityClient
 *   const approvals = yield* activity.streamPullRequestEvents({ account, pullRequestId: "42" }).pipe(
 *     Stream.filter(ReadClient.CodeCommitPullRequestEvent.guards.ApprovalStateChanged),
 *     Stream.runCollect
 *   )
 * })
 * ```
 *
 * @category Read client
 * @module
 */
import type { Stream } from "effect"
import { Context, Effect, Layer, Schema } from "effect"

import type { RepositoryName } from "../Domain.js"
import {
  CodeCommitActivityProvider,
  CodeCommitActivityProviderLive,
  type PullRequestActivityProviderPageRequest
} from "./ActivityProvider.js"
import type { CodeCommitReadError } from "./errors.js"
import { decodeProvider, malformed, mapProviderError, PROVIDER_PAGE_LIMIT, streamTokenPages } from "./internal.js"
import {
  type CodeCommitPullRequestComment,
  CodeCommitPullRequestCommentsPage,
  type CodeCommitPullRequestEvent,
  CodeCommitPullRequestEventsPage,
  type CodeCommitReadAccount
} from "./models.js"
import { CodeCommitReadClient } from "./ReadClient.js"

const OptionalNonEmpty = Schema.optional(Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty()))

const RawPullRequestEvent = Schema.Struct({
  eventDate: Schema.Date,
  // Any type is accepted here: one CodeCommit adds later decodes as `Unknown` instead of
  // failing the whole stream; the known types below still require their metadata.
  pullRequestEventType: Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty()),
  actorArn: OptionalNonEmpty,
  pullRequestCreatedEventMetadata: Schema.optional(Schema.Struct({
    repositoryName: OptionalNonEmpty,
    sourceCommitId: OptionalNonEmpty,
    destinationCommitId: OptionalNonEmpty
  })),
  pullRequestStatusChangedEventMetadata: Schema.optional(Schema.Struct({
    pullRequestStatus: Schema.optional(Schema.Literals(["OPEN", "CLOSED"]))
  })),
  pullRequestSourceReferenceUpdatedEventMetadata: Schema.optional(Schema.Struct({
    repositoryName: OptionalNonEmpty,
    beforeCommitId: OptionalNonEmpty,
    afterCommitId: OptionalNonEmpty
  })),
  pullRequestMergedStateChangedEventMetadata: Schema.optional(Schema.Struct({
    repositoryName: OptionalNonEmpty,
    destinationReference: OptionalNonEmpty,
    mergeMetadata: Schema.optional(Schema.Struct({
      isMerged: Schema.optional(Schema.Boolean),
      mergedBy: OptionalNonEmpty,
      mergeCommitId: OptionalNonEmpty
    }))
  })),
  approvalRuleEventMetadata: Schema.optional(Schema.Struct({
    approvalRuleName: OptionalNonEmpty
  })),
  approvalStateChangedEventMetadata: Schema.optional(Schema.Struct({
    revisionId: OptionalNonEmpty,
    approvalStatus: Schema.optional(Schema.Literals(["APPROVE", "REVOKE"]))
  })),
  approvalRuleOverriddenEventMetadata: Schema.optional(Schema.Struct({
    revisionId: OptionalNonEmpty,
    overrideStatus: Schema.optional(Schema.Literals(["OVERRIDE", "REVOKE"]))
  }))
})

const RawPullRequestEventsPage = Schema.Struct({
  pullRequestEvents: Schema.Array(RawPullRequestEvent).check(Schema.isMaxLength(PROVIDER_PAGE_LIMIT)),
  nextToken: OptionalNonEmpty
})

const RawComment = Schema.Struct({
  commentId: Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty()),
  content: Schema.optional(Schema.String),
  inReplyTo: OptionalNonEmpty,
  creationDate: Schema.Date,
  lastModifiedDate: Schema.Date,
  authorArn: OptionalNonEmpty,
  deleted: Schema.optional(Schema.Boolean)
})

const RawCommentsPage = Schema.Struct({
  // A page holds at most the requested number of comments, so neither list can be longer.
  commentsForPullRequestData: Schema.optional(
    Schema.Array(Schema.Struct({
      location: Schema.optional(Schema.Struct({
        filePath: Schema.String.check(Schema.isNonEmpty()),
        filePosition: Schema.optional(Schema.Int),
        relativeFileVersion: Schema.optional(Schema.Literals(["BEFORE", "AFTER"]))
      })),
      comments: Schema.optional(Schema.Array(RawComment).check(Schema.isMaxLength(PROVIDER_PAGE_LIMIT)))
    })).check(Schema.isMaxLength(PROVIDER_PAGE_LIMIT))
  ),
  nextToken: OptionalNonEmpty
})

type RawPullRequestEvent = typeof RawPullRequestEvent.Type

// Shapes one raw event as its tagged case; the case schema then rejects any field CodeCommit left out.
const eventCaseInput = (pullRequestId: string, raw: RawPullRequestEvent) => {
  const common = { pullRequestId, eventDate: raw.eventDate, actorArn: raw.actorArn ?? null }
  switch (raw.pullRequestEventType) {
    case "PULL_REQUEST_CREATED": {
      const metadata = raw.pullRequestCreatedEventMetadata
      return {
        _tag: "Created",
        ...common,
        repositoryName: metadata?.repositoryName,
        sourceCommitId: metadata?.sourceCommitId,
        destinationCommitId: metadata?.destinationCommitId
      }
    }
    case "PULL_REQUEST_STATUS_CHANGED":
      return { _tag: "StatusChanged", ...common, status: raw.pullRequestStatusChangedEventMetadata?.pullRequestStatus }
    case "PULL_REQUEST_SOURCE_REFERENCE_UPDATED": {
      const metadata = raw.pullRequestSourceReferenceUpdatedEventMetadata
      return {
        _tag: "SourceReferenceUpdated",
        ...common,
        repositoryName: metadata?.repositoryName,
        beforeCommitId: metadata?.beforeCommitId,
        afterCommitId: metadata?.afterCommitId
      }
    }
    case "PULL_REQUEST_MERGE_STATE_CHANGED": {
      const metadata = raw.pullRequestMergedStateChangedEventMetadata
      return {
        _tag: "MergeStateChanged",
        ...common,
        repositoryName: metadata?.repositoryName,
        destinationReference: metadata?.destinationReference,
        isMerged: metadata?.mergeMetadata?.isMerged,
        mergedByArn: metadata?.mergeMetadata?.mergedBy ?? null,
        mergeCommitId: metadata?.mergeMetadata?.mergeCommitId ?? null
      }
    }
    case "PULL_REQUEST_APPROVAL_RULE_CREATED":
      return {
        _tag: "ApprovalRuleCreated",
        ...common,
        approvalRuleName: raw.approvalRuleEventMetadata?.approvalRuleName
      }
    case "PULL_REQUEST_APPROVAL_RULE_UPDATED":
      return {
        _tag: "ApprovalRuleUpdated",
        ...common,
        approvalRuleName: raw.approvalRuleEventMetadata?.approvalRuleName
      }
    case "PULL_REQUEST_APPROVAL_RULE_DELETED":
      return {
        _tag: "ApprovalRuleDeleted",
        ...common,
        approvalRuleName: raw.approvalRuleEventMetadata?.approvalRuleName
      }
    case "PULL_REQUEST_APPROVAL_RULE_OVERRIDDEN":
      return {
        _tag: "ApprovalRuleOverridden",
        ...common,
        revisionId: raw.approvalRuleOverriddenEventMetadata?.revisionId,
        overrideStatus: raw.approvalRuleOverriddenEventMetadata?.overrideStatus
      }
    case "PULL_REQUEST_APPROVAL_STATE_CHANGED":
      return {
        _tag: "ApprovalStateChanged",
        ...common,
        revisionId: raw.approvalStateChangedEventMetadata?.revisionId,
        approvalStatus: raw.approvalStateChangedEventMetadata?.approvalStatus
      }
    default:
      return { _tag: "Unknown", ...common, eventType: raw.pullRequestEventType }
  }
}

const decodeEventsPage = Effect.fn("CodeCommitActivityClient.decodeEventsPage")(
  function*<UnparsedInput>(pullRequestId: string, value: UnparsedInput) {
    const page = yield* decodeProvider("describe-pull-request-events", RawPullRequestEventsPage, value)
    return yield* Schema.decodeUnknownEffect(CodeCommitPullRequestEventsPage)({
      events: page.pullRequestEvents.map((event) => eventCaseInput(pullRequestId, event)),
      nextToken: page.nextToken ?? null
    }).pipe(
      Effect.tapError((error) =>
        Effect.logError(`CodeCommit pull-request event failed schema decode: ${error.message}`)
      ),
      Effect.mapError(() => malformed("describe-pull-request-events"))
    )
  }
)

const decodeCommentsPage = Effect.fn("CodeCommitActivityClient.decodeCommentsPage")(
  function*<UnparsedInput>(pullRequestId: string, value: UnparsedInput) {
    const page = yield* decodeProvider("get-comments-for-pull-request", RawCommentsPage, value)
    const comments = (page.commentsForPullRequestData ?? []).flatMap(({ comments = [], location }) =>
      comments.map((comment) => ({
        commentId: comment.commentId,
        pullRequestId,
        inReplyTo: comment.inReplyTo ?? null,
        authorArn: comment.authorArn ?? null,
        content: comment.content ?? "",
        deleted: comment.deleted ?? false,
        creationDate: comment.creationDate,
        lastModifiedDate: comment.lastModifiedDate,
        location: location === undefined ? null : {
          filePath: location.filePath,
          filePosition: location.filePosition ?? null,
          relativeFileVersion: location.relativeFileVersion ?? null
        }
      }))
    )
    // The request asks for at most PROVIDER_PAGE_LIMIT comments, however they are grouped by location.
    if (comments.length > PROVIDER_PAGE_LIMIT) return yield* malformed("get-comments-for-pull-request")
    return yield* Schema.decodeUnknownEffect(CodeCommitPullRequestCommentsPage)({
      comments,
      nextToken: page.nextToken ?? null
    }).pipe(Effect.mapError(() => malformed("get-comments-for-pull-request")))
  }
)

/** A pull request's activity page request, as callers give it. */
export type PullRequestActivityPageRequest = Omit<PullRequestActivityProviderPageRequest, "maximumResults">

/** A pull request's whole activity, as callers give it. */
export type PullRequestActivityRequest = Omit<PullRequestActivityProviderPageRequest, "maximumResults" | "nextToken">

/** Public activity reads implemented over an injectable raw provider. */
export interface CodeCommitActivityClientService {
  /** Every repository name in the account, across all pages. */
  readonly streamRepositories: (
    account: CodeCommitReadAccount
  ) => Stream.Stream<RepositoryName, CodeCommitReadError>
  readonly listPullRequestEventsPage: (
    request: PullRequestActivityPageRequest
  ) => Effect.Effect<CodeCommitPullRequestEventsPage, CodeCommitReadError>
  /** Every event of one pull request, open or closed, in CodeCommit's order, across all pages. */
  readonly streamPullRequestEvents: (
    request: PullRequestActivityRequest
  ) => Stream.Stream<CodeCommitPullRequestEvent, CodeCommitReadError>
  readonly listPullRequestCommentsPage: (
    request: PullRequestActivityPageRequest
  ) => Effect.Effect<CodeCommitPullRequestCommentsPage, CodeCommitReadError>
  /** Every comment of one pull request across all revisions and files, deleted ones included. */
  readonly streamPullRequestComments: (
    request: PullRequestActivityRequest
  ) => Stream.Stream<CodeCommitPullRequestComment, CodeCommitReadError>
}

/** Schema-decoded CodeCommit pull-request activity service. */
export class CodeCommitActivityClient extends Context.Service<
  CodeCommitActivityClient,
  CodeCommitActivityClientService
>()("@knpkv/codecommit-core/CodeCommitActivityClient") {
  /** Activity client requiring a raw activity provider and the read client (for repositories). */
  static readonly layer = Layer.effect(
    CodeCommitActivityClient,
    Effect.gen(function*() {
      const provider = yield* CodeCommitActivityProvider
      const readClient = yield* CodeCommitReadClient

      const streamRepositories: CodeCommitActivityClientService["streamRepositories"] = (account) =>
        streamTokenPages(
          "list-repositories",
          (nextToken) =>
            readClient.listRepositoriesPage({ account, nextToken }).pipe(
              Effect.map((page) => ({ items: page.repositoryNames, nextToken: page.nextToken }))
            )
        )

      const listPullRequestEventsPage = Effect.fn("CodeCommitActivityClient.listPullRequestEventsPage")(
        function*(request: PullRequestActivityPageRequest) {
          const raw = yield* provider.describePullRequestEventsPage({
            ...request,
            maximumResults: PROVIDER_PAGE_LIMIT
          }).pipe(Effect.mapError(mapProviderError("describe-pull-request-events")))
          return yield* decodeEventsPage(request.pullRequestId, raw)
        }
      )

      const streamPullRequestEvents: CodeCommitActivityClientService["streamPullRequestEvents"] = (request) =>
        streamTokenPages(
          "describe-pull-request-events",
          (nextToken) =>
            listPullRequestEventsPage({ ...request, nextToken }).pipe(
              Effect.map((page) => ({ items: page.events, nextToken: page.nextToken }))
            )
        )

      const listPullRequestCommentsPage = Effect.fn("CodeCommitActivityClient.listPullRequestCommentsPage")(
        function*(request: PullRequestActivityPageRequest) {
          const raw = yield* provider.getCommentsForPullRequestPage({
            ...request,
            maximumResults: PROVIDER_PAGE_LIMIT
          }).pipe(Effect.mapError(mapProviderError("get-comments-for-pull-request")))
          return yield* decodeCommentsPage(request.pullRequestId, raw)
        }
      )

      const streamPullRequestComments: CodeCommitActivityClientService["streamPullRequestComments"] = (request) =>
        streamTokenPages(
          "get-comments-for-pull-request",
          (nextToken) =>
            listPullRequestCommentsPage({ ...request, nextToken }).pipe(
              Effect.map((page) => ({ items: page.comments, nextToken: page.nextToken }))
            )
        )

      return {
        listPullRequestCommentsPage,
        listPullRequestEventsPage,
        streamPullRequestComments,
        streamPullRequestEvents,
        streamRepositories
      } satisfies CodeCommitActivityClientService
    })
  )

  /** Production activity layer backed by @distilled.cloud/aws; needs `CodeCommitReadClient`. */
  static readonly live = CodeCommitActivityClient.layer.pipe(Layer.provide(CodeCommitActivityProviderLive))
}
