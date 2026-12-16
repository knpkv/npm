/**
 * Production CodeCommit read adapter for one configured repository.
 *
 * Owns pull-request discovery, immutable revision reads, complete paginated
 * changed-file inventory, and governed review actions. Governed review actions
 * include exact-head create, update, and reply comment mutations alongside
 * native approval state changes. CodeCommit exposes
 * native approval and revoke mutations; request-review and
 * request-changes are represented by idempotent comments on the exact commits
 * because the provider has no corresponding review-state API. Governed merge
 * is intentionally not offered because CodeCommit has no single operation that
 * both enforces PR approval rules and compare-and-sets the authorized base.
 *
 * @internal
 */
import { isCredentialInvalidCause } from "@knpkv/codecommit-core/AwsCredentialErrors.js"
import { isThrottleCause } from "@knpkv/codecommit-core/AwsThrottleErrors.js"
import * as Domain from "@knpkv/codecommit-core/Domain.js"
import * as ReadClient from "@knpkv/codecommit-core/ReadClient.js"
import * as ReviewClient from "@knpkv/codecommit-core/ReviewClient.js"
import * as Clock from "effect/Clock"
import * as Crypto from "effect/Crypto"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import { Base64, Base64Url, Hex } from "effect/encoding"
import * as HashMap from "effect/HashMap"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as Stream from "effect/Stream"
import * as SynchronizedRef from "effect/SynchronizedRef"

import { PluginHealth } from "../../../domain/freshness.js"
import {
  type AuthorizedPluginActionV1,
  type DiffContentRangeRequestV1,
  DiffContentRangeRequestV2,
  DiffContentRangeV1,
  type DiffInventoryPageRequestV1,
  type DiffInventoryPageRequestV2,
  DiffInventoryPageV1,
  PluginActionActorIdentityV1,
  type PluginActionDispatchResultV1,
  PluginActionPreflightV1,
  PluginActionProposalV1,
  PluginActionReconciliationKey,
  type PluginActionReconciliationRequestV1,
  type PluginActionReconciliationResultV1,
  PluginDiscoveryV1,
  PluginProviderOperationId,
  PluginSyncPageV1,
  type PluginSyncRequestV1,
  type ProposePluginActionRequestV1,
  type ReadPluginEntityRequestV1,
  ReadPluginEntityResultV1
} from "../../../domain/plugins/index.js"
import { Revision } from "../../../domain/sourceRevision.js"
import { digestGovernedActionPayload } from "../../governance/governedActionDigests.js"
import {
  PluginAuthenticationFailure,
  PluginAuthorizationFailure,
  PluginConfigurationFailure,
  PluginConflictFailure,
  type PluginFailure,
  PluginMalformedResponseFailure,
  PluginOutageFailure,
  PluginRateLimitFailure,
  PluginTimeoutFailure,
  PluginUnknownOutcomeFailure,
  PluginUnsupportedCapabilityFailure
} from "../failures.js"
import { pluginCapabilityCodecsV1 } from "../PluginCapabilityCodecs.js"
import type { PluginConnectionV1 } from "../PluginConnection.js"
import { definePluginV1 } from "../PluginDefinition.js"
import type { PluginDefinitionV1 } from "../PluginDefinitionV1.js"
import type { AuthorizedPluginExecutorV1 } from "../PluginExecutor.js"

const PULL_REQUEST_STREAM_KEY = "pull-requests"
const COMPLETED_CHECKPOINT = "complete"
const DURABLE_COMPLETED_CHECKPOINT_PREFIX = "complete:v1:"
const NEXT_CHECKPOINT_PREFIX = "next:"
const DURABLE_NEXT_CHECKPOINT_PREFIX = "next:v1:"
const CLOSED_CHECKPOINT = "closed"
const CLOSED_NEXT_CHECKPOINT_PREFIX = "closed:"
const DURABLE_CLOSED_CHECKPOINT_PREFIX = "closed:v1:"
const DURABLE_CLOSED_NEXT_CHECKPOINT_PREFIX = "closed-next:v1:"
const SYNC_INVENTORY_DIGEST_LENGTH = 64
const RETRY_DELAY_SECONDS = 30

type PullRequestStatus = "OPEN" | "CLOSED"

interface SyncCursor {
  readonly status: PullRequestStatus
  readonly nextToken: string | null
  readonly inventoryDigest: string | null
}

/** Secret-free production adapter configuration. @internal */
export const CodeCommitPluginConfiguration = Schema.Struct({
  profile: Domain.AwsProfileName,
  region: Domain.AwsRegion,
  repositoryName: Domain.RepositoryName,
  runtimeIdentity: Schema.optional(ReadClient.CodeCommitAccountIdentity)
})

const descriptor = {
  contractId: "dev.knpkv.control-center.plugin",
  contractVersion: { major: 1, minor: 0, patch: 0 },
  pluginId: "dev.knpkv.codecommit",
  adapterVersion: { major: 0, minor: 1, patch: 0 },
  displayName: "AWS CodeCommit",
  configurationFields: [
    {
      _tag: "text",
      key: "profile",
      label: "AWS profile",
      description: "Local AWS credential profile resolved by the CodeCommit owning package.",
      required: true
    },
    {
      _tag: "text",
      key: "region",
      label: "AWS region",
      description: "AWS region containing the configured CodeCommit repository.",
      required: true
    },
    {
      _tag: "text",
      key: "repositoryName",
      label: "Repository",
      description: "One CodeCommit repository normalized by this connection.",
      required: true
    }
  ],
  capabilities: [
    "entity.read",
    "sync.incremental",
    "action.propose",
    "action.execute",
    "action.reconcile",
    "diff.inventory",
    "diff.content"
  ].map((capabilityId) => ({
    capabilityId,
    supportedVersions: capabilityId === "diff.inventory" || capabilityId === "diff.content"
      ? [1, 2]
      : [1],
    requirement: "required"
  }))
} satisfies unknown

/** Current persisted descriptor snapshot used by first-party compatibility checks. @internal */
export const codeCommitPluginDescriptor = descriptor

const output = <S extends Schema.Codec<unknown, unknown, never, never>, UnparsedInput>(
  operation: string,
  schema: S,
  value: UnparsedInput
): Effect.Effect<S["Type"], PluginMalformedResponseFailure> =>
  Schema.decodeUnknownEffect(schema)(value).pipe(
    Effect.mapError(() =>
      new PluginMalformedResponseFailure({
        operation,
        diagnosticCode: "codecommit-normalization-invalid"
      })
    )
  )

const causeHasTag = (cause: unknown, tags: ReadonlyArray<string>): boolean =>
  tags.some((tag) => Predicate.isTagged(cause, tag))

const failRead = Effect.fn("CodeCommitPlugin.failRead")(function*(
  operation: string,
  error: ReadClient.CodeCommitReadError
): Effect.fn.Return<never, PluginFailure> {
  switch (error._tag) {
    case "AwsCredentialError":
      return yield* new PluginAuthenticationFailure({ operation })
    case "AwsThrottleError": {
      const currentTimeMillis = yield* Clock.currentTimeMillis
      return yield* new PluginRateLimitFailure({
        operation,
        retryAt: DateTime.add(DateTime.makeUnsafe(currentTimeMillis), { seconds: RETRY_DELAY_SECONDS })
      })
    }
    case "CodeCommitMalformedResponseError":
      return yield* new PluginMalformedResponseFailure({ operation, diagnosticCode: error.diagnosticCode })
    case "CodeCommitBlobTooLargeError":
      return yield* new PluginMalformedResponseFailure({
        operation,
        diagnosticCode: "codecommit-blob-too-large"
      })
    case "CodeCommitReadNotFoundError":
      return yield* new PluginConfigurationFailure({ diagnosticCode: "codecommit-provider-object-not-found" })
    case "AwsApiError": {
      if (isCredentialInvalidCause(error.cause)) {
        return yield* new PluginAuthenticationFailure({ operation })
      }
      if (causeHasTag(error.cause, ["AccessDeniedException", "EncryptionKeyAccessDeniedException"])) {
        return yield* new PluginAuthorizationFailure({ operation })
      }
      if (isThrottleCause(error.cause)) {
        const currentTimeMillis = yield* Clock.currentTimeMillis
        return yield* new PluginRateLimitFailure({
          operation,
          retryAt: DateTime.add(DateTime.makeUnsafe(currentTimeMillis), { seconds: RETRY_DELAY_SECONDS })
        })
      }
      if (causeHasTag(error.cause, ["TimeoutError"])) {
        return yield* new PluginTimeoutFailure({ operation })
      }
      return yield* new PluginOutageFailure({ operation })
    }
  }
})

