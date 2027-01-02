#!/usr/bin/env node
import { NodeCrypto, NodeHttpClient, NodeRuntime, NodeServices } from "@effect/platform-node"
import { browserLaunch, type BrowserLaunchOutputError, BrowserOpener } from "@knpkv/browser-pairing/launch"
import {
  codeCommitMockAwsClientConfig,
  decodeCodeCommitMockEndpointEffect,
  withCodeCommitMock
} from "@knpkv/codecommit-core/MockTransport.js"
import * as Cause from "effect/Cause"
import * as Config from "effect/Config"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as HttpClient from "effect/http/HttpClient"
import * as Layer from "effect/Layer"
import * as Logger from "effect/Logger"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as Predicate from "effect/Predicate"
import * as Redacted from "effect/Redacted"
import * as Schema from "effect/Schema"
import * as Scope from "effect/Scope"
import * as Stdio from "effect/Stdio"
import * as Stream from "effect/Stream"

import * as FileSystem from "effect/FileSystem"
import { AgentModelId, AgentProvider } from "../api/agent.js"
import { PersonId, WorkspaceId } from "../domain/identifiers.js"
import { TerminalRecovery, terminalRecoveryLayer } from "./auth/TerminalRecovery.js"
import { classifyControlCenterCliArguments } from "./cliArguments.js"
import {
  decodeCodeCommitMockSourceFixture,
  decodeControlCenterDataPaths,
  optionalNonBlankConfigurationValue,
  prepareControlCenterDataRoot,
  PrReviewTimingConfiguration,
  resolvePreparedControlCenterDataRoot
} from "./cliConfiguration.js"
import { openControlCenter } from "./ControlCenterOpen.js"
import {
  chooseControlCenterDataRoot,
  ControlCenterLegacyDataRootFound,
  legacyDataRootAction,
  legacyDataRootCandidate,
  legacyDataRootNotice
} from "./dataRootDefault.js"
import { ControlCenterObservabilityLive } from "./observability.js"
import {
  type BackupVerification,
  createOfflineVerifiedBackup,
  restoreBackup,
  verifyBackup
} from "./persistence/backup/index.js"
import { DatabaseInitializationError } from "./persistence/errors.js"
import { AgentLeaseOwner } from "./persistence/repositories/agentJobModels.js"
import { WorkspaceName } from "./persistence/repositories/models.js"
import { ControlCenterBootstrap } from "./runtime/Bootstrap.js"
import { makeControlCenterServer } from "./runtime/ControlCenterServer.js"
import { ServerLifecycle } from "./runtime/ServerLifecycle.js"
import {
  makeTerminalControlToken,
  supportsTerminalLogin,
  type TerminalLoginControlOptions,
  terminalWebControl
} from "./runtime/TerminalLoginControl.js"
import { decodeBindConfig } from "./security/BindConfig.js"

const DEFAULT_WORKSPACE_ID = WorkspaceId.make("01890f6f-6d6a-7cc0-98d2-000000000001")
const DEFAULT_OWNER_ID = PersonId.make("01890f6f-6d6a-7cc0-98d2-000000000002")

const commaSeparated = (value: string): ReadonlyArray<string> =>
  value
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)

