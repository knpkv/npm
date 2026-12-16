import { Clock, Crypto, Effect, Predicate, Ref, Result, Schema, Semaphore } from "effect"
import { Base64Url } from "effect/encoding"
import {
  FleetApprovalError,
  FleetJobNotFoundError,
  FleetOperationError,
  FleetOperationUnavailableError,
  FleetRepositoryNotAbsoluteError,
  FleetStoreError,
  FleetTransitionConflictError,
  FleetValidationError
} from "./errors.js"
import { jobHash } from "./hash.js"
import { fleetResponseBodyMaxBytes } from "./limits.js"
import {
  agentConnectTarget,
  type AgentDelegate,
  type AgentInventory,
  type AgentTaskKind,
  type AgentWorkerIdentity,
  type AgentWorkerObservation,
  AgentWorkerObservations,
  type CoreJobPayload,
  type HostDetails,
  HostOperationReceipt,
  isSandboxJobKind,
  isWorkJobKind,
  JobActor,
  type JobHash,
  type JobPayload,
  type JobRecord,
  type JobRequest,
  type LocalJobPayload,
  type PendingApprovalCursor,
  type SandboxBudgetLift,
  type SandboxJobKind,
  type SandboxObservation,
  type SandboxReset,
  type SubmissionProvenance,
  submissionRequiresApproval,
  workerObservationMaxLength,
  type WorkJobKind
} from "./model.js"
import type { JobStore } from "./store.js"

export type { AgentInventory, AgentSummary, HostDetails, HostRepository } from "./model.js"

export type WorkerStarted = (
  identity: AgentWorkerIdentity
) => Effect.Effect<void, FleetOperationError>

export const hostOperationTerminalDetailMaxLength = 20_000
const terminalDetailEncoder = new TextEncoder()
const HostOperationTerminalDetail = Schema.String.check(
  Schema.isMaxLength(hostOperationTerminalDetailMaxLength),
  Schema.makeFilter(
    (detail) => terminalDetailEncoder.encode(detail).byteLength <= hostOperationTerminalDetailMaxLength,
    { expected: `UTF-8 text no larger than ${hostOperationTerminalDetailMaxLength} bytes` }
  )
)

export const HostOperationTerminal = Schema.Union([
  Schema.Struct({ type: Schema.Literal("settled"), detail: HostOperationTerminalDetail }),
  Schema.Struct({ type: Schema.Literal("delivery_failed"), detail: HostOperationTerminalDetail }),
  Schema.Struct({ type: Schema.Literal("task_failed"), detail: HostOperationTerminalDetail })
])
export type HostOperationTerminal = typeof HostOperationTerminal.Type

const terminalDetailTruncationSuffix = "\n[truncated; authoritative detail remains in coordinator]"

/** Projects an authoritative coordinator detail into Fleet's bounded summary. */
export const summarizeHostOperationTerminalDetail = (detail: string): string => {
  if (
    detail.length <= hostOperationTerminalDetailMaxLength &&
    terminalDetailEncoder.encode(detail).byteLength <= hostOperationTerminalDetailMaxLength
  ) return detail
  const boundary = hostOperationTerminalDetailMaxLength -
    terminalDetailEncoder.encode(terminalDetailTruncationSuffix).byteLength
  let bounded = ""
  let byteLength = 0
  for (const character of detail) {
    const characterBytes = terminalDetailEncoder.encode(character).byteLength
    if (byteLength + characterBytes > boundary) break
    bounded += character
    byteLength += characterBytes
  }
  return `${bounded}${terminalDetailTruncationSuffix}`
}

export type HostOperationLifecycle = {
  /** Persists a durable receipt while the fleet job remains running. */
  readonly accepted: (receipt: string) => Effect.Effect<void, FleetOperationError>
  /** Mirrors the authoritative durable terminal event into the fleet job. */
  readonly terminal: (event: HostOperationTerminal) => Effect.Effect<void, FleetOperationError>
}

export type ResumeHostOperation = (
  payload: CoreJobPayload,
  workerStarted: WorkerStarted,
  jobId: string,
  actor: JobActor,
  receipt: string | null,
  lifecycle: HostOperationLifecycle,
  persistedWorker: AgentWorkerIdentity | null
) => Effect.Effect<void, FleetOperationError>

export type HostOperationRecovery = {
  /** Identifies operations whose deterministic Fleet job ID is their durable submission identity. */
  readonly matches: (payload: CoreJobPayload) => boolean
  /**
   * Rejoins or idempotently completes submission, including before Fleet persisted a receipt.
   * A running job's exact persisted worker is supplied for authoritative replay without discovery.
   * It must attach observation in its owning scope and return without waiting for terminal work.
   * A rejected failure settles an unaccepted job; all other failures remain recoverable.
   */
  readonly resume: ResumeHostOperation
}