const failReview = Effect.fn("CodeCommitPlugin.failReview")(function*(
  operation: string,
  error: ReviewClient.CodeCommitReviewError,
  ambiguousOutcome: PluginActionReconciliationKey | null
): Effect.fn.Return<never, PluginFailure> {
  switch (error._tag) {
    case "AwsCredentialError":
      return yield* new PluginAuthenticationFailure({ operation })
    case "AwsThrottleError": {
      if (ambiguousOutcome !== null) {
        return yield* new PluginUnknownOutcomeFailure({
          operation,
          reconciliationKey: ambiguousOutcome
        })
      }
      const currentTimeMillis = yield* Clock.currentTimeMillis
      return yield* new PluginRateLimitFailure({
        operation,
        retryAt: DateTime.add(DateTime.makeUnsafe(currentTimeMillis), { seconds: RETRY_DELAY_SECONDS })
      })
    }
    case "CodeCommitMalformedResponseError":
      if (ambiguousOutcome !== null) {
        return yield* new PluginUnknownOutcomeFailure({
          operation,
          reconciliationKey: ambiguousOutcome
        })
      }
      return yield* new PluginMalformedResponseFailure({
        operation,
        diagnosticCode: error.diagnosticCode
      })
    case "CodeCommitBlobTooLargeError":
      return yield* new PluginMalformedResponseFailure({
        operation,
        diagnosticCode: "codecommit-review-unexpected-blob-read"
      })
    case "CodeCommitReadNotFoundError":
      return yield* new PluginConflictFailure({
        operation,
        diagnosticCode: "codecommit-review-target-not-found"
      })
    case "CodeCommitReviewConflictError":
      return yield* new PluginConflictFailure({
        operation,
        diagnosticCode: `codecommit-${error.reason}`
      })
    case "AwsApiError": {
      if (isCredentialInvalidCause(error.cause)) {
        return yield* new PluginAuthenticationFailure({ operation })
      }
      if (causeHasTag(error.cause, ["AccessDeniedException", "EncryptionKeyAccessDeniedException"])) {
        return yield* new PluginAuthorizationFailure({ operation })
      }
      if (isThrottleCause(error.cause)) {
        if (ambiguousOutcome !== null) {
          return yield* new PluginUnknownOutcomeFailure({
            operation,
            reconciliationKey: ambiguousOutcome
          })
        }
        const currentTimeMillis = yield* Clock.currentTimeMillis
        return yield* new PluginRateLimitFailure({
          operation,
          retryAt: DateTime.add(DateTime.makeUnsafe(currentTimeMillis), { seconds: RETRY_DELAY_SECONDS })
        })
      }
      if (ambiguousOutcome !== null) {
        return yield* new PluginUnknownOutcomeFailure({
          operation,
          reconciliationKey: ambiguousOutcome
        })
      }
      if (causeHasTag(error.cause, ["TimeoutError"])) {
        return yield* new PluginTimeoutFailure({ operation })
      }
      return yield* new PluginOutageFailure({ operation })
    }
  }
})

const isConfirmedReviewRejection = (error: ReviewClient.CodeCommitReviewError): boolean => {
  switch (error._tag) {
    case "CodeCommitReadNotFoundError":
    case "CodeCommitReviewConflictError":
      return true
    case "AwsCredentialError":
    case "AwsThrottleError":
    case "CodeCommitBlobTooLargeError":
    case "CodeCommitMalformedResponseError":
      return false
    case "AwsApiError":
      return causeHasTag(error.cause, [
        "IdempotencyParameterMismatchException",
        "InvalidFileLocationException",
        "InvalidFilePositionException",
        "InvalidPathException",
        "InvalidRelativeFileVersionEnumException",
        "MaximumNumberOfApprovalsExceededException",
        "PathDoesNotExistException",
        "PullRequestCannotBeApprovedByAuthorException"
      ])
  }
}

const isPostIntentReviewFailure = (error: ReviewClient.CodeCommitReviewError): boolean =>
  "operation" in error && [
    "post-comment",
    "postPullRequestComment",
    "update-approval",
    "updatePullRequestApprovalState"
  ].includes(error.operation)

const unsupported = (
  capabilityId: "action.cancel" | "diff.content"
) =>
  new PluginUnsupportedCapabilityFailure({
    capabilityId,
    requestedVersion: 1,
    diagnosticCode: "codecommit-adapter-capability-not-offered"
  })

const ReviewCommentPayload = Schema.Struct({
  content: Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty(), Schema.isMaxLength(10_100))
})

const ReviewCommentLocation = Schema.Struct(ReviewClient.CodeCommitReviewLocation.fields)

const InlineReviewCommentPayload = Schema.Struct({
  ...ReviewCommentPayload.fields,
  location: Schema.optionalKey(ReviewCommentLocation)
})

const RequestReviewPayload = Schema.Struct({
  reviewerArns: Schema.Array(
    Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty(), Schema.isMaxLength(2_048))
  ).check(Schema.isNonEmpty(), Schema.isUnique(), Schema.isMaxLength(50)),
  message: Schema.optional(
    Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty(), Schema.isMaxLength(8_192))
  )
})

const EmptyPayload = Schema.Struct({})
const ReviewCommitId = ReadClient.CodeCommitCommitId.check(Schema.isMaxLength(64))
const ReviewReference = Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty(), Schema.isMaxLength(256))
const ReviewClientRequestToken = Schema.String.check(
  Schema.isTrimmed(),
  Schema.isNonEmpty(),
  Schema.isMaxLength(64)
)
const ReviewCommentId = Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty(), Schema.isMaxLength(512))

const CodeCommitActionPayload = Schema.Union([
  Schema.TaggedStruct("request-review", {
    sourceCommit: ReviewCommitId,
    destinationCommit: ReviewCommitId,
    destinationReference: ReviewReference,
    reviewerArns: RequestReviewPayload.fields.reviewerArns,
    content: ReviewCommentPayload.fields.content,
    clientRequestToken: ReviewClientRequestToken
  }),
  Schema.TaggedStruct("comment", {
    sourceCommit: ReviewCommitId,
    destinationCommit: ReviewCommitId,
    destinationReference: ReviewReference,
    content: ReviewCommentPayload.fields.content,
    location: Schema.optionalKey(ReviewCommentLocation),
    clientRequestToken: ReviewClientRequestToken
  }),
  Schema.TaggedStruct("request-changes", {
    sourceCommit: ReviewCommitId,
    destinationCommit: ReviewCommitId,
    destinationReference: ReviewReference,
    content: ReviewCommentPayload.fields.content,
    clientRequestToken: ReviewClientRequestToken
  }),
  Schema.TaggedStruct("update-comment", {
    sourceCommit: ReviewCommitId,
    destinationCommit: ReviewCommitId,
    destinationReference: ReviewReference,
    commentId: ReviewCommentId,
    content: ReviewCommentPayload.fields.content,
    clientRequestToken: ReviewClientRequestToken
  }),
  Schema.TaggedStruct("reply-comment", {
    sourceCommit: ReviewCommitId,
    destinationCommit: ReviewCommitId,
    destinationReference: ReviewReference,
    commentId: ReviewCommentId,
    content: ReviewCommentPayload.fields.content,
    clientRequestToken: ReviewClientRequestToken
  }),
  Schema.TaggedStruct("approve", {
    sourceCommit: ReviewCommitId,
    destinationCommit: ReviewCommitId,
    destinationReference: ReviewReference
  }),
  Schema.TaggedStruct("revoke-approval", {
    sourceCommit: ReviewCommitId,
    destinationCommit: ReviewCommitId,
    destinationReference: ReviewReference
  })
]).pipe(Schema.toTaggedUnion("_tag"))

type CodeCommitActionPayload = typeof CodeCommitActionPayload.Type

/** Review mutations governed by Control Center; TUI-only merge is intentionally excluded. */
type GovernedCodeCommitReviewAction = Exclude<
  ReviewClient.CodeCommitReviewAction,
  { readonly _tag: "merge" }
>

const actionKinds: readonly [
  "request-review",
  "comment",
  "request-changes",
  "update-comment",
  "reply-comment",
  "approve",
  "revoke-approval"
] = [
  "request-review",
  "comment",
  "request-changes",
  "update-comment",
  "reply-comment",
  "approve",
  "revoke-approval"
]

type CodeCommitActionKind = typeof actionKinds[number]

const isActionKind = (value: string): value is CodeCommitActionKind =>
  actionKinds.some((actionKind) => actionKind === value)

