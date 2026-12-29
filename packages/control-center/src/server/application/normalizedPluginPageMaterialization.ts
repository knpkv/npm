import * as Digest from "effect/crypto/Digest"
import * as SecureRandom from "effect/crypto/SecureRandom"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"

import * as Predicate from "effect/Predicate"
import { derivePersonInitials, Person, RoleAssignment } from "../../domain/actors.js"
import {
  DeliveryEntityDetails,
  type DeliveryEntityKind,
  type DeliveryNode,
  type DeliveryRelationship,
  EvidencePredicate,
  EvidenceValue,
  LedgerRevision,
  RelationshipKind
} from "../../domain/deliveryGraph.js"
import type { Freshness, PluginHealth } from "../../domain/freshness.js"
import {
  EntityId,
  EnvironmentId,
  EvidenceClaimId,
  EvidenceId,
  GraphNodeId,
  PersonId,
  type PluginConnectionId,
  RelationshipId,
  ReleaseId,
  RoleAssignmentId,
  type WorkspaceId
} from "../../domain/identifiers.js"
import { NormalizedIssueAttributes } from "../../domain/normalizedIssue.js"
import { NormalizedPluginEventV1, PluginEventId, type PluginSyncPageV1 } from "../../domain/plugins/events.js"
import { Release } from "../../domain/release.js"
import { deriveReleaseRelay } from "../../domain/releaseRelay.js"
import { NormalizationSchemaVersion, type ProviderId, VendorImmutableId } from "../../domain/sourceRevision.js"
import { UtcTimestamp } from "../../domain/utcTimestamp.js"
import type { WorkspaceSettingsV1 } from "../../domain/workspaceSettings.js"
import type { PersistenceOperationFailure, PersistenceService } from "../persistence/Persistence.js"
import { Persistence } from "../persistence/Persistence.js"
import { DeliveryGraphWriteBatch } from "../persistence/repositories/deliveryGraphRepository.js"
import type { EntityRecord, RoleAssignmentRecord } from "../persistence/repositories/models.js"
import { type PluginCacheRecord, type PluginStreamKey } from "../persistence/repositories/pluginRuntimeModels.js"
import type { WorkspaceSettingsRecord } from "../persistence/repositories/workspaceSettingsRepository.js"
import { ConfluencePageAttributesV1 } from "../plugins/confluence/ConfluencePageSchemas.js"
import type { PluginConflictFailure } from "../plugins/failures.js"
import { stableUuid as deriveStableUuid } from "./internal/stableUuid.js"
import {
  affectedPipelineExecutionEvents,
  codePipelineCacheSelectors,
  PipelineEntityAttributeNames,
  pipelineStatus,
  projectPipelineExecution
} from "./pipelineExecutionProjection.js"
import {
  type PluginSynchronizationAuthority,
  verifyPluginSynchronizationAuthority
} from "./pluginSynchronizationAuthority.js"
import { materializeRelationshipInference } from "./relationshipInferenceMaterialization.js"
import { reconcileReleaseTargets } from "./releaseTargetConfiguration.js"

type EntityUpsert = Extract<NormalizedPluginEventV1, { readonly _tag: "UpsertEntity" }>
type PageDetails = Extract<DeliveryEntityDetails, { readonly _tag: "page" }>
type EntityTombstone = Extract<NormalizedPluginEventV1, { readonly _tag: "TombstoneEntity" }>
type EvidenceAppend = Extract<NormalizedPluginEventV1, { readonly _tag: "AppendEvidence" }>
type PersonUpsert = Extract<NormalizedPluginEventV1, { readonly _tag: "UpsertPerson" }>
type RelationshipProposal = Extract<NormalizedPluginEventV1, { readonly _tag: "ProposeRelationship" }>

const isCodePipelineEntityType = (entityType: string): boolean =>
  entityType === "aws.codepipeline.pipeline" ||
  entityType === "aws.codepipeline.execution" ||
  entityType === "aws.codepipeline.stage" ||
  entityType === "aws.codepipeline.action"

const isCodePipelineUpsert = (event: NormalizedPluginEventV1): event is EntityUpsert =>
  event._tag === "UpsertEntity" && isCodePipelineEntityType(event.entityType)

const isCodePipelineTombstone = (event: NormalizedPluginEventV1): event is EntityTombstone =>
  event._tag === "TombstoneEntity" && isCodePipelineEntityType(event.entityType)

const pipelineEntityIdentity = (event: EntityUpsert | EntityTombstone): string =>
  `${event.entityType}\u0000${event.vendorImmutableId}`

interface RelationshipEndpointResolution {
  readonly entity: EntityRecord | null
  readonly kind: DeliveryRelationship["sourceNodeKind"]
  readonly node: DeliveryNode | null
  readonly nodeId: GraphNodeId
  readonly releaseId: ReleaseId | null
}

const OptionalText = Schema.optionalKey(Schema.NullOr(Schema.String))
const OptionalUnknown = Schema.optionalKey(Schema.NullOr(Schema.Unknown))
const NamedText = Schema.Union([
  Schema.String,
  Schema.Struct({ name: Schema.optionalKey(Schema.NullOr(Schema.String)) })
])
const EntityAttributes = Schema.Struct({
  key: OptionalText,
  status: Schema.optionalKey(Schema.NullOr(NamedText)),
  priority: Schema.optionalKey(Schema.NullOr(NamedText)),
  estimatePoints: Schema.optionalKey(Schema.NullOr(Schema.Number)),
  repository: OptionalText,
  sourceBranch: OptionalText,
  targetBranch: OptionalText,
  headRevision: OptionalText,
  baseRevision: OptionalText,
  mergeBase: OptionalText,
  description: OptionalText,
  authorArn: OptionalText,
  creationDate: OptionalUnknown,
  lastActivityDate: OptionalUnknown,
  reviewState: OptionalText,
  spaceKey: OptionalText,
  spaceId: OptionalText,
  currentVersion: Schema.optionalKey(Schema.NullOr(Schema.Number)),
  linkedIssueKeys: Schema.optionalKey(Schema.Array(Schema.String)),
  linkedReleaseVersions: Schema.optionalKey(Schema.Array(Schema.String)),
  environmentId: OptionalText,
  revision: OptionalText,
  durationMinutes: Schema.optionalKey(Schema.NullOr(Schema.Number)),
  billable: Schema.optionalKey(Schema.Boolean),
  locked: Schema.optionalKey(Schema.Boolean),
  approvalState: OptionalText,
  userId: OptionalText,
  projectId: OptionalText,
  interval: Schema.optionalKey(Schema.Struct({
    duration: OptionalText,
    state: OptionalText,
    start: OptionalUnknown,
    end: OptionalUnknown
  }))
})
const LegacyIssueAttributes = Schema.Struct({
  key: OptionalText,
  status: Schema.optionalKey(Schema.NullOr(NamedText)),
  priority: Schema.optionalKey(Schema.NullOr(NamedText)),
  estimatePoints: Schema.optionalKey(Schema.NullOr(Schema.Number))
})
const LegacyIssueAttributeKeys: ReadonlySet<string> = new Set([
  "key",
  "status",
  "priority",
  "estimatePoints",
  "schemaVersion",
  "summary"
])
const CanonicalIssueAttributeKeys: ReadonlySet<string> = new Set(Object.keys(NormalizedIssueAttributes.fields))
const ReleaseAttributes = Schema.Struct({
  serviceName: Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty(), Schema.isMaxLength(200)),
  version: Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty(), Schema.isMaxLength(100)),
  lifecycle: Schema.Literals(["assembling", "candidate", "deploying", "released", "cancelled"])
})
const JiraIssueRelationshipSnapshot = Schema.Struct({
  fixVersions: Schema.Array(Schema.Struct({
    sourceId: Schema.NullOr(Schema.String)
  })),
  truncatedFields: Schema.Array(Schema.String)
})
const EvidenceData = Schema.Struct({
  predicate: Schema.optionalKey(EvidencePredicate),
  value: Schema.optionalKey(EvidenceValue)
})
/** Redacted failure raised before a normalized page can become a canonical projection. */
export class NormalizedPluginPageMaterializationError extends Schema.TaggedError<
  NormalizedPluginPageMaterializationError
>()("NormalizedPluginPageMaterializationError", {
  diagnosticCode: Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty(), Schema.isMaxLength(100)),
  eventId: Schema.NullOr(Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty(), Schema.isMaxLength(512)))
}) {}

const malformed = (diagnosticCode: string, eventId: string | null = null) =>
  new NormalizedPluginPageMaterializationError({ diagnosticCode, eventId })

const decodedAttributes = Effect.fn("NormalizedPluginPageMaterialization.decodeAttributes")(function*(
  event: EntityUpsert
) {
  return yield* Schema.decodeUnknownEffect(EntityAttributes)(event.attributes).pipe(
    Effect.mapError(() => malformed("normalized-entity-attributes-invalid", event.eventId))
  )
})

const bounded = (value: string | null | undefined, fallback: string, maximum: number): string => {
  const normalized = value?.trim()
  return (normalized === undefined || normalized.length === 0 ? fallback : normalized).slice(0, maximum)
}

const optionalBounded = (value: string | null | undefined, maximum: number): string | null => {
  const normalized = value?.trim()
  return normalized === undefined || normalized.length === 0 ? null : normalized.slice(0, maximum)
}

const namedText = (value: typeof NamedText.Type | null | undefined): string | null =>
  Predicate.isString(value) ? value : (value?.name ?? null)

const decodedOptionalEntityTimestamp = Effect.fn(
  "NormalizedPluginPageMaterialization.decodeOptionalEntityTimestamp"
)(function*<UnparsedInput>(
  value: UnparsedInput,
  eventId: string,
  diagnosticCode: string
): Effect.fn.Return<UtcTimestamp | null, NormalizedPluginPageMaterializationError> {
  if (value === null || value === undefined) return null
  return yield* Schema.decodeUnknownEffect(UtcTimestamp)(value).pipe(
    Effect.mapError(() => malformed(diagnosticCode, eventId))
  )
})

const decodedIssueAttributes = Effect.fn("NormalizedPluginPageMaterialization.decodeIssueAttributes")(function*(
  event: EntityUpsert
) {
  const normalized = Schema.decodeUnknownResult(NormalizedIssueAttributes)(event.attributes)
  if (Result.isSuccess(normalized)) return normalized.success
  if (
    Object.keys(event.attributes).some((key) =>
      !LegacyIssueAttributeKeys.has(key) &&
      (!PipelineEntityAttributeNames.has(key) || CanonicalIssueAttributeKeys.has(key))
    )
  ) {
    return yield* malformed("normalized-issue-attributes-invalid", event.eventId)
  }

  const legacy = yield* Schema.decodeUnknownEffect(LegacyIssueAttributes)(event.attributes).pipe(
    Effect.mapError(() => malformed("normalized-issue-attributes-invalid", event.eventId))
  )
  const key = bounded(legacy.key, event.vendorImmutableId, 100)
  return yield* Schema.decodeUnknownEffect(NormalizedIssueAttributes)({
    key,
    status: bounded(namedText(legacy.status), "unknown", 100),
    priority: legacy.priority === null || legacy.priority === undefined
      ? null
      : bounded(namedText(legacy.priority), "unknown", 100),
    estimatePoints: legacy.estimatePoints ?? null
  }).pipe(Effect.mapError(() => malformed("normalized-issue-attributes-invalid", event.eventId)))
})

