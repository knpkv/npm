import * as NodeCrypto from "@effect/platform-node/NodeCrypto"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, describe, it } from "@effect/vitest"
import type * as Digest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"

import { DomainEventId, EventCursor, PluginConnectionId, ReleaseId } from "../../src/domain/identifiers.js"
import { Release } from "../../src/domain/release.js"
import { deriveReleaseRelay } from "../../src/domain/releaseRelay.js"
import { Database, databaseLayer } from "../../src/server/persistence/Database.js"
import { SourceIdentityMismatchError } from "../../src/server/persistence/errors.js"
import { Persistence, persistenceLayer } from "../../src/server/persistence/Persistence.js"
import {
  type AppendDomainEventInput,
  DomainEventDedupeKey
} from "../../src/server/persistence/repositories/domainEventModels.js"
import { DomainEventRepository } from "../../src/server/persistence/repositories/domainEventRepository.js"
import { PluginConnectionDisplayName, WorkspaceName } from "../../src/server/persistence/repositories/models.js"
import { PluginConnectionRepository } from "../../src/server/persistence/repositories/pluginConnectionRepository.js"
import { QuarantineRepository } from "../../src/server/persistence/repositories/quarantineRepository.js"
import { ReleaseRepository } from "../../src/server/persistence/repositories/releaseRepository.js"
import { WorkspaceRepository } from "../../src/server/persistence/repositories/workspaceRepository.js"
import { fixtureTimestamps, fixtureWorkspaceIds, makePersistenceTestConfig, readStoredDigests } from "./fixtures.js"

const WORKSPACE_A = fixtureWorkspaceIds.alpha
const WORKSPACE_B = fixtureWorkspaceIds.beta
const CREATED_AT = fixtureTimestamps.created

const eventId = (suffix: string) => Schema.decodeSync(DomainEventId)(`01890f6f-6d6a-7cc0-98d2-${suffix}`)

const makeEventInput = (
  suffix: string,
  dedupeKey: string,
  reason: AppendDomainEventInput["payload"]["reason"] = "release-projection"
): AppendDomainEventInput => ({
  dedupeKey: DomainEventDedupeKey.make(dedupeKey),
  schemaVersion: 1,
  eventId: eventId(suffix),
  eventType: "portfolio-invalidated",
  occurredAt: CREATED_AT,
  causationId: null,
  correlationId: null,
  metadata: {},
  payload: { reason }
})

const createWorkspaces = Effect.gen(function*() {
  const workspaces = yield* WorkspaceRepository
  yield* workspaces.create(WORKSPACE_A, {
    displayName: WorkspaceName.make("Payments"),
    createdAt: CREATED_AT
  })
  yield* workspaces.create(WORKSPACE_B, {
    displayName: WorkspaceName.make("Identity"),
    createdAt: CREATED_AT
  })
})

const withEventRepositories = <Success, Failure>(
  use: Effect.Effect<
    Success,
    Failure,
    | Digest.Digest
    | Database
    | DomainEventRepository
    | PluginConnectionRepository
    | QuarantineRepository
    | ReleaseRepository
    | WorkspaceRepository
  >
) =>
  Effect.gen(function*() {
    const config = yield* makePersistenceTestConfig("control-center-domain-events-")
    const database = databaseLayer(config)
    const foundation = QuarantineRepository.layer.pipe(Layer.provideMerge(database))
    const events = DomainEventRepository.layer.pipe(Layer.provide(foundation))
    const workspaces = WorkspaceRepository.layer.pipe(Layer.provide(foundation))
    const connections = PluginConnectionRepository.layer.pipe(Layer.provide(foundation))
    const releases = ReleaseRepository.layer.pipe(Layer.provide(foundation))
    const services = yield* Layer.build(Layer.mergeAll(foundation, events, workspaces, connections, releases))
    return yield* use.pipe(Effect.provide(services))
  }).pipe(Effect.provide([NodeServices.layer, NodeCrypto.layer]), Effect.scoped)

