import * as NodeCrypto from "@effect/platform-node/NodeCrypto"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, describe, it } from "@effect/vitest"
import * as Context from "effect/Context"
import type * as Digest from "effect/crypto/Digest"
import type * as SecureRandom from "effect/crypto/SecureRandom"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as TestClock from "effect/testing/TestClock"

import { derivePersonInitials, Person } from "../../src/domain/actors.js"
import { PluginHealth } from "../../src/domain/freshness.js"
import {
  EnvironmentId,
  EventCursor,
  PersonId,
  PluginConnectionId,
  ReleaseId,
  RoleAssignmentId,
  WorkspaceId
} from "../../src/domain/identifiers.js"
import { PluginSyncPageV1 } from "../../src/domain/plugins/events.js"
import { VendorImmutableId } from "../../src/domain/sourceRevision.js"
import { UtcTimestamp } from "../../src/domain/utcTimestamp.js"
import { appendPortfolioInvalidation } from "../../src/server/application/portfolioInvalidation.js"
import {
  classifyReleasePageAwareness,
  makePortfolioSnapshots
} from "../../src/server/application/portfolioSnapshots.js"
import {
  reconcileFakeReleaseProjection,
  recoverFakeReleaseProjection,
  synchronizeFakeRelease,
  synchronizeFakeReleaseFromMap
} from "../../src/server/application/releaseSynchronization.js"
import { PersistenceOperationError } from "../../src/server/persistence/errors.js"
import { Persistence, persistenceLayer } from "../../src/server/persistence/Persistence.js"
import { PluginConnectionDisplayName, WorkspaceName } from "../../src/server/persistence/repositories/models.js"
import { PluginStreamKey } from "../../src/server/persistence/repositories/pluginRuntimeModels.js"
import { makeFakePluginRuntime } from "../../src/server/plugins/fake/FakePluginDefinition.js"
import {
  type FakePluginResponse,
  type FakePluginScenario,
  fakeSyncScriptKey
} from "../../src/server/plugins/fake/FakePluginScenario.js"
import { PluginConnection } from "../../src/server/plugins/PluginConnection.js"
import { PluginConnectionMap, type PluginConnectionMapV1 } from "../../src/server/plugins/PluginConnectionMap.js"
import { DomainEventWakeups } from "../../src/server/runtime/DomainEventWakeups.js"
import { makePersistenceTestConfig } from "../persistence/fixtures.js"

describe("release page awareness", () => {
  const releaseUpdatedAt = Schema.decodeSync(UtcTimestamp)("2026-08-03T10:00:00.000Z")
  const publicationAt = Schema.decodeSync(UtcTimestamp)("2026-08-03T09:00:00.000Z")

  it("detects a release projection that changed after publication", () => {
    assert.equal(classifyReleasePageAwareness(releaseUpdatedAt, publicationAt), "stale")
    assert.equal(classifyReleasePageAwareness(publicationAt, releaseUpdatedAt), "current")
    assert.equal(classifyReleasePageAwareness(publicationAt, publicationAt), "current")
    assert.equal(classifyReleasePageAwareness(releaseUpdatedAt, null), "not-published")
  })
})

const WORKSPACE_ID = Schema.decodeSync(WorkspaceId)("01890f6f-6d6a-7cc0-98d2-000000000101")
const PLUGIN_ID = Schema.decodeSync(PluginConnectionId)("01890f6f-6d6a-7cc0-98d2-000000000102")
const CODECOMMIT_PLUGIN_ID = Schema.decodeSync(PluginConnectionId)("01890f6f-6d6a-7cc0-98d2-000000000109")
const RELEASE_ID = Schema.decodeSync(ReleaseId)("01890f6f-6d6a-7cc0-98d2-000000000103")
const OTHER_RELEASE_ID = Schema.decodeSync(ReleaseId)("01890f6f-6d6a-7cc0-98d2-000000000110")
const ENVIRONMENT_ID = Schema.decodeSync(EnvironmentId)("01890f6f-6d6a-7cc0-98d2-000000000104")
const OWNER_ID = Schema.decodeSync(PersonId)("01890f6f-6d6a-7cc0-98d2-000000000105")
const APPROVER_ID = Schema.decodeSync(PersonId)("01890f6f-6d6a-7cc0-98d2-000000000106")
const OWNER_ASSIGNMENT_ID = Schema.decodeSync(RoleAssignmentId)("01890f6f-6d6a-7cc0-98d2-000000000107")
const APPROVER_ASSIGNMENT_ID = Schema.decodeSync(RoleAssignmentId)("01890f6f-6d6a-7cc0-98d2-000000000108")
const STREAM = Schema.decodeSync(PluginStreamKey)("releases")
const T0 = Schema.decodeSync(UtcTimestamp)("2026-07-14T09:00:00.000Z")
const OBSERVED_AT = "2026-07-14T09:01:00.000Z"
const SYNCHRONIZED_AT = "2026-07-14T09:02:00.000Z"
const RECENT_FAILURE_AT = "2026-07-14T09:03:00.000Z"
const STALE_BOUNDARY_AT = "2026-07-14T09:06:00.000Z"
const STALE_BOUNDARY_CROSSED_AT = "2026-07-14T09:06:00.001Z"
const STALE_FAILURE_AT = "2026-07-14T09:12:00.000Z"
const EXISTING_PERSON_UPDATED_AT = Schema.decodeSync(UtcTimestamp)("2026-07-15T09:02:00.000Z")
const NEWER_PERSON_UPDATED_AT = "2026-07-16T09:02:00.000Z"

const epochMillis = (timestamp: string): number => DateTime.toEpochMillis(Schema.decodeSync(UtcTimestamp)(timestamp))

const descriptor = {
  contractId: "dev.knpkv.control-center.plugin",
  contractVersion: { major: 1, minor: 0, patch: 0 },
  pluginId: "dev.knpkv.fake-jira",
  adapterVersion: { major: 0, minor: 1, patch: 0 },
  displayName: "Deterministic Jira",
  configurationFields: [],
  capabilities: [{
    capabilityId: "sync.incremental",
    supportedVersions: [1],
    requirement: "required"
  }]
}

const success = <UnparsedInput>(value: UnparsedInput): FakePluginResponse => ({ _tag: "success", value })