const decodedPageTimestamp = Effect.fn("NormalizedPluginPageMaterialization.decodePageTimestamp")(function*(
  value: string,
  eventId: string
) {
  return yield* Schema.decodeUnknownEffect(UtcTimestamp)(value).pipe(
    Effect.mapError(() => malformed("normalized-page-timestamp-invalid", eventId))
  )
})

const decodedConfluencePageAttributes = Effect.fn(
  "NormalizedPluginPageMaterialization.decodeConfluencePageAttributes"
)(function*(event: EntityUpsert) {
  if (event.entityType !== "confluence-page") return null
  const decoded = Schema.decodeUnknownResult(ConfluencePageAttributesV1)(event.attributes)
  if (Result.isFailure(decoded)) {
    if (Object.hasOwn(event.attributes, "schemaVersion")) {
      return yield* malformed("normalized-confluence-page-attributes-invalid", event.eventId)
    }
    return null
  }
  const attributes = decoded.success
  const versions = yield* Effect.forEach(attributes.versions, (version) =>
    Effect.gen(function*() {
      return {
        number: version.number,
        createdAt: yield* decodedPageTimestamp(version.createdAt, event.eventId),
        message: version.message,
        minorEdit: version.minorEdit,
        authorSourcePersonId: version.authorId
      }
    }))
  const attachments = attributes.attachments === undefined
    ? undefined
    : yield* Effect.forEach(attributes.attachments, (attachment) =>
      Effect.gen(function*() {
        return {
          ...attachment,
          createdAt: yield* decodedPageTimestamp(attachment.createdAt, event.eventId)
        }
      }))
  const contentState: "lazy" | "loaded" = attributes.contentState ?? "loaded"
  return {
    sourceSpaceId: attributes.spaceId,
    parentSourceId: attributes.parentId,
    createdAt: yield* decodedPageTimestamp(attributes.createdAt, event.eventId),
    updatedAt: yield* decodedPageTimestamp(attributes.updatedAt, event.eventId),
    content: attributes.content,
    contentState,
    taskUpdatesSafe: attributes.taskUpdatesSafe ?? false,
    versions,
    versionHistory: attributes.versionHistory,
    contributors: attributes.contributors.map((contributor) => ({
      sourcePersonId: contributor.accountId,
      displayName: contributor.displayName,
      active: contributor.active,
      external: contributor.external,
      resolved: contributor.resolved,
      roles: contributor.roles
    })),
    ...(!(attachments === undefined) && { attachments }),
    ...(!(attributes.attachmentInventory === undefined) && {
      attachmentInventory: attributes.attachmentInventory
    }),
    ...(!(attributes.watcherInventory === undefined) && { watcherInventory: attributes.watcherInventory })
  }
})

const canonicalKind = (entityType: string): typeof DeliveryEntityKind.Type | null => {
  switch (entityType) {
    case "issue":
    case "jira.issue":
      return "issue"
    case "pull-request":
      return "pull-request"
    case "page":
    case "confluence-page":
      return "page"
    case "pipeline-execution":
    case "aws.codepipeline.execution":
      return "pipeline-execution"
    case "deployment":
      return "deployment"
    case "time-entry":
    case "clockify.time-entry":
      return "time-entry"
    default:
      return null
  }
}

const reviewState = (
  value: string | null | undefined
): "approved" | "changes-requested" | "merged" | "not-requested" | "requested" => {
  switch (value?.toLowerCase()) {
    case "requested":
      return "requested"
    case "changes-requested":
    case "changes requested":
      return "changes-requested"
    case "approved":
      return "approved"
    case "merged":
      return "merged"
    // No value, or one the provider spells another way.
    case undefined:
    default:
      return "not-requested"
  }
}

const pullRequestLifecycle = (value: string | null | undefined): "closed" | "merged" | "open" | null => {
  switch (value?.toLowerCase()) {
    case "open":
      return "open"
    case "closed":
      return "closed"
    case "merged":
      return "merged"
    // No value, or one the provider spells another way.
    case undefined:
    default:
      return null
  }
}

const isoDurationMinutes = (value: string | null | undefined): number => {
  if (value === null || value === undefined) return 0
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/u.exec(value)
  if (match === null) return 0
  const hours = Number(match[1] ?? 0)
  const minutes = Number(match[2] ?? 0)
  const seconds = Number(match[3] ?? 0)
  return Math.max(0, Math.round(hours * 60 + minutes + seconds / 60))
}

const entityPresentation = Effect.fn("NormalizedPluginPageMaterialization.entityPresentation")(function*(
  event: EntityUpsert,
  kind: typeof DeliveryEntityKind.Type,
  siblingEvents: ReadonlyArray<NormalizedPluginEventV1>
): Effect.fn.Return<
  { readonly details: DeliveryEntityDetails; readonly displayKey: string },
  NormalizedPluginPageMaterializationError
> {
  const attributes = yield* decodedAttributes(event)
  switch (kind) {
    case "issue": {
      const issueAttributes = yield* decodedIssueAttributes(event)
      return {
        displayKey: issueAttributes.key,
        details: {
          _tag: "issue",
          ...issueAttributes
        }
      }
    }
    case "pull-request": {
      const creationDate = yield* decodedOptionalEntityTimestamp(
        attributes.creationDate,
        event.eventId,
        "normalized-pull-request-timestamp-invalid"
      )
      const lastActivityDate = yield* decodedOptionalEntityTimestamp(
        attributes.lastActivityDate,
        event.eventId,
        "normalized-pull-request-timestamp-invalid"
      )
      const status = namedText(attributes.status)
      return {
        displayKey: bounded(event.vendorImmutableId, event.vendorImmutableId, 200),
        details: {
          _tag: "pull-request",
          repository: bounded(attributes.repository, "unknown", 200),
          sourceBranch: bounded(attributes.sourceBranch, "unknown", 500),
          targetBranch: bounded(attributes.targetBranch, "unknown", 500),
          headRevision: bounded(attributes.headRevision, event.revision, 512),
          reviewState: reviewState(attributes.reviewState ?? (pullRequestLifecycle(status) === null ? status : null)),
          lifecycle: pullRequestLifecycle(status),
          description: optionalBounded(attributes.description, 50_000),
          authorReference: optionalBounded(attributes.authorArn, 512),
          baseRevision: optionalBounded(attributes.baseRevision, 512),
          mergeBaseRevision: optionalBounded(attributes.mergeBase, 512),
          createdAt: creationDate === null ? null : DateTime.formatIso(creationDate),
          updatedAt: lastActivityDate === null ? null : DateTime.formatIso(lastActivityDate)
        }
      }
    }
    case "page": {
      const normalizedPage = yield* decodedConfluencePageAttributes(event)
      return {
        displayKey: bounded(event.vendorImmutableId, event.vendorImmutableId, 200),
        details: {
          _tag: "page",
          spaceKey: bounded(attributes.spaceKey ?? attributes.spaceId, "unknown", 100),
          revision: bounded(
            attributes.currentVersion === null || attributes.currentVersion === undefined
              ? attributes.revision
              : String(attributes.currentVersion),
            event.revision,
            512
          ),
          status: namedText(attributes.status)?.toLowerCase() === "superseded" ? "superseded" : "current",
          ...(!(attributes.linkedIssueKeys === undefined) && {
            linkedIssueKeys: attributes.linkedIssueKeys
              .map((key) => key.trim())
              .filter((key, index, keys) => key.length > 0 && key.length <= 100 && keys.indexOf(key) === index)
              .slice(0, 100)
          }),
          ...(!(attributes.linkedReleaseVersions === undefined) && {
            linkedReleaseVersions: attributes.linkedReleaseVersions
              .map((version) => version.trim())
              .filter(
                (version, index, versions) =>
                  version.length > 0 && version.length <= 100 && versions.indexOf(version) === index
              )
              .slice(0, 100)
          }),
          ...(normalizedPage ?? {})
        }
      }
    }
    case "pipeline-execution": {
      const details = yield* projectPipelineExecution(event, siblingEvents).pipe(
        Effect.mapError((error) => malformed(error.diagnosticCode, error.eventId))
      )
      if (details._tag !== "pipeline-execution") {
        return yield* malformed("normalized-pipeline-details-kind-invalid", event.eventId)
      }
      return {
        displayKey: bounded(`${details.pipelineName}/${details.executionId}`, details.executionId, 200),
        details
      }
    }
    case "deployment": {
      const environmentId = yield* Schema.decodeUnknownEffect(EnvironmentId)(attributes.environmentId).pipe(
        Effect.mapError(() => malformed("normalized-deployment-environment-invalid", event.eventId))
      )
      const status = pipelineStatus(namedText(attributes.status))
      return {
        displayKey: bounded(event.vendorImmutableId, event.vendorImmutableId, 200),
        details: {
          _tag: "deployment",
          environmentId,
          revision: bounded(attributes.revision, event.revision, 512),
          status: status === "queued" ? "pending" : status === "running" ?
            "deploying" :
            status === "stopped"
            ? "rolled-back"
            : status
        }
      }
    }
    case "time-entry": {
      const startedAt = yield* decodedOptionalEntityTimestamp(
        attributes.interval?.start,
        event.eventId,
        "normalized-time-entry-timestamp-invalid"
      )
      const endedAt = yield* decodedOptionalEntityTimestamp(
        attributes.interval?.end,
        event.eventId,
        "normalized-time-entry-timestamp-invalid"
      )
      if (
        startedAt !== null &&
        endedAt !== null &&
        DateTime.Order(endedAt, startedAt) < 0
      ) return yield* malformed("normalized-time-entry-timestamp-invalid", event.eventId)
      const userId = optionalBounded(attributes.userId, 512)
      const projectId = optionalBounded(attributes.projectId, 512)
      const intervalMinutes = startedAt === null || endedAt === null
        ? 0
        : (DateTime.toEpochMillis(endedAt) - DateTime.toEpochMillis(startedAt)) / 60_000
      const reportedMinutes = attributes.durationMinutes ?? (
        attributes.interval?.duration === null || attributes.interval?.duration === undefined
          ? intervalMinutes
          : isoDurationMinutes(attributes.interval.duration)
      )
      return {
        displayKey: bounded(event.vendorImmutableId, event.vendorImmutableId, 200),
        details: {
          _tag: "time-entry",
          durationMinutes: Math.max(
            0,
            Math.round(reportedMinutes)
          ),
          billable: attributes.billable ?? false,
          approvalState: attributes.approvalState === "approved" || attributes.approvalState === "rejected"
            ? attributes.approvalState
            : attributes.interval?.state === "running"
            ? "pending"
            : "not-required",
          ...((Predicate.isBoolean(attributes.locked)) && { locked: attributes.locked }),
          description: optionalBounded(attributes.description, 4_000),
          projectId,
          ...(!(userId === null) && { userId }),
          ...(!(startedAt === null) && { startedAt }),
          endedAt
        }
      }
    }
  }
})