const actionSummary = (actionKind: CodeCommitActionKind, pullRequestId: string): string => {
  switch (actionKind) {
    case "request-review":
      return `Request review on CodeCommit pull request #${pullRequestId}`
    case "comment":
      return `Comment on CodeCommit pull request #${pullRequestId}`
    case "request-changes":
      return `Request changes on CodeCommit pull request #${pullRequestId}`
    case "update-comment":
      return `Update a comment on CodeCommit pull request #${pullRequestId}`
    case "reply-comment":
      return `Reply to a comment on CodeCommit pull request #${pullRequestId}`
    case "approve":
      return `Approve CodeCommit pull request #${pullRequestId}`
    case "revoke-approval":
      return `Revoke approval on CodeCommit pull request #${pullRequestId}`
  }
}

const actionImpact = (
  actionKind: CodeCommitActionKind
) => ({
  level: "medium",
  summary: actionKind === "approve" || actionKind === "revoke-approval"
    ? "Changes the signed-in AWS identity's approval state"
    : actionKind === "update-comment"
    ? "Updates an existing durable review comment"
    : actionKind === "reply-comment"
    ? "Adds a durable reply to an existing review comment"
    : "Adds a durable review comment to the pull request"
})

const decodeRequestedPayload = Effect.fn("CodeCommitPlugin.decodeRequestedPayload")(function*(
  actionKind: CodeCommitActionKind,
  payload: ProposePluginActionRequestV1["payload"]
) {
  const schema = actionKind === "request-review"
    ? RequestReviewPayload
    : actionKind === "comment"
    ? InlineReviewCommentPayload
    : actionKind === "request-changes"
    ? ReviewCommentPayload
    : actionKind === "update-comment" || actionKind === "reply-comment"
    ? Schema.Struct({
      ...ReviewCommentPayload.fields,
      commentId: ReviewCommentId
    })
    : EmptyPayload
  return yield* Schema.decodeUnknownEffect(Schema.toType(schema))(payload).pipe(
    Effect.mapError(() => new PluginConfigurationFailure({ diagnosticCode: "codecommit-action-payload-invalid" }))
  )
})

const reviewRequestContent = (
  payload: typeof RequestReviewPayload.Type
): string => {
  const reviewers = payload.reviewerArns.map((reviewerArn) => `- ${reviewerArn}`).join("\n")
  return `${
    payload.message === undefined ? "Review requested." : payload.message
  }\n\nRequested reviewers:\n${reviewers}`
}

const decodeNormalizedActionPayload = <UnparsedInput>(
  value: UnparsedInput
): Effect.Effect<CodeCommitActionPayload, PluginConfigurationFailure> =>
  Schema.decodeUnknownEffect(Schema.toType(CodeCommitActionPayload))(value).pipe(
    Effect.mapError(() => new PluginConfigurationFailure({ diagnosticCode: "codecommit-action-payload-invalid" }))
  )

const commentClientRequestToken = Effect.fn("CodeCommitPlugin.commentClientRequestToken")(function*(
  actionKind: "comment" | "request-changes" | "request-review" | "update-comment" | "reply-comment",
  content: string,
  pullRequest: ReadClient.CodeCommitPullRequestRevision,
  cryptoService: Crypto.Crypto,
  location?: typeof ReviewCommentLocation.Type,
  commentId?: string
) {
  return yield* digestGovernedActionPayload({
    actionKind,
    repositoryName: pullRequest.repositoryName,
    pullRequestId: pullRequest.pullRequestId,
    revisionId: pullRequest.revisionId,
    sourceCommit: pullRequest.sourceCommit,
    destinationCommit: pullRequest.destinationCommit,
    content,
    ...(!(commentId === undefined) && { commentId }),
    ...(!(location === undefined) && { location })
  }).pipe(
    Effect.provideService(Crypto.Crypto, cryptoService),
    Effect.mapError(() => new PluginOutageFailure({ operation: "propose-action" }))
  )
})

const normalizeActionPayload = Effect.fn("CodeCommitPlugin.normalizeActionPayload")(function*(
  actionKind: CodeCommitActionKind,
  payload: ProposePluginActionRequestV1["payload"],
  pullRequest: ReadClient.CodeCommitPullRequestRevision,
  cryptoService: Crypto.Crypto
): Effect.fn.Return<CodeCommitActionPayload, PluginConfigurationFailure | PluginOutageFailure> {
  const requested = yield* decodeRequestedPayload(actionKind, payload)
  switch (actionKind) {
    case "request-review": {
      const decoded = yield* Schema.decodeUnknownEffect(Schema.toType(RequestReviewPayload))(requested).pipe(
        Effect.mapError(() => new PluginConfigurationFailure({ diagnosticCode: "codecommit-action-payload-invalid" }))
      )
      const content = reviewRequestContent(decoded)
      return yield* decodeNormalizedActionPayload({
        _tag: actionKind,
        sourceCommit: pullRequest.sourceCommit,
        destinationCommit: pullRequest.destinationCommit,
        destinationReference: pullRequest.destinationReference,
        reviewerArns: decoded.reviewerArns,
        content,
        clientRequestToken: yield* commentClientRequestToken(actionKind, content, pullRequest, cryptoService)
      })
    }
    case "comment": {
      const decoded = yield* Schema.decodeUnknownEffect(Schema.toType(InlineReviewCommentPayload))(requested).pipe(
        Effect.mapError(() => new PluginConfigurationFailure({ diagnosticCode: "codecommit-action-payload-invalid" }))
      )
      return yield* decodeNormalizedActionPayload({
        _tag: actionKind,
        sourceCommit: pullRequest.sourceCommit,
        destinationCommit: pullRequest.destinationCommit,
        destinationReference: pullRequest.destinationReference,
        content: decoded.content,
        ...(!(decoded.location === undefined) && { location: decoded.location }),
        clientRequestToken: yield* commentClientRequestToken(
          actionKind,
          decoded.content,
          pullRequest,
          cryptoService,
          decoded.location
        )
      })
    }
    case "request-changes": {
      const decoded = yield* Schema.decodeUnknownEffect(Schema.toType(ReviewCommentPayload))(requested).pipe(
        Effect.mapError(() => new PluginConfigurationFailure({ diagnosticCode: "codecommit-action-payload-invalid" }))
      )
      return yield* decodeNormalizedActionPayload({
        _tag: actionKind,
        sourceCommit: pullRequest.sourceCommit,
        destinationCommit: pullRequest.destinationCommit,
        destinationReference: pullRequest.destinationReference,
        content: decoded.content,
        clientRequestToken: yield* commentClientRequestToken(actionKind, decoded.content, pullRequest, cryptoService)
      })
    }
    case "update-comment":
    case "reply-comment": {
      const decoded = yield* Schema.decodeUnknownEffect(Schema.toType(Schema.Struct({
        ...ReviewCommentPayload.fields,
        commentId: ReviewCommentId
      })))(requested).pipe(
        Effect.mapError(() => new PluginConfigurationFailure({ diagnosticCode: "codecommit-action-payload-invalid" }))
      )
      return yield* decodeNormalizedActionPayload({
        _tag: actionKind,
        sourceCommit: pullRequest.sourceCommit,
        destinationCommit: pullRequest.destinationCommit,
        destinationReference: pullRequest.destinationReference,
        commentId: decoded.commentId,
        content: decoded.content,
        clientRequestToken: yield* commentClientRequestToken(
          actionKind,
          decoded.content,
          pullRequest,
          cryptoService,
          undefined,
          decoded.commentId
        )
      })
    }
    case "approve":
    case "revoke-approval":
      return yield* decodeNormalizedActionPayload({
        _tag: actionKind,
        sourceCommit: pullRequest.sourceCommit,
        destinationCommit: pullRequest.destinationCommit,
        destinationReference: pullRequest.destinationReference
      })
  }
})

const ReconciliationLocatorWireV1 = Schema.Tuple([
  Schema.Literals(actionKinds),
  Domain.PullRequestId.check(Schema.isMaxLength(64)),
  Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty(), Schema.isMaxLength(64)),
  ReviewCommitId,
  ReviewCommitId,
  Schema.NullOr(Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty(), Schema.isMaxLength(64)))
]).check(
  Schema.makeFilter(
    ([actionKind, _pullRequestId, _revisionId, _sourceCommit, _destinationCommit, clientRequestToken]) =>
      actionKind === "request-review" || actionKind === "comment" || actionKind === "request-changes" ||
        actionKind === "update-comment" || actionKind === "reply-comment"
        ? clientRequestToken !== null
        : clientRequestToken === null,
    { expected: "a comment token only for comment-backed review actions" }
  )
)

