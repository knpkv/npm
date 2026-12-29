/** @effect-diagnostics strictEffectProvide:skip-file */
import * as NodeCrypto from "@effect/platform-node/NodeCrypto"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, describe, it } from "@effect/vitest"
import { CONFLUENCE_SCOPES, JIRA_SCOPES } from "@knpkv/atlassian-common/auth"
import { Context, Deferred, Effect, Fiber, Layer, Option, Ref, Result, Schema, Stream } from "effect"
import * as ConfigProvider from "effect/ConfigProvider"
import type * as Digest from "effect/crypto/Digest"
import * as SecureRandom from "effect/crypto/SecureRandom"
import * as DateTime from "effect/DateTime"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as TestClock from "effect/testing/TestClock"

import { descriptorIt } from "../fixtures/descriptorPublication.js"

import {
  AtlassianOAuthGrantId,
  type CreatePluginConnectionRequest,
  OpaqueMediaId,
  OpaqueSecretReference,
  PluginConfigurationKey,
  type PluginConfigurationPatchValue,
  PluginConnectionTestResult
} from "../../src/api/index.js"
import { derivePersonInitials, Person } from "../../src/domain/actors.js"
import { LedgerRevision } from "../../src/domain/deliveryGraph.js"
import {
  EntityId,
  EnvironmentId,
  EventCursor,
  EvidenceClaimId,
  EvidenceId,
  GraphNodeId,
  PersonId,
  PluginConnectionId,
  RelationshipId,
  RelationshipRepairProposalId,
  RelationshipRepairReviewId,
  ReleaseId,
  RoleAssignmentId,
  SessionId,
  WorkspaceId
} from "../../src/domain/identifiers.js"
import { NegotiatedPluginDescriptorV1 } from "../../src/domain/plugins/descriptor.js"
import { Release } from "../../src/domain/release.js"
import { deriveReleaseRelay } from "../../src/domain/releaseRelay.js"
import type { ProviderId } from "../../src/domain/sourceRevision.js"
import { UtcTimestamp } from "../../src/domain/utcTimestamp.js"
import {
  ApplicationConflict,
  ApplicationInvalidRequest,
  ApplicationResourceNotFound,
  ApplicationServiceUnavailable
} from "../../src/server/api/ApplicationServices.js"
import {
  listFirstPartyServiceMetadata,
  makeDeliveryGraphInspection,
  makeMediaReads,
  makePluginAdministration,
  makePluginAdministrationWithConnections,
  makePortfolioSnapshots,
  makeRelationshipRepairProposals,
  mapPersistenceReadError
} from "../../src/server/application/index.js"
import { Database, databaseLayer } from "../../src/server/persistence/Database.js"
import { BlobNotFoundError } from "../../src/server/persistence/object-store/BlobStoreError.js"
import { Persistence, persistenceLayerFromDatabase } from "../../src/server/persistence/Persistence.js"
import { PluginConnectionDisplayName, WorkspaceName } from "../../src/server/persistence/repositories/models.js"
import { StoredPluginConfiguration } from "../../src/server/persistence/repositories/pluginConfigurationModels.js"
import type { AtlassianOAuthGrantOperations } from "../../src/server/plugins/atlassian/AtlassianOAuthGrants.js"
import { firstPartyService } from "../../src/server/plugins/catalog/firstPartyServiceCatalog.js"
import { confluencePagePluginDescriptor } from "../../src/server/plugins/confluence/ConfluencePagePluginDefinition.js"
import { PluginAuthenticationFailure } from "../../src/server/plugins/failures.js"
import { jiraReadPluginDescriptor } from "../../src/server/plugins/jira/JiraReadPlugin.js"
import { negotiatePluginDescriptorV1 } from "../../src/server/plugins/negotiation.js"
import { PluginConnection } from "../../src/server/plugins/PluginConnection.js"
import type { PluginConnectionV1 } from "../../src/server/plugins/PluginConnection.js"
import type { PluginConnectionMapV1 } from "../../src/server/plugins/PluginConnectionMap.js"
import { DomainEventWakeups } from "../../src/server/runtime/DomainEventWakeups.js"
import { SecretRef } from "../../src/server/secrets/SecretRef.js"
import { SecretRoot, SecretStore } from "../../src/server/secrets/SecretStore.js"
import { SecretStoreIoError } from "../../src/server/secrets/SecretStoreError.js"
import { makePersistenceTestConfig } from "../persistence/fixtures.js"

const WORKSPACE_ID = Schema.decodeSync(WorkspaceId)("01890f6f-6d6a-7cc0-98d2-000000000071")
const OTHER_WORKSPACE_ID = Schema.decodeSync(WorkspaceId)("01890f6f-6d6a-7cc0-98d2-000000000072")
const PLUGIN_ID = Schema.decodeSync(PluginConnectionId)("01890f6f-6d6a-7cc0-98d2-000000000073")
const UNREADY_PLUGIN_ID = Schema.decodeSync(PluginConnectionId)("01890f6f-6d6a-7cc0-98d2-000000000074")
const CONFLUENCE_PLUGIN_ID = Schema.decodeSync(PluginConnectionId)("01890f6f-6d6a-7cc0-98d2-00000000008b")
const CODEPIPELINE_PLUGIN_ID = Schema.decodeSync(PluginConnectionId)("01890f6f-6d6a-7cc0-98d2-00000000008c")
const PROVISIONED_PLUGIN_ID = Schema.decodeSync(PluginConnectionId)("01890f6f-6d6a-7cc0-98d2-00000000008d")
const INVALID_PLUGIN_ID = Schema.decodeSync(PluginConnectionId)("01890f6f-6d6a-7cc0-98d2-00000000008e")
const FAILED_PLUGIN_ID = Schema.decodeSync(PluginConnectionId)("01890f6f-6d6a-7cc0-98d2-00000000008f")
const DUPLICATE_AWS_PLUGIN_ID = Schema.decodeSync(PluginConnectionId)("01890f6f-6d6a-7cc0-98d2-000000000092")
const DUPLICATE_ATLASSIAN_PLUGIN_ID = Schema.decodeSync(PluginConnectionId)(
  "01890f6f-6d6a-7cc0-98d2-000000000093"
)
const RELEASE_ID = Schema.decodeSync(ReleaseId)("01890f6f-6d6a-7cc0-98d2-000000000075")
const ENVIRONMENT_ID = Schema.decodeSync(EnvironmentId)("01890f6f-6d6a-7cc0-98d2-000000000076")
const RELATIONSHIP_ID = Schema.decodeSync(RelationshipId)("01890f6f-6d6a-7cc0-98d2-000000000077")
const INSPECTED_ENTITY_ID = Schema.decodeSync(EntityId)("01890f6f-6d6a-7cc0-98d2-000000000097")
const INSPECTED_ENTITY_NODE_ID = Schema.decodeSync(GraphNodeId)("01890f6f-6d6a-7cc0-98d2-000000000098")
const INSPECTED_MISSING_NODE_ID = Schema.decodeSync(GraphNodeId)("01890f6f-6d6a-7cc0-98d2-000000000099")
const INSPECTED_EVIDENCE_ID = Schema.decodeSync(EvidenceId)("01890f6f-6d6a-7cc0-98d2-00000000009a")
const INSPECTED_CLAIM_ID = Schema.decodeSync(EvidenceClaimId)("01890f6f-6d6a-7cc0-98d2-00000000009b")
const INSPECTED_RELATIONSHIP_ID = Schema.decodeSync(RelationshipId)("01890f6f-6d6a-7cc0-98d2-00000000009c")
const REPAIR_PROPOSAL_ID = Schema.decodeSync(RelationshipRepairProposalId)(
  "01890f6f-6d6a-7cc0-98d2-000000000079"
)
const OTHER_REPAIR_PROPOSAL_ID = Schema.decodeSync(RelationshipRepairProposalId)(
  "01890f6f-6d6a-7cc0-98d2-00000000007a"
)
const OWNER_SESSION_ID = Schema.decodeSync(SessionId)("01890f6f-6d6a-7cc0-98d2-00000000007b")
const OWNER_PERSON_ID = Schema.decodeSync(PersonId)("01890f6f-6d6a-7cc0-98d2-00000000007c")
const WATCHER_SESSION_ID = Schema.decodeSync(SessionId)("01890f6f-6d6a-7cc0-98d2-00000000007d")
const WATCHER_PERSON_ID = Schema.decodeSync(PersonId)("01890f6f-6d6a-7cc0-98d2-00000000007e")
const APPROVER_SESSION_ID = Schema.decodeSync(SessionId)("01890f6f-6d6a-7cc0-98d2-000000000081")
const APPROVER_PERSON_ID = Schema.decodeSync(PersonId)("01890f6f-6d6a-7cc0-98d2-000000000082")
const REPAIR_REVIEW_ID = Schema.decodeSync(RelationshipRepairReviewId)(
  "01890f6f-6d6a-7cc0-98d2-000000000083"
)
const OTHER_REPAIR_REVIEW_ID = Schema.decodeSync(RelationshipRepairReviewId)(
  "01890f6f-6d6a-7cc0-98d2-000000000084"
)
const STALE_APPLY_RELATIONSHIP_ID = Schema.decodeSync(RelationshipId)(
  "01890f6f-6d6a-7cc0-98d2-000000000085"
)
const STALE_APPLY_PROPOSAL_ID = Schema.decodeSync(RelationshipRepairProposalId)(
  "01890f6f-6d6a-7cc0-98d2-000000000086"
)
const STALE_APPLY_REVIEW_ID = Schema.decodeSync(RelationshipRepairReviewId)(
  "01890f6f-6d6a-7cc0-98d2-000000000087"
)
const APPLICATION_PAGE_REVIEW_ID = Schema.decodeSync(RelationshipRepairReviewId)(
  "01890f6f-6d6a-7cc0-98d2-000000000088"
)
const OTHER_RELEASE_ID = Schema.decodeSync(ReleaseId)("01890f6f-6d6a-7cc0-98d2-000000000078")
const RELATIONSHIP_REVISION = Schema.decodeSync(LedgerRevision)(1)
const T0 = Schema.decodeSync(UtcTimestamp)("2026-07-14T10:00:00.000Z")
const SNAPSHOT_AT = Schema.decodeSync(UtcTimestamp)("2026-07-14T10:10:00.000Z")
const BACKDATED_APPLY_AT = Schema.decodeSync(UtcTimestamp)("2026-07-14T10:05:00.000Z")
const APPLICATION_PAGE_FILLER_COUNT = 127
const APPLICATION_PAGE_PROPOSED_AT_TEXT = "2026-07-14T10:20:00.000Z"
const APPLICATION_PAGE_PROPOSED_AT = Schema.decodeSync(UtcTimestamp)(APPLICATION_PAGE_PROPOSED_AT_TEXT)
const APPLICATION_PAGE_APPLIED_AT = Schema.decodeSync(UtcTimestamp)("2026-07-14T10:21:00.000Z")

const epochMillis = (timestamp: UtcTimestamp): number => DateTime.toEpochMillis(timestamp)

const descriptor = {
  contractId: "dev.knpkv.control-center.plugin",
  contractVersion: { major: 1, minor: 0, patch: 0 },
  pluginId: "dev.knpkv.jira",
  adapterVersion: { major: 2, minor: 1, patch: 0 },
  displayName: "Jira",
  configurationFields: [
    {
      _tag: "text",
      key: "site",
      label: "Site",
      description: "Atlassian site name",
      required: true
    },
    {
      _tag: "select",
      key: "project",
      label: "Project",
      description: "Default Jira project",
      required: true,
      options: [{ label: "Payments", value: "PAY" }]
    },
    {
      _tag: "secret-reference",
      key: "token",
      label: "Token",
      description: "API token reference",
      required: true,
      secretKind: "token"
    }
  ],
  capabilities: [{ capabilityId: "entity.read", supportedVersions: [1], requirement: "required" }]
}

const negotiatedDescriptor = Schema.decodeUnknownSync(NegotiatedPluginDescriptorV1)({
  descriptor,
  capabilities: [{ capabilityId: "entity.read", version: 1 }]
})

const compatibleHistoricalJiraDescriptor = {
  ...jiraReadPluginDescriptor,
  adapterVersion: { major: 0, minor: 1, patch: 0 },
  capabilities: [{ capabilityId: "entity.read", supportedVersions: [1], requirement: "required" }]
}

const preOAuthAtlassianDescriptor = (providerId: "jira" | "confluence") => {
  const descriptor = providerId === "jira" ? jiraReadPluginDescriptor : confluencePagePluginDescriptor
  return {
    ...descriptor,
    configurationFields: descriptor.configurationFields.flatMap((field) => {
      if (providerId === "jira" && (field.key === "siteId" || field.key === "projectId")) return []
      if (field.key === "authMode" || field.key === "oauthProfileId") return []
      if (field.key !== "email") return [{ ...field, required: field.key === "apiToken" ? true : field.required }]
      return [{
        ...field,
        description: providerId === "jira"
          ? "Atlassian account email used for Jira Cloud basic authentication."
          : "Atlassian account email used for Confluence Cloud basic authentication.",
        required: true
      }]
    })
  }
}

const release = Schema.decodeSync(Release)({
  createdAt: "2026-07-14T10:00:00.000Z",
  freshness: {
    _tag: "missing",
    pluginHealth: { _tag: "healthy", checkedAt: "2026-07-14T10:01:00.000Z" },
    provenance: { _tag: "none", pluginConnectionId: PLUGIN_ID },
    sourceObservedAt: null,
    staleAfterSeconds: 300,
    synchronizedAt: "2026-07-14T10:01:00.000Z"
  },
  id: RELEASE_ID,
  lifecycle: "candidate",
  relay: deriveReleaseRelay(RELEASE_ID),
  roleAssignments: [],
  serviceName: "payments-api",
  sourceRevisions: [],
  targetEnvironmentIds: [ENVIRONMENT_ID],
  updatedAt: "2026-07-14T10:01:00.000Z",
  version: "2.18.0-rc.1",
  workspaceId: WORKSPACE_ID
})

const currentRelease = Schema.decodeSync(Release)({
  ...Schema.encodeSync(Release)(release),
  freshness: {
    _tag: "current",
    pluginHealth: { _tag: "healthy", checkedAt: "2026-07-14T10:01:00.000Z" },
    provenance: {
      _tag: "provider",
      sourceRevision: {
        pluginConnectionId: PLUGIN_ID,
        providerId: "jira",
        vendorImmutableId: "release-42",
        revision: "release-r1",
        normalizationSchemaVersion: 1,
        sourceUrl: null,
        firstObservedAt: "2026-07-14T10:00:00.000Z",
        lastObservedAt: "2026-07-14T10:00:00.000Z",
        synchronizedAt: "2026-07-14T10:01:00.000Z"
      }
    },
    sourceObservedAt: "2026-07-14T10:00:00.000Z",
    staleAfterSeconds: 300,
    synchronizedAt: "2026-07-14T10:01:00.000Z"
  },
  sourceRevisions: [{
    pluginConnectionId: PLUGIN_ID,
    providerId: "jira",
    vendorImmutableId: "release-42",
    revision: "release-r1",
    normalizationSchemaVersion: 1,
    sourceUrl: null,
    firstObservedAt: "2026-07-14T10:00:00.000Z",
    lastObservedAt: "2026-07-14T10:00:00.000Z",
    synchronizedAt: "2026-07-14T10:01:00.000Z"
  }]
})

const withApplication = <Success, Failure>(
  use: Effect.Effect<
    Success,
    Failure,
    | Digest.Digest
    | SecureRandom.SecureRandom
    | Database
    | DomainEventWakeups
    | FileSystem.FileSystem
    | Path.Path
    | Persistence
    | SecretStore
  >
) =>
  Effect.gen(function*() {
    const config = yield* makePersistenceTestConfig("control-center-application-")
    const secretRoot = SecretRoot.make(`${config.blobRoot.slice(0, -"/blobs".length)}/secrets`)
    const database = databaseLayer(config)
    const applicationDependencies = Layer.mergeAll(
      database,
      persistenceLayerFromDatabase(config).pipe(Layer.provide(database)),
      DomainEventWakeups.layer,
      SecretStore.layer({ secretRoot })
    )
    return yield* use.pipe(Effect.provide(applicationDependencies))
  }).pipe(Effect.provide([NodeServices.layer, NodeCrypto.layer]), Effect.scoped)

const setup = Effect.gen(function*() {
  const database = yield* Database
  const persistence = yield* Persistence
  yield* persistence.workspaces.create(WORKSPACE_ID, {
    displayName: WorkspaceName.make("Payments"),
    createdAt: T0
  })
  yield* persistence.workspaces.create(OTHER_WORKSPACE_ID, {
    displayName: WorkspaceName.make("Other"),
    createdAt: T0
  })
  yield* persistence.people.createPerson(
    WORKSPACE_ID,
    Schema.decodeSync(Person)({
      personId: OWNER_PERSON_ID,
      displayName: "Release Owner",
      avatar: { _tag: "initials", text: "RO" },
      isActive: true,
      sourceIdentities: []
    }),
    T0
  )
  yield* persistence.people.createPerson(
    WORKSPACE_ID,
    Schema.decodeSync(Person)({
      personId: APPROVER_PERSON_ID,
      displayName: "Release Approver",
      avatar: { _tag: "initials", text: "RA" },
      isActive: true,
      sourceIdentities: []
    }),
    T0
  )
  yield* database.sql`INSERT INTO sessions (
    workspace_id, session_id, token_hash, csrf_hash, actor_kind, person_id,
    agent_id, permission, created_at, last_seen_at, idle_expires_at,
    absolute_expires_at, revoked_at
  ) VALUES (
    ${WORKSPACE_ID}, ${OWNER_SESSION_ID}, ${"ab".repeat(32)}, ${"cd".repeat(32)},
    'human', ${OWNER_PERSON_ID}, NULL, 'workspace-owner',
    '2026-07-14T10:00:00.000Z', '2026-07-14T10:01:00.000Z',
    '2026-07-31T00:00:00.000Z', '2026-08-31T00:00:00.000Z', NULL
  )`
  yield* database.sql`INSERT INTO sessions (
    workspace_id, session_id, token_hash, csrf_hash, actor_kind, person_id,
    agent_id, permission, created_at, last_seen_at, idle_expires_at,
    absolute_expires_at, revoked_at
  ) VALUES (
    ${WORKSPACE_ID}, ${APPROVER_SESSION_ID}, ${"12".repeat(32)}, ${"34".repeat(32)},
    'human', ${APPROVER_PERSON_ID}, NULL, 'workspace-approver',
    '2026-07-14T10:00:00.000Z', '2026-07-14T10:01:00.000Z',
    '2026-07-31T00:00:00.000Z', '2026-08-31T00:00:00.000Z', NULL
  )`
  yield* database.sql`INSERT INTO sessions (
    workspace_id, session_id, token_hash, csrf_hash, actor_kind, person_id,
    agent_id, permission, created_at, last_seen_at, idle_expires_at,
    absolute_expires_at, revoked_at
  ) VALUES (
    ${WORKSPACE_ID}, ${WATCHER_SESSION_ID}, ${"ef".repeat(32)}, ${"01".repeat(32)},
    'human', ${WATCHER_PERSON_ID}, NULL, 'watcher',
    '2026-07-14T10:00:00.000Z', '2026-07-14T10:01:00.000Z',
    '2026-07-31T00:00:00.000Z', '2026-08-31T00:00:00.000Z', NULL
  )`
  yield* persistence.pluginConnections.create(WORKSPACE_ID, {
    pluginConnectionId: PLUGIN_ID,
    providerId: "jira",
    displayName: PluginConnectionDisplayName.make("Payments Jira"),
    isEnabled: true,
    createdAt: T0
  })
  yield* persistence.pluginConnections.create(WORKSPACE_ID, {
    pluginConnectionId: UNREADY_PLUGIN_ID,
    providerId: "jira",
    displayName: PluginConnectionDisplayName.make("Unready Jira"),
    isEnabled: false,
    createdAt: T0
  })
  yield* persistence.pluginRuntime.acceptPluginDescriptor(
    WORKSPACE_ID,
    PLUGIN_ID,
    "jira",
    descriptor,
    0,
    T0
  )
  return persistence
})