const serverConfiguration = Config.all({
  agentClaudeExecutable: Config.String("CONTROL_CENTER_AGENT_CLAUDE_EXECUTABLE").pipe(Config.withDefault("")),
  agentClaudeModel: Config.String("CONTROL_CENTER_AGENT_CLAUDE_MODEL").pipe(Config.withDefault("")),
  agentCodexExecutable: Config.String("CONTROL_CENTER_AGENT_CODEX_EXECUTABLE").pipe(Config.withDefault("")),
  agentCodexModel: Config.String("CONTROL_CENTER_AGENT_CODEX_MODEL").pipe(Config.withDefault("")),
  agentOpenAiApiKey: Config.Redacted("CONTROL_CENTER_AGENT_OPENAI_API_KEY").pipe(
    Config.withDefault(Redacted.make(""))
  ),
  agentOpenAiApiUrl: Config.String("CONTROL_CENTER_AGENT_OPENAI_API_URL").pipe(Config.withDefault("")),
  agentOpenAiModel: Config.String("CONTROL_CENTER_AGENT_OPENAI_MODEL").pipe(Config.withDefault("")),
  agentCwd: Config.String("CONTROL_CENTER_AGENT_CWD").pipe(Config.withDefault("")),
  agentProviders: Config.String("CONTROL_CENTER_AGENT_PROVIDERS").pipe(Config.withDefault("")),
  prReviewSbxEnabled: Config.Boolean("CONTROL_CENTER_PR_REVIEW_SBX_ENABLED").pipe(Config.withDefault(false)),
  prReviewSbxExecutable: Config.String("CONTROL_CENTER_PR_REVIEW_SBX_EXECUTABLE").pipe(Config.withDefault("sbx")),
  prReviewSbxTemplate: Config.String("CONTROL_CENTER_PR_REVIEW_SBX_TEMPLATE").pipe(Config.withDefault("")),
  prReviewCodexExecutable: Config.String("CONTROL_CENTER_PR_REVIEW_CODEX_EXECUTABLE").pipe(
    Config.withDefault("codex")
  ),
  prReviewClaudeExecutable: Config.String("CONTROL_CENTER_PR_REVIEW_CLAUDE_EXECUTABLE").pipe(
    Config.withDefault("claude")
  ),
  prReviewBudgetMillis: Config.Int("CONTROL_CENTER_PR_REVIEW_BUDGET_MILLIS").pipe(
    Config.withDefault(1_200_000)
  ),
  prReviewMaximumDurationMillis: Config.Int("CONTROL_CENTER_PR_REVIEW_MAXIMUM_DURATION_MILLIS").pipe(
    Config.withDefault(3_600_000)
  ),
  allowedHosts: Config.String("CONTROL_CENTER_ALLOWED_HOSTS").pipe(Config.withDefault("")),
  allowedOrigins: Config.String("CONTROL_CENTER_ALLOWED_ORIGINS").pipe(Config.withDefault("")),
  allowInsecureLan: Config.Boolean("CONTROL_CENTER_ALLOW_INSECURE_LAN").pipe(Config.withDefault(false)),
  directTlsCertificateRef: Config.String("CONTROL_CENTER_TLS_CERTIFICATE_REF").pipe(Config.withDefault("")),
  directTlsPrivateKeyRef: Config.String("CONTROL_CENTER_TLS_PRIVATE_KEY_REF").pipe(Config.withDefault("")),
  host: Config.String("CONTROL_CENTER_HOST").pipe(Config.withDefault("127.0.0.1")),
  codeCommitMockEndpoint: Config.String("CODECOMMIT_MOCK_ENDPOINT").pipe(Config.withDefault("")),
  codeCommitMockGitRemote: Config.String("CODECOMMIT_MOCK_GIT_REMOTE").pipe(Config.withDefault("")),
  codeCommitMockGitRepository: Config.String("CODECOMMIT_MOCK_GIT_REPOSITORY").pipe(Config.withDefault("")),
  port: Config.Int("CONTROL_CENTER_PORT").pipe(Config.withDefault(4173)),
  publicOrigin: Config.String("CONTROL_CENTER_PUBLIC_ORIGIN").pipe(Config.withDefault("")),
  trustedProxyAddresses: Config.String("CONTROL_CENTER_TRUSTED_PROXY_ADDRESSES").pipe(Config.withDefault(""))
})

const writeStdoutLine = (value: string) =>
  Stdio.Stdio.use((stdio) => Stream.make(`${value}\n`).pipe(Stream.run(stdio.stdout())))