const stableUuid = (
  digestService: Digest.Digest["Service"],
  identity: string,
  eventId: string
) =>
  deriveStableUuid(
    digestService,
    identity,
    (operation) => malformed(`normalized-identity-${operation}-failed`, eventId)
  )

const sourceIdentity = (
  scope: NormalizedPluginPageMaterializationScope,
  vendorImmutableId: typeof VendorImmutableId.Type
) => ({
  pluginConnectionId: scope.pluginConnectionId,
  providerId: scope.providerId,
  vendorImmutableId
})

const findEntity = Effect.fn("NormalizedPluginPageMaterialization.findEntity")(function*(
  persistence: PersistenceService,
  scope: NormalizedPluginPageMaterializationScope,
  vendorImmutableId: typeof VendorImmutableId.Type
) {
  const found = yield* persistence.entities.findBySourceIdentity(
    scope.workspaceId,
    sourceIdentity(scope, vendorImmutableId)
  ).pipe(Effect.result)
  if (Result.isSuccess(found)) return found.success
  if (found.failure._tag === "RecordNotFoundError") return null
  return yield* found.failure
})

const readProjection = Effect.fn("NormalizedPluginPageMaterialization.readProjection")(function*(
  persistence: PersistenceService,
  workspaceId: WorkspaceId,
  entityId: EntityId
) {
  const found = yield* persistence.deliveryGraph.read(workspaceId, {
    _tag: "entityProjection",
    entityId,
    revision: null
  }).pipe(Effect.result)
  if (Result.isSuccess(found)) {
    return found.success._tag === "entityProjection" ? found.success.value : null
  }
  if (found.failure._tag === "RecordNotFoundError") return null
  return yield* found.failure
})

const materializationKey = (
  scope: NormalizedPluginPageMaterializationScope,
  kind: string,
  externalId: string
) => `${scope.workspaceId}\u0000${scope.pluginConnectionId}\u0000${scope.providerId}\u0000${kind}\u0000${externalId}`

const entityIdFor = Effect.fn("NormalizedPluginPageMaterialization.entityIdFor")(function*(
  digestService: Digest.Digest["Service"],
  scope: NormalizedPluginPageMaterializationScope,
  vendorImmutableId: string,
  eventId: string
) {
  return yield* stableUuid(
    digestService,
    materializationKey(scope, "entity", vendorImmutableId),
    eventId
  ).pipe(Effect.map(EntityId.make))
})

const nodeIdFor = Effect.fn("NormalizedPluginPageMaterialization.nodeIdFor")(function*(
  digestService: Digest.Digest["Service"],
  scope: NormalizedPluginPageMaterializationScope,
  vendorImmutableId: string,
  eventId: string
) {
  return yield* stableUuid(digestService, materializationKey(scope, "entity-node", vendorImmutableId), eventId).pipe(
    Effect.map(GraphNodeId.make)
  )
})

const releaseIdFor = Effect.fn("NormalizedPluginPageMaterialization.releaseIdFor")(function*(
  digestService: Digest.Digest["Service"],
  scope: NormalizedPluginPageMaterializationScope,
  vendorImmutableId: string,
  eventId: string
) {
  return yield* stableUuid(
    digestService,
    materializationKey(scope, "release", vendorImmutableId),
    eventId
  ).pipe(Effect.map(ReleaseId.make))
})

const releaseNodeIdFor = Effect.fn("NormalizedPluginPageMaterialization.releaseNodeIdFor")(function*(
  digestService: Digest.Digest["Service"],
  scope: NormalizedPluginPageMaterializationScope,
  vendorImmutableId: string,
  eventId: string
) {
  return yield* stableUuid(
    digestService,
    materializationKey(scope, "release-node", vendorImmutableId),
    eventId
  ).pipe(Effect.map(GraphNodeId.make))
})

const sourceRevision = (
  scope: NormalizedPluginPageMaterializationScope,
  event: EntityUpsert | EntityTombstone,
  firstObservedAt: UtcTimestamp,
  sourceUrl: EntityUpsert["sourceUrl"]
) => ({
  ...sourceIdentity(scope, event.vendorImmutableId),
  revision: event.revision,
  sourceUrl,
  firstObservedAt,
  lastObservedAt: event.observedAt,
  synchronizedAt: scope.committedAt,
  normalizationSchemaVersion: NormalizationSchemaVersion.make(1)
})

const laterTimestamp = (left: UtcTimestamp, right: UtcTimestamp): UtcTimestamp =>
  DateTime.Order(left, right) >= 0 ? left : right

const sameSourceUrl = (
  left: EntityUpsert["sourceUrl"],
  right: EntityUpsert["sourceUrl"]
): boolean => left?.href === right?.href

const materializePipelineAuthority = Effect.fn(
  "NormalizedPluginPageMaterialization.pipelineAuthority"
)(function*(
  persistence: PersistenceService,
  digestService: Digest.Digest["Service"],
  scope: NormalizedPluginPageMaterializationScope,
  event: EntityUpsert
) {
  const existing = yield* findEntity(persistence, scope, event.vendorImmutableId)
  const entityId = existing?.entityId ??
    (yield* entityIdFor(digestService, scope, event.vendorImmutableId, event.eventId))
  const pipelineSourceRevision = {
    ...sourceRevision(scope, event, existing?.sourceRevision.firstObservedAt ?? event.observedAt, event.sourceUrl),
    synchronizedAt: laterTimestamp(scope.committedAt, event.observedAt)
  }
  if (existing === null) {
    yield* persistence.entities.create(scope.workspaceId, {
      entityId,
      entityType: "pipeline",
      sourceRevision: pipelineSourceRevision,
      createdAt: scope.committedAt
    })
    return
  }
  if (existing.entityType !== "pipeline") {
    return yield* malformed("normalized-pipeline-authority-kind-conflict", event.eventId)
  }
  const refreshed = {
    ...pipelineSourceRevision,
    lastObservedAt: laterTimestamp(existing.sourceRevision.lastObservedAt, event.observedAt),
    synchronizedAt: laterTimestamp(existing.sourceRevision.synchronizedAt, pipelineSourceRevision.synchronizedAt)
  }
  if (
    existing.sourceRevision.revision === refreshed.revision &&
    sameSourceUrl(existing.sourceRevision.sourceUrl, refreshed.sourceUrl) &&
    DateTime.Equivalence(existing.sourceRevision.lastObservedAt, refreshed.lastObservedAt) &&
    DateTime.Equivalence(existing.sourceRevision.synchronizedAt, refreshed.synchronizedAt)
  ) return
  yield* persistence.entities.updateSourceRevision(scope.workspaceId, entityId, {
    sourceRevision: refreshed,
    expectedRevision: existing.revision,
    updatedAt: scope.committedAt
  })
})

const projectionSchemaVersion = (kind: DeliveryEntityKind): number =>
  kind === "time-entry" ? 4 : kind === "page" || kind === "pipeline-execution" || kind === "pull-request" ? 2 : 1

const requiresMaterializationBackfill = Effect.fn(
  "NormalizedPluginPageMaterialization.requiresMaterializationBackfill"
)(function*(
  persistence: PersistenceService,
  scope: NormalizedPluginPageMaterializationScope,
  event: EntityUpsert
) {
  if (event.entityType === "aws.codepipeline.pipeline") {
    return (yield* findEntity(persistence, scope, event.vendorImmutableId)) === null
  }
  const kind = canonicalKind(event.entityType)
  if (kind !== "time-entry") return false
  const existing = yield* findEntity(persistence, scope, event.vendorImmutableId)
  if (existing === null || existing.sourceRevision.revision !== event.revision) return false
  const currentProjection = yield* readProjection(persistence, scope.workspaceId, existing.entityId)
  return currentProjection?.projection.entityState === "present" &&
    currentProjection.projection.projectionSchemaVersion < projectionSchemaVersion(kind)
})

const mergedPageContributors = (
  current: PageDetails["contributors"],
  incoming: PageDetails["contributors"],
  incomingWatchersComplete: boolean
) => {
  if (current === undefined && incoming === undefined) {
    return { contributors: undefined, watcherCoverageTruncated: false }
  }
  const contributors = new Map<string, NonNullable<PageDetails["contributors"]>[number]>()
  const merge = (contributor: NonNullable<PageDetails["contributors"]>[number]): void => {
    const previous = contributors.get(contributor.sourcePersonId)
    const roles = previous === undefined
      ? contributor.roles
      : [...new Set([...previous.roles, ...contributor.roles])]
    const identity = previous?.resolved === true && !contributor.resolved ? previous : contributor
    contributors.set(
      contributor.sourcePersonId,
      { ...identity, roles }
    )
  }
  for (const contributor of current ?? []) {
    const roles = incomingWatchersComplete
      ? contributor.roles.filter((role) => role !== "watcher")
      : contributor.roles
    if (roles.length > 0) merge({ ...contributor, roles })
  }
  for (const contributor of incoming ?? []) merge(contributor)
  const prioritized = [...contributors.values()].sort((left, right) => {
    const leftWatcherOnly = left.roles.every((role) => role === "watcher")
    const rightWatcherOnly = right.roles.every((role) => role === "watcher")
    return Number(leftWatcherOnly) - Number(rightWatcherOnly)
  })
  const dropped = prioritized.slice(502)
  return {
    contributors: prioritized.slice(0, 502),
    watcherCoverageTruncated: dropped.some(({ roles }) => roles.every((role) => role === "watcher"))
  }
}

const mergePartialPageAttachments = (
  current: PageDetails["attachments"],
  incoming: PageDetails["attachments"]
): PageDetails["attachments"] => {
  if (current === undefined) return incoming
  if (incoming === undefined) return current
  const incomingIds = new Set(incoming.map(({ id }) => id))
  return [...incoming, ...current.filter(({ id }) => !incomingIds.has(id))].slice(0, 50)
}

const mergePartialPageVersions = (
  current: PageDetails["versions"],
  incoming: PageDetails["versions"]
): PageDetails["versions"] => {
  if (current === undefined) return incoming
  if (incoming === undefined) return current
  const versions = new Map(current.map((version) => [version.number, version]))
  for (const version of incoming) versions.set(version.number, version)
  return [...versions.values()].sort((left, right) => right.number - left.number).slice(0, 500)
}

const pageRevisionNumber = (revision: PageDetails["revision"]): number | null => {
  const versionNumber = Number(revision)
  return Number.isSafeInteger(versionNumber) && versionNumber > 0 ? versionNumber : null
}

