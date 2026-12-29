import * as NodeCrypto from "@effect/platform-node/NodeCrypto"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, describe, it } from "@effect/vitest"
import { Effect, FileSystem, Layer, Result, Schema } from "effect"

import type { PluginHealth } from "../../src/domain/freshness.js"
import { PluginConnectionId, WorkspaceId } from "../../src/domain/identifiers.js"
import { PluginCheckpointV1, PluginSyncPageV1 } from "../../src/domain/plugins/events.js"
import { UtcTimestamp } from "../../src/domain/utcTimestamp.js"
import { Database, databaseLayer } from "../../src/server/persistence/Database.js"
import {
  PersistedRecordError,
  RevisionConflictError,
  SourceIdentityMismatchError
} from "../../src/server/persistence/errors.js"
import { PluginConnectionDisplayName, WorkspaceName } from "../../src/server/persistence/repositories/models.js"
import { PluginConnectionRepository } from "../../src/server/persistence/repositories/pluginConnectionRepository.js"
import { PluginStreamKey } from "../../src/server/persistence/repositories/pluginRuntimeModels.js"
import { PluginRuntimeRepository } from "../../src/server/persistence/repositories/pluginRuntimeRepository.js"
import { QuarantineRepository } from "../../src/server/persistence/repositories/quarantineRepository.js"
import { WorkspaceRepository } from "../../src/server/persistence/repositories/workspaceRepository.js"
import { readStoredDigests } from "./fixtures.js"

const WORKSPACE_ID = Schema.decodeSync(WorkspaceId)("01890f6f-6d6a-7cc0-98d2-000000000021")
const PLUGIN_ID = Schema.decodeSync(PluginConnectionId)("01890f6f-6d6a-7cc0-98d2-000000000022")
const STREAM = Schema.decodeSync(PluginStreamKey)("issues")
const CORRUPT_ZERO_STREAM = Schema.decodeSync(PluginStreamKey)("corrupt-zero")
const T0 = Schema.decodeSync(UtcTimestamp)("2026-07-14T09:00:00.000Z")
const T1 = Schema.decodeSync(UtcTimestamp)("2026-07-14T09:01:00.000Z")
const T2 = Schema.decodeSync(UtcTimestamp)("2026-07-14T09:02:00.000Z")
const HEALTHY_AT_T1: PluginHealth = { _tag: "healthy", checkedAt: T1 }
const ENTITY_RECORD_KEY = "entity/9655c54eadf49f24afd0ad93c70a0077cd23499f5237317dbb36262b2fb4fac9"
const SECOND_ENTITY_RECORD_KEY = "entity/6171f60b066a720ed62184749325e4c1af68ad382222c97e34dc27f3913b413b"

const normalizedPayload = (
  title: string,
  eventId = "raw-event-1",
  revision = "1001",
  vendorImmutableId = "PAY-42"
): string =>
  JSON.stringify({
    _tag: "UpsertEntity",
    eventId,
    observedAt: "2026-07-14T09:00:30.000Z",
    revision,
    entityType: "issue",
    vendorImmutableId,
    sourceUrl: null,
    title,
    attributes: {}
  })

const tombstonePayload = JSON.stringify({
  _tag: "TombstoneEntity",
  eventId: "raw-event-2",
  observedAt: "2026-07-14T09:01:30.000Z",
  revision: "1002",
  entityType: "issue",
  vendorImmutableId: "PAY-42",
  reason: "Deleted upstream"
})

const descriptor = (capabilities: ReadonlyArray<unknown>, contractMajor = 1) => ({
  contractId: "dev.knpkv.control-center.plugin",
  contractVersion: { major: contractMajor, minor: 0, patch: 0 },
  pluginId: "dev.knpkv.jira",
  adapterVersion: { major: 1, minor: 0, patch: 0 },
  displayName: "Jira",
  configurationFields: [],
  capabilities
})

const supportedSync = {
  capabilityId: "sync.incremental",
  supportedVersions: [1],
  requirement: "required"
}

const testConfig = Effect.gen(function*() {
  const fileSystem = yield* FileSystem.FileSystem
  const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "control-center-plugin-runtime-" })
  return {
    blobRoot: `${root}/blobs`,
    busyTimeoutMilliseconds: 5_000,
    databaseUrl: `file:${root}/control-center.db`,
    maxConnections: 1
  }
})

const withRuntime = <Success, Failure>(
  use: Effect.Effect<
    Success,
    Failure,
    Database | PluginConnectionRepository | PluginRuntimeRepository | QuarantineRepository | WorkspaceRepository
  >
) =>
  Effect.gen(function*() {
    const config = yield* testConfig
    const database = databaseLayer(config)
    const foundation = QuarantineRepository.layer.pipe(Layer.provideMerge(database))
    const connections = PluginConnectionRepository.layer.pipe(Layer.provide(foundation))
    const runtime = PluginRuntimeRepository.layer.pipe(Layer.provide(foundation))
    const workspaces = WorkspaceRepository.layer.pipe(Layer.provide(foundation))
    return yield* use.pipe(Effect.provide(Layer.mergeAll(foundation, connections, runtime, workspaces)))
  }).pipe(Effect.provide([NodeServices.layer, NodeCrypto.layer]), Effect.scoped)

const setup = Effect.gen(function*() {
  const workspaces = yield* WorkspaceRepository
  const connections = yield* PluginConnectionRepository
  const runtime = yield* PluginRuntimeRepository
  yield* workspaces.create(WORKSPACE_ID, { displayName: WorkspaceName.make("Payments"), createdAt: T0 })
  yield* connections.create(WORKSPACE_ID, {
    pluginConnectionId: PLUGIN_ID,
    providerId: "jira",
    displayName: PluginConnectionDisplayName.make("Payments Jira"),
    isEnabled: true,
    createdAt: T0
  })
  return yield* runtime.acceptPluginDescriptor(
    WORKSPACE_ID,
    PLUGIN_ID,
    "jira",
    descriptor([supportedSync]),
    0,
    T0
  )
})