const writeStderrLine = (value: string) =>
  Stdio.Stdio.use((stdio) => Stream.make(`${value}\n`).pipe(Stream.run(stdio.stderr())))

/**
 * `CONTROL_CENTER_DATA_ROOT`, else the per-user default under `HOME` (`USERPROFILE` on Windows). An old
 * working-directory root gets a notice, and refuses the start while the default does not exist yet unless
 * the command creates it from a backup (`restore`).
 */
const dataRootConfiguration = Effect.fn("ControlCenterCli.dataRootConfiguration")(function*(
  creatingDefault: boolean
) {
  const environment = yield* Config.all({
    configured: Config.option(Config.String("CONTROL_CENTER_DATA_ROOT")),
    xdgDataHome: Config.option(Config.String("XDG_DATA_HOME")),
    home: Config.option(Config.String("HOME").pipe(Config.orElse(() => Config.String("USERPROFILE"))))
  })
  const choice = yield* chooseControlCenterDataRoot(environment)
  const legacyRoot = yield* legacyDataRootCandidate(choice)
  const fileSystem = yield* FileSystem.FileSystem
  const action = legacyDataRootAction({
    legacyRoot,
    legacyExists: Option.isSome(legacyRoot) && (yield* fileSystem.exists(legacyRoot.value)),
    defaultExists: yield* fileSystem.exists(choice.dataRoot),
    creatingDefault
  })
  if (action._tag === "None") return choice.dataRoot
  const refused = action._tag === "Refuse"
  yield* writeStderrLine(legacyDataRootNotice({ legacyRoot: action.legacyRoot, dataRoot: choice.dataRoot, refused }))
  if (refused) return yield* new ControlCenterLegacyDataRootFound({ legacyRoot: action.legacyRoot })
  return choice.dataRoot
})

const verificationLine = (complete: string, degraded: string, verification: BackupVerification): string =>
  verification._tag === "Complete"
    ? complete
    : `${degraded} ${verification.reproducibleBlobGaps.length} reproducible cache gaps.`

class ControlCenterCliUsageError extends Schema.TaggedError<ControlCenterCliUsageError>()(
  "ControlCenterCliUsageError",
  { command: Schema.String }
) {}

class ControlCenterCliConfigurationError extends Schema.TaggedError<
  ControlCenterCliConfigurationError
>()("ControlCenterCliConfigurationError", {
  reason: Schema.Literal("pr-review-provider-unavailable")
}) {}

const USAGE =
  "Usage: control-center [--help | --no-open | serve | recover-owner | backup <archive> | verify-backup <archive> | restore <archive>]"