describe("DomainEventRepository", () => {
  it.effect("reads a bounded newest-first health history without crossing connections", () =>
    withEventRepositories(Effect.gen(function*() {
      yield* createWorkspaces
      const events = yield* DomainEventRepository
      const connectionId = PluginConnectionId.make("01890f6f-6d6a-7cc0-98d2-000000000091")
      const otherConnectionId = PluginConnectionId.make("01890f6f-6d6a-7cc0-98d2-000000000092")
      const connections = yield* PluginConnectionRepository
      for (const pluginConnectionId of [connectionId, otherConnectionId]) {
        yield* connections.create(WORKSPACE_A, {
          pluginConnectionId,
          providerId: "jira",
          displayName: PluginConnectionDisplayName.make("Fixture source"),
          isEnabled: true,
          createdAt: CREATED_AT
        })
      }
      for (const index of [1, 2, 3]) {
        yield* events.append(WORKSPACE_A, {
          ...makeEventInput(String(index).padStart(12, "0"), `health-${index}`, "plugin-health"),
          metadata: { pluginConnectionId: connectionId },
          payload: {
            reason: "plugin-health",
            pluginHealth: index === 1
              ? { healthState: "healthy", failureClass: null }
              : { healthState: "unavailable", failureClass: "authentication" }
          }
        })
      }
      yield* events.append(WORKSPACE_A, {
        ...makeEventInput("000000000004", "other-connection", "plugin-health"),
        metadata: { pluginConnectionId: otherConnectionId }
      })
      for (const index of [5, 6, 7, 8]) {
        yield* events.append(WORKSPACE_A, {
          ...makeEventInput(String(index).padStart(12, "0"), `projection-${index}`),
          metadata: { pluginConnectionId: connectionId }
        })
      }
      const bounded = yield* events.readPluginHealthHistory(WORKSPACE_A, connectionId, 2)
      assert.deepStrictEqual(bounded.events.map((event) => event.eventCursor), [3, 2])
      assert.isFalse(bounded.isComplete)
      const complete = yield* events.readPluginHealthHistory(WORKSPACE_A, connectionId, 128)
      assert.deepStrictEqual(complete.events.map((event) => event.eventCursor), [3, 2, 1])
      assert.isTrue(complete.isComplete)
    })))

  it.effect("reads only the latest release-scoped readiness outcome and resolves failures after success", () =>
    withEventRepositories(
      Effect.gen(function*() {
        yield* createWorkspaces
        const events = yield* DomainEventRepository
        const releaseId = ReleaseId.make("01890f6f-6d6a-7cc0-98d2-000000000951")
        const otherReleaseId = ReleaseId.make("01890f6f-6d6a-7cc0-98d2-000000000952")
        const releases = yield* ReleaseRepository
        for (
          const { id, workspaceId } of [{ workspaceId: WORKSPACE_A, id: releaseId }, {
            workspaceId: WORKSPACE_A,
            id: otherReleaseId
          }, { workspaceId: WORKSPACE_B, id: releaseId }]
        ) {
          yield* releases.create(
            workspaceId,
            Schema.decodeUnknownSync(Schema.toType(Release))({
              id,
              workspaceId,
              serviceName: "fixture-service",
              version: "1.0.0",
              lifecycle: "candidate",
              relay: deriveReleaseRelay(id),
              targetEnvironmentIds: [],
              roleAssignments: [],
              sourceRevisions: [],
              createdAt: CREATED_AT,
              updatedAt: CREATED_AT,
              freshness: {
                _tag: "unavailable",
                pluginHealth: { _tag: "disabled", checkedAt: CREATED_AT },
                provenance: {
                  _tag: "none",
                  pluginConnectionId: PluginConnectionId.make("01890f6f-6d6a-7cc0-98d2-000000000958")
                },
                sourceObservedAt: null,
                staleAfterSeconds: 300,
                synchronizedAt: null
              }
            })
          )
        }
        const failure = {
          ...makeEventInput("000000000953", "readiness-failure"),
          metadata: { releaseId },
          payload: {
            reason: "readiness-failed",
            readinessFailure: {
              operation: "publish",
              diagnosticCode: "readiness-publication-failed",
              invalidationRevision: 1,
              retryAt: CREATED_AT
            }
          }
        } satisfies AppendDomainEventInput
        yield* events.append(WORKSPACE_A, failure)
        yield* events.append(WORKSPACE_B, { ...failure, eventId: eventId("000000000954") })
        yield* events.append(WORKSPACE_A, {
          ...makeEventInput("000000000955", "other-readiness", "readiness-changed"),
          metadata: { releaseId: otherReleaseId }
        })
        yield* events.append(WORKSPACE_A, {
          ...makeEventInput("000000000956", "later-health", "plugin-health"),
          metadata: { releaseId }
        })
        const unresolved = yield* events.readLatestReadinessOutcomes(WORKSPACE_A, [releaseId])
        assert.deepEqual(unresolved.map(({ eventId }) => eventId), [failure.eventId])
        assert.isEmpty(yield* events.readLatestReadinessOutcomes(WORKSPACE_A, []))
        const success = yield* events.append(WORKSPACE_A, {
          ...makeEventInput("000000000957", "readiness-success", "readiness-changed"),
          metadata: { releaseId }
        })
        const resolved = yield* events.readLatestReadinessOutcomes(WORKSPACE_A, [releaseId])
        assert.deepEqual(resolved.map(({ eventId }) => eventId), [success.eventId])
      })
    ))

  it.effect("assigns ordered workspace-local cursors and starts absent streams at zero", () =>
    withEventRepositories(
      Effect.gen(function*() {
        const events = yield* DomainEventRepository
        const absent = yield* events.streamState(WORKSPACE_A)
        assert.deepStrictEqual(absent, {
          headCursor: EventCursor.make(0),
          prunedThroughCursor: EventCursor.make(0)
        })

        yield* createWorkspaces
        const alphaOne = yield* events.append(
          WORKSPACE_A,
          makeEventInput("000000000101", "alpha:one")
        )
        const betaOne = yield* events.append(
          WORKSPACE_B,
          makeEventInput("000000000102", "beta:one")
        )
        const alphaTwo = yield* events.append(
          WORKSPACE_A,
          makeEventInput("000000000103", "alpha:two", "plugin-health")
        )

        assert.strictEqual(alphaOne.eventCursor, 1)
        assert.strictEqual(betaOne.eventCursor, 1)
        assert.strictEqual(alphaTwo.eventCursor, 2)

        const alphaPage = yield* events.pageAfter(WORKSPACE_A, EventCursor.make(0), 128)
        assert.strictEqual(alphaPage._tag, "page")
        if (alphaPage._tag === "page") {
          assert.deepStrictEqual(
            alphaPage.events.map(({ eventId: id }) => id),
            [alphaOne.eventId, alphaTwo.eventId]
          )
          assert.strictEqual(alphaPage.headCursor, 2)
          assert.strictEqual(alphaPage.nextCursor, 2)
          assert.strictEqual(alphaPage.prunedThroughCursor, 0)
        }

        const betaPage = yield* events.pageAfter(WORKSPACE_B, EventCursor.make(0), 128)
        assert.strictEqual(betaPage._tag, "page")
        if (betaPage._tag === "page") {
          assert.deepStrictEqual(betaPage.events.map(({ eventId: id }) => id), [betaOne.eventId])
          assert.strictEqual(betaPage.headCursor, 1)
          assert.strictEqual(betaPage.nextCursor, 1)
          assert.strictEqual(betaPage.prunedThroughCursor, 0)
        }
        assert.deepStrictEqual(yield* readStoredDigests, {
          "domain_events.payload_digest": [
            "253a14fd1dc5e1bf80825e1c56ee6335eeba687084ca264b7558ae3f6247f118",
            "28eff2b5f186c337b91313e6016867761e42c158f689535c9e9b6251f537439a"
          ]
        })
      })
    ))

  it.effect("rolls back event allocation through the public persistence transaction", () =>
    Effect.gen(function*() {
      const config = yield* makePersistenceTestConfig("control-center-domain-event-rollback-")
      yield* Effect.gen(function*() {
        const persistence = yield* Persistence
        yield* persistence.workspaces.create(WORKSPACE_A, {
          displayName: WorkspaceName.make("Payments"),
          createdAt: CREATED_AT
        })

        const outcome = yield* persistence.transact(
          persistence.events.append(
            WORKSPACE_A,
            makeEventInput("000000000111", "rollback:one")
          ).pipe(Effect.andThen(Effect.fail("injected rollback")))
        ).pipe(Effect.result)
        assert.isTrue(Result.isFailure(outcome))
        assert.strictEqual((yield* persistence.events.streamState(WORKSPACE_A)).headCursor, 0)

        const page = yield* persistence.events.pageAfter(WORKSPACE_A, EventCursor.make(0), 128)
        assert.strictEqual(page._tag, "page")
        if (page._tag === "page") assert.deepStrictEqual(page.events, [])
      }).pipe(Effect.provide(persistenceLayer(config)))
    }).pipe(Effect.provide([NodeServices.layer, NodeCrypto.layer]), Effect.scoped))

  it.effect("deduplicates semantic retries and rejects conflicting or split identities", () =>
    withEventRepositories(
      Effect.gen(function*() {
        yield* createWorkspaces
        const events = yield* DomainEventRepository
        const firstInput = makeEventInput("000000000121", "identity:first")
        const secondInput = makeEventInput(
          "000000000122",
          "identity:second",
          "plugin-health"
        )
        const first = yield* events.append(WORKSPACE_A, firstInput)
        const second = yield* events.append(WORKSPACE_A, secondInput)

        const retry = yield* events.append(WORKSPACE_A, {
          ...firstInput,
          eventId: eventId("000000000123")
        })
        assert.strictEqual(retry.eventId, first.eventId)
        assert.strictEqual(retry.eventCursor, first.eventCursor)

        const semanticConflict = yield* events.append(WORKSPACE_A, {
          ...firstInput,
          eventId: eventId("000000000124"),
          payload: { reason: "plugin-health" }
        }).pipe(Effect.result)
        assert.isTrue(Result.isFailure(semanticConflict))
        if (Result.isFailure(semanticConflict)) {
          assert.instanceOf(semanticConflict.failure, SourceIdentityMismatchError)
        }

        const splitIdentity = yield* events.append(WORKSPACE_A, {
          ...secondInput,
          eventId: first.eventId
        }).pipe(Effect.result)
        assert.isTrue(Result.isFailure(splitIdentity))
        if (Result.isFailure(splitIdentity)) {
          assert.instanceOf(splitIdentity.failure, SourceIdentityMismatchError)
        }
        assert.strictEqual((yield* events.streamState(WORKSPACE_A)).headCursor, 2)
        assert.strictEqual(second.eventCursor, 2)
      })
    ))

  it.effect("reports retention, cursor-ahead, and missing-row replay resets", () =>
    withEventRepositories(
      Effect.gen(function*() {
        yield* createWorkspaces
        const database = yield* Database
        const events = yield* DomainEventRepository
        for (
          const input of [
            { suffix: "000000000131", dedupeKey: "retention:one" },
            { suffix: "000000000132", dedupeKey: "retention:two" },
            { suffix: "000000000133", dedupeKey: "retention:three" }
          ]
        ) {
          yield* events.append(
            WORKSPACE_A,
            makeEventInput(input.suffix, input.dedupeKey)
          )
        }

        const pruned = yield* events.prune(WORKSPACE_A, EventCursor.make(2), 500)
        assert.deepStrictEqual(pruned, {
          deletedCount: 2,
          prunedThroughCursor: EventCursor.make(2)
        })
        const retention = yield* events.pageAfter(WORKSPACE_A, EventCursor.make(0), 128)
        assert.strictEqual(retention._tag, "reset")
        if (retention._tag === "reset") assert.strictEqual(retention.reason, "retention")
        const retained = yield* events.pageAfter(WORKSPACE_A, EventCursor.make(2), 128)
        assert.strictEqual(retained._tag, "page")
        if (retained._tag === "page") assert.strictEqual(retained.events.length, 1)
        const ahead = yield* events.pageAfter(WORKSPACE_A, EventCursor.make(4), 128)
        assert.strictEqual(ahead._tag, "reset")
        if (ahead._tag === "reset") assert.strictEqual(ahead.reason, "cursor-ahead")

        for (
          const input of [
            { suffix: "000000000134", dedupeKey: "gap:one" },
            { suffix: "000000000135", dedupeKey: "gap:two" },
            { suffix: "000000000136", dedupeKey: "gap:three" }
          ]
        ) {
          yield* events.append(
            WORKSPACE_B,
            makeEventInput(input.suffix, input.dedupeKey)
          )
        }
        yield* database.sql`DELETE FROM domain_events
          WHERE workspace_id = ${WORKSPACE_B} AND event_cursor = 2`
        const gap = yield* events.pageAfter(WORKSPACE_B, EventCursor.make(0), 128)
        assert.strictEqual(gap._tag, "reset")
        if (gap._tag === "reset") assert.strictEqual(gap.reason, "gap")
      })
    ))

  it.effect("quarantines a corrupt retained row and returns a gap reset", () =>
    withEventRepositories(
      Effect.gen(function*() {
        yield* createWorkspaces
        const database = yield* Database
        const events = yield* DomainEventRepository
        const quarantine = yield* QuarantineRepository
        const stored = yield* events.append(
          WORKSPACE_A,
          makeEventInput("000000000141", "corrupt:one")
        )
        yield* database.sql`UPDATE domain_events
          SET payload_json = '{"reason":"plugin-health"}'
          WHERE workspace_id = ${WORKSPACE_A} AND event_cursor = 1`

        const replay = yield* events.pageAfter(WORKSPACE_A, EventCursor.make(0), 128)
        assert.strictEqual(replay._tag, "reset")
        if (replay._tag === "reset") assert.strictEqual(replay.reason, "gap")

        const quarantined = yield* quarantine.list(WORKSPACE_A)
        assert.strictEqual(quarantined.length, 1)
        assert.strictEqual(quarantined[0]?.recordKind, "domain-event")
        assert.strictEqual(quarantined[0]?.recordKey, stored.eventId)
        assert.strictEqual(
          quarantined[0]?.diagnosticCode,
          "domain-event-payload-digest-mismatch"
        )
      })
    ))
})