const upsertPage = {
  providerId: "jira",
  streamKey: "issues",
  pageId: "page-1",
  expectedRevision: 0,
  checkpointJson: "{\"cursor\":\"one\"}",
  hasMore: false,
  successfulHealth: { _tag: "healthy", checkedAt: "2026-07-14T09:01:00.000Z" },
  committedAt: "2026-07-14T09:01:00.000Z",
  events: [{
    _tag: "upsert",
    eventId: "raw-event-1",
    eventJson: normalizedPayload("Ship payments"),
    recordKey: ENTITY_RECORD_KEY,
    sourceRevision: "1001",
    observedAt: "2026-07-14T09:00:30.000Z",
    payloadJson: normalizedPayload("Ship payments")
  }]
}

describe("plugin runtime persistence", () => {
  it.effect("advances the connection token once when a sync completes and preserves it on replay", () =>
    withRuntime(Effect.gen(function*() {
      const runtime = yield* PluginRuntimeRepository
      yield* setup
      const attempt = yield* runtime.beginSyncAttempt(WORKSPACE_ID, PLUGIN_ID, "jira", STREAM, T0)
      const before = yield* runtime.getRuntime(WORKSPACE_ID, PLUGIN_ID)
      const completion = yield* runtime.completeSyncAttempt(
        WORKSPACE_ID,
        PLUGIN_ID,
        STREAM,
        attempt.attemptSequence,
        "synchronized",
        T1
      )
      const after = yield* runtime.getRuntime(WORKSPACE_ID, PLUGIN_ID)
      assert.strictEqual(after.revision, before.revision + 1)
      assert.deepStrictEqual(after.health, before.health)
      const replay = yield* runtime.completeSyncAttempt(
        WORKSPACE_ID,
        PLUGIN_ID,
        STREAM,
        attempt.attemptSequence,
        "synchronized",
        T1
      )
      assert.deepStrictEqual(replay, completion)
      assert.strictEqual((yield* runtime.getRuntime(WORKSPACE_ID, PLUGIN_ID)).revision, after.revision)
    })))

  it.effect("distinguishes a terminal head page from retained provider progress without changing health", () =>
    withRuntime(Effect.gen(function*() {
      const runtime = yield* PluginRuntimeRepository
      yield* setup
      yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, { ...upsertPage, hasMore: true })
      assert.isFalse((yield* runtime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)).headPageTerminal)
      assert.deepStrictEqual(yield* runtime.getLastSuccessfulHealth(WORKSPACE_ID, PLUGIN_ID, STREAM), HEALTHY_AT_T1)
      yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, {
        ...upsertPage,
        pageId: "page-2",
        expectedRevision: 1,
        events: []
      })
      assert.isTrue((yield* runtime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)).headPageTerminal)
      assert.deepStrictEqual(yield* runtime.getLastSuccessfulHealth(WORKSPACE_ID, PLUGIN_ID, STREAM), HEALTHY_AT_T1)
    })))

  it.effect("quarantines a stream whose head page no longer proves its exact committed revision", () =>
    withRuntime(Effect.gen(function*() {
      const database = yield* Database
      const runtime = yield* PluginRuntimeRepository
      const quarantine = yield* QuarantineRepository
      yield* setup
      yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, upsertPage)
      yield* database.sql`UPDATE plugin_sync_streams SET revision = revision + 1`
      const result = yield* runtime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM).pipe(Effect.result)
      assert.isTrue(Result.isFailure(result))
      if (Result.isFailure(result)) assert.instanceOf(result.failure, PersistedRecordError)
      assert.lengthOf(yield* quarantine.list(WORKSPACE_ID), 1)
    })))

  it.effect("claims one synchronization owner transactionally and recovers an expired claim", () =>
    withRuntime(Effect.gen(function*() {
      const runtime = yield* PluginRuntimeRepository
      yield* setup

      assert.isTrue(
        yield* runtime.claimSync(
          WORKSPACE_ID,
          PLUGIN_ID,
          "jira",
          STREAM,
          "00000000-0000-4000-8000-000000000001",
          T0,
          T1
        )
      )
      assert.isFalse(
        yield* runtime.claimSync(
          WORKSPACE_ID,
          PLUGIN_ID,
          "jira",
          STREAM,
          "00000000-0000-4000-8000-000000000002",
          T0,
          T1
        )
      )
      yield* runtime.releaseSyncClaim(
        WORKSPACE_ID,
        PLUGIN_ID,
        STREAM,
        "00000000-0000-4000-8000-000000000002"
      )
      assert.isTrue(
        yield* runtime.claimSync(
          WORKSPACE_ID,
          PLUGIN_ID,
          "jira",
          STREAM,
          "00000000-0000-4000-8000-000000000002",
          T1,
          T2
        )
      )
    })))

  it.effect("reads only the latest attempt and latest synchronized completion for current state", () =>
    withRuntime(Effect.gen(function*() {
      const runtime = yield* PluginRuntimeRepository
      yield* setup

      const synchronized = yield* runtime.beginSyncAttempt(WORKSPACE_ID, PLUGIN_ID, "jira", STREAM, T0)
      yield* runtime.completeSyncAttempt(
        WORKSPACE_ID,
        PLUGIN_ID,
        STREAM,
        synchronized.attemptSequence,
        "synchronized",
        T1
      )
      const unavailable = yield* runtime.beginSyncAttempt(WORKSPACE_ID, PLUGIN_ID, "jira", STREAM, T1)
      yield* runtime.completeSyncAttempt(
        WORKSPACE_ID,
        PLUGIN_ID,
        STREAM,
        unavailable.attemptSequence,
        "source-unavailable",
        T2
      )

      const state = yield* runtime.getSyncAttemptState(WORKSPACE_ID, PLUGIN_ID, STREAM)
      assert.strictEqual(state.latestAttempt?.attemptSequence, 2)
      assert.strictEqual(state.latestAttempt?.outcome, "source-unavailable")
      assert.strictEqual(state.latestSynchronized?.attemptSequence, 1)
      assert.strictEqual(state.latestSynchronized?.outcome, "synchronized")
    })))

  it.effect("reconciles crash-left sync attempts once and preserves immutable completion boundaries", () =>
    withRuntime(Effect.gen(function*() {
      const database = yield* Database
      const runtime = yield* PluginRuntimeRepository
      yield* setup

      const interrupted = yield* runtime.beginSyncAttempt(WORKSPACE_ID, PLUGIN_ID, "jira", STREAM, T0)
      assert.strictEqual(interrupted.attemptSequence, 1)
      assert.strictEqual(interrupted.startedRevision, 0)
      assert.strictEqual(yield* runtime.reconcileSyncAttempts(WORKSPACE_ID, PLUGIN_ID, "jira", STREAM, T1), 1)
      assert.strictEqual(yield* runtime.reconcileSyncAttempts(WORKSPACE_ID, PLUGIN_ID, "jira", STREAM, T1), 0)

      const synchronized = yield* runtime.beginSyncAttempt(WORKSPACE_ID, PLUGIN_ID, "jira", STREAM, T1)
      assert.strictEqual(synchronized.attemptSequence, 2)
      yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, upsertPage)
      const completion = yield* runtime.completeSyncAttempt(
        WORKSPACE_ID,
        PLUGIN_ID,
        STREAM,
        synchronized.attemptSequence,
        "synchronized",
        T2
      )
      assert.strictEqual(completion.endingRevision, 1)
      assert.strictEqual(completion.pagesCommitted, 1)

      const replay = yield* runtime.completeSyncAttempt(
        WORKSPACE_ID,
        PLUGIN_ID,
        STREAM,
        synchronized.attemptSequence,
        "synchronized",
        T2
      )
      assert.deepStrictEqual(replay, completion)
      const changedOutcome = yield* runtime.completeSyncAttempt(
        WORKSPACE_ID,
        PLUGIN_ID,
        STREAM,
        synchronized.attemptSequence,
        "source-unavailable",
        T2
      ).pipe(Effect.result)
      assert.isTrue(Result.isFailure(changedOutcome))
      if (Result.isFailure(changedOutcome)) assert.instanceOf(changedOutcome.failure, SourceIdentityMismatchError)

      const history = yield* runtime.listSyncAttempts(WORKSPACE_ID, PLUGIN_ID, STREAM)
      assert.deepStrictEqual(
        history.map(({ attemptSequence, endingRevision, outcome, pagesCommitted, startedRevision }) => ({
          attemptSequence,
          endingRevision,
          outcome,
          pagesCommitted,
          startedRevision
        })),
        [
          {
            attemptSequence: 1,
            endingRevision: 0,
            outcome: "interrupted",
            pagesCommitted: 0,
            startedRevision: 0
          },
          {
            attemptSequence: 2,
            endingRevision: 1,
            outcome: "synchronized",
            pagesCommitted: 1,
            startedRevision: 0
          }
        ]
      )
      const state = yield* runtime.getSyncAttemptState(WORKSPACE_ID, PLUGIN_ID, STREAM)
      assert.strictEqual(state.latestAttempt?.attemptSequence, 2)
      assert.strictEqual(state.latestAttempt?.outcome, "synchronized")
      assert.strictEqual(state.latestSynchronized?.attemptSequence, 2)

      const mutations = yield* Effect.all([
        database.sql`UPDATE plugin_sync_attempts SET started_revision = 1`.pipe(Effect.result),
        database.sql`DELETE FROM plugin_sync_attempts`.pipe(Effect.result),
        database.sql`UPDATE plugin_sync_attempt_completions SET outcome = 'interrupted'`.pipe(Effect.result),
        database.sql`DELETE FROM plugin_sync_attempt_completions`.pipe(Effect.result)
      ])
      assert.isTrue(mutations.every(Result.isFailure))
    })))

  it.effect("accepts a last-valid descriptor, records health, and redacts malformed candidates", () =>
    withRuntime(Effect.gen(function*() {
      const runtime = yield* PluginRuntimeRepository
      const quarantine = yield* QuarantineRepository
      const accepted = yield* setup
      assert.include(accepted.descriptorJson, "dev.knpkv.jira")
      assert.include(accepted.descriptorJson, "sync.incremental")
      assert.strictEqual(accepted.health._tag, "healthy")

      const unavailable: PluginHealth = {
        _tag: "unavailable",
        checkedAt: T1,
        failureClass: "outage",
        retryAt: T2,
        safeMessage: "Provider is temporarily unavailable."
      }
      const updated = yield* runtime.recordHealth(WORKSPACE_ID, PLUGIN_ID, 1, unavailable, 2)
      assert.strictEqual(updated.health._tag, "unavailable")
      assert.strictEqual(updated.consecutiveFailures, 2)

      const secretCanary = "do-not-persist-this-secret"
      const malformed = yield* runtime.acceptPluginDescriptor(
        WORKSPACE_ID,
        PLUGIN_ID,
        "jira",
        { contractId: "dev.knpkv.control-center.plugin", descriptorJson: secretCanary },
        2,
        T2
      ).pipe(Effect.result)
      assert.isTrue(Result.isFailure(malformed))
      if (Result.isFailure(malformed)) assert.instanceOf(malformed.failure, PersistedRecordError)
      const records = yield* quarantine.list(WORKSPACE_ID)
      assert.lengthOf(records, 1)
      assert.strictEqual(records[0]?.recordKind, "plugin-descriptor")
      assert.notInclude(JSON.stringify(records), secretCanary)
      assert.strictEqual(
        (yield* runtime.getRuntime(WORKSPACE_ID, PLUGIN_ID)).descriptorDigest,
        accepted.descriptorDigest
      )
    })))

  it.effect("quarantines negotiation failures and provider mismatch without replacing last valid", () =>
    withRuntime(Effect.gen(function*() {
      const runtime = yield* PluginRuntimeRepository
      const quarantine = yield* QuarantineRepository
      const accepted = yield* setup
      const unknownMajor = descriptor([supportedSync], 2)
      const attempts = [
        runtime.acceptPluginDescriptor(WORKSPACE_ID, PLUGIN_ID, "jira", unknownMajor, 1, T1),
        runtime.acceptPluginDescriptor(WORKSPACE_ID, PLUGIN_ID, "jira", unknownMajor, 1, T2),
        runtime.acceptPluginDescriptor(
          WORKSPACE_ID,
          PLUGIN_ID,
          "jira",
          descriptor([{
            capabilityId: "sync.incremental",
            supportedVersions: "invalid",
            requirement: "required"
          }]),
          1,
          T2
        ),
        runtime.acceptPluginDescriptor(
          WORKSPACE_ID,
          PLUGIN_ID,
          "jira",
          descriptor([{
            capabilityId: "sync.incremental",
            supportedVersions: [2],
            requirement: "required"
          }]),
          1,
          T2
        ),
        runtime.acceptPluginDescriptor(WORKSPACE_ID, PLUGIN_ID, "codecommit", descriptor([supportedSync]), 1, T2)
      ]
      const outcomes = yield* Effect.forEach(attempts, (attempt) => attempt.pipe(Effect.result))
      assert.isTrue(outcomes.every(Result.isFailure))

      const records = yield* quarantine.list(WORKSPACE_ID)
      const unknown = records.find(({ diagnosticCode }) => diagnosticCode === "plugin-contract-major-unsupported")
      assert.strictEqual(unknown?.occurrenceCount, 2)
      assert.isDefined(records.find(({ diagnosticCode }) => diagnosticCode === "plugin-descriptor-schema-invalid"))
      assert.isDefined(
        records.find(({ diagnosticCode }) => diagnosticCode === "plugin-required-capability-unsupported")
      )
      assert.isDefined(records.find(({ diagnosticCode }) => diagnosticCode === "plugin-descriptor-provider-mismatch"))
      const retained = yield* runtime.getRuntime(WORKSPACE_ID, PLUGIN_ID)
      assert.strictEqual(retained.descriptorDigest, accepted.descriptorDigest)
      assert.strictEqual(retained.revision, accepted.revision)
    })))

  it.effect("commits pages atomically, is idempotent, and retains payloads through tombstones", () =>
    withRuntime(Effect.gen(function*() {
      const runtime = yield* PluginRuntimeRepository
      const quarantine = yield* QuarantineRepository
      yield* setup

      const first = yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, upsertPage)
      assert.strictEqual(first.revision, 1)
      const replay = yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, {
        ...upsertPage,
        expectedRevision: 1
      })
      assert.strictEqual(replay.revision, 1)
      const laterReplay = yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, {
        ...upsertPage,
        expectedRevision: 1,
        committedAt: "2026-07-14T09:02:00.000Z"
      })
      assert.strictEqual(laterReplay.revision, 1)
      assert.lengthOf(yield* quarantine.list(WORKSPACE_ID), 0)
      assert.lengthOf(yield* runtime.listEvidence(WORKSPACE_ID, PLUGIN_ID, STREAM), 1)
      const database = yield* Database
      const committed = yield* database.sql<{ readonly committedAt: string }>`SELECT committed_at AS committedAt
        FROM plugin_sync_pages WHERE page_id = 'page-1'`
      assert.strictEqual(committed[0]?.committedAt, "2026-07-14T09:01:00.000Z")
      assert.deepStrictEqual(
        yield* runtime.getLastSuccessfulHealth(WORKSPACE_ID, PLUGIN_ID, STREAM),
        HEALTHY_AT_T1
      )
      const incoherentHealthEvidence = yield* database.sql`UPDATE plugin_sync_pages
        SET successful_health_digest = NULL WHERE page_id = 'page-1'`.pipe(Effect.result)
      assert.isTrue(Result.isFailure(incoherentHealthEvidence))

      const paginationFlip = yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, {
        ...upsertPage,
        expectedRevision: 1,
        hasMore: true
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(paginationFlip))
      if (Result.isFailure(paginationFlip)) {
        assert.instanceOf(paginationFlip.failure, SourceIdentityMismatchError)
      }
      assert.strictEqual((yield* runtime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)).revision, 1)

      const changedReplay = yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, {
        ...upsertPage,
        expectedRevision: 1,
        checkpointJson: "{\"cursor\":\"changed\"}"
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(changedReplay))
      if (Result.isFailure(changedReplay)) assert.instanceOf(changedReplay.failure, SourceIdentityMismatchError)

      const changedEvent = yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, {
        ...upsertPage,
        expectedRevision: 1,
        events: [{
          ...upsertPage.events[0],
          eventJson: normalizedPayload("Changed after delivery"),
          payloadJson: normalizedPayload("Changed after delivery")
        }]
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(changedEvent))
      if (Result.isFailure(changedEvent)) assert.instanceOf(changedEvent.failure, SourceIdentityMismatchError)

      const tombstoned = yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, {
        providerId: "jira",
        streamKey: "issues",
        pageId: "page-2",
        expectedRevision: 1,
        checkpointJson: "{\"cursor\":\"two\"}",
        hasMore: false,
        successfulHealth: { _tag: "healthy", checkedAt: "2026-07-14T09:02:00.000Z" },
        committedAt: "2026-07-14T09:02:00.000Z",
        events: [{
          _tag: "tombstone",
          eventId: "raw-event-2",
          eventJson: tombstonePayload,
          recordKey: ENTITY_RECORD_KEY,
          sourceRevision: "1002",
          observedAt: "2026-07-14T09:01:30.000Z"
        }]
      })
      assert.strictEqual(tombstoned.revision, 2)
      const cache = yield* runtime.getCache(WORKSPACE_ID, PLUGIN_ID, STREAM)
      assert.lengthOf(cache, 1)
      assert.strictEqual(cache[0]?.state, "tombstoned")
      assert.strictEqual(cache[0]?.payloadJson, normalizedPayload("Ship payments"))
      const evidence = yield* runtime.listEvidence(WORKSPACE_ID, PLUGIN_ID, STREAM)
      assert.deepStrictEqual(evidence.map(({ eventKind }) => eventKind), ["upsert", "tombstone"])
      assert.strictEqual(evidence[0]?.payloadJson, normalizedPayload("Ship payments"))
      assert.strictEqual(evidence[1]?.payloadJson, tombstonePayload)

      const fork = yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, {
        ...upsertPage,
        pageId: "fork",
        expectedRevision: 1
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(fork))
      if (Result.isFailure(fork)) assert.instanceOf(fork.failure, RevisionConflictError)
      assert.deepStrictEqual(yield* readStoredDigests, {
        "plugin_cache_entries.payload_digest": [
          "935bbac314006431bbecadaa51bac70fdc1b729039bb9725140c2d67d2b12226"
        ],
        "plugin_runtime_state.descriptor_digest": [
          "acdccf891cd2bec48fbe57fbaba666ed73d1485ad73f0e75e77e4b4621690ba7"
        ],
        "plugin_sync_evidence.event_digest": [
          "667180ee8c02959c81c8c7f213dfb20e54f9c1ed38bd15dedd9a1a27d2bfe264",
          "935bbac314006431bbecadaa51bac70fdc1b729039bb9725140c2d67d2b12226"
        ],
        "plugin_sync_pages.checkpoint_digest": [
          "1e2312410479e188d03b3f1fb4eab0d23a108b3ee17f20f05f3f5ece8a04c5f3",
          "a1fd40e16156a4a1e0395847cbfb30bbb41eeb4d14298919650c070582400523"
        ],
        "plugin_sync_pages.page_digest": [
          "2e3f4f2af3836e596ddd7915f9c1b9491470351254871fd9a325e4c35ff31719",
          "d70cd12e26e454c2e18db3369d709b611f0fd69d1915fe8c0dc52f051be7fb6d"
        ],
        "plugin_sync_pages.successful_health_digest": [
          "627dc0236fe081c703213de3f13854c5f2ca0b9db52b54b10bd095c79d6edbc6",
          "95033944e9add3fcf032c2e3a429df9794fc3edfc5e20c7ea2ffe543773760a6"
        ],
        "plugin_sync_pages.timeline_event_digest": [
          "3e21dc506daa6fd8bca21bc64d8358d96005eff2a5ffe5b6801f083baa2c4791",
          "bceab8d0ac9b5b0d4f92ac780c1132a0fd8762c475cd66963f7aaf2ad86b5b2d"
        ],
        "plugin_sync_streams.checkpoint_digest": [
          "1e2312410479e188d03b3f1fb4eab0d23a108b3ee17f20f05f3f5ece8a04c5f3"
        ],
        "quarantined_records.payload_digest": [
          "d111f0227d51d4ef6cd7667a826227240ce3a1f9bdcf61df01fc0eb0a1a8ebe4",
          "e50b74e9ee21488b91e4676ab8493661dd3f7e4696c68717839cc13855418dca",
          "fbf85cf838cbb0fa365925b95eaa87f7f0f844ae6dcaa45a619d8a11fa3182e0"
        ]
      })
    })))

  it.effect("ingests all five public normalized event kinds through the atomic commit", () =>
    withRuntime(Effect.gen(function*() {
      const runtime = yield* PluginRuntimeRepository
      yield* setup
      const reference = { entityType: "issue", vendorImmutableId: "PAY-42" }
      const page = Schema.decodeSync(PluginSyncPageV1)({
        checkpointAfterPage: "checkpoint-1",
        hasMore: false,
        events: [
          {
            _tag: "UpsertEntity",
            eventId: "event-1",
            observedAt: "2026-07-14T09:01:00.000Z",
            ...reference,
            revision: "1001",
            sourceUrl: null,
            title: "Ship payments",
            attributes: { priority: "high" }
          },
          {
            _tag: "TombstoneEntity",
            eventId: "event-2",
            observedAt: "2026-07-14T09:01:01.000Z",
            entityType: "issue",
            vendorImmutableId: "PAY-OLD",
            revision: "deleted-1",
            reason: "Deleted upstream"
          },
          {
            _tag: "AppendEvidence",
            eventId: "event-3",
            observedAt: "2026-07-14T09:01:02.000Z",
            evidenceId: "evidence-1",
            revision: "evidence-r1",
            subject: reference,
            evidenceType: "review",
            summary: "Reviewed by agent",
            capturedAt: "2026-07-14T09:01:02.000Z",
            data: { approved: true }
          },
          {
            _tag: "UpsertPerson",
            eventId: "event-4",
            observedAt: "2026-07-14T09:01:03.000Z",
            vendorPersonId: "account-ada",
            revision: "person-r1",
            displayName: "Ada Lovelace",
            avatarUrl: null,
            active: true
          },
          {
            _tag: "ProposeRelationship",
            eventId: "event-5",
            observedAt: "2026-07-14T09:01:04.000Z",
            relationshipId: "relationship-1",
            revision: "relationship-r1",
            from: reference,
            to: { entityType: "pull-request", vendorImmutableId: "PR-7" },
            relationshipType: "implements",
            confidence: 0.95,
            evidenceIds: ["evidence-1"]
          }
        ]
      })

      const stream = yield* runtime.commitNormalizedPage(
        WORKSPACE_ID,
        PLUGIN_ID,
        "jira",
        STREAM,
        0,
        page,
        T1,
        HEALTHY_AT_T1
      )
      const cache = yield* runtime.getCache(WORKSPACE_ID, PLUGIN_ID, STREAM)
      const evidence = yield* runtime.listEvidence(WORKSPACE_ID, PLUGIN_ID, STREAM)
      assert.strictEqual(stream.revision, 1)
      assert.strictEqual(stream.checkpointJson, "\"checkpoint-1\"")
      assert.strictEqual(stream.lastPageId, "f28046917b675318eb7ab8c0b07b919ca6938901de5feacfbf7b0ffc56a7ee45")
      assert.lengthOf(cache, 5)
      assert.lengthOf(evidence, 5)
      assert.deepStrictEqual(
        cache.map(({ state }) => state).sort(),
        ["present", "present", "present", "present", "tombstoned"]
      )

      const paginationFlip = yield* runtime.commitNormalizedPage(
        WORKSPACE_ID,
        PLUGIN_ID,
        "jira",
        STREAM,
        0,
        { ...page, hasMore: !page.hasMore },
        T2,
        HEALTHY_AT_T1
      ).pipe(Effect.result)
      assert.isTrue(Result.isFailure(paginationFlip))
      if (Result.isFailure(paginationFlip)) {
        assert.instanceOf(paginationFlip.failure, SourceIdentityMismatchError)
      }
      assert.strictEqual((yield* runtime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)).revision, 1)

      const firstEvent = page.events[0]
      if (firstEvent === undefined) return yield* Effect.die("expected first normalized event")
      const replayPage = {
        ...page,
        checkpointAfterPage: Schema.decodeSync(PluginCheckpointV1)("checkpoint-2"),
        events: [firstEvent]
      }
      const replayed = yield* runtime.commitNormalizedPage(
        WORKSPACE_ID,
        PLUGIN_ID,
        "jira",
        STREAM,
        1,
        replayPage,
        T2,
        HEALTHY_AT_T1
      )
      assert.strictEqual(replayed.revision, 2)
      assert.lengthOf(yield* runtime.listEvidence(WORKSPACE_ID, PLUGIN_ID, STREAM), 5)

      if (firstEvent?._tag !== "UpsertEntity") return yield* Effect.die("expected upsert fixture")
      const changedReplay = yield* runtime.commitNormalizedPage(
        WORKSPACE_ID,
        PLUGIN_ID,
        "jira",
        STREAM,
        2,
        {
          ...replayPage,
          events: [{ ...firstEvent, attributes: { priority: "low" } }]
        },
        T2,
        HEALTHY_AT_T1
      ).pipe(Effect.result)
      assert.isTrue(Result.isFailure(changedReplay))
      if (Result.isFailure(changedReplay)) {
        assert.instanceOf(changedReplay.failure, SourceIdentityMismatchError)
      }
      const quarantined = yield* QuarantineRepository
      assert.isDefined(
        (yield* quarantined.list(WORKSPACE_ID)).find(({ recordKind }) => recordKind === "plugin-sync-page")
      )
    })))

  it.effect("rolls back evidence, cache, and checkpoint together on a write failure", () =>
    withRuntime(Effect.gen(function*() {
      const database = yield* Database
      const runtime = yield* PluginRuntimeRepository
      yield* setup
      yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, upsertPage)
      yield* database.sql`CREATE TRIGGER fail_plugin_evidence BEFORE INSERT ON plugin_sync_evidence
        WHEN NEW.page_id = 'page-fail' BEGIN SELECT RAISE(ABORT, 'injected failure'); END`

      const failed = yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, {
        ...upsertPage,
        pageId: "page-fail",
        expectedRevision: 1,
        checkpointJson: "{\"cursor\":\"must-not-commit\"}",
        committedAt: "2026-07-14T09:03:00.000Z",
        events: [{
          ...upsertPage.events[0],
          eventId: "raw-event-fail",
          eventJson: normalizedPayload("Changed", "raw-event-fail", "1002"),
          sourceRevision: "1002",
          payloadJson: normalizedPayload("Changed", "raw-event-fail", "1002")
        }]
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(failed))

      const stream = yield* runtime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)
      const cache = yield* runtime.getCache(WORKSPACE_ID, PLUGIN_ID, STREAM)
      const pages = yield* database.sql<{ readonly count: number }>`SELECT count(*) AS count FROM plugin_sync_pages`
      assert.strictEqual(stream.revision, 1)
      assert.strictEqual(stream.checkpointJson, "{\"cursor\":\"one\"}")
      assert.strictEqual(cache[0]?.payloadJson, normalizedPayload("Ship payments"))
      assert.strictEqual(pages[0]?.count, 1)
    })))

  it.effect("rejects and quarantines a malformed whole page without advancing its stream", () =>
    withRuntime(Effect.gen(function*() {
      const runtime = yield* PluginRuntimeRepository
      const quarantine = yield* QuarantineRepository
      yield* setup
      const malformed = yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, {
        ...upsertPage,
        events: [upsertPage.events[0], upsertPage.events[0]]
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(malformed))
      if (Result.isFailure(malformed)) assert.instanceOf(malformed.failure, PersistedRecordError)
      const streams = yield* Effect.gen(function*() {
        const database = yield* Database
        return yield* database.sql<{ readonly count: number }>`SELECT count(*) AS count FROM plugin_sync_streams`
      })
      assert.strictEqual(streams[0]?.count, 0)
      assert.strictEqual((yield* quarantine.list(WORKSPACE_ID))[0]?.recordKind, "plugin-sync-page")
    })))

  it.effect("accepts sequential changes to one record and rejects oversized pages", () =>
    withRuntime(Effect.gen(function*() {
      const runtime = yield* PluginRuntimeRepository
      yield* setup
      const sequential = yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, {
        ...upsertPage,
        events: [
          upsertPage.events[0],
          {
            _tag: "tombstone",
            eventId: "raw-event-2",
            eventJson: tombstonePayload,
            recordKey: ENTITY_RECORD_KEY,
            sourceRevision: "1002",
            observedAt: "2026-07-14T09:01:30.000Z"
          }
        ]
      })
      assert.strictEqual(sequential.revision, 1)
      assert.strictEqual((yield* runtime.getCache(WORKSPACE_ID, PLUGIN_ID, STREAM))[0]?.state, "tombstoned")
      assert.lengthOf(yield* runtime.listEvidence(WORKSPACE_ID, PLUGIN_ID, STREAM), 2)

      const oversized = yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, {
        ...upsertPage,
        pageId: "oversized",
        expectedRevision: 1,
        events: Array.from({ length: 501 }, (_, index) => ({
          ...upsertPage.events[0],
          eventId: `oversized-${index}`,
          recordKey: `record-${index}`
        }))
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(oversized))
      assert.strictEqual((yield* runtime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)).revision, 1)
    })))

  it.effect("uses CAS for descriptor and health mutations", () =>
    withRuntime(Effect.gen(function*() {
      const runtime = yield* PluginRuntimeRepository
      const accepted = yield* setup
      const staleDescriptor = yield* runtime.acceptPluginDescriptor(
        WORKSPACE_ID,
        PLUGIN_ID,
        "jira",
        descriptor([supportedSync]),
        0,
        T1
      ).pipe(Effect.result)
      assert.isTrue(Result.isFailure(staleDescriptor))
      if (Result.isFailure(staleDescriptor)) assert.instanceOf(staleDescriptor.failure, RevisionConflictError)

      const health: PluginHealth = { _tag: "healthy", checkedAt: T1 }
      const updated = yield* runtime.recordHealth(WORKSPACE_ID, PLUGIN_ID, accepted.revision, health, 0)
      assert.strictEqual(updated.revision, 2)
      const staleHealth = yield* runtime.recordHealth(WORKSPACE_ID, PLUGIN_ID, accepted.revision, health, 0).pipe(
        Effect.result
      )
      assert.isTrue(Result.isFailure(staleHealth))
      if (Result.isFailure(staleHealth)) assert.instanceOf(staleHealth.failure, RevisionConflictError)
    })))

  it.effect("lists immutable evidence in stream revision order rather than page-id order", () =>
    withRuntime(Effect.gen(function*() {
      const runtime = yield* PluginRuntimeRepository
      yield* setup
      yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, { ...upsertPage, pageId: "z-page" })
      const secondPayload = normalizedPayload("Second", "order-event-2", "1002", "PAY-43")
      yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, {
        ...upsertPage,
        pageId: "a-page",
        expectedRevision: 1,
        checkpointJson: "{\"cursor\":\"two\"}",
        events: [{
          ...upsertPage.events[0],
          eventId: "order-event-2",
          eventJson: secondPayload,
          recordKey: SECOND_ENTITY_RECORD_KEY,
          sourceRevision: "1002",
          payloadJson: secondPayload
        }]
      })
      const evidence = yield* runtime.listEvidence(WORKSPACE_ID, PLUGIN_ID, STREAM)
      assert.deepStrictEqual(evidence.map(({ pageId }) => pageId), ["z-page", "a-page"])
      assert.deepStrictEqual(evidence.map(({ eventId }) => eventId), ["raw-event-1", "order-event-2"])
    })))

  it.effect("rejects last-success health unless its page is the exact stream head", () =>
    withRuntime(Effect.gen(function*() {
      const database = yield* Database
      const runtime = yield* PluginRuntimeRepository
      const quarantine = yield* QuarantineRepository
      yield* setup
      yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, upsertPage)

      yield* database.sql`UPDATE plugin_sync_streams SET last_page_id = 'missing-page'`
      const missingHead = yield* runtime.getLastSuccessfulHealth(
        WORKSPACE_ID,
        PLUGIN_ID,
        STREAM
      ).pipe(Effect.result)
      assert.isTrue(Result.isFailure(missingHead))

      yield* database.sql`UPDATE plugin_sync_streams SET last_page_id = 'page-1'`
      yield* database.sql`UPDATE plugin_sync_streams SET revision = 2`
      const revisionMismatch = yield* runtime.getLastSuccessfulHealth(
        WORKSPACE_ID,
        PLUGIN_ID,
        STREAM
      ).pipe(Effect.result)
      assert.isTrue(Result.isFailure(revisionMismatch))

      yield* database.sql`UPDATE plugin_sync_streams SET revision = 1,
        checkpoint_digest = ${"f".repeat(64)}`
      const checkpointMismatch = yield* runtime.getLastSuccessfulHealth(
        WORKSPACE_ID,
        PLUGIN_ID,
        STREAM
      ).pipe(Effect.result)
      assert.isTrue(Result.isFailure(checkpointMismatch))

      yield* database.sql`UPDATE plugin_sync_streams SET
        checkpoint_digest = (SELECT checkpoint_digest FROM plugin_sync_pages WHERE page_id = 'page-1'),
        synchronized_at = '2026-07-14T09:01:01.000Z'`
      const timeMismatch = yield* runtime.getLastSuccessfulHealth(
        WORKSPACE_ID,
        PLUGIN_ID,
        STREAM
      ).pipe(Effect.result)
      assert.isTrue(Result.isFailure(timeMismatch))
      const quarantined = yield* quarantine.list(WORKSPACE_ID)
      assert.lengthOf(quarantined, 4)
      assert.isTrue(quarantined.every(({ occurrenceCount }) => occurrenceCount === 1))
    })))

  it.effect("rejects revision-zero streams carrying checkpoint or synchronization metadata", () =>
    withRuntime(Effect.gen(function*() {
      const database = yield* Database
      const runtime = yield* PluginRuntimeRepository
      const quarantine = yield* QuarantineRepository
      yield* setup
      yield* database.sql`INSERT INTO plugin_sync_streams (
        workspace_id, plugin_connection_id, provider_id, stream_key, revision,
        checkpoint_json, checkpoint_digest, last_page_id, synchronized_at
      ) VALUES (
        ${WORKSPACE_ID}, ${PLUGIN_ID}, 'jira', ${CORRUPT_ZERO_STREAM}, 0,
        '{}', ${"0".repeat(64)}, NULL, '2026-07-14T09:01:00.000Z'
      )`

      const result = yield* runtime.getLastSuccessfulHealth(
        WORKSPACE_ID,
        PLUGIN_ID,
        CORRUPT_ZERO_STREAM
      ).pipe(Effect.result)
      assert.isTrue(Result.isFailure(result))
      const quarantined = yield* quarantine.list(WORKSPACE_ID)
      assert.lengthOf(quarantined, 1)
      assert.strictEqual(quarantined[0]?.recordKind, "plugin-sync-page")
    })))

  it.effect("quarantines corrupted descriptor and cache JSON without trusting it", () =>
    withRuntime(Effect.gen(function*() {
      const database = yield* Database
      const runtime = yield* PluginRuntimeRepository
      const quarantine = yield* QuarantineRepository
      yield* setup
      yield* database.sql`UPDATE plugin_runtime_state SET
        descriptor_generation = descriptor_generation + 1,
        descriptor_json = '{}'`
      const corruptDescriptor = yield* runtime.getRuntime(WORKSPACE_ID, PLUGIN_ID).pipe(Effect.result)
      assert.isTrue(Result.isFailure(corruptDescriptor))
      if (Result.isFailure(corruptDescriptor)) assert.instanceOf(corruptDescriptor.failure, PersistedRecordError)

      yield* database.sql`UPDATE plugin_runtime_state SET descriptor_json = (
        SELECT descriptor_json FROM plugin_runtime_state
      )`
      yield* database.sql`DELETE FROM plugin_runtime_state`
      yield* runtime.acceptPluginDescriptor(WORKSPACE_ID, PLUGIN_ID, "jira", descriptor([supportedSync]), 0, T0)
      yield* runtime.commitPage(WORKSPACE_ID, PLUGIN_ID, upsertPage)
      yield* database.sql`UPDATE plugin_cache_entries SET record_key = 'WRONG-KEY'`
      const corruptCacheIdentity = yield* runtime.getCache(WORKSPACE_ID, PLUGIN_ID, STREAM).pipe(Effect.result)
      assert.isTrue(Result.isFailure(corruptCacheIdentity))
      if (Result.isFailure(corruptCacheIdentity)) {
        assert.instanceOf(corruptCacheIdentity.failure, PersistedRecordError)
      }
      yield* database.sql`UPDATE plugin_cache_entries SET record_key = ${ENTITY_RECORD_KEY}`
      yield* database.sql`UPDATE plugin_cache_entries SET payload_json = '{}'`
      const corruptCache = yield* runtime.getCache(WORKSPACE_ID, PLUGIN_ID, STREAM).pipe(Effect.result)
      assert.isTrue(Result.isFailure(corruptCache))
      if (Result.isFailure(corruptCache)) assert.instanceOf(corruptCache.failure, PersistedRecordError)
      yield* database.sql`UPDATE plugin_sync_evidence SET observed_at = '2026-07-14T09:59:00.000Z'`
      const corruptEvidence = yield* runtime.listEvidence(WORKSPACE_ID, PLUGIN_ID, STREAM).pipe(Effect.result)
      assert.isTrue(Result.isFailure(corruptEvidence))
      if (Result.isFailure(corruptEvidence)) assert.instanceOf(corruptEvidence.failure, PersistedRecordError)
      yield* database.sql`UPDATE plugin_sync_streams SET checkpoint_json = '{"tampered":true}'`
      const corruptCheckpoint = yield* runtime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM).pipe(Effect.result)
      assert.isTrue(Result.isFailure(corruptCheckpoint))
      if (Result.isFailure(corruptCheckpoint)) assert.instanceOf(corruptCheckpoint.failure, PersistedRecordError)
      assert.isAtLeast((yield* quarantine.list(WORKSPACE_ID)).length, 5)
    })))
})