const accuratePageVersionHistory = (details: PageDetails): PageDetails => {
  if (details.versionHistory?.complete !== true) return details
  const currentVersionNumber = pageRevisionNumber(details.revision)
  if (
    currentVersionNumber === null ||
    details.versions?.some(({ number }) => number === currentVersionNumber) === true
  ) return details
  return { ...details, versionHistory: { ...details.versionHistory, complete: false } }
}

const mergeCompletePageVersions = (
  current: PageDetails["versions"],
  incoming: PageDetails["versions"],
  versionHistory: PageDetails["versionHistory"],
  currentRevision: PageDetails["revision"]
) => {
  if (current === undefined || incoming === undefined) return { versions: incoming, versionHistory }
  const currentVersionNumber = pageRevisionNumber(currentRevision)
  if (currentVersionNumber === null || incoming.some(({ number }) => number === currentVersionNumber)) {
    return { versions: incoming, versionHistory }
  }
  const currentVersion = current.find(({ number }) => number === currentVersionNumber)
  if (currentVersion === undefined) {
    return {
      versions: incoming,
      versionHistory: versionHistory === undefined ? undefined : { ...versionHistory, complete: false }
    }
  }
  const overflowed = incoming.length >= 500
  const versions = overflowed
    ? [
      currentVersion,
      ...[...incoming]
        .sort((left, right) => right.number - left.number)
        .slice(0, 499)
    ].sort((left, right) => right.number - left.number)
    : mergePartialPageVersions([currentVersion], incoming)
  return {
    versions,
    versionHistory: overflowed && versionHistory !== undefined
      ? { ...versionHistory, complete: false }
      : versionHistory
  }
}

const mergeSameRevisionPageDetails = (current: PageDetails, incoming: PageDetails): PageDetails => {
  const contributorMerge = mergedPageContributors(
    current.contributors,
    incoming.contributors,
    incoming.watcherInventory?.complete === true
  )
  const preserveLoadedContent = current.contentState === "loaded" &&
    (incoming.contentState === "lazy" || incoming.content === null)
  const attachments = incoming.attachmentInventory?.complete === false
    ? mergePartialPageAttachments(current.attachments, incoming.attachments)
    : incoming.attachments
  const versionMerge = incoming.versionHistory?.complete === false
    ? {
      versions: mergePartialPageVersions(current.versions, incoming.versions),
      versionHistory: incoming.versionHistory
    }
    : mergeCompletePageVersions(
      current.versions,
      incoming.versions,
      incoming.versionHistory,
      incoming.revision
    )
  const watcherInventory = contributorMerge.watcherCoverageTruncated
    ? {
      complete: false,
      pagesFetched: incoming.watcherInventory?.pagesFetched ?? current.watcherInventory?.pagesFetched ?? 0
    }
    : incoming.watcherInventory
  const merged: PageDetails = {
    ...current,
    ...incoming,
    ...(!(contributorMerge.contributors === undefined) && { contributors: contributorMerge.contributors }),
    ...(!(attachments === undefined) && { attachments }),
    ...(!(versionMerge.versions === undefined) && { versions: versionMerge.versions }),
    ...(!(versionMerge.versionHistory === undefined) && { versionHistory: versionMerge.versionHistory }),
    ...(!(watcherInventory === undefined) && { watcherInventory })
  }
  return preserveLoadedContent ? { ...merged, content: current.content ?? null, contentState: "loaded" } : merged
}

const equivalentPageDetails = (left: PageDetails, right: PageDetails): boolean =>
  JSON.stringify(Schema.encodeSync(DeliveryEntityDetails)(left)) ===
    JSON.stringify(Schema.encodeSync(DeliveryEntityDetails)(right))

const CachedNormalizedPluginEvent = Schema.fromJsonString(NormalizedPluginEventV1)

const pipelineEventsFromCacheRecords = Effect.fn(
  "NormalizedPluginPageMaterialization.pipelineEventsFromCacheRecords"
)(function*(
  records: ReadonlyArray<PluginCacheRecord>,
  eventId: string
) {
  const groups = yield* Effect.forEach(
    records,
    (record) =>
      Effect.gen(function*() {
        if (record.state !== "present" || record.payloadJson === null) return []
        const cached = yield* Schema.decodeUnknownEffect(CachedNormalizedPluginEvent)(record.payloadJson).pipe(
          Effect.mapError(() => malformed("normalized-pipeline-cache-event-invalid", eventId))
        )
        if (
          cached._tag !== "UpsertEntity" ||
          (cached.entityType !== "aws.codepipeline.pipeline" &&
            cached.entityType !== "aws.codepipeline.execution" &&
            cached.entityType !== "aws.codepipeline.stage" &&
            cached.entityType !== "aws.codepipeline.action")
        ) return []
        return [cached]
      }),
    { concurrency: 1 }
  )
  return groups.flat()
})

const currentPipelineEvents = Effect.fn("NormalizedPluginPageMaterialization.currentPipelineEvents")(function*(
  persistence: PersistenceService,
  scope: NormalizedPluginPageMaterializationScope,
  eventId: string,
  selectors: Parameters<PersistenceService["pluginRuntime"]["getCodePipelineCache"]>[3]
) {
  const records = yield* persistence.pluginRuntime.getCodePipelineCache(
    scope.workspaceId,
    scope.pluginConnectionId,
    scope.streamKey,
    selectors
  )
  return yield* pipelineEventsFromCacheRecords(records, eventId)
})

const writeGraph = Effect.fn("NormalizedPluginPageMaterialization.writeGraph")(function*(
  persistence: PersistenceService,
  workspaceId: WorkspaceId,
  batch: typeof DeliveryGraphWriteBatch.Type,
  eventId: string
) {
  const encoded = yield* Schema.encodeEffect(DeliveryGraphWriteBatch)(batch).pipe(
    Effect.mapError(() => malformed("normalized-delivery-graph-batch-invalid", eventId))
  )
  return yield* persistence.deliveryGraph.write(workspaceId, encoded)
})

const reconcileTimeEntryContributor = Effect.fn(
  "NormalizedPluginPageMaterialization.reconcileTimeEntryContributor"
)(function*(
  persistence: PersistenceService,
  digestService: Digest.Digest["Service"],
  scope: NormalizedPluginPageMaterializationScope,
  entityId: EntityId,
  userId: string,
  eventId: string,
  roleAssignments: Map<RoleAssignmentId, RoleAssignmentRecord>
) {
  const identity = {
    pluginConnectionId: scope.pluginConnectionId,
    providerId: scope.providerId,
    vendorPersonId: VendorImmutableId.make(userId)
  }
  const person = yield* persistence.people.findPersonBySourceIdentity(scope.workspaceId, identity).pipe(Effect.result)
  if (Result.isFailure(person) && person.failure._tag !== "RecordNotFoundError") return yield* person.failure
  for (const record of roleAssignments.values()) {
    const assignment = record.assignment
    if (
      assignment.role !== "contributor" ||
      assignment.scope._tag !== "entity" ||
      assignment.scope.entityId !== entityId ||
      assignment.lifecycle._tag !== "active" ||
      assignment.actor._tag !== "human" ||
      (Result.isSuccess(person) &&
        person.success.person.isActive &&
        assignment.actor.personId === person.success.person.personId)
    ) continue
    const providerManagedAssignmentId = yield* stableUuid(
      digestService,
      materializationKey(scope, "role-assignment", `${entityId}:contributor:${assignment.actor.personId}`),
      eventId
    ).pipe(Effect.map(RoleAssignmentId.make))
    if (assignment.assignmentId !== providerManagedAssignmentId) continue
    const updated = yield* persistence.people.updateRoleAssignment(
      scope.workspaceId,
      {
        ...assignment,
        lifecycle: {
          _tag: "ended",
          assignedAt: assignment.lifecycle.assignedAt,
          endedAt: laterTimestamp(assignment.lifecycle.assignedAt, scope.committedAt)
        }
      },
      record.revision,
      scope.committedAt
    )
    roleAssignments.set(updated.assignment.assignmentId, updated)
  }
  if (Result.isFailure(person) || !person.success.person.isActive) return
  const assignmentId = yield* stableUuid(
    digestService,
    materializationKey(scope, "role-assignment", `${entityId}:contributor:${person.success.person.personId}`),
    eventId
  ).pipe(Effect.map(RoleAssignmentId.make))
  const existingAssignment = yield* persistence.people.getRoleAssignment(scope.workspaceId, assignmentId).pipe(
    Effect.result
  )
  if (Result.isFailure(existingAssignment) && existingAssignment.failure._tag !== "RecordNotFoundError") {
    return yield* existingAssignment.failure
  }
  if (Result.isSuccess(existingAssignment) && existingAssignment.success.assignment.lifecycle._tag !== "active") {
    const updated = yield* persistence.people.updateRoleAssignment(
      scope.workspaceId,
      {
        ...existingAssignment.success.assignment,
        lifecycle: { _tag: "active", assignedAt: scope.committedAt }
      },
      existingAssignment.success.revision,
      scope.committedAt
    )
    roleAssignments.set(updated.assignment.assignmentId, updated)
  } else if (Result.isFailure(existingAssignment)) {
    const assignment = yield* Schema.decodeUnknownEffect(Schema.toType(RoleAssignment))({
      actor: { _tag: "human", personId: person.success.person.personId },
      assignmentId,
      lifecycle: { _tag: "active", assignedAt: scope.committedAt },
      role: "contributor",
      scope: { _tag: "entity", entityId, workspaceId: scope.workspaceId }
    }).pipe(Effect.mapError(() => malformed("normalized-time-entry-contributor-invalid", eventId)))
    const created = yield* persistence.people.createRoleAssignment(scope.workspaceId, assignment, scope.committedAt)
    roleAssignments.set(created.assignment.assignmentId, created)
  }
})