export type HostOperations = {
  readonly listAgents: () => Effect.Effect<AgentInventory, FleetOperationError>
  readonly inspect: () => Effect.Effect<HostDetails, FleetOperationError>
  readonly run: (
    payload: CoreJobPayload,
    workerStarted: WorkerStarted,
    jobId: string,
    actor: JobActor,
    lifecycle: HostOperationLifecycle,
    approval?: ApprovedJobIdentity | null
  ) => Effect.Effect<string, FleetOperationError>
  readonly runLocal: (
    payload: LocalJobPayload
  ) => Effect.Effect<string, FleetOperationError>
  readonly runCoordinatorChat: (
    payload: AgentDelegate,
    workerStarted: WorkerStarted,
    jobId: string,
    actor: JobActor,
    lifecycle: HostOperationLifecycle
  ) => Effect.Effect<string, FleetOperationError>
  /** Explicit crash recovery for operations backed by another durable store. */
  readonly recovery?: HostOperationRecovery
  /**
   * Work job kinds this host's composed Work adapter executes. Submission
   * refuses every other Work kind before an approval request exists; absent
   * means the host executes none.
   */
  readonly workJobKinds?: ReadonlySet<WorkJobKind>
  /**
   * Sandbox job kinds this host executes: declared only by the host that owns
   * the sandbox pool. Submission refuses any other sandbox kind with
   * `FleetOperationUnavailableError` before a job or approval request exists.
   */
  readonly sandboxJobKinds?: ReadonlySet<SandboxJobKind>
  /**
   * Job kinds this host has not set up: a standalone computer has no Nix setup and no coordinator.
   * Submission refuses them with `FleetOperationUnavailableError` before a job or approval request
   * exists. Absent means every kind is set up, as on every fleet host.
   */
  readonly notSetUp?: ReadonlySet<StandaloneRefusedKind>
  /**
   * Reads the pool record a reset or budget-lift approval is bound to. `submit`
   * stamps that observation onto the payload before the hash, replacing any
   * client-supplied `observed`. Absent refuses those two kinds before a job exists.
   */
  readonly bindSandboxApproval?: (
    payload: SandboxReset | SandboxBudgetLift
  ) => Effect.Effect<SandboxObservation, FleetOperationError>
}

/** Persisted Fleet approval, distinct from the job's submitting actor. */
export type ApprovedJobIdentity = {
  readonly approvedBy: string
  readonly approvedAt: number
  readonly hash: JobHash
}

export type Approval = {
  readonly hash: JobHash
  readonly nonce: string
}

export const pendingApprovalPageMaxRecords = 8

/** Requires repeated evidence for half a second, suppressing observed 200ms tool blips. */
export const agentTaskKindDebounceMs = 500

type TaskObservation = {
  readonly kind: AgentTaskKind
  readonly pending: AgentTaskKind
  readonly since: number
}

/** Failed observations break continuity while retaining the last published kind. */
const interruptTaskObservations = (
  previous: ReadonlyMap<string, TaskObservation>,
  timestamp: number
): ReadonlyMap<string, TaskObservation> => {
  const interrupted = new Map<string, TaskObservation>()
  for (const [key, observation] of previous) {
    interrupted.set(key, { kind: observation.kind, pending: observation.kind, since: timestamp })
  }
  return interrupted
}

type Options = {
  readonly host: string
  readonly store: JobStore
  readonly operations: HostOperations
  readonly approvalEnabled: boolean
  readonly now?: Effect.Effect<number>
  readonly id?: Effect.Effect<string>
  readonly nonce?: Effect.Effect<string>
  readonly approvalTtlMs?: number
}

type JobChange = Partial<
  Pick<
    JobRecord,
    | "status"
    | "result"
    | "acceptedReceipt"
    | "durableOperation"
    | "error"
    | "approvedBy"
    | "approvedAt"
    | "rejectedBy"
    | "rejectedAt"
    | "expiredAt"
    | "approvalNonce"
    | "approvalExpiresAt"
    | "worker"
    | "connectTarget"
    | "workerTerminalObservedAt"
  >
>

const updated = (
  record: JobRecord,
  now: number,
  change: JobChange
): JobRecord => ({ ...record, ...change, updatedAt: now })

/**
 * Reset and budget lift name the record the approver will see. The owner host
 * supplies it; a client value is discarded. Other kinds pass through.
 */
const stampSandboxObservation = (
  operations: HostOperations,
  payload: JobPayload
): Effect.Effect<JobPayload, FleetOperationUnavailableError | FleetOperationError> => {
  if (payload.kind !== "sandbox.reset" && payload.kind !== "sandbox.budget.lift") {
    return Effect.succeed(payload)
  }
  const bind = operations.bindSandboxApproval
  if (bind === undefined) {
    return Effect.fail(new FleetOperationUnavailableError({ kind: payload.kind, detail: "unbound" }))
  }
  return Effect.map(bind(payload), (observed) => ({ ...payload, observed }))
}