const ReconciliationLocatorWireV2 = Schema.Tuple([
  Schema.Literals(actionKinds),
  Domain.PullRequestId.check(Schema.isMaxLength(64)),
  Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty(), Schema.isMaxLength(64)),
  ReviewCommitId,
  ReviewCommitId,
  Schema.NullOr(Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty(), Schema.isMaxLength(64))),
  Schema.NullOr(ReviewCommentId)
]).check(
  Schema.makeFilter(
    ([actionKind, _pullRequestId, _revisionId, _sourceCommit, _destinationCommit, clientRequestToken, commentId]) =>
      (actionKind === "request-review" || actionKind === "comment" || actionKind === "request-changes" ||
          actionKind === "update-comment" || actionKind === "reply-comment")
        ? clientRequestToken !== null &&
          (actionKind === "update-comment" || actionKind === "reply-comment" ? commentId !== null : commentId === null)
        : clientRequestToken === null && commentId === null,
    { expected: "comment identity fields must match the review action" }
  )
)

interface ReconciliationLocator {
  readonly actionKind: CodeCommitActionKind
  readonly pullRequestId: Domain.PullRequestId
  readonly revisionId: string
  readonly sourceCommit: ReadClient.CodeCommitCommitId
  readonly destinationCommit: ReadClient.CodeCommitCommitId
  readonly clientRequestToken: string | null
  /**
   * Provider-issued opaque comment coordinate. It is persisted in the local
   * publication record and in the server-private `ccmt:v2` locator, then
   * emitted only in authenticated server action payloads; it must not enter
   * browser state, synchronized entities, or diff URLs.
   */
  readonly commentId: string | null
}

const encodeReconciliationLocator = (
  locator: ReconciliationLocator
): PluginActionReconciliationKey => {
  const values = [
    locator.actionKind,
    locator.pullRequestId,
    locator.revisionId,
    locator.sourceCommit,
    locator.destinationCommit,
    locator.clientRequestToken
  ]
  if (locator.commentId === null) {
    return PluginActionReconciliationKey.make(`ccmt:v1:${Base64Url.encode(JSON.stringify(values))}`)
  }
  return PluginActionReconciliationKey.make(
    `ccmt:v2:${Base64Url.encode(JSON.stringify([...values, locator.commentId]))}`
  )
}

const decodeReconciliationLocator = (
  key: PluginActionReconciliationKey
): Effect.Effect<ReconciliationLocator, PluginConfigurationFailure> => {
  const isV2 = key.startsWith("ccmt:v2:")
  const encoded = isV2
    ? key.slice("ccmt:v2:".length)
    : key.startsWith("ccmt:v1:")
    ? key.slice("ccmt:v1:".length)
    : ""
  const decoded = Base64Url.decodeString(encoded)
  if (Result.isFailure(decoded)) {
    return Effect.fail(
      new PluginConfigurationFailure({
        diagnosticCode: "codecommit-reconciliation-key-invalid"
      })
    )
  }
  const wire = isV2 ? ReconciliationLocatorWireV2 : ReconciliationLocatorWireV1
  return Schema.decodeUnknownEffect(Schema.fromJsonString(wire))(decoded.success).pipe(
    Effect.map((value) =>
      value.length === 7
        ? {
          actionKind: value[0],
          pullRequestId: value[1],
          revisionId: value[2],
          sourceCommit: value[3],
          destinationCommit: value[4],
          clientRequestToken: value[5],
          commentId: value[6]
        }
        : {
          actionKind: value[0],
          pullRequestId: value[1],
          revisionId: value[2],
          sourceCommit: value[3],
          destinationCommit: value[4],
          clientRequestToken: value[5],
          commentId: null
        }
    ),
    Effect.mapError(() => new PluginConfigurationFailure({ diagnosticCode: "codecommit-reconciliation-key-invalid" }))
  )
}

const actionFromPayload = (
  account: ReadClient.CodeCommitReadAccount,
  repositoryName: Domain.RepositoryName,
  pullRequestId: Domain.PullRequestId,
  revisionId: string,
  payload: CodeCommitActionPayload
): GovernedCodeCommitReviewAction => {
  const target = {
    account,
    repositoryName,
    pullRequestId,
    revisionId,
    sourceCommit: payload.sourceCommit,
    destinationCommit: payload.destinationCommit,
    destinationReference: payload.destinationReference
  }
  switch (payload._tag) {
    case "request-review":
    case "request-changes":
      return {
        _tag: payload._tag,
        target,
        content: payload.content,
        clientRequestToken: payload.clientRequestToken
      }
    case "comment":
      return {
        _tag: payload._tag,
        target,
        content: payload.content,
        clientRequestToken: payload.clientRequestToken,
        ...(!(payload.location === undefined) && { location: payload.location })
      }
    case "update-comment":
    case "reply-comment":
      return {
        _tag: payload._tag,
        target,
        commentId: payload.commentId,
        content: payload.content,
        clientRequestToken: payload.clientRequestToken
      }
    case "approve":
    case "revoke-approval":
      return { _tag: payload._tag, target }
  }
}

const actionFromLocator = (
  account: ReadClient.CodeCommitReadAccount,
  repositoryName: Domain.RepositoryName,
  locator: ReconciliationLocator
): GovernedCodeCommitReviewAction => {
  const target = {
    account,
    repositoryName,
    pullRequestId: locator.pullRequestId,
    revisionId: locator.revisionId,
    sourceCommit: locator.sourceCommit,
    destinationCommit: locator.destinationCommit,
    destinationReference: "refs/heads/reconciliation-only"
  }
  switch (locator.actionKind) {
    case "request-review":
    case "comment":
    case "request-changes":
      return {
        _tag: locator.actionKind,
        target,
        content: "Reconcile the previously dispatched review comment",
        clientRequestToken: locator.clientRequestToken ?? "invalid-missing-client-request-token"
      }
    case "update-comment":
    case "reply-comment":
      return {
        _tag: locator.actionKind,
        target,
        commentId: locator.commentId ?? "invalid-missing-comment-id",
        content: "Reconcile the previously dispatched review comment",
        clientRequestToken: locator.clientRequestToken ?? "invalid-missing-client-request-token"
      }
    case "approve":
    case "revoke-approval":
      return { _tag: locator.actionKind, target }
  }
}

const locatorForAction = (
  action: GovernedCodeCommitReviewAction
): PluginActionReconciliationKey =>
  encodeReconciliationLocator({
    actionKind: action._tag,
    pullRequestId: action.target.pullRequestId,
    revisionId: action.target.revisionId,
    sourceCommit: action.target.sourceCommit,
    destinationCommit: action.target.destinationCommit,
    clientRequestToken: action._tag === "request-review" ||
        action._tag === "comment" ||
        action._tag === "request-changes" ||
        action._tag === "update-comment" ||
        action._tag === "reply-comment"
      ? action.clientRequestToken
      : null,
    commentId: action._tag === "update-comment" || action._tag === "reply-comment"
      ? action.commentId
      : null
  })

const decodeAuthorizedAction = Effect.fn("CodeCommitPlugin.decodeAuthorizedAction")(function*(
  account: ReadClient.CodeCommitReadAccount,
  repositoryName: Domain.RepositoryName,
  request: AuthorizedPluginActionV1
) {
  const proposal = request.proposal
  if (
    proposal.request.target.entityType !== "pull-request" ||
    !isActionKind(proposal.request.actionKind)
  ) {
    return yield* new PluginConfigurationFailure({
      diagnosticCode: "codecommit-action-kind-or-target-invalid"
    })
  }
  const payload = yield* Schema.decodeUnknownEffect(Schema.toType(CodeCommitActionPayload))(
    proposal.request.payload
  ).pipe(
    Effect.mapError(() => new PluginConfigurationFailure({ diagnosticCode: "codecommit-action-payload-invalid" }))
  )
  if (payload._tag !== proposal.request.actionKind) {
    return yield* new PluginConfigurationFailure({
      diagnosticCode: "codecommit-action-kind-payload-mismatch"
    })
  }
  const pullRequestId = yield* Schema.decodeUnknownEffect(Domain.PullRequestId)(
    proposal.request.target.vendorImmutableId
  ).pipe(
    Effect.mapError(() => new PluginConfigurationFailure({ diagnosticCode: "codecommit-pull-request-id-invalid" }))
  )
  return actionFromPayload(
    account,
    repositoryName,
    pullRequestId,
    proposal.request.expectedRevision,
    payload
  )
})

const now = Clock.currentTimeMillis.pipe(Effect.map(DateTime.makeUnsafe))

const consoleRepositoryUrl = (region: string, repositoryName: string): string =>
  `https://${region}.console.aws.amazon.com/codesuite/codecommit/repositories/${repositoryName}/browse`