const materializeUpsertEntity = Effect.fn(
  "NormalizedPluginPageMaterialization.upsertEntity"
)(function*(
  persistence: PersistenceService,
  digestService: Digest.Digest["Service"],
  scope: NormalizedPluginPageMaterializationScope,
  event: EntityUpsert,
  siblingEvents: ReadonlyArray<NormalizedPluginEventV1>,
  forceProjection: boolean,
  preserveSourceRevision: boolean,
  roleAssignments: Map<RoleAssignmentId, RoleAssignmentRecord>
) {
  const kind = canonicalKind(event.entityType)
  if (kind === null) return { entityProjectionCount: 0, nodeCount: 0, skippedEntityCount: 1 }
  const existing = yield* findEntity(persistence, scope, event.vendorImmutableId)
  const presentation = yield* entityPresentation(event, kind, siblingEvents)
  const entityId = existing?.entityId ??
    (yield* entityIdFor(digestService, scope, event.vendorImmutableId, event.eventId))
  const currentProjection = existing === null
    ? null
    : yield* readProjection(persistence, scope.workspaceId, entityId)
  const currentDetails = currentProjection?.projection.details
  const sameRevisionPage = existing?.sourceRevision.revision === event.revision &&
    presentation.details._tag === "page" &&
    currentDetails?._tag === "page" &&
    currentProjection?.projection.entityState === "present"
  const effectivePresentation =
    sameRevisionPage && currentDetails?._tag === "page" && presentation.details._tag === "page"
      ? { ...presentation, details: mergeSameRevisionPageDetails(currentDetails, presentation.details) }
      : presentation.details._tag === "page"
      ? { ...presentation, details: accuratePageVersionHistory(presentation.details) }
      : presentation
  const pageEnrichment = sameRevisionPage &&
    currentDetails?._tag === "page" &&
    effectivePresentation.details._tag === "page" &&
    !equivalentPageDetails(currentDetails, effectivePresentation.details)
  const effectiveForceProjection = forceProjection || pageEnrichment
  const schemaVersion = projectionSchemaVersion(kind)
  const refreshedSource = existing === null
    ? null
    : {
      ...sourceRevision(
        scope,
        event,
        existing.sourceRevision.firstObservedAt,
        event.sourceUrl
      ),
      lastObservedAt: laterTimestamp(existing.sourceRevision.lastObservedAt, event.observedAt),
      synchronizedAt: laterTimestamp(existing.sourceRevision.synchronizedAt, scope.committedAt)
    }
  const sourceMetadataChanged = existing !== null && refreshedSource !== null && (
    !sameSourceUrl(existing.sourceRevision.sourceUrl, refreshedSource.sourceUrl) ||
    !DateTime.Equivalence(existing.sourceRevision.lastObservedAt, refreshedSource.lastObservedAt) ||
    !DateTime.Equivalence(existing.sourceRevision.synchronizedAt, refreshedSource.synchronizedAt)
  )
  if (
    existing !== null &&
    existing.sourceRevision.revision === event.revision &&
    currentProjection?.projection.entityState === "present" &&
    currentProjection.projection.projectionSchemaVersion === schemaVersion &&
    !sourceMetadataChanged &&
    !effectiveForceProjection
  ) {
    if (effectivePresentation.details._tag === "time-entry" && effectivePresentation.details.userId !== undefined) {
      yield* reconcileTimeEntryContributor(
        persistence,
        digestService,
        scope,
        entityId,
        effectivePresentation.details.userId,
        event.eventId,
        roleAssignments
      )
    }
    return { entityProjectionCount: 0, nodeCount: 0, skippedEntityCount: 0 }
  }

  const persisted = existing === null
    ? yield* persistence.entities.create(scope.workspaceId, {
      entityId,
      entityType: kind,
      sourceRevision: sourceRevision(scope, event, event.observedAt, event.sourceUrl),
      createdAt: scope.committedAt
    })
    : preserveSourceRevision && existing.sourceRevision.revision === event.revision
    ? existing
    : effectiveForceProjection && existing.sourceRevision.revision === event.revision && !sourceMetadataChanged
    ? existing
    : yield* persistence.entities.updateSourceRevision(scope.workspaceId, entityId, {
      sourceRevision: refreshedSource ?? sourceRevision(
        scope,
        event,
        existing.sourceRevision.firstObservedAt,
        event.sourceUrl
      ),
      expectedRevision: existing.revision,
      updatedAt: scope.committedAt
    })
  const projectionRevision = LedgerRevision.make((currentProjection?.projection.projectionRevision ?? 0) + 1)
  const nodeId = yield* nodeIdFor(digestService, scope, event.vendorImmutableId, event.eventId)
  const batch = {
    entityProjections: [{
      projection: {
        workspaceId: scope.workspaceId,
        entityId,
        projectionRevision,
        sourceEntityRevision: LedgerRevision.make(persisted.revision),
        supersedesProjectionRevision: currentProjection?.projection.projectionRevision ?? null,
        projectionSchemaVersion: schemaVersion,
        entityState: "present",
        entityType: kind,
        displayKey: effectivePresentation.displayKey,
        title: event.title,
        details: effectivePresentation.details
      },
      recordedAt: scope.committedAt
    }],
    nodes: currentProjection === null
      ? [{
        workspaceId: scope.workspaceId,
        nodeId,
        endpointKind: kind,
        resolution: { _tag: "resolved", target: { _tag: "entity", entityId, entityKind: kind } },
        createdAt: scope.committedAt
      }]
      : [],
    evidenceItems: [],
    evidenceClaims: [],
    relationships: []
  } satisfies typeof DeliveryGraphWriteBatch.Type
  const receipt = yield* writeGraph(persistence, scope.workspaceId, batch, event.eventId)
  if (effectivePresentation.details._tag === "time-entry" && effectivePresentation.details.userId !== undefined) {
    yield* reconcileTimeEntryContributor(
      persistence,
      digestService,
      scope,
      entityId,
      effectivePresentation.details.userId,
      event.eventId,
      roleAssignments
    )
  }
  return { ...receipt, skippedEntityCount: 0 }
})

const materializeRelease = Effect.fn("NormalizedPluginPageMaterialization.upsertRelease")(function*(
  persistence: PersistenceService,
  digestService: Digest.Digest["Service"],
  scope: NormalizedPluginPageMaterializationScope,
  settings: WorkspaceSettingsV1,
  event: EntityUpsert
) {
  const attributes = yield* Schema.decodeUnknownEffect(ReleaseAttributes)(event.attributes).pipe(
    Effect.mapError(() => malformed("normalized-release-attributes-invalid", event.eventId))
  )
  const releaseId = yield* releaseIdFor(digestService, scope, event.vendorImmutableId, event.eventId)
  const existing = yield* persistence.releases.get(scope.workspaceId, releaseId).pipe(Effect.result)
  if (Result.isFailure(existing) && existing.failure._tag !== "RecordNotFoundError") {
    return yield* existing.failure
  }
  const previous = Result.isSuccess(existing) ? existing.success : null
  const previousSource = previous?.release.sourceRevisions.find(
    ({ pluginConnectionId, providerId, vendorImmutableId }) =>
      pluginConnectionId === scope.pluginConnectionId &&
      providerId === scope.providerId &&
      vendorImmutableId === event.vendorImmutableId
  )
  const observedAt = previousSource === undefined
    ? event.observedAt
    : laterTimestamp(previousSource.lastObservedAt, event.observedAt)
  const source = sourceRevision(
    scope,
    event,
    previousSource?.firstObservedAt ?? event.observedAt,
    event.sourceUrl
  )
  const refreshedSource = { ...source, lastObservedAt: observedAt }
  const sourceAgeSeconds = Math.max(
    0,
    (DateTime.toEpochMillis(scope.committedAt) - DateTime.toEpochMillis(observedAt)) / 1_000
  )
  const staleAfterSeconds = settings.synchronization.staleAfterMinutes * 60
  const freshness: Freshness = sourceAgeSeconds < staleAfterSeconds
    ? {
      _tag: "current",
      evaluatedAt: scope.committedAt,
      pluginHealth: scope.successfulHealth,
      provenance: { _tag: "provider", sourceRevision: refreshedSource },
      sourceObservedAt: observedAt,
      staleAfterSeconds,
      synchronizedAt: scope.committedAt
    }
    : {
      _tag: "stale",
      evaluatedAt: scope.committedAt,
      pluginHealth: scope.successfulHealth,
      provenance: {
        _tag: "cache",
        cachedAt: refreshedSource.synchronizedAt,
        sourceRevision: refreshedSource
      },
      sourceObservedAt: observedAt,
      staleAfterSeconds,
      synchronizedAt: scope.committedAt
    }
  const release = yield* Schema.decodeUnknownEffect(Schema.toType(Release))({
    createdAt: previous?.release.createdAt ?? event.observedAt,
    freshness,
    id: releaseId,
    lifecycle: attributes.lifecycle,
    relay: deriveReleaseRelay(releaseId),
    roleAssignments: previous?.release.roleAssignments ?? [],
    serviceName: attributes.serviceName,
    sourceRevisions: [
      ...(previous?.release.sourceRevisions.filter(
        ({ pluginConnectionId, providerId, vendorImmutableId }) =>
          pluginConnectionId !== scope.pluginConnectionId ||
          providerId !== scope.providerId ||
          vendorImmutableId !== event.vendorImmutableId
      ) ?? []),
      refreshedSource
    ],
    targetEnvironmentIds: previous?.release.targetEnvironmentIds ?? [],
    updatedAt: scope.committedAt,
    version: attributes.version,
    workspaceId: scope.workspaceId
  }).pipe(Effect.mapError(() => malformed("normalized-release-invalid", event.eventId)))
  if (previous === null) {
    yield* persistence.releases.create(scope.workspaceId, release)
  } else if (
    previousSource === undefined ||
    previousSource.revision !== refreshedSource.revision ||
    !sameSourceUrl(previousSource.sourceUrl, refreshedSource.sourceUrl) ||
    !DateTime.Equivalence(previousSource.lastObservedAt, refreshedSource.lastObservedAt) ||
    !DateTime.Equivalence(previousSource.synchronizedAt, refreshedSource.synchronizedAt) ||
    previous.release.serviceName !== release.serviceName ||
    previous.release.version !== release.version ||
    previous.release.lifecycle !== release.lifecycle
  ) {
    yield* persistence.releases.append(scope.workspaceId, release, previous.revision)
  }
  const nodeId = yield* releaseNodeIdFor(digestService, scope, event.vendorImmutableId, event.eventId)
  const existingNode = yield* persistence.deliveryGraph.read(scope.workspaceId, {
    _tag: "node",
    nodeId
  }).pipe(Effect.result)
  if (Result.isSuccess(existingNode)) return { nodeCount: 0 }
  if (existingNode.failure._tag !== "RecordNotFoundError") return yield* existingNode.failure
  const receipt = yield* writeGraph(persistence, scope.workspaceId, {
    entityProjections: [],
    nodes: [{
      workspaceId: scope.workspaceId,
      nodeId,
      endpointKind: "release",
      resolution: { _tag: "resolved", target: { _tag: "release", releaseId } },
      createdAt: scope.committedAt
    }],
    evidenceItems: [],
    evidenceClaims: [],
    relationships: []
  }, event.eventId)
  return { nodeCount: receipt.nodeCount }
})

const materializeTombstoneEntity = Effect.fn(
  "NormalizedPluginPageMaterialization.tombstoneEntity"
)(function*(
  persistence: PersistenceService,
  scope: NormalizedPluginPageMaterializationScope,
  event: EntityTombstone
) {
  const existing = yield* findEntity(persistence, scope, event.vendorImmutableId)
  if (existing === null) return { entityProjectionCount: 0 }
  const current = yield* readProjection(persistence, scope.workspaceId, existing.entityId)
  if (current === null) return yield* malformed("normalized-tombstone-projection-missing", event.eventId)
  if (existing.sourceRevision.revision === event.revision && current.projection.entityState === "deleted") {
    return { entityProjectionCount: 0 }
  }
  const persisted = existing.sourceRevision.revision === event.revision
    ? existing
    : yield* persistence.entities.updateSourceRevision(scope.workspaceId, existing.entityId, {
      sourceRevision: sourceRevision(
        scope,
        event,
        existing.sourceRevision.firstObservedAt,
        existing.sourceRevision.sourceUrl
      ),
      expectedRevision: existing.revision,
      updatedAt: scope.committedAt
    })
  const projectionRevision = LedgerRevision.make(current.projection.projectionRevision + 1)
  const receipt = yield* writeGraph(persistence, scope.workspaceId, {
    entityProjections: [{
      projection: {
        ...current.projection,
        projectionRevision,
        sourceEntityRevision: LedgerRevision.make(persisted.revision),
        supersedesProjectionRevision: current.projection.projectionRevision,
        entityState: "deleted"
      },
      recordedAt: scope.committedAt
    }],
    nodes: [],
    evidenceItems: [],
    evidenceClaims: [],
    relationships: []
  }, event.eventId)
  return { entityProjectionCount: receipt.entityProjectionCount }
})