const program = Effect.scoped(
  Effect.gen(function*() {
    const path = yield* Path.Path
    const stdio = yield* Stdio.Stdio
    const args = yield* stdio.args
    const invocation = classifyControlCenterCliArguments(args)
    if (invocation._tag === "help") return yield* writeStdoutLine(USAGE)
    if (invocation._tag === "invalid") {
      yield* writeStderrLine(USAGE)
      return yield* new ControlCenterCliUsageError({ command: invocation.command })
    }

    if (invocation._tag === "verify-backup") {
      const verification = yield* verifyBackup(invocation.archiveRoot)
      yield* writeStdoutLine(verificationLine("Backup verified.", "Backup verified with", verification))
      return
    }

    const configuredDataRoot = yield* dataRootConfiguration(invocation._tag === "restore")
    if (invocation._tag === "restore") {
      const restored = yield* restoreBackup({
        archiveRoot: invocation.archiveRoot,
        configuredDataRoot
      })
      yield* writeStdoutLine(verificationLine("Backup restored.", "Backup restored with", restored.verification))
      return
    }

    const configuredDataPaths = yield* decodeControlCenterDataPaths(configuredDataRoot)
    if (invocation._tag === "backup") {
      const existingDataPaths = yield* resolvePreparedControlCenterDataRoot(configuredDataPaths)
      const published = yield* createOfflineVerifiedBackup({
        destination: invocation.archiveRoot,
        persistenceConfig: existingDataPaths.persistenceConfig
      })
      yield* writeStdoutLine(verificationLine("Backup created.", "Backup created with", published.verification))
      return
    }

    if (invocation._tag === "recover-owner") {
      const dataPaths = yield* prepareControlCenterDataRoot(configuredDataPaths)
      const recoveryServices = yield* Layer.build(terminalRecoveryLayer(dataPaths.persistenceConfig))
      const recovery = Context.get(recoveryServices, TerminalRecovery)
      const issued = yield* recovery.issueOwnerRecovery({
        workspaceId: DEFAULT_WORKSPACE_ID,
        actor: { _tag: "human", personId: DEFAULT_OWNER_ID },
        revokeExistingOwnerSessions: true
      })
      yield* writeStdoutLine(`Recovery pairing code: ${Redacted.value(issued.pairingCode)}`)
      return
    }

    const configured = yield* serverConfiguration
    const allowedHosts = commaSeparated(configured.allowedHosts)
    const allowedOrigins = commaSeparated(configured.allowedOrigins)
    const trustedProxyAddresses = commaSeparated(configured.trustedProxyAddresses)
    const hasDirectTlsInput = configured.directTlsCertificateRef.length > 0 ||
      configured.directTlsPrivateKeyRef.length > 0
    const bindConfig = yield* decodeBindConfig({
      host: configured.host,
      port: configured.port,
      allowInsecureLan: configured.allowInsecureLan,
      ...((configured.publicOrigin.length > 0) && { publicOrigin: configured.publicOrigin }),
      ...((allowedHosts.length > 0) && { allowedHosts }),
      ...((allowedOrigins.length > 0) && { allowedOrigins }),
      ...((trustedProxyAddresses.length > 0) && { trustedProxyAddresses }),
      ...(hasDirectTlsInput && {
        directTls: {
          certificateRef: configured.directTlsCertificateRef,
          privateKeyRef: configured.directTlsPrivateKeyRef
        }
      })
    })

    const serve = Effect.fn("ControlCenterCli.serve")(
      function*(onReady?: (url: string) => Effect.Effect<void, BrowserLaunchOutputError>) {
        const dataPaths = yield* prepareControlCenterDataRoot(configuredDataPaths)
        const controlToken = supportsTerminalLogin(bindConfig) ? yield* makeTerminalControlToken : undefined
        const programScope = yield* Effect.scope
        const observabilityScope = yield* Scope.fork(programScope)
        const observabilityServices = yield* Layer.buildWithScope(ControlCenterObservabilityLive, observabilityScope)
        return yield* Effect.gen(function*() {
          const agentProviders = yield* Schema.decodeUnknownEffect(
            Schema.Array(AgentProvider).check(Schema.isUnique())
          )(
            commaSeparated(configured.agentProviders)
          )
          const agentCwd = agentProviders.length === 0
            ? null
            : yield* Schema.decodeUnknownEffect(Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty()))(
              configured.agentCwd
            )
          const codexModel = configured.agentCodexModel.length === 0
            ? undefined
            : yield* Schema.decodeUnknownEffect(AgentModelId)(configured.agentCodexModel)
          const claudeModel = configured.agentClaudeModel.length === 0
            ? undefined
            : yield* Schema.decodeUnknownEffect(AgentModelId)(configured.agentClaudeModel)
          const openAiConfigured = configured.agentOpenAiApiUrl.length > 0 ||
            configured.agentOpenAiModel.length > 0 ||
            Redacted.value(configured.agentOpenAiApiKey).length > 0
          const openAiCompatible = openAiConfigured
            ? {
              apiUrl: yield* Schema.decodeUnknownEffect(
                Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty(), Schema.isMaxLength(2_000))
              )(configured.agentOpenAiApiUrl),
              model: yield* Schema.decodeUnknownEffect(AgentModelId)(configured.agentOpenAiModel),
              ...(!(Redacted.value(configured.agentOpenAiApiKey).length === 0) &&
                { apiKey: configured.agentOpenAiApiKey })
            }
            : undefined
          if (
            configured.prReviewSbxEnabled &&
            openAiCompatible === undefined &&
            !agentProviders.includes("codex") &&
            !agentProviders.includes("claude")
          ) {
            return yield* new ControlCenterCliConfigurationError({
              reason: "pr-review-provider-unavailable"
            })
          }
          const prReviewTiming = yield* Schema.decodeUnknownEffect(
            PrReviewTimingConfiguration
          )({
            budgetMillis: configured.prReviewBudgetMillis,
            maximumSandboxDurationMillis: configured.prReviewMaximumDurationMillis
          })
          const sbxExecutable = optionalNonBlankConfigurationValue(
            configured.prReviewSbxExecutable
          )
          const sbxTemplate = optionalNonBlankConfigurationValue(
            configured.prReviewSbxTemplate
          )
          const prReviewCodexExecutable = optionalNonBlankConfigurationValue(
            configured.prReviewCodexExecutable
          )
          const prReviewClaudeExecutable = optionalNonBlankConfigurationValue(
            configured.prReviewClaudeExecutable
          )
          const codeCommitMockEndpoint = optionalNonBlankConfigurationValue(configured.codeCommitMockEndpoint)
          const decodedCodeCommitMockEndpoint = codeCommitMockEndpoint === undefined
            ? undefined
            : yield* decodeCodeCommitMockEndpointEffect(codeCommitMockEndpoint)
          const codeCommitHttpClient = decodedCodeCommitMockEndpoint === undefined
            ? undefined
            : yield* Layer.build(NodeHttpClient.layerFetch).pipe(
              Effect.map((context) =>
                withCodeCommitMock(Context.get(context, HttpClient.HttpClient), decodedCodeCommitMockEndpoint)
              )
            )
          const codeCommitMockSourceFixture = yield* decodeCodeCommitMockSourceFixture({
            gitRemote: optionalNonBlankConfigurationValue(configured.codeCommitMockGitRemote),
            repositoryName: optionalNonBlankConfigurationValue(configured.codeCommitMockGitRepository),
            mockEndpoint: decodedCodeCommitMockEndpoint
          })
          const staticRoot = yield* path.fromFileUrl(new URL("../../client", import.meta.url))
          const services = yield* Layer.build(
            makeControlCenterServer({
              bindConfig,
              ...(controlToken !== undefined && {
                terminalLoginControl: {
                  token: controlToken,
                  workspaceId: DEFAULT_WORKSPACE_ID,
                  owner: { _tag: "human", personId: DEFAULT_OWNER_ID }
                } satisfies TerminalLoginControlOptions
              }),
              firstPartyPluginRuntime: true,
              governedActionExecution: {
                workspaceId: DEFAULT_WORKSPACE_ID
              },
              bootstrap: {
                owner: { _tag: "human", personId: DEFAULT_OWNER_ID },
                workspaceId: DEFAULT_WORKSPACE_ID,
                workspaceName: WorkspaceName.make("Control Center")
              },
              persistenceConfig: dataPaths.persistenceConfig,
              ...(!(codeCommitHttpClient === undefined) && { codeCommitHttpClient }),
              ...(!(codeCommitHttpClient === undefined) && {
                codeCommitAwsConfiguration: codeCommitMockAwsClientConfig
              }),
              prReviewWorker: configured.prReviewSbxEnabled
                ? {
                  workspaceId: DEFAULT_WORKSPACE_ID,
                  workspaceRoot: path.join(dataPaths.dataRoot, "pr-review-workspaces"),
                  ...(!(sbxExecutable === undefined) && { sbxExecutable }),
                  ...(!(sbxTemplate === undefined) && { sbxTemplate }),
                  ...(!(prReviewCodexExecutable === undefined) && { codexExecutable: prReviewCodexExecutable }),
                  ...(!(prReviewClaudeExecutable === undefined) && { claudeExecutable: prReviewClaudeExecutable }),
                  ...(!(codeCommitMockSourceFixture === undefined) && { codeCommitMockSourceFixture }),
                  reviewBudgetMillis: prReviewTiming.budgetMillis,
                  leaseOwner: AgentLeaseOwner.make("control-center-pr-review-worker"),
                  maximumSandboxDurationMillis: prReviewTiming.maximumSandboxDurationMillis
                }
                : null,
              releaseAgent: agentCwd === null && openAiCompatible === undefined
                ? null
                : {
                  cwd: agentCwd ?? ".",
                  enabledProviders: agentProviders,
                  ...((configured.agentCodexExecutable.length > 0) &&
                    { codexExecutable: configured.agentCodexExecutable }),
                  ...(!(codexModel === undefined) && { codexModel }),
                  ...((configured.agentClaudeExecutable.length > 0) &&
                    { claudeExecutable: configured.agentClaudeExecutable }),
                  ...(!(claudeModel === undefined) && { claudeModel }),
                  ...(!(openAiCompatible === undefined) && { openAiCompatible })
                },
              secretRoot: dataPaths.secretRoot,
              staticAssets: { publicAssets: ["favicon.svg"], root: staticRoot }
            })
          )
          const bootstrap = Context.get(services, ControlCenterBootstrap)
          const lifecycle = Context.get(services, ServerLifecycle)
          yield* lifecycle.registerDrainHook({
            hookId: "telemetry.otlp-export",
            run: Scope.close(observabilityScope, Exit.void)
          })

          // Publish the control file before announcing readiness, so a caller that stops the server
          // on the listening line never interrupts it before the drain handler is installed.
          const control = controlToken === undefined ? undefined : yield* terminalWebControl(dataPaths)
          if (control !== undefined && controlToken !== undefined) {
            yield* control.registerControlFile({ origin: bindConfig.publicOrigin, token: Redacted.value(controlToken) })
              .pipe(
                Effect.catchTag(
                  "ControlFileError",
                  () =>
                    writeStderrLine(
                      "Could not publish Control Center terminal sign-in; use an existing paired browser."
                    )
                )
              )
          }
          yield* writeStdoutLine(`Control Center listening at ${bindConfig.publicOrigin}`)
          if (onReady === undefined && bootstrap._tag === "pairing-issued") {
            yield* writeStdoutLine(`Pairing code: ${Redacted.value(bootstrap.pairingCode)}`)
          } else if (onReady === undefined && bootstrap._tag === "already-initialized") {
            yield* writeStdoutLine("Workspace ready. Use an existing paired browser.")
          }
          if (control !== undefined && onReady !== undefined) {
            const loginUrl = yield* control.requestLoginUrl
            yield* onReady(loginUrl)
          }
          return yield* Effect.never.pipe(
            Effect.onInterrupt(() =>
              writeStdoutLine("Control Center draining.").pipe(
                Effect.andThen(lifecycle.drainWithin("10 seconds")),
                Effect.flatMap((result) => {
                  switch (result._tag) {
                    case "Drained":
                      return writeStdoutLine("Control Center drained.")
                    case "DeadlineExceeded":
                      return writeStderrLine("Control Center drain deadline reached.")
                    case "HooksFailed":
                      return writeStderrLine(`Control Center drain hooks failed: ${result.hookIds.join(", ")}.`)
                  }
                })
              )
            )
          )
        }).pipe(Effect.provide(observabilityServices))
      }
    )

    if (invocation._tag === "serve") return yield* serve()
    const browser = yield* Config.option(Config.String("BROWSER")).pipe(Effect.map(Option.getOrUndefined))
    const ci = yield* Config.option(Config.String("CI")).pipe(Effect.map(Option.getOrUndefined))
    const launch = browserLaunch({
      noOpen: invocation.noOpen,
      browser,
      ci,
      interactive: yield* stdio.stdoutIsTerminal
    })
    const login = Effect.gen(function*() {
      const fs = yield* FileSystem.FileSystem
      if (!(yield* fs.exists(configuredDataPaths.dataRoot))) return Option.none<string>()
      const paths = yield* resolvePreparedControlCenterDataRoot(configuredDataPaths)
      const control = yield* terminalWebControl(paths)
      return yield* control.requestLoginUrl.pipe(
        Effect.map(Option.some),
        Effect.catchTag("WebNotRunning", () => Effect.succeed(Option.none<string>()))
      )
    })
    // Reuse-or-start prints the sign-in result on stdout, so server logs move to stderr here only.
    return yield* openControlCenter({ bindConfig, login, serve: (onReady) => serve(onReady), launch }).pipe(
      Effect.provideService(Logger.LogToStderr, true)
    )
  })
)

