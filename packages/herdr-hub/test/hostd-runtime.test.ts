import { NodeCrypto, NodeServices } from "@effect/platform-node"
import { describe, expect, it, layer } from "@effect/vitest"
import { resolveConnectWorkGoal } from "@knpkv/herdr-connect"
import {
  Orchestrator,
  type OrchestratorCommand,
  type OrchestratorLinkedSolDispatchReference,
  OrchestratorReceipt,
  type OrchestratorService,
  sqliteLayer
} from "@knpkv/herdr-coordinator"
import {
  agentConnectTarget,
  type AgentWorkerIdentity,
  FleetOperationError,
  type HostConfiguration,
  type HostOperations,
  JobRecord,
  JobStore,
  makeFleetService,
  standaloneRefusedKinds
} from "@knpkv/herdr-fleet"
import { makeWorkService, type WorkGoalCheckpoint, type WorkService, WorkStore } from "@knpkv/herdr-work"
import { Deferred, Effect, Exit, Layer, Option, Queue, Ref, Result, Schema, Stream } from "effect"
import type { Digest, SecureRandom } from "effect/crypto"
import { TestClock } from "effect/testing"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { HostdOperationsCompositionError } from "../src/errors.js"
import { type HostdOperationsComposer, makeHostdOperations } from "../src/hostd.js"

const config = (repository: string): HostConfiguration => ({
  allowedUsers: ["owner@example.com"],
  applyCommand: null,
  applyMachines: ["SER8"],
  approvalHub: {
    host: "SER8",
    nodeId: "node-ser8",
    url: "https://ser8.example.test:4779/"
  },
  approvalNodes: ["node-ser8"],
  approvalPort: 4779,
  approvalTls: null,
  browserMcpRecoverCommand: null,
  checkCommand: ["true"],
  coordinatorCommand: ["coordinator"],
  crossHost: false,
  herdrCommand: "herdr",
  host: "SER8",
  localPort: 4777,
  machines: [{ host: "SER8", nodeId: "node-ser8" }],
  port: 4778,
  pushAllowedOrigins: ["https://push.example.test"],
  pushSubject: "mailto:owner@example.com",
  repository,
  stateDirectory: repository,
  tailscaleCommand: "tailscale"
})

const worker: AgentWorkerIdentity = {
  agentId: "agent-worker",
  host: "SER8",
  name: "Durable worker",
  paneId: "w1:p2",
  relationship: {
    parentAgentId: "agent-coordinator",
    relation: "delegated"
  }
}

const checkpoint = (occurredAt: number): WorkGoalCheckpoint => ({
  version: "herdr.work.event.v1",
  eventId: `goal-checkpoint-${String(occurredAt)}`,
  occurredAt,
  goal: {
    id: "goal-1",
    title: "Durable hostd dispatch",
    summary: "working",
    detail: "hostd runtime integration test",
    state: "working",
    owner: { id: "owner-1", name: "Owner" },
    repository: { repository: "/repo", branch: "fix/hostd-runtime" },
    spend: null,
    delivery: "local",
    blocker: null,
    connectTarget: null,
    createdAt: occurredAt,
    updatedAt: occurredAt
  }
})

const operationError = (operation: string) => (cause: unknown) =>
  new FleetOperationError({ cause, detail: String(cause), operation })

const command = (
  actor: string,
  activityIdempotencyKey: string,
  payload: Parameters<HostOperations["run"]>[0]
): OrchestratorCommand => ({
  kind: "fleet.job",
  actor,
  activityIdempotencyKey,
  payload
})

const withRuntime = <A, E>(
  path: string,
  use: (
    orchestrator: OrchestratorService,
    work: WorkService
  ) => Effect.Effect<A, E, NodeServices.NodeServices | Digest.Digest | SecureRandom.SecureRandom>
) =>
  Effect.scoped(
    Effect.gen(function*() {
      const store = yield* WorkStore.open(path)
      yield* Effect.addFinalizer(() => Effect.sync(() => store.close()))
      const work = yield* makeWorkService(store)
      const coordinated = Effect.gen(function*() {
        const orchestrator = yield* Orchestrator
        return yield* use(orchestrator, work)
      })
      return yield* coordinated.pipe(
        // This helper is the test application boundary for the SQLite runtime.
        // @effect-diagnostics-next-line strictEffectProvide:off
        Effect.provide(sqliteLayer(path)),
        Effect.scoped
      )
    }).pipe(
      // The test owns the one Node service layer for both durable stores.
      // @effect-diagnostics-next-line strictEffectProvide:off
      Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))
    )
  )