describe("application adapters", () => {
  it("exposes the fixed five first-party services before any connection exists", () => {
    assert.deepStrictEqual(
      listFirstPartyServiceMetadata().map(({ displayName, providerId }) => ({ displayName, providerId })),
      [
        { displayName: "CodeCommit", providerId: "codecommit" },
        { displayName: "CodePipeline", providerId: "codepipeline" },
        { displayName: "Jira", providerId: "jira" },
        { displayName: "Confluence", providerId: "confluence" },
        { displayName: "Clockify", providerId: "clockify" }
      ]
    )
  })

  it.effect("enables and disables one connection without rebuilding the service registry", () =>
    withApplication(Effect.gen(function*() {
      yield* setup
      yield* TestClock.setTime(epochMillis(SNAPSHOT_AT))
      const invalidations = yield* Ref.make(0)
      const administration = yield* makePluginAdministrationWithConnections({
        contextEffect: () => Effect.die("enablement does not acquire a provider client"),
        invalidate: () => Ref.update(invalidations, (count) => count + 1)
      })
      const setEnabled = administration.setConnectionEnabled
      assert.isDefined(setEnabled)

      const enabled = yield* setEnabled({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: UNREADY_PLUGIN_ID,
        isEnabled: true
      })
      assert.isTrue(enabled.isEnabled)
      assert.strictEqual(yield* Ref.get(invalidations), 1)

      const unchanged = yield* setEnabled({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: UNREADY_PLUGIN_ID,
        isEnabled: true
      })
      assert.isTrue(unchanged.isEnabled)
      assert.strictEqual(yield* Ref.get(invalidations), 1)

      const disabled = yield* setEnabled({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: UNREADY_PLUGIN_ID,
        isEnabled: false
      })
      assert.isFalse(disabled.isEnabled)
      assert.strictEqual(yield* Ref.get(invalidations), 2)
      const persistence = yield* Persistence
      assert.isFalse((yield* persistence.pluginConnections.get(WORKSPACE_ID, UNREADY_PLUGIN_ID)).isEnabled)

      const disconnectedAdministration = yield* makePluginAdministration
      const disconnectedSetEnabled = disconnectedAdministration.setConnectionEnabled
      assert.isDefined(disconnectedSetEnabled)
      const enableWithoutRuntime = yield* disconnectedSetEnabled({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: UNREADY_PLUGIN_ID,
        isEnabled: true
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(enableWithoutRuntime))
      if (Result.isFailure(enableWithoutRuntime)) {
        assert.instanceOf(enableWithoutRuntime.failure, ApplicationServiceUnavailable)
      }
      assert.isFalse((yield* persistence.pluginConnections.get(WORKSPACE_ID, UNREADY_PLUGIN_ID)).isEnabled)
    })))

  it.effect("projects disabled health and invalidates live portfolios only for real state changes", () =>
    withApplication(
      Effect.gen(function*() {
        const persistence = yield* setup
        const initialRuntime = yield* persistence.pluginRuntime.getRuntime(WORKSPACE_ID, PLUGIN_ID)
        const runtime = yield* persistence.pluginRuntime.acceptPluginDescriptor(
          WORKSPACE_ID,
          PLUGIN_ID,
          "jira",
          compatibleHistoricalJiraDescriptor,
          initialRuntime.revision,
          T0
        )
        yield* persistence.pluginRuntime.recordHealth(
          WORKSPACE_ID,
          PLUGIN_ID,
          runtime.revision,
          { _tag: "healthy", checkedAt: T0 },
          0
        )
        yield* TestClock.setTime(epochMillis(SNAPSHOT_AT))
        const administration = yield* makePluginAdministrationWithConnections({
          contextEffect: () => Effect.die("enablement does not acquire a provider client"),
          invalidate: () => Effect.void
        })
        const setEnabled = administration.setConnectionEnabled
        assert.isDefined(setEnabled)

        const unchanged = yield* setEnabled({
          workspaceId: WORKSPACE_ID,
          pluginConnectionId: PLUGIN_ID,
          isEnabled: true
        })
        assert.strictEqual(unchanged.health?._tag, "healthy")

        const wakeups = yield* DomainEventWakeups
        const wakeStream = yield* wakeups.subscribe(WORKSPACE_ID)
        const wakeFiber = yield* Stream.runHead(wakeStream).pipe(
          Effect.scoped,
          Effect.forkChild({ startImmediately: true })
        )
        const disabled = yield* setEnabled({
          workspaceId: WORKSPACE_ID,
          pluginConnectionId: PLUGIN_ID,
          isEnabled: false
        })
        assert.strictEqual(disabled.health?._tag, "disabled")
        assert.isFalse(disabled.supportsSynchronization)
        assert.deepStrictEqual(yield* Fiber.join(wakeFiber), Option.some(WORKSPACE_ID))
        const listedDisabled = (yield* administration.list(WORKSPACE_ID)).find(
          ({ pluginConnectionId }) => pluginConnectionId === PLUGIN_ID
        )
        assert.strictEqual(listedDisabled?.health?._tag, "disabled")
        assert.isFalse(listedDisabled?.supportsSynchronization)
        assert.strictEqual(
          (yield* administration.health({ workspaceId: WORKSPACE_ID, pluginConnectionId: PLUGIN_ID })).health._tag,
          "disabled"
        )

        yield* setEnabled({ workspaceId: WORKSPACE_ID, pluginConnectionId: PLUGIN_ID, isEnabled: false })
        const events = yield* persistence.events.pageAfter(WORKSPACE_ID, EventCursor.make(0), 128)
        assert.strictEqual(events._tag, "page")
        if (events._tag === "page") {
          assert.lengthOf(events.events, 1)
          assert.strictEqual(events.events[0]?.payload.reason, "plugin-health")
        }
      }).pipe(Effect.scoped)
    ))

  it.effect("finishes runtime invalidation when enablement is interrupted after its metadata commit", () =>
    withApplication(
      Effect.gen(function*() {
        yield* setup
        yield* TestClock.setTime(epochMillis(SNAPSHOT_AT))
        const invalidationStarted = yield* Deferred.make<void>()
        const releaseInvalidation = yield* Deferred.make<void>()
        const invalidations = yield* Ref.make(0)
        const administration = yield* makePluginAdministrationWithConnections({
          contextEffect: () => Effect.die("enablement does not acquire a provider client"),
          invalidate: () =>
            Deferred.succeed(invalidationStarted, undefined).pipe(
              Effect.andThen(Deferred.await(releaseInvalidation)),
              Effect.andThen(Ref.update(invalidations, (count) => count + 1))
            )
        })
        const setEnabled = administration.setConnectionEnabled
        assert.isDefined(setEnabled)
        const enablementFiber = yield* setEnabled({
          workspaceId: WORKSPACE_ID,
          pluginConnectionId: PLUGIN_ID,
          isEnabled: false
        }).pipe(Effect.forkScoped)
        yield* Deferred.await(invalidationStarted)

        const interruptFinished = yield* Deferred.make<void>()
        const interruptFiber = yield* Fiber.interrupt(enablementFiber).pipe(
          Effect.andThen(Deferred.succeed(interruptFinished, undefined)),
          Effect.forkScoped
        )
        yield* Effect.yieldNow
        assert.isFalse(yield* Deferred.isDone(interruptFinished))

        yield* Deferred.succeed(releaseInvalidation, undefined)
        yield* Fiber.join(interruptFiber)
        assert.strictEqual(yield* Ref.get(invalidations), 1)
        const persistence = yield* Persistence
        assert.isFalse((yield* persistence.pluginConnections.get(WORKSPACE_ID, PLUGIN_ID)).isEnabled)
      }).pipe(Effect.scoped)
    ))

  it.effect("keeps setup fields aligned with every canonical runtime descriptor", () =>
    Effect.gen(function*() {
      const providerIds: ReadonlyArray<ProviderId> = ["codecommit", "codepipeline", "jira", "confluence", "clockify"]
      for (const providerId of providerIds) {
        const catalog = firstPartyService(providerId)
        assert.isDefined(catalog)
        if (catalog === undefined) continue
        const descriptor = yield* negotiatePluginDescriptorV1(catalog.rawDescriptor)
        assert.deepStrictEqual(
          catalog.metadata.configurationFields.map(({ key, kind }) => ({ key, kind })),
          descriptor.descriptor.configurationFields.map(({ _tag, key }) => ({
            key,
            kind: _tag === "secret-reference" ? "secret" : _tag
          }))
        )
      }
    }))

  it.effect("creates secrets, disabled metadata, canonical configuration, descriptor, enablement, and identity in order", () =>
    withApplication(Effect.gen(function*() {
      yield* setup
      const invalidations = yield* Ref.make(0)
      const connection: PluginConnectionV1 = {
        descriptor: negotiatedDescriptor,
        discover: Effect.succeed({
          account: { providerImmutableId: "atlassian-account-789", displayName: "Provisioned Owner" },
          workspace: { providerImmutableId: "site-789", displayName: "Provisioned Jira" },
          resource: { providerImmutableId: "project-789", displayName: "Payments" },
          endpoints: [],
          discoveredAt: T0
        }),
        health: Effect.succeed({ _tag: "healthy", checkedAt: T0 }),
        sync: () => Stream.die("not used"),
        readEntity: () => Effect.die("not used"),
        diff: Option.none(),
        proposeAction: () => Effect.die("not used")
      }
      const awsConnection: PluginConnectionV1 = {
        ...connection,
        discover: Effect.succeed({
          account: { providerImmutableId: "123456789012", displayName: "123456789012" },
          workspace: null,
          resource: { providerImmutableId: "eu-west-1:payments", displayName: "payments" },
          endpoints: [],
          discoveredAt: T0
        })
      }
      const confluenceConnection: PluginConnectionV1 = {
        ...connection,
        discover: Effect.succeed({
          account: { providerImmutableId: "atlassian-account-789", displayName: "Provisioned Owner" },
          workspace: { providerImmutableId: "site-789", displayName: "Provisioned Jira" },
          resource: { providerImmutableId: "space-789", displayName: "Space · space-789" },
          endpoints: [],
          discoveredAt: T0
        })
      }
      const pluginConnections: PluginConnectionMapV1 = {
        contextEffect: ({ pluginConnectionId, workspaceId }) =>
          workspaceId === WORKSPACE_ID && [
              PROVISIONED_PLUGIN_ID,
              CONFLUENCE_PLUGIN_ID,
              CODEPIPELINE_PLUGIN_ID
            ].includes(pluginConnectionId)
            ? Effect.succeed(Context.make(
              PluginConnection,
              pluginConnectionId === CODEPIPELINE_PLUGIN_ID
                ? awsConnection
                : pluginConnectionId === CONFLUENCE_PLUGIN_ID
                ? confluenceConnection
                : connection
            ))
            : Effect.die("provisioning crossed its requested scope"),
        invalidate: () => Ref.update(invalidations, (count) => count + 1)
      }
      const administration = yield* makePluginAdministrationWithConnections(pluginConnections)
      const operation = administration.connectAndTest
      assert.isDefined(operation)
      const response = yield* operation({
        workspaceId: WORKSPACE_ID,
        request: {
          pluginConnectionId: PROVISIONED_PLUGIN_ID,
          providerId: "jira",
          displayName: "Provisioned Jira",
          values: [
            { _tag: "url", key: PluginConfigurationKey.make("webBaseUrl"), value: "https://knpkv.atlassian.net/" },
            { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "site-789" },
            { _tag: "text", key: PluginConfigurationKey.make("projectId"), value: "project-789" },
            { _tag: "text", key: PluginConfigurationKey.make("email"), value: "owner@example.com" },
            { _tag: "secret", key: PluginConfigurationKey.make("apiToken"), value: "plaintext-token-canary" }
          ]
        }
      })

      assert.isTrue(response.connection.isEnabled)
      assert.strictEqual(response.connection.providerId, "jira")
      assert.strictEqual(response.configuration.revision, 1)
      assert.deepInclude(response.configuration.values, {
        _tag: "secret-reference",
        key: PluginConfigurationKey.make("apiToken"),
        state: "configured"
      })
      assert.deepInclude(response.configuration.values, {
        _tag: "secret-reference",
        key: PluginConfigurationKey.make("email"),
        state: "configured"
      })
      assert.deepInclude(response.configuration.values, {
        _tag: "url",
        key: PluginConfigurationKey.make("webBaseUrl"),
        value: "https://knpkv.atlassian.net/"
      })
      assert.strictEqual(response.test._tag, "healthy")
      if (response.test._tag === "healthy") {
        assert.strictEqual(response.test.identity.displayName, "Provisioned Owner")
        assert.strictEqual(response.test.identity.providerImmutableId, "atlassian-account-789")
      }
      assert.strictEqual(yield* Ref.get(invalidations), 1)

      const persistence = yield* Persistence
      const record = yield* persistence.pluginConnections.get(WORKSPACE_ID, PROVISIONED_PLUGIN_ID)
      assert.isTrue(record.isEnabled)
      assert.strictEqual(record.revision, 3)
      const runtime = yield* persistence.pluginRuntime.getRuntime(WORKSPACE_ID, PROVISIONED_PLUGIN_ID)
      assert.include(runtime.descriptorJson, "apiToken")
      const database = yield* Database
      const rows = yield* database.sql<{ readonly configurationJson: string }>`SELECT
        configuration_json AS configurationJson
        FROM plugin_configurations
        WHERE workspace_id = ${WORKSPACE_ID} AND plugin_connection_id = ${PROVISIONED_PLUGIN_ID}`
      assert.lengthOf(rows, 1)
      assert.notInclude(rows[0]?.configurationJson ?? "", "plaintext-token-canary")
      assert.notInclude(rows[0]?.configurationJson ?? "", "owner@example.com")
      assert.notInclude(JSON.stringify(response), "plaintext-token-canary")
      assert.notInclude(JSON.stringify(response), "owner@example.com")
      assert.notMatch(JSON.stringify(response), /secret_[0-9a-f]{64}/u)

      const roundTripped = yield* administration.patchConfiguration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PROVISIONED_PLUGIN_ID,
        patch: {
          expectedRevision: response.configuration.revision,
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("authMode"), value: "api-token" },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("apiToken"),
              operation: { _tag: "keep" }
            },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("email"),
              operation: { _tag: "keep" }
            },
            { _tag: "integer", key: PluginConfigurationKey.make("maximumPages"), value: 5 },
            { _tag: "integer", key: PluginConfigurationKey.make("operationTimeoutMillis"), value: 30_000 },
            { _tag: "integer", key: PluginConfigurationKey.make("pageSize"), value: 49 },
            { _tag: "text", key: PluginConfigurationKey.make("projectId"), value: "project-789" },
            { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "site-789" },
            {
              _tag: "url",
              key: PluginConfigurationKey.make("webBaseUrl"),
              value: "https://knpkv.atlassian.net/"
            }
          ]
        }
      })
      assert.strictEqual(roundTripped.revision, 2)
      assert.deepInclude(roundTripped.values, {
        _tag: "secret-reference",
        key: PluginConfigurationKey.make("email"),
        state: "configured"
      })
      assert.deepInclude(roundTripped.values, {
        _tag: "integer",
        key: PluginConfigurationKey.make("pageSize"),
        value: 49
      })

      const plaintextCredentialPatch = yield* administration.patchConfiguration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PROVISIONED_PLUGIN_ID,
        patch: {
          expectedRevision: roundTripped.revision,
          values: [
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("apiToken"),
              operation: { _tag: "keep" }
            },
            { _tag: "text", key: PluginConfigurationKey.make("email"), value: "plaintext@example.com" },
            { _tag: "integer", key: PluginConfigurationKey.make("maximumPages"), value: 5 },
            { _tag: "integer", key: PluginConfigurationKey.make("operationTimeoutMillis"), value: 30_000 },
            { _tag: "integer", key: PluginConfigurationKey.make("pageSize"), value: 49 },
            { _tag: "text", key: PluginConfigurationKey.make("projectId"), value: "project-789" },
            { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "site-789" },
            {
              _tag: "url",
              key: PluginConfigurationKey.make("webBaseUrl"),
              value: "https://knpkv.atlassian.net/"
            }
          ]
        }
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(plaintextCredentialPatch))
      if (Result.isFailure(plaintextCredentialPatch)) {
        assert.instanceOf(plaintextCredentialPatch.failure, ApplicationInvalidRequest)
      }

      const currentConfiguration = yield* persistence.pluginConfigurations.get(WORKSPACE_ID, PROVISIONED_PLUGIN_ID)
      assert.isTrue(Option.isSome(currentConfiguration))
      if (Option.isSome(currentConfiguration)) {
        assert.notInclude(JSON.stringify(currentConfiguration.value), "plaintext@example.com")
        const legacyConfiguration = yield* Schema.decodeUnknownEffect(StoredPluginConfiguration)(
          currentConfiguration.value.values.map((value) =>
            value.key === "email"
              ? { _tag: "text", key: "email", value: "legacy-owner@example.com" }
              : value
          )
        )
        yield* persistence.pluginConfigurations.update(
          WORKSPACE_ID,
          PROVISIONED_PLUGIN_ID,
          legacyConfiguration,
          currentConfiguration.value.revision,
          T0
        )
        const legacyRead = yield* administration.configuration({
          workspaceId: WORKSPACE_ID,
          pluginConnectionId: PROVISIONED_PLUGIN_ID
        })
        assert.deepInclude(legacyRead.values, {
          _tag: "secret-reference",
          key: PluginConfigurationKey.make("email"),
          state: "configured"
        })
        assert.notInclude(JSON.stringify(legacyRead), "legacy-owner@example.com")
      }

      const confluence = yield* operation({
        workspaceId: WORKSPACE_ID,
        request: {
          pluginConnectionId: CONFLUENCE_PLUGIN_ID,
          providerId: "confluence",
          displayName: "Provisioned Confluence",
          values: [
            { _tag: "url", key: PluginConfigurationKey.make("siteBaseUrl"), value: "https://knpkv.atlassian.net/" },
            { _tag: "text", key: PluginConfigurationKey.make("email"), value: "docs@example.com" },
            { _tag: "secret", key: PluginConfigurationKey.make("apiToken"), value: "confluence-token-canary" },
            { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "site-789" },
            { _tag: "text", key: PluginConfigurationKey.make("spaceId"), value: "space-1" },
            { _tag: "text", key: PluginConfigurationKey.make("probePageId"), value: "page-1" }
          ]
        }
      })
      assert.deepInclude(confluence.configuration.values, {
        _tag: "secret-reference",
        key: PluginConfigurationKey.make("email"),
        state: "configured"
      })
      assert.deepInclude(confluence.configuration.values, {
        _tag: "text",
        key: PluginConfigurationKey.make("spaceId"),
        value: "space-1"
      })
      assert.notInclude(JSON.stringify(confluence), "docs@example.com")
      assert.isNotNull(response.connection.providerAccountId)
      assert.strictEqual(response.connection.providerAccountId, confluence.connection.providerAccountId)
      assert.notStrictEqual(response.connection.followedResourceId, confluence.connection.followedResourceId)
      if (response.connection.providerAccountId === null) return assert.fail("Atlassian site was not materialized")
      const atlassianAccounts = yield* persistence.providerAccounts.list(WORKSPACE_ID)
      assert.lengthOf(atlassianAccounts, 1)
      assert.strictEqual(atlassianAccounts[0]?.providerFamily, "atlassian")
      assert.strictEqual(atlassianAccounts[0]?.vendorAccountId, "site-789")
      assert.deepStrictEqual(
        (yield* persistence.providerAccounts.listResources(WORKSPACE_ID, response.connection.providerAccountId))
          .map(({ providerId, vendorResourceId }) => ({ providerId, vendorResourceId }))
          .sort((left, right) => left.providerId.localeCompare(right.providerId)),
        [
          { providerId: "confluence", vendorResourceId: "space-789" },
          { providerId: "jira", vendorResourceId: "project-789" }
        ]
      )

      const codeCommit = yield* operation({
        workspaceId: WORKSPACE_ID,
        request: {
          pluginConnectionId: CODEPIPELINE_PLUGIN_ID,
          providerId: "codecommit",
          displayName: "Provisioned CodeCommit",
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("profile"), value: "delivery" },
            { _tag: "text", key: PluginConfigurationKey.make("region"), value: "eu-west-1" },
            { _tag: "text", key: PluginConfigurationKey.make("repositoryName"), value: "payments" }
          ]
        }
      })
      assert.deepInclude(codeCommit.configuration.values, {
        _tag: "secret-reference",
        key: PluginConfigurationKey.make("profile"),
        state: "configured"
      })
      assert.strictEqual(yield* Ref.get(invalidations), 4)
    })))

  it.effect("retains a visible disabled durable draft when no runtime map is installed", () =>
    withApplication(Effect.gen(function*() {
      yield* setup
      const administration = yield* makePluginAdministration
      const operation = administration.connectAndTest
      assert.isDefined(operation)
      const result = yield* operation({
        workspaceId: WORKSPACE_ID,
        request: {
          pluginConnectionId: PROVISIONED_PLUGIN_ID,
          providerId: "codecommit",
          displayName: "Draft CodeCommit",
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("profile"), value: "default" },
            { _tag: "text", key: PluginConfigurationKey.make("region"), value: "eu-west-1" },
            { _tag: "text", key: PluginConfigurationKey.make("repositoryName"), value: "payments" }
          ]
        }
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(result))
      if (Result.isFailure(result)) assert.instanceOf(result.failure, ApplicationServiceUnavailable)

      const persistence = yield* Persistence
      const draft = yield* persistence.pluginConnections.get(WORKSPACE_ID, PROVISIONED_PLUGIN_ID)
      assert.isFalse(draft.isEnabled)
      assert.isTrue(Option.isSome(yield* persistence.pluginConfigurations.get(WORKSPACE_ID, PROVISIONED_PLUGIN_ID)))
      const runtime = yield* persistence.pluginRuntime.getRuntime(WORKSPACE_ID, PROVISIONED_PLUGIN_ID)
      assert.strictEqual(runtime.health._tag, "disabled")
      const listed = yield* administration.list(WORKSPACE_ID)
      assert.strictEqual(
        listed.find(({ pluginConnectionId }) => pluginConnectionId === PROVISIONED_PLUGIN_ID)?.health?._tag,
        "disabled"
      )
      const metadata = yield* administration.configurationMetadata({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PROVISIONED_PLUGIN_ID
      })
      assert.strictEqual(metadata.pluginId, "dev.knpkv.codecommit")
    })))

  it.effect("shares one Atlassian site across Jira and Confluence and rejects duplicate resources", () =>
    withApplication(Effect.gen(function*() {
      yield* setup
      const atlassianConnection = (
        resource: { readonly providerImmutableId: string; readonly displayName: string }
      ): PluginConnectionV1 => ({
        descriptor: negotiatedDescriptor,
        discover: Effect.succeed({
          account: { providerImmutableId: "account-avery", displayName: "Avery Bell" },
          workspace: { providerImmutableId: "cloud-acme", displayName: "acme.atlassian.net" },
          resource,
          endpoints: [],
          discoveredAt: T0
        }),
        health: Effect.succeed({ _tag: "healthy", checkedAt: T0 }),
        sync: () => Stream.die("not used"),
        readEntity: () => Effect.die("not used"),
        diff: Option.none(),
        proposeAction: () => Effect.die("not used")
      })
      const jiraConnection = atlassianConnection({ providerImmutableId: "project-payments", displayName: "Payments" })
      const confluenceConnection = atlassianConnection({
        providerImmutableId: "space-payments",
        displayName: "Space · space-payments"
      })
      const administration = yield* makePluginAdministrationWithConnections({
        contextEffect: ({ pluginConnectionId, workspaceId }) =>
          workspaceId !== WORKSPACE_ID
            ? Effect.die("Atlassian setup crossed its requested workspace")
            : Effect.succeed(Context.make(
              PluginConnection,
              pluginConnectionId === PROVISIONED_PLUGIN_ID ? jiraConnection : confluenceConnection
            )),
        invalidate: () => Effect.void
      })
      const connect = administration.connectAndTest
      const connectBatch = administration.connectAndTestBatch
      assert.isDefined(connect)
      assert.isDefined(connectBatch)

      const batch = yield* connectBatch({
        workspaceId: WORKSPACE_ID,
        requests: [
          {
            pluginConnectionId: PROVISIONED_PLUGIN_ID,
            providerId: "jira",
            displayName: "Acme Jira",
            values: [
              { _tag: "url", key: PluginConfigurationKey.make("webBaseUrl"), value: "https://acme.atlassian.net/" },
              { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "cloud-acme" },
              { _tag: "text", key: PluginConfigurationKey.make("projectId"), value: "project-payments" },
              { _tag: "text", key: PluginConfigurationKey.make("email"), value: "avery@example.com" },
              { _tag: "secret", key: PluginConfigurationKey.make("apiToken"), value: "jira-token" }
            ]
          },
          {
            pluginConnectionId: CONFLUENCE_PLUGIN_ID,
            providerId: "confluence",
            displayName: "Payments space",
            values: [
              { _tag: "url", key: PluginConfigurationKey.make("siteBaseUrl"), value: "https://acme.atlassian.net/" },
              { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "cloud-acme" },
              { _tag: "text", key: PluginConfigurationKey.make("spaceId"), value: "space-payments" },
              { _tag: "text", key: PluginConfigurationKey.make("probePageId"), value: "page-health" },
              { _tag: "text", key: PluginConfigurationKey.make("email"), value: "avery@example.com" },
              { _tag: "secret", key: PluginConfigurationKey.make("apiToken"), value: "confluence-token" }
            ]
          }
        ]
      })
      const [jiraResult, confluenceResult] = batch.results
      if (jiraResult?._tag !== "succeeded" || confluenceResult?._tag !== "succeeded") {
        return assert.fail("healthy Atlassian setup batch did not succeed")
      }
      assert.isNotNull(jiraResult.response.connection.providerAccountId)
      assert.strictEqual(
        jiraResult.response.connection.providerAccountId,
        confluenceResult.response.connection.providerAccountId
      )
      assert.notStrictEqual(
        jiraResult.response.connection.followedResourceId,
        confluenceResult.response.connection.followedResourceId
      )

      const changedSpace = yield* administration.patchConfiguration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: CONFLUENCE_PLUGIN_ID,
        patch: {
          expectedRevision: confluenceResult.response.configuration.revision,
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("authMode"), value: "api-token" },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("apiToken"),
              operation: { _tag: "keep" }
            },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("email"),
              operation: { _tag: "keep" }
            },
            { _tag: "text", key: PluginConfigurationKey.make("probePageId"), value: "page-health" },
            {
              _tag: "url",
              key: PluginConfigurationKey.make("siteBaseUrl"),
              value: "https://acme.atlassian.net/"
            },
            { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "cloud-acme" },
            { _tag: "text", key: PluginConfigurationKey.make("spaceId"), value: "space-other" }
          ]
        }
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(changedSpace))
      const changedProbe = yield* administration.patchConfiguration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: CONFLUENCE_PLUGIN_ID,
        patch: {
          expectedRevision: confluenceResult.response.configuration.revision,
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("authMode"), value: "api-token" },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("apiToken"),
              operation: { _tag: "keep" }
            },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("email"),
              operation: { _tag: "keep" }
            },
            { _tag: "text", key: PluginConfigurationKey.make("probePageId"), value: "page-health-2" },
            {
              _tag: "url",
              key: PluginConfigurationKey.make("siteBaseUrl"),
              value: "https://acme.atlassian.net/"
            },
            { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "cloud-acme" },
            { _tag: "text", key: PluginConfigurationKey.make("spaceId"), value: "space-payments" }
          ]
        }
      })
      assert.strictEqual(changedProbe.revision, confluenceResult.response.configuration.revision + 1)

      const duplicate = yield* connect({
        workspaceId: WORKSPACE_ID,
        request: {
          pluginConnectionId: DUPLICATE_ATLASSIAN_PLUGIN_ID,
          providerId: "confluence",
          displayName: "Duplicate payments space",
          values: [
            { _tag: "url", key: PluginConfigurationKey.make("siteBaseUrl"), value: "https://acme.atlassian.net/" },
            { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "cloud-acme" },
            { _tag: "text", key: PluginConfigurationKey.make("spaceId"), value: "space-payments" },
            { _tag: "text", key: PluginConfigurationKey.make("probePageId"), value: "page-health" },
            { _tag: "text", key: PluginConfigurationKey.make("email"), value: "avery@example.com" },
            { _tag: "secret", key: PluginConfigurationKey.make("apiToken"), value: "duplicate-token" }
          ]
        }
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(duplicate))
      if (Result.isFailure(duplicate)) assert.instanceOf(duplicate.failure, ApplicationConflict)

      const persistence = yield* Persistence
      const accounts = yield* persistence.providerAccounts.list(WORKSPACE_ID)
      assert.lengthOf(accounts, 1)
      assert.strictEqual(accounts[0]?.providerFamily, "atlassian")
      assert.strictEqual(accounts[0]?.vendorAccountId, "cloud-acme")
      const account = accounts[0]
      if (account === undefined) return assert.fail("Atlassian site account was not persisted")
      assert.lengthOf(yield* persistence.providerAccounts.listResources(WORKSPACE_ID, account.providerAccountId), 2)
      const duplicateDraft = yield* persistence.pluginConnections.get(WORKSPACE_ID, DUPLICATE_ATLASSIAN_PLUGIN_ID)
      assert.isFalse(duplicateDraft.isEnabled)
      assert.isNull(duplicateDraft.providerAccountId)
      assert.isNull(duplicateDraft.followedResourceId)
    })))

  it.effect("never binds stale Atlassian discovery after a concurrent identity patch", () =>
    withApplication(Effect.gen(function*() {
      yield* setup
      const discoveryEntered = yield* Deferred.make<void>()
      const releaseDiscovery = yield* Deferred.make<void>()
      const connection: PluginConnectionV1 = {
        descriptor: negotiatedDescriptor,
        discover: Deferred.succeed(discoveryEntered, undefined).pipe(
          Effect.andThen(Deferred.await(releaseDiscovery)),
          Effect.as({
            account: { providerImmutableId: "account-1", displayName: "Avery Bell" },
            workspace: { providerImmutableId: "site-a", displayName: "Site A" },
            resource: { providerImmutableId: "project-a", displayName: "Project A" },
            endpoints: [],
            discoveredAt: T0
          })
        ),
        health: Effect.succeed({ _tag: "healthy", checkedAt: T0 }),
        sync: () => Stream.die("not used"),
        readEntity: () => Effect.die("not used"),
        diff: Option.none(),
        proposeAction: () => Effect.die("not used")
      }
      const administration = yield* makePluginAdministrationWithConnections({
        contextEffect: () => Effect.succeed(Context.make(PluginConnection, connection)),
        invalidate: () => Effect.void
      })
      const connect = administration.connectAndTest
      assert.isDefined(connect)
      const setupFiber = yield* connect({
        workspaceId: WORKSPACE_ID,
        request: {
          pluginConnectionId: FAILED_PLUGIN_ID,
          providerId: "jira",
          displayName: "Racing Jira",
          values: [
            { _tag: "url", key: PluginConfigurationKey.make("webBaseUrl"), value: "https://a.atlassian.net/" },
            { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "site-a" },
            { _tag: "text", key: PluginConfigurationKey.make("projectId"), value: "project-a" },
            { _tag: "text", key: PluginConfigurationKey.make("email"), value: "owner@example.com" },
            { _tag: "secret", key: PluginConfigurationKey.make("apiToken"), value: "token" }
          ]
        }
      }).pipe(Effect.forkChild({ startImmediately: true }))
      yield* Deferred.await(discoveryEntered)
      yield* administration.patchConfiguration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: FAILED_PLUGIN_ID,
        patch: {
          expectedRevision: 1,
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("authMode"), value: "api-token" },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("apiToken"),
              operation: { _tag: "keep" }
            },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("email"),
              operation: { _tag: "keep" }
            },
            { _tag: "integer", key: PluginConfigurationKey.make("maximumPages"), value: 5 },
            { _tag: "integer", key: PluginConfigurationKey.make("operationTimeoutMillis"), value: 30_000 },
            { _tag: "integer", key: PluginConfigurationKey.make("pageSize"), value: 50 },
            { _tag: "text", key: PluginConfigurationKey.make("projectId"), value: "project-b" },
            { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "site-b" },
            { _tag: "url", key: PluginConfigurationKey.make("webBaseUrl"), value: "https://b.atlassian.net/" }
          ]
        }
      })
      yield* Deferred.succeed(releaseDiscovery, undefined)
      const outcome = yield* Fiber.join(setupFiber).pipe(Effect.result)
      assert.isTrue(Result.isFailure(outcome))
      const persistence = yield* Persistence
      assert.lengthOf(yield* persistence.providerAccounts.list(WORKSPACE_ID), 0)
      const record = yield* persistence.pluginConnections.get(WORKSPACE_ID, FAILED_PLUGIN_ID)
      assert.isNull(record.providerAccountId)
      assert.isNull(record.followedResourceId)
      const configuration = yield* persistence.pluginConfigurations.get(WORKSPACE_ID, FAILED_PLUGIN_ID)
      assert.isTrue(Option.isSome(configuration))
      if (Option.isSome(configuration)) {
        const projectId = configuration.value.values.find(({ key }) => key === "projectId")
        assert.strictEqual(projectId?._tag, "text")
        if (projectId?._tag === "text") assert.strictEqual(projectId.value, "project-b")
      }
    })))

  it.effect("rejects an identity patch that was prepared before Atlassian ownership became bound", () =>
    withApplication(Effect.gen(function*() {
      yield* setup
      const discoveryEntered = yield* Deferred.make<void>()
      const releaseDiscovery = yield* Deferred.make<void>()
      const secretResolutionEntered = yield* Deferred.make<void>()
      const releaseSecretResolution = yield* Deferred.make<void>()
      const actualSecrets = yield* SecretStore
      const resolutions = yield* Ref.make(0)
      const instrumentedSecrets = SecretStore.of({
        ...actualSecrets,
        resolve: (ref) =>
          Ref.getAndUpdate(resolutions, (count) => count + 1).pipe(
            Effect.flatMap((count) =>
              count === 0
                ? Deferred.succeed(secretResolutionEntered, undefined).pipe(
                  Effect.andThen(Deferred.await(releaseSecretResolution)),
                  Effect.andThen(actualSecrets.resolve(ref))
                )
                : actualSecrets.resolve(ref)
            )
          )
      })
      const connection: PluginConnectionV1 = {
        descriptor: negotiatedDescriptor,
        discover: Deferred.succeed(discoveryEntered, undefined).pipe(
          Effect.andThen(Deferred.await(releaseDiscovery)),
          Effect.as({
            account: { providerImmutableId: "account-1", displayName: "Avery Bell" },
            workspace: { providerImmutableId: "site-a", displayName: "Site A" },
            resource: { providerImmutableId: "project-a", displayName: "Project A" },
            endpoints: [],
            discoveredAt: T0
          })
        ),
        health: Effect.succeed({ _tag: "healthy", checkedAt: T0 }),
        sync: () => Stream.die("not used"),
        readEntity: () => Effect.die("not used"),
        diff: Option.none(),
        proposeAction: () => Effect.die("not used")
      }
      const administration = yield* makePluginAdministrationWithConnections({
        contextEffect: () => Effect.succeed(Context.make(PluginConnection, connection)),
        invalidate: () => Effect.void
      }).pipe(Effect.provideService(SecretStore, instrumentedSecrets))
      const connect = administration.connectAndTest
      assert.isDefined(connect)
      const setupFiber = yield* connect({
        workspaceId: WORKSPACE_ID,
        request: {
          pluginConnectionId: FAILED_PLUGIN_ID,
          providerId: "jira",
          displayName: "Racing Jira",
          values: [
            { _tag: "url", key: PluginConfigurationKey.make("webBaseUrl"), value: "https://a.atlassian.net/" },
            { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "site-a" },
            { _tag: "text", key: PluginConfigurationKey.make("projectId"), value: "project-a" },
            { _tag: "text", key: PluginConfigurationKey.make("email"), value: "owner@example.com" },
            { _tag: "secret", key: PluginConfigurationKey.make("apiToken"), value: "token" }
          ]
        }
      }).pipe(Effect.forkChild({ startImmediately: true }))
      yield* Deferred.await(discoveryEntered)
      const patchFiber = yield* administration.patchConfiguration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: FAILED_PLUGIN_ID,
        patch: {
          expectedRevision: 1,
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("authMode"), value: "api-token" },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("apiToken"),
              operation: { _tag: "keep" }
            },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("email"),
              operation: { _tag: "keep" }
            },
            { _tag: "integer", key: PluginConfigurationKey.make("maximumPages"), value: 5 },
            { _tag: "integer", key: PluginConfigurationKey.make("operationTimeoutMillis"), value: 30_000 },
            { _tag: "integer", key: PluginConfigurationKey.make("pageSize"), value: 50 },
            { _tag: "text", key: PluginConfigurationKey.make("projectId"), value: "project-b" },
            { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "site-b" },
            { _tag: "url", key: PluginConfigurationKey.make("webBaseUrl"), value: "https://b.atlassian.net/" }
          ]
        }
      }).pipe(Effect.forkChild({ startImmediately: true }))
      yield* Deferred.await(secretResolutionEntered)
      yield* Deferred.succeed(releaseDiscovery, undefined)
      yield* Fiber.join(setupFiber)
      yield* Deferred.succeed(releaseSecretResolution, undefined)
      const patchOutcome = yield* Fiber.join(patchFiber).pipe(Effect.result)
      assert.isTrue(Result.isFailure(patchOutcome))
      if (Result.isFailure(patchOutcome)) assert.instanceOf(patchOutcome.failure, ApplicationInvalidRequest)
      const persistence = yield* Persistence
      const record = yield* persistence.pluginConnections.get(WORKSPACE_ID, FAILED_PLUGIN_ID)
      assert.isNotNull(record.providerAccountId)
      assert.isNotNull(record.followedResourceId)
      const configuration = yield* persistence.pluginConfigurations.get(WORKSPACE_ID, FAILED_PLUGIN_ID)
      assert.isTrue(Option.isSome(configuration))
      if (Option.isSome(configuration)) {
        const projectId = configuration.value.values.find(({ key }) => key === "projectId")
        assert.strictEqual(projectId?._tag, "text")
        if (projectId?._tag === "text") assert.strictEqual(projectId.value, "project-a")
      }
    })))

  it.effect("shares an AWS account while region-scoping resources and rejecting duplicate bindings", () =>
    withApplication(Effect.gen(function*() {
      yield* setup
      const awsConnection = (
        resource: { readonly providerImmutableId: string; readonly displayName: string }
      ): PluginConnectionV1 => ({
        descriptor: negotiatedDescriptor,
        discover: Effect.succeed({
          account: { providerImmutableId: "123456789012", displayName: "123456789012" },
          workspace: null,
          resource,
          endpoints: [],
          discoveredAt: T0
        }),
        health: Effect.succeed({ _tag: "healthy", checkedAt: T0 }),
        sync: () => Stream.die("not used"),
        readEntity: () => Effect.die("not used"),
        diff: Option.none(),
        proposeAction: () => Effect.die("not used")
      })
      const repositoryConnection = awsConnection({
        providerImmutableId: "eu-west-1:payments",
        displayName: "payments"
      })
      const otherRegionRepositoryConnection = awsConnection({
        providerImmutableId: "us-east-1:payments",
        displayName: "payments"
      })
      const pipelineConnection = awsConnection({
        providerImmutableId: "arn:aws:codepipeline:eu-west-1:123456789012:payments-release",
        displayName: "payments-release"
      })
      const administration = yield* makePluginAdministrationWithConnections({
        contextEffect: ({ pluginConnectionId, workspaceId }) =>
          workspaceId !== WORKSPACE_ID
            ? Effect.die("AWS setup crossed its requested workspace")
            : pluginConnectionId === PROVISIONED_PLUGIN_ID
            ? Effect.succeed(Context.make(PluginConnection, repositoryConnection))
            : pluginConnectionId === FAILED_PLUGIN_ID
            ? Effect.succeed(Context.make(PluginConnection, otherRegionRepositoryConnection))
            : pluginConnectionId === CODEPIPELINE_PLUGIN_ID
                || pluginConnectionId === DUPLICATE_AWS_PLUGIN_ID
            ? Effect.succeed(Context.make(PluginConnection, pipelineConnection))
            : Effect.die("AWS setup crossed its requested connection"),
        invalidate: () => Effect.void
      })
      const connect = administration.connectAndTest
      const connectBatch = administration.connectAndTestBatch
      assert.isDefined(connect)
      assert.isDefined(connectBatch)

      const batch = yield* connectBatch({
        workspaceId: WORKSPACE_ID,
        requests: [
          {
            pluginConnectionId: PROVISIONED_PLUGIN_ID,
            providerId: "codecommit",
            displayName: "Payments repository",
            values: [
              { _tag: "text", key: PluginConfigurationKey.make("profile"), value: "delivery" },
              { _tag: "text", key: PluginConfigurationKey.make("region"), value: "eu-west-1" },
              { _tag: "text", key: PluginConfigurationKey.make("repositoryName"), value: "payments" }
            ]
          },
          {
            pluginConnectionId: CODEPIPELINE_PLUGIN_ID,
            providerId: "codepipeline",
            displayName: "Payments release pipeline",
            values: [
              { _tag: "text", key: PluginConfigurationKey.make("profile"), value: "delivery" },
              { _tag: "text", key: PluginConfigurationKey.make("region"), value: "eu-west-1" },
              { _tag: "text", key: PluginConfigurationKey.make("pipelineName"), value: "payments-release" }
            ]
          },
          {
            pluginConnectionId: FAILED_PLUGIN_ID,
            providerId: "codecommit",
            displayName: "Payments repository in us-east-1",
            values: [
              { _tag: "text", key: PluginConfigurationKey.make("profile"), value: "delivery" },
              { _tag: "text", key: PluginConfigurationKey.make("region"), value: "us-east-1" },
              { _tag: "text", key: PluginConfigurationKey.make("repositoryName"), value: "payments" }
            ]
          }
        ]
      })
      assert.deepEqual(batch.results.map(({ _tag }) => _tag), ["succeeded", "succeeded", "succeeded"])
      const [repositoryResult, pipelineResult, otherRegionRepositoryResult] = batch.results
      if (
        repositoryResult?._tag !== "succeeded" ||
        pipelineResult?._tag !== "succeeded" ||
        otherRegionRepositoryResult?._tag !== "succeeded"
      ) return assert.fail("healthy AWS setup batch did not succeed in request order")
      const repository = repositoryResult.response
      const pipeline = pipelineResult.response
      const otherRegionRepository = otherRegionRepositoryResult.response
      const duplicatePipeline = yield* connect({
        workspaceId: WORKSPACE_ID,
        request: {
          pluginConnectionId: DUPLICATE_AWS_PLUGIN_ID,
          providerId: "codepipeline",
          displayName: "Duplicate payments release pipeline",
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("profile"), value: "delivery" },
            { _tag: "text", key: PluginConfigurationKey.make("region"), value: "eu-west-1" },
            { _tag: "text", key: PluginConfigurationKey.make("pipelineName"), value: "payments-release" }
          ]
        }
      }).pipe(Effect.result)

      if (
        repository.connection.providerAccountId === null ||
        repository.connection.followedResourceId === null ||
        otherRegionRepository.connection.providerAccountId === null ||
        otherRegionRepository.connection.followedResourceId === null ||
        pipeline.connection.providerAccountId === null ||
        pipeline.connection.followedResourceId === null
      ) return assert.fail("healthy AWS setup did not materialize its account and resource ownership")
      assert.strictEqual(repository.connection.providerAccountId, pipeline.connection.providerAccountId)
      assert.strictEqual(repository.connection.providerAccountId, otherRegionRepository.connection.providerAccountId)
      assert.notStrictEqual(repository.connection.followedResourceId, pipeline.connection.followedResourceId)
      assert.notStrictEqual(
        repository.connection.followedResourceId,
        otherRegionRepository.connection.followedResourceId
      )
      assert.isTrue(Result.isFailure(duplicatePipeline))
      if (Result.isFailure(duplicatePipeline)) {
        assert.instanceOf(duplicatePipeline.failure, ApplicationConflict)
      }

      const persistence = yield* Persistence
      const accounts = yield* persistence.providerAccounts.list(WORKSPACE_ID)
      assert.lengthOf(accounts, 1)
      assert.strictEqual(accounts[0]?.providerFamily, "aws")
      assert.strictEqual(accounts[0]?.vendorAccountId, "123456789012")
      const resources = yield* persistence.providerAccounts.listResources(
        WORKSPACE_ID,
        repository.connection.providerAccountId
      )
      assert.lengthOf(resources, 3)
      assert.deepStrictEqual(
        resources
          .map(({ providerId, vendorResourceId }) => ({ providerId, vendorResourceId }))
          .sort(
            (left, right) =>
              left.providerId.localeCompare(right.providerId) ||
              left.vendorResourceId.localeCompare(right.vendorResourceId)
          ),
        [
          { providerId: "codecommit", vendorResourceId: "eu-west-1:payments" },
          { providerId: "codecommit", vendorResourceId: "us-east-1:payments" },
          {
            providerId: "codepipeline",
            vendorResourceId: "arn:aws:codepipeline:eu-west-1:123456789012:payments-release"
          }
        ]
      )
      const readAccounts = administration.accounts
      assert.isDefined(readAccounts)
      const accountOverview = yield* readAccounts(WORKSPACE_ID)
      assert.lengthOf(accountOverview, 1)
      assert.strictEqual(accountOverview[0]?.providerImmutableId, "123456789012")
      assert.isTrue(accountOverview[0]?.resources.every(({ isEnabled }) => isEnabled) ?? false)
      assert.deepStrictEqual(
        accountOverview[0]?.resources.map(({ displayName, providerId }) => ({ displayName, providerId })),
        [
          { displayName: "payments", providerId: "codecommit" },
          { displayName: "payments", providerId: "codecommit" },
          { displayName: "payments-release", providerId: "codepipeline" }
        ]
      )
      const account = accountOverview[0]
      if (account === undefined) return assert.fail("AWS account overview is missing")
      const patchProviderAccount = administration.patchProviderAccount
      assert.isDefined(patchProviderAccount)
      const renamedAccount = yield* patchProviderAccount({
        workspaceId: WORKSPACE_ID,
        providerAccountId: account.providerAccountId,
        patch: { expectedRevision: account.revision, displayName: "Production AWS" }
      })
      assert.strictEqual(renamedAccount.displayName, "Production AWS")
      assert.strictEqual(renamedAccount.providerImmutableId, "123456789012")
      const staleRename = yield* patchProviderAccount({
        workspaceId: WORKSPACE_ID,
        providerAccountId: account.providerAccountId,
        patch: { expectedRevision: account.revision, displayName: "Stale name" }
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(staleRename))
      if (Result.isFailure(staleRename)) assert.instanceOf(staleRename.failure, ApplicationConflict)

      const administrationRead = administration.administration
      assert.isDefined(administrationRead)
      const initialAdministration = yield* administrationRead({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PROVISIONED_PLUGIN_ID
      })
      assert.strictEqual(initialAdministration.schedule.mode, "manual")
      assert.isTrue(initialAdministration.credentialFields.some(({ key }) => key === "profile"))
      assert.isTrue(initialAdministration.permissions.some(
        ({ capabilityId, state, version }) => capabilityId === "entity.read" && state === "available" && version === 1
      ))
      assert.isTrue(initialAdministration.diagnostics.some(
        ({ code, severity }) => code === "connection-healthy" && severity === "information"
      ))

      const durableBeforeRecovery = Option.getOrThrow(
        yield* persistence.pluginConfigurations.get(WORKSPACE_ID, PROVISIONED_PLUGIN_ID)
      )
      const oldProfile = durableBeforeRecovery.values.find(({ key }) => key === "profile")
      if (oldProfile?._tag !== "secret-reference") {
        return assert.fail("AWS profile was not isolated in the machine-local secret store")
      }
      const database = yield* Database
      const storedBeforeRecovery = yield* database.sql<{ readonly configuration: string }>`SELECT
        configuration_json AS configuration
        FROM plugin_configurations
        WHERE workspace_id = ${WORKSPACE_ID}
          AND plugin_connection_id = ${PROVISIONED_PLUGIN_ID}`
      assert.notInclude(storedBeforeRecovery[0]?.configuration ?? "", "delivery")

      const reauthorize = administration.reauthorizeConnection
      assert.isDefined(reauthorize)
      const secrets = yield* SecretStore
      const wrongIdentityCreated = yield* Ref.make<ReadonlyArray<SecretRef>>([])
      const wrongIdentityRemoved = yield* Ref.make<ReadonlyArray<SecretRef>>([])
      const wrongIdentitySecrets = SecretStore.of({
        ...secrets,
        create: (value) =>
          secrets.create(value).pipe(
            Effect.tap((ref) => Ref.update(wrongIdentityCreated, (refs) => [...refs, ref]))
          ),
        remove: (ref) =>
          secrets.remove(ref).pipe(
            Effect.tap(() => Ref.update(wrongIdentityRemoved, (refs) => [...refs, ref]))
          )
      })
      const wrongIdentityAdministration = yield* makePluginAdministrationWithConnections({
        contextEffect: () =>
          Effect.succeed(Context.make(PluginConnection, {
            ...repositoryConnection,
            discover: Effect.succeed({
              account: { providerImmutableId: "999999999999", displayName: "intruder" },
              workspace: null,
              resource: { providerImmutableId: "eu-west-1:intruder", displayName: "intruder" },
              endpoints: [],
              discoveredAt: T0
            })
          })),
        invalidate: () => Effect.void
      }).pipe(Effect.provideService(SecretStore, wrongIdentitySecrets))
      const wrongIdentityReauthorize = wrongIdentityAdministration.reauthorizeConnection
      assert.isDefined(wrongIdentityReauthorize)
      const wrongIdentity = yield* wrongIdentityReauthorize({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PROVISIONED_PLUGIN_ID,
        expectedRevision: durableBeforeRecovery.revision,
        credentials: [{ key: PluginConfigurationKey.make("profile"), value: "intruder-profile" }]
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(wrongIdentity))
      if (Result.isFailure(wrongIdentity)) {
        assert.instanceOf(wrongIdentity.failure, ApplicationInvalidRequest)
      }
      const rejectedReferences = yield* Ref.get(wrongIdentityCreated)
      assert.lengthOf(rejectedReferences, 1)
      assert.deepStrictEqual(yield* Ref.get(wrongIdentityRemoved), rejectedReferences)
      const durableAfterRejectedIdentity = Option.getOrThrow(
        yield* persistence.pluginConfigurations.get(WORKSPACE_ID, PROVISIONED_PLUGIN_ID)
      )
      assert.strictEqual(durableAfterRejectedIdentity.revision, durableBeforeRecovery.revision)
      assert.deepStrictEqual(durableAfterRejectedIdentity.values, durableBeforeRecovery.values)
      assert.isTrue(Result.isSuccess(
        yield* Effect.scoped(secrets.resolve(oldProfile.ref)).pipe(Effect.result)
      ))
      const cleanupAfterRejectedIdentity = yield* database.sql<{ readonly cleanupCount: number }>`SELECT
        COUNT(*) AS cleanup_count
        FROM plugin_secret_cleanup`
      assert.strictEqual(cleanupAfterRejectedIdentity[0]?.cleanupCount, 0)

      const recovered = yield* reauthorize({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PROVISIONED_PLUGIN_ID,
        expectedRevision: durableBeforeRecovery.revision,
        credentials: [{ key: PluginConfigurationKey.make("profile"), value: "rotated-profile" }]
      })
      assert.strictEqual(recovered.configuration.revision, durableBeforeRecovery.revision + 1)
      assert.strictEqual(recovered.test._tag, "healthy")
      const durableAfterRecovery = Option.getOrThrow(
        yield* persistence.pluginConfigurations.get(WORKSPACE_ID, PROVISIONED_PLUGIN_ID)
      )
      const rotatedProfile = durableAfterRecovery.values.find(({ key }) => key === "profile")
      if (rotatedProfile?._tag !== "secret-reference") {
        return assert.fail("replacement AWS profile was not stored as an opaque reference")
      }
      assert.isTrue(Result.isFailure(
        yield* Effect.scoped((yield* SecretStore).resolve(oldProfile.ref)).pipe(Effect.result)
      ))
      const storedAfterRecovery = yield* database.sql<{ readonly configuration: string }>`SELECT
        configuration_json AS configuration
        FROM plugin_configurations
        WHERE workspace_id = ${WORKSPACE_ID}
          AND plugin_connection_id = ${PROVISIONED_PLUGIN_ID}`
      assert.notInclude(storedAfterRecovery[0]?.configuration ?? "", "rotated-profile")

      const revoke = administration.revokeConnection
      assert.isDefined(revoke)
      const revoked = yield* revoke({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PROVISIONED_PLUGIN_ID,
        expectedRevision: durableAfterRecovery.revision
      })
      assert.isFalse(revoked.isEnabled)
      const durableAfterRevocation = Option.getOrThrow(
        yield* persistence.pluginConfigurations.get(WORKSPACE_ID, PROVISIONED_PLUGIN_ID)
      )
      assert.isFalse(durableAfterRevocation.values.some(({ key }) => key === "profile"))
      assert.isTrue(Result.isFailure(
        yield* Effect.scoped((yield* SecretStore).resolve(rotatedProfile.ref)).pipe(Effect.result)
      ))
      const historicalBindings = yield* database.sql<{ readonly bindingCount: number }>`SELECT
        COUNT(*) AS binding_count
        FROM plugin_secret_bindings
        WHERE workspace_id = ${WORKSPACE_ID}
          AND plugin_connection_id = ${PROVISIONED_PLUGIN_ID}`
      assert.strictEqual(historicalBindings[0]?.bindingCount, 2)
      const completedCleanup = yield* database.sql<{ readonly cleanupCount: number }>`SELECT
        COUNT(*) AS cleanup_count
        FROM plugin_secret_cleanup`
      assert.strictEqual(completedCleanup[0]?.cleanupCount, 0)
      const revokedAdministration = yield* administrationRead({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PROVISIONED_PLUGIN_ID
      })
      assert.isTrue(revokedAdministration.diagnostics.some(
        ({ code, severity }) => code === "connection-credentials-missing" && severity === "critical"
      ))

      const setEnabled = administration.setConnectionEnabled
      assert.isDefined(setEnabled)
      yield* setEnabled({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PROVISIONED_PLUGIN_ID,
        isEnabled: false
      })
      const disabledAccountOverview = yield* readAccounts(WORKSPACE_ID)
      assert.isFalse(
        disabledAccountOverview[0]?.resources.find(
          ({ followedResourceId }) => followedResourceId === repository.connection.followedResourceId
        )?.isEnabled
      )
      assert.deepInclude(repository.configuration.values, {
        _tag: "secret-reference",
        key: PluginConfigurationKey.make("profile"),
        state: "configured"
      })
      assert.deepInclude(pipeline.configuration.values, {
        _tag: "secret-reference",
        key: PluginConfigurationKey.make("profile"),
        state: "configured"
      })
      assert.isFalse(
        (yield* persistence.pluginConnections.get(WORKSPACE_ID, DUPLICATE_AWS_PLUGIN_ID)).isEnabled
      )
    })))

  it.effect("disables a bound AWS connection when setup fails after ownership materialization", () =>
    withApplication(Effect.gen(function*() {
      yield* setup
      const secureRandom = yield* SecureRandom.SecureRandom
      const uuidCalls = yield* Ref.make(0)
      const failingInvalidationRandom = SecureRandom.SecureRandom.of({
        ...secureRandom,
        uuidV7: () =>
          Ref.getAndUpdate(uuidCalls, (count) => count + 1).pipe(
            Effect.flatMap((call) => call < 2 ? secureRandom.uuidV7() : Effect.succeed("not-a-uuid"))
          )
      })
      const connection: PluginConnectionV1 = {
        descriptor: negotiatedDescriptor,
        discover: Effect.succeed({
          account: { providerImmutableId: "123456789012", displayName: "123456789012" },
          workspace: null,
          resource: { providerImmutableId: "eu-west-1:payments", displayName: "payments" },
          endpoints: [],
          discoveredAt: T0
        }),
        health: Effect.succeed({ _tag: "healthy", checkedAt: T0 }),
        sync: () => Stream.die("not used"),
        readEntity: () => Effect.die("not used"),
        diff: Option.none(),
        proposeAction: () => Effect.die("not used")
      }
      const administration = yield* makePluginAdministrationWithConnections({
        contextEffect: () => Effect.succeed(Context.make(PluginConnection, connection)),
        invalidate: () => Effect.void
      }).pipe(Effect.provideService(SecureRandom.SecureRandom, failingInvalidationRandom))
      const connect = administration.connectAndTest
      assert.isDefined(connect)
      const result = yield* connect({
        workspaceId: WORKSPACE_ID,
        request: {
          pluginConnectionId: PROVISIONED_PLUGIN_ID,
          providerId: "codecommit",
          displayName: "Payments repository",
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("profile"), value: "delivery" },
            { _tag: "text", key: PluginConfigurationKey.make("region"), value: "eu-west-1" },
            { _tag: "text", key: PluginConfigurationKey.make("repositoryName"), value: "payments" }
          ]
        }
      }).pipe(Effect.result)

      assert.isTrue(Result.isFailure(result))
      if (Result.isFailure(result)) assert.instanceOf(result.failure, ApplicationServiceUnavailable)
      const persistence = yield* Persistence
      const record = yield* persistence.pluginConnections.get(WORKSPACE_ID, PROVISIONED_PLUGIN_ID)
      assert.isFalse(record.isEnabled)
      assert.isNotNull(record.providerAccountId)
      assert.isNotNull(record.followedResourceId)
      if (record.followedResourceId === null) return assert.fail("setup rollback lost its resource binding")
      const resource = yield* persistence.providerAccounts.getResource(WORKSPACE_ID, record.followedResourceId)
      assert.isFalse(resource.isEnabled)
    })))

  it.effect("rejects missing and unknown catalog fields before creating metadata", () =>
    withApplication(Effect.gen(function*() {
      yield* setup
      const administration = yield* makePluginAdministration
      const operation = administration.connectAndTest
      assert.isDefined(operation)
      const missing = yield* operation({
        workspaceId: WORKSPACE_ID,
        request: {
          pluginConnectionId: INVALID_PLUGIN_ID,
          providerId: "codecommit",
          displayName: "Invalid CodeCommit",
          values: [{ _tag: "text", key: PluginConfigurationKey.make("region"), value: "eu-west-1" }]
        }
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(missing))
      if (Result.isFailure(missing)) assert.instanceOf(missing.failure, ApplicationInvalidRequest)

      const unknown = yield* operation({
        workspaceId: WORKSPACE_ID,
        request: {
          pluginConnectionId: INVALID_PLUGIN_ID,
          providerId: "codecommit",
          displayName: "Invalid CodeCommit",
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("profile"), value: "default" },
            { _tag: "text", key: PluginConfigurationKey.make("region"), value: "eu-west-1" },
            { _tag: "text", key: PluginConfigurationKey.make("repositoryName"), value: "payments" },
            { _tag: "text", key: PluginConfigurationKey.make("unknown"), value: "unexpected" }
          ]
        }
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(unknown))
      if (Result.isFailure(unknown)) assert.instanceOf(unknown.failure, ApplicationInvalidRequest)

      const invalidProviderValues: ReadonlyArray<{
        readonly email: string
        readonly webBaseUrl: string
      }> = [
        { webBaseUrl: "https://example.com/", email: "owner@example.com" },
        { webBaseUrl: "https://knpkv.atlassian.net/", email: "malformed-email" }
      ]
      for (const invalid of invalidProviderValues) {
        const providerInvalid = yield* operation({
          workspaceId: WORKSPACE_ID,
          request: {
            pluginConnectionId: INVALID_PLUGIN_ID,
            providerId: "jira",
            displayName: "Invalid Jira",
            values: [
              { _tag: "url", key: PluginConfigurationKey.make("webBaseUrl"), value: invalid.webBaseUrl },
              { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "site-invalid" },
              { _tag: "text", key: PluginConfigurationKey.make("projectId"), value: "project-invalid" },
              { _tag: "text", key: PluginConfigurationKey.make("email"), value: invalid.email },
              { _tag: "secret", key: PluginConfigurationKey.make("apiToken"), value: "must-not-be-persisted" }
            ]
          }
        }).pipe(Effect.result)
        assert.isTrue(Result.isFailure(providerInvalid))
        if (Result.isFailure(providerInvalid)) {
          assert.instanceOf(providerInvalid.failure, ApplicationInvalidRequest)
        }
      }

      const persistence = yield* Persistence
      assert.isTrue(Result.isFailure(
        yield* persistence.pluginConnections.get(WORKSPACE_ID, INVALID_PLUGIN_ID).pipe(Effect.result)
      ))
      assert.isTrue(Option.isNone(
        yield* persistence.pluginConfigurations.get(WORKSPACE_ID, INVALID_PLUGIN_ID)
      ))
    })))

  it.effect("validates Atlassian OAuth profiles and mode-specific patch credentials before writes", () =>
    withApplication(Effect.scoped(Effect.gen(function*() {
      const persistence = yield* setup
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const home = yield* fileSystem.makeTempDirectoryScoped({ prefix: "control-center-oauth-setup-" })
      const configRoot = path.join(home, ".config")
      const configProvider = ConfigProvider.fromUnknown({ HOME: home, XDG_CONFIG_HOME: configRoot })
      const profileId = "account-1@cloud-1"
      const profile = (expiresAt: number, cloudId = "cloud-1") => ({
        id: profileId,
        name: "Avery Bell @ knpkv.atlassian.net",
        token: {
          access_token: "oauth-access-token",
          refresh_token: "oauth-refresh-token",
          expires_at: expiresAt,
          scope: Array.from(new Set([...JIRA_SCOPES, ...CONFLUENCE_SCOPES])).join(" "),
          cloud_id: cloudId,
          site_url: "https://knpkv.atlassian.net/",
          user: { account_id: "account-1", name: "Avery Bell", email: "avery@example.com" }
        },
        created_at: "2026-07-18T10:00:00.000Z",
        updated_at: "2026-07-18T10:00:00.000Z"
      })
      const writeStore = Effect.fn("Test.writeAtlassianProfileStore")(function*(
        storeName: string,
        profiles: ReadonlyArray<ReturnType<typeof profile>>
      ) {
        const storePath = path.join(configRoot, "atlassian", storeName)
        yield* fileSystem.makeDirectory(storePath, { recursive: true })
        yield* fileSystem.writeFileString(
          path.join(storePath, "profiles.json"),
          JSON.stringify({ activeProfileId: profileId, profiles })
        )
      })

      const connection: PluginConnectionV1 = {
        descriptor: negotiatedDescriptor,
        discover: Effect.succeed({
          account: { providerImmutableId: "account-1", displayName: "Avery Bell" },
          workspace: { providerImmutableId: "cloud-1", displayName: "Knpkv Jira" },
          resource: { providerImmutableId: "project-1", displayName: "Payments" },
          endpoints: [],
          discoveredAt: T0
        }),
        health: Effect.succeed({ _tag: "healthy", checkedAt: T0 }),
        sync: () => Stream.die("not used"),
        readEntity: () => Effect.die("not used"),
        diff: Option.none(),
        proposeAction: () => Effect.die("not used")
      }
      const administration = yield* makePluginAdministrationWithConnections({
        contextEffect: () => Effect.succeed(Context.make(PluginConnection, connection)),
        invalidate: () => Effect.void
      })
      const operation = administration.connectAndTest
      assert.isDefined(operation)
      const request: CreatePluginConnectionRequest = {
        pluginConnectionId: INVALID_PLUGIN_ID,
        providerId: "jira",
        displayName: "OAuth Jira",
        values: [
          { _tag: "url", key: PluginConfigurationKey.make("webBaseUrl"), value: "https://knpkv.atlassian.net/" },
          { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "cloud-1" },
          { _tag: "text", key: PluginConfigurationKey.make("projectId"), value: "project-1" },
          { _tag: "text", key: PluginConfigurationKey.make("authMode"), value: "oauth" },
          { _tag: "text", key: PluginConfigurationKey.make("oauthProfileId"), value: profileId }
        ]
      }

      yield* writeStore("confluence-to-markdown", [profile(4_102_444_800_000)])
      const wrongProvider = yield* operation({ workspaceId: WORKSPACE_ID, request }).pipe(
        Effect.provideService(ConfigProvider.ConfigProvider, configProvider),
        Effect.result
      )
      assert.isTrue(Result.isFailure(wrongProvider))
      if (Result.isFailure(wrongProvider)) assert.instanceOf(wrongProvider.failure, ApplicationInvalidRequest)

      yield* writeStore("jira-cli", [profile(1)])
      const expired = yield* operation({ workspaceId: WORKSPACE_ID, request }).pipe(
        Effect.provideService(ConfigProvider.ConfigProvider, configProvider),
        Effect.result
      )
      assert.isTrue(Result.isFailure(expired))
      if (Result.isFailure(expired)) assert.instanceOf(expired.failure, ApplicationInvalidRequest)

      yield* writeStore("control-center", [profile(4_102_444_800_000, "cloud-other")])
      const wrongSite = yield* operation({ workspaceId: WORKSPACE_ID, request }).pipe(
        Effect.provideService(ConfigProvider.ConfigProvider, configProvider),
        Effect.result
      )
      assert.isTrue(Result.isFailure(wrongSite))
      assert.isTrue(Result.isFailure(
        yield* persistence.pluginConnections.get(WORKSPACE_ID, INVALID_PLUGIN_ID).pipe(Effect.result)
      ))

      yield* writeStore("control-center", [profile(4_102_444_800_000)])
      const connected = yield* operation({ workspaceId: WORKSPACE_ID, request }).pipe(
        Effect.provideService(ConfigProvider.ConfigProvider, configProvider)
      )
      assert.strictEqual(connected.configuration.revision, 1)
      const reauthorize = administration.reauthorizeConnection
      assert.isDefined(reauthorize)
      yield* writeStore("control-center", [profile(1)])
      const expiredRecovery = yield* reauthorize({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: INVALID_PLUGIN_ID,
        expectedRevision: 1,
        credentials: [{ key: PluginConfigurationKey.make("oauthProfileId"), value: profileId }]
      }).pipe(
        Effect.provideService(ConfigProvider.ConfigProvider, configProvider),
        Effect.result
      )
      assert.isTrue(Result.isFailure(expiredRecovery))
      if (Result.isFailure(expiredRecovery)) {
        assert.instanceOf(expiredRecovery.failure, ApplicationInvalidRequest)
      }
      yield* writeStore("control-center", [profile(4_102_444_800_000)])
      const recovered = yield* reauthorize({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: INVALID_PLUGIN_ID,
        expectedRevision: 1,
        credentials: [{ key: PluginConfigurationKey.make("oauthProfileId"), value: profileId }]
      }).pipe(Effect.provideService(ConfigProvider.ConfigProvider, configProvider))
      assert.strictEqual(recovered.configuration.revision, 2)

      const adapterValues: ReadonlyArray<PluginConfigurationPatchValue> = [
        { _tag: "integer", key: PluginConfigurationKey.make("maximumPages"), value: 5 },
        { _tag: "integer", key: PluginConfigurationKey.make("operationTimeoutMillis"), value: 30_000 },
        { _tag: "integer", key: PluginConfigurationKey.make("pageSize"), value: 50 },
        { _tag: "text", key: PluginConfigurationKey.make("projectId"), value: "project-1" },
        { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "cloud-1" },
        { _tag: "url", key: PluginConfigurationKey.make("webBaseUrl"), value: "https://knpkv.atlassian.net/" }
      ]
      const changedProject = yield* administration.patchConfiguration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: INVALID_PLUGIN_ID,
        patch: {
          expectedRevision: 2,
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("authMode"), value: "oauth" },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("oauthProfileId"),
              operation: { _tag: "keep" }
            },
            ...adapterValues.map((value): PluginConfigurationPatchValue =>
              value._tag === "text" && value.key === "projectId"
                ? { ...value, value: "project-other" }
                : value
            )
          ]
        }
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(changedProject))
      assert.strictEqual(
        Option.getOrThrow(yield* persistence.pluginConfigurations.get(WORKSPACE_ID, INVALID_PLUGIN_ID)).revision,
        2
      )
      const invalidPatches: ReadonlyArray<ReadonlyArray<PluginConfigurationPatchValue>> = [
        [{ _tag: "text", key: PluginConfigurationKey.make("authMode"), value: "oauth" }, ...adapterValues],
        [{ _tag: "text", key: PluginConfigurationKey.make("authMode"), value: "api-token" }, ...adapterValues]
      ]
      for (const values of invalidPatches) {
        const patched = yield* administration.patchConfiguration({
          workspaceId: WORKSPACE_ID,
          pluginConnectionId: INVALID_PLUGIN_ID,
          patch: { expectedRevision: 2, values }
        }).pipe(
          Effect.provideService(ConfigProvider.ConfigProvider, configProvider),
          Effect.result
        )
        assert.isTrue(Result.isFailure(patched))
        if (Result.isFailure(patched)) assert.instanceOf(patched.failure, ApplicationInvalidRequest)
      }

      const patched = yield* administration.patchConfiguration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: INVALID_PLUGIN_ID,
        patch: {
          expectedRevision: 2,
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("authMode"), value: "oauth" },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("oauthProfileId"),
              operation: { _tag: "keep" }
            },
            ...adapterValues
          ]
        }
      }).pipe(Effect.provideService(ConfigProvider.ConfigProvider, configProvider))
      assert.strictEqual(patched.revision, 3)
      const durable = yield* persistence.pluginConfigurations.get(WORKSPACE_ID, INVALID_PLUGIN_ID)
      assert.isTrue(Option.isSome(durable))
      if (Option.isSome(durable)) assert.strictEqual(durable.value.revision, 3)
    }))))

  it.effect("invalidates connections that use a successfully completed Atlassian OAuth profile", () =>
    withApplication(Effect.gen(function*() {
      const persistence = yield* setup
      const profileId = "account-1@cloud-1"
      yield* persistence.pluginConnections.create(WORKSPACE_ID, {
        pluginConnectionId: PROVISIONED_PLUGIN_ID,
        providerId: "jira",
        displayName: PluginConnectionDisplayName.make("OAuth Jira"),
        isEnabled: true,
        createdAt: T0
      })
      yield* persistence.pluginConfigurations.update(
        WORKSPACE_ID,
        PROVISIONED_PLUGIN_ID,
        yield* Schema.decodeUnknownEffect(StoredPluginConfiguration)([
          { _tag: "text", key: "authMode", value: "oauth" },
          { _tag: "text", key: "oauthProfileId", value: profileId }
        ]),
        0,
        T0
      )

      const invalidations = yield* Ref.make<
        Array<{ readonly pluginConnectionId: PluginConnectionId; readonly workspaceId: WorkspaceId }>
      >([])
      const grants: AtlassianOAuthGrantOperations = {
        start: () => Effect.die("not used"),
        exchange: () => Effect.die("not used"),
        complete: (_owner, _grantId, cloudId) =>
          Effect.succeed({
            profileId: cloudId === "cloud-1" ? profileId : "account-2@cloud-2",
            name: "Avery Bell @ knpkv.atlassian.net",
            siteUrl: "https://knpkv.atlassian.net/",
            cloudId,
            accountName: "Avery Bell",
            accountEmail: "avery@example.com",
            status: "valid",
            providers: ["jira"]
          }),
        pendingGrantCount: Effect.succeed(0)
      }
      const pluginConnections: PluginConnectionMapV1 = {
        contextEffect: () => Effect.die("OAuth completion must not acquire a provider runtime"),
        invalidate: (scope) => Ref.update(invalidations, (scopes) => [...scopes, scope])
      }
      const administration = yield* makePluginAdministrationWithConnections(
        pluginConnections,
        "http://127.0.0.1:4173",
        grants
      )
      const complete = administration.completeAtlassianOAuthGrant
      assert.isDefined(complete)
      const grantId = Schema.decodeSync(AtlassianOAuthGrantId)("a".repeat(43))

      yield* complete({ cloudId: "cloud-2", grantId, sessionId: OWNER_SESSION_ID, workspaceId: WORKSPACE_ID })
      assert.deepStrictEqual(yield* Ref.get(invalidations), [])

      yield* complete({ cloudId: "cloud-1", grantId, sessionId: OWNER_SESSION_ID, workspaceId: WORKSPACE_ID })
      assert.deepStrictEqual(yield* Ref.get(invalidations), [{
        pluginConnectionId: PROVISIONED_PLUGIN_ID,
        workspaceId: WORKSPACE_ID
      }])

      const disconnected = yield* makePluginAdministrationWithConnections(
        null,
        "http://127.0.0.1:4173",
        grants
      )
      assert.isDefined(disconnected.completeAtlassianOAuthGrant)
      yield* disconnected.completeAtlassianOAuthGrant({
        cloudId: "cloud-1",
        grantId,
        sessionId: OWNER_SESSION_ID,
        workspaceId: WORKSPACE_ID
      })
    })))

  it.effect("patches pre-OAuth Atlassian configurations without requiring current authentication fields", () =>
    withApplication(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SNAPSHOT_AT))
      const secrets = yield* SecretStore
      const administration = yield* makePluginAdministration
      const jiraConnectionId = PluginConnectionId.make("01890f6f-6d6a-7cc0-98d2-000000000092")
      const confluenceConnectionId = PluginConnectionId.make("01890f6f-6d6a-7cc0-98d2-000000000093")
      const originalToken = yield* secrets.create(new TextEncoder().encode("original-token"))
      const replacementToken = yield* secrets.create(new TextEncoder().encode("replacement-token"))
      const confluenceToken = yield* secrets.create(new TextEncoder().encode("confluence-token"))

      yield* persistence.pluginConnections.create(WORKSPACE_ID, {
        pluginConnectionId: jiraConnectionId,
        providerId: "jira",
        displayName: PluginConnectionDisplayName.make("Legacy Jira"),
        isEnabled: true,
        createdAt: T0
      })
      yield* persistence.pluginConfigurations.update(
        WORKSPACE_ID,
        jiraConnectionId,
        yield* Schema.decodeUnknownEffect(StoredPluginConfiguration)([
          { _tag: "secret-reference", key: "apiToken", ref: originalToken },
          { _tag: "text", key: "email", value: "owner@example.com" },
          { _tag: "integer", key: "maximumPages", value: 3 },
          { _tag: "integer", key: "operationTimeoutMillis", value: 5_000 },
          { _tag: "integer", key: "pageSize", value: 10 },
          { _tag: "url", key: "webBaseUrl", value: "https://knpkv.atlassian.net/" }
        ]),
        0,
        T0
      )
      yield* persistence.pluginRuntime.acceptPluginDescriptor(
        WORKSPACE_ID,
        jiraConnectionId,
        "jira",
        preOAuthAtlassianDescriptor("jira"),
        0,
        T0
      )

      const patchedJira = yield* administration.patchConfiguration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: jiraConnectionId,
        patch: {
          expectedRevision: 1,
          values: [
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("apiToken"),
              operation: { _tag: "replace", reference: OpaqueSecretReference.make(replacementToken) }
            },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("email"),
              operation: { _tag: "keep" }
            },
            { _tag: "integer", key: PluginConfigurationKey.make("maximumPages"), value: 3 },
            { _tag: "integer", key: PluginConfigurationKey.make("operationTimeoutMillis"), value: 5_000 },
            { _tag: "integer", key: PluginConfigurationKey.make("pageSize"), value: 10 },
            {
              _tag: "url",
              key: PluginConfigurationKey.make("webBaseUrl"),
              value: "https://knpkv.atlassian.net/"
            }
          ]
        }
      })
      assert.strictEqual(patchedJira.revision, 2)
      const durableJira = yield* persistence.pluginConfigurations.get(WORKSPACE_ID, jiraConnectionId)
      assert.isTrue(Option.isSome(durableJira))
      if (Option.isSome(durableJira)) {
        const apiToken = durableJira.value.values.find(({ key }) => key === "apiToken")
        assert.strictEqual(apiToken?._tag, "secret-reference")
        if (apiToken?._tag === "secret-reference") assert.strictEqual(apiToken.ref, replacementToken)
        const email = durableJira.value.values.find(({ key }) => key === "email")
        assert.strictEqual(email?._tag, "text")
        if (email?._tag === "text") assert.strictEqual(email.value, "owner@example.com")
      }

      yield* persistence.pluginConnections.create(WORKSPACE_ID, {
        pluginConnectionId: confluenceConnectionId,
        providerId: "confluence",
        displayName: PluginConnectionDisplayName.make("Legacy Confluence"),
        isEnabled: true,
        createdAt: T0
      })
      yield* persistence.pluginConfigurations.update(
        WORKSPACE_ID,
        confluenceConnectionId,
        yield* Schema.decodeUnknownEffect(StoredPluginConfiguration)([
          { _tag: "secret-reference", key: "apiToken", ref: confluenceToken },
          { _tag: "text", key: "email", value: "owner@example.com" },
          { _tag: "text", key: "probePageId", value: "page-1" },
          { _tag: "url", key: "siteBaseUrl", value: "https://knpkv.atlassian.net/" },
          { _tag: "text", key: "siteId", value: "cloud-1" },
          { _tag: "text", key: "spaceId", value: "space-1" }
        ]),
        0,
        T0
      )
      yield* persistence.pluginRuntime.acceptPluginDescriptor(
        WORKSPACE_ID,
        confluenceConnectionId,
        "confluence",
        preOAuthAtlassianDescriptor("confluence"),
        0,
        T0
      )

      const patchedConfluence = yield* administration.patchConfiguration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: confluenceConnectionId,
        patch: {
          expectedRevision: 1,
          values: [
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("apiToken"),
              operation: { _tag: "keep" }
            },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("email"),
              operation: { _tag: "keep" }
            },
            { _tag: "text", key: PluginConfigurationKey.make("probePageId"), value: "page-1" },
            {
              _tag: "url",
              key: PluginConfigurationKey.make("siteBaseUrl"),
              value: "https://knpkv.atlassian.net/"
            },
            { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "cloud-1" },
            { _tag: "text", key: PluginConfigurationKey.make("spaceId"), value: "space-2" }
          ]
        }
      })
      assert.strictEqual(patchedConfluence.revision, 2)
      const durableConfluence = yield* persistence.pluginConfigurations.get(WORKSPACE_ID, confluenceConnectionId)
      assert.isTrue(Option.isSome(durableConfluence))
      if (Option.isSome(durableConfluence)) {
        const spaceId = durableConfluence.value.values.find(({ key }) => key === "spaceId")
        assert.strictEqual(spaceId?._tag, "text")
        if (spaceId?._tag === "text") assert.strictEqual(spaceId.value, "space-2")
      }
    })))

  it.effect("keeps a provider-authentication test failure as an enabled usable connection", () =>
    withApplication(Effect.gen(function*() {
      yield* setup
      const connection: PluginConnectionV1 = {
        descriptor: negotiatedDescriptor,
        discover: Effect.die("discovery must not run after failed health"),
        health: Effect.fail(new PluginAuthenticationFailure({ operation: "jira-health" })),
        sync: () => Stream.die("not used"),
        readEntity: () => Effect.die("not used"),
        diff: Option.none(),
        proposeAction: () => Effect.die("not used")
      }
      const administration = yield* makePluginAdministrationWithConnections({
        contextEffect: () => Effect.succeed(Context.make(PluginConnection, connection)),
        invalidate: () => Effect.void
      })
      const operation = administration.connectAndTest
      assert.isDefined(operation)
      const response = yield* operation({
        workspaceId: WORKSPACE_ID,
        request: {
          pluginConnectionId: FAILED_PLUGIN_ID,
          providerId: "jira",
          displayName: "Rejected Jira",
          values: [
            { _tag: "url", key: PluginConfigurationKey.make("webBaseUrl"), value: "https://knpkv.atlassian.net/" },
            { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "site-1" },
            { _tag: "text", key: PluginConfigurationKey.make("projectId"), value: "project-1" },
            { _tag: "text", key: PluginConfigurationKey.make("email"), value: "owner@example.com" },
            { _tag: "secret", key: PluginConfigurationKey.make("apiToken"), value: "rejected-token-canary" }
          ]
        }
      })
      assert.strictEqual(response.test._tag, "failed")
      assert.isTrue(response.connection.isEnabled)
      assert.strictEqual(response.connection.health?._tag, "unavailable")
      assert.notInclude(JSON.stringify(response), "rejected-token-canary")
      const persistence = yield* Persistence
      assert.isTrue((yield* persistence.pluginConnections.get(WORKSPACE_ID, FAILED_PLUGIN_ID)).isEnabled)
      const listed = yield* administration.list(WORKSPACE_ID)
      assert.strictEqual(
        listed.find(({ pluginConnectionId }) => pluginConnectionId === FAILED_PLUGIN_ID)?.health?._tag,
        "unavailable"
      )
    })))

  it.effect("admits only one of two concurrent hundredth connections", () =>
    withApplication(Effect.gen(function*() {
      const persistence = yield* setup
      yield* Effect.forEach(
        Array.from({ length: 97 }, (_, index) => index),
        (index) =>
          persistence.pluginConnections.create(WORKSPACE_ID, {
            pluginConnectionId: PluginConnectionId.make(
              `01890f6f-6d6a-7cc0-98d2-${(300 + index).toString().padStart(12, "0")}`
            ),
            providerId: "codecommit",
            displayName: PluginConnectionDisplayName.make(`Existing ${index}`),
            isEnabled: false,
            createdAt: T0
          }),
        { discard: true }
      )
      const hundredthId = PluginConnectionId.make("01890f6f-6d6a-7cc0-98d2-000000000090")
      const rejectedId = PluginConnectionId.make("01890f6f-6d6a-7cc0-98d2-000000000091")
      const connection: PluginConnectionV1 = {
        descriptor: negotiatedDescriptor,
        discover: Effect.succeed({
          account: { providerImmutableId: "account-100", displayName: "Connection 100" },
          workspace: null,
          resource: { providerImmutableId: "payments", displayName: "payments" },
          endpoints: [],
          discoveredAt: T0
        }),
        health: Effect.succeed({ _tag: "healthy", checkedAt: T0 }),
        sync: () => Stream.die("not used"),
        readEntity: () => Effect.die("not used"),
        diff: Option.none(),
        proposeAction: () => Effect.die("not used")
      }
      const administration = yield* makePluginAdministrationWithConnections({
        contextEffect: () => Effect.succeed(Context.make(PluginConnection, connection)),
        invalidate: () => Effect.void
      })
      const operation = administration.connectAndTest
      assert.isDefined(operation)
      const requests = [hundredthId, rejectedId].map((pluginConnectionId, index) =>
        operation({
          workspaceId: WORKSPACE_ID,
          request: {
            pluginConnectionId,
            providerId: "codecommit",
            displayName: `Connection ${100 + index}`,
            values: [
              { _tag: "text", key: PluginConfigurationKey.make("profile"), value: "default" },
              { _tag: "text", key: PluginConfigurationKey.make("region"), value: "eu-west-1" },
              { _tag: "text", key: PluginConfigurationKey.make("repositoryName"), value: "payments" }
            ]
          }
        }).pipe(Effect.result)
      )
      const results = yield* Effect.all(requests, { concurrency: "unbounded" })
      const accepted = results.filter(Result.isSuccess)
      const rejected = results.filter(Result.isFailure)

      assert.lengthOf(accepted, 1)
      assert.lengthOf(rejected, 1)
      if (rejected[0] !== undefined) {
        assert.instanceOf(rejected[0].failure, ApplicationInvalidRequest)
      }
      assert.lengthOf(yield* administration.list(WORKSPACE_ID), 100)
      const configurations = yield* Effect.all([
        persistence.pluginConfigurations.get(WORKSPACE_ID, hundredthId),
        persistence.pluginConfigurations.get(WORKSPACE_ID, rejectedId)
      ])
      assert.strictEqual(configurations.filter(Option.isSome).length, 1)
    })))

  it.effect("removes setup secrets when interrupted before durable configuration", () =>
    withApplication(Effect.gen(function*() {
      yield* setup
      const firstCreated = yield* Deferred.make<SecretRef>()
      const creates = yield* Ref.make(0)
      const removals = yield* Ref.make<ReadonlyArray<SecretRef>>([])
      const reference = SecretRef.make(`secret_${"b".repeat(64)}`)
      const instrumentedSecrets = SecretStore.of({
        create: () =>
          Ref.getAndUpdate(creates, (count) => count + 1).pipe(
            Effect.flatMap((count) =>
              count === 0
                ? Effect.succeed(reference)
                : Deferred.succeed(firstCreated, reference).pipe(Effect.andThen(Effect.never))
            )
          ),
        remove: (removed) => Ref.update(removals, (references) => [...references, removed]),
        resolve: () => Effect.die("interrupted setup must not resolve a secret"),
        rotate: () => Effect.die("interrupted setup must not rotate a secret")
      })

      const fiber = yield* Effect.gen(function*() {
        const administration = yield* makePluginAdministration
        const operation = administration.connectAndTest
        assert.isDefined(operation)
        return yield* operation({
          workspaceId: WORKSPACE_ID,
          request: {
            pluginConnectionId: FAILED_PLUGIN_ID,
            providerId: "jira",
            displayName: "Interrupted Jira",
            values: [
              { _tag: "url", key: PluginConfigurationKey.make("webBaseUrl"), value: "https://knpkv.atlassian.net/" },
              { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "site-1" },
              { _tag: "text", key: PluginConfigurationKey.make("projectId"), value: "project-1" },
              { _tag: "text", key: PluginConfigurationKey.make("email"), value: "owner@example.com" },
              { _tag: "secret", key: PluginConfigurationKey.make("apiToken"), value: "temporary-token" }
            ]
          }
        })
      }).pipe(
        Effect.provideService(SecretStore, instrumentedSecrets),
        Effect.forkChild({ startImmediately: true })
      )

      yield* Deferred.await(firstCreated)
      yield* Fiber.interrupt(fiber)
      assert.deepStrictEqual(yield* Ref.get(removals), [reference])
      const persistence = yield* Persistence
      assert.isTrue(Option.isNone(yield* persistence.pluginConfigurations.get(WORKSPACE_ID, FAILED_PLUGIN_ID)))
    })))

  it.effect("removes replacement credentials when reauthorization loses its configuration CAS", () =>
    withApplication(Effect.gen(function*() {
      const persistence = yield* setup
      const secrets = yield* SecretStore
      yield* persistence.pluginConnections.create(WORKSPACE_ID, {
        pluginConnectionId: FAILED_PLUGIN_ID,
        providerId: "codecommit",
        displayName: PluginConnectionDisplayName.make("Recoverable CodeCommit"),
        isEnabled: true,
        createdAt: T0
      })
      yield* persistence.pluginConfigurations.update(
        WORKSPACE_ID,
        FAILED_PLUGIN_ID,
        yield* Schema.decodeUnknownEffect(StoredPluginConfiguration)([
          { _tag: "text", key: "profile", value: "legacy-profile" },
          { _tag: "text", key: "region", value: "eu-west-1" },
          { _tag: "text", key: "repositoryName", value: "payments" }
        ]),
        0,
        T0
      )
      const catalog = firstPartyService("codecommit")
      if (catalog === undefined) return assert.fail("CodeCommit catalog is missing")
      yield* persistence.pluginRuntime.acceptPluginDescriptor(
        WORKSPACE_ID,
        FAILED_PLUGIN_ID,
        "codecommit",
        catalog.rawDescriptor,
        0,
        T0
      )

      const created = yield* Ref.make<ReadonlyArray<SecretRef>>([])
      const removed = yield* Ref.make<ReadonlyArray<SecretRef>>([])
      const instrumentedSecrets = SecretStore.of({
        ...secrets,
        create: (value) =>
          secrets.create(value).pipe(Effect.tap((ref) => Ref.update(created, (refs) => [...refs, ref]))),
        remove: (ref) => secrets.remove(ref).pipe(Effect.tap(() => Ref.update(removed, (refs) => [...refs, ref])))
      })
      const instrumentedPersistence = Persistence.of({
        ...persistence,
        pluginConfigurations: {
          ...persistence.pluginConfigurations,
          update: (workspaceId, pluginConnectionId, values, expectedRevision, updatedAt) =>
            persistence.pluginConfigurations.update(
              workspaceId,
              pluginConnectionId,
              values,
              expectedRevision + 1,
              updatedAt
            )
        }
      })
      const administration = yield* makePluginAdministrationWithConnections({
        contextEffect: () => Effect.die("failed CAS must not acquire a provider runtime"),
        invalidate: () => Effect.die("failed CAS must not invalidate a provider runtime")
      }).pipe(
        Effect.provideService(Persistence, instrumentedPersistence),
        Effect.provideService(SecretStore, instrumentedSecrets)
      )
      const reauthorize = administration.reauthorizeConnection
      assert.isDefined(reauthorize)
      const outcome = yield* reauthorize({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: FAILED_PLUGIN_ID,
        expectedRevision: 1,
        credentials: [{ key: PluginConfigurationKey.make("profile"), value: "replacement-profile" }]
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(outcome))
      if (Result.isFailure(outcome)) assert.instanceOf(outcome.failure, ApplicationConflict)
      const createdReferences = yield* Ref.get(created)
      assert.lengthOf(createdReferences, 1)
      assert.deepStrictEqual(yield* Ref.get(removed), createdReferences)
      const current = Option.getOrThrow(
        yield* persistence.pluginConfigurations.get(WORKSPACE_ID, FAILED_PLUGIN_ID)
      )
      assert.isTrue(current.values.some(
        (value) => value._tag === "text" && value.key === "profile" && value.value === "legacy-profile"
      ))
    })))

  it.effect("rejects reauthorization before mutation when no provider runtime is available", () =>
    withApplication(Effect.gen(function*() {
      const persistence = yield* setup
      const secrets = yield* SecretStore
      const connectionBefore = yield* persistence.pluginConnections.create(WORKSPACE_ID, {
        pluginConnectionId: FAILED_PLUGIN_ID,
        providerId: "codecommit",
        displayName: PluginConnectionDisplayName.make("Runtime-less CodeCommit"),
        isEnabled: false,
        createdAt: T0
      })
      const configurationBefore = yield* persistence.pluginConfigurations.update(
        WORKSPACE_ID,
        FAILED_PLUGIN_ID,
        yield* Schema.decodeUnknownEffect(StoredPluginConfiguration)([
          { _tag: "text", key: "profile", value: "legacy-profile" },
          { _tag: "text", key: "region", value: "eu-west-1" },
          { _tag: "text", key: "repositoryName", value: "payments" }
        ]),
        0,
        T0
      )
      const guardedSecrets = SecretStore.of({
        ...secrets,
        create: () => Effect.die("runtime-less reauthorization must not create credentials")
      })
      const administration = yield* makePluginAdministration.pipe(
        Effect.provideService(SecretStore, guardedSecrets)
      )
      const reauthorize = administration.reauthorizeConnection
      assert.isDefined(reauthorize)
      const outcome = yield* reauthorize({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: FAILED_PLUGIN_ID,
        expectedRevision: configurationBefore.revision,
        credentials: [{ key: PluginConfigurationKey.make("profile"), value: "replacement-profile" }]
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(outcome))
      if (Result.isFailure(outcome)) {
        assert.instanceOf(outcome.failure, ApplicationServiceUnavailable)
      }
      assert.deepStrictEqual(
        yield* persistence.pluginConnections.get(WORKSPACE_ID, FAILED_PLUGIN_ID),
        connectionBefore
      )
      assert.deepStrictEqual(
        Option.getOrThrow(yield* persistence.pluginConfigurations.get(WORKSPACE_ID, FAILED_PLUGIN_ID)),
        configurationBefore
      )
    })))

  it.effect("retries durable credential cleanup after a secret-store failure", () =>
    withApplication(Effect.gen(function*() {
      const persistence = yield* setup
      const secrets = yield* SecretStore
      const createdAt = yield* DateTime.now
      yield* persistence.pluginConnections.create(WORKSPACE_ID, {
        pluginConnectionId: FAILED_PLUGIN_ID,
        providerId: "codecommit",
        displayName: PluginConnectionDisplayName.make("Revocable CodeCommit"),
        isEnabled: true,
        createdAt
      })
      const oldReference = yield* secrets.create(new TextEncoder().encode("legacy-profile"))
      const configured = yield* persistence.pluginConfigurations.update(
        WORKSPACE_ID,
        FAILED_PLUGIN_ID,
        yield* Schema.decodeUnknownEffect(StoredPluginConfiguration)([
          { _tag: "secret-reference", key: "profile", ref: oldReference },
          { _tag: "text", key: "region", value: "eu-west-1" },
          { _tag: "text", key: "repositoryName", value: "payments" }
        ]),
        0,
        createdAt
      )
      const catalog = firstPartyService("codecommit")
      if (catalog === undefined) return assert.fail("CodeCommit catalog is missing")
      yield* persistence.pluginRuntime.acceptPluginDescriptor(
        WORKSPACE_ID,
        FAILED_PLUGIN_ID,
        "codecommit",
        catalog.rawDescriptor,
        0,
        createdAt
      )
      const failedRemovals = yield* Ref.make(0)
      const failingSecrets = SecretStore.of({
        ...secrets,
        remove: (ref) =>
          ref === oldReference
            ? Ref.update(failedRemovals, (count) => count + 1).pipe(
              Effect.andThen(
                new SecretStoreIoError({
                  operation: "remove",
                  message: "simulated cleanup failure"
                })
              )
            )
            : secrets.remove(ref)
      })
      const firstAdministration = yield* makePluginAdministration.pipe(
        Effect.provideService(SecretStore, failingSecrets)
      )
      const firstRevoke = firstAdministration.revokeConnection
      assert.isDefined(firstRevoke)
      const firstOutcome = yield* firstRevoke({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: FAILED_PLUGIN_ID,
        expectedRevision: configured.revision
      })
      assert.isFalse(firstOutcome.isEnabled)
      assert.strictEqual(yield* Ref.get(failedRemovals), 1)
      assert.isTrue(Result.isSuccess(
        yield* Effect.scoped(secrets.resolve(oldReference)).pipe(Effect.result)
      ))
      const database = yield* Database
      const queued = yield* database.sql<{ readonly secretRef: string }>`SELECT
        secret_ref AS secret_ref
        FROM plugin_secret_cleanup`
      assert.deepStrictEqual(queued, [{ secretRef: oldReference }])

      const secondAdministration = yield* makePluginAdministration
      const secondRevoke = secondAdministration.revokeConnection
      assert.isDefined(secondRevoke)
      const durableAfterFirstRevoke = Option.getOrThrow(
        yield* persistence.pluginConfigurations.get(WORKSPACE_ID, FAILED_PLUGIN_ID)
      )
      yield* secondRevoke({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: FAILED_PLUGIN_ID,
        expectedRevision: durableAfterFirstRevoke.revision
      })
      assert.isTrue(Result.isFailure(
        yield* Effect.scoped(secrets.resolve(oldReference)).pipe(Effect.result)
      ))
      const completed = yield* database.sql<{ readonly cleanupCount: number }>`SELECT
        COUNT(*) AS cleanup_count
        FROM plugin_secret_cleanup`
      assert.strictEqual(completed[0]?.cleanupCount, 0)
    })))

  it.effect("retains setup secrets when interruption follows the durable configuration commit", () =>
    withApplication(Effect.gen(function*() {
      const persistence = yield* setup
      const configurationCommitted = yield* Deferred.make<void>()
      const creates = yield* Ref.make(0)
      const removals = yield* Ref.make<ReadonlyArray<SecretRef>>([])
      const instrumentedPersistence = Persistence.of({
        ...persistence,
        pluginConfigurations: {
          ...persistence.pluginConfigurations,
          update: (workspaceId, pluginConnectionId, values, expectedRevision, updatedAt) =>
            persistence.pluginConfigurations.update(
              workspaceId,
              pluginConnectionId,
              values,
              expectedRevision,
              updatedAt
            ).pipe(
              Effect.tap(() => Deferred.succeed(configurationCommitted, undefined)),
              Effect.andThen(Effect.never)
            )
        }
      })
      const instrumentedSecrets = SecretStore.of({
        create: () =>
          Ref.getAndUpdate(creates, (count) => count + 1).pipe(
            Effect.map((count) => SecretRef.make(`secret_${count.toString(16).padStart(64, "0")}`))
          ),
        remove: (removed) => Ref.update(removals, (references) => [...references, removed]),
        resolve: () => Effect.die("interrupted setup must not resolve a secret"),
        rotate: () => Effect.die("interrupted setup must not rotate a secret")
      })
      const fiber = yield* Effect.gen(function*() {
        const administration = yield* makePluginAdministration
        const operation = administration.connectAndTest
        assert.isDefined(operation)
        return yield* operation({
          workspaceId: WORKSPACE_ID,
          request: {
            pluginConnectionId: FAILED_PLUGIN_ID,
            providerId: "jira",
            displayName: "Committed Jira",
            values: [
              { _tag: "url", key: PluginConfigurationKey.make("webBaseUrl"), value: "https://knpkv.atlassian.net/" },
              { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "site-1" },
              { _tag: "text", key: PluginConfigurationKey.make("projectId"), value: "project-1" },
              { _tag: "text", key: PluginConfigurationKey.make("email"), value: "owner@example.com" },
              { _tag: "secret", key: PluginConfigurationKey.make("apiToken"), value: "durable-token" }
            ]
          }
        })
      }).pipe(
        Effect.provideService(Persistence, instrumentedPersistence),
        Effect.provideService(SecretStore, instrumentedSecrets),
        Effect.forkChild({ startImmediately: true })
      )

      yield* Deferred.await(configurationCommitted)
      yield* Fiber.interrupt(fiber)
      assert.deepStrictEqual(yield* Ref.get(removals), [])
      assert.isTrue(Option.isSome(
        yield* persistence.pluginConfigurations.get(WORKSPACE_ID, FAILED_PLUGIN_ID)
      ))
    })))

  it.effect("removes newly-created secrets when metadata creation fails before durable configuration", () =>
    withApplication(Effect.gen(function*() {
      yield* setup
      const creates = yield* Ref.make(0)
      const removals = yield* Ref.make(0)
      const reference = SecretRef.make(`secret_${"a".repeat(64)}`)
      const instrumentedSecrets = SecretStore.of({
        create: () => Ref.update(creates, (count) => count + 1).pipe(Effect.as(reference)),
        remove: () => Ref.update(removals, (count) => count + 1),
        resolve: () => Effect.die("precommit cleanup test must not resolve a secret"),
        rotate: () => Effect.die("precommit cleanup test must not rotate a secret")
      })
      const result = yield* Effect.gen(function*() {
        const administration = yield* makePluginAdministration
        const operation = administration.connectAndTest
        assert.isDefined(operation)
        return yield* operation({
          workspaceId: WORKSPACE_ID,
          request: {
            pluginConnectionId: PLUGIN_ID,
            providerId: "jira",
            displayName: "Duplicate Jira",
            values: [
              { _tag: "url", key: PluginConfigurationKey.make("webBaseUrl"), value: "https://knpkv.atlassian.net/" },
              { _tag: "text", key: PluginConfigurationKey.make("siteId"), value: "site-1" },
              { _tag: "text", key: PluginConfigurationKey.make("projectId"), value: "project-1" },
              { _tag: "text", key: PluginConfigurationKey.make("email"), value: "owner@example.com" },
              { _tag: "secret", key: PluginConfigurationKey.make("apiToken"), value: "temporary-token" }
            ]
          }
        }).pipe(Effect.result)
      }).pipe(Effect.provideService(SecretStore, instrumentedSecrets))

      assert.isTrue(Result.isFailure(result))
      assert.strictEqual(yield* Ref.get(creates), 2)
      assert.strictEqual(yield* Ref.get(removals), 2)
    })))

  it.effect("inspects only a workspace-owned release graph without substituting demo data", () =>
    withApplication(Effect.gen(function*() {
      const persistence = yield* setup
      yield* persistence.releases.create(WORKSPACE_ID, release)
      const inspection = yield* makeDeliveryGraphInspection

      const slice = yield* inspection.releaseSlice({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        environmentId: null
      })
      assert.deepStrictEqual(slice, {
        releaseId: RELEASE_ID,
        environmentId: null,
        truncated: false,
        nodes: [],
        entityProjections: [],
        relationships: [],
        evidenceClaims: [],
        evidenceItems: []
      })
      const candidates = yield* inspection.repairCandidates({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        environmentId: null
      })
      assert.deepStrictEqual(candidates, {
        releaseId: RELEASE_ID,
        environmentId: null,
        truncated: false,
        candidates: []
      })

      const missingDraft = yield* inspection.repairProposalDraft({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        environmentId: null,
        relationshipId: RELATIONSHIP_ID,
        revision: RELATIONSHIP_REVISION
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(missingDraft))
      if (Result.isFailure(missingDraft)) {
        assert.instanceOf(missingDraft.failure, ApplicationResourceNotFound)
      }

      const crossWorkspace = yield* inspection.releaseSlice({
        workspaceId: OTHER_WORKSPACE_ID,
        releaseId: RELEASE_ID,
        environmentId: null
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(crossWorkspace))
      if (Result.isFailure(crossWorkspace)) {
        assert.instanceOf(crossWorkspace.failure, ApplicationResourceNotFound)
      }
    })))

  it.effect("re-evaluates persisted entity freshness at each inspection read", () =>
    withApplication(Effect.gen(function*() {
      const persistence = yield* setup
      const database = yield* Database
      const t0 = Schema.encodeSync(UtcTimestamp)(T0)
      const sourceRevision = {
        pluginConnectionId: PLUGIN_ID,
        providerId: "jira",
        vendorImmutableId: "PAY-42",
        revision: "source-1",
        normalizationSchemaVersion: 1,
        sourceUrl: null,
        firstObservedAt: "2026-07-14T10:00:00.000Z",
        lastObservedAt: "2026-07-14T10:00:00.000Z",
        synchronizedAt: "2026-07-14T10:01:00.000Z"
      }
      yield* database.sql`INSERT INTO entities (
        workspace_id, entity_id, plugin_connection_id, provider_id, vendor_immutable_id,
        entity_type, current_revision, created_at, updated_at
      ) VALUES (
        ${WORKSPACE_ID}, ${INSPECTED_ENTITY_ID}, ${PLUGIN_ID}, 'jira', 'PAY-42',
        'issue', 1, '2026-07-14T10:00:00.000Z', '2026-07-14T10:00:00.000Z'
      )`
      yield* database.sql`INSERT INTO entity_revisions (
        workspace_id, entity_id, revision, source_revision, normalization_schema_version,
        source_url, first_observed_at, last_observed_at, synchronized_at, created_at
      ) VALUES (
        ${WORKSPACE_ID}, ${INSPECTED_ENTITY_ID}, 1, 'source-1', 1, NULL,
        '2026-07-14T10:00:00.000Z', '2026-07-14T10:00:00.000Z',
        '2026-07-14T10:01:00.000Z', '2026-07-14T10:00:00.000Z'
      )`
      yield* persistence.deliveryGraph.write(WORKSPACE_ID, {
        entityProjections: [{
          projection: {
            workspaceId: WORKSPACE_ID,
            entityId: INSPECTED_ENTITY_ID,
            projectionRevision: 1,
            sourceEntityRevision: 1,
            supersedesProjectionRevision: null,
            projectionSchemaVersion: 1,
            entityState: "present",
            entityType: "issue",
            displayKey: "PAY-42",
            title: "Ship guarded refunds",
            details: {
              _tag: "issue",
              key: "PAY-42",
              status: "Ready",
              priority: null,
              estimatePoints: null
            }
          },
          recordedAt: t0
        }],
        nodes: [{
          workspaceId: WORKSPACE_ID,
          nodeId: INSPECTED_ENTITY_NODE_ID,
          endpointKind: "issue",
          resolution: {
            _tag: "resolved",
            target: { _tag: "entity", entityId: INSPECTED_ENTITY_ID, entityKind: "issue" }
          },
          createdAt: t0
        }, {
          workspaceId: WORKSPACE_ID,
          nodeId: INSPECTED_MISSING_NODE_ID,
          endpointKind: "issue",
          resolution: {
            _tag: "missing",
            expectedKind: "entity",
            expectedEntityKind: "issue",
            missingKey: "PAY-43"
          },
          createdAt: t0
        }],
        evidenceItems: [{
          workspaceId: WORKSPACE_ID,
          evidenceId: INSPECTED_EVIDENCE_ID,
          schemaVersion: 1,
          attribution: {
            _tag: "plugin",
            pluginConnectionId: PLUGIN_ID,
            sourceEntityId: INSPECTED_ENTITY_ID,
            sourceEntityRevision: 1
          },
          verifier: { _tag: "system", component: "delivery-graph" },
          observedAt: t0,
          recordedAt: t0,
          validUntil: null,
          freshness: {
            _tag: "current",
            pluginHealth: { _tag: "healthy", checkedAt: "2026-07-14T10:01:00.000Z" },
            provenance: { _tag: "provider", sourceRevision },
            sourceObservedAt: "2026-07-14T10:00:00.000Z",
            staleAfterSeconds: 300,
            synchronizedAt: "2026-07-14T10:01:00.000Z"
          },
          retention: { classification: "audit", retainUntil: null, legalHold: false }
        }],
        evidenceClaims: [{
          workspaceId: WORKSPACE_ID,
          evidenceClaimId: INSPECTED_CLAIM_ID,
          evidenceId: INSPECTED_EVIDENCE_ID,
          subjectNodeId: INSPECTED_ENTITY_NODE_ID,
          predicate: "relationship-observed",
          value: { _tag: "reference", targetNodeId: INSPECTED_MISSING_NODE_ID },
          recordedAt: t0,
          supersedesEvidenceClaimId: null
        }],
        relationships: [{
          workspaceId: WORKSPACE_ID,
          relationshipId: INSPECTED_RELATIONSHIP_ID,
          relationshipSchemaVersion: 1,
          revision: 1,
          supersedesRevision: null,
          kind: "depends-on",
          sourceNodeId: INSPECTED_ENTITY_NODE_ID,
          sourceNodeKind: "issue",
          targetNodeId: INSPECTED_MISSING_NODE_ID,
          targetNodeKind: "issue",
          scope: null,
          lifecycle: { _tag: "verified", effectiveAt: t0 },
          confidence: { _tag: "confirmed" },
          provenance: {
            _tag: "rule",
            ruleId: "entity-inspection-test",
            ruleVersion: 1,
            rationale: "Keeps direct entity evidence in the inspected closure."
          },
          recordedBy: { _tag: "system", component: "delivery-graph" },
          evidenceClaimIds: [INSPECTED_CLAIM_ID],
          recordedAt: t0
        }]
      })
      const inspection = yield* makeDeliveryGraphInspection

      const withinThresholdAt = Schema.decodeSync(UtcTimestamp)("2026-07-14T10:04:00.000Z")
      yield* TestClock.setTime(epochMillis(withinThresholdAt))
      const current = yield* inspection.workspaceEntity({
        workspaceId: WORKSPACE_ID,
        entityId: INSPECTED_ENTITY_ID
      })
      assert.strictEqual(current.freshness?._tag, "current")
      if (current.freshness?._tag !== "current") return yield* Effect.die("Expected current freshness")
      assert.deepStrictEqual(current.freshness.evaluatedAt, withinThresholdAt)

      const expiredAt = Schema.decodeSync(UtcTimestamp)("2026-07-14T10:06:00.000Z")
      yield* TestClock.setTime(epochMillis(expiredAt))
      const stale = yield* inspection.workspaceEntity({
        workspaceId: WORKSPACE_ID,
        entityId: INSPECTED_ENTITY_ID
      })
      assert.strictEqual(stale.freshness?._tag, "stale")
      if (stale.freshness?._tag !== "stale") return yield* Effect.die("Expected stale freshness")
      assert.deepStrictEqual(stale.freshness.evaluatedAt, expiredAt)

      yield* persistence.deliveryGraph.write(WORKSPACE_ID, {
        entityProjections: [{
          projection: {
            ...current.entity.projection,
            projectionRevision: 2,
            supersedesProjectionRevision: 1,
            entityState: "deleted"
          },
          recordedAt: Schema.encodeSync(UtcTimestamp)(expiredAt)
        }],
        nodes: [],
        evidenceItems: [],
        evidenceClaims: [],
        relationships: []
      })
      const deleted = yield* inspection.workspaceEntity({
        workspaceId: WORKSPACE_ID,
        entityId: INSPECTED_ENTITY_ID
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(deleted))
      if (Result.isFailure(deleted)) assert.instanceOf(deleted.failure, ApplicationResourceNotFound)
    })))

  it.effect("drafts only the exact current repair head within its workspace and release scope", () =>
    withApplication(Effect.gen(function*() {
      const persistence = yield* setup
      const database = yield* Database
      yield* persistence.releases.create(WORKSPACE_ID, release)
      yield* persistence.releases.create(
        WORKSPACE_ID,
        Schema.decodeSync(Release)({
          ...Schema.encodeSync(Release)(release),
          id: OTHER_RELEASE_ID,
          relay: deriveReleaseRelay(OTHER_RELEASE_ID),
          version: "2.19.0-rc.1"
        })
      )
      const releaseNodeId = "01890f6f-6d6a-7cc0-98d2-600000000001"
      const issueNodeId = "01890f6f-6d6a-7cc0-98d2-600000000002"
      const staleIssueNodeId = "01890f6f-6d6a-7cc0-98d2-600000000003"
      const firstRevision = {
        workspaceId: WORKSPACE_ID,
        relationshipId: RELATIONSHIP_ID,
        relationshipSchemaVersion: 1,
        revision: 1,
        supersedesRevision: null,
        kind: "contains",
        sourceNodeId: releaseNodeId,
        sourceNodeKind: "release",
        targetNodeId: issueNodeId,
        targetNodeKind: "issue",
        scope: { _tag: "release", releaseId: RELEASE_ID },
        lifecycle: {
          _tag: "missing",
          effectiveAt: "2026-07-14T10:00:00.000Z",
          reason: "The release issue is not linked."
        },
        confidence: { _tag: "unknown", rationale: "No source relationship was observed." },
        provenance: {
          _tag: "rule",
          ruleId: "missing-release-issue",
          ruleVersion: 1,
          rationale: "Every release issue must be linked."
        },
        recordedBy: { _tag: "system", component: "candidate-test" },
        evidenceClaimIds: [],
        recordedAt: "2026-07-14T10:00:00.000Z"
      }
      const staleFirstRevision = {
        ...firstRevision,
        relationshipId: STALE_APPLY_RELATIONSHIP_ID,
        targetNodeId: staleIssueNodeId
      }
      yield* persistence.deliveryGraph.write(WORKSPACE_ID, {
        entityProjections: [],
        nodes: [
          {
            workspaceId: WORKSPACE_ID,
            nodeId: releaseNodeId,
            endpointKind: "release",
            resolution: { _tag: "resolved", target: { _tag: "release", releaseId: RELEASE_ID } },
            createdAt: "2026-07-14T10:00:00.000Z"
          },
          {
            workspaceId: WORKSPACE_ID,
            nodeId: issueNodeId,
            endpointKind: "issue",
            resolution: {
              _tag: "missing",
              expectedKind: "entity",
              expectedEntityKind: "issue",
              missingKey: "release:missing-issue"
            },
            createdAt: "2026-07-14T10:00:00.000Z"
          },
          {
            workspaceId: WORKSPACE_ID,
            nodeId: staleIssueNodeId,
            endpointKind: "issue",
            resolution: {
              _tag: "missing",
              expectedKind: "entity",
              expectedEntityKind: "issue",
              missingKey: "release:stale-apply-issue"
            },
            createdAt: "2026-07-14T10:00:00.000Z"
          }
        ],
        evidenceItems: [],
        evidenceClaims: [],
        relationships: [firstRevision, staleFirstRevision]
      })

      const fillerNodes = Array.from({ length: 500 }, (_, index) => ({
        workspaceId: WORKSPACE_ID,
        nodeId: `01890f6f-6d6a-7cc0-98d2-${String(610_000_000_000 + index).padStart(12, "0")}`,
        endpointKind: "issue",
        resolution: {
          _tag: "missing",
          expectedKind: "entity",
          expectedEntityKind: "issue",
          missingKey: `release:filler-issue:${index}`
        },
        createdAt: "2026-07-14T10:00:30.000Z"
      }))
      const fillerRelationships = fillerNodes.map((node, index) => ({
        workspaceId: WORKSPACE_ID,
        relationshipId: `01890f6f-6d6a-7cc0-98d2-${String(510_000_000_000 + index).padStart(12, "0")}`,
        relationshipSchemaVersion: 1,
        revision: 1,
        supersedesRevision: null,
        kind: "contains",
        sourceNodeId: releaseNodeId,
        sourceNodeKind: "release",
        targetNodeId: node.nodeId,
        targetNodeKind: "issue",
        scope: { _tag: "release", releaseId: RELEASE_ID },
        lifecycle: { _tag: "governed", effectiveAt: "2026-07-14T10:00:30.000Z" },
        confidence: { _tag: "unknown", rationale: "This filler does not carry evidence." },
        provenance: {
          _tag: "rule",
          ruleId: "release-filler",
          ruleVersion: 1,
          rationale: "A newer unrelated release relationship."
        },
        recordedBy: { _tag: "system", component: "candidate-test" },
        evidenceClaimIds: [],
        recordedAt: "2026-07-14T10:00:30.000Z"
      }))
      yield* Effect.forEach(
        Array.from({ length: 5 }, (_, index) => fillerNodes.slice(index * 100, (index + 1) * 100)),
        (nodes) =>
          persistence.deliveryGraph.write(WORKSPACE_ID, {
            entityProjections: [],
            nodes,
            evidenceItems: [],
            evidenceClaims: [],
            relationships: []
          }),
        { discard: true }
      )
      yield* Effect.forEach(
        Array.from({ length: 5 }, (_, index) => fillerRelationships.slice(index * 100, (index + 1) * 100)),
        (relationships) =>
          persistence.deliveryGraph.write(WORKSPACE_ID, {
            entityProjections: [],
            nodes: [],
            evidenceItems: [],
            evidenceClaims: [],
            relationships
          }),
        { discard: true }
      )

      const inspection = yield* makeDeliveryGraphInspection
      const boundedCandidates = yield* inspection.repairCandidates({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        environmentId: null
      })
      assert.isTrue(boundedCandidates.truncated)
      assert.isFalse(
        boundedCandidates.candidates.some(({ relationship }) => relationship.relationshipId === RELATIONSHIP_ID)
      )
      const revisionOneDraft = yield* inspection.repairProposalDraft({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        environmentId: null,
        relationshipId: RELATIONSHIP_ID,
        revision: RELATIONSHIP_REVISION
      })
      assert.strictEqual(revisionOneDraft.precondition.expectedRevision, RELATIONSHIP_REVISION)

      yield* persistence.deliveryGraph.write(WORKSPACE_ID, {
        entityProjections: [],
        nodes: [],
        evidenceItems: [],
        evidenceClaims: [],
        relationships: [firstRevision, staleFirstRevision].map((relationship) => ({
          ...relationship,
          revision: 2,
          supersedesRevision: 1,
          lifecycle: { _tag: "proposed", effectiveAt: "2026-07-14T10:01:00.000Z" },
          recordedAt: "2026-07-14T10:01:00.000Z"
        }))
      })
      const stale = yield* inspection.repairProposalDraft({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        environmentId: null,
        relationshipId: RELATIONSHIP_ID,
        revision: RELATIONSHIP_REVISION
      }).pipe(Effect.result)
      const wrongEnvironment = yield* inspection.repairProposalDraft({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        environmentId: ENVIRONMENT_ID,
        relationshipId: RELATIONSHIP_ID,
        revision: Schema.decodeSync(LedgerRevision)(2)
      }).pipe(Effect.result)
      const crossWorkspace = yield* inspection.repairProposalDraft({
        workspaceId: OTHER_WORKSPACE_ID,
        releaseId: RELEASE_ID,
        environmentId: null,
        relationshipId: RELATIONSHIP_ID,
        revision: Schema.decodeSync(LedgerRevision)(2)
      }).pipe(Effect.result)
      const wrongRelease = yield* inspection.repairProposalDraft({
        workspaceId: WORKSPACE_ID,
        releaseId: OTHER_RELEASE_ID,
        environmentId: null,
        relationshipId: RELATIONSHIP_ID,
        revision: Schema.decodeSync(LedgerRevision)(2)
      }).pipe(Effect.result)
      for (const result of [stale, wrongEnvironment, crossWorkspace, wrongRelease]) {
        assert.isTrue(Result.isFailure(result))
        if (Result.isFailure(result)) assert.instanceOf(result.failure, ApplicationResourceNotFound)
      }
      const current = yield* inspection.repairProposalDraft({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        environmentId: null,
        relationshipId: RELATIONSHIP_ID,
        revision: Schema.decodeSync(LedgerRevision)(2)
      })
      assert.strictEqual(current.precondition.expectedRevision, 2)

      yield* TestClock.setTime(epochMillis(SNAPSHOT_AT))
      const repairProposals = yield* makeRelationshipRepairProposals
      const rejectedWatcher = yield* repairProposals.create({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        relationshipId: RELATIONSHIP_ID,
        request: {
          proposalId: REPAIR_PROPOSAL_ID,
          environmentId: null,
          expectedRevision: Schema.decodeSync(LedgerRevision)(2),
          disposition: current.proposal.disposition,
          rationale: current.proposal.rationale
        },
        actor: { _tag: "human", personId: WATCHER_PERSON_ID },
        sessionId: WATCHER_SESSION_ID
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(rejectedWatcher))
      if (Result.isFailure(rejectedWatcher)) {
        assert.instanceOf(rejectedWatcher.failure, ApplicationServiceUnavailable)
      }
      const absentAfterRejectedAuthority = yield* repairProposals.get({
        workspaceId: WORKSPACE_ID,
        proposalId: REPAIR_PROPOSAL_ID
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(absentAfterRejectedAuthority))
      if (Result.isFailure(absentAfterRejectedAuthority)) {
        assert.instanceOf(absentAfterRejectedAuthority.failure, ApplicationResourceNotFound)
      }

      const created = yield* repairProposals.create({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        relationshipId: RELATIONSHIP_ID,
        request: {
          proposalId: REPAIR_PROPOSAL_ID,
          environmentId: null,
          expectedRevision: Schema.decodeSync(LedgerRevision)(2),
          disposition: current.proposal.disposition,
          rationale: current.proposal.rationale
        },
        actor: { _tag: "human", personId: OWNER_PERSON_ID },
        sessionId: OWNER_SESSION_ID
      })
      assert.strictEqual(created.status, "pending")
      assert.strictEqual(created.schemaVersion, 2)
      assert.isNull(created.review)
      assert.strictEqual(created.origin.sessionId, OWNER_SESSION_ID)
      assert.deepStrictEqual(
        yield* repairProposals.get({ workspaceId: WORKSPACE_ID, proposalId: REPAIR_PROPOSAL_ID }),
        created
      )

      const replayed = yield* repairProposals.create({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        relationshipId: RELATIONSHIP_ID,
        request: {
          proposalId: REPAIR_PROPOSAL_ID,
          environmentId: null,
          expectedRevision: Schema.decodeSync(LedgerRevision)(2),
          disposition: current.proposal.disposition,
          rationale: current.proposal.rationale
        },
        actor: { _tag: "human", personId: OWNER_PERSON_ID },
        sessionId: OWNER_SESSION_ID
      })
      assert.deepStrictEqual(replayed, created)

      const competing = yield* repairProposals.create({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        relationshipId: RELATIONSHIP_ID,
        request: {
          proposalId: OTHER_REPAIR_PROPOSAL_ID,
          environmentId: null,
          expectedRevision: Schema.decodeSync(LedgerRevision)(2),
          disposition: "reject",
          rationale: "Reject this candidate instead."
        },
        actor: { _tag: "human", personId: OWNER_PERSON_ID },
        sessionId: OWNER_SESSION_ID
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(competing))
      if (Result.isFailure(competing)) assert.instanceOf(competing.failure, ApplicationConflict)

      const pendingPage = yield* repairProposals.list({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        environmentId: null,
        status: "pending"
      })
      assert.deepStrictEqual(pendingPage.proposals.map(({ proposalId }) => proposalId), [REPAIR_PROPOSAL_ID])
      assert.deepStrictEqual(pendingPage.applications, [])

      const pendingApplication = yield* repairProposals.apply({
        workspaceId: WORKSPACE_ID,
        proposalId: REPAIR_PROPOSAL_ID,
        actor: { _tag: "human", personId: OWNER_PERSON_ID },
        sessionId: OWNER_SESSION_ID
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(pendingApplication))
      if (Result.isFailure(pendingApplication)) {
        assert.instanceOf(pendingApplication.failure, ApplicationInvalidRequest)
      }

      const selfReview = yield* repairProposals.review({
        workspaceId: WORKSPACE_ID,
        proposalId: REPAIR_PROPOSAL_ID,
        request: {
          reviewId: REPAIR_REVIEW_ID,
          decision: "approved",
          rationale: "The candidate evidence is sufficient."
        },
        actor: { _tag: "human", personId: OWNER_PERSON_ID },
        sessionId: OWNER_SESSION_ID
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(selfReview))
      if (Result.isFailure(selfReview)) assert.instanceOf(selfReview.failure, ApplicationConflict)

      const approved = yield* repairProposals.review({
        workspaceId: WORKSPACE_ID,
        proposalId: REPAIR_PROPOSAL_ID,
        request: {
          reviewId: REPAIR_REVIEW_ID,
          decision: "approved",
          rationale: "The candidate evidence is sufficient."
        },
        actor: { _tag: "human", personId: APPROVER_PERSON_ID },
        sessionId: APPROVER_SESSION_ID
      })
      assert.strictEqual(approved.status, "approved")
      assert.strictEqual(approved.review?.origin.sessionId, APPROVER_SESSION_ID)
      assert.deepStrictEqual(
        yield* repairProposals.get({ workspaceId: WORKSPACE_ID, proposalId: REPAIR_PROPOSAL_ID }),
        approved
      )

      const replayedReview = yield* repairProposals.review({
        workspaceId: WORKSPACE_ID,
        proposalId: REPAIR_PROPOSAL_ID,
        request: {
          reviewId: REPAIR_REVIEW_ID,
          decision: "approved",
          rationale: "The candidate evidence is sufficient."
        },
        actor: { _tag: "human", personId: APPROVER_PERSON_ID },
        sessionId: APPROVER_SESSION_ID
      })
      assert.deepStrictEqual(replayedReview, approved)

      const changedReview = yield* repairProposals.review({
        workspaceId: WORKSPACE_ID,
        proposalId: REPAIR_PROPOSAL_ID,
        request: {
          reviewId: OTHER_REPAIR_REVIEW_ID,
          decision: "rejected",
          rationale: "Use a different relationship."
        },
        actor: { _tag: "human", personId: APPROVER_PERSON_ID },
        sessionId: APPROVER_SESSION_ID
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(changedReview))
      if (Result.isFailure(changedReview)) assert.instanceOf(changedReview.failure, ApplicationConflict)

      const approvedPage = yield* repairProposals.list({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        environmentId: null,
        status: "approved"
      })
      assert.deepStrictEqual(approvedPage.proposals, [approved])

      yield* repairProposals.create({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        relationshipId: STALE_APPLY_RELATIONSHIP_ID,
        request: {
          proposalId: STALE_APPLY_PROPOSAL_ID,
          environmentId: null,
          expectedRevision: Schema.decodeSync(LedgerRevision)(2),
          disposition: "verify",
          rationale: "Verify the second inferred link."
        },
        actor: { _tag: "human", personId: OWNER_PERSON_ID },
        sessionId: OWNER_SESSION_ID
      })
      yield* repairProposals.review({
        workspaceId: WORKSPACE_ID,
        proposalId: STALE_APPLY_PROPOSAL_ID,
        request: {
          reviewId: STALE_APPLY_REVIEW_ID,
          decision: "approved",
          rationale: "The second link is ready."
        },
        actor: { _tag: "human", personId: APPROVER_PERSON_ID },
        sessionId: APPROVER_SESSION_ID
      })
      yield* persistence.deliveryGraph.write(WORKSPACE_ID, {
        entityProjections: [],
        nodes: [],
        evidenceItems: [],
        evidenceClaims: [],
        relationships: [{
          ...staleFirstRevision,
          revision: 3,
          supersedesRevision: 2,
          lifecycle: { _tag: "proposed", effectiveAt: "2026-07-14T10:10:00.000Z" },
          recordedAt: "2026-07-14T10:10:00.000Z"
        }]
      })
      const staleHistory = yield* inspection.relationshipHistory({
        workspaceId: WORKSPACE_ID,
        relationshipId: STALE_APPLY_RELATIONSHIP_ID
      })
      const staleApplication = yield* repairProposals.apply({
        workspaceId: WORKSPACE_ID,
        proposalId: STALE_APPLY_PROPOSAL_ID,
        actor: { _tag: "human", personId: OWNER_PERSON_ID },
        sessionId: OWNER_SESSION_ID
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(staleApplication))
      if (Result.isFailure(staleApplication)) {
        assert.instanceOf(staleApplication.failure, ApplicationConflict)
      }
      assert.isNull(
        yield* persistence.relationshipRepairProposals.application({
          workspaceId: WORKSPACE_ID,
          proposalId: STALE_APPLY_PROPOSAL_ID
        })
      )
      assert.deepStrictEqual(
        yield* inspection.relationshipHistory({
          workspaceId: WORKSPACE_ID,
          relationshipId: STALE_APPLY_RELATIONSHIP_ID
        }),
        staleHistory
      )

      yield* TestClock.setTime(epochMillis(BACKDATED_APPLY_AT))
      const backdatedApplication = yield* repairProposals.apply({
        workspaceId: WORKSPACE_ID,
        proposalId: REPAIR_PROPOSAL_ID,
        actor: { _tag: "human", personId: OWNER_PERSON_ID },
        sessionId: OWNER_SESSION_ID
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(backdatedApplication))
      if (Result.isFailure(backdatedApplication)) {
        assert.instanceOf(backdatedApplication.failure, ApplicationServiceUnavailable)
      }
      yield* TestClock.setTime(epochMillis(SNAPSHOT_AT))

      const unauthorizedApplication = yield* repairProposals.apply({
        workspaceId: WORKSPACE_ID,
        proposalId: REPAIR_PROPOSAL_ID,
        actor: { _tag: "human", personId: APPROVER_PERSON_ID },
        sessionId: APPROVER_SESSION_ID
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(unauthorizedApplication))
      if (Result.isFailure(unauthorizedApplication)) {
        assert.instanceOf(unauthorizedApplication.failure, ApplicationServiceUnavailable)
      }
      assert.deepStrictEqual(
        (yield* inspection.relationshipHistory({
          workspaceId: WORKSPACE_ID,
          relationshipId: RELATIONSHIP_ID
        })).revisions.map(({ revision }) => revision),
        [2, 1]
      )
      assert.isNull(
        yield* persistence.relationshipRepairProposals.application({
          workspaceId: WORKSPACE_ID,
          proposalId: REPAIR_PROPOSAL_ID
        })
      )

      const [applied, concurrentReplay] = yield* Effect.all([
        repairProposals.apply({
          workspaceId: WORKSPACE_ID,
          proposalId: REPAIR_PROPOSAL_ID,
          actor: { _tag: "human", personId: OWNER_PERSON_ID },
          sessionId: OWNER_SESSION_ID
        }),
        repairProposals.apply({
          workspaceId: WORKSPACE_ID,
          proposalId: REPAIR_PROPOSAL_ID,
          actor: { _tag: "human", personId: OWNER_PERSON_ID },
          sessionId: OWNER_SESSION_ID
        })
      ], { concurrency: 2 })
      assert.deepStrictEqual(concurrentReplay, applied)
      assert.strictEqual(applied.application.appliedRevision, 3)
      assert.strictEqual(applied.application.origin.sessionId, OWNER_SESSION_ID)
      assert.strictEqual(applied.relationship.revision, 3)
      assert.strictEqual(applied.relationship.supersedesRevision, 2)
      assert.strictEqual(applied.relationship.lifecycle._tag, "verified")
      assert.deepStrictEqual(applied.relationship.recordedBy, {
        _tag: "human",
        personId: OWNER_PERSON_ID
      })
      const appliedPage = yield* repairProposals.list({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        environmentId: null,
        status: "approved"
      })
      assert.deepStrictEqual(appliedPage.applications, [applied.application])

      yield* persistence.pluginConnections.create(OTHER_WORKSPACE_ID, {
        pluginConnectionId: PLUGIN_ID,
        providerId: "jira",
        displayName: PluginConnectionDisplayName.make("Other Jira"),
        isEnabled: true,
        createdAt: T0
      })
      yield* persistence.people.createPerson(
        OTHER_WORKSPACE_ID,
        Schema.decodeSync(Person)({
          personId: OWNER_PERSON_ID,
          displayName: "Other Release Owner",
          avatar: { _tag: "initials", text: "OO" },
          isActive: true,
          sourceIdentities: []
        }),
        T0
      )
      yield* persistence.people.createPerson(
        OTHER_WORKSPACE_ID,
        Schema.decodeSync(Person)({
          personId: APPROVER_PERSON_ID,
          displayName: "Other Release Approver",
          avatar: { _tag: "initials", text: "OA" },
          isActive: true,
          sourceIdentities: []
        }),
        T0
      )
      yield* database.sql`INSERT INTO sessions (
        workspace_id, session_id, token_hash, csrf_hash, actor_kind, person_id,
        agent_id, permission, created_at, last_seen_at, idle_expires_at,
        absolute_expires_at, revoked_at
      ) VALUES
        (${OTHER_WORKSPACE_ID}, ${OWNER_SESSION_ID}, ${"56".repeat(32)}, ${"78".repeat(32)},
          'human', ${OWNER_PERSON_ID}, NULL, 'workspace-owner',
          '2026-07-14T10:00:00.000Z', '2026-07-14T10:01:00.000Z',
          '2026-07-31T00:00:00.000Z', '2026-08-31T00:00:00.000Z', NULL),
        (${OTHER_WORKSPACE_ID}, ${APPROVER_SESSION_ID}, ${"9a".repeat(32)}, ${"bc".repeat(32)},
          'human', ${APPROVER_PERSON_ID}, NULL, 'workspace-approver',
          '2026-07-14T10:00:00.000Z', '2026-07-14T10:01:00.000Z',
          '2026-07-31T00:00:00.000Z', '2026-08-31T00:00:00.000Z', NULL)`
      yield* persistence.releases.create(
        OTHER_WORKSPACE_ID,
        Schema.decodeSync(Release)({
          ...Schema.encodeSync(Release)(release),
          workspaceId: OTHER_WORKSPACE_ID
        })
      )
      yield* persistence.deliveryGraph.write(OTHER_WORKSPACE_ID, {
        entityProjections: [],
        nodes: [
          {
            workspaceId: OTHER_WORKSPACE_ID,
            nodeId: releaseNodeId,
            endpointKind: "release",
            resolution: { _tag: "resolved", target: { _tag: "release", releaseId: RELEASE_ID } },
            createdAt: "2026-07-14T10:00:00.000Z"
          },
          {
            workspaceId: OTHER_WORKSPACE_ID,
            nodeId: issueNodeId,
            endpointKind: "issue",
            resolution: {
              _tag: "missing",
              expectedKind: "entity",
              expectedEntityKind: "issue",
              missingKey: "other-release:missing-issue"
            },
            createdAt: "2026-07-14T10:00:00.000Z"
          }
        ],
        evidenceItems: [],
        evidenceClaims: [],
        relationships: [{ ...firstRevision, workspaceId: OTHER_WORKSPACE_ID }]
      })
      yield* repairProposals.create({
        workspaceId: OTHER_WORKSPACE_ID,
        releaseId: RELEASE_ID,
        relationshipId: RELATIONSHIP_ID,
        request: {
          proposalId: REPAIR_PROPOSAL_ID,
          environmentId: null,
          expectedRevision: RELATIONSHIP_REVISION,
          disposition: "verify",
          rationale: "Verify the colliding workspace relationship."
        },
        actor: { _tag: "human", personId: OWNER_PERSON_ID },
        sessionId: OWNER_SESSION_ID
      })
      yield* repairProposals.review({
        workspaceId: OTHER_WORKSPACE_ID,
        proposalId: REPAIR_PROPOSAL_ID,
        request: {
          reviewId: REPAIR_REVIEW_ID,
          decision: "approved",
          rationale: "The colliding workspace evidence is sufficient."
        },
        actor: { _tag: "human", personId: APPROVER_PERSON_ID },
        sessionId: APPROVER_SESSION_ID
      })
      const otherWorkspaceApplication = yield* repairProposals.apply({
        workspaceId: OTHER_WORKSPACE_ID,
        proposalId: REPAIR_PROPOSAL_ID,
        actor: { _tag: "human", personId: OWNER_PERSON_ID },
        sessionId: OWNER_SESSION_ID
      })
      const workspacePages = yield* Effect.all([
        repairProposals.list({
          workspaceId: WORKSPACE_ID,
          releaseId: RELEASE_ID,
          environmentId: null,
          status: "approved"
        }),
        repairProposals.list({
          workspaceId: OTHER_WORKSPACE_ID,
          releaseId: RELEASE_ID,
          environmentId: null,
          status: "approved"
        })
      ], { concurrency: 1 })
      assert.deepStrictEqual(workspacePages[0]?.applications, [applied.application])
      assert.deepStrictEqual(workspacePages[1]?.applications, [otherWorkspaceApplication.application])

      const isolatedApplicationPages = yield* Effect.all([
        repairProposals.list({
          workspaceId: WORKSPACE_ID,
          releaseId: RELEASE_ID,
          environmentId: null,
          status: "pending"
        }),
        repairProposals.list({
          workspaceId: WORKSPACE_ID,
          releaseId: RELEASE_ID,
          environmentId: ENVIRONMENT_ID,
          status: null
        }),
        repairProposals.list({
          workspaceId: WORKSPACE_ID,
          releaseId: OTHER_RELEASE_ID,
          environmentId: null,
          status: null
        })
      ], { concurrency: 1 })
      for (const page of isolatedApplicationPages) assert.deepStrictEqual(page.applications, [])
      const applicationPageRelationships = fillerRelationships.slice(0, APPLICATION_PAGE_FILLER_COUNT).map(
        (relationship) => ({
          ...relationship,
          revision: 2,
          supersedesRevision: 1,
          lifecycle: {
            _tag: "missing",
            effectiveAt: APPLICATION_PAGE_PROPOSED_AT_TEXT,
            reason: "This relationship exists only to exercise the bounded proposal page."
          },
          recordedAt: APPLICATION_PAGE_PROPOSED_AT_TEXT
        })
      )
      yield* persistence.deliveryGraph.write(WORKSPACE_ID, {
        entityProjections: [],
        nodes: [],
        evidenceItems: [],
        evidenceClaims: [],
        relationships: applicationPageRelationships
      })
      yield* Effect.forEach(
        applicationPageRelationships,
        (relationship, index) =>
          persistence.relationshipRepairProposals.create({
            workspaceId: WORKSPACE_ID,
            proposalId: Schema.decodeSync(RelationshipRepairProposalId)(
              `01890f6f-6d6a-7cc0-98d2-${String(520_000_000_000 + index).padStart(12, "0")}`
            ),
            releaseId: RELEASE_ID,
            environmentId: null,
            relationshipId: relationship.relationshipId,
            expectedRevision: LedgerRevision.make(2),
            disposition: "link",
            rationale: "Link the bounded-page fixture relationship.",
            origin: {
              actor: { _tag: "human", personId: OWNER_PERSON_ID },
              sessionId: OWNER_SESSION_ID
            },
            proposedAt: APPLICATION_PAGE_PROPOSED_AT
          }),
        { concurrency: 1, discard: true }
      )
      const inPageProposalId = Schema.decodeSync(RelationshipRepairProposalId)(
        `01890f6f-6d6a-7cc0-98d2-${String(520_000_000_000 + APPLICATION_PAGE_FILLER_COUNT - 1).padStart(12, "0")}`
      )
      yield* TestClock.setTime(epochMillis(APPLICATION_PAGE_APPLIED_AT))
      yield* repairProposals.review({
        workspaceId: WORKSPACE_ID,
        proposalId: inPageProposalId,
        request: {
          reviewId: APPLICATION_PAGE_REVIEW_ID,
          decision: "approved",
          rationale: "The in-page fixture relationship is ready."
        },
        actor: { _tag: "human", personId: APPROVER_PERSON_ID },
        sessionId: APPROVER_SESSION_ID
      })
      const inPageApplication = yield* repairProposals.apply({
        workspaceId: WORKSPACE_ID,
        proposalId: inPageProposalId,
        actor: { _tag: "human", personId: OWNER_PERSON_ID },
        sessionId: OWNER_SESSION_ID
      })
      const boundedPage = yield* repairProposals.list({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        environmentId: null,
        status: null
      })
      assert.lengthOf(boundedPage.proposals, 128)
      assert.isTrue(boundedPage.truncated)
      assert.isFalse(boundedPage.proposals.some(({ proposalId }) => proposalId === REPAIR_PROPOSAL_ID))
      assert.deepStrictEqual(boundedPage.applications, [inPageApplication.application])
      assert.deepStrictEqual(
        yield* database.sql`SELECT proposal_id AS proposalId, relationship_id AS relationshipId,
          applied_revision AS appliedRevision
        FROM relationship_repair_applications
        WHERE workspace_id = ${WORKSPACE_ID} AND proposal_id = ${REPAIR_PROPOSAL_ID}`,
        [{
          proposalId: REPAIR_PROPOSAL_ID,
          relationshipId: RELATIONSHIP_ID,
          appliedRevision: 3
        }]
      )
      assert.isTrue(Result.isFailure(
        yield* database.sql`UPDATE relationship_repair_applications
          SET applied_revision = 2
          WHERE workspace_id = ${WORKSPACE_ID} AND proposal_id = ${REPAIR_PROPOSAL_ID}`.pipe(Effect.result)
      ))
      const historyAfterApply = yield* inspection.relationshipHistory({
        workspaceId: WORKSPACE_ID,
        relationshipId: RELATIONSHIP_ID
      })
      assert.deepStrictEqual(historyAfterApply.revisions.map(({ revision }) => revision), [3, 2, 1])

      const staleProposal = yield* repairProposals.create({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        relationshipId: RELATIONSHIP_ID,
        request: {
          proposalId: OTHER_REPAIR_PROPOSAL_ID,
          environmentId: null,
          expectedRevision: RELATIONSHIP_REVISION,
          disposition: "link",
          rationale: "This revision is stale."
        },
        actor: { _tag: "human", personId: OWNER_PERSON_ID },
        sessionId: OWNER_SESSION_ID
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(staleProposal))
      if (Result.isFailure(staleProposal)) assert.instanceOf(staleProposal.failure, ApplicationConflict)
      assert.deepStrictEqual(
        yield* inspection.relationshipHistory({ workspaceId: WORKSPACE_ID, relationshipId: RELATIONSHIP_ID }),
        historyAfterApply
      )
    })))

  it.effect("projects plugin facts, redacts secrets, and invalidates only after successful configuration CAS", () =>
    withApplication(Effect.gen(function*() {
      yield* setup
      const invalidations = yield* Ref.make<
        Array<{ readonly pluginConnectionId: PluginConnectionId; readonly workspaceId: WorkspaceId }>
      >([])
      const pluginConnections: PluginConnectionMapV1 = {
        contextEffect: () => Effect.die("configuration patch must not acquire a provider runtime"),
        invalidate: (scope) => Ref.update(invalidations, (scopes) => [...scopes, scope])
      }
      const administration = yield* makePluginAdministrationWithConnections(pluginConnections)
      const listed = yield* administration.list(WORKSPACE_ID)
      assert.lengthOf(listed, 2)
      assert.strictEqual(listed[0]?.health?._tag, "healthy")
      assert.strictEqual(listed[1]?.health?._tag, "disabled")

      const metadata = yield* administration.configurationMetadata({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PLUGIN_ID
      })
      assert.strictEqual(metadata.pluginId, "dev.knpkv.jira")
      assert.deepStrictEqual(metadata.adapterVersion, { major: 2, minor: 1, patch: 0 })

      const empty = yield* administration.configuration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PLUGIN_ID
      })
      assert.deepStrictEqual(empty.values, [{
        _tag: "secret-reference",
        key: PluginConfigurationKey.make("token"),
        state: "missing"
      }])

      const missingKeep = yield* administration.patchConfiguration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PLUGIN_ID,
        patch: {
          expectedRevision: 0,
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("site"), value: "knpkv" },
            { _tag: "select", key: PluginConfigurationKey.make("project"), value: "PAY" },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("token"),
              operation: { _tag: "keep" }
            }
          ]
        }
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(missingKeep))
      if (Result.isFailure(missingKeep)) {
        assert.instanceOf(missingKeep.failure, ApplicationInvalidRequest)
      }
      assert.lengthOf(yield* Ref.get(invalidations), 0)

      const nonexistentReference = OpaqueSecretReference.make(`secret_${"a".repeat(64)}`)
      const missingSecret = yield* administration.patchConfiguration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PLUGIN_ID,
        patch: {
          expectedRevision: 0,
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("site"), value: "knpkv" },
            { _tag: "select", key: PluginConfigurationKey.make("project"), value: "PAY" },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("token"),
              operation: { _tag: "replace", reference: nonexistentReference }
            }
          ]
        }
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(missingSecret))
      if (Result.isFailure(missingSecret)) {
        assert.instanceOf(missingSecret.failure, ApplicationInvalidRequest)
      }
      assert.lengthOf(yield* Ref.get(invalidations), 0)

      const secrets = yield* SecretStore
      const storedSecretReference = yield* secrets.create(new Uint8Array([115, 101, 99, 114, 101, 116]))
      const secretReference = OpaqueSecretReference.make(storedSecretReference)
      const configured = yield* administration.patchConfiguration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PLUGIN_ID,
        patch: {
          expectedRevision: 0,
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("site"), value: "knpkv" },
            { _tag: "select", key: PluginConfigurationKey.make("project"), value: "PAY" },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("token"),
              operation: { _tag: "replace", reference: secretReference }
            }
          ]
        }
      })
      assert.strictEqual(configured.revision, 1)
      assert.deepStrictEqual(configured.values[2], {
        _tag: "secret-reference",
        key: PluginConfigurationKey.make("token"),
        state: "configured"
      })
      assert.notInclude(JSON.stringify(configured), secretReference)
      assert.deepStrictEqual(yield* Ref.get(invalidations), [{
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PLUGIN_ID
      }])

      const kept = yield* administration.patchConfiguration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PLUGIN_ID,
        patch: {
          expectedRevision: 1,
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("site"), value: "knpkv-next" },
            { _tag: "select", key: PluginConfigurationKey.make("project"), value: "PAY" },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("token"),
              operation: { _tag: "keep" }
            }
          ]
        }
      })
      assert.strictEqual(kept.revision, 2)
      assert.deepStrictEqual(kept.values[2], {
        _tag: "secret-reference",
        key: PluginConfigurationKey.make("token"),
        state: "configured"
      })
      assert.notInclude(JSON.stringify(kept), secretReference)
      assert.lengthOf(yield* Ref.get(invalidations), 2)

      const stale = yield* administration.patchConfiguration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PLUGIN_ID,
        patch: { expectedRevision: 0, values: [] }
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(stale))
      if (Result.isFailure(stale)) assert.instanceOf(stale.failure, ApplicationInvalidRequest)
      assert.lengthOf(yield* Ref.get(invalidations), 2)

      const requiredSecretClear = yield* administration.patchConfiguration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PLUGIN_ID,
        patch: {
          expectedRevision: 2,
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("site"), value: "knpkv" },
            { _tag: "select", key: PluginConfigurationKey.make("project"), value: "PAY" },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("token"),
              operation: { _tag: "clear" }
            }
          ]
        }
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(requiredSecretClear))
      if (Result.isFailure(requiredSecretClear)) {
        assert.instanceOf(requiredSecretClear.failure, ApplicationInvalidRequest)
      }
      assert.lengthOf(yield* Ref.get(invalidations), 2)

      const conflict = yield* administration.patchConfiguration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PLUGIN_ID,
        patch: {
          expectedRevision: 1,
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("site"), value: "knpkv" },
            { _tag: "select", key: PluginConfigurationKey.make("project"), value: "PAY" },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("token"),
              operation: { _tag: "keep" }
            }
          ]
        }
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(conflict))
      if (Result.isFailure(conflict)) assert.instanceOf(conflict.failure, ApplicationConflict)
      assert.lengthOf(yield* Ref.get(invalidations), 2)

      const draftMetadata = yield* administration.configurationMetadata({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: UNREADY_PLUGIN_ID
      })
      assert.strictEqual(draftMetadata.pluginId, "dev.knpkv.jira.read")
      assert.isTrue(
        draftMetadata.configurationFields.some((field) => field._tag === "secret-reference" && field.key === "apiToken")
      )

      yield* secrets.remove(storedSecretReference)
      const externallyRemoved = yield* administration.configuration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PLUGIN_ID
      })
      assert.strictEqual(externallyRemoved.values[2]?._tag, "secret-reference")
      assert.strictEqual(
        externallyRemoved.values[2]?._tag === "secret-reference"
          ? externallyRemoved.values[2].state
          : null,
        "missing"
      )
      const keepMissing = yield* administration.patchConfiguration({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PLUGIN_ID,
        patch: {
          expectedRevision: 2,
          values: [
            { _tag: "text", key: PluginConfigurationKey.make("site"), value: "knpkv-next" },
            { _tag: "select", key: PluginConfigurationKey.make("project"), value: "PAY" },
            {
              _tag: "secret-reference",
              key: PluginConfigurationKey.make("token"),
              operation: { _tag: "keep" }
            }
          ]
        }
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(keepMissing))
      if (Result.isFailure(keepMissing)) {
        assert.instanceOf(keepMissing.failure, ApplicationInvalidRequest)
      }
      assert.lengthOf(yield* Ref.get(invalidations), 2)
    })))

  it.effect("classifies retrieved people as users and AWS principals as accounts", () =>
    withApplication(Effect.gen(function*() {
      yield* setup
      const persistence = yield* Persistence
      yield* persistence.pluginConnections.create(WORKSPACE_ID, {
        pluginConnectionId: CONFLUENCE_PLUGIN_ID,
        providerId: "confluence",
        displayName: PluginConnectionDisplayName.make("Payments Confluence"),
        isEnabled: true,
        createdAt: T0
      })
      yield* persistence.pluginRuntime.acceptPluginDescriptor(
        WORKSPACE_ID,
        CONFLUENCE_PLUGIN_ID,
        "confluence",
        descriptor,
        0,
        T0
      )
      yield* persistence.pluginConnections.create(WORKSPACE_ID, {
        pluginConnectionId: CODEPIPELINE_PLUGIN_ID,
        providerId: "codepipeline",
        displayName: PluginConnectionDisplayName.make("Payments CodePipeline"),
        isEnabled: true,
        createdAt: T0
      })
      yield* persistence.pluginRuntime.acceptPluginDescriptor(
        WORKSPACE_ID,
        CODEPIPELINE_PLUGIN_ID,
        "codepipeline",
        descriptor,
        0,
        T0
      )
      yield* persistence.pluginConfigurations.update(WORKSPACE_ID, CODEPIPELINE_PLUGIN_ID, [], 0, T0)
      const connection: PluginConnectionV1 = {
        descriptor: negotiatedDescriptor,
        discover: Effect.succeed({
          account: { providerImmutableId: "atlassian-account-123", displayName: "Avery Bell" },
          workspace: { providerImmutableId: "site-456", displayName: "Payments Jira" },
          resource: null,
          endpoints: [],
          discoveredAt: T0
        }),
        health: Effect.succeed({ _tag: "healthy", checkedAt: T0 }),
        sync: () => Stream.die("not used"),
        readEntity: () => Effect.die("not used"),
        diff: Option.none(),
        proposeAction: () => Effect.die("not used")
      }
      const codePipelineConnection: PluginConnectionV1 = {
        ...connection,
        discover: Effect.succeed({
          account: { providerImmutableId: "123456789012", displayName: "123456789012" },
          workspace: null,
          resource: { providerImmutableId: "eu-central-1:payments", displayName: "Payments pipeline" },
          endpoints: [],
          discoveredAt: T0
        })
      }
      const pluginConnections: PluginConnectionMapV1 = {
        contextEffect: ({ pluginConnectionId, workspaceId }) =>
          workspaceId === WORKSPACE_ID &&
            (pluginConnectionId === PLUGIN_ID ||
              pluginConnectionId === CONFLUENCE_PLUGIN_ID ||
              pluginConnectionId === CODEPIPELINE_PLUGIN_ID)
            ? Effect.succeed(Context.make(
              PluginConnection,
              pluginConnectionId === CODEPIPELINE_PLUGIN_ID ? codePipelineConnection : connection
            ))
            : Effect.die("connection test crossed its requested scope"),
        invalidate: () => Effect.void
      }
      const administration = yield* makePluginAdministrationWithConnections(pluginConnections)
      yield* TestClock.setTime(epochMillis(SNAPSHOT_AT))
      const currentJira = yield* persistence.pluginConnections.get(WORKSPACE_ID, PLUGIN_ID)
      yield* persistence.pluginConnections.updateMetadata(WORKSPACE_ID, PLUGIN_ID, {
        displayName: currentJira.displayName,
        isEnabled: false,
        expectedRevision: currentJira.revision,
        updatedAt: SNAPSHOT_AT
      })
      const setEnabled = administration.setConnectionEnabled
      assert.isDefined(setEnabled)
      yield* setEnabled({ workspaceId: WORKSPACE_ID, pluginConnectionId: PLUGIN_ID, isEnabled: true })
      const result = yield* administration.testConnection({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PLUGIN_ID
      })

      assert.strictEqual(result._tag, "healthy")
      if (result._tag === "healthy") {
        assert.deepStrictEqual(result.identity, {
          kind: "user",
          label: "Atlassian user",
          displayName: "Avery Bell",
          providerImmutableId: "atlassian-account-123"
        })
      }
      assert.strictEqual(
        (yield* administration.list(WORKSPACE_ID)).find(({ pluginConnectionId }) => pluginConnectionId === PLUGIN_ID)
          ?.health?._tag,
        "healthy"
      )

      const confluenceResult = yield* administration.testConnection({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: CONFLUENCE_PLUGIN_ID
      })
      assert.strictEqual(confluenceResult._tag, "healthy")
      if (confluenceResult._tag === "healthy") {
        assert.deepStrictEqual(confluenceResult.identity, {
          kind: "user",
          label: "Atlassian user",
          displayName: "Avery Bell",
          providerImmutableId: "atlassian-account-123"
        })
      }

      const codePipelineResult = yield* administration.testConnection({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: CODEPIPELINE_PLUGIN_ID
      })
      assert.strictEqual(codePipelineResult._tag, "healthy")
      if (codePipelineResult._tag === "healthy") {
        assert.deepStrictEqual(codePipelineResult.identity, {
          kind: "account",
          label: "AWS account",
          displayName: "123456789012",
          providerImmutableId: "123456789012"
        })
      }
      const boundCodePipeline = (yield* administration.list(WORKSPACE_ID)).find(
        ({ pluginConnectionId }) => pluginConnectionId === CODEPIPELINE_PLUGIN_ID
      )
      assert.isNotNull(boundCodePipeline?.providerAccountId)
      assert.isNotNull(boundCodePipeline?.followedResourceId)
    })))

  it.effect("keeps disabled connection tests provider-inert", () =>
    withApplication(Effect.gen(function*() {
      yield* setup
      const acquisitions = yield* Ref.make(0)
      const pluginConnections: PluginConnectionMapV1 = {
        contextEffect: () =>
          Ref.update(acquisitions, (count) => count + 1).pipe(
            Effect.andThen(Effect.die("disabled connection acquired a provider runtime"))
          ),
        invalidate: () => Effect.void
      }
      const administration = yield* makePluginAdministrationWithConnections(pluginConnections)
      const result = yield* administration.testConnection({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: UNREADY_PLUGIN_ID
      })

      assert.strictEqual(result._tag, "failed")
      assert.strictEqual(result._tag === "failed" ? result.safeMessage : null, "This connection is disabled.")
      assert.strictEqual(yield* Ref.get(acquisitions), 0)
      const persistence = yield* Persistence
      const events = yield* persistence.events.pageAfter(WORKSPACE_ID, EventCursor.make(0), 128)
      assert.strictEqual(events._tag, "page")
      if (events._tag === "page") assert.lengthOf(events.events, 0)
    })))

  it.effect("refreshes a stale cached runtime before binding initial ownership", () =>
    withApplication(Effect.gen(function*() {
      const persistence = yield* setup
      yield* persistence.pluginConnections.create(WORKSPACE_ID, {
        pluginConnectionId: CODEPIPELINE_PLUGIN_ID,
        providerId: "codepipeline",
        displayName: PluginConnectionDisplayName.make("Cached CodePipeline"),
        isEnabled: true,
        createdAt: T0
      })
      yield* persistence.pluginRuntime.acceptPluginDescriptor(
        WORKSPACE_ID,
        CODEPIPELINE_PLUGIN_ID,
        "codepipeline",
        descriptor,
        0,
        T0
      )
      const runtime = (
        accountId: string,
        resourceId: string
      ): PluginConnectionV1 => ({
        descriptor: negotiatedDescriptor,
        discover: Effect.succeed({
          account: { providerImmutableId: accountId, displayName: accountId },
          workspace: null,
          resource: { providerImmutableId: resourceId, displayName: "Payments pipeline" },
          endpoints: [],
          discoveredAt: T0
        }),
        health: Effect.succeed({ _tag: "healthy", checkedAt: T0 }),
        sync: () => Stream.die("not used"),
        readEntity: () => Effect.die("not used"),
        diff: Option.none(),
        proposeAction: () => Effect.die("not used")
      })
      const staleRuntime = runtime("111111111111", "eu-central-1:stale")
      const currentRuntime = runtime("123456789012", "eu-central-1:payments")
      const cachedRuntime = yield* Ref.make(staleRuntime)
      const invalidations = yield* Ref.make(0)

      // The configuration commit has completed, but its cache invalidation has not.
      const committedConfiguration = yield* persistence.pluginConfigurations.update(
        WORKSPACE_ID,
        CODEPIPELINE_PLUGIN_ID,
        [],
        0,
        SNAPSHOT_AT
      )
      assert.strictEqual(committedConfiguration.revision, 1)
      const administration = yield* makePluginAdministrationWithConnections({
        contextEffect: () =>
          Ref.get(cachedRuntime).pipe(
            Effect.map((connection) => Context.make(PluginConnection, connection))
          ),
        invalidate: ({ pluginConnectionId, workspaceId }) =>
          workspaceId === WORKSPACE_ID && pluginConnectionId === CODEPIPELINE_PLUGIN_ID
            ? Ref.set(cachedRuntime, currentRuntime).pipe(
              Effect.andThen(Ref.update(invalidations, (count) => count + 1))
            )
            : Effect.die("connection test invalidated the wrong runtime")
      })

      yield* TestClock.setTime(epochMillis(SNAPSHOT_AT))
      const result = yield* administration.testConnection({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: CODEPIPELINE_PLUGIN_ID
      })

      assert.strictEqual(result._tag, "healthy")
      if (result._tag === "healthy") {
        assert.strictEqual(result.identity.providerImmutableId, "123456789012")
      }
      assert.strictEqual(yield* Ref.get(invalidations), 1)
      const accounts = yield* persistence.providerAccounts.list(WORKSPACE_ID)
      assert.deepStrictEqual(accounts.map(({ vendorAccountId }) => vendorAccountId), ["123456789012"])
      const account = accounts[0]
      if (account === undefined) return assert.fail("current runtime account was not materialized")
      const resources = yield* persistence.providerAccounts.listResources(WORKSPACE_ID, account.providerAccountId)
      assert.deepStrictEqual(resources.map(({ vendorResourceId }) => vendorResourceId), ["eu-central-1:payments"])
    })))

  it.effect("does not bind discovery observed before a concurrent configuration revision", () =>
    withApplication(Effect.gen(function*() {
      const persistence = yield* setup
      yield* persistence.pluginConnections.create(WORKSPACE_ID, {
        pluginConnectionId: CODEPIPELINE_PLUGIN_ID,
        providerId: "codepipeline",
        displayName: PluginConnectionDisplayName.make("Racing CodePipeline"),
        isEnabled: true,
        createdAt: T0
      })
      yield* persistence.pluginRuntime.acceptPluginDescriptor(
        WORKSPACE_ID,
        CODEPIPELINE_PLUGIN_ID,
        "codepipeline",
        descriptor,
        0,
        T0
      )
      yield* persistence.pluginConfigurations.update(WORKSPACE_ID, CODEPIPELINE_PLUGIN_ID, [], 0, T0)
      const discoveryEntered = yield* Deferred.make<void>()
      const releaseDiscovery = yield* Deferred.make<void>()
      const connection: PluginConnectionV1 = {
        descriptor: negotiatedDescriptor,
        discover: Deferred.succeed(discoveryEntered, undefined).pipe(
          Effect.andThen(Deferred.await(releaseDiscovery)),
          Effect.as({
            account: { providerImmutableId: "123456789012", displayName: "123456789012" },
            workspace: null,
            resource: { providerImmutableId: "eu-central-1:payments", displayName: "Payments pipeline" },
            endpoints: [],
            discoveredAt: T0
          })
        ),
        health: Effect.succeed({ _tag: "healthy", checkedAt: T0 }),
        sync: () => Stream.die("not used"),
        readEntity: () => Effect.die("not used"),
        diff: Option.none(),
        proposeAction: () => Effect.die("not used")
      }
      const administration = yield* makePluginAdministrationWithConnections({
        contextEffect: () => Effect.succeed(Context.make(PluginConnection, connection)),
        invalidate: () => Effect.void
      })
      const testFiber = yield* administration.testConnection({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: CODEPIPELINE_PLUGIN_ID
      }).pipe(Effect.forkChild({ startImmediately: true }))
      yield* Deferred.await(discoveryEntered)
      yield* persistence.pluginConfigurations.update(WORKSPACE_ID, CODEPIPELINE_PLUGIN_ID, [], 1, SNAPSHOT_AT)
      yield* Deferred.succeed(releaseDiscovery, undefined)

      const outcome = yield* Fiber.join(testFiber).pipe(Effect.result)
      assert.isTrue(Result.isFailure(outcome))
      if (Result.isFailure(outcome)) assert.instanceOf(outcome.failure, ApplicationServiceUnavailable)
      const stored = yield* persistence.pluginConnections.get(WORKSPACE_ID, CODEPIPELINE_PLUGIN_ID)
      assert.isNull(stored.providerAccountId)
      assert.isNull(stored.followedResourceId)
    })))

  it.effect("persists manual connection health and wakes live portfolio readers", () =>
    withApplication(
      Effect.gen(function*() {
        const persistence = yield* setup
        const connection: PluginConnectionV1 = {
          descriptor: negotiatedDescriptor,
          discover: Effect.succeed({
            account: { providerImmutableId: "user-123", displayName: "Avery Bell" },
            workspace: { providerImmutableId: "site-456", displayName: "Payments Jira" },
            resource: null,
            endpoints: [],
            discoveredAt: T0
          }),
          health: Effect.succeed({ _tag: "healthy", checkedAt: T0 }),
          sync: () => Stream.die("not used"),
          readEntity: () => Effect.die("not used"),
          diff: Option.none(),
          proposeAction: () => Effect.die("not used")
        }
        const administration = yield* makePluginAdministrationWithConnections({
          contextEffect: () => Effect.succeed(Context.make(PluginConnection, connection)),
          invalidate: () => Effect.void
        })
        const wakeups = yield* DomainEventWakeups
        const wakeStream = yield* wakeups.subscribe(WORKSPACE_ID)
        const wakeFiber = yield* Stream.runHead(wakeStream).pipe(
          Effect.scoped,
          Effect.forkChild({ startImmediately: true })
        )

        const result = yield* administration.testConnection({
          workspaceId: WORKSPACE_ID,
          pluginConnectionId: PLUGIN_ID
        })
        assert.strictEqual(result._tag, "healthy")
        assert.deepStrictEqual(yield* Fiber.join(wakeFiber), Option.some(WORKSPACE_ID))
        assert.strictEqual(
          (yield* administration.health({ workspaceId: WORKSPACE_ID, pluginConnectionId: PLUGIN_ID })).health._tag,
          "healthy"
        )
        const events = yield* persistence.events.pageAfter(WORKSPACE_ID, EventCursor.make(0), 128)
        assert.strictEqual(events._tag, "page")
        if (events._tag === "page") {
          assert.lengthOf(events.events, 1)
          assert.strictEqual(events.events[0]?.payload.reason, "plugin-health")
        }
      }).pipe(Effect.scoped)
    ))

  it.effect("bounds provider-reported health messages for the API response", () =>
    withApplication(Effect.gen(function*() {
      yield* setup
      const connection: PluginConnectionV1 = {
        descriptor: negotiatedDescriptor,
        discover: Effect.die("discovery must not run after unavailable health"),
        health: Effect.succeed({
          _tag: "unavailable",
          checkedAt: T0,
          failureClass: "outage",
          retryAt: null,
          safeMessage: "x".repeat(201)
        }),
        sync: () => Stream.die("not used"),
        readEntity: () => Effect.die("not used"),
        diff: Option.none(),
        proposeAction: () => Effect.die("not used")
      }
      const pluginConnections: PluginConnectionMapV1 = {
        contextEffect: () => Effect.succeed(Context.make(PluginConnection, connection)),
        invalidate: () => Effect.void
      }
      const administration = yield* makePluginAdministrationWithConnections(pluginConnections)
      const result = yield* administration.testConnection({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PLUGIN_ID
      })

      const decoded = Schema.decodeUnknownSync(Schema.toType(PluginConnectionTestResult))(result)
      assert.strictEqual(decoded._tag, "failed")
      assert.strictEqual(decoded._tag === "failed" ? decoded.safeMessage.length : null, 200)
    })))

  it.effect("redacts provider operation details when a connection test fails", () =>
    withApplication(Effect.gen(function*() {
      yield* setup
      const connection: PluginConnectionV1 = {
        descriptor: negotiatedDescriptor,
        discover: Effect.die("discovery must not run after failed health"),
        health: Effect.fail(
          new PluginAuthenticationFailure({
            operation: "Bearer secret-token-never-return"
          })
        ),
        sync: () => Stream.die("not used"),
        readEntity: () => Effect.die("not used"),
        diff: Option.none(),
        proposeAction: () => Effect.die("not used")
      }
      const pluginConnections: PluginConnectionMapV1 = {
        contextEffect: () => Effect.succeed(Context.make(PluginConnection, connection)),
        invalidate: () => Effect.void
      }
      const administration = yield* makePluginAdministrationWithConnections(pluginConnections)
      const result = yield* administration.testConnection({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PLUGIN_ID
      })

      assert.strictEqual(result._tag, "failed")
      assert.strictEqual(result._tag === "failed" ? result.failureClass : null, "authentication")
      assert.strictEqual(
        result._tag === "failed" ? result.safeMessage : null,
        "The provider rejected these credentials."
      )
      assert.notInclude(JSON.stringify(result), "secret-token-never-return")
    })))

  it.effect("caps compact collaborators deterministically while preserving the total count", () =>
    withApplication(Effect.gen(function*() {
      const persistence = yield* setup
      const people = Array.from({ length: 51 }, (_, index) => {
        const displayName = `Person ${index.toString().padStart(2, "0")}`
        const personId = Schema.decodeSync(PersonId)(
          `01890f6f-6d6a-7cc0-98d3-${index.toString(16).padStart(12, "0")}`
        )
        return Schema.decodeSync(Person)({
          personId,
          displayName,
          avatar: { _tag: "initials", text: derivePersonInitials(displayName) },
          isActive: true,
          sourceIdentities: []
        })
      })
      for (const person of people) yield* persistence.people.createPerson(WORKSPACE_ID, person, T0)
      const crowdedRelease = Schema.decodeSync(Schema.toType(Release))({
        ...release,
        roleAssignments: people.map((person, index) => ({
          actor: { _tag: "human", personId: person.personId },
          assignmentId: Schema.decodeSync(RoleAssignmentId)(
            `01890f6f-6d6a-7cc0-98d4-${index.toString(16).padStart(12, "0")}`
          ),
          lifecycle: { _tag: "active", assignedAt: T0 },
          role: "release-owner",
          scope: { _tag: "release", releaseId: RELEASE_ID, workspaceId: WORKSPACE_ID }
        }))
      })
      yield* persistence.releases.create(WORKSPACE_ID, crowdedRelease)

      const portfolio = yield* makePortfolioSnapshots
      const snapshot = yield* portfolio.snapshot(WORKSPACE_ID)
      assert.strictEqual(snapshot.releases[0]?.collaboratorCount, 51)
      assert.lengthOf(snapshot.releases[0]?.collaborators ?? [], 50)
      assert.strictEqual(snapshot.releases[0]?.collaborators[0]?.displayName, "Person 00")
      assert.strictEqual(snapshot.releases[0]?.collaborators[49]?.displayName, "Person 49")
    })))

  it.effect("returns a compact factual portfolio without inventing absent readiness or relationships", () =>
    withApplication(Effect.gen(function*() {
      const persistence = yield* setup
      yield* persistence.releases.create(WORKSPACE_ID, release)
      const portfolio = yield* makePortfolioSnapshots
      const snapshot = yield* portfolio.snapshot(WORKSPACE_ID)

      assert.strictEqual(snapshot.workspaceId, WORKSPACE_ID)
      assert.lengthOf(snapshot.releases, 1)
      assert.strictEqual(snapshot.releases[0]?.lifecycle, "candidate")
      assert.strictEqual(snapshot.releases[0]?.freshness._tag, "missing")
      assert.deepStrictEqual(snapshot.releases[0]?.collaborators, [])
      assert.strictEqual(snapshot.releases[0]?.collaboratorCount, 0)
      assert.isNull(snapshot.releases[0]?.readiness)
      assert.deepStrictEqual(snapshot.releases[0]?.relationships, {
        issues: 0,
        pipelineExecutions: 0,
        pullRequests: 0,
        truncated: false
      })
      assert.strictEqual(snapshot.releases[0]?.sourceRevisionCount, 0)
      assert.lengthOf(snapshot.plugins, 2)
    })))

  it.effect("ages current release freshness at snapshot time without appending a release revision", () =>
    withApplication(Effect.gen(function*() {
      const persistence = yield* setup
      yield* persistence.releases.create(WORKSPACE_ID, currentRelease)
      yield* TestClock.setTime(epochMillis(SNAPSHOT_AT))

      const portfolio = yield* makePortfolioSnapshots
      const snapshot = yield* portfolio.snapshot(WORKSPACE_ID)
      const persisted = yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)

      assert.isTrue(DateTime.Equivalence(snapshot.generatedAt, SNAPSHOT_AT))
      const projectedFreshness = snapshot.releases[0]?.freshness
      if (projectedFreshness?._tag !== "stale") return yield* Effect.die("expected stale projection")
      const evaluatedAt = projectedFreshness.evaluatedAt
      assert.isDefined(evaluatedAt)
      if (evaluatedAt !== undefined) assert.isTrue(DateTime.Equivalence(evaluatedAt, SNAPSHOT_AT))
      assert.strictEqual(persisted.revision, 1)
      assert.strictEqual(persisted.release.freshness._tag, "current")
      if (persisted.release.freshness._tag === "current") {
        assert.isUndefined(persisted.release.freshness.evaluatedAt)
      }
    })))

  descriptorIt.effect(
    "resolves only workspace-owned, bounded safe raster media",
    () =>
      withApplication(Effect.gen(function*() {
        const persistence = yield* setup
        const media = yield* makeMediaReads
        const png = yield* persistence.content.put(WORKSPACE_ID, {
          bytes: new Uint8Array([137, 80, 78, 71]),
          classification: "reproducible-cache",
          mimeType: "image/png",
          createdAt: T0
        })
        const mediaId = OpaqueMediaId.make(`media_${png.metadata.digest}`)
        assert.instanceOf(
          mapPersistenceReadError(new BlobNotFoundError({ digest: png.metadata.digest })),
          ApplicationServiceUnavailable
        )
        const opened = yield* media.read({ workspaceId: WORKSPACE_ID, mediaId })
        assert.strictEqual(opened.contentType, "image/png")
        const chunks = yield* Stream.runCollect(opened.body)
        assert.deepStrictEqual(
          Array.from(chunks[0] ?? []),
          [137, 80, 78, 71]
        )

        const crossWorkspace = yield* media.read({ workspaceId: OTHER_WORKSPACE_ID, mediaId }).pipe(Effect.result)
        assert.isTrue(Result.isFailure(crossWorkspace))
        if (Result.isFailure(crossWorkspace)) {
          assert.instanceOf(crossWorkspace.failure, ApplicationResourceNotFound)
        }

        const text = yield* persistence.content.put(WORKSPACE_ID, {
          bytes: new Uint8Array([60, 115, 118, 103, 62]),
          classification: "reproducible-cache",
          mimeType: "image/svg+xml",
          createdAt: T0
        })
        const unsafeMediaId = OpaqueMediaId.make(`media_${text.metadata.digest}`)
        const unsafe = yield* media.read({ workspaceId: WORKSPACE_ID, mediaId: unsafeMediaId }).pipe(Effect.result)
        assert.isTrue(Result.isFailure(unsafe))
        if (Result.isFailure(unsafe)) assert.instanceOf(unsafe.failure, ApplicationResourceNotFound)

        const oversized = yield* persistence.content.put(WORKSPACE_ID, {
          bytes: new Uint8Array((8 * 1024 * 1024) + 1),
          classification: "reproducible-cache",
          mimeType: "image/png",
          createdAt: T0
        })
        const oversizedMediaId = OpaqueMediaId.make(`media_${oversized.metadata.digest}`)
        const rejectedSize = yield* media.read({
          workspaceId: WORKSPACE_ID,
          mediaId: oversizedMediaId
        }).pipe(Effect.result)
        assert.isTrue(Result.isFailure(rejectedSize))
        if (Result.isFailure(rejectedSize)) {
          assert.instanceOf(rejectedSize.failure, ApplicationResourceNotFound)
        }
      }))
  )
})