const findDatabaseInitializationError = <UnparsedInput>(
  value: UnparsedInput,
  remainingWrapperDepth = 2
): DatabaseInitializationError | null => {
  if (Schema.is(DatabaseInitializationError)(value)) return value
  if (
    remainingWrapperDepth > 0 &&
    Predicate.hasProperty(value, "_tag") &&
    value._tag === "ServeError" &&
    Predicate.hasProperty(value, "cause")
  ) {
    return findDatabaseInitializationError(value.cause, remainingWrapperDepth - 1)
  }
  return null
}

const reportProgramFailure = <E>(cause: Cause.Cause<E>) => {
  const error = Cause.findErrorOption(cause)
  const isUsageError = Option.exists(
    error,
    (value) => Predicate.hasProperty(value, "_tag") && value._tag === "ControlCenterCliUsageError"
  )
  if (isUsageError) return Effect.void
  const errorTagIs = (tag: string) =>
    Option.exists(error, (value) => Predicate.hasProperty(value, "_tag") && value._tag === tag)
  // The notice already said what to do; a second, generic line would bury it.
  if (errorTagIs("ControlCenterLegacyDataRootFound")) return Effect.void
  if (errorTagIs("ControlCenterHomeUnset")) {
    return writeStderrLine("Control Center has no data root: set CONTROL_CENTER_DATA_ROOT or HOME.")
  }
  const databaseInitializationError = Option.flatMap(
    error,
    (value) => Option.fromNullishOr(findDatabaseInitializationError(value))
  )
  if (Option.isSome(databaseInitializationError)) {
    const operation = databaseInitializationError.value.operation
    return writeStderrLine(`Control Center command failed (DatabaseInitializationError: ${operation}).`).pipe(
      Effect.andThen(
        operation === "verify-schema"
          ? writeStderrLine(
            "The database schema does not match this pre-stable build. Back up the data root if needed, " +
              "then explicitly recreate local development data or choose a new CONTROL_CENTER_DATA_ROOT. " +
              "Automatic migrations are disabled until schema stability."
          )
          : Effect.void
      )
    )
  }
  const errorTag = Option.flatMap(
    error,
    (value) =>
      Predicate.hasProperty(value, "_tag") && Predicate.isString(value._tag)
        ? Option.some(value._tag)
        : Option.none<string>()
  )
  const message = Option.match(errorTag, {
    onNone: () => "Control Center command failed unexpectedly.",
    onSome: (tag) => `Control Center command failed (${tag}).`
  })
  return writeStderrLine(message)
}

NodeRuntime.runMain(
  program.pipe(
    Effect.tapCause(reportProgramFailure),
    Effect.provide(
      Layer.mergeAll(
        NodeServices.layer,
        NodeCrypto.layer,
        BrowserOpener.layer.pipe(Layer.provide(NodeServices.layer)),
        NodeHttpClient.layerFetch
      )
    )
  ),
  { disableErrorReporting: true }
)