const materializePerson = Effect.fn("NormalizedPluginPageMaterialization.upsertPerson")(function*(
  persistence: PersistenceService,
  digestService: Digest.Digest["Service"],
  scope: NormalizedPluginPageMaterializationScope,
  event: PersonUpsert
) {
  const identity = {
    pluginConnectionId: scope.pluginConnectionId,
    providerId: scope.providerId,
    vendorPersonId: VendorImmutableId.make(event.vendorPersonId)
  }
  const existing = yield* persistence.people.findPersonBySourceIdentity(scope.workspaceId, identity).pipe(
    Effect.result
  )
  if (Result.isFailure(existing) && existing.failure._tag !== "RecordNotFoundError") {
    return yield* existing.failure
  }
  const personId = Result.isSuccess(existing)
    ? existing.success.person.personId
    : yield* stableUuid(
      digestService,
      materializationKey(scope, "person", event.vendorPersonId),
      event.eventId
    ).pipe(Effect.map(PersonId.make))
  const avatar = event.avatarUrl !== null && event.avatarUrl.toString().length <= 500
    ? { _tag: "reference", reference: event.avatarUrl.toString() }
    : { _tag: "initials", text: derivePersonInitials(event.displayName) }
  const person = yield* Schema.decodeUnknownEffect(Schema.toType(Person))({
    personId,
    displayName: event.displayName,
    avatar,
    isActive: event.active,
    sourceIdentities: Result.isSuccess(existing) ? existing.success.person.sourceIdentities : [identity]
  }).pipe(Effect.mapError(() => malformed("normalized-person-invalid", event.eventId)))
  if (
    Result.isSuccess(existing) &&
    existing.success.person.displayName === person.displayName &&
    existing.success.person.isActive === person.isActive &&
    existing.success.person.avatar._tag === person.avatar._tag &&
    (existing.success.person.avatar._tag === "initials"
      ? existing.success.person.avatar.text === (person.avatar._tag === "initials" ? person.avatar.text : "")
      : existing.success.person.avatar.reference ===
        (person.avatar._tag === "reference" ? person.avatar.reference : ""))
  ) {
    return 0
  }
  if (Result.isSuccess(existing)) {
    yield* persistence.people.updatePerson(
      scope.workspaceId,
      person,
      existing.success.revision,
      scope.committedAt
    )
  } else {
    yield* persistence.people.createPerson(scope.workspaceId, person, scope.committedAt)
  }
  return 1
})

const sequenceClockifyPersonEvents = Effect.fn(
  "NormalizedPluginPageMaterialization.sequenceClockifyPersonEvents"
)(function*(
  persistence: PersistenceService,
  scope: NormalizedPluginPageMaterializationScope,
  page: PluginSyncPageV1
) {
  if (scope.providerId !== "clockify") return page
  const events = yield* Effect.forEach(
    page.events,
    (event) =>
      Effect.gen(function*() {
        if (event._tag !== "UpsertPerson") return event
        const existing = yield* persistence.people.findPersonBySourceIdentity(scope.workspaceId, {
          pluginConnectionId: scope.pluginConnectionId,
          providerId: scope.providerId,
          vendorPersonId: VendorImmutableId.make(event.vendorPersonId)
        }).pipe(Effect.result)
        if (Result.isFailure(existing) && existing.failure._tag !== "RecordNotFoundError") {
          return yield* existing.failure
        }
        const nextRevision = Result.isFailure(existing)
          ? 1
          : existing.success.revision + (
            existing.success.person.displayName === event.displayName &&
              existing.success.person.isActive === event.active
              ? 0
              : 1
          )
        const eventId = yield* Schema.decodeUnknownEffect(PluginEventId)(
          `${event.eventId}:person-revision:${nextRevision}`
        ).pipe(Effect.mapError(() => malformed("normalized-clockify-person-event-id-invalid", event.eventId)))
        return { ...event, eventId }
      }),
    { concurrency: 1 }
  )
  return { ...page, events }
})

const evidencePredicate = (event: EvidenceAppend): typeof EvidencePredicate.Type => {
  const decoded = Schema.decodeUnknownResult(EvidencePredicate)(event.evidenceType)
  if (Result.isSuccess(decoded)) return decoded.success
  return "status-observed"
}

const materializeEvidence = Effect.fn("NormalizedPluginPageMaterialization.appendEvidence")(function*(
  persistence: PersistenceService,
  digestService: Digest.Digest["Service"],
  scope: NormalizedPluginPageMaterializationScope,
  settings: WorkspaceSettingsV1,
  event: EvidenceAppend
) {
  const subject = yield* findEntity(persistence, scope, event.subject.vendorImmutableId)
  if (subject === null) return yield* malformed("normalized-evidence-subject-missing", event.eventId)
  const subjectKind = canonicalKind(event.subject.entityType)
  if (subjectKind === null) return yield* malformed("normalized-evidence-subject-unsupported", event.eventId)
  const nodeId = yield* nodeIdFor(digestService, scope, event.subject.vendorImmutableId, event.eventId)
  const evidenceId = yield* stableUuid(
    digestService,
    materializationKey(scope, "evidence", event.evidenceId),
    event.eventId
  ).pipe(Effect.map(EvidenceId.make))
  const evidenceClaimId = yield* stableUuid(
    digestService,
    materializationKey(scope, "evidence-claim", event.evidenceId),
    event.eventId
  ).pipe(Effect.map(EvidenceClaimId.make))
  const decodedData = Schema.decodeUnknownResult(EvidenceData)(event.data)
  const predicate = Result.isSuccess(decodedData) && decodedData.success.predicate !== undefined
    ? decodedData.success.predicate
    : evidencePredicate(event)
  const value: typeof EvidenceValue.Type = Result.isSuccess(decodedData) && decodedData.success.value !== undefined
    ? decodedData.success.value
    : { _tag: "state", value: event.summary }
  const source = subject.sourceRevision
  const ageSeconds = Math.max(
    0,
    (DateTime.toEpochMillis(scope.committedAt) - DateTime.toEpochMillis(source.lastObservedAt)) / 1_000
  )
  const health: Extract<PluginHealth, { readonly _tag: "degraded" | "healthy" }> =
    scope.successfulHealth._tag === "healthy"
      ? { _tag: "healthy", checkedAt: scope.committedAt }
      : { ...scope.successfulHealth, checkedAt: scope.committedAt }
  const staleAfterSeconds = settings.synchronization.staleAfterMinutes * 60
  const freshness: Freshness = ageSeconds < staleAfterSeconds
    ? {
      _tag: "current",
      evaluatedAt: scope.committedAt,
      pluginHealth: health,
      provenance: { _tag: "provider", sourceRevision: source },
      sourceObservedAt: source.lastObservedAt,
      staleAfterSeconds,
      synchronizedAt: scope.committedAt
    }
    : {
      _tag: "stale",
      evaluatedAt: scope.committedAt,
      pluginHealth: health,
      provenance: {
        _tag: "cache",
        cachedAt: source.synchronizedAt,
        sourceRevision: source
      },
      sourceObservedAt: source.lastObservedAt,
      staleAfterSeconds,
      synchronizedAt: scope.committedAt
    }
  const receipt = yield* writeGraph(persistence, scope.workspaceId, {
    entityProjections: [],
    nodes: [],
    evidenceItems: [{
      workspaceId: scope.workspaceId,
      evidenceId,
      schemaVersion: 1,
      attribution: {
        _tag: "plugin",
        pluginConnectionId: scope.pluginConnectionId,
        sourceEntityId: subject.entityId,
        sourceEntityRevision: LedgerRevision.make(subject.revision)
      },
      verifier: { _tag: "system", component: "normalized-plugin-page-materializer" },
      observedAt: event.capturedAt,
      recordedAt: scope.committedAt,
      validUntil: null,
      freshness,
      retention: {
        classification: "evidence",
        retainUntil: DateTime.add(scope.committedAt, {
          days: settings.retention.evidenceDays
        }),
        legalHold: false
      }
    }],
    evidenceClaims: [{
      workspaceId: scope.workspaceId,
      evidenceClaimId,
      evidenceId,
      subjectNodeId: nodeId,
      predicate,
      value,
      recordedAt: scope.committedAt,
      supersedesEvidenceClaimId: null
    }],
    relationships: []
  }, event.eventId)
  return {
    evidenceItemCount: receipt.evidenceItemCount,
    evidenceClaimCount: receipt.evidenceClaimCount
  }
})