/** The job kinds a standalone computer refuses: Nix needs a fleet repository, delegation a coordinator. */
export type StandaloneRefusedKind = "nix.check" | "nix.apply" | "agent.delegate"
export const standaloneRefusedKinds: ReadonlySet<StandaloneRefusedKind> = new Set([
  "nix.check",
  "nix.apply",
  "agent.delegate"
])
export const isStandaloneRefusedKind = (kind: string): kind is StandaloneRefusedKind =>
  kind === "nix.check" || kind === "nix.apply" || kind === "agent.delegate"

/** Why a kind is refused where it is not set up; the submission and run-time refusals share it. */
export const notSetUpDetail = (kind: StandaloneRefusedKind): string =>
  kind === "agent.delegate"
    ? "agent delegation is not set up on this computer"
    : "nix jobs are not set up on this computer"

export const makeFleetService = Effect.fn("FleetService.make")(function*(options: Options) {
  const cryptoService = yield* Crypto.Crypto
  const now = options.now ?? Clock.currentTimeMillis
  const randomError = (operation: string) => (cause: unknown) =>
    new FleetOperationError({ cause, detail: String(cause), operation })
  const id = options.id ??
    cryptoService.randomUUIDv4.pipe(Effect.mapError(randomError("fleet.job_id")))
  const nonce = options.nonce ??
    cryptoService.randomBytes(24).pipe(
      Effect.map(Base64Url.encode),
      Effect.mapError(randomError("fleet.approval_nonce"))
    )
  const approvalTtlMs = options.approvalTtlMs ?? 15 * 60 * 1000

  const decodeActor = Effect.fn("FleetService.decodeActor")(function*(actor: string) {
    return yield* Schema.decodeUnknownEffect(JobActor)(actor).pipe(
      Effect.mapError(
        (cause) =>
          new FleetValidationError({
            detail: `invalid job actor: ${String(cause)}`
          })
      )
    )
  })

  const load = Effect.fn("FleetService.load")(function*(jobId: string) {
    const record = yield* options.store.get(jobId)
    if (record === undefined) {
      return yield* new FleetJobNotFoundError({ jobId })
    }
    return record
  })

  const expireApproval = Effect.fn("FleetService.expireApproval")(function*(
    record: JobRecord,
    timestamp: number
  ) {
    if (
      record.status !== "pending_approval" ||
      record.approvalExpiresAt === undefined ||
      record.approvalExpiresAt === null ||
      timestamp < record.approvalExpiresAt
    ) return record
    return yield* options.store.transition(
      record,
      updated(record, timestamp, {
        status: "expired",
        approvalNonce: null,
        approvalExpiresAt: null,
        expiredAt: timestamp,
        error: "approval expired"
      })
    ).pipe(
      Effect.catchTag("FleetTransitionConflictError", () => load(record.id))
    )
  })

  const get = Effect.fn("FleetService.get")(function*(jobId: string) {
    const record = yield* load(jobId)
    const timestamp = yield* now
    return yield* expireApproval(record, timestamp)
  })

  const submit = Effect.fn("FleetService.submit")(function*(
    request: JobRequest,
    actor: string,
    provenance: SubmissionProvenance = "authenticated_remote"
  ) {
    const validatedActor = yield* decodeActor(actor)
    const kind = request.payload.kind
    if (isWorkJobKind(kind) && options.operations.workJobKinds?.has(kind) !== true) {
      return yield* new FleetOperationUnavailableError({
        kind,
        detail: `this host has no composed Work adapter for ${kind}`
      })
    }
    if (request.payload.kind === "agent.delegate" && !request.payload.repository.startsWith("/")) {
      return yield* new FleetRepositoryNotAbsoluteError({ repository: request.payload.repository })
    }
    if (isStandaloneRefusedKind(kind) && options.operations.notSetUp?.has(kind) === true) {
      return yield* new FleetOperationUnavailableError({ kind, detail: notSetUpDetail(kind) })
    }
    if (isSandboxJobKind(kind) && options.operations.sandboxJobKinds?.has(kind) !== true) {
      return yield* new FleetOperationUnavailableError({
        kind,
        detail: `this host does not own a sandbox pool, so it cannot run ${kind}`
      })
    }
    const timestamp = yield* now
    const approval = submissionRequiresApproval(request.payload, provenance)
    if (approval && options.approvalEnabled === false) {
      return yield* new FleetValidationError({
        detail: "cross-host approval is disabled on this machine"
      })
    }
    const payload = yield* stampSandboxObservation(options.operations, request.payload)
    const record: JobRecord = {
      id: yield* id,
      createdAt: timestamp,
      updatedAt: timestamp,
      actor: validatedActor,
      hash: yield* jobHash(options.host, validatedActor, payload).pipe(
        Effect.provideService(Crypto.Crypto, cryptoService)
      ),
      approvalNonce: approval ? yield* nonce : null,
      approvalExpiresAt: approval ? timestamp + approvalTtlMs : null,
      approvedBy: null,
      approvedAt: null,
      rejectedBy: null,
      rejectedAt: null,
      expiredAt: null,
      status: approval ? "pending_approval" : "queued",
      payload,
      result: null,
      acceptedReceipt: null,
      error: null
    }
    return yield* options.store.put(record)
  })

  const pendingApproval = Effect.fn("FleetService.pendingApproval")(function*(
    jobId: string,
    approval: Approval,
    timestamp: number
  ) {
    const loaded = yield* load(jobId)
    const record = yield* expireApproval(loaded, timestamp)
    if (record.status !== "pending_approval") {
      return yield* new FleetApprovalError({
        jobId,
        detail: `job is ${record.status}, not pending approval`
      })
    }
    if (
      record.hash !== approval.hash ||
      record.approvalNonce !== approval.nonce
    ) {
      return yield* new FleetApprovalError({ jobId, detail: "job hash or nonce changed" })
    }
    return record
  })

  const approve = Effect.fn("FleetService.approve")(function*(
    jobId: string,
    approval: Approval,
    actor: string
  ) {
    const validatedActor = yield* decodeActor(actor)
    const timestamp = yield* now
    const record = yield* pendingApproval(jobId, approval, timestamp)
    return yield* options.store.transition(
      record,
      updated(record, timestamp, {
        status: "queued",
        approvedBy: validatedActor,
        approvedAt: timestamp,
        approvalNonce: null,
        approvalExpiresAt: null
      })
    )
  })

  const reject = Effect.fn("FleetService.reject")(function*(
    jobId: string,
    approval: Approval,
    actor: string
  ) {
    const validatedActor = yield* decodeActor(actor)
    const timestamp = yield* now
    const record = yield* pendingApproval(jobId, approval, timestamp)
    return yield* options.store.transition(
      record,
      updated(record, timestamp, {
        status: "rejected",
        rejectedBy: validatedActor,
        rejectedAt: timestamp,
        approvalNonce: null,
        approvalExpiresAt: null
      })
    )
  })

  const sameWorkerIdentity = (
    left: AgentWorkerIdentity,
    right: AgentWorkerIdentity
  ): boolean =>
    left.host.toLowerCase() === right.host.toLowerCase() &&
    left.agentId === right.agentId &&
    left.name === right.name &&
    left.paneId === right.paneId &&
    left.relationship?.parentAgentId === right.relationship?.parentAgentId &&
    left.relationship?.relation === right.relationship?.relation

  const makeOperationLifecycle = Effect.fn("FleetService.makeOperationLifecycle")(function*(
    initial: JobRecord,
    acceptedAtStart: boolean,
    recovering: boolean
  ) {
    const current = yield* Ref.make(initial)
    const accepted = yield* Ref.make(acceptedAtStart)
    const workerReplayed = yield* Ref.make(!recovering || initial.worker === undefined)
    const transitions = yield* Semaphore.make(1)
    const workerStarted: WorkerStarted = Effect.fn("FleetService.workerStarted")(
      (identity: AgentWorkerIdentity) =>
        transitions.withPermit(Effect.gen(function*() {
          const record = yield* Ref.get(current)
          if (record.status !== "running") {
            return yield* new FleetOperationError({
              cause: identity,
              detail: `cannot attach a worker to a ${record.status} fleet job`,
              operation: "fleet.worker_started"
            })
          }
          if (record.payload.kind !== "agent.delegate") {
            return yield* new FleetOperationError({
              cause: identity,
              detail: "only agent.delegate jobs can report a worker identity",
              operation: "fleet.worker_started"
            })
          }
          const coordinatorHandled = record.payload.mode === "consult" ||
            record.payload.mode === "transition_summary"
          if (!coordinatorHandled && identity.relationship === undefined) {
            return yield* new FleetOperationError({
              cause: identity,
              detail: "delegated worker identity is missing its exact relationship",
              operation: "fleet.worker_started"
            })
          }
          if (record.worker !== undefined) {
            if (recovering && sameWorkerIdentity(record.worker, identity)) {
              yield* Ref.set(workerReplayed, true)
              return
            }
            return yield* new FleetOperationError({
              cause: identity,
              detail: "coordinator reported more than one worker identity",
              operation: "fleet.worker_started"
            })
          }
          const changedAt = yield* now
          const persisted = yield* options.store.transition(
            record,
            updated(record, changedAt, {
              worker: identity,
              connectTarget: agentConnectTarget(identity),
              workerTerminalObservedAt: null
            })
          ).pipe(
            Effect.mapError(
              (cause) =>
                new FleetOperationError({
                  cause,
                  detail: "could not persist coordinator worker identity",
                  operation: "fleet.worker_started"
                })
            )
          )
          yield* Ref.set(current, persisted)
        }))
    )
    const lifecycle: HostOperationLifecycle = {
      accepted: Effect.fn("FleetService.operationAccepted")((receipt: string) =>
        transitions.withPermit(Effect.gen(function*() {
          const decodedReceipt = yield* Schema.decodeUnknownEffect(HostOperationReceipt)(receipt).pipe(
            Effect.mapError((cause) =>
              new FleetOperationError({
                cause,
                detail: "durable receipt is invalid",
                operation: "fleet.operation_accepted"
              })
            )
          )
          if (options.operations.recovery === undefined || initial.durableOperation !== true) {
            return yield* new FleetOperationError({
              cause: decodedReceipt,
              detail: "durable acceptance requires an explicit recovery operation",
              operation: "fleet.operation_accepted"
            })
          }
          if (yield* Ref.get(accepted)) {
            return yield* new FleetOperationError({
              cause: decodedReceipt,
              detail: "host operation reported more than one accepted receipt",
              operation: "fleet.operation_accepted"
            })
          }
          const record = yield* Ref.get(current)
          if (record.status !== "running") {
            return yield* new FleetOperationError({
              cause: decodedReceipt,
              detail: `cannot accept a ${record.status} fleet job`,
              operation: "fleet.operation_accepted"
            })
          }
          const changedAt = yield* now
          const persisted = yield* options.store.transition(
            record,
            updated(record, changedAt, {
              acceptedReceipt: decodedReceipt,
              result: decodedReceipt
            })
          ).pipe(Effect.mapError(randomError("fleet.operation_accepted")))
          yield* Ref.set(current, persisted)
          yield* Ref.set(accepted, true)
        }))
      ),
      terminal: Effect.fn("FleetService.operationTerminal")((event: HostOperationTerminal) =>
        transitions.withPermit(Effect.gen(function*() {
          const decodedEvent = yield* Schema.decodeUnknownEffect(HostOperationTerminal)(event).pipe(
            Effect.mapError((cause) =>
              new FleetOperationError({
                cause,
                detail: "durable terminal summary is invalid",
                operation: "fleet.operation_terminal"
              })
            )
          )
          if (!(yield* Ref.get(accepted))) {
            return yield* new FleetOperationError({
              cause: decodedEvent,
              detail: "host operation reported a terminal event before acceptance",
              operation: "fleet.operation_terminal"
            })
          }
          if (!(yield* Ref.get(workerReplayed))) {
            return yield* new FleetOperationError({
              cause: decodedEvent,
              detail: "recovered worker identity must be replayed before terminal completion",
              operation: "fleet.operation_terminal.worker_replay"
            })
          }
          const record = yield* Ref.get(current)
          if (
            decodedEvent.type === "settled" &&
            decodedEvent.detail.length === 0 &&
            record.payload.kind === "agent.delegate" &&
            record.payload.channel === "coordinator_chat"
          ) {
            return yield* new FleetOperationError({
              cause: decodedEvent,
              detail: "coordinator chat settled without a reply",
              operation: "fleet.operation_terminal"
            })
          }
          if (record.status !== "running") {
            return yield* new FleetOperationError({
              cause: decodedEvent,
              detail: `cannot settle a ${record.status} fleet job`,
              operation: "fleet.operation_terminal"
            })
          }
          const terminalObservedAt = yield* now
          const terminal: JobChange = decodedEvent.type === "settled"
            ? { status: "succeeded", result: decodedEvent.detail, error: null }
            : { status: "failed", result: null, error: decodedEvent.detail }
          const persisted = yield* options.store.transition(
            record,
            updated(
              record,
              terminalObservedAt,
              record.worker === undefined
                ? terminal
                : { ...terminal, workerTerminalObservedAt: terminalObservedAt }
            )
          ).pipe(Effect.mapError(randomError("fleet.operation_terminal")))
          yield* Ref.set(current, persisted)
        }))
      )
    }
    return { accepted, current, lifecycle, transitions, workerStarted }
  })

  /** `<cause tag>: <detail>`, falling back to the error's own tag when its cause carries none. */
  const taggedDetail = (error: FleetOperationError | FleetValidationError): string => {
    const causeTag = error._tag === "FleetOperationError" &&
        Predicate.hasProperty(error.cause, "_tag") && Predicate.isString(error.cause._tag)
      ? error.cause._tag
      : error._tag
    return `${causeTag}: ${error.detail}`
  }

  /**
   * The failure summary for a durable job restart recovery could not resume. The coordinator may
   * already hold its request, so the summary tells the reader to check before resubmitting.
   */
  const unresumableDetail = (cause: string): string =>
    summarizeHostOperationTerminalDetail(
      `hostd could not resume this job; the coordinator may still hold its request, so check it before resubmitting: ${cause}`
    )

  const failOperation = Effect.fn("FleetService.failOperation")(function*(
    latest: JobRecord,
    detail: string
  ) {
    const timestamp = yield* now
    const failed: JobChange = latest.worker === undefined
      ? { status: "failed", result: null, error: detail }
      : { status: "failed", result: null, error: detail, workerTerminalObservedAt: timestamp }
    return yield* options.store.transition(
      latest,
      updated(latest, timestamp, failed)
    )
  })

  const runWith = Effect.fn("FleetService.runWith")(function*(
    jobId: string,
    execute: (
      payload: JobPayload,
      workerStarted: WorkerStarted,
      actor: JobActor,
      lifecycle: HostOperationLifecycle,
      approval: ApprovedJobIdentity | null
    ) => Effect.Effect<
      string,
      FleetOperationError | FleetValidationError
    >
  ) {
    const record = yield* get(jobId)
    if (record.status !== "queued") {
      return yield* new FleetApprovalError({
        jobId,
        detail: `job is ${record.status}, not queued`
      })
    }
    if (
      (record.payload.kind === "work.recover" || record.payload.kind === "work.reassign" ||
        record.payload.kind === "work.abandon") &&
      (record.approvedBy === null ||
        record.approvedAt === null || record.approvedAt === undefined ||
        record.hash !==
          (yield* jobHash(options.host, record.actor, record.payload).pipe(
            Effect.provideService(Crypto.Crypto, cryptoService)
          )))
    ) {
      return yield* new FleetApprovalError({
        jobId,
        detail: `approved ${record.payload.kind} payload or actor changed`
      })
    }
    const corePayload = record.payload.kind === "browser.mcp.recover" ? null : record.payload
    const durableOperation = corePayload !== null && options.operations.recovery?.matches(corePayload) === true
    const durableChange: JobChange = durableOperation ? { durableOperation: true } : {}
    const startedAt = yield* now
    const running = yield* options.store.transition(
      record,
      updated(record, startedAt, {
        status: "running",
        result: null,
        acceptedReceipt: null,
        ...durableChange,
        error: null
      })
    )
    const { accepted, current, lifecycle, transitions, workerStarted } = yield* makeOperationLifecycle(
      running,
      false,
      false
    )
    const result = yield* Effect.result(
      execute(
        running.payload,
        workerStarted,
        running.actor,
        lifecycle,
        running.approvedBy === null || running.approvedAt === null || running.approvedAt === undefined
          ? null
          : { approvedBy: running.approvedBy, approvedAt: running.approvedAt, hash: running.hash }
      )
    )
    return yield* transitions.withPermit(Effect.gen(function*() {
      const latest = yield* Ref.get(current)
      if (yield* Ref.get(accepted)) {
        if (Result.isSuccess(result) || latest.status !== "running") return latest
        const changedAt = yield* now
        const persisted = yield* options.store.transition(
          latest,
          updated(latest, changedAt, {
            error: `accepted operation observer failed: ${result.failure.detail}`
          })
        )
        yield* Ref.set(current, persisted)
        return yield* result.failure
      }
      if (
        durableOperation && Result.isFailure(result) &&
        !(result.failure._tag === "FleetOperationError" && result.failure.disposition === "rejected")
      ) {
        return yield* result.failure
      }
      if (durableOperation && Result.isSuccess(result)) {
        return yield* new FleetOperationError({
          cause: jobId,
          detail: "durable host operation returned without an accepted receipt",
          operation: "fleet.operation_acceptance_missing"
        })
      }
      if (latest.status !== "running") return latest
      if (Result.isSuccess(result)) {
        const terminalObservedAt = yield* now
        const succeeded: JobChange = latest.worker === undefined
          ? { status: "succeeded", result: result.success, error: null }
          : {
            status: "succeeded",
            result: result.success,
            error: null,
            workerTerminalObservedAt: terminalObservedAt
          }
        return yield* options.store.transition(
          latest,
          updated(latest, terminalObservedAt, succeeded)
        )
      }
      return yield* failOperation(
        latest,
        result.failure._tag === "FleetOperationError" && result.failure.disposition === "rejected"
          ? summarizeHostOperationTerminalDetail(taggedDetail(result.failure))
          : result.failure.detail
      )
    }))
  })

  // Submission already refuses these; a job queued before, or operations composed without their own
  // guard, must not reach a command either.
  const refuseNotSetUp = (kind: JobPayload["kind"]): Effect.Effect<void, FleetOperationError> =>
    isStandaloneRefusedKind(kind) && options.operations.notSetUp?.has(kind) === true
      ? Effect.fail(
        new FleetOperationError({ cause: kind, detail: notSetUpDetail(kind), disposition: "rejected", operation: kind })
      )
      : Effect.void

  const run = Effect.fn("FleetService.run")((jobId: string) =>
    runWith(jobId, (payload, workerStarted, actor, lifecycle, approval) =>
      payload.kind === "browser.mcp.recover"
        ? options.operations.runLocal(payload)
        : refuseNotSetUp(payload.kind).pipe(
          Effect.andThen(options.operations.run(payload, workerStarted, jobId, actor, lifecycle, approval))
        ))
  )

  const runCoordinatorChat = Effect.fn("FleetService.runCoordinatorChat")(
    function*(jobId: string) {
      const record = yield* get(jobId)
      if (
        record.payload.kind !== "agent.delegate" ||
        record.payload.channel !== "coordinator_chat"
      ) {
        return yield* new FleetValidationError({
          detail: "coordinator chat job is not a channelled agent.delegate"
        })
      }
      return yield* runWith(
        jobId,
        (payload, workerStarted, actor, lifecycle) =>
          payload.kind === "agent.delegate" && payload.channel === "coordinator_chat"
            ? refuseNotSetUp(payload.kind).pipe(
              Effect.andThen(options.operations.runCoordinatorChat(payload, workerStarted, jobId, actor, lifecycle))
            )
            : Effect.fail(
              new FleetValidationError({
                detail: "coordinator chat payload changed before execution"
              })
            )
      )
    }
  )

  const history = Effect.fn("FleetService.history")((limit: number) => options.store.list(limit))

  const historyAfter = Effect.fn("FleetService.historyAfter")((
    cursor: PendingApprovalCursor | null,
    limit: number
  ) => options.store.listHistory(cursor, limit))

  const historyPage = Effect.fn("FleetService.historyPage")(function*(
    cursor: PendingApprovalCursor | null,
    limit: number
  ) {
    const records: Array<JobRecord> = []
    let scannedCursor = cursor
    let hasMore = false
    scan: while (records.length < limit) {
      const requested = Math.min(9, limit - records.length + 1)
      const candidates = yield* options.store.listHistory(scannedCursor, requested)
      if (candidates.length === 0) break
      for (const candidate of candidates) {
        if (records.length >= limit) {
          hasMore = true
          break scan
        }
        const candidateCursor = { createdAt: candidate.createdAt, id: candidate.id }
        const bytes = new TextEncoder().encode(JSON.stringify({
          records: [...records, candidate],
          nextCursor: candidateCursor
        })).byteLength + 1
        if (bytes > fleetResponseBodyMaxBytes) {
          if (records.length === 0) {
            return yield* new FleetStoreError({
              cause: bytes,
              detail: "one job record cannot fit in a history response",
              operation: "historyPage"
            })
          }
          hasMore = true
          break scan
        }
        records.push(candidate)
        scannedCursor = candidateCursor
      }
      if (candidates.length < requested) break
    }
    return {
      records,
      nextCursor: hasMore && records.length > 0 ? scannedCursor : null
    }
  })

  const pendingApprovalPage = Effect.fn("FleetService.pendingApprovalPage")(
    function*(cursor: PendingApprovalCursor | null) {
      const scanned = yield* options.store.listPending(
        cursor,
        pendingApprovalPageMaxRecords + 1
      )
      const records = yield* Effect.forEach(
        scanned.slice(0, pendingApprovalPageMaxRecords),
        (record) => get(record.id)
      )
      const last = scanned[pendingApprovalPageMaxRecords - 1]
      return {
        records: records.filter((record) => record.status === "pending_approval"),
        nextCursor: scanned.length > pendingApprovalPageMaxRecords && last !== undefined
          ? { createdAt: last.createdAt, id: last.id }
          : null
      }
    }
  )

  const pendingApprovals = Effect.fn("FleetService.pendingApprovals")(
    function*() {
      const records: Array<JobRecord> = []
      let cursor: PendingApprovalCursor | null = null
      do {
        const page: {
          readonly records: ReadonlyArray<JobRecord>
          readonly nextCursor: PendingApprovalCursor | null
        } = yield* pendingApprovalPage(cursor)
        for (const record of page.records) records.push(record)
        cursor = page.nextCursor
      } while (cursor !== null)
      return records
    }
  )

  // Serialize source observations as well as state updates: a late inventory cannot overwrite a newer one.
  const agentObservationPermit = yield* Semaphore.make(1)
  const taskObservations = yield* Ref.make<ReadonlyMap<string, TaskObservation>>(new Map())
  const agents = Effect.fn("FleetService.agents")(() =>
    agentObservationPermit.withPermit(Effect.gen(function*() {
      const inventory = yield* options.operations.listAgents().pipe(
        Effect.tapError(() =>
          Effect.gen(function*() {
            const timestamp = yield* now
            yield* Ref.update(taskObservations, (previous) => interruptTaskObservations(previous, timestamp))
          })
        )
      )
      const timestamp = yield* now
      return yield* Ref.modify(taskObservations, (previous) => {
        if (!inventory.available || inventory.error !== null) {
          return [inventory, interruptTaskObservations(previous, timestamp)]
        }
        const next = new Map<string, TaskObservation>()
        const observedAgents = inventory.agents.map((agent) => {
          const key = JSON.stringify([agent.agentId, agent.paneId])
          const candidate = agent.taskKind ?? "unknown"
          const prior = previous.get(key)
          const observation: TaskObservation = prior === undefined
            ? { kind: candidate, pending: candidate, since: timestamp }
            : prior.pending !== candidate || timestamp < prior.since
            ? { kind: prior.kind, pending: candidate, since: timestamp }
            : timestamp - prior.since >= agentTaskKindDebounceMs
            ? { kind: candidate, pending: candidate, since: prior.since }
            : prior
          next.set(key, observation)
          return { ...agent, taskKind: observation.kind }
        })
        return [{ ...inventory, agents: observedAgents }, next]
      })
    }))
  )

  const status = Effect.fn("FleetService.status")(function*() {
    const state = yield* Effect.all({
      herdr: agents(),
      details: options.operations.inspect()
    })
    return { host: options.host, ...state.details, herdr: state.herdr }
  })

  const workers = Effect.fn("FleetService.workers")(function*() {
    const records = yield* options.store.listWorkers(
      workerObservationMaxLength
    )
    const observations: Array<AgentWorkerObservation> = []
    for (const record of records) {
      if (record.worker !== undefined) {
        observations.push({
          ...record.worker,
          jobId: record.id,
          status: record.status,
          terminalObservedAt: record.workerTerminalObservedAt ?? null
        })
      }
    }
    return yield* Schema.decodeUnknownEffect(AgentWorkerObservations)(
      observations
    ).pipe(
      Effect.mapError(
        (cause) =>
          new FleetStoreError({
            cause,
            detail: "worker observation view exceeds its bound or is malformed",
            operation: "listWorkers.decode"
          })
      )
    )
  })

  const abortSubmission = Effect.fn("FleetService.abortSubmission")(function*(
    jobId: string,
    detail: string
  ) {
    const record = yield* get(jobId)
    if (record.status !== "queued" && record.status !== "pending_approval") {
      return yield* new FleetTransitionConflictError({ jobId })
    }
    const failedAt = yield* now
    return yield* options.store.transition(
      record,
      updated(record, failedAt, {
        status: "failed",
        approvalNonce: null,
        approvalExpiresAt: null,
        result: null,
        error: detail
      })
    )
  })

  const recover = Effect.fn("FleetService.recover")(function*() {
    const records = yield* options.store.listRecoverable()
    const queued: Array<string> = []
    for (const record of records) {
      if (record.status === "queued") queued.push(record.id)
      const timestamp = yield* now
      if (
        record.status === "pending_approval" &&
        record.approvalExpiresAt !== undefined &&
        record.approvalExpiresAt !== null &&
        timestamp >= record.approvalExpiresAt
      ) {
        yield* options.store.transition(
          record,
          updated(record, timestamp, {
            status: "expired",
            approvalNonce: null,
            approvalExpiresAt: null,
            expiredAt: timestamp,
            error: "approval expired while hostd was stopped"
          })
        )
      }
      if (record.status === "running") {
        const receipt = record.acceptedReceipt ?? null
        const durableOperation = record.durableOperation === true || receipt !== null
        if (durableOperation) {
          // A job that cannot be resumed fails alone, so hostd keeps starting and recovers the rest.
          // Only a rejection before acceptance proves nothing was committed; other failures say so.
          const recovery = options.operations.recovery
          if (recovery === undefined || record.payload.kind === "browser.mcp.recover") {
            yield* failOperation(record, unresumableDetail("durable fleet job has no recovery operation"))
            continue
          }
          if (!recovery.matches(record.payload)) {
            yield* failOperation(
              record,
              unresumableDetail("durable fleet job no longer matches its recovery operation")
            )
            continue
          }
          const resumed = yield* makeOperationLifecycle(record, receipt !== null, true)
          const result = yield* Effect.result(recovery.resume(
            record.payload,
            resumed.workerStarted,
            record.id,
            record.actor,
            receipt,
            resumed.lifecycle,
            record.worker ?? null
          ))
          if (Result.isFailure(result)) {
            yield* resumed.transitions.withPermit(Effect.gen(function*() {
              const latest = yield* Ref.get(resumed.current)
              if (latest.status !== "running") return
              const committedNothing = result.failure.disposition === "rejected" &&
                (latest.acceptedReceipt === null || latest.acceptedReceipt === undefined)
              const failed = yield* failOperation(
                latest,
                committedNothing
                  ? summarizeHostOperationTerminalDetail(taggedDetail(result.failure))
                  : unresumableDetail(taggedDetail(result.failure))
              )
              yield* Ref.set(resumed.current, failed)
            }))
          }
          continue
        }
        const terminalObservedAt = yield* now
        const failure: JobChange = record.worker === undefined
          ? {
            status: "interrupted",
            result: null,
            error: "hostd restarted while this job was running"
          }
          : {
            status: "interrupted",
            result: null,
            error: "hostd restarted while this job was running",
            workerTerminalObservedAt: terminalObservedAt
          }
        yield* options.store.transition(
          record,
          updated(record, terminalObservedAt, failure)
        )
      }
    }
    return queued
  })

  return {
    submit,
    approve,
    reject,
    run,
    runCoordinatorChat,
    get,
    history,
    historyAfter,
    historyPage,
    pendingApprovalPage,
    pendingApprovals,
    agents,
    workers,
    status,
    recover,
    abortSubmission
  }
})

export type FleetService = Effect.Success<ReturnType<typeof makeFleetService>>