const releasePage = (
  includeApprover = true,
  checkpointAfterPage = "checkpoint-1",
  serviceName = "payments-api",
  hasMore = false,
  ownerDisplayName = "Ada Lovelace"
) => ({
  checkpointAfterPage,
  hasMore,
  events: [
    {
      _tag: "UpsertEntity",
      eventId: "release-event-1",
      observedAt: OBSERVED_AT,
      revision: "release-r1",
      entityType: "release",
      vendorImmutableId: "provider-release-42",
      sourceUrl: "https://jira.example/releases/42",
      title: "Payments 2.18.0",
      attributes: {
        releaseId: RELEASE_ID,
        serviceName,
        version: "2.18.0-rc.1",
        lifecycle: "candidate",
        targetEnvironmentIds: [ENVIRONMENT_ID],
        staleAfterSeconds: 300,
        collaborators: [
          {
            personId: OWNER_ID,
            assignmentId: OWNER_ASSIGNMENT_ID,
            vendorPersonId: "person-ada",
            role: "release-owner"
          },
          {
            personId: APPROVER_ID,
            assignmentId: APPROVER_ASSIGNMENT_ID,
            vendorPersonId: "person-grace",
            role: "release-approver"
          }
        ]
      }
    },
    {
      _tag: "UpsertPerson",
      eventId: "person-event-1",
      observedAt: OBSERVED_AT,
      revision: "person-r1",
      vendorPersonId: "person-ada",
      displayName: ownerDisplayName,
      avatarUrl: null,
      active: true
    },
    ...(includeApprover
      ? [{
        _tag: "UpsertPerson",
        eventId: "person-event-2",
        observedAt: OBSERVED_AT,
        revision: "person-r1",
        vendorPersonId: "person-grace",
        displayName: "Grace Hopper",
        avatarUrl: null,
        active: true
      }]
      : [])
  ]
})

const scenarioResponses = (
  syncResponses: ReadonlyArray<FakePluginResponse>,
  checkedAt = SYNCHRONIZED_AT,
  checkpoint: string | null = null
): FakePluginScenario => ({
  descriptor,
  discover: { _tag: "outage" },
  health: success({ _tag: "healthy", checkedAt }),
  sync: { [fakeSyncScriptKey(STREAM, checkpoint)]: syncResponses },
  readEntity: { _tag: "outage" },
  proposeAction: { _tag: "outage" },
  preflight: { _tag: "outage" },
  executeAuthorizedAction: { _tag: "outage" },
  requestCancellation: { _tag: "outage" },
  reconcile: {}
})

const scenario = (
  syncResponse: FakePluginResponse,
  checkedAt = SYNCHRONIZED_AT,
  checkpoint: string | null = null
): FakePluginScenario => scenarioResponses([syncResponse], checkedAt, checkpoint)

const input = {
  workspaceId: WORKSPACE_ID,
  pluginConnectionId: PLUGIN_ID,
  streamKey: STREAM
} satisfies Parameters<typeof synchronizeFakeRelease>[0]

const releaseServices = (config: Parameters<typeof persistenceLayer>[0]) =>
  Layer.merge(persistenceLayer(config), DomainEventWakeups.layer)

const withPersistence = <Success, Failure>(
  use: Effect.Effect<Success, Failure, Digest.Digest | SecureRandom.SecureRandom | DomainEventWakeups | Persistence>
) =>
  Effect.gen(function*() {
    const config = yield* makePersistenceTestConfig("control-center-release-sync-")
    return yield* use.pipe(Effect.provide(releaseServices(config)))
  }).pipe(Effect.provide([NodeServices.layer, NodeCrypto.layer]), Effect.scoped)