const pullRequestSourceUrl = (
  configuration: typeof CodeCommitPluginConfiguration.Type,
  pullRequestId: string
): string => {
  // This URL is part of the immutable persisted event payload. Keep the legacy
  // commercial host stable for replay compatibility; browser handoff derives a
  // partition-correct URL from the typed provider coordinates instead.
  const { region, repositoryName } = configuration
  return `https://${region}.console.aws.amazon.com/codesuite/codecommit/repositories/${repositoryName}/pull-requests/${pullRequestId}?region=${region}`
}

const toPullRequestEvent = (
  configuration: typeof CodeCommitPluginConfiguration.Type,
  pullRequest: ReadClient.CodeCommitPullRequestRevision
) => ({
  _tag: "UpsertEntity",
  eventId:
    `${configuration.repositoryName}:pull-request:${pullRequest.pullRequestId}:${pullRequest.revisionId}:${pullRequest.status}:${pullRequest.lastActivityDate.toISOString()}`,
  observedAt: pullRequest.lastActivityDate.toISOString(),
  revision: pullRequest.revisionId,
  entityType: "pull-request",
  vendorImmutableId: pullRequest.pullRequestId,
  sourceUrl: pullRequestSourceUrl(configuration, pullRequest.pullRequestId),
  title: pullRequest.title,
  attributes: {
    repository: pullRequest.repositoryName,
    description: pullRequest.description ?? null,
    authorArn: pullRequest.authorArn,
    status: pullRequest.status,
    sourceBranch: pullRequest.sourceReference.replace(/^refs\/heads\//u, ""),
    targetBranch: pullRequest.destinationReference.replace(/^refs\/heads\//u, ""),
    headRevision: pullRequest.sourceCommit,
    baseRevision: pullRequest.destinationCommit,
    mergeBase: pullRequest.mergeBase,
    creationDate: pullRequest.creationDate.toISOString(),
    lastActivityDate: pullRequest.lastActivityDate.toISOString()
  }
})

const syncCursorFromCheckpoint = (
  checkpoint: PluginSyncRequestV1["checkpoint"]
): Effect.Effect<SyncCursor, PluginConfigurationFailure> => {
  if (
    checkpoint === null ||
    checkpoint === COMPLETED_CHECKPOINT ||
    (
      checkpoint.startsWith(DURABLE_COMPLETED_CHECKPOINT_PREFIX) &&
      /^[0-9a-f]{64}$/u.test(checkpoint.slice(DURABLE_COMPLETED_CHECKPOINT_PREFIX.length))
    )
  ) {
    return Effect.succeed({ status: "OPEN", nextToken: null, inventoryDigest: null })
  }
  if (checkpoint.startsWith(DURABLE_CLOSED_CHECKPOINT_PREFIX)) {
    const inventoryDigest = checkpoint.slice(DURABLE_CLOSED_CHECKPOINT_PREFIX.length)
    return /^[0-9a-f]{64}$/u.test(inventoryDigest)
      ? Effect.succeed({ status: "CLOSED", nextToken: null, inventoryDigest })
      : Effect.fail(new PluginConfigurationFailure({ diagnosticCode: "codecommit-sync-checkpoint-invalid" }))
  }
  if (checkpoint === CLOSED_CHECKPOINT) {
    return Effect.succeed({ status: "CLOSED", nextToken: null, inventoryDigest: null })
  }
  const durablePagePrefixes: ReadonlyArray<readonly [string, PullRequestStatus]> = [
    [DURABLE_NEXT_CHECKPOINT_PREFIX, "OPEN"],
    [DURABLE_CLOSED_NEXT_CHECKPOINT_PREFIX, "CLOSED"]
  ]
  for (
    const [prefix, status] of durablePagePrefixes
  ) {
    if (!checkpoint.startsWith(prefix)) continue
    const payload = checkpoint.slice(prefix.length)
    const separator = payload.indexOf(":")
    const inventoryDigest = payload.slice(0, separator)
    const nextToken = payload.slice(separator + 1)
    return separator === SYNC_INVENTORY_DIGEST_LENGTH &&
        /^[0-9a-f]{64}$/u.test(inventoryDigest) &&
        nextToken.length > 0
      ? Effect.succeed({ status, nextToken, inventoryDigest })
      : Effect.fail(new PluginConfigurationFailure({ diagnosticCode: "codecommit-sync-checkpoint-invalid" }))
  }
  if (checkpoint.startsWith(NEXT_CHECKPOINT_PREFIX)) {
    const token = checkpoint.slice(NEXT_CHECKPOINT_PREFIX.length)
    return token.length > 0
      ? Effect.succeed({ status: "OPEN", nextToken: token, inventoryDigest: null })
      : Effect.fail(new PluginConfigurationFailure({ diagnosticCode: "codecommit-sync-checkpoint-invalid" }))
  }
  if (checkpoint.startsWith(CLOSED_NEXT_CHECKPOINT_PREFIX)) {
    const token = checkpoint.slice(CLOSED_NEXT_CHECKPOINT_PREFIX.length)
    return token.length > 0
      ? Effect.succeed({ status: "CLOSED", nextToken: token, inventoryDigest: null })
      : Effect.fail(new PluginConfigurationFailure({ diagnosticCode: "codecommit-sync-checkpoint-invalid" }))
  }
  return Effect.fail(new PluginConfigurationFailure({ diagnosticCode: "codecommit-sync-checkpoint-invalid" }))
}

const checkpointFromSyncCursor = (cursor: SyncCursor | null, inventoryDigest: string): string => {
  if (cursor === null) return `${DURABLE_COMPLETED_CHECKPOINT_PREFIX}${inventoryDigest}`
  if (cursor.nextToken === null) return `${DURABLE_CLOSED_CHECKPOINT_PREFIX}${inventoryDigest}`
  return cursor.status === "OPEN"
    ? `${DURABLE_NEXT_CHECKPOINT_PREFIX}${inventoryDigest}:${cursor.nextToken}`
    : `${DURABLE_CLOSED_NEXT_CHECKPOINT_PREFIX}${inventoryDigest}:${cursor.nextToken}`
}

/** Only the completed inventory restarts at OPEN without a continuation token. @internal */
export const codeCommitInventoryIsComplete = Effect.fn("CodeCommitPlugin.inventoryIsComplete")(function*(
  checkpoint: PluginSyncRequestV1["checkpoint"]
) {
  if (checkpoint === null) return false
  const cursor = yield* syncCursorFromCheckpoint(checkpoint)
  return cursor.status === "OPEN" && cursor.nextToken === null
})

const nextSyncCursor = (
  status: PullRequestStatus,
  nextToken: string | null,
  inventoryDigest: string
): SyncCursor | null => {
  if (nextToken !== null) return { status, nextToken, inventoryDigest }
  return status === "OPEN" ? { status: "CLOSED", nextToken: null, inventoryDigest } : null
}

const digestSyncInventory = Effect.fn("CodeCommitPlugin.digestSyncInventory")(function*(
  cryptoService: Crypto.Crypto,
  events: ReadonlyArray<unknown>,
  previousInventoryDigest: string | null
) {
  const serialized = JSON.stringify({ events, previousInventoryDigest })
  const bytes = yield* Effect.fromResult(
    Base64.decode(Base64.encode(serialized))
  ).pipe(
    Effect.mapError(() => new PluginOutageFailure({ operation: "sync" }))
  )
  const digest = yield* cryptoService.digest("SHA-256", bytes).pipe(
    Effect.mapError(() => new PluginOutageFailure({ operation: "sync" }))
  )
  return Hex.encode(digest)
})

const enforceConfiguredRepository = Effect.fn("CodeCommitPlugin.enforceConfiguredRepository")(function*(
  configuredRepositoryName: string,
  pullRequest: ReadClient.CodeCommitPullRequestRevision
) {
  if (pullRequest.repositoryName !== configuredRepositoryName) {
    return yield* new PluginConfigurationFailure({
      diagnosticCode: "codecommit-pull-request-repository-mismatch"
    })
  }
  return pullRequest
})

interface InventoryEntryInput {
  readonly path: string
  readonly previousPath: string | null
  readonly status: "added" | "modified" | "deleted" | "renamed"
  readonly binary: false
  readonly generated: boolean
  readonly oversized: false
}

const inventoryEntry = Effect.fn("CodeCommitPlugin.inventoryEntry")(function*(
  file: ReadClient.CodeCommitChangedFile
): Effect.fn.Return<InventoryEntryInput, PluginMalformedResponseFailure> {
  const path = file.after?.path ?? file.before?.path
  if (path === undefined) {
    return yield* new PluginMalformedResponseFailure({
      operation: "diff-inventory",
      diagnosticCode: "codecommit-changed-file-path-missing"
    })
  }
  return {
    path,
    previousPath: file.status === "renamed" ? file.before?.path ?? null : null,
    status: file.status,
    binary: false,
    generated: ReadClient.classifyCodeCommitFile(path, new Uint8Array()).generated,
    oversized: false
  }
})

const makeConnection = Effect.fn("CodeCommitPlugin.makeConnection")(function*(
  configuration: typeof CodeCommitPluginConfiguration.Type,
  descriptor: PluginConnectionV1["descriptor"]
): Effect.fn.Return<
  { readonly connection: PluginConnectionV1; readonly executor: AuthorizedPluginExecutorV1 },
  PluginFailure,
  Crypto.Crypto | ReadClient.CodeCommitReadClient | ReviewClient.CodeCommitReviewClient
> {
  const readClient = yield* ReadClient.CodeCommitReadClient
  const reviewClient = yield* ReviewClient.CodeCommitReviewClient
  const cryptoService = yield* Crypto.Crypto
  const dispatches = yield* SynchronizedRef.make(HashMap.empty<string, {
    readonly payloadDigest: string
    readonly result: Result.Result<PluginActionDispatchResultV1, PluginFailure>
  }>())
  const account = { profile: configuration.profile, region: configuration.region }
  const runtimeIdentity = configuration.runtimeIdentity ??
    (yield* readClient.discoverAccount(account).pipe(
      Effect.catch((error) => failRead("runtime-identity", error))
    ))
  const verifyRuntimeIdentity = Effect.fn("CodeCommitPlugin.verifyRuntimeIdentity")(function*() {
    const currentIdentity = yield* readClient.discoverAccount(account).pipe(
      Effect.catch((error) => failRead("runtime-identity", error))
    )
    if (
      currentIdentity.accountId !== runtimeIdentity.accountId ||
      currentIdentity.arn !== runtimeIdentity.arn
    ) {
      return yield* new PluginConflictFailure({
        operation: "runtime-identity",
        diagnosticCode: "codecommit-runtime-identity-changed"
      })
    }
  })
  const actionActorIdentity = yield* Schema.decodeUnknownEffect(PluginActionActorIdentityV1)({
    providerId: "codecommit",
    providerAccountId: runtimeIdentity.accountId,
    principal: runtimeIdentity.arn
  }).pipe(
    Effect.mapError(() =>
      new PluginConfigurationFailure({
        diagnosticCode: "codecommit-runtime-identity-invalid"
      })
    )
  )
  const probeRepository = readClient.listPullRequestsPage({
    account,
    repositoryName: configuration.repositoryName,
    status: "OPEN",
    nextToken: null
  }).pipe(
    Effect.catch((error) => failRead("repository-probe", error)),
    Effect.asVoid
  )

  const discover = Effect.gen(function*() {
    const identity = yield* readClient.discoverAccount(account).pipe(
      Effect.catch((error) => failRead("discover", error))
    )
    yield* probeRepository
    const discoveredAt = yield* now
    return yield* output("discover", PluginDiscoveryV1, {
      account: { providerImmutableId: identity.accountId, displayName: identity.accountId },
      workspace: null,
      resource: {
        providerImmutableId: `${configuration.region}:${configuration.repositoryName}`,
        displayName: configuration.repositoryName
      },
      endpoints: [{
        kind: "web",
        url: consoleRepositoryUrl(configuration.region, configuration.repositoryName),
        label: "CodeCommit repository"
      }],
      discoveredAt: DateTime.formatIso(discoveredAt)
    })
  })

  const health = readClient.discoverAccount(account).pipe(
    Effect.catch((error) => failRead("health", error)),
    Effect.andThen(probeRepository),
    Effect.andThen(now),
    Effect.flatMap((checkedAt) =>
      output("health", PluginHealth, {
        _tag: "healthy",
        checkedAt: DateTime.formatIso(checkedAt)
      })
    )
  )

  const readSyncPage = Effect.fn("CodeCommitPlugin.readSyncPage")(function*(cursor: SyncCursor) {
    const page = yield* readClient.listPullRequestsPage({
      account,
      repositoryName: configuration.repositoryName,
      status: cursor.status,
      nextToken: cursor.nextToken
    }).pipe(Effect.catch((error) => failRead("sync", error)))
    const pullRequests = yield* Effect.forEach(
      page.pullRequests,
      (pullRequest) => enforceConfiguredRepository(configuration.repositoryName, pullRequest)
    )
    const events = pullRequests.map((pullRequest) => toPullRequestEvent(configuration, pullRequest))
    const inventoryDigest = yield* digestSyncInventory(
      cryptoService,
      events,
      cursor.inventoryDigest
    )
    const nextCursor = nextSyncCursor(cursor.status, page.nextToken, inventoryDigest)
    const normalized = yield* output("sync", PluginSyncPageV1, {
      events,
      checkpointAfterPage: checkpointFromSyncCursor(nextCursor, inventoryDigest),
      hasMore: nextCursor !== null
    })
    return { normalized, nextCursor }
  })

  const sync = (request: PluginSyncRequestV1) => {
    if (request.streamKey !== PULL_REQUEST_STREAM_KEY) {
      return Stream.fail(new PluginConfigurationFailure({ diagnosticCode: "codecommit-sync-stream-unsupported" }))
    }
    return Stream.unwrap(
      syncCursorFromCheckpoint(request.checkpoint).pipe(
        Effect.map((initialCursor) =>
          Stream.paginate<SyncCursor, PluginSyncPageV1, PluginFailure>(
            initialCursor,
            (cursor) =>
              readSyncPage(cursor).pipe(
                Effect.map(({ nextCursor, normalized }) => [
                  [normalized],
                  nextCursor === null ? Option.none<SyncCursor>() : Option.some(nextCursor)
                ])
              )
          )
        )
      )
    )
  }

  const readEntity = Effect.fn("CodeCommitPlugin.readEntity")(function*(request: ReadPluginEntityRequestV1) {
    if (request.entityType !== "pull-request") {
      return yield* new PluginUnsupportedCapabilityFailure({
        capabilityId: "entity.read",
        requestedVersion: 1,
        diagnosticCode: "codecommit-entity-type-unsupported"
      })
    }
    const result = yield* readClient.getPullRequest({
      account,
      pullRequestId: request.vendorImmutableId
    }).pipe(Effect.result)
    if (result._tag === "Failure") {
      if (result.failure._tag === "CodeCommitReadNotFoundError") {
        const observedAt = yield* now
        return yield* output("read-entity", ReadPluginEntityResultV1, {
          _tag: "missing",
          reference: request,
          observedAt: DateTime.formatIso(observedAt)
        })
      }
      return yield* failRead("read-entity", result.failure)
    }
    const pullRequest = yield* enforceConfiguredRepository(configuration.repositoryName, result.success)
    const event = toPullRequestEvent(configuration, pullRequest)
    return yield* output("read-entity", ReadPluginEntityResultV1, { _tag: "found", event })
  })

  const pullRequestForDiff = Effect.fn("CodeCommitPlugin.pullRequestForDiff")(function*(
    request: DiffInventoryPageRequestV1["entity"]
  ) {
    const pullRequest = yield* readClient.getPullRequest({
      account,
      pullRequestId: request.vendorImmutableId
    }).pipe(Effect.catch((error) => failRead("diff-revision", error)))
    yield* enforceConfiguredRepository(configuration.repositoryName, pullRequest)
    return pullRequest
  })

  const readInventoryPage = Effect.fn("CodeCommitPlugin.readInventoryPage")(function*(
    request: DiffInventoryPageRequestV1
  ) {
    if (request.entity.entityType !== "pull-request") {
      return yield* new PluginUnsupportedCapabilityFailure({
        capabilityId: "diff.inventory",
        requestedVersion: 1,
        diagnosticCode: "codecommit-diff-entity-type-unsupported"
      })
    }
    const pullRequest = yield* pullRequestForDiff(request.entity)
    const page = yield* readClient.getChangedFilesPage({
      account,
      repositoryName: configuration.repositoryName,
      beforeCommitSpecifier: pullRequest.destinationCommit,
      afterCommitSpecifier: pullRequest.sourceCommit,
      nextToken: request.cursor
    }).pipe(Effect.catch((error) => failRead("diff-inventory", error)))
    const entries = yield* Effect.forEach(page.files, inventoryEntry)
    return yield* output("diff-inventory", DiffInventoryPageV1, {
      entries,
      nextCursor: page.nextToken
    })
  })

  const readInventoryPageV2 = Effect.fn("CodeCommitPlugin.readInventoryPageV2")(function*(
    request: DiffInventoryPageRequestV2
  ) {
    if (request.entity.entityType !== "pull-request") {
      return yield* new PluginUnsupportedCapabilityFailure({
        capabilityId: "diff.inventory",
        requestedVersion: 2,
        diagnosticCode: "codecommit-diff-entity-type-unsupported"
      })
    }
    yield* pullRequestForDiff(request.entity)
    const page = yield* readClient.getChangedFilesPage({
      account,
      repositoryName: configuration.repositoryName,
      beforeCommitSpecifier: request.baseRevision,
      afterCommitSpecifier: request.headRevision,
      nextToken: request.cursor
    }).pipe(Effect.catch((error) => failRead("diff-inventory", error)))
    const entries = yield* Effect.forEach(page.files, inventoryEntry)
    return yield* output("diff-inventory", DiffInventoryPageV1, {
      entries,
      nextCursor: page.nextToken
    })
  })

  const findChangedFile = Effect.fn("CodeCommitPlugin.findChangedFile")(function*(
    commits: { readonly baseRevision: string; readonly headRevision: string },
    request: Pick<DiffContentRangeRequestV2, "path" | "previousPath" | "status">
  ) {
    let nextToken: ReadClient.CodeCommitPageToken | null = null
    const seenTokens = new Set<string>()
    for (let pageNumber = 0; pageNumber < 100; pageNumber++) {
      const page: ReadClient.CodeCommitChangedFilesPage = yield* readClient.getChangedFilesPage({
        account,
        repositoryName: configuration.repositoryName,
        beforeCommitSpecifier: commits.baseRevision,
        afterCommitSpecifier: commits.headRevision,
        nextToken
      }).pipe(Effect.catch((error) => failRead("diff-content-inventory", error)))
      for (const candidate of page.files) {
        const entry = yield* inventoryEntry(candidate)
        if (
          entry.path !== request.path ||
          entry.previousPath !== request.previousPath ||
          entry.status !== request.status
        ) continue
        return candidate
      }
      if (page.nextToken === null) return null
      if (seenTokens.has(page.nextToken)) {
        return yield* new PluginOutageFailure({ operation: "diff-content-inventory-cursor-cycle" })
      }
      seenTokens.add(page.nextToken)
      nextToken = page.nextToken
    }
    return yield* new PluginOutageFailure({ operation: "diff-content-inventory-page-limit" })
  })

  const readContentRangeAt = Effect.fn("CodeCommitPlugin.readContentRangeAt")(function*(
    request: DiffContentRangeRequestV2
  ) {
    if (request.entity.entityType !== "pull-request") {
      return yield* new PluginUnsupportedCapabilityFailure({
        capabilityId: "diff.content",
        requestedVersion: 2,
        diagnosticCode: "codecommit-diff-entity-type-unsupported"
      })
    }
    yield* pullRequestForDiff(request.entity)
    const file = yield* findChangedFile(request, request)
    if (file === null) {
      return yield* new PluginConflictFailure({
        operation: "diff-content-entry",
        diagnosticCode: "codecommit-diff-entry-identity-mismatch"
      })
    }
    const metadata = request.side === "before" ? file.before : file.after
    if (metadata === null) {
      return yield* output("diff-content", DiffContentRangeV1, {
        bytesBase64: null,
        totalBytes: null,
        unavailableReason: "missing"
      })
    }
    const blobResult = yield* readClient.getBlob({
      account,
      repositoryName: configuration.repositoryName,
      blobId: metadata.blobId
    }).pipe(Effect.result)
    if (Result.isFailure(blobResult)) {
      if (blobResult.failure._tag === "CodeCommitReadNotFoundError") {
        return yield* new PluginConflictFailure({
          operation: "diff-content",
          diagnosticCode: "codecommit-diff-blob-disappeared"
        })
      }
      if (blobResult.failure._tag !== "CodeCommitBlobTooLargeError") {
        return yield* failRead("diff-content", blobResult.failure)
      }
      return yield* output("diff-content", DiffContentRangeV1, {
        bytesBase64: null,
        totalBytes: blobResult.failure.actualBytes,
        unavailableReason: "oversized"
      })
    }
    const classification = ReadClient.classifyCodeCommitFile(metadata.path, blobResult.success.bytes)
    if (classification.binary || classification.generated) {
      return yield* output("diff-content", DiffContentRangeV1, {
        bytesBase64: null,
        totalBytes: blobResult.success.byteLength,
        unavailableReason: classification.binary ? "binary" : "generated"
      })
    }
    const end = Math.min(blobResult.success.byteLength, request.offset + request.length)
    const bytes = blobResult.success.bytes.slice(Math.min(request.offset, end), end)
    return yield* output("diff-content", DiffContentRangeV1, {
      bytesBase64: Base64.encode(bytes),
      totalBytes: blobResult.success.byteLength,
      unavailableReason: null
    })
  })

  const readContentRange = Effect.fn("CodeCommitPlugin.readContentRange")(function*(
    request: DiffContentRangeRequestV1
  ) {
    if (request.entity.entityType !== "pull-request") {
      return yield* new PluginUnsupportedCapabilityFailure({
        capabilityId: "diff.content",
        requestedVersion: 1,
        diagnosticCode: "codecommit-diff-entity-type-unsupported"
      })
    }
    const pullRequest = yield* pullRequestForDiff(request.entity)
    let candidate: ReadClient.CodeCommitChangedFile | undefined
    let nextToken: ReadClient.CodeCommitPageToken | null = null
    let complete = false
    const seenTokens = new Set<string>()
    for (let pageNumber = 0; pageNumber < 100; pageNumber++) {
      const page: ReadClient.CodeCommitChangedFilesPage = yield* readClient.getChangedFilesPage({
        account,
        repositoryName: configuration.repositoryName,
        beforeCommitSpecifier: pullRequest.destinationCommit,
        afterCommitSpecifier: pullRequest.sourceCommit,
        nextToken
      }).pipe(Effect.catch((error) => failRead("diff-content-inventory", error)))
      candidate = page.files.find((file) => {
        const requested = request.side === "before" ? file.before : file.after
        if (requested?.path === request.path) return true
        return request.side === "before"
          ? file.status === "added" && file.before === null && file.after?.path === request.path
          : file.status === "deleted" && file.after === null && file.before?.path === request.path
      })
      if (candidate !== undefined) break
      if (page.nextToken === null) {
        complete = true
        break
      }
      if (seenTokens.has(page.nextToken)) {
        return yield* new PluginOutageFailure({ operation: "diff-content-inventory-cursor-cycle" })
      }
      seenTokens.add(page.nextToken)
      nextToken = page.nextToken
    }
    if (candidate === undefined && !complete) {
      return yield* new PluginOutageFailure({ operation: "diff-content-inventory-page-limit" })
    }
    if (candidate === undefined) {
      return yield* new PluginConflictFailure({
        operation: "diff-content-entry",
        diagnosticCode: "codecommit-diff-entry-identity-mismatch"
      })
    }
    const entry = yield* inventoryEntry(candidate)
    return yield* Schema.decodeUnknownEffect(DiffContentRangeRequestV2)({
      ...request,
      expectedRevision: Revision.make(pullRequest.revisionId),
      baseRevision: Revision.make(pullRequest.destinationCommit),
      headRevision: Revision.make(pullRequest.sourceCommit),
      path: entry.path,
      previousPath: entry.previousPath,
      status: entry.status
    }).pipe(
      Effect.mapError(() =>
        new PluginMalformedResponseFailure({
          operation: "diff-content",
          diagnosticCode: "codecommit-legacy-diff-request-invalid"
        })
      ),
      Effect.flatMap(readContentRangeAt)
    )
  })

  const proposeAction = Effect.fn("CodeCommitPlugin.proposeAction")(function*(
    request: ProposePluginActionRequestV1
  ) {
    if (request.target.entityType !== "pull-request" || !isActionKind(request.actionKind)) {
      return yield* new PluginUnsupportedCapabilityFailure({
        capabilityId: "action.propose",
        requestedVersion: 1,
        diagnosticCode: "codecommit-action-kind-or-target-unsupported"
      })
    }
    const pullRequest = yield* readClient.getPullRequest({
      account,
      pullRequestId: request.target.vendorImmutableId
    }).pipe(Effect.catch((error) => failRead("propose-action", error)))
    yield* enforceConfiguredRepository(configuration.repositoryName, pullRequest)
    if (pullRequest.status !== "OPEN" || pullRequest.revisionId !== request.expectedRevision) {
      return yield* new PluginConflictFailure({
        operation: "propose-action",
        diagnosticCode: pullRequest.status !== "OPEN"
          ? "codecommit-pull-request-closed"
          : "codecommit-revision-changed"
      })
    }
    const payload = yield* normalizeActionPayload(request.actionKind, request.payload, pullRequest, cryptoService)
    const payloadDigest = yield* digestGovernedActionPayload(payload).pipe(
      Effect.provideService(Crypto.Crypto, cryptoService),
      Effect.mapError(() => new PluginOutageFailure({ operation: "propose-action" }))
    )
    const proposedAt = yield* now
    return yield* output("propose-action", PluginActionProposalV1, {
      proposalKey: `ccmt:${request.actionKind}:${pullRequest.pullRequestId}:${pullRequest.revisionId}:${payloadDigest}`,
      capabilityVersion: 1,
      request: {
        ...request,
        payload
      },
      payloadDigest,
      summary: actionSummary(request.actionKind, pullRequest.pullRequestId),
      impact: actionImpact(request.actionKind),
      proposedAt: DateTime.formatIso(proposedAt)
    })
  })

  const connection: PluginConnectionV1 = {
    descriptor,
    actionActorIdentity: Effect.succeed(actionActorIdentity),
    discover,
    health,
    sync,
    readEntity,
    diff: Option.some({
      readInventoryPage,
      readContentRange,
      readInventoryPageV2,
      readContentRangeV2: readContentRangeAt
    }),
    proposeAction
  }

  const preflight = Effect.fn("CodeCommitPlugin.preflight")(function*(
    request: AuthorizedPluginActionV1
  ) {
    yield* verifyRuntimeIdentity()
    const action = yield* decodeAuthorizedAction(account, configuration.repositoryName, request)
    const result = yield* reviewClient.preflight(action).pipe(Effect.result)
    const checkedAt = yield* now
    if (Result.isSuccess(result)) {
      return yield* output("preflight", PluginActionPreflightV1, {
        _tag: "ready",
        checkedRevision: Revision.make(result.success.revisionId),
        checkedAt: DateTime.formatIso(checkedAt)
      })
    }
    if (
      result.failure._tag === "CodeCommitReviewConflictError" ||
      result.failure._tag === "CodeCommitReadNotFoundError"
    ) {
      return yield* output("preflight", PluginActionPreflightV1, {
        _tag: "blocked",
        reasons: [
          result.failure._tag === "CodeCommitReviewConflictError"
            ? `CodeCommit action blocked: ${result.failure.reason}`
            : "CodeCommit action blocked: review target not found"
        ],
        checkedAt: DateTime.formatIso(checkedAt)
      })
    }
    return yield* failReview("preflight", result.failure, null)
  })

  const dispatchAuthorizedAction = Effect.fn("CodeCommitPlugin.dispatchAuthorizedAction")(function*(
    request: AuthorizedPluginActionV1
  ): Effect.fn.Return<PluginActionDispatchResultV1, PluginFailure> {
    const action = yield* decodeAuthorizedAction(account, configuration.repositoryName, request)
    const reconciliationKey = locatorForAction(action)
    const result = yield* reviewClient.execute(action).pipe(Effect.result)
    const observedAt = yield* now
    if (Result.isFailure(result)) {
      if (!isConfirmedReviewRejection(result.failure)) {
        return yield* failReview(
          "execute-authorized-action",
          result.failure,
          isPostIntentReviewFailure(result.failure) ? reconciliationKey : null
        )
      }
      return {
        _tag: "confirmed",
        receipt: {
          status: "failed",
          providerOperationId: PluginProviderOperationId.make(
            `rejected:${action._tag}:${action.target.pullRequestId}:${action.target.revisionId}`
          ),
          safeSummary: "CodeCommit rejected the authorized review action without applying it",
          observedAt
        }
      } satisfies PluginActionDispatchResultV1
    }
    return {
      _tag: "confirmed",
      receipt: {
        status: "succeeded",
        providerOperationId: PluginProviderOperationId.make(result.success.operationId),
        safeSummary: result.success.summary,
        observedAt
      }
    } satisfies PluginActionDispatchResultV1
  })

  const executeAuthorizedAction = Effect.fn("CodeCommitPlugin.executeAuthorizedAction")(function*(
    request: AuthorizedPluginActionV1
  ) {
    yield* verifyRuntimeIdentity()
    const result = yield* SynchronizedRef.modifyEffect(dispatches, (current) => {
      const previous = HashMap.get(current, request.idempotencyKey)
      if (Option.isSome(previous)) {
        const replay = previous.value.payloadDigest === request.payloadDigest
          ? previous.value.result
          : Result.fail(
            new PluginConflictFailure({
              operation: "execute-authorized-action",
              diagnosticCode: "codecommit-idempotency-payload-mismatch"
            })
          )
        const transition: readonly [typeof replay, typeof current] = [replay, current]
        return Effect.succeed(transition)
      }
      return dispatchAuthorizedAction(request).pipe(
        Effect.result,
        Effect.map((dispatched) => {
          const cache = Result.isSuccess(dispatched) ||
              Predicate.isTagged(dispatched.failure, "PluginUnknownOutcomeFailure")
            ? HashMap.set(current, request.idempotencyKey, {
              payloadDigest: request.payloadDigest,
              result: dispatched
            })
            : current
          const transition: readonly [typeof dispatched, typeof current] = [dispatched, cache]
          return transition
        })
      )
    })
    return Result.isSuccess(result) ? result.success : yield* result.failure
  })

  const reconcile = Effect.fn("CodeCommitPlugin.reconcile")(function*(
    request: PluginActionReconciliationRequestV1
  ) {
    yield* verifyRuntimeIdentity()
    const action = request.reconciliationKey === null
      ? request.authorizedAction === undefined
        ? yield* new PluginConfigurationFailure({
          diagnosticCode: "codecommit-reconciliation-authorized-action-missing"
        })
        : yield* decodeAuthorizedAction(account, configuration.repositoryName, request.authorizedAction)
      : yield* decodeReconciliationLocator(request.reconciliationKey).pipe(
        Effect.map((locator) => actionFromLocator(account, configuration.repositoryName, locator))
      )
    const result = yield* reviewClient.reconcile(action).pipe(
      Effect.catch((error) => failReview("reconcile", error, null))
    )
    const checkedAt = yield* now
    switch (result._tag) {
      case "pending":
        return { _tag: "pending", checkedAt } satisfies PluginActionReconciliationResultV1
      case "succeeded":
        return {
          _tag: "succeeded",
          receipt: {
            status: "succeeded",
            providerOperationId: PluginProviderOperationId.make(result.receipt.operationId),
            safeSummary: result.receipt.summary,
            observedAt: checkedAt
          }
        } satisfies PluginActionReconciliationResultV1
      case "failed":
        return {
          _tag: "failed",
          receipt: {
            status: "failed",
            providerOperationId: PluginProviderOperationId.make(
              `reconciliation:${action.target.pullRequestId}:${action.target.revisionId}`
            ),
            safeSummary: result.summary,
            observedAt: checkedAt
          }
        } satisfies PluginActionReconciliationResultV1
    }
  })

  const executor: AuthorizedPluginExecutorV1 = {
    preflight,
    executeAuthorizedAction,
    requestCancellation: () => Effect.fail(unsupported("action.cancel")),
    reconcile
  }

  return { connection, executor }
})

/** Internal requirement-preserving definition used by the runtime registry and adapter tests. @internal */
export const codeCommitPluginDefinition = definePluginV1({
  rawDescriptor: descriptor,
  configurationSchema: CodeCommitPluginConfiguration,
  capabilityCodecs: {
    entityRead: pluginCapabilityCodecsV1.entityRead,
    syncIncremental: pluginCapabilityCodecsV1.syncIncremental,
    actionPropose: pluginCapabilityCodecsV1.actionPropose,
    actionExecute: pluginCapabilityCodecsV1.actionExecute,
    actionReconcile: pluginCapabilityCodecsV1.actionReconcile,
    diffInventory: pluginCapabilityCodecsV1.diffInventory,
    diffContent: pluginCapabilityCodecsV1.diffContent,
    diffInventoryV2: pluginCapabilityCodecsV1.diffInventoryV2,
    diffContentV2: pluginCapabilityCodecsV1.diffContentV2
  },
  make: ({ configuration, descriptor: negotiatedDescriptor }) => makeConnection(configuration, negotiatedDescriptor)
})

/** Opaque production CodeCommit plugin definition for first-party registration. */
export const CodeCommitPluginDefinition: PluginDefinitionV1 = codeCommitPluginDefinition