const withTemporaryDatabase = <A, E>(
  use: (root: string, path: string) => Effect.Effect<A, E>
) => {
  const root = mkdtempSync(join(tmpdir(), "hostd-runtime-test-"))
  return use(root, join(root, "approval-app.sqlite")).pipe(
    Effect.ensuring(Effect.sync(() => rmSync(root, { force: true, recursive: true })))
  )
}

describe("hostd runtime operations injection", () => {
  it.effect("returns accepted receipts before durable lifecycle work and binds Sol worker authority", () =>
    withTemporaryDatabase((root, path) =>
      withRuntime(path, (orchestrator, work) =>
        Effect.gen(function*() {
          yield* TestClock.setTime(2_000)
          const releases = yield* Queue.unbounded<void>()
          const completions = yield* Queue.unbounded<Exit.Exit<void, unknown>>()
          const submitCalls = yield* Ref.make(0)
          const fleetWorkerStarts = yield* Ref.make(0)
          const solAuthority = yield* Ref.make(Option.none<OrchestratorLinkedSolDispatchReference>())

          const composeOperations: HostdOperationsComposer = ({ defaultOperations, fork }) =>
            Effect.succeed({
              ...defaultOperations,
              recovery: {
                matches: (payload) => payload.kind === "agent.delegate",
                resume: () => Effect.void
              },
              run: Effect.fn("HostdTest.runAccepted")(function*(
                payload,
                workerStarted,
                jobId,
                actor,
                operationLifecycle
              ) {
                if (payload.kind !== "agent.delegate") {
                  return yield* defaultOperations.run(
                    payload,
                    workerStarted,
                    jobId,
                    actor,
                    operationLifecycle
                  )
                }
                yield* Ref.update(submitCalls, (count) => count + 1)
                const durableCommand = command(actor, `activity:${jobId}`, payload)
                const authority = yield* Ref.get(solAuthority)
                const receipt = yield* (() => {
                  switch (payload.mode) {
                    case "consult":
                      return orchestrator.submitRouted({
                        command: { ...durableCommand, payload: { ...payload, mode: payload.mode } },
                        idempotencyKey: `dispatch:${jobId}`,
                        route: {
                          protocol: "hostd.coordinator.route.v1",
                          action: "dispatch",
                          model: "gpt-5.6-luna",
                          reasoningEffort: "medium",
                          reason: "bounded coordination uses Luna medium",
                          linkedRequestId: null
                        },
                        workLink: null
                      }).pipe(Effect.mapError(operationError("hostd.orchestrator.submit")))
                    case "transition_summary":
                      return orchestrator.submitRouted({
                        command: { ...durableCommand, payload: { ...payload, mode: payload.mode } },
                        idempotencyKey: `dispatch:${jobId}`,
                        route: {
                          protocol: "hostd.coordinator.route.v1",
                          action: "dispatch",
                          model: "gpt-5.6-luna",
                          reasoningEffort: "low",
                          reason: "transition summaries use Luna low",
                          linkedRequestId: null
                        },
                        workLink: null
                      }).pipe(Effect.mapError(operationError("hostd.orchestrator.submit")))
                    case "review":
                    case "work": {
                      // Closures drop narrowing, so keep the Sol mode the switch established.
                      const solMode = payload.mode
                      return Option.match(authority, {
                        onNone: () =>
                          Effect.fail(
                            new FleetOperationError({
                              cause: jobId,
                              detail: "Sol dispatch is missing its failed Luna Work authority",
                              operation: "hostd.orchestrator.submit"
                            })
                          ),
                        onSome: (reference) =>
                          orchestrator.submitSolEscalation({
                            command: {
                              ...durableCommand,
                              // Sol escalations never carry the coordinator-chat channel.
                              payload: {
                                kind: payload.kind,
                                mode: solMode,
                                prompt: payload.prompt,
                                repository: payload.repository
                              }
                            },
                            idempotencyKey: `dispatch:${jobId}`,
                            reason: "failed Luna work requires an explicit linked Sol escalation",
                            reference
                          }).pipe(Effect.mapError(operationError("hostd.orchestrator.submit")))
                      })
                    }
                  }
                })()
                const encodedReceipt = yield* Schema.encodeEffect(
                  Schema.fromJsonString(OrchestratorReceipt)
                )(receipt).pipe(Effect.mapError(operationError("hostd.orchestrator.receipt")))
                yield* operationLifecycle.accepted(encodedReceipt)
                const lifecycle = Effect.gen(function*() {
                  yield* Queue.take(releases)
                  yield* orchestrator.queue(receipt.dispatchRequestId)
                  if (payload.mode === "review" || payload.mode === "work") {
                    const currentAuthority = yield* Ref.get(solAuthority)
                    if (Option.isNone(currentAuthority)) {
                      return yield* new FleetOperationError({
                        cause: receipt.dispatchRequestId,
                        detail: "Sol worker start lost its Work authority",
                        operation: "hostd.orchestrator.worker_started"
                      })
                    }
                    yield* orchestrator.workerStarted({
                      version: "herdr.work.agent-binding-request.v1",
                      dispatchRequestId: receipt.dispatchRequestId,
                      laneId: currentAuthority.value.workLink.handoff.laneId,
                      expectedRevision: currentAuthority.value.workLink.handoff.expectedRevision,
                      worker
                    })
                    yield* workerStarted(worker)
                    yield* Ref.update(fleetWorkerStarts, (count) => count + 1)
                    yield* orchestrator.settle(receipt.dispatchRequestId, "Sol completed")
                    yield* operationLifecycle.terminal({
                      type: "settled",
                      detail: "Sol completed"
                    })
                  } else {
                    yield* orchestrator.run(receipt.dispatchRequestId)
                    yield* orchestrator.failTask(receipt.dispatchRequestId, "Luna requires escalation")
                    yield* operationLifecycle.terminal({
                      type: "task_failed",
                      detail: "Luna requires escalation"
                    })
                  }
                })
                yield* fork(
                  Effect.exit(lifecycle).pipe(Effect.flatMap((exit) => Queue.offer(completions, exit)))
                )
                return encodedReceipt
              })
            })

          const operations = yield* makeHostdOperations(config(root), composeOperations)
          const fleetStore = yield* JobStore.open(path)
          yield* Effect.addFinalizer(() => Effect.sync(() => fleetStore.close()))
          const fleet = yield* makeFleetService({
            approvalEnabled: true,
            host: "SER8",
            id: Ref.get(submitCalls).pipe(Effect.map((count) => `fleet-${String(count + 1)}`)),
            nonce: Effect.succeed("sol-approval-nonce"),
            now: Effect.succeed(2_000),
            operations,
            store: fleetStore
          })
          const lunaJob = yield* fleet.submit({
            payload: {
              kind: "agent.delegate",
              mode: "consult",
              prompt: "try the bounded task",
              repository: "/repo"
            }
          }, "owner")
          const acceptedLunaJob = yield* fleet.run(lunaJob.id)
          expect(acceptedLunaJob.status).toBe("running")
          const luna = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(OrchestratorReceipt))(
            acceptedLunaJob.result
          )
          expect((yield* orchestrator.request(luna.dispatchRequestId)).status).toBe("accepted")
          expect(
            yield* orchestrator.events(luna.dispatchRequestId).pipe(Stream.take(1), Stream.runCollect)
          ).toMatchObject([{ type: "accepted" }])

          yield* Queue.offer(releases, undefined)
          const lunaCompletion = yield* Queue.take(completions)
          if (Exit.isFailure(lunaCompletion)) return yield* Effect.failCause(lunaCompletion.cause)
          expect(yield* fleet.get(lunaJob.id)).toMatchObject({
            acceptedReceipt: acceptedLunaJob.result,
            status: "failed",
            error: "Luna requires escalation"
          })
          expect(
            (yield* Stream.runCollect(orchestrator.events(luna.dispatchRequestId))).map(({ type }) => type)
          ).toEqual(["accepted", "queued", "running", "task_failed"])

          const transitionSummaryJob = yield* fleet.submit({
            payload: {
              kind: "agent.delegate",
              mode: "transition_summary",
              prompt: "summarize the completed transition",
              repository: "/repo"
            }
          }, "owner")
          const acceptedTransitionSummary = yield* fleet.run(transitionSummaryJob.id)
          const transitionSummary = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(OrchestratorReceipt))(
            acceptedTransitionSummary.result
          )
          expect(yield* orchestrator.request(transitionSummary.dispatchRequestId)).toMatchObject({
            route: { model: "gpt-5.6-luna", reasoningEffort: "low" },
            status: "accepted"
          })
          yield* Queue.offer(releases, undefined)
          const transitionSummaryCompletion = yield* Queue.take(completions)
          if (Exit.isFailure(transitionSummaryCompletion)) {
            return yield* Effect.failCause(transitionSummaryCompletion.cause)
          }

          yield* work.record(checkpoint(1_000))
          const lane = yield* work.claim({
            operationId: "claim-goal-1",
            goalId: "goal-1",
            laneId: "lane-1",
            worktree: "/repo",
            branch: "fix/hostd-runtime",
            head: "0123456789abcdef0123456789abcdef01234567",
            owner: { id: "owner-1", name: "Owner" },
            parent: null,
            phase: "implementation",
            expectedRevision: 0
          })
          const handoff = yield* work.handoff({
            version: "herdr.work.decision.v2",
            id: "handoff-1",
            sessionId: "session-1",
            laneId: lane.laneId,
            goalId: lane.goalId,
            expectedRevision: lane.revision,
            decision: "continue",
            summary: "Escalate the failed Luna request to Sol",
            contextDelta: "Preserve the failed Luna failure evidence for the Sol worker",
            owner: lane.owner,
            dispatchIds: [luna.dispatchRequestId],
            blockers: [],
            evidenceRefs: [{ id: "luna-failure", kind: "test", reference: luna.dispatchRequestId }],
            occurredAt: 1_001
          })
          yield* Ref.set(
            solAuthority,
            Option.some({
              failedLunaRequestId: luna.dispatchRequestId,
              workLink: { handoff, lineage: [luna.dispatchRequestId] }
            })
          )

          const solJob = yield* fleet.submit({
            payload: {
              kind: "agent.delegate",
              mode: "work",
              prompt: "finish the escalated task",
              repository: "/repo"
            }
          }, "owner")
          yield* fleet.approve(
            solJob.id,
            { hash: solJob.hash, nonce: "sol-approval-nonce" },
            "owner"
          )
          const acceptedSolJob = yield* fleet.run(solJob.id)
          expect(acceptedSolJob.status).toBe("running")
          const sol = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(OrchestratorReceipt))(
            acceptedSolJob.result
          )
          const acceptedSol = yield* orchestrator.request(sol.dispatchRequestId)
          expect(acceptedSol.status).toBe("accepted")
          expect(acceptedSol.route?.linkedRequestId).toBe(luna.dispatchRequestId)
          expect(acceptedSol.command.actor).toBe("owner")

          yield* Queue.offer(releases, undefined)
          const solCompletion = yield* Queue.take(completions)
          if (Exit.isFailure(solCompletion)) return yield* Effect.failCause(solCompletion.cause)
          expect(yield* fleet.get(solJob.id)).toMatchObject({
            acceptedReceipt: acceptedSolJob.result,
            connectTarget: agentConnectTarget(worker),
            status: "succeeded",
            worker
          })
          expect(
            (yield* Stream.runCollect(orchestrator.events(sol.dispatchRequestId))).map(({ type }) => type)
          ).toEqual(["accepted", "queued", "running", "settled"])
          expect(yield* Ref.get(submitCalls)).toBe(3)
          expect(yield* Ref.get(fleetWorkerStarts)).toBe(1)

          const snapshots = yield* work.snapshots()
          expect(resolveConnectWorkGoal({ id: worker.agentId, host: worker.host }, snapshots)).toEqual({
            _tag: "available",
            goalId: "goal-1",
            href: "/?tab=work&window=now&goal=goal-1",
            title: "Durable hostd dispatch"
          })
          expect(
            snapshots.now.goals.find(({ id }) => id === "goal-1")?.connectTarget
          ).toEqual(agentConnectTarget(worker))
        }).pipe(Effect.scoped))
    ))

  it.effect("rejoins the package coordinator across the submit-to-receipt crash window", () =>
    withTemporaryDatabase((root, path) =>
      withRuntime(path, (orchestrator) =>
        Effect.gen(function*() {
          yield* TestClock.setTime(3_000)
          const payload = {
            kind: "agent.delegate",
            mode: "consult",
            prompt: "resume the committed request",
            repository: "/repo"
          } satisfies Parameters<HostOperations["run"]>[0]
          const fleetJobId = "fleet-crash-window"
          const releaseTerminal = yield* Deferred.make<void>()
          const terminalObserved = yield* Deferred.make<void>()
          const durableCommand = {
            kind: "fleet.job",
            actor: "owner",
            activityIdempotencyKey: `activity:${fleetJobId}`,
            payload
          } satisfies OrchestratorCommand
          const submit = () =>
            orchestrator.submitRouted({
              command: durableCommand,
              idempotencyKey: `dispatch:${fleetJobId}`,
              route: {
                protocol: "hostd.coordinator.route.v1",
                action: "dispatch",
                model: "gpt-5.6-luna",
                reasoningEffort: "medium",
                reason: "bounded coordination uses Luna",
                linkedRequestId: null
              },
              workLink: null
            }).pipe(Effect.mapError(operationError("hostd.orchestrator.submit")))
          const committed = yield* submit()
          const store = yield* JobStore.open(path)
          yield* Effect.addFinalizer(() => Effect.sync(() => store.close()))
          const interrupted = yield* Schema.decodeUnknownEffect(JobRecord)({
            id: fleetJobId,
            createdAt: 3_000,
            updatedAt: 3_000,
            actor: "owner",
            hash: "b".repeat(64),
            approvalNonce: null,
            approvalExpiresAt: null,
            approvedBy: null,
            approvedAt: null,
            rejectedBy: null,
            rejectedAt: null,
            expiredAt: null,
            status: "running",
            payload,
            result: null,
            acceptedReceipt: null,
            durableOperation: true,
            error: null
          })
          yield* store.put(interrupted)
          const composeOperations: HostdOperationsComposer = ({ defaultOperations, fork }) =>
            Effect.succeed({
              ...defaultOperations,
              recovery: {
                matches: (candidate) => candidate.kind === "agent.delegate",
                resume: Effect.fn("HostdTest.resumePending")(function*(
                  _payload,
                  _workerStarted,
                  jobId,
                  _actor,
                  receipt,
                  lifecycle
                ) {
                  if (receipt !== null || jobId !== fleetJobId) {
                    return yield* new FleetOperationError({
                      cause: { jobId, receipt },
                      detail: "unexpected recovery identity",
                      operation: "hostd.orchestrator.resume"
                    })
                  }
                  const replayed = yield* submit()
                  const encodedReceipt = yield* Schema.encodeEffect(
                    Schema.fromJsonString(OrchestratorReceipt)
                  )(replayed).pipe(Effect.mapError(operationError("hostd.orchestrator.receipt")))
                  yield* lifecycle.accepted(encodedReceipt)
                  yield* fork(
                    Deferred.await(releaseTerminal).pipe(
                      Effect.andThen(orchestrator.queue(replayed.dispatchRequestId)),
                      Effect.andThen(orchestrator.run(replayed.dispatchRequestId)),
                      Effect.andThen(orchestrator.settle(replayed.dispatchRequestId, "resumed once")),
                      Effect.andThen(lifecycle.terminal({ type: "settled", detail: "resumed once" })),
                      Effect.andThen(Deferred.succeed(terminalObserved, undefined))
                    )
                  )
                })
              }
            })
          const operations = yield* makeHostdOperations(config(root), composeOperations)
          const fleet = yield* makeFleetService({
            approvalEnabled: false,
            host: "SER8",
            now: Effect.succeed(3_001),
            operations,
            store
          })
          yield* fleet.recover()
          expect(yield* fleet.get(fleetJobId)).toMatchObject({ status: "running" })
          yield* Deferred.succeed(releaseTerminal, undefined)
          yield* Deferred.await(terminalObserved)
          const recovered = yield* fleet.get(fleetJobId)
          const receipt = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(OrchestratorReceipt))(
            recovered.acceptedReceipt
          )
          expect(receipt.dispatchRequestId).toBe(committed.dispatchRequestId)
          expect(recovered).toMatchObject({ result: "resumed once", status: "succeeded" })
          expect(
            (yield* Stream.runCollect(orchestrator.events(committed.dispatchRequestId))).map(
              ({ type }) => type
            )
          ).toEqual(["accepted", "queued", "running", "settled"])
        }).pipe(Effect.scoped))
    ))

  it.effect("keeps default construction and names rejected composition", () =>
    withTemporaryDatabase((root) =>
      Effect.gen(function*() {
        const defaults = yield* makeHostdOperations(config(root))
        expect(yield* Effect.result(defaults.runLocal({ kind: "browser.mcp.recover" }))).toMatchObject({
          failure: { _tag: "FleetOperationError", operation: "browser.mcp.recover" }
        })
        let compositionKeys: ReadonlyArray<string> = []
        let pendingCheck: Effect.Effect<boolean, unknown> = Effect.succeed(true)
        let workerCheck: Effect.Effect<unknown, unknown> = Effect.succeed(null)
        yield* makeHostdOperations(
          config(root),
          (composition) =>
            Effect.sync(() => {
              compositionKeys = Object.keys(composition).sort()
              pendingCheck = composition.hasOutstandingWorkJob
              workerCheck = composition.startedWorker("job-1")
              return composition.defaultOperations
            })
        )
        expect(compositionKeys).toEqual([
          "config",
          "defaultOperations",
          "fork",
          "hasOutstandingWorkJob",
          "startedWorker"
        ])
        // Composed without the job store, each question fails loudly instead of
        // reading "none pending" or "no worker".
        expect(yield* Effect.result(pendingCheck)).toMatchObject({
          failure: { _tag: "FleetStoreError", operation: "outstanding-work-job" }
        })
        expect(yield* Effect.result(workerCheck)).toMatchObject({
          failure: { _tag: "FleetStoreError", operation: "started-worker" }
        })
        const jobs = yield* Effect.acquireRelease(
          JobStore.open(join(root, "pending-jobs.sqlite")),
          (store) => Effect.sync(() => store.close())
        )
        yield* makeHostdOperations(
          config(root),
          (composition) =>
            Effect.sync(() => {
              pendingCheck = composition.hasOutstandingWorkJob
              workerCheck = composition.startedWorker("job-unknown")
              return composition.defaultOperations
            }),
          jobs
        )
        expect(yield* pendingCheck).toBe(false)
        expect(yield* workerCheck).toBeNull()

        const invalid = yield* Effect.result(
          makeHostdOperations(
            config(root),
            () =>
              Effect.fail(
                new HostdOperationsCompositionError({
                  cause: "missing durable runtime",
                  detail: "durable coordinator runtime is required"
                })
              )
          )
        )
        expect(Result.isFailure(invalid)).toBe(true)
        if (Result.isFailure(invalid)) {
          expect(invalid.failure).toMatchObject({
            _tag: "HostdOperationsCompositionError",
            detail: "durable coordinator runtime is required"
          })
        }
      }).pipe(
        Effect.scoped,
        // The test owns the default operations' Node services.
        // @effect-diagnostics-next-line strictEffectProvide:off
        Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))
      )
    ))
})

layer(Layer.merge(NodeServices.layer, NodeCrypto.layer))("hostd standalone composition", (it) => {
  // A standalone host's refusals belong to the host, not to whichever composer built the operations.
  it.effect("keeps a standalone host's refused kinds when a composer builds its own operations", () =>
    Effect.gen(function*() {
      const root = mkdtempSync(join(tmpdir(), "hostd-runtime-test-"))
      yield* Effect.addFinalizer(() => Effect.sync(() => rmSync(root, { force: true, recursive: true })))
      const composed = yield* makeHostdOperations(
        config(root),
        ({ defaultOperations }) =>
          Effect.succeed({
            inspect: defaultOperations.inspect,
            listAgents: defaultOperations.listAgents,
            run: defaultOperations.run,
            runLocal: defaultOperations.runLocal,
            runCoordinatorChat: defaultOperations.runCoordinatorChat
          }),
        undefined,
        true
      )
      expect(composed.notSetUp).toEqual(standaloneRefusedKinds)
    }).pipe(Effect.scoped))
})
