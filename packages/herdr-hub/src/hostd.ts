import type {
  AgentWorkerIdentity,
  FleetStoreError,
  HostConfiguration,
  HostOperations,
  HubPathTable
} from "@knpkv/herdr-fleet"
import {
  FleetOperationError,
  FleetValidationError,
  HubPaths,
  JobStore,
  loadConfigurationOrStandalone,
  makeFleetService
} from "@knpkv/herdr-fleet"
import { PoolContract } from "@knpkv/sandbox-pool"
import { Config, Console, Effect, Layer, Option, Path, Redacted, Schema, Scope } from "effect"
import { FetchHttpClient } from "effect/http"
import { readCodeHost } from "./code-module.js"
import type { HostdOperationsCompositionError } from "./errors.js"
import { type HttpServerOptions, startHttpServer } from "./http.js"
import { copyTaskWorkRegistration } from "./internal/agent-task-work-source.js"
import { fleetConfigSource } from "./internal/config-path.js"
import { hasOutstandingWorkJob, noJobStore } from "./internal/outstanding-work-job.js"
import { standaloneNotice } from "./internal/standalone-notice.js"
import { noStartedWorkerStore, startedWorker } from "./internal/started-worker.js"
import { loadUiAssets } from "./internal/ui-assets.js"
import { makeHostOperations } from "./operations.js"
import { makeSandboxPoolFromConfig, sandboxesHostWarning } from "./sandbox-config.js"
import { readSandboxesHost } from "./sandboxes-module.js"
import { readStacksHost } from "./stacks-module.js"

export {
  awsRoleCredentials,
  type AwsRoleOptions,
  type AwsSignIn,
  type AwsSignInOptions,
  AwsSignInRequired,
  type AwsSignInState,
  AwsSignInUnavailable,
  makeAwsSignIn,
  type PendingSignIn
} from "./aws-sign-in.js"
export { HostdOperationsCompositionError } from "./errors.js"
export {
  formatResetInspection,
  makeSandboxPoolFromConfig,
  sandboxesHostWarning,
  type SandboxPoolAdapters,
  sandboxPoolAdapters,
  SandboxPoolConfigInvalid,
  type SandboxPoolDependencies,
  type SandboxPoolFromConfigOptions,
  SandboxPoolMode,
  SandboxPoolOperator,
  SandboxPoolSettings,
  sandboxResetCheck,
  type SandboxResetCheckOptions
} from "./sandbox-config.js"
export {
  ApprovalRequired,
  BudgetControl,
  BudgetLiftFailed,
  makeSandboxPool,
  NotBudgetHeld,
  runSandboxSweep,
  SandboxJobInvalid,
  sandboxJobKinds,
  type SandboxPool,
  type SandboxPoolServices,
  sandboxSweepInterval,
  type SweepReport,
  withSandboxOperations
} from "./sandbox-jobs.js"
export { openSandboxDatabase } from "./sandbox-store.js"
export { runWorkAbandon } from "./work-abandon.js"
export { runWorkReassign } from "./work-reassign.js"

export type HostdLifetimeFork = <A, E>(effect: Effect.Effect<A, E>) => Effect.Effect<void>

export interface HostdOperationsComposition {
  readonly config: HostConfiguration
  readonly defaultOperations: HostOperations
  /** Registers accepted work for interruption when the hostd process scope closes. */
  readonly fork: HostdLifetimeFork
  /**
   * Whether any Work job is still to run: waiting for approval (and not
   * expired), approved and queued, or running. Its preflight tokens hash the
   * whole Work store until it runs, so a background Work writer defers its
   * writes while this is true.
   */
  readonly hasOutstandingWorkJob: Effect.Effect<boolean, FleetStoreError>
  /**
   * The worker Fleet recorded as started for a job, or null when the job is
   * unknown or started none. The authority for which agent a job started;
   * fails with `FleetStoreError` when the job store can't be read.
   */
  readonly startedWorker: (jobId: string) => Effect.Effect<AgentWorkerIdentity | null, FleetStoreError>
}