const materializeRelationship = Effect.fn(
  "NormalizedPluginPageMaterialization.proposeRelationship"
)(function*(
  persistence: PersistenceService,
  digestService: Digest.Digest["Service"],
  scope: NormalizedPluginPageMaterializationScope,
  event: RelationshipProposal,
  authoritativeMembership: boolean,
  upgradeOnly: boolean = false
) {
  const resolveEndpoint = Effect.fn("NormalizedPluginPageMaterialization.resolveRelationshipEndpoint")(function*(
    reference: RelationshipProposal["from"]
  ) {
    if (reference.entityType === "release") {
      const releaseId = yield* releaseIdFor(digestService, scope, reference.vendorImmutableId, event.eventId)
      const release = yield* persistence.releases.get(scope.workspaceId, releaseId).pipe(Effect.result)
      if (Result.isFailure(release)) {
        if (release.failure._tag === "RecordNotFoundError") {
          return yield* malformed("normalized-relationship-endpoint-missing", event.eventId)
        }
        return yield* release.failure
      }
      const nodeId = yield* releaseNodeIdFor(digestService, scope, reference.vendorImmutableId, event.eventId)
      const existingNode = yield* persistence.deliveryGraph.read(scope.workspaceId, {
        _tag: "node",
        nodeId
      }).pipe(Effect.result)
      if (Result.isFailure(existingNode) && existingNode.failure._tag !== "RecordNotFoundError") {
        return yield* existingNode.failure
      }
      return {
        entity: null,
        kind: "release",
        node: Result.isSuccess(existingNode)
          ? null
          : {
            workspaceId: scope.workspaceId,
            nodeId,
            endpointKind: "release",
            resolution: { _tag: "resolved", target: { _tag: "release", releaseId } },
            createdAt: scope.committedAt
          },
        nodeId,
        releaseId
      } satisfies RelationshipEndpointResolution
    }
    const entity = yield* findEntity(persistence, scope, reference.vendorImmutableId)
    const kind = canonicalKind(reference.entityType)
    if (entity === null) return yield* malformed("normalized-relationship-endpoint-missing", event.eventId)
    if (kind === null) return yield* malformed("normalized-relationship-endpoint-unsupported", event.eventId)
    return {
      entity,
      kind,
      node: null,
      nodeId: yield* nodeIdFor(digestService, scope, reference.vendorImmutableId, event.eventId),
      releaseId: null
    } satisfies RelationshipEndpointResolution
  })
  const source = yield* resolveEndpoint(event.from)
  const target = yield* resolveEndpoint(event.to)
  const kind = yield* Schema.decodeUnknownEffect(RelationshipKind)(event.relationshipType).pipe(
    Effect.mapError(() => malformed("normalized-relationship-kind-invalid", event.eventId))
  )
  const provenanceEntity = source.entity ?? target.entity
  if (provenanceEntity === null) {
    return yield* malformed("normalized-relationship-provenance-entity-missing", event.eventId)
  }
  const relationshipScope: DeliveryRelationship["scope"] = source.releaseId !== null
    ? { _tag: "release", releaseId: source.releaseId }
    : null
  const relationshipId = yield* stableUuid(
    digestService,
    materializationKey(scope, "relationship", event.relationshipId),
    event.eventId
  ).pipe(Effect.map(RelationshipId.make))
  const existing = yield* persistence.deliveryGraph.read(scope.workspaceId, {
    _tag: "relationship",
    relationshipId,
    revision: null
  }).pipe(Effect.result)
  if (Result.isFailure(existing) && existing.failure._tag !== "RecordNotFoundError") {
    return yield* existing.failure
  }
  const previous = Result.isSuccess(existing) && existing.success._tag === "relationship"
    ? existing.success.value
    : null
  if (
    upgradeOnly && (previous?.lifecycle._tag !== "proposed" || previous.provenance._tag !== "plugin" ||
      previous.provenance.pluginConnectionId !== scope.pluginConnectionId ||
      previous.provenance.sourceEntityId !== provenanceEntity.entityId)
  ) {
    return { nodeCount: 0, relationshipCount: 0 }
  }
  const revision = LedgerRevision.make((previous?.revision ?? 0) + 1)
  const nodes: Array<DeliveryNode> = []
  if (source.node !== null) nodes.push(source.node)
  if (target.node !== null && target.node.nodeId !== source.nodeId) nodes.push(target.node)
  const receipt = yield* writeGraph(
    persistence,
    scope.workspaceId,
    {
      entityProjections: [],
      nodes,
      evidenceItems: [],
      evidenceClaims: [],
      relationships: [
        {
          workspaceId: scope.workspaceId,
          relationshipId,
          relationshipSchemaVersion: 1,
          revision,
          supersedesRevision: previous?.revision ?? null,
          kind,
          sourceNodeId: source.nodeId,
          sourceNodeKind: source.kind,
          targetNodeId: target.nodeId,
          targetNodeKind: target.kind,
          scope: relationshipScope,
          lifecycle: { _tag: authoritativeMembership ? "verified" : "proposed", effectiveAt: event.observedAt },
          confidence: authoritativeMembership ? { _tag: "confirmed" } : {
            _tag: "inferred",
            score: event.confidence,
            rationale: `Proposed by ${scope.providerId} normalized synchronization.`
          },
          provenance: {
            _tag: "plugin",
            pluginConnectionId: scope.pluginConnectionId,
            sourceEntityId: provenanceEntity.entityId,
            sourceEntityRevision: LedgerRevision.make(provenanceEntity.revision)
          },
          recordedBy: { _tag: "system", component: "normalized-plugin-page-materializer" },
          evidenceClaimIds: yield* Effect.forEach(
            event.evidenceIds,
            (evidenceId) =>
              stableUuid(digestService, materializationKey(scope, "evidence-claim", evidenceId), event.eventId).pipe(
                Effect.map(EvidenceClaimId.make)
              )
          ),
          recordedAt: scope.committedAt
        }
      ]
    },
    event.eventId
  )
  return { nodeCount: receipt.nodeCount, relationshipCount: receipt.relationshipCount }
})

const hasAuthoritativeJiraFixVersions = (event: NormalizedPluginEventV1): event is EntityUpsert => {
  if (event._tag !== "UpsertEntity" || event.entityType !== "jira.issue") return false
  const snapshot = Schema.decodeUnknownResult(JiraIssueRelationshipSnapshot)(event.attributes)
  return Result.isSuccess(snapshot) && !snapshot.success.truncatedFields.includes("fixVersions")
}

const isReleaseContainmentForIssue = (
  event: NormalizedPluginEventV1,
  issue: EntityUpsert
): event is RelationshipProposal =>
  event._tag === "ProposeRelationship" &&
  event.relationshipType === "contains" &&
  event.from.entityType === "release" &&
  event.to.entityType === issue.entityType &&
  event.to.vendorImmutableId === issue.vendorImmutableId

const retireMissingJiraReleaseContainments = Effect.fn(
  "NormalizedPluginPageMaterialization.retireMissingJiraReleaseContainments"
)(function*(
  persistence: PersistenceService,
  digestService: Digest.Digest["Service"],
  scope: NormalizedPluginPageMaterializationScope,
  acceptedEvents: ReadonlyArray<NormalizedPluginEventV1>
) {
  let relationshipCount = 0
  for (const issue of acceptedEvents) {
    if (!hasAuthoritativeJiraFixVersions(issue)) continue
    const source = yield* findEntity(persistence, scope, issue.vendorImmutableId)
    if (source === null) return yield* malformed("normalized-relationship-endpoint-missing", issue.eventId)
    const issueNodeId = yield* nodeIdFor(digestService, scope, issue.vendorImmutableId, issue.eventId)
    const neighborhood = yield* persistence.deliveryGraph.read(scope.workspaceId, {
      _tag: "nodeRelationships",
      nodeId: issueNodeId,
      limit: 500
    })
    if (neighborhood._tag !== "nodeRelationships") continue
    if (neighborhood.value.truncated) {
      return yield* malformed("normalized-jira-containment-neighborhood-truncated", issue.eventId)
    }
    const currentRelationshipIdList = yield* Effect.forEach(
      acceptedEvents.filter((event) => isReleaseContainmentForIssue(event, issue)),
      ({ relationshipId }) =>
        stableUuid(
          digestService,
          materializationKey(scope, "relationship", relationshipId),
          issue.eventId
        ).pipe(Effect.map(RelationshipId.make))
    )
    const currentRelationshipIds = new Set(currentRelationshipIdList)
    const removed = neighborhood.value.relationships.filter(
      (relationship) =>
        relationship.kind === "contains" &&
        relationship.sourceNodeKind === "release" &&
        relationship.targetNodeId === issueNodeId &&
        relationship.targetNodeKind === "issue" &&
        relationship.provenance._tag === "plugin" &&
        relationship.provenance.pluginConnectionId === scope.pluginConnectionId &&
        relationship.provenance.sourceEntityId === source.entityId &&
        !currentRelationshipIds.has(relationship.relationshipId)
    )
    if (removed.length === 0) continue

    for (const previous of removed) {
      if (previous.lifecycle._tag === "rejected" || previous.lifecycle._tag === "superseded") continue
      const receipt = yield* writeGraph(persistence, scope.workspaceId, {
        entityProjections: [],
        nodes: [],
        evidenceItems: [],
        evidenceClaims: [],
        relationships: [{
          ...previous,
          revision: LedgerRevision.make(previous.revision + 1),
          supersedesRevision: previous.revision,
          lifecycle: {
            _tag: "superseded",
            effectiveAt: issue.observedAt,
            reason: "No longer present in the latest Jira fixVersion observation."
          },
          provenance: {
            _tag: "plugin",
            pluginConnectionId: scope.pluginConnectionId,
            sourceEntityId: source.entityId,
            sourceEntityRevision: LedgerRevision.make(source.revision)
          },
          recordedBy: { _tag: "system", component: "normalized-plugin-page-materializer" },
          recordedAt: scope.committedAt
        }]
      }, issue.eventId)
      relationshipCount += receipt.relationshipCount
    }
  }
  return relationshipCount
})

/** Host authority supplied separately from provider-controlled normalized data. */
export interface NormalizedPluginPageMaterializationScope {
  readonly workspaceId: WorkspaceId
  readonly pluginConnectionId: PluginConnectionId
  readonly providerId: ProviderId
  readonly streamKey: PluginStreamKey
  readonly expectedRevision: number
  readonly committedAt: UtcTimestamp
  readonly successfulHealth: Extract<PluginHealth, { readonly _tag: "healthy" | "degraded" }>
  readonly expectedAuthority?: PluginSynchronizationAuthority
}

/** Durable counts from one new page, or zero counts when the exact page is replayed. */
export interface NormalizedPluginPageMaterializationReceipt {
  readonly pageCommitted: boolean
  readonly acceptedEventCount: number
  readonly entityProjectionCount: number
  readonly evidenceClaimCount: number
  readonly evidenceItemCount: number
  readonly nodeCount: number
  readonly personCount: number
  readonly relationshipCount: number
  readonly skippedEntityCount: number
}

/**
 * Commit one decoded page and all accepted canonical projections atomically.
 * The existing plugin checkpoint transaction nests as a savepoint; only its
 * newly accepted event identities cross the materialization seam.
 */