const setup = Effect.gen(function*() {
  const persistence = yield* Persistence
  yield* persistence.workspaces.create(WORKSPACE_ID, {
    displayName: WorkspaceName.make("Payments"),
    createdAt: T0
  })
  yield* persistence.pluginConnections.create(WORKSPACE_ID, {
    pluginConnectionId: PLUGIN_ID,
    providerId: "jira",
    displayName: PluginConnectionDisplayName.make("Payments Jira"),
    isEnabled: true,
    createdAt: T0
  })
  yield* persistence.pluginConnections.create(WORKSPACE_ID, {
    pluginConnectionId: CODECOMMIT_PLUGIN_ID,
    providerId: "codecommit",
    displayName: PluginConnectionDisplayName.make("Payments CodeCommit"),
    isEnabled: true,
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

const runScenario = Effect.fn("ReleaseSynchronizationTest.runScenario")(function*(fixture: FakePluginScenario) {
  const runtime = yield* makeFakePluginRuntime(fixture)
  return yield* synchronizeFakeRelease(input).pipe(Effect.provide(runtime.layer))
})

const runScenarioFromMap = Effect.fn("ReleaseSynchronizationTest.runScenarioFromMap")(function*(
  fixture: FakePluginScenario
) {
  return yield* Effect.scoped(Effect.gen(function*() {
    const runtime = yield* makeFakePluginRuntime(fixture)
    const runtimeContext = yield* Layer.build(runtime.layer)
    const connectionContext = Context.make(PluginConnection, Context.get(runtimeContext, PluginConnection))
    const pluginConnections = {
      contextEffect: () => Effect.succeed(connectionContext),
      invalidate: () => Effect.void
    } satisfies PluginConnectionMapV1
    return yield* synchronizeFakeReleaseFromMap(input).pipe(
      Effect.provideService(PluginConnectionMap, pluginConnections)
    )
  }))
})

describe("fake release synchronization", () => {
  it.effect("notifies a distinct connection token only after startup sync completion is durable", () =>
    withPersistence(Effect.gen(function*() {
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      const persistence = yield* setup
      const wakeups = yield* DomainEventWakeups
      const observations: Array<{
        readonly completed: boolean
        readonly reason: string
        readonly revision: number
      }> = []
      const observedWakeups = DomainEventWakeups.of({
        subscribe: wakeups.subscribe,
        notify: (workspaceId) =>
          Effect.gen(function*() {
            const page = yield* persistence.events.pageAfter(workspaceId, EventCursor.make(0), 128).pipe(Effect.orDie)
            const attempts = yield* persistence.pluginRuntime.listSyncAttempts(workspaceId, PLUGIN_ID, STREAM)
              .pipe(Effect.orDie)
            const runtime = yield* persistence.pluginRuntime.getRuntime(workspaceId, PLUGIN_ID).pipe(Effect.orDie)
            if (page._tag === "page") {
              const event = page.events.at(-1)
              if (event !== undefined) {
                observations.push({
                  reason: event.payload.reason,
                  revision: runtime.revision,
                  completed: attempts.at(-1)?.completedAt !== null && attempts.at(-1)?.completedAt !== undefined
                })
              }
            }
            yield* wakeups.notify(workspaceId)
          })
      })
      yield* runScenarioFromMap(scenario(success({
        checkpointAfterPage: "fixture-completion",
        hasMore: false,
        events: []
      }))).pipe(Effect.provideService(DomainEventWakeups, observedWakeups))
      assert.strictEqual(observations.at(-1)?.reason, "release-projection")
      assert.isTrue(observations.at(-1)?.completed)
      assert.lengthOf(observations, 2)
      assert.strictEqual(observations[1]?.revision, (observations[0]?.revision ?? 0) + 1)
    })))

  it.effect("projects a failed source immediately, preserves its streak start, and recovers on a healthy sync", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      yield* runScenario(scenario(success(releasePage())))
      const portfolio = yield* makePortfolioSnapshots
      assert.strictEqual((yield* portfolio.snapshot(WORKSPACE_ID)).releases[0]?.freshness._tag, "current")
      const original = yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)
      const failedAt = DateTime.add(Schema.decodeUnknownSync(UtcTimestamp)(SYNCHRONIZED_AT), { minutes: 1 })
      yield* TestClock.setTime(DateTime.toEpochMillis(failedAt))
      yield* runScenario({
        ...scenario({ _tag: "authentication" }, DateTime.formatIso(failedAt), "checkpoint-1"),
        health: { _tag: "authentication" }
      })
      const failed = (yield* portfolio.snapshot(WORKSPACE_ID)).releases[0]?.freshness
      assert.strictEqual(failed?._tag, "source-unavailable")
      if (failed?._tag !== "source-unavailable") return
      assert.deepStrictEqual(failed.unavailableSince, failedAt)
      assert.deepStrictEqual(failed.lastReadAt, original.release.freshness.synchronizedAt)
      const againAt = DateTime.add(failedAt, { minutes: 1 })
      yield* TestClock.setTime(DateTime.toEpochMillis(againAt))
      yield* runScenario({
        ...scenario({ _tag: "authentication" }, DateTime.formatIso(againAt), "checkpoint-1"),
        health: { _tag: "authentication" }
      })
      const repeated = (yield* portfolio.snapshot(WORKSPACE_ID)).releases[0]?.freshness
      assert.strictEqual(repeated?._tag, "source-unavailable")
      if (repeated?._tag === "source-unavailable") assert.deepStrictEqual(repeated.unavailableSince, failedAt)
      assert.deepStrictEqual(yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID), original)
      yield* appendPortfolioInvalidation({
        workspaceId: WORKSPACE_ID,
        pluginConnectionId: PLUGIN_ID,
        releaseId: null,
        reason: "plugin-health",
        occurredAt: againAt
      })
      const legacy = (yield* portfolio.snapshot(WORKSPACE_ID)).releases[0]?.freshness
      assert.strictEqual(legacy?._tag, "source-unavailable")
      if (legacy?._tag === "source-unavailable") {
        assert.isNull(legacy.unavailableSince)
        assert.deepStrictEqual(legacy.lastReadAt, original.release.freshness.synchronizedAt)
      }
      yield* runScenario(
        scenario(success(releasePage(true, "checkpoint-2")), DateTime.formatIso(againAt), "checkpoint-1")
      )
      assert.strictEqual((yield* portfolio.snapshot(WORKSPACE_ID)).releases[0]?.freshness._tag, "current")
    })))

  it.effect("persists one atomic page and idempotently projects its people and release", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      const first = yield* runScenario(scenario(success(releasePage())))
      assert.deepStrictEqual(first, {
        _tag: "synchronized",
        pagesCommitted: 1,
        releaseId: RELEASE_ID
      })

      const stream = yield* persistence.pluginRuntime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)
      assert.strictEqual(stream.revision, 1)
      assert.strictEqual(stream.checkpointJson, "\"checkpoint-1\"")
      assert.lengthOf(yield* persistence.pluginRuntime.getCache(WORKSPACE_ID, PLUGIN_ID, STREAM), 3)

      const release = yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)
      assert.strictEqual(release.revision, 1)
      assert.strictEqual(release.release.freshness._tag, "current")
      assert.strictEqual(release.release.freshness.provenance._tag, "provider")
      assert.lengthOf(release.release.roleAssignments, 2)
      assert.strictEqual(
        (yield* persistence.people.getPerson(WORKSPACE_ID, OWNER_ID)).person.displayName,
        "Ada Lovelace"
      )

      const replay = yield* runScenario(
        scenario(success(releasePage(true, "checkpoint-2")), SYNCHRONIZED_AT, "checkpoint-1")
      )
      assert.strictEqual(replay._tag, "synchronized")
      assert.strictEqual((yield* persistence.pluginRuntime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)).revision, 2)
      assert.strictEqual((yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)).revision, 1)
      assert.strictEqual((yield* persistence.people.getPerson(WORKSPACE_ID, OWNER_ID)).revision, 1)

      const eventPage = yield* persistence.events.pageAfter(WORKSPACE_ID, EventCursor.make(0), 128)
      assert.strictEqual(eventPage._tag, "page")
      if (eventPage._tag === "page") {
        assert.strictEqual(eventPage.headCursor, 3)
        assert.strictEqual(
          eventPage.events.filter(({ payload }) => payload.reason === "release-projection").length,
          1
        )
        assert.strictEqual(
          eventPage.events.filter(({ payload }) => payload.reason === "plugin-health").length,
          2
        )
      }

      const portfolio = yield* makePortfolioSnapshots
      const snapshot = yield* portfolio.snapshot(WORKSPACE_ID)
      assert.strictEqual(snapshot.eventCursor, 3)
      assert.lengthOf(snapshot.releases, 1)
      assert.deepStrictEqual(snapshot.releases[0]?.collaborators, [
        { personId: OWNER_ID, displayName: "Ada Lovelace", avatarFallback: "AL", role: "release-owner" },
        { personId: APPROVER_ID, displayName: "Grace Hopper", avatarFallback: "GH", role: "release-approver" }
      ])
    })))

  it.effect("accepts an at-least-once replay without malformed health or revision churn", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      yield* runScenario(scenario(success(releasePage())))

      const replay = yield* runScenario(
        scenario(success(releasePage()), SYNCHRONIZED_AT, "checkpoint-1")
      )

      assert.deepStrictEqual(replay, {
        _tag: "synchronized",
        pagesCommitted: 1,
        releaseId: RELEASE_ID
      })
      const stream = yield* persistence.pluginRuntime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)
      assert.strictEqual(stream.revision, 1)
      assert.strictEqual(stream.checkpointJson, "\"checkpoint-1\"")
      assert.lengthOf(yield* persistence.pluginRuntime.listEvidence(WORKSPACE_ID, PLUGIN_ID, STREAM), 3)
      assert.strictEqual((yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)).revision, 1)
      assert.strictEqual((yield* persistence.people.getPerson(WORKSPACE_ID, OWNER_ID)).revision, 1)
      const runtime = yield* persistence.pluginRuntime.getRuntime(WORKSPACE_ID, PLUGIN_ID)
      assert.strictEqual(runtime.health._tag, "healthy")
      assert.strictEqual(runtime.consecutiveFailures, 0)
    })))

  it.effect("rolls back a plugin-health fact when its invalidation cannot be appended", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      const before = yield* persistence.pluginRuntime.getRuntime(WORKSPACE_ID, PLUGIN_ID)
      const appendFailure = new PersistenceOperationError({ operation: "test.event-append" })
      const failingPersistence = Persistence.of({
        ...persistence,
        events: {
          ...persistence.events,
          append: () => Effect.fail(appendFailure)
        }
      })

      const attempted = yield* runScenario(scenario(success(releasePage()))).pipe(
        Effect.provideService(Persistence, failingPersistence),
        Effect.result
      )

      assert.isTrue(Result.isFailure(attempted))
      if (Result.isFailure(attempted)) assert.strictEqual(attempted.failure, appendFailure)
      assert.deepStrictEqual(yield* persistence.pluginRuntime.getRuntime(WORKSPACE_ID, PLUGIN_ID), before)
      assert.strictEqual((yield* persistence.events.streamState(WORKSPACE_ID)).headCursor, 0)
    })))

  it.effect("leaves a failed post-begin synchronization open until restart reconciliation interrupts it", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      const appendFailure = new PersistenceOperationError({ operation: "test.sync-attempt-event-append" })
      const failingPersistence = Persistence.of({
        ...persistence,
        events: {
          ...persistence.events,
          append: () => Effect.fail(appendFailure)
        }
      })

      const attempted = yield* runScenarioFromMap(scenario(success(releasePage()))).pipe(
        Effect.provideService(Persistence, failingPersistence),
        Effect.result
      )
      assert.isTrue(Result.isFailure(attempted))
      if (Result.isFailure(attempted)) assert.strictEqual(attempted.failure, appendFailure)
      const open = yield* persistence.pluginRuntime.listSyncAttempts(WORKSPACE_ID, PLUGIN_ID, STREAM)
      assert.lengthOf(open, 1)
      assert.strictEqual(open[0]?.outcome, null)

      assert.strictEqual(
        yield* persistence.pluginRuntime.reconcileSyncAttempts(
          WORKSPACE_ID,
          PLUGIN_ID,
          "jira",
          STREAM,
          Schema.decodeSync(UtcTimestamp)(RECENT_FAILURE_AT)
        ),
        1
      )
      const reconciled = yield* persistence.pluginRuntime.listSyncAttempts(WORKSPACE_ID, PLUGIN_ID, STREAM)
      assert.strictEqual(reconciled[0]?.outcome, "interrupted")
      assert.strictEqual(reconciled[0]?.endingRevision, 0)
      assert.strictEqual(reconciled[0]?.pagesCommitted, 0)
    })))

  it.effect("rolls back projected people and release when their invalidation cannot be appended", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      const health = yield* Schema.decodeUnknownEffect(PluginHealth)({
        _tag: "healthy",
        checkedAt: SYNCHRONIZED_AT
      })
      const page = yield* Schema.decodeUnknownEffect(PluginSyncPageV1)(releasePage())
      yield* persistence.pluginRuntime.commitNormalizedPage(
        WORKSPACE_ID,
        PLUGIN_ID,
        "jira",
        STREAM,
        0,
        page,
        health.checkedAt,
        health
      )
      const appendFailure = new PersistenceOperationError({ operation: "test.projection-event-append" })
      const failingPersistence = Persistence.of({
        ...persistence,
        events: {
          ...persistence.events,
          append: () => Effect.fail(appendFailure)
        }
      })

      const attempted = yield* reconcileFakeReleaseProjection(input, health, health.checkedAt).pipe(
        Effect.provideService(Persistence, failingPersistence),
        Effect.result
      )

      assert.isTrue(Result.isFailure(attempted))
      if (Result.isFailure(attempted)) assert.strictEqual(attempted.failure, appendFailure)
      assert.isTrue(Result.isFailure(
        yield* persistence.people.getPerson(WORKSPACE_ID, OWNER_ID).pipe(Effect.result)
      ))
      assert.isTrue(Result.isFailure(
        yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID).pipe(Effect.result)
      ))
      assert.strictEqual((yield* persistence.events.streamState(WORKSPACE_ID)).headCursor, 0)
    })))

  it.effect("rejects a missing referenced collaborator before checkpoint, cache, or release advance", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      const attempted = yield* runScenario(scenario(success(releasePage(false)))).pipe(Effect.result)
      assert.deepStrictEqual(attempted, Result.succeed({ _tag: "source-unavailable", releaseId: null }))
      const stream = yield* persistence.pluginRuntime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM).pipe(Effect.result)
      assert.isTrue(Result.isFailure(stream))
      assert.lengthOf(yield* persistence.pluginRuntime.getCache(WORKSPACE_ID, PLUGIN_ID, STREAM), 0)
      assert.isTrue(Result.isFailure(
        yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID).pipe(Effect.result)
      ))
    })))

  it.effect("rejects malformed release attributes before checkpoint advance", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      const attempted = yield* runScenario(
        scenario(success(releasePage(true, "checkpoint-1", " ")))
      ).pipe(Effect.result)
      assert.deepStrictEqual(attempted, Result.succeed({ _tag: "source-unavailable", releaseId: null }))
      assert.isTrue(Result.isFailure(
        yield* persistence.pluginRuntime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM).pipe(Effect.result)
      ))
      assert.lengthOf(yield* persistence.pluginRuntime.getCache(WORKSPACE_ID, PLUGIN_ID, STREAM), 0)
      assert.isTrue(Result.isFailure(
        yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID).pipe(Effect.result)
      ))
    })))

  it.effect("reloads the projected release through a newly acquired persistence service", () =>
    Effect.gen(function*() {
      const config = yield* makePersistenceTestConfig("control-center-release-reload-")
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      yield* Effect.scoped(
        Effect.gen(function*() {
          yield* setup
          yield* runScenario(scenario(success(releasePage())))
        }).pipe(Effect.provide(releaseServices(config)))
      )

      yield* Effect.scoped(
        Effect.gen(function*() {
          const persistence = yield* Persistence
          const release = yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)
          assert.strictEqual(release.release.serviceName, "payments-api")
          assert.strictEqual(release.release.freshness._tag, "current")
          const portfolio = yield* makePortfolioSnapshots
          const snapshot = yield* portfolio.snapshot(WORKSPACE_ID)
          assert.strictEqual(snapshot.releases[0]?.releaseId, RELEASE_ID)
          assert.deepStrictEqual(
            snapshot.releases[0]?.collaborators.map(({ displayName, role }) => ({ displayName, role })),
            [
              { displayName: "Ada Lovelace", role: "release-owner" },
              { displayName: "Grace Hopper", role: "release-approver" }
            ]
          )
        }).pipe(Effect.provide(releaseServices(config)))
      )
    }).pipe(Effect.provide([NodeServices.layer, NodeCrypto.layer]), Effect.scoped))

  it.effect("retains an earlier committed page when a later provider page fails", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      const outcome = yield* runScenario(scenarioResponses([
        success(releasePage(true, "checkpoint-1", "payments-api", true)),
        { _tag: "authentication" }
      ]))
      assert.deepStrictEqual(outcome, { _tag: "source-unavailable", releaseId: RELEASE_ID })
      assert.strictEqual((yield* persistence.pluginRuntime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)).revision, 1)
      assert.lengthOf(yield* persistence.pluginRuntime.getCache(WORKSPACE_ID, PLUGIN_ID, STREAM), 3)
      const release = yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)
      assert.strictEqual(release.release.freshness._tag, "current")
      assert.strictEqual(
        (yield* persistence.pluginRuntime.getRuntime(WORKSPACE_ID, PLUGIN_ID)).health._tag,
        "unavailable"
      )
    })))

  it.effect("preserves recent cache on failure and marks it stale only after its threshold", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      yield* runScenario(scenario(success(releasePage())))

      yield* TestClock.setTime(epochMillis(RECENT_FAILURE_AT))
      const recent = yield* runScenario(scenario({ _tag: "authentication" }, RECENT_FAILURE_AT, "checkpoint-1"))
      assert.strictEqual(recent._tag, "source-unavailable")
      const preserved = yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)
      assert.strictEqual(preserved.revision, 1)
      assert.strictEqual(preserved.release.freshness._tag, "current")
      assert.strictEqual(
        (yield* persistence.pluginRuntime.getRuntime(WORKSPACE_ID, PLUGIN_ID)).health._tag,
        "unavailable"
      )

      yield* TestClock.setTime(epochMillis(STALE_FAILURE_AT))
      const stale = yield* runScenario(scenario({ _tag: "authentication" }, STALE_FAILURE_AT, "checkpoint-1"))
      assert.strictEqual(stale._tag, "source-unavailable")
      const projected = yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)
      assert.strictEqual(projected.revision, 2)
      assert.strictEqual(projected.release.freshness._tag, "stale")
      assert.strictEqual((yield* persistence.pluginRuntime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)).revision, 1)
      assert.lengthOf(yield* persistence.pluginRuntime.getCache(WORKSPACE_ID, PLUGIN_ID, STREAM), 3)
    })))

  it.effect("appends a recovery revision only when freshness crosses its boundary", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      yield* runScenario(scenario(success(releasePage())))

      yield* TestClock.setTime(epochMillis(RECENT_FAILURE_AT))
      assert.strictEqual(yield* recoverFakeReleaseProjection(input), RELEASE_ID)
      assert.strictEqual((yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)).revision, 1)

      yield* TestClock.setTime(epochMillis(STALE_BOUNDARY_AT))
      assert.strictEqual(yield* recoverFakeReleaseProjection(input), RELEASE_ID)
      const atBoundary = yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)
      assert.strictEqual(atBoundary.revision, 1)
      assert.strictEqual(atBoundary.release.freshness._tag, "current")
      assert.strictEqual(atBoundary.release.freshness.provenance._tag, "provider")

      yield* TestClock.setTime(epochMillis(STALE_BOUNDARY_CROSSED_AT))
      assert.strictEqual(yield* recoverFakeReleaseProjection(input), RELEASE_ID)
      const firstStale = yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)
      assert.strictEqual(firstStale.revision, 2)
      assert.strictEqual(firstStale.release.freshness._tag, "stale")
      assert.strictEqual(DateTime.formatIso(firstStale.release.updatedAt), STALE_BOUNDARY_CROSSED_AT)
      if (firstStale.release.freshness._tag === "stale") {
        assert.isDefined(firstStale.release.freshness.evaluatedAt)
        if (firstStale.release.freshness.evaluatedAt !== undefined) {
          assert.strictEqual(
            DateTime.formatIso(firstStale.release.freshness.evaluatedAt),
            STALE_BOUNDARY_CROSSED_AT
          )
        }
      }

      yield* TestClock.setTime(epochMillis(STALE_FAILURE_AT))
      assert.strictEqual(yield* recoverFakeReleaseProjection(input), RELEASE_ID)
      const repeatedStale = yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)
      assert.strictEqual(repeatedStale.revision, 2)
      assert.strictEqual(repeatedStale.release.freshness._tag, "stale")
    })))

  it.effect("merges a synchronized identity without erasing identities from other plugins", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      const existing = Schema.decodeSync(Person)({
        personId: OWNER_ID,
        displayName: "Ada Lovelace",
        avatar: { _tag: "initials", text: "AL" },
        isActive: true,
        sourceIdentities: [{
          pluginConnectionId: CODECOMMIT_PLUGIN_ID,
          providerId: "codecommit",
          vendorPersonId: VendorImmutableId.make("codecommit-user-ada")
        }]
      })
      yield* persistence.people.createPerson(WORKSPACE_ID, existing, T0)
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      yield* runScenario(scenario(success(releasePage())))

      const person = (yield* persistence.people.getPerson(WORKSPACE_ID, OWNER_ID)).person
      assert.deepStrictEqual(person.sourceIdentities, [
        {
          pluginConnectionId: CODECOMMIT_PLUGIN_ID,
          providerId: "codecommit",
          vendorPersonId: VendorImmutableId.make("codecommit-user-ada")
        },
        {
          pluginConnectionId: PLUGIN_ID,
          providerId: "jira",
          vendorPersonId: VendorImmutableId.make("person-ada")
        }
      ])
    })))

  it.effect("merges identities without letting an older projection overwrite newer person fields", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      const existing = Schema.decodeSync(Person)({
        personId: OWNER_ID,
        displayName: "New Owner",
        avatar: { _tag: "initials", text: derivePersonInitials("New Owner") },
        isActive: true,
        sourceIdentities: [{
          pluginConnectionId: CODECOMMIT_PLUGIN_ID,
          providerId: "codecommit",
          vendorPersonId: VendorImmutableId.make("codecommit-user-owner")
        }]
      })
      yield* persistence.people.createPerson(WORKSPACE_ID, existing, EXISTING_PERSON_UPDATED_AT)

      yield* runScenario(scenario(success(releasePage(true, "checkpoint-1", "payments-api", false, "Old Owner"))))

      const afterOlderProjection = yield* persistence.people.getPerson(WORKSPACE_ID, OWNER_ID)
      assert.strictEqual(afterOlderProjection.person.displayName, "New Owner")
      assert.strictEqual(
        DateTime.formatIso(afterOlderProjection.updatedAt),
        DateTime.formatIso(EXISTING_PERSON_UPDATED_AT)
      )
      assert.deepStrictEqual(afterOlderProjection.person.sourceIdentities, [
        {
          pluginConnectionId: CODECOMMIT_PLUGIN_ID,
          providerId: "codecommit",
          vendorPersonId: VendorImmutableId.make("codecommit-user-owner")
        },
        {
          pluginConnectionId: PLUGIN_ID,
          providerId: "jira",
          vendorPersonId: VendorImmutableId.make("person-ada")
        }
      ])

      const newerPage = releasePage(true, "checkpoint-2", "payments-api", false, "Newest Owner")
      const newerOwnerPage = {
        ...newerPage,
        events: newerPage.events.map((event) =>
          event._tag === "UpsertPerson" && event.vendorPersonId === "person-ada"
            ? {
              ...event,
              eventId: "person-event-3",
              observedAt: "2026-07-16T09:01:00.000Z",
              revision: "person-r2"
            }
            : event
        )
      }
      yield* runScenario(scenario(
        success(newerOwnerPage),
        NEWER_PERSON_UPDATED_AT,
        "checkpoint-1"
      ))
      const afterNewerProjection = yield* persistence.people.getPerson(WORKSPACE_ID, OWNER_ID)
      assert.strictEqual(afterNewerProjection.person.displayName, "Newest Owner")
      assert.strictEqual(DateTime.formatIso(afterNewerProjection.updatedAt), NEWER_PERSON_UPDATED_AT)
    })))

  it.effect("requires a terminal page and keeps the committed prefix as last-valid cache", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      const outcome = yield* runScenario(scenarioResponses([
        success(releasePage(true, "checkpoint-1", "payments-api", true))
      ]))
      assert.deepStrictEqual(outcome, { _tag: "source-unavailable", releaseId: RELEASE_ID })
      assert.strictEqual((yield* persistence.pluginRuntime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)).revision, 1)
      assert.strictEqual(
        (yield* persistence.pluginRuntime.getRuntime(WORKSPACE_ID, PLUGIN_ID)).health._tag,
        "unavailable"
      )
    })))

  it.effect("rejects a source timestamp beyond the checked-at boundary before checkpoint advance", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      const futurePage = releasePage()
      const attempted = yield* runScenario(scenario(success({
        ...futurePage,
        events: futurePage.events.map((event) => ({ ...event, observedAt: STALE_FAILURE_AT }))
      })))
      assert.deepStrictEqual(attempted, { _tag: "source-unavailable", releaseId: null })
      assert.isTrue(Result.isFailure(
        yield* persistence.pluginRuntime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM).pipe(Effect.result)
      ))
    })))

  it.effect("rejects a second release identity before committing its later page", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      const nextRelease = releasePage(true, "checkpoint-2")
      const outcome = yield* runScenario(scenarioResponses([
        success(releasePage(true, "checkpoint-1", "payments-api", true)),
        success({
          ...nextRelease,
          events: nextRelease.events.map((event) =>
            event._tag === "UpsertEntity"
              ? {
                ...event,
                vendorImmutableId: "provider-release-43",
                attributes: { ...event.attributes, releaseId: OTHER_RELEASE_ID }
              }
              : event
          )
        })
      ]))
      assert.deepStrictEqual(outcome, { _tag: "source-unavailable", releaseId: RELEASE_ID })
      assert.strictEqual((yield* persistence.pluginRuntime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)).revision, 1)
      assert.isTrue(Result.isFailure(
        yield* persistence.releases.get(WORKSPACE_ID, OTHER_RELEASE_ID).pipe(Effect.result)
      ))
    })))

  it.effect("rejects any page emitted after a terminal page", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      const outcome = yield* runScenario(scenarioResponses([
        success(releasePage()),
        success(releasePage(true, "checkpoint-2"))
      ]))
      assert.deepStrictEqual(outcome, { _tag: "source-unavailable", releaseId: RELEASE_ID })
      const stream = yield* persistence.pluginRuntime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)
      assert.strictEqual(stream.revision, 1)
      assert.strictEqual(stream.checkpointJson, "\"checkpoint-1\"")
    })))

  it.effect("rejects a release tombstone before checkpoint, cache, or projection advance", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      yield* runScenario(scenario(success(releasePage())))
      const tombstonePage = {
        checkpointAfterPage: "checkpoint-2",
        hasMore: false,
        events: [{
          _tag: "TombstoneEntity",
          eventId: "release-tombstone-1",
          observedAt: SYNCHRONIZED_AT,
          revision: "release-r2",
          entityType: "release",
          vendorImmutableId: "provider-release-42",
          reason: "Removed upstream"
        }]
      }
      const outcome = yield* runScenario(
        scenario(success(tombstonePage), SYNCHRONIZED_AT, "checkpoint-1")
      )

      assert.deepStrictEqual(outcome, { _tag: "source-unavailable", releaseId: RELEASE_ID })
      const stream = yield* persistence.pluginRuntime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)
      assert.strictEqual(stream.revision, 1)
      assert.strictEqual(stream.checkpointJson, "\"checkpoint-1\"")
      assert.lengthOf(yield* persistence.pluginRuntime.getCache(WORKSPACE_ID, PLUGIN_ID, STREAM), 3)
      assert.strictEqual((yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)).revision, 1)
    })))

  it.effect("reconciles a crash-committed cache before an unavailable provider is called", () =>
    Effect.gen(function*() {
      const config = yield* makePersistenceTestConfig("control-center-release-crash-")
      yield* Effect.scoped(
        Effect.gen(function*() {
          const persistence = yield* setup
          const runtime = yield* persistence.pluginRuntime.getRuntime(WORKSPACE_ID, PLUGIN_ID)
          const healthy = yield* Schema.decodeUnknownEffect(PluginHealth)({
            _tag: "healthy",
            checkedAt: SYNCHRONIZED_AT
          })
          yield* persistence.pluginRuntime.recordHealth(WORKSPACE_ID, PLUGIN_ID, runtime.revision, healthy, 0)
          const page = yield* Schema.decodeUnknownEffect(PluginSyncPageV1)(releasePage())
          yield* persistence.pluginRuntime.commitNormalizedPage(
            WORKSPACE_ID,
            PLUGIN_ID,
            "jira",
            STREAM,
            0,
            page,
            healthy.checkedAt,
            healthy
          )
          const afterHealthy = yield* persistence.pluginRuntime.getRuntime(WORKSPACE_ID, PLUGIN_ID)
          const unavailable = yield* Schema.decodeUnknownEffect(PluginHealth)({
            _tag: "unavailable",
            checkedAt: RECENT_FAILURE_AT,
            failureClass: "outage",
            retryAt: null,
            safeMessage: "Provider is temporarily unavailable."
          })
          yield* persistence.pluginRuntime.recordHealth(
            WORKSPACE_ID,
            PLUGIN_ID,
            afterHealthy.revision,
            unavailable,
            1
          )
          assert.isTrue(Result.isFailure(
            yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID).pipe(Effect.result)
          ))
        }).pipe(Effect.provide(releaseServices(config)))
      )

      yield* Effect.scoped(
        Effect.gen(function*() {
          const persistence = yield* Persistence
          assert.strictEqual(
            (yield* persistence.pluginRuntime.getRuntime(WORKSPACE_ID, PLUGIN_ID)).health._tag,
            "unavailable"
          )
          yield* TestClock.setTime(epochMillis(STALE_FAILURE_AT))
          const recoveredId = yield* recoverFakeReleaseProjection(input)
          assert.strictEqual(recoveredId, RELEASE_ID)
          const recovered = yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)
          assert.strictEqual(recovered.revision, 1)
          assert.strictEqual(recovered.release.freshness._tag, "stale")
          assert.strictEqual(recovered.release.freshness.pluginHealth._tag, "healthy")
          assert.strictEqual(recovered.release.freshness.provenance._tag, "cache")

          const unavailableScenario = {
            ...scenario({ _tag: "authentication" }, STALE_FAILURE_AT, "checkpoint-1"),
            health: { _tag: "authentication" }
          } satisfies FakePluginScenario
          const outcome = yield* runScenarioFromMap(unavailableScenario)
          assert.deepStrictEqual(outcome, { _tag: "source-unavailable", releaseId: RELEASE_ID })
          const release = yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)
          assert.strictEqual(release.revision, 2)
          assert.strictEqual(release.release.freshness._tag, "stale")
          assert.strictEqual(release.release.freshness.pluginHealth._tag, "unavailable")
          assert.strictEqual(release.release.freshness.provenance._tag, "cache")
        }).pipe(Effect.provide(releaseServices(config)))
      )
    }).pipe(Effect.provide([NodeServices.layer, NodeCrypto.layer]), Effect.scoped))

  it.effect("does not churn release revisions during cache-first restart reconciliation", () =>
    Effect.gen(function*() {
      const config = yield* makePersistenceTestConfig("control-center-release-restart-")
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      yield* Effect.scoped(
        Effect.gen(function*() {
          yield* setup
          yield* runScenario(scenario(success(releasePage())))
        }).pipe(Effect.provide(releaseServices(config)))
      )

      yield* Effect.scoped(
        Effect.gen(function*() {
          const persistence = yield* Persistence
          const outcome = yield* runScenarioFromMap(
            scenario(success(releasePage(true, "checkpoint-2")), SYNCHRONIZED_AT, "checkpoint-1")
          )
          assert.deepStrictEqual(outcome, {
            _tag: "synchronized",
            pagesCommitted: 1,
            releaseId: RELEASE_ID
          })
          assert.strictEqual((yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)).revision, 1)
        }).pipe(Effect.provide(releaseServices(config)))
      )
    }).pipe(Effect.provide([NodeServices.layer, NodeCrypto.layer]), Effect.scoped))

  it.effect("marks a crash-left attempt interrupted before a restarted synchronization succeeds", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      const openAttempt = yield* persistence.pluginRuntime.beginSyncAttempt(
        WORKSPACE_ID,
        PLUGIN_ID,
        "jira",
        STREAM,
        Schema.decodeSync(UtcTimestamp)(SYNCHRONIZED_AT)
      )
      assert.strictEqual(openAttempt.attemptSequence, 1)

      const outcome = yield* runScenarioFromMap(scenario(success(releasePage())))
      assert.deepStrictEqual(outcome, {
        _tag: "synchronized",
        pagesCommitted: 1,
        releaseId: RELEASE_ID
      })
      const attempts = yield* persistence.pluginRuntime.listSyncAttempts(WORKSPACE_ID, PLUGIN_ID, STREAM)
      assert.deepStrictEqual(
        attempts.map(({ attemptSequence, endingRevision, outcome, pagesCommitted }) => ({
          attemptSequence,
          endingRevision,
          outcome,
          pagesCommitted
        })),
        [
          { attemptSequence: 1, endingRevision: 0, outcome: "interrupted", pagesCommitted: 0 },
          { attemptSequence: 2, endingRevision: 1, outcome: "synchronized", pagesCommitted: 1 }
        ]
      )
    })))

  it.effect("keeps the last-valid projection when a resumed provider page is malformed", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      yield* runScenario(scenario(success(releasePage())))

      const outcome = yield* runScenarioFromMap(
        scenario(success(releasePage(true, "checkpoint-2", " ")), SYNCHRONIZED_AT, "checkpoint-1")
      )
      assert.deepStrictEqual(outcome, { _tag: "source-unavailable", releaseId: RELEASE_ID })
      assert.strictEqual((yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)).revision, 1)
      assert.strictEqual((yield* persistence.pluginRuntime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)).revision, 1)
      const runtime = yield* persistence.pluginRuntime.getRuntime(WORKSPACE_ID, PLUGIN_ID)
      assert.strictEqual(runtime.health._tag, "unavailable")
      if (runtime.health._tag === "unavailable") {
        assert.strictEqual(runtime.health.failureClass, "malformed-response")
      }
    })))

  it.effect("supports a release page followed by its people on the terminal page", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      const complete = releasePage()
      const outcome = yield* runScenario(scenarioResponses([
        success({
          ...complete,
          checkpointAfterPage: "checkpoint-people-pending",
          hasMore: true,
          events: complete.events.filter(({ _tag }) => _tag === "UpsertEntity")
        }),
        success({
          checkpointAfterPage: "checkpoint-people-complete",
          hasMore: false,
          events: complete.events.filter(({ _tag }) => _tag === "UpsertPerson")
        })
      ]))
      assert.deepStrictEqual(outcome, {
        _tag: "synchronized",
        pagesCommitted: 2,
        releaseId: RELEASE_ID
      })
      assert.strictEqual((yield* persistence.pluginRuntime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)).revision, 2)
      assert.lengthOf((yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)).release.roleAssignments, 2)
    })))

  it.effect("keeps a pending release page when the provider fails before its people page", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      const complete = releasePage()
      const outcome = yield* runScenario(scenarioResponses([
        success({
          ...complete,
          checkpointAfterPage: "checkpoint-people-pending",
          hasMore: true,
          events: complete.events.filter(({ _tag }) => _tag === "UpsertEntity")
        }),
        { _tag: "authentication" }
      ]))
      assert.deepStrictEqual(outcome, { _tag: "source-unavailable", releaseId: null })
      assert.strictEqual((yield* persistence.pluginRuntime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)).revision, 1)
      assert.lengthOf(yield* persistence.pluginRuntime.getCache(WORKSPACE_ID, PLUGIN_ID, STREAM), 1)
      assert.isTrue(Result.isFailure(
        yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID).pipe(Effect.result)
      ))
    })))

  it.effect("rejects conflicting collaborator aliases within the initial page before commit", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      const conflicting = releasePage()
      const outcome = yield* runScenario(scenario(success({
        ...conflicting,
        events: conflicting.events.map((event) => {
          if (event._tag !== "UpsertEntity" || event.attributes === undefined) return event
          return {
            ...event,
            attributes: {
              ...event.attributes,
              collaborators: event.attributes.collaborators.map((collaborator) =>
                collaborator.role === "release-approver"
                  ? { ...collaborator, vendorPersonId: "person-ada" }
                  : collaborator
              )
            }
          }
        })
      })))
      assert.deepStrictEqual(outcome, { _tag: "source-unavailable", releaseId: null })
      assert.isTrue(Result.isFailure(
        yield* persistence.pluginRuntime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM).pipe(Effect.result)
      ))
      assert.lengthOf(yield* persistence.pluginRuntime.getCache(WORKSPACE_ID, PLUGIN_ID, STREAM), 0)
    })))

  it.effect("rejects a collaborator identity already owned by another durable person before commit", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      const conflictingOwner = Schema.decodeSync(Person)({
        personId: OWNER_ID,
        displayName: "Ada Lovelace",
        avatar: { _tag: "initials", text: "AL" },
        isActive: true,
        sourceIdentities: [{
          pluginConnectionId: PLUGIN_ID,
          providerId: "jira",
          vendorPersonId: "person-grace"
        }]
      })
      yield* persistence.people.createPerson(WORKSPACE_ID, conflictingOwner, T0)
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      const outcome = yield* runScenario(scenario(success(releasePage())))
      assert.deepStrictEqual(outcome, { _tag: "source-unavailable", releaseId: null })
      assert.isTrue(Result.isFailure(
        yield* persistence.pluginRuntime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM).pipe(Effect.result)
      ))
      assert.lengthOf(yield* persistence.pluginRuntime.getCache(WORKSPACE_ID, PLUGIN_ID, STREAM), 0)
    })))

  it.effect("classifies a conflicting replay event as malformed source data and retains last-valid cache", () =>
    withPersistence(Effect.gen(function*() {
      const persistence = yield* setup
      yield* TestClock.setTime(epochMillis(SYNCHRONIZED_AT))
      yield* runScenario(scenario(success(releasePage())))
      const replay = releasePage(true, "checkpoint-2")
      const outcome = yield* runScenario(scenario(
        success({
          ...replay,
          events: replay.events.map((event) =>
            event._tag === "UpsertPerson" && event.vendorPersonId === "person-ada"
              ? { ...event, displayName: "Ada Byron" }
              : event
          )
        }),
        SYNCHRONIZED_AT,
        "checkpoint-1"
      ))
      assert.deepStrictEqual(outcome, { _tag: "source-unavailable", releaseId: RELEASE_ID })
      assert.strictEqual((yield* persistence.pluginRuntime.getStream(WORKSPACE_ID, PLUGIN_ID, STREAM)).revision, 1)
      assert.strictEqual((yield* persistence.releases.get(WORKSPACE_ID, RELEASE_ID)).revision, 1)
      const runtime = yield* persistence.pluginRuntime.getRuntime(WORKSPACE_ID, PLUGIN_ID)
      assert.strictEqual(runtime.health._tag, "unavailable")
      if (runtime.health._tag === "unavailable") {
        assert.strictEqual(runtime.health.failureClass, "malformed-response")
      }
    })))
})