export type HostdOperationsComposer = (
  composition: HostdOperationsComposition
) => Effect.Effect<HostOperations, HostdOperationsCompositionError>

export interface HostdProgramOptions {
  readonly composeOperations?: HostdOperationsComposer
  /** This computer's paths; read from the OS and environment (`HubPaths.fromSystem`) when absent. */
  readonly paths?: HubPathTable
  /**
   * Told the file holding a pending AWS sign-in's URL when the owner starts one (see `makeAwsSignIn`'s
   * `onPending`). Logs the path when absent.
   */
  readonly onAwsSignInPending?: (pendingFile: string) => Effect.Effect<void>
  /**
   * The Node running hostd (`process.execPath`, from the executable); installed apps run on it. Required: the entry owns
   * the executable's path, and without it the hub starts no app.
   */
  readonly node: string
}

export const makeHostdOperations = Effect.fn("Hostd.makeOperations")(function*(
  config: HostConfiguration,
  composeOperations?: HostdOperationsComposer,
  jobs?: JobStore,
  standalone = false
) {
  const scope = yield* Scope.Scope
  const defaultOperations = yield* makeHostOperations(config, { standalone })
  if (composeOperations === undefined) return defaultOperations
  const fork: HostdLifetimeFork = (effect) => Effect.forkIn(effect, scope).pipe(Effect.asVoid)
  const composed = yield* composeOperations({
    config,
    defaultOperations,
    fork,
    hasOutstandingWorkJob: jobs === undefined ? noJobStore : hasOutstandingWorkJob(jobs),
    startedWorker: jobs === undefined ? noStartedWorkerStore : (jobId) => startedWorker(jobs, jobId)
  })
  yield* copyTaskWorkRegistration(defaultOperations.listAgents, composed.listAgents)
  // The host's refusals are not the composer's to drop: a standalone host refuses them however its
  // operations were built.
  return { ...composed, notSetUp: defaultOperations.notSetUp }
})