export const materializeNormalizedPluginPage = Effect.fn(
  "NormalizedPluginPageMaterialization.materializePage"
)(function*(
  scope: NormalizedPluginPageMaterializationScope,
  page: PluginSyncPageV1
): Effect.fn.Return<
  NormalizedPluginPageMaterializationReceipt,
  NormalizedPluginPageMaterializationError | PersistenceOperationFailure | PluginConflictFailure,
  Digest.Digest | SecureRandom.SecureRandom | Persistence
> {
  const digestService = yield* Digest.Digest
  const secureRandom = yield* SecureRandom.SecureRandom
  const persistence = yield* Persistence
  const materializeWithSettings = Effect.fn(
    "NormalizedPluginPageMaterialization.materializeWithSettings"
  )(function*(settingsRecord: WorkspaceSettingsRecord) {
    if (scope.expectedAuthority !== undefined) {
      yield* verifyPluginSynchronizationAuthority(persistence, scope.expectedAuthority)
    }
    const settings = settingsRecord.settings
    const materializationPage = yield* sequenceClockifyPersonEvents(persistence, scope, page)
    const pipelineTombstones = materializationPage.events.filter(isCodePipelineTombstone)
    const previousPipelineRecords = pipelineTombstones.length === 0
      ? []
      : yield* persistence.pluginRuntime.getCodePipelineCacheBeforeTombstones(
        scope.workspaceId,
        scope.pluginConnectionId,
        scope.streamKey,
        pipelineTombstones
      )
    const previousPipelineEvents = pipelineTombstones.length === 0
      ? []
      : yield* pipelineEventsFromCacheRecords(previousPipelineRecords, pipelineTombstones[0]?.eventId ?? "pipeline")
    const committed = yield* persistence.pluginRuntime.commitNormalizedPageReceipt(
      scope.workspaceId,
      scope.pluginConnectionId,
      scope.providerId,
      scope.streamKey,
      scope.expectedRevision,
      materializationPage,
      scope.committedAt,
      scope.successfulHealth
    )
    const accepted = new Set(committed.acceptedEventIds)
    const acceptedEvents = materializationPage.events.filter(({ eventId }) => accepted.has(eventId))
    const acceptedClockifyTimeEntryIds = new Set(
      acceptedEvents.flatMap((event) =>
        event._tag === "UpsertEntity" && canonicalKind(event.entityType) === "time-entry"
          ? [event.vendorImmutableId]
          : []
      )
    )
    const backfillEntityEvents = yield* Effect.filter(
      materializationPage.events,
      (event) =>
        !accepted.has(event.eventId) &&
          event._tag === "UpsertEntity" &&
          !acceptedClockifyTimeEntryIds.has(event.vendorImmutableId)
          ? requiresMaterializationBackfill(persistence, scope, event)
          : Effect.succeed(false)
    )
    const acceptedPipelineTombstones = new Set(
      acceptedEvents.filter(isCodePipelineTombstone).map(pipelineEntityIdentity)
    )
    const pipelineChanges = [
      ...acceptedEvents.filter(isCodePipelineUpsert),
      ...previousPipelineEvents.filter((event) => acceptedPipelineTombstones.has(pipelineEntityIdentity(event)))
    ]
    const acceptedPipelineEvent = pipelineChanges[0]
    const pipelineSelectors = acceptedPipelineEvent === undefined
      ? []
      : yield* codePipelineCacheSelectors(pipelineChanges).pipe(
        Effect.mapError((error) => malformed(error.diagnosticCode, error.eventId))
      )
    const cachedPipelineEvents = acceptedPipelineEvent === undefined || pipelineSelectors.length === 0
      ? []
      : yield* currentPipelineEvents(persistence, scope, acceptedPipelineEvent.eventId, pipelineSelectors)
    const pipelineEventById = new Map<string, NormalizedPluginEventV1>()
    for (const event of [...acceptedEvents, ...cachedPipelineEvents]) {
      if (isCodePipelineUpsert(event)) pipelineEventById.set(event.eventId, event)
    }
    const pipelineEvents = [...pipelineEventById.values()]
    const affectedExecutions = acceptedPipelineEvent === undefined
      ? []
      : yield* affectedPipelineExecutionEvents(pipelineEvents, pipelineChanges).pipe(
        Effect.mapError((error) => malformed(error.diagnosticCode, error.eventId))
      )
    const acceptedPersonIds = new Set(
      acceptedEvents.flatMap((event) => event._tag === "UpsertPerson" ? [event.vendorPersonId] : [])
    )
    const roleBackfillCandidates = materializationPage.events.flatMap((event) => {
      if (
        accepted.has(event.eventId) ||
        event._tag !== "UpsertEntity" ||
        canonicalKind(event.entityType) !== "time-entry" ||
        acceptedClockifyTimeEntryIds.has(event.vendorImmutableId)
      ) return []
      const attributes = Schema.decodeUnknownResult(EntityAttributes)(event.attributes)
      if (
        Result.isFailure(attributes) ||
        attributes.success.userId === null ||
        attributes.success.userId === undefined
      ) return []
      return [{ event, vendorPersonId: VendorImmutableId.make(attributes.success.userId) }]
    })
    const persistedInactivePersonIdList = yield* Effect.filter(
      [...new Set(roleBackfillCandidates.map(({ vendorPersonId }) => vendorPersonId))].filter(
        (vendorPersonId) => !acceptedPersonIds.has(vendorPersonId)
      ),
      (vendorPersonId) =>
        Effect.gen(function*() {
          const person = yield* persistence.people.findPersonBySourceIdentity(scope.workspaceId, {
            pluginConnectionId: scope.pluginConnectionId,
            providerId: scope.providerId,
            vendorPersonId
          }).pipe(Effect.result)
          if (Result.isSuccess(person)) return !person.success.person.isActive
          if (person.failure._tag === "RecordNotFoundError") return false
          return yield* person.failure
        }),
      { concurrency: 1 }
    )
    const persistedInactivePersonIds = new Set(persistedInactivePersonIdList)
    const roleBackfillEntityEvents = roleBackfillCandidates.filter(
      ({ vendorPersonId }) => acceptedPersonIds.has(vendorPersonId) || persistedInactivePersonIds.has(vendorPersonId)
    ).map(({ event }) => event)
    const entityEventById = new Map<string, NormalizedPluginEventV1>()
    for (
      const event of [
        ...acceptedEvents,
        ...backfillEntityEvents,
        ...affectedExecutions.filter(({ eventId }) => !accepted.has(eventId))
      ]
    ) entityEventById.set(event.eventId, event)
    const entityEvents = [...entityEventById.values()]
    const backfillEntityEventIds = new Set(backfillEntityEvents.map(({ eventId }) => eventId))
    const forcedPipelineExecutionEventIds = new Set(affectedExecutions.map(({ eventId }) => eventId))
    let entityProjectionCount = 0
    let evidenceClaimCount = 0
    let evidenceItemCount = 0
    let nodeCount = 0
    let personCount = 0
    let relationshipCount = 0
    let skippedEntityCount = 0

    for (const event of acceptedEvents) {
      if (event._tag !== "UpsertPerson") continue
      personCount += yield* materializePerson(persistence, digestService, scope, event)
    }
    const roleAssignments = new Map<RoleAssignmentId, RoleAssignmentRecord>()
    if (
      roleBackfillEntityEvents.length > 0 || entityEvents.some(
        (event) => event._tag === "UpsertEntity" && canonicalKind(event.entityType) === "time-entry"
      )
    ) {
      for (const record of yield* persistence.people.listRoleAssignments(scope.workspaceId)) {
        roleAssignments.set(record.assignment.assignmentId, record)
      }
    }
    for (const event of roleBackfillEntityEvents) {
      if (event._tag !== "UpsertEntity") continue
      const attributes = Schema.decodeUnknownResult(EntityAttributes)(event.attributes)
      const userId = Result.isSuccess(attributes) ? attributes.success.userId : null
      if (userId === null || userId === undefined) continue
      const existing = yield* findEntity(persistence, scope, event.vendorImmutableId)
      if (existing === null) continue
      yield* reconcileTimeEntryContributor(
        persistence,
        digestService,
        scope,
        existing.entityId,
        userId,
        event.eventId,
        roleAssignments
      )
    }
    for (const event of entityEvents) {
      if (event._tag === "UpsertEntity") {
        if (event.entityType === "release") {
          nodeCount += (yield* materializeRelease(
            persistence,
            digestService,
            scope,
            settings,
            event
          )).nodeCount
          continue
        }
        if (event.entityType === "aws.codepipeline.pipeline") {
          yield* materializePipelineAuthority(persistence, digestService, scope, event)
          continue
        }
        const schemaBackfill = backfillEntityEventIds.has(event.eventId)
        const forcedPipelineProjection = event.entityType === "aws.codepipeline.execution" &&
          forcedPipelineExecutionEventIds.has(event.eventId)
        const receipt = yield* materializeUpsertEntity(
          persistence,
          digestService,
          scope,
          event,
          event.entityType === "aws.codepipeline.execution" ? pipelineEvents : acceptedEvents,
          forcedPipelineProjection || schemaBackfill,
          schemaBackfill,
          roleAssignments
        )
        entityProjectionCount += receipt.entityProjectionCount
        nodeCount += receipt.nodeCount
        skippedEntityCount += receipt.skippedEntityCount
      } else if (event._tag === "TombstoneEntity") {
        entityProjectionCount += (yield* materializeTombstoneEntity(persistence, scope, event)).entityProjectionCount
      }
    }
    for (const event of acceptedEvents) {
      if (event._tag !== "AppendEvidence") continue
      const receipt = yield* materializeEvidence(
        persistence,
        digestService,
        scope,
        settings,
        event
      )
      evidenceItemCount += receipt.evidenceItemCount
      evidenceClaimCount += receipt.evidenceClaimCount
    }
    for (const event of acceptedEvents) {
      if (event._tag !== "ProposeRelationship") continue
      const authoritativeMembership = scope.providerId === "jira" &&
        acceptedEvents.some((issue) =>
          hasAuthoritativeJiraFixVersions(issue) && isReleaseContainmentForIssue(event, issue)
        )
      const receipt = yield* materializeRelationship(persistence, digestService, scope, event, authoritativeMembership)
      nodeCount += receipt.nodeCount
      relationshipCount += receipt.relationshipCount
    }
    if (scope.providerId === "jira") {
      for (const event of materializationPage.events) {
        if (event._tag !== "ProposeRelationship" || accepted.has(event.eventId)) continue
        const authoritativeMembership = materializationPage.events.some((issue) =>
          hasAuthoritativeJiraFixVersions(issue) && isReleaseContainmentForIssue(event, issue)
        )
        if (!authoritativeMembership) continue
        const receipt = yield* materializeRelationship(persistence, digestService, scope, event, true, true)
        nodeCount += receipt.nodeCount
        relationshipCount += receipt.relationshipCount
      }
    }
    relationshipCount += yield* retireMissingJiraReleaseContainments(
      persistence,
      digestService,
      scope,
      acceptedEvents
    )
    // Replayed provider material also upgrades legacy exact-match rule revisions.
    {
      const inference = yield* materializeRelationshipInference(
        persistence,
        (identity) => stableUuid(digestService, identity, "relationship-inference"),
        scope,
        settings
      )
      evidenceClaimCount += inference.evidenceClaimCount
      evidenceItemCount += inference.evidenceItemCount
      nodeCount += inference.nodeCount
      relationshipCount += inference.relationshipCount
    }
    if (
      (settings.pipeline.releaseTargets?.length ?? 0) > 0 &&
      (acceptedEvents.length > 0 || entityProjectionCount > 0)
    ) {
      yield* reconcileReleaseTargets(persistence, scope.workspaceId, settings, scope.committedAt).pipe(
        Effect.provideService(Digest.Digest, digestService),
        Effect.provideService(SecureRandom.SecureRandom, secureRandom)
      )
    }
    return {
      pageCommitted: committed.pageCommitted,
      acceptedEventCount: acceptedEvents.length,
      entityProjectionCount,
      evidenceClaimCount,
      evidenceItemCount,
      nodeCount,
      personCount,
      relationshipCount,
      skippedEntityCount
    }
  })
  return yield* persistence.workspaceSettings.readAtomically(
    scope.workspaceId,
    materializeWithSettings
  )
})