const hostdProgram = Effect.fn("Hostd.program")(function*(options: HostdProgramOptions) {
  const paths = yield* Path.Path
  const source = yield* fleetConfigSource
  // Nothing at the default path is a computer outside any fleet: run as its own local hub. An explicit
  // path, a dangling symlink or a broken file still fails.
  const loaded = yield* loadConfigurationOrStandalone(source.path, { standaloneWhenMissing: !source.explicit })
  const config = loaded.config
  const codeHost = yield* readCodeHost
  const stacksHost = yield* readStacksHost
  const sandboxesHost = yield* readSandboxesHost
  const sandboxPool = config.sandboxPool === undefined
    ? null
    : yield* Schema.decodeUnknownEffect(PoolContract)(config.sandboxPool).pipe(
      Effect.mapError(() => new FleetValidationError({ detail: "sandboxPool must decode as a pool contract" }))
    )
  // The pool itself, as config.sandboxPool.mode says: null when absent or off. Its sweep runs for hostd's life.
  const nukeBinary = yield* Config.option(Config.String("AWS_NUKE"))
  const httpContext = yield* Layer.build(FetchHttpClient.layer)
  const sandboxes = yield* makeSandboxPoolFromConfig({
    sandboxPool: config.sandboxPool,
    stateDirectory: config.stateDirectory,
    nukeBinary: Option.getOrUndefined(nukeBinary),
    onPending: options.onAwsSignInPending ??
      ((pendingFile) => Console.log(`hostd: an AWS sign-in is waiting; its URL is in ${pendingFile}`))
  }).pipe(Effect.provideContext(httpContext))
  if (sandboxes !== null) {
    yield* Console.log(`hostd: sandbox pool ${sandboxes.mode}`)
    const unserved = sandboxesHostWarning(config.host, sandboxesHost)
    if (unserved !== null) yield* Console.error(unserved)
    yield* Effect.forkScoped(sandboxes.sweep)
  }
  const store = yield* Effect.acquireRelease(
    JobStore.open(paths.join(config.stateDirectory, "jobs.sqlite")),
    (opened) => Effect.sync(() => opened.close())
  )
  const composed = yield* makeHostdOperations(
    config,
    options.composeOperations,
    store,
    loaded._tag === "Standalone"
  )
  // Live mode adds the sandbox.* jobs; observe and off serve none.
  const operations = sandboxes === null ? composed : sandboxes.withOperations(composed)
  const service = yield* makeFleetService({
    approvalEnabled: config.crossHost,
    host: config.host,
    operations,
    store
  })
  yield* copyTaskWorkRegistration(operations.listAgents, service)
  const modulePath = yield* paths.fromFileUrl(new URL(import.meta.url))
  const directory = paths.dirname(modulePath)
  const assets = yield* loadUiAssets(directory)
  const relay = { directory: paths.join(config.stateDirectory, "relay") }
  // Installed apps are read from this computer's apps.json (HERDR_HUB_CONFIG, else the OS default) and run as
  // children of this process: sockets under the runtime directory, logs and manifest cache under the hub's state.
  const hubPaths = yield* HubPaths
  const appPlaces = {
    configPath: hubPaths.appsConfig,
    runtimeDirectory: hubPaths.hubRuntime,
    stateDirectory: hubPaths.hubState
  }
  const apps = { ...appPlaces, node: options.node }
  const relayOptions = config.lanWork === undefined ? { relay, apps } : { relay, apps, lanWork: config.lanWork }
  // Absent hosts stay absent: the server reads a missing key as "not configured".
  const withCode = codeHost === null ? relayOptions : { ...relayOptions, codeHost }
  const withStacks = stacksHost === null ? withCode : { ...withCode, stacksHost }
  const withSandboxesHost = sandboxesHost === null ? withStacks : { ...withStacks, sandboxesHost }
  // A served pool always names its mode: off when the pool isn't built, which takes no jobs.
  const serverOptions: HttpServerOptions = sandboxPool === null
    ? withSandboxesHost
    : sandboxes === null
    ? { ...withSandboxesHost, sandboxPool, sandboxPoolMode: "off" }
    : { ...withSandboxesHost, sandboxPool, sandboxPoolMode: sandboxes.mode, awsSignIn: sandboxes.signIn }
  const server = yield* Effect.acquireRelease(
    Effect.tryPromise({
      try: () => startHttpServer(config, service, assets, serverOptions),
      catch: (cause) => new FleetOperationError({ cause, detail: String(cause), operation: "hostd.listen" })
    }),
    (running) => Effect.promise(running.close)
  )
  yield* Console.log(
    `hostd: ${config.host} local=${server.url} work=${server.workUrl ?? "canonical"} tailnet=${
      server.tailnetUrl ?? "disabled"
    } approval=${server.approvalUrl ?? "disabled"} serve=${server.serveUrl ?? "disabled"} lan-work=${
      server.lanWorkUrl ?? "disabled"
    }`
  )
  if (loaded._tag === "Standalone") yield* Console.error(standaloneNotice(loaded.path, server.url))
  if (server.lanWorkPairingCode !== null) {
    yield* Console.log(`LAN Work pairing code: ${Redacted.value(server.lanWorkPairingCode)}`)
  }
  return yield* Effect.never
})

/**
 * Builds the hostd process as one Effect program. Consumers may decorate the
 * package-owned typed operations without replacing startup, approval, or HTTP
 * authorization behavior. The caller owns the single runtime and Node layer;
 * the program resolves this computer's paths itself unless `options.paths` names them.
 */
export const makeHostdProgram = (options: HostdProgramOptions) =>
  hostdProgram(options).pipe(
    Effect.provideServiceEffect(
      HubPaths,
      options.paths === undefined ? HubPaths.fromSystem : Effect.succeed(options.paths)
    )
  )
