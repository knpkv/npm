import { NodeCrypto, NodeHttpClient, NodeServices } from "@effect/platform-node"
import type {
  Conflict,
  ConnectPeerError,
  ConnectPeerTarget,
  PeerLimitsTarget,
  PeerUsageTarget,
  TerminalAgentNotFoundError,
  TerminalBusyError,
  TerminalConnector,
  TerminalProtocolError,
  TerminalTransportError,
  TooManySelfUpdates
} from "@knpkv/herdr-connect"
import {
  AgentActivityStore,
  AgentArchiveStore,
  AgentPostStore,
  AgentRelationshipStore,
  ConnectAgent,
  ConnectAgentCursor,
  ConnectArchiveCursor,
  ConnectPost,
  ConnectPostCursor,
  ConnectStoreBusyError,
  Denied,
  fetchPeerConnectAgents,
  fleetConnectAgents,
  fleetLimits,
  fleetUsage,
  hubLimits,
  hubUsage,
  InvalidReport,
  localConnectAgents,
  makeConnectHueEnrichment,
  makeHerdrTerminalConnector,
  pageFleetConnectAgents,
  TerminalCapabilities,
  TerminalClientCommand,
  terminalCommandMaxPayloadBytes,
  terminalFrameMaxEncodedBytes,
  TerminalSelection,
  TerminalServerSignal,
  TerminalTakenOverClose,
  Unavailable,
  UnboundAgent,
  UsageQuery
} from "@knpkv/herdr-connect"
import type {
  FleetJobConflictError,
  FleetOperationUnavailableError,
  FleetRepositoryNotAbsoluteError,
  FleetService,
  FleetStoreBusyError,
  FleetStoreError,
  FleetTransitionConflictError,
  HostConfiguration,
  JobRecord,
  SubmissionProvenance
} from "@knpkv/herdr-fleet"
import {
  decodeBoundedResponseJson,
  FleetApprovalError,
  FleetAuthorizationError,
  FleetJobNotFoundError,
  FleetOperationError,
  fleetResponseBodyMaxBytes,
  FleetValidationError,
  JobHash,
  JobIdentifier,
  JobRequest,
  PeerPendingDecodeError,
  PeerPendingHostMismatchError,
  PeerPendingStatusError,
  PeerPendingTimeoutError,
  PeerPendingTransportError,
  PeerPendingUnavailableError,
  PendingApprovalCursor
} from "@knpkv/herdr-fleet"
import { type FleetHostName, JobHistoryPage, JobPayload, JobRecord as JobRecordSchema } from "@knpkv/herdr-fleet/model"
import type { TailscaleAuthorizationError } from "@knpkv/herdr-tailscale"
import { authorizeWhois, discoverFleetPeers, layer as tailscaleLayer, Tailscale } from "@knpkv/herdr-tailscale"
import { readHostLimits, readHostUsage, staleWhileRevalidate, usageCache } from "@knpkv/herdr-usage/host"
import type {
  WorkCheckpointConflictError,
  WorkProjectionError,
  WorkPullRequestAttachConflict,
  WorkPullRequestLinkError,
  WorkRecoveryContextError,
  WorkService,
  WorkSnapshots,
  WorkStoreError
} from "@knpkv/herdr-work"
import { approvalTargetMatchesOrigin, makeWorkService, WorkSnapshotWindow, WorkStore } from "@knpkv/herdr-work"
import {
  WorkAdmissionTarget,
  WorkGoalCheckpoint,
  type WorkGoalCheckpoint as WorkGoalCheckpointType,
  WorkPullRequestAttach,
  WorkPullRequestLinkRequest,
  WorkRecoveryTarget
} from "@knpkv/herdr-work/model"
import type { PoolContract } from "@knpkv/sandbox-pool"
import {
  Cause,
  Clock,
  Context,
  Deferred,
  Duration,
  Effect,
  Equal,
  Exit,
  Fiber,
  FileSystem,
  Layer,
  ManagedRuntime,
  Queue,
  Ref,
  Result,
  Schema,
  Scope,
  Semaphore,
  Stream
} from "effect"
import type { Redacted } from "effect"
import * as Digest from "effect/crypto/Digest"
import * as SecureRandom from "effect/crypto/SecureRandom"
import * as HttpClient from "effect/http/HttpClient"
import * as HttpClientRequest from "effect/http/HttpClientRequest"
import * as Path from "effect/Path"
import { ChildProcessSpawner } from "effect/process"
import type * as SemaphoreModule from "effect/Semaphore"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import { createServer as createSecureServer } from "node:https"
import { homedir, tmpdir, userInfo } from "node:os"
import type { Duplex } from "node:stream"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import WebSocketClient, { WebSocketServer } from "ws"
import type { SanitizedJobRecord } from "./approval-request.js"
import { sanitizeJobPayload, sanitizeJobRecord } from "./approval-request.js"
import { resolveApprovalPage } from "./approval-url.js"
import { cliTokenHeader, presentsCliToken, writeCliToken } from "./apps/cli-token.js"
import { answerFleetRead } from "./apps/fleet-read.js"
import { makeAppTokens, makeGrants } from "./apps/grants.js"
import { appNeedsYouProviders } from "./apps/needs-you.js"
import { makeAppRegistry, stateOn } from "./apps/registry.js"
import { AppServiceRefused, handleAppServicesRoute, handleAppsRoute } from "./apps/routes.js"
import { defaultTiming, makeSupervisor, type SupervisorTiming } from "./apps/supervisor.js"
import { authorize, authorizeLoopback, authorizeLoopbackPeer } from "./auth.js"
import type { AwsSignIn } from "./aws-sign-in.js"
import { BlockedPushMutation, StageHeartbeat } from "./blocked-push-model.js"
import { loadBlockedPushObservations } from "./blocked-push-source.js"
import { BlockedPushStore } from "./blocked-push-store.js"
import { makeBlockedPushWorker } from "./blocked-push-worker.js"
import { makeCodeModule } from "./code-module.js"
import {
  type ApprovalDirectory,
  type DashboardHistoryPage,
  type DashboardSnapshot,
  type PendingApproval,
  PendingApprovalContinuation,
  type PendingApprovalFailure,
  PendingApprovalSummary,
  type PendingApprovalTarget
} from "./dashboard-model.js"
import { DashboardResponseBudgetError } from "./errors.js"
import type { ApprovalAppStoreError, PushEndpointNotAllowedError } from "./errors.js"
import { fleetFailureRoutes, type FleetJobReadFailure } from "./fleet-failure-routes.js"
import { failedJobKeys, fleetFailures, fleetFailuresWindowMillis, type HostHistory } from "./fleet-failures.js"
import { fontPreloadLink } from "./font-preload.js"
import { makeHostResources } from "./host-resources.js"
import { callerNeeded, GateCallerUnknown, type GateVerdict, gateVerdict, isDocument } from "./internal/access-gate.js"
import { attachTaskWorkReader } from "./internal/agent-task-work-source.js"
import { dashboardPage, loginGatePage } from "./internal/dashboard-page.js"
import { moduleCallerFor } from "./internal/hub-node.js"
import {
  listenerAggregatesFleet,
  type ListenerMode,
  listenerServesSuperapp,
  listenerServesWork
} from "./internal/listener.js"
import { makeLocalLogin } from "./internal/local-login.js"
import { csrfMatches, makePersonSessions } from "./internal/person-sessions.js"
import { principalAfterLogin, principalFor, type PrincipalInput } from "./internal/principal.js"
import { decodeRelayPostRequest } from "./internal/relay-post-validation.js"
import { decodeRelaySelfBody } from "./internal/relay-self-validation.js"
import { routeFamily } from "./internal/route-families.js"
import { csrfHeader, readCookie, sessionCookieOn, sessionRoute } from "./internal/session-routes.js"
import { requireRemoteTerminalTakeover } from "./internal/terminal-capabilities.js"
import { releaseTerminalScope } from "./internal/terminal-controller.js"
import { relayScrollState, remoteTerminalUrl, terminalSelectionInput } from "./internal/terminal-selection.js"
import {
  isRelayedScrollState,
  makeLatestSignalSender,
  rawText,
  relayTerminalCloseCode,
  terminalBufferCanAccept
} from "./internal/websocket.js"
import { LanWorkPage, LanWorkPairPage } from "./lan-work-view.js"
import {
  decodeLanWorkPairRequest,
  LanWorkConfigurationError,
  type LanWorkCryptoError,
  type LanWorkListenerOptions,
  LanWorkOriginRejectedError,
  type LanWorkPairing,
  type LanWorkPairingExpiredError,
  LanWorkPairingMalformedError,
  type LanWorkPairingRejectedError,
  type LanWorkPairingReplayedError,
  LanWorkPairRequestInput,
  LanWorkSelectionMalformedError,
  lanWorkSessionCookie,
  type LanWorkSessionRejectedError,
  type LanWorkSessionRequiredError,
  makeLanWorkPairing,
  readLanWorkSessionCookie
} from "./lan-work.js"
import {
  ApprovalNotificationCandidate,
  type ApprovalNotificationCandidate as ApprovalNotificationCandidateType,
  PushSubscriptionRecord,
  PushSubscriptionRemoval
} from "./model.js"
import { connectModule, fleetHubModule, resourcesModule } from "./module-contract.js"
import type { NeedsYouCandidate, NeedsYouIssue, NeedsYouProviderResult } from "./module-needs-you.js"
import * as ModuleServer from "./module-server.js"
import { ModuleRouteFailure, type ServerModule } from "./module-server.js"
import { type FleetJobKey, makeNeedsYouStore, type NeedsYouStore } from "./needs-you-store.js"
import { generateVapidKeys, makePushSender } from "./push-sender.js"
import { validatePushEndpoint } from "./push-subscription.js"
import { type ApprovalNotificationBatch, makePushWorker } from "./push-worker.js"
import { relayIconSvg } from "./relay-icon.js"
import { hubCapabilities, HubReadFailed, type HubRelayReads, type PendingJob } from "./relay/capabilities.js"
import { cliBackends, makeRelayHubMount, type RelayHubBackends, type RelayHubMount } from "./relay/mount.js"
import { handleRelayRoute } from "./relay/routes.js"
import type { SandboxPoolMode } from "./sandbox-config.js"
import { makeSandboxesModule, sandboxesListedOn, sandboxesModuleUrl, servesSandboxes } from "./sandboxes-module.js"
import { makeStacksModule } from "./stacks-module.js"
import { ApprovalAppStore } from "./store.js"
import { workCheckpointPath, workPullRequestAttachPath, workSnapshotPath } from "./work-checkpoint.js"

const Approval = Schema.Struct({ hash: JobHash, nonce: Schema.String })
type Approval = typeof Approval.Type
type ApprovalProof = {
  readonly expiresAt: number
  readonly generation: number
  readonly hash: typeof JobHash.Type
  readonly jobId: string
  readonly nonce: string
}
type ApprovalProofUse = {
  readonly approval: Approval
  readonly lockHeld: boolean
  readonly session: ApprovalProofSession
  readonly sessionToken: string
}
type ApprovalProofSession = {
  disclosing: boolean
  expiresAt: number
  locked: boolean
  waiters: number
  readonly lock: SemaphoreModule.Semaphore
  readonly proofsByJob: Map<string, ApprovalProof>
  readonly stagedJobIds: Set<string>
  readonly token: string
}
type ApprovalProofMutation = {
  readonly created: boolean
  readonly previousExpiresAt: number
  readonly previousProofs: ReadonlyMap<string, ApprovalProof>
  readonly session: ApprovalProofSession
}
type ApprovalProofIssuer = (
  records: ReadonlyArray<JobRecord>,
  request: IncomingMessage
) => Effect.Effect<void, FleetOperationError>
const approvalProofCookiePrefix = "fleet_approval_proof_"
const approvalProofMaxAgeSeconds = 15 * 60
const approvalProofSessionMaxCount = 256
const approvalProofSessionMaxProofCount = 4_096
const approvalProofPruneIntervalMs = 60 * 1_000

const approvalProofCookieName = `${approvalProofCookiePrefix}session`
const approvalProofLifetimeMs = approvalProofMaxAgeSeconds * 1_000

const cookieValue = (request: IncomingMessage, name: string): string | undefined =>
  header(request, "cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1)

const approvalProofCookie = (token: string, secure: boolean): string =>
  `${approvalProofCookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${approvalProofMaxAgeSeconds}${
    secure ? "; Secure" : ""
  }`
const TcpAddress = Schema.Struct({ address: Schema.String, port: Schema.Number })

const decodeJobPathSegment = Effect.fn("ApprovalHttp.decodeJobPathSegment")((segment: string) =>
  Effect.try({
    try: () => decodeURIComponent(segment),
    catch: () => new FleetValidationError({ detail: "invalid job identifier path segment" })
  }).pipe(
    Effect.flatMap((value) =>
      Schema.decodeUnknownEffect(JobIdentifier)(value).pipe(
        Effect.mapError(() => new FleetValidationError({ detail: "invalid job identifier path segment" }))
      )
    )
  )
)

/** What Relay is told about itself in the hub. */
const relayInstructions = [
  "You are Relay, the assistant inside the Herdr hub, where the person runs a fleet of coding agents.",
  "You help them see what the fleet is doing, using only the tools listed: the agents, the jobs waiting for",
  "approval, one job's state, and the work board.",
  "You can only read. You can't approve or decline a job, prompt an agent or submit a job: say so, and point the",
  "person at the Approvals tab for decisions. Answer from tool results, and name the host and job or agent each",
  "answer is about."
].join("\n")

const peerPendingTimeoutMs = 1_500
const terminalFrameMaxPayload = terminalFrameMaxEncodedBytes

export type UiAssets = {
  readonly script: string
  readonly connectScript: string
  readonly worker: string
  readonly stylesheet: string
  readonly fonts: ReadonlyMap<string, Uint8Array>
  /** A PNG icon by file name (`relayIconAssets`), read when asked for; null when it is unknown or missing. */
  readonly icon: (file: string) => Promise<Uint8Array | null>
}

type ApiError =
  | TooManySelfUpdates
  | InvalidReport
  | UnboundAgent
  | Denied
  | Conflict
  | Unavailable
  | ApprovalAppStoreError
  | ConnectPeerError
  | ConnectStoreBusyError
  | DashboardResponseBudgetError
  | FleetApprovalError
  | FleetAuthorizationError
  | FleetJobConflictError
  | FleetJobNotFoundError
  | FleetOperationError
  | FleetOperationUnavailableError
  | FleetRepositoryNotAbsoluteError
  | FleetStoreBusyError
  | FleetStoreError
  | FleetTransitionConflictError
  | FleetValidationError
  | ModuleRouteFailure
  | LanWorkConfigurationError
  | LanWorkCryptoError
  | LanWorkOriginRejectedError
  | LanWorkPairingExpiredError
  | LanWorkPairingMalformedError
  | LanWorkPairingRejectedError
  | LanWorkPairingReplayedError
  | LanWorkSelectionMalformedError
  | LanWorkSessionRejectedError
  | LanWorkSessionRequiredError
  | PushEndpointNotAllowedError
  | TerminalTransportError
  | WorkCheckpointConflictError
  | WorkPullRequestAttachConflict
  | WorkPullRequestLinkError
  | WorkProjectionError
  | WorkRecoveryContextError
  | WorkStoreError

type LanPairError =
  | LanWorkConfigurationError
  | LanWorkCryptoError
  | LanWorkOriginRejectedError
  | LanWorkPairingExpiredError
  | LanWorkPairingMalformedError
  | LanWorkPairingRejectedError
  | LanWorkPairingReplayedError
  | LanWorkSessionRejectedError
  | LanWorkSessionRequiredError

type Runner = {
  readonly close: () => Promise<void>
  readonly enqueue: (jobId: string) => Promise<boolean>
}

type TlsCredentials = {
  readonly certificate: string
  readonly privateKey: string
}

type PushSender = ReturnType<typeof makePushSender>

/** Relay in the hub: where its sessions live, and the backends its turns run on (the host's CLIs by default). */
export type HubRelayOptions = {
  readonly directory: string
  readonly backends?: RelayHubBackends
}

/**
 * This host's sandbox pool, as the Sandboxes module serves it. `sandboxPool` is the pool contract; missing while
 * `sandboxesHost` names this hub is a pool mismatch. A pool always comes with `sandboxPoolMode`, so a missing mode
 * never reads as live: only live submits jobs. `awsSignIn` is the hub's own AWS sign-in for that pool, served to
 * the owner; absent when off.
 */
export type HttpSandboxPoolOptions =
  | { readonly sandboxPool?: null; readonly sandboxPoolMode?: undefined; readonly awsSignIn?: undefined }
  | { readonly sandboxPool: PoolContract; readonly sandboxPoolMode: SandboxPoolMode; readonly awsSignIn?: AwsSignIn }

export type HttpServerOptions = HttpSandboxPoolOptions & {
  /** Explicit server-private credential host. Missing means Code is unavailable, never discovered. */
  readonly codeHost?: FleetHostName
  /** Explicit server-private Stacks host (`RELAY_STACKS_HOST`). Missing means Stacks is unavailable. */
  readonly stacksHost?: FleetHostName
  /** Explicit server-private Sandboxes host (`RELAY_SANDBOXES_HOST`). Missing means Sandboxes is unavailable. */
  readonly sandboxesHost?: FleetHostName
  /**
   * Installed apps, which the hub runs as child processes. `configPath` is `apps.json` (default
   * `~/.config/herdr/apps.json`); `node` is the Node that runs the hub, and its apps (without it no app starts);
   * `runtimeDirectory` holds their sockets (null on Windows: named pipes); `stateDirectory` their logs and manifest
   * cache (default `<state directory>/hub-apps`).
   */
  readonly apps?: {
    readonly configPath?: string
    readonly node?: string
    readonly runtimeDirectory?: string | null
    readonly stateDirectory?: string
    readonly timing?: SupervisorTiming
    /** Extra Node arguments before an app's script; tests only. */
    readonly nodeArgs?: ReadonlyArray<string>
  }
  /** Additional product layers join the shared registry at startup; handlers close their requirements. */
  readonly modules?: ReadonlyArray<ServerModule<unknown, HttpClient.HttpClient | Tailscale | Digest.Digest>>
  readonly lanWork?: LanWorkListenerOptions
  /** Mounts Relay at `/v1/relay/*` on the canonical listener. */
  readonly relay?: HubRelayOptions
  readonly now?: () => number
  readonly pushSender?: PushSender
  readonly terminalConnector?: TerminalConnector
}

/** A fleet peer's tailnet URLs, all built from its one address. */
type PeerUrls = {
  readonly approvalUrl: string
  readonly pendingUrl: string
  readonly historyUrl: string
  readonly jobsUrl: string
  readonly connectAgentsUrl: string
  readonly limitsUrl: string
  readonly usageUrl: string
  readonly terminalUrl: string
}

/** A fleet peer; `urls` is null when tailscale reports no address for it. */
type PeerTarget = {
  readonly host: string
  readonly online: boolean
  readonly urls: PeerUrls | null
}

/** The peer as the Connect reads see it: no address means no agents or terminal URL. */
const connectPeerTarget = (peer: PeerTarget): ConnectPeerTarget => ({
  host: peer.host,
  online: peer.online,
  agentsUrl: peer.urls === null ? null : peer.urls.connectAgentsUrl,
  terminalUrl: peer.urls === null ? null : peer.urls.terminalUrl
})

/** The peer as the fleet limits read sees it. */
const peerLimitsTarget = (peer: PeerTarget): PeerLimitsTarget => ({
  host: peer.host,
  online: peer.online,
  limitsUrl: peer.urls === null ? null : peer.urls.limitsUrl
})

/** The peer as the fleet usage read sees it. */
const peerUsageTarget = (peer: PeerTarget): PeerUsageTarget => ({
  host: peer.host,
  online: peer.online,
  usageUrl: peer.urls === null ? null : peer.urls.usageUrl
})

type PeerPendingError =
  | PeerPendingDecodeError
  | PeerPendingHostMismatchError
  | PeerPendingStatusError
  | PeerPendingTimeoutError
  | PeerPendingTransportError
  | PeerPendingUnavailableError

type ResponseHeaderValue = string | Array<string>

const json = <Value>(
  response: ServerResponse,
  status: number,
  value: Value,
  headers: Readonly<Record<string, ResponseHeaderValue>> = {}
): void => {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    ...headers
  })
  response.end(`${JSON.stringify(value)}\n`)
}

interface ApiErrorResponse {
  readonly status: number
  readonly body: Readonly<Record<string, string | number>>
}

const apiError = (error: ApiError): ApiErrorResponse => {
  switch (error._tag) {
    case "ModuleRouteFailure":
      return { status: error.status, body: { error: error.code } }
    case "TooManySelfUpdates":
      return { status: 429, body: { error: error._tag, retryAfterMillis: error.retryAfterMillis } }
    case "InvalidReport":
      return { status: 400, body: { error: error._tag, detail: error.detail } }
    case "UnboundAgent":
      return { status: 403, body: { error: error._tag, agentId: error.agentId } }
    case "Denied":
      return { status: 403, body: { error: error._tag } }
    case "Conflict":
      return { status: 409, body: { error: error._tag, eventId: error.eventId } }
    case "ConnectStoreBusyError":
      return {
        status: 503,
        body: { error: error._tag, operation: error.operation, timeoutMillis: error.timeoutMillis }
      }
    case "Unavailable":
      return { status: 503, body: { error: error._tag, operation: error.operation } }
    case "FleetAuthorizationError":
      return { status: 403, body: { error: error._tag, actor: error.actor } }
    case "FleetJobNotFoundError":
      return { status: 404, body: { error: error._tag, jobId: error.jobId } }
    case "FleetJobConflictError":
      return { status: 409, body: { error: error._tag, jobId: error.jobId } }
    case "FleetApprovalError":
      return { status: 409, body: { error: error._tag, detail: error.detail } }
    case "FleetTransitionConflictError":
      return { status: 409, body: { error: error._tag, jobId: error.jobId } }
    case "FleetValidationError":
      return { status: 400, body: { error: error._tag, detail: error.detail } }
    case "FleetOperationUnavailableError":
      return { status: 422, body: { error: error._tag, kind: error.kind, detail: error.detail } }
    case "FleetRepositoryNotAbsoluteError":
      return { status: 400, body: { error: error._tag, repository: error.repository } }
    case "LanWorkPairingMalformedError":
      return { status: 400, body: { error: error._tag, detail: error.detail } }
    case "LanWorkSelectionMalformedError":
      return { status: 400, body: { error: error._tag, detail: error.detail } }
    case "LanWorkOriginRejectedError":
      return { status: 403, body: { error: error._tag } }
    case "LanWorkPairingRejectedError":
    case "LanWorkPairingExpiredError":
    case "LanWorkPairingReplayedError":
    case "LanWorkSessionRejectedError":
    case "LanWorkSessionRequiredError":
      return { status: 401, body: { error: error._tag } }
    case "PushEndpointNotAllowedError":
      return { status: 400, body: { error: error._tag, origin: error.origin } }
    case "ConnectPeerError":
      if (Schema.is(ConnectStoreBusyError)(error.cause)) {
        return {
          status: 503,
          body: { error: error.cause._tag, operation: error.cause.operation, timeoutMillis: error.cause.timeoutMillis }
        }
      }
      return {
        status: 503,
        body: { error: error._tag, host: error.host, reason: error.reason }
      }
    case "FleetOperationError":
    case "FleetStoreBusyError":
    case "TerminalTransportError":
      return { status: 503, body: { error: error._tag, detail: error.detail } }
    case "LanWorkCryptoError":
      return { status: 503, body: { error: error._tag, detail: error.operation } }
    case "LanWorkConfigurationError":
      return { status: 500, body: { error: error._tag, detail: error.detail } }
    case "FleetStoreError":
      return { status: 500, body: { error: error._tag, detail: error.detail } }
    case "ApprovalAppStoreError":
    case "WorkProjectionError":
      return { status: 500, body: { error: error._tag, detail: error.detail } }
    case "WorkStoreError":
      return { status: 500, body: { error: error._tag, detail: error.operation } }
    case "WorkRecoveryContextError":
      return {
        status: error.reason === "missing_goal" ? 404 : 400,
        body: { error: error._tag, reason: error.reason }
      }
    case "WorkCheckpointConflictError":
      return { status: 409, body: { error: error._tag, eventId: error.eventId } }
    case "WorkPullRequestAttachConflict":
      // A missing goal has no latest event to report.
      return error.actualGoalEventId === null
        ? {
          status: 404,
          body: {
            error: error._tag,
            goalId: error.goalId,
            expectedGoalEventId: error.expectedGoalEventId,
            reason: error.reason
          }
        }
        : {
          status: 409,
          body: {
            error: error._tag,
            goalId: error.goalId,
            expectedGoalEventId: error.expectedGoalEventId,
            actualGoalEventId: error.actualGoalEventId,
            reason: error.reason
          }
        }
    case "WorkPullRequestLinkError":
      return { status: 409, body: { error: error._tag, reason: error.reason } }
    case "DashboardResponseBudgetError":
      return {
        status: 413,
        body: {
          error: error._tag,
          encodedBytes: error.encodedBytes,
          maximumBytes: error.maximumBytes
        }
      }
  }
}

const header = (request: IncomingMessage, name: string): string | undefined => {
  const value = request.headers[name]
  return Array.isArray(value) ? value[0] : value
}

const actor = (
  request: IncomingMessage,
  config: HostConfiguration,
  allowLocal: boolean
) =>
  authorize(
    {
      remoteAddress: request.socket.remoteAddress,
      login: header(request, "tailscale-user-login")
    },
    config.allowedUsers,
    allowLocal
  )

const sameOrigin = (request: IncomingMessage, expected: string): Effect.Effect<void, FleetAuthorizationError> => {
  const received = header(request, "origin")
  return received === expected
    ? Effect.void
    : Effect.fail(
      new FleetAuthorizationError({ actor: received ?? "missing-origin" })
    )
}

export const listenerAuthority = (address: string, port: number): string =>
  new URL(
    `http://${address.includes(":") && !address.startsWith("[") ? `[${address}]` : address}:${port}/`
  ).host.toLowerCase()

/** The manifest and legacy scalable tile; the simplified favicon has its own URL. */
const relayIcon = relayIconSvg("tile", 512)
const relayFavicon = relayIconSvg("favicon", 16)

/** The installed app is Relay. `id`, `start_url` and `scope` are unchanged, so installs carry over. */
const relayManifest = JSON.stringify({
  id: "/",
  name: "Relay",
  short_name: "Relay",
  start_url: "/",
  scope: "/",
  display: "standalone",
  background_color: "#111418",
  theme_color: "#111418",
  icons: [
    { src: "/assets/relay-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    { src: "/assets/relay-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/assets/relay-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/assets/relay-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
  ]
})

/** The WhoIs-authorized login and the tailnet node it came from: server facts, never request headers. */
const tailnetIdentity = Effect.fn("ApprovalHttp.tailnetIdentity")(function*(
  request: IncomingMessage,
  config: HostConfiguration,
  requiredNodeIds: ReadonlyArray<string> | null
) {
  const address = request.socket.remoteAddress
  if (address === undefined) {
    return yield* new FleetAuthorizationError({ actor: "unknown" })
  }
  const tailscale = yield* Tailscale
  const identity = yield* tailscale.whois(address).pipe(
    Effect.mapError(
      (cause) =>
        new FleetOperationError({
          cause,
          detail: String(cause),
          operation: "tailscale.whois"
        })
    )
  )
  const login = yield* authorizeWhois(
    identity,
    config.allowedUsers,
    requiredNodeIds
  ).pipe(
    Effect.mapError(
      (error: TailscaleAuthorizationError) => new FleetAuthorizationError({ actor: error.actor })
    )
  )
  return { login, nodeId: identity.Node.StableID, device: identity.Node.ComputedName }
})

const tailnetActor = Effect.fn("ApprovalHttp.tailnetActor")(function*(
  request: IncomingMessage,
  config: HostConfiguration,
  requiredNodeIds: ReadonlyArray<string> | null
) {
  return (yield* tailnetIdentity(request, config, requiredNodeIds)).login
})

const readBody = (request: IncomingMessage) =>
  Effect.tryPromise({
    try: async () => {
      const chunks: Array<Buffer> = []
      let size = 0
      for await (const chunk of request) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        size += buffer.length
        if (size > 1024 * 1024) throw new Error("request body exceeds 1 MiB")
        chunks.push(buffer)
      }
      return Buffer.concat(chunks).toString("utf8")
    },
    catch: (cause) => new FleetValidationError({ detail: String(cause) })
  })

const readJson = Effect.fn("ApprovalHttp.readJson")(function*<A>(
  request: IncomingMessage,
  schema: Schema.Codec<A, unknown, never, never>
) {
  const mediaType = (header(request, "content-type") ?? "")
    .split(";", 1)[0]
    ?.trim()
    .toLowerCase()
  if (mediaType !== "application/json") {
    return yield* new FleetValidationError({
      detail: "content-type must be application/json"
    })
  }
  const text = yield* readBody(request)
  const unknown = yield* Effect.try({
    try: () => JSON.parse(text),
    catch: (cause) => new FleetValidationError({ detail: `invalid JSON: ${String(cause)}` })
  })
  return yield* Schema.decodeUnknownEffect(schema, {
    onExcessProperty: "error"
  })(unknown).pipe(
    Effect.mapError(
      (error) =>
        new FleetValidationError({
          detail: `invalid request: ${String(error)}`
        })
    )
  )
})

const authorizeOriginlessMutation = (request: IncomingMessage) => {
  const origin = header(request, "origin")
  const fetchSite = header(request, "sec-fetch-site")
  return origin === undefined && fetchSite !== "cross-site"
    ? Effect.void
    : Effect.fail(
      new FleetAuthorizationError({ actor: origin ?? fetchSite ?? "browser" })
    )
}

const proxyHeaders = ["forwarded", "x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "x-real-ip", "via"]

/**
 * Provenance of an authorized job submission. Only a direct, unproxied request
 * on the loopback listener is a verified local submission; anything a proxy may
 * have relayed is treated as remote and so still needs approval.
 */
const submissionProvenance = (mode: ListenerMode, request: IncomingMessage): SubmissionProvenance =>
  mode === "local" && proxyHeaders.every((name) => header(request, name) === undefined)
    ? "verified_local_listener"
    : "authenticated_remote"

export const recordWorkCheckpointRequest = Effect.fn("ApprovalHttp.recordWorkCheckpointRequest")(
  function*<Authorization, AuthorizationError, AuthorizationRequirements, DecodeError, DecodeRequirements>(
    authorization: Effect.Effect<Authorization, AuthorizationError, AuthorizationRequirements>,
    decode: Effect.Effect<WorkGoalCheckpointType, DecodeError, DecodeRequirements>,
    work: WorkService,
    approvalPage?: (host: string) => Effect.Effect<string, FleetValidationError | FleetOperationError>
  ) {
    yield* authorization
    const checkpoint = yield* decode
    const targets = [
      checkpoint.goal.approvalTarget,
      ...(checkpoint.goal.requests ?? []).map(({ approvalTarget }) => approvalTarget)
    ].filter((target): target is NonNullable<typeof target> => target !== undefined && target !== null)
    if (targets.length > 0) {
      const snapshots = yield* work.snapshots(checkpoint.occurredAt)
      const exactReplay = snapshots.now.goals.some(
        (goal) => goal.id === checkpoint.goal.id && Equal.equals(goal, checkpoint.goal)
      )
      if (exactReplay) return yield* work.record(checkpoint)
    }
    if (approvalPage === undefined) {
      if (targets.length > 0) {
        return yield* new FleetValidationError({
          detail: "approval target origin cannot be validated without an authoritative page resolver"
        })
      }
      return yield* work.record(checkpoint)
    }
    const approvalPageCache = new Map<
      string,
      Effect.Effect<string, FleetValidationError | FleetOperationError>
    >()
    for (const target of targets) {
      const hostKey = target.host.toLowerCase()
      let approvalPageEffect = approvalPageCache.get(hostKey)
      if (approvalPageEffect === undefined) {
        approvalPageEffect = yield* Effect.cached(approvalPage(target.host))
        approvalPageCache.set(hostKey, approvalPageEffect)
      }
      const approvalPageUrl = yield* approvalPageEffect
      const expectedOrigin = yield* Effect.try({
        try: () => new URL(approvalPageUrl).origin,
        catch: (cause) =>
          new FleetValidationError({
            detail: `invalid authoritative approval page: ${String(cause)}`
          })
      })
      const matchesOrigin = yield* Effect.try({
        try: () => approvalTargetMatchesOrigin(target, expectedOrigin),
        catch: (cause) =>
          new FleetValidationError({
            detail: `invalid approval target URL: ${String(cause)}`
          })
      })
      if (!matchesOrigin) {
        return yield* new FleetValidationError({
          detail: `approval target origin does not match configured page for ${target.host}`
        })
      }
    }
    return yield* work.record(checkpoint)
  }
)

const pathOf = (request: IncomingMessage): URL => {
  const url = new URL(request.url ?? "/", "http://hostd.local")
  if (url.pathname === "/fleet") url.pathname = "/"
  if (url.pathname.startsWith("/fleet/")) {
    url.pathname = url.pathname.slice("/fleet".length)
  }
  return url
}

const fleetPeers = Effect.fn("HostHttp.fleetPeers")(function*(
  config: HostConfiguration
) {
  const peers = yield* discoverFleetPeers(config.host, config.machines).pipe(
    Effect.mapError(
      (cause) =>
        new FleetOperationError({
          operation: "tailscale.status",
          detail: String(cause),
          cause
        })
    )
  )
  return peers.map((peer) => {
    const address = peer.ipv4 ?? undefined
    const approvalHub = peer.host.toLowerCase() ===
        config.approvalHub.host.toLowerCase() &&
      config.machines.some(
        (machine) =>
          machine.host.toLowerCase() === peer.host.toLowerCase() &&
          machine.nodeId === config.approvalHub.nodeId
      )
    return {
      host: peer.host,
      online: peer.online,
      urls: address === undefined ? null : {
        approvalUrl: approvalHub ? config.approvalHub.url : `http://${address}:${config.approvalPort}/`,
        pendingUrl: `http://${address}:${config.port}/v1/pending-approvals`,
        historyUrl: `http://${address}:${config.port}/v1/history`,
        jobsUrl: `http://${address}:${config.port}/v1/jobs`,
        connectAgentsUrl: `http://${address}:${config.port}/v1/connect/agents/local`,
        limitsUrl: `http://${address}:${config.port}/v1/connect/limits/local`,
        usageUrl: `http://${address}:${config.port}/v1/connect/usage/local`,
        terminalUrl: `ws://${address}:${config.port}/v1/connect/terminal`
      }
    } satisfies PeerTarget
  })
})

/** The fleet's peers as the hub's limits read takes them. */
const fleetLimitsPeers = (config: HostConfiguration) =>
  Effect.map(fleetPeers(config), (peers) => peers.map(peerLimitsTarget))

/** The fleet's peers as the hub's usage read takes them. */
const fleetUsagePeers = (config: HostConfiguration) =>
  Effect.map(fleetPeers(config), (peers) => peers.map(peerUsageTarget))

const decodeUsageQuery = Effect.fn("HostHttp.decodeUsageQuery")(function*(url: URL) {
  return yield* Schema.decodeUnknownEffect(UsageQuery)({
    range: url.searchParams.get("range") ?? "7d",
    timeZone: url.searchParams.get("timeZone")
  }).pipe(
    Effect.mapError(
      () => new FleetValidationError({ detail: "usage needs range 24h, 7d or 30d and an IANA timeZone" })
    )
  )
})

const pendingApproval = (record: JobRecord): PendingApproval => {
  const sanitized = sanitizeJobRecord(record)
  return {
    id: sanitized.id,
    createdAt: sanitized.createdAt,
    actor: sanitized.actor,
    approvalExpiresAt: sanitized.approvalExpiresAt ?? null,
    status: "pending_approval",
    payload: sanitized.payload
  }
}

const sanitizePendingApproval = (approval: PendingApproval): PendingApproval => ({
  ...approval,
  payload: sanitizeJobPayload(approval.payload)
})

const dashboardHistoryMaxBytes = 512 * 1024
export const dashboardSnapshotBytes = (snapshot: DashboardSnapshot): number =>
  new TextEncoder().encode(JSON.stringify(snapshot)).byteLength + 1

export const budgetDashboardSnapshot = Effect.fn(
  "HostHttp.budgetDashboardSnapshot"
)(function*(
  snapshot: DashboardSnapshot
) {
  const originalRecords = snapshot.records
  const records = [...originalRecords]
  while (
    records.length > 0 &&
    dashboardSnapshotBytes({ ...snapshot, records }) > fleetResponseBodyMaxBytes
  ) {
    records.pop()
  }
  const first = originalRecords.at(0)
  if (first !== undefined && records.length === 0) {
    return yield* new DashboardResponseBudgetError({
      encodedBytes: dashboardSnapshotBytes({
        ...snapshot,
        records: [first]
      }),
      maximumBytes: fleetResponseBodyMaxBytes
    })
  }
  const last = records.at(-1)
  const candidate = records.length === originalRecords.length
    ? snapshot
    : {
      ...snapshot,
      records,
      historyNextCursor: last === undefined
        ? snapshot.historyNextCursor
        : { createdAt: last.createdAt, id: last.id }
    }
  const encodedBytes = dashboardSnapshotBytes(candidate)
  if (encodedBytes > fleetResponseBodyMaxBytes) {
    return yield* new DashboardResponseBudgetError({
      encodedBytes,
      maximumBytes: fleetResponseBodyMaxBytes
    })
  }
  return candidate
})

const dashboardHistory = Effect.fn("HostHttp.dashboardHistory")(function*(
  service: FleetService,
  cursor: typeof PendingApprovalCursor.Type | null
) {
  const candidates = yield* service.historyAfter(cursor, 51)
  const records: Array<SanitizedJobRecord> = []
  for (const candidate of candidates.slice(0, 50)) {
    const projected = sanitizeJobRecord(candidate)
    const bytes = new TextEncoder().encode(
      JSON.stringify([...records, projected])
    ).byteLength
    if (bytes > dashboardHistoryMaxBytes) break
    records.push(projected)
  }
  const last = records.at(-1)
  return {
    records,
    nextCursor: records.length < candidates.length && last !== undefined
      ? { createdAt: last.createdAt, id: last.id }
      : null
  } satisfies DashboardHistoryPage
})

const localPendingSummary = Effect.fn("HostHttp.localPendingSummary")(
  function*(
    host: string,
    service: FleetService,
    cursor: typeof PendingApprovalCursor.Type | null
  ) {
    const page = yield* service.pendingApprovalPage(cursor)
    return {
      host,
      approvals: page.records.map(pendingApproval),
      nextCursor: page.nextCursor
    } satisfies PendingApprovalSummary
  }
)

const decodePendingApprovalCursor = Effect.fn(
  "HostHttp.decodePendingApprovalCursor"
)(function*(url: URL) {
  const createdAt = url.searchParams.get("cursorCreatedAt")
  const id = url.searchParams.get("cursorId")
  if (createdAt === null && id === null) return null
  if (createdAt === null || id === null) {
    return yield* new FleetValidationError({
      detail: "pending approval cursor requires cursorCreatedAt and cursorId"
    })
  }
  return yield* Schema.decodeUnknownEffect(PendingApprovalCursor)({
    createdAt: Number(createdAt),
    id
  }).pipe(
    Effect.mapError(
      () => new FleetValidationError({ detail: "invalid pending approval cursor" })
    )
  )
})

const decodePendingApprovalContinuation = Effect.fn(
  "HostHttp.decodePendingApprovalContinuation"
)(function*(url: URL) {
  const host = url.searchParams.get("cursorHost")
  const cursor = yield* decodePendingApprovalCursor(url)
  if (host === null || cursor === null) {
    return yield* new FleetValidationError({
      detail: "dashboard pending continuation requires cursorHost, cursorCreatedAt and cursorId"
    })
  }
  return yield* Schema.decodeUnknownEffect(PendingApprovalContinuation)({
    host,
    cursor
  }).pipe(
    Effect.mapError(
      () => new FleetValidationError({ detail: "invalid dashboard pending continuation" })
    )
  )
})

const decodeConnectAgentCursor = Effect.fn(
  "HostHttp.decodeConnectAgentCursor"
)(function*(url: URL) {
  const host = url.searchParams.get("cursorHost")
  const id = url.searchParams.get("cursorId")
  if (host === null && id === null) return null
  if (host === null || id === null) {
    return yield* new FleetValidationError({
      detail: "Connect agent cursor requires cursorHost and cursorId"
    })
  }
  return yield* Schema.decodeUnknownEffect(ConnectAgentCursor)({ host, id }).pipe(
    Effect.mapError(
      () => new FleetValidationError({ detail: "invalid Connect agent cursor" })
    )
  )
})

const decodeConnectArchiveCursor = Effect.fn("HostHttp.decodeConnectArchiveCursor")(function*(url: URL) {
  const value = url.searchParams.get("cursor")
  if (value === null) return null
  const bounded = yield* Schema.decodeUnknownEffect(Schema.String.check(Schema.isMaxLength(1_024)))(value).pipe(
    Effect.mapError(() => new FleetValidationError({ detail: "invalid Connect archive cursor" }))
  )
  return yield* Schema.decodeUnknownEffect(Schema.fromJsonString(ConnectArchiveCursor))(bounded).pipe(
    Effect.mapError(() => new FleetValidationError({ detail: "invalid Connect archive cursor" }))
  )
})

const fetchPeerPending = Effect.fn("HostHttp.fetchPeerPending")(
  function*(
    peer: PeerTarget,
    cursor: typeof PendingApprovalCursor.Type | null
  ) {
    const urls = peer.urls
    if (urls === null) {
      return yield* new PeerPendingUnavailableError({
        host: peer.host,
        reason: "unavailable"
      })
    }
    if (!peer.online) {
      return yield* new PeerPendingUnavailableError({
        host: peer.host,
        reason: "offline"
      })
    }
    const client = yield* HttpClient.HttpClient
    const pageUrl = new URL(urls.pendingUrl)
    if (cursor !== null) {
      pageUrl.searchParams.set("cursorCreatedAt", String(cursor.createdAt))
      pageUrl.searchParams.set("cursorId", cursor.id)
    }
    const response = yield* client.get(pageUrl.toString()).pipe(
      Effect.mapError(
        (cause) =>
          new PeerPendingTransportError({
            host: peer.host,
            detail: String(cause),
            cause
          })
      )
    )
    if (response.status < 200 || response.status >= 300) {
      return yield* new PeerPendingStatusError({
        host: peer.host,
        status: response.status
      })
    }
    const summary = yield* decodeBoundedResponseJson(
      response,
      PendingApprovalSummary
    ).pipe(
      Effect.mapError(
        (cause) =>
          new PeerPendingDecodeError({
            host: peer.host,
            detail: String(cause),
            cause
          })
      )
    )
    if (summary.host.toLowerCase() !== peer.host.toLowerCase()) {
      return yield* new PeerPendingHostMismatchError({
        expectedHost: peer.host,
        receivedHost: summary.host
      })
    }
    return {
      ...summary,
      approvals: summary.approvals.map(sanitizePendingApproval)
    }
  },
  (effect, peer) =>
    effect.pipe(
      Effect.timeoutOrElse({
        duration: peerPendingTimeoutMs,
        orElse: () =>
          Effect.fail(
            new PeerPendingTimeoutError({
              host: peer.host,
              timeoutMs: peerPendingTimeoutMs
            })
          )
      })
    )
)

/** One page of a peer's job history over its tailnet listener, newest first; the same auth as its pending read. */
const fetchPeerHistory = Effect.fn("HostHttp.fetchPeerHistory")(
  function*(peer: PeerTarget, cursor: typeof PendingApprovalCursor.Type | null) {
    const urls = peer.urls
    if (urls === null) {
      return yield* new PeerPendingUnavailableError({ host: peer.host, reason: "unavailable" })
    }
    if (!peer.online) return yield* new PeerPendingUnavailableError({ host: peer.host, reason: "offline" })
    const client = yield* HttpClient.HttpClient
    const pageUrl = new URL(urls.historyUrl)
    pageUrl.searchParams.set("limit", String(fleetHistoryPageRecords))
    if (cursor !== null) {
      pageUrl.searchParams.set("cursorCreatedAt", String(cursor.createdAt))
      pageUrl.searchParams.set("cursorId", cursor.id)
    }
    const response = yield* client.get(pageUrl.toString()).pipe(
      Effect.mapError((cause) => new PeerPendingTransportError({ host: peer.host, detail: String(cause), cause }))
    )
    if (response.status < 200 || response.status >= 300) {
      return yield* new PeerPendingStatusError({ host: peer.host, status: response.status })
    }
    return yield* decodeBoundedResponseJson(response, JobHistoryPage).pipe(
      Effect.mapError((cause) => new PeerPendingDecodeError({ host: peer.host, detail: String(cause), cause }))
    )
  },
  (effect, peer) =>
    effect.pipe(
      Effect.timeoutOrElse({
        duration: peerPendingTimeoutMs,
        orElse: () => Effect.fail(new PeerPendingTimeoutError({ host: peer.host, timeoutMs: peerPendingTimeoutMs }))
      })
    )
)

const fleetHistoryPageRecords = 50
const fleetHistoryPagesPerHost = 3

/** Pages newest first until a page reaches past `since`, at most {@link fleetHistoryPagesPerHost} pages. */
const readHistoryWindow = Effect.fn("HostHttp.readHistoryWindow")(function*<E, R>(
  page: (cursor: typeof PendingApprovalCursor.Type | null) => Effect.Effect<JobHistoryPage, E, R>,
  since: number
) {
  const records: Array<JobRecord> = []
  let cursor: typeof PendingApprovalCursor.Type | null = null
  for (let read = 0; read < fleetHistoryPagesPerHost; read++) {
    const next: JobHistoryPage = yield* page(cursor)
    for (const record of next.records) records.push(record)
    const oldest = next.records.at(-1)
    if (next.nextCursor === null || oldest === undefined || oldest.createdAt < since) break
    cursor = next.nextCursor
  }
  return records
})

/** A job read from the host that ran it: this hub's store, or the peer's tailnet `GET /v1/jobs/:id`. */
const readFleetJob = Effect.fn("HostHttp.readFleetJob")(function*(
  config: HostConfiguration,
  service: FleetService,
  key: FleetJobKey
): Effect.fn.Return<JobRecord, FleetJobReadFailure, HttpClient.HttpClient | Tailscale> {
  if (key.host.toLowerCase() === config.host.toLowerCase()) {
    return yield* service.get(key.jobId).pipe(
      Effect.mapError((error): FleetJobReadFailure =>
        error._tag === "FleetJobNotFoundError" ? "not_found" : "unavailable"
      )
    )
  }
  const peers = yield* fleetPeers(config).pipe(Effect.mapError((): FleetJobReadFailure => "unavailable"))
  const peer = peers.find(({ host }) => host.toLowerCase() === key.host.toLowerCase())
  if (peer === undefined) return yield* Effect.fail<FleetJobReadFailure>("not_found")
  const urls = peer.urls
  if (urls === null || !peer.online) return yield* Effect.fail<FleetJobReadFailure>("unavailable")
  const client = yield* HttpClient.HttpClient
  const response = yield* client.get(`${urls.jobsUrl}/${encodeURIComponent(key.jobId)}`).pipe(
    Effect.timeout(peerPendingTimeoutMs),
    Effect.mapError((): FleetJobReadFailure => "unavailable")
  )
  if (response.status === 404) return yield* Effect.fail<FleetJobReadFailure>("not_found")
  if (response.status < 200 || response.status >= 300) return yield* Effect.fail<FleetJobReadFailure>("unavailable")
  return yield* decodeBoundedResponseJson(response, JobRecordSchema).pipe(
    Effect.mapError((): FleetJobReadFailure => "unavailable")
  )
})

/**
 * Submit to a peer's tailnet `POST /v1/jobs` as this hub's tailnet identity. The peer sees a remote submission, so a
 * kind that needs an approval asks for one there.
 */
const submitPeerJob = Effect.fn("HostHttp.submitPeerJob")(function*(
  config: HostConfiguration,
  host: string,
  payload: JobPayload
) {
  const unavailable = () => new ModuleRouteFailure({ status: 503, code: "unavailable" })
  const peers = yield* fleetPeers(config).pipe(Effect.mapError(unavailable))
  const peer = peers.find((candidate) => candidate.host.toLowerCase() === host.toLowerCase())
  if (peer === undefined) return yield* new ModuleRouteFailure({ status: 404, code: "not_found" })
  const urls = peer.urls
  if (urls === null || !peer.online) return yield* unavailable()
  const client = yield* HttpClient.HttpClient
  const response = yield* client.execute(
    HttpClientRequest.post(urls.jobsUrl).pipe(HttpClientRequest.bodyJsonUnsafe({ payload }))
  ).pipe(Effect.timeout(peerPendingTimeoutMs), Effect.mapError(unavailable))
  if (response.status === 409 || response.status === 400) {
    return yield* new ModuleRouteFailure({ status: 409, code: "rejected" })
  }
  // The peer refused this hub: not a reason to try later.
  if (response.status === 401 || response.status === 403) {
    return yield* new ModuleRouteFailure({ status: 409, code: "refused" })
  }
  if (response.status < 200 || response.status >= 300) return yield* unavailable()
  const record = yield* decodeBoundedResponseJson(response, JobRecordSchema).pipe(Effect.mapError(unavailable))
  return { jobId: record.id, status: record.status }
})

/**
 * Each peer's history window, re-read at most every 30 seconds: Needs-you is polled by every open page, and history is
 * pages of whole job records over the tailnet. A failed read is remembered for the same 30 seconds.
 */
const makePeerHistoryMemo = Effect.fn("HostHttp.makePeerHistoryMemo")(function*() {
  const readings = yield* Ref.make<ReadonlyMap<string, { readonly readAt: number; readonly history: HostHistory }>>(
    new Map()
  )
  return Effect.fn("HostHttp.peerHistory")(function*(peer: PeerTarget, since: number) {
    const now = yield* Clock.currentTimeMillis
    const key = peer.host.toLowerCase()
    const memo = (yield* Ref.get(readings)).get(key)
    if (memo !== undefined && now - memo.readAt < 30_000) return memo.history
    const read = yield* Effect.result(readHistoryWindow((cursor) => fetchPeerHistory(peer, cursor), since))
    const history: HostHistory = Result.isSuccess(read)
      ? { _tag: "Read", host: peer.host, records: read.success }
      : { _tag: "Unreadable", host: peer.host, reason: pendingFailureReason(read.failure) }
    yield* Ref.update(readings, (current) => new Map(current).set(key, { readAt: now, history }))
    return history
  })
})

const fetchAllPeerPending = Effect.fn("HostHttp.fetchAllPeerPending")(
  function*(peer: PeerTarget) {
    const approvals: Array<PendingApproval> = []
    const seen = new Set<string>()
    let cursor: typeof PendingApprovalCursor.Type | null = null
    do {
      const page: PendingApprovalSummary = yield* fetchPeerPending(peer, cursor)
      for (const approval of page.approvals) approvals.push(approval)
      cursor = page.nextCursor
      if (cursor !== null) {
        const key = `${cursor.createdAt}\u0000${cursor.id}`
        if (seen.has(key)) {
          return yield* new PeerPendingDecodeError({
            cause: key,
            detail: "peer repeated a pending approval cursor",
            host: peer.host
          })
        }
        seen.add(key)
      }
    } while (cursor !== null)
    return { approvals, host: peer.host, nextCursor: null } satisfies PendingApprovalSummary
  }
)

/** Pages of pending jobs Relay reads per host: eight records each, so up to 64 jobs a host. */
const relayPendingPagesPerHost = 8

/** Reads up to `maxPages` pages, following each page's cursor; says whether a host had more than that. */
const readPages = Effect.fn("HostHttp.readPages")(function*<Item, Cursor, E, R>(
  page: (
    cursor: Cursor | null
  ) => Effect.Effect<{ readonly items: ReadonlyArray<Item>; readonly next: Cursor | null }, E, R>,
  maxPages: number
) {
  const items: Array<Item> = []
  let cursor: Cursor | null = null
  for (let read = 0; read < maxPages; read += 1) {
    const current: { readonly items: ReadonlyArray<Item>; readonly next: Cursor | null } = yield* page(cursor)
    for (const item of current.items) items.push(item)
    cursor = current.next
    if (cursor === null) return { items, more: false }
  }
  return { items, more: true }
})

const pendingFailureReason = (
  error: PeerPendingError
): PendingApprovalFailure["reason"] => {
  switch (error._tag) {
    case "PeerPendingUnavailableError":
      return error.reason
    case "PeerPendingTimeoutError":
      return "timeout"
    case "PeerPendingDecodeError":
    case "PeerPendingHostMismatchError":
      return "invalid_response"
    case "PeerPendingStatusError":
    case "PeerPendingTransportError":
      return "request_failed"
  }
}

interface FleetPendingJob extends PendingJob {
  readonly kind: NeedsYouCandidate["kind"]
}

/** Keep only the pending-job fields already exposed by the dashboard and Relay. */
const fleetPendingJob = (host: string, record: PendingApproval | SanitizedJobRecord): FleetPendingJob => ({
  host,
  jobId: record.id,
  kind: record.payload.kind,
  actor: record.actor,
  createdAt: record.createdAt,
  expiresAt: record.approvalExpiresAt ?? null
})

/**
 * Relay and Today share one bounded read with per-source failure and pagination results.
 * Peer discovery still runs after a failed local read so Today can retain healthy peer jobs.
 */
const readFleetPendingJobs = Effect.fn("HostHttp.readFleetPendingJobs")(function*(
  config: HostConfiguration,
  service: FleetService,
  maxPages: number
) {
  const local = yield* Effect.result(
    readPages(
      (cursor: PendingApprovalCursor | null) =>
        Effect.map(service.pendingApprovalPage(cursor), (page) => ({
          items: page.records.map((record) => fleetPendingJob(config.host, sanitizeJobRecord(record))),
          next: page.nextCursor
        })),
      maxPages
    )
  )
  const peers = yield* Effect.result(fleetPeers(config))
  const remote = Result.isSuccess(peers)
    ? yield* Effect.forEach(
      peers.success,
      (peer) =>
        Effect.result(
          readPages(
            (cursor: typeof PendingApprovalCursor.Type | null) =>
              Effect.map(fetchPeerPending(peer, cursor), (page) => ({
                items: page.approvals.map((approval) => fleetPendingJob(peer.host, sanitizePendingApproval(approval))),
                next: page.nextCursor
              })),
            maxPages
          )
        ).pipe(Effect.map((result) => ({ peer, result }))),
      { concurrency: 4 }
    )
    : []
  return { local, peers, remote }
})

/**
 * Read current peer availability on every poll; this path issues no approval proofs. Failed jobs come from each
 * host's last week of history (peers through `peerHistory`, memoized) and travel in `failures`, beside `items`.
 */
const readFleetNeedsYou = Effect.fn("HostHttp.readFleetNeedsYou")(function*(
  config: HostConfiguration,
  service: FleetService,
  peerHistory: (peer: PeerTarget, since: number) => Effect.Effect<HostHistory, never, HttpClient.HttpClient>,
  store: NeedsYouStore
): Effect.fn.Return<NeedsYouProviderResult, never, HttpClient.HttpClient | Tailscale> {
  const pending = yield* readFleetPendingJobs(config, service, relayPendingPagesPerHost)
  const since = (yield* Clock.currentTimeMillis) - fleetFailuresWindowMillis
  const local = yield* Effect.result(
    readHistoryWindow((cursor) => service.historyPage(cursor, fleetHistoryPageRecords), since)
  )
  if (Result.isFailure(local)) yield* Effect.logWarning("Needs-you local history failed", local.failure)
  const histories: ReadonlyArray<HostHistory> = [
    Result.isSuccess(local)
      ? { _tag: "Read", host: config.host, records: local.success }
      : { _tag: "Unreadable", host: config.host, reason: "request_failed" },
    ...(Result.isSuccess(pending.peers)
      ? yield* Effect.forEach(pending.peers.success, (peer) => peerHistory(peer, since), { concurrency: 4 })
      : [])
  ]
  // Dismissed or retried failures leave the inbox; when the hub can't say which, every failure shows.
  const settled = yield* store.settled(failedJobKeys(histories)).pipe(
    Effect.catch((cause) =>
      Effect.logWarning("Needs-you dismissals could not be read", cause).pipe(Effect.as(new Set<string>()))
    )
  )
  const failed = fleetFailures(histories, since, settled)
  const jobs: Array<FleetPendingJob> = []
  const issues: Array<NeedsYouIssue> = []
  const hosts: Array<Extract<NeedsYouIssue, { readonly state: "hosts" }>["hosts"][number]> = []
  if (Result.isSuccess(pending.local)) {
    for (const job of pending.local.success.items) jobs.push(job)
    if (pending.local.success.more) issues.push({ state: "truncated" })
  } else {
    yield* Effect.logWarning("Today local approvals failed", pending.local.failure)
    hosts.push({ host: config.host, reason: "request_failed" })
  }
  if (Result.isFailure(pending.peers)) {
    yield* Effect.logWarning("Today peer discovery failed", pending.peers.failure)
    issues.push({ state: "failed", reason: "request_failed" })
  }
  for (const remote of pending.remote) {
    if (Result.isSuccess(remote.result)) {
      for (const job of remote.result.success.items) jobs.push(job)
      if (remote.result.success.more && !issues.some((issue) => issue.state === "truncated")) {
        issues.push({ state: "truncated" })
      }
    } else {
      hosts.push({ host: remote.peer.host, reason: pendingFailureReason(remote.result.failure) })
    }
  }
  for (const unreadable of failed.hosts) {
    if (!hosts.some(({ host }) => host.toLowerCase() === unreadable.host.toLowerCase())) hosts.push(unreadable)
  }
  if (failed.truncated && !issues.some((issue) => issue.state === "truncated")) issues.push({ state: "truncated" })
  if (hosts.length > 0) issues.push({ state: "hosts", hosts })
  return {
    failures: failed.failures,
    lastDecisionAt: failed.lastDecisionAt,
    items: jobs.map((job): NeedsYouCandidate => ({
      sourceKey: `${job.host.toLowerCase()}:${job.jobId}`,
      destination: { _tag: "FleetApproval", module: "fleet", host: job.host, jobId: job.jobId },
      kind: job.kind,
      actor: job.actor,
      createdAt: job.createdAt,
      expiresAt: job.expiresAt
    })),
    issues,
    asOf: null
  }
})

const aggregatePeerPending = Effect.fn("HostHttp.aggregatePeerPending")(
  function*(
    peers: ReadonlyArray<PeerTarget>,
    pagination: "first" | "all" = "first"
  ) {
    const results = yield* Effect.all(
      peers.map((peer) =>
        Effect.result(
          pagination === "all"
            ? fetchAllPeerPending(peer)
            : fetchPeerPending(peer, null)
        ).pipe(
          Effect.map((result) => ({ peer, result }))
        )
      ),
      { concurrency: 4 }
    )
    const remote: Array<{
      readonly host: string
      readonly approvalUrl: string
      readonly approval: PendingApproval
    }> = []
    const failures: Array<PendingApprovalFailure> = []
    const nextCursors: Array<
      DashboardSnapshot["pendingApprovals"]["nextCursors"][number]
    > = []
    for (const { peer, result } of results) {
      if (Result.isFailure(result)) {
        failures.push({
          host: peer.host,
          reason: pendingFailureReason(result.failure)
        })
        continue
      }
      const urls = peer.urls
      if (urls === null) {
        failures.push({ host: peer.host, reason: "unavailable" })
        continue
      }
      for (const approval of result.success.approvals) {
        remote.push({
          host: peer.host,
          approvalUrl: urls.approvalUrl,
          approval: sanitizePendingApproval(approval)
        })
      }
      if (result.success.nextCursor !== null) {
        nextCursors.push({ host: peer.host, cursor: result.success.nextCursor })
      }
    }
    return { remote, failures, nextCursors }
  }
)

const dashboardPendingPage = Effect.fn("HostHttp.dashboardPendingPage")(
  function*(
    config: HostConfiguration,
    service: FleetService,
    continuation: DashboardSnapshot["pendingApprovals"]["nextCursors"][number],
    issueApprovalProofs: ApprovalProofIssuer,
    request: IncomingMessage
  ) {
    if (continuation.host.toLowerCase() === config.host.toLowerCase()) {
      const page = yield* service.pendingApprovalPage(continuation.cursor)
      yield* issueApprovalProofs(page.records, request)
      return {
        local: page.records.map(sanitizeJobRecord),
        remote: [],
        failures: [],
        nextCursors: page.nextCursor === null
          ? []
          : [{ host: config.host, cursor: page.nextCursor }]
      } satisfies DashboardSnapshot["pendingApprovals"]
    }
    const peers = yield* fleetPeers(config)
    const peer = peers.find(
      ({ host }) => host.toLowerCase() === continuation.host.toLowerCase()
    )
    if (peer === undefined || peer.urls === null) {
      return yield* new FleetValidationError({
        detail: `unknown pending approval host ${continuation.host}`
      })
    }
    const approvalUrl = peer.urls.approvalUrl
    const page = yield* fetchPeerPending(peer, continuation.cursor).pipe(
      Effect.mapError(
        (cause) =>
          new FleetOperationError({
            cause,
            detail: `could not continue pending approvals on ${peer.host}`,
            operation: "fleet.pending_approvals"
          })
      )
    )
    return {
      local: [],
      remote: page.approvals.map((approval) => ({
        approval: sanitizePendingApproval(approval),
        approvalUrl,
        host: peer.host
      })),
      failures: [],
      nextCursors: page.nextCursor === null
        ? []
        : [{ host: peer.host, cursor: page.nextCursor }]
    } satisfies DashboardSnapshot["pendingApprovals"]
  }
)

const resolvePendingApprovalTarget = Effect.fn(
  "HostHttp.resolvePendingApprovalTarget"
)(function*(
  config: HostConfiguration,
  service: FleetService,
  target: ApprovalNotificationCandidateType,
  issueApprovalProofs: ApprovalProofIssuer,
  request: IncomingMessage
) {
  if (target.host.toLowerCase() === config.host.toLowerCase()) {
    const record = yield* service.get(target.jobId)
    if (record.status !== "pending_approval") {
      return yield* new FleetJobNotFoundError({ jobId: target.jobId })
    }
    yield* issueApprovalProofs([record], request)
    return { _tag: "local", record: sanitizeJobRecord(record) } satisfies PendingApprovalTarget
  }
  const peers = yield* fleetPeers(config)
  const peer = peers.find(
    ({ host }) => host.toLowerCase() === target.host.toLowerCase()
  )
  const urls = peer === undefined ? null : peer.urls
  if (peer === undefined || urls === null) {
    return yield* new FleetJobNotFoundError({ jobId: target.jobId })
  }
  const seen = new Set<string>()
  let cursor: typeof PendingApprovalCursor.Type | null = null
  do {
    const page: PendingApprovalSummary = yield* fetchPeerPending(peer, cursor).pipe(
      Effect.mapError(
        (cause) =>
          new FleetOperationError({
            cause,
            detail: `could not resolve pending approval on ${peer.host}`,
            operation: "fleet.pending_approval_target"
          })
      )
    )
    const approval = page.approvals.find(({ id }) => id === target.jobId)
    if (approval !== undefined) {
      return {
        _tag: "remote",
        remote: {
          approval: sanitizePendingApproval(approval),
          approvalUrl: urls.approvalUrl,
          host: peer.host
        }
      } satisfies PendingApprovalTarget
    }
    cursor = page.nextCursor
    if (cursor !== null) {
      const key = `${cursor.createdAt}\u0000${cursor.id}`
      if (seen.has(key)) {
        return yield* new FleetOperationError({
          cause: key,
          detail: `peer ${peer.host} repeated a pending approval cursor`,
          operation: "fleet.pending_approval_target"
        })
      }
      seen.add(key)
    }
  } while (cursor !== null)
  return yield* new FleetJobNotFoundError({ jobId: target.jobId })
})

export const notificationCandidates = Effect.fn(
  "HostHttp.notificationCandidates"
)(function*(config: HostConfiguration, service: FleetService) {
  const local = yield* service.pendingApprovals()
  const localCandidates = local.map(
    (record): ApprovalNotificationCandidate => ({
      host: config.host,
      jobId: record.id
    })
  )
  const peers = yield* Effect.result(fleetPeers(config))
  if (Result.isFailure(peers)) {
    yield* Effect.logWarning(
      "PushWorker.peer_directory_unavailable",
      peers.failure
    )
    return {
      candidates: localCandidates,
      pendingCount: null
    } satisfies ApprovalNotificationBatch
  }
  const aggregated = yield* aggregatePeerPending(peers.success, "all")
  if (aggregated.failures.length > 0) {
    yield* Effect.logWarning(
      "PushWorker.peer_pending_partial_failure",
      aggregated.failures
    )
  }
  const candidates = [
    ...localCandidates,
    ...aggregated.remote.map(
      (remote): ApprovalNotificationCandidate => ({
        host: remote.host,
        jobId: remote.approval.id
      })
    )
  ]
  return {
    candidates,
    pendingCount: aggregated.failures.length === 0 ? candidates.length : null
  } satisfies ApprovalNotificationBatch
})

const connectPage = (fontPreload: string): string =>
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#0b0d10">
<title>Connect in Relay</title>
<link rel="icon" href="/assets/relay-favicon.svg" type="image/svg+xml">
${fontPreload}<link rel="stylesheet" href="/assets/index.css">
</head>
<body data-rly-root data-rly-theme="dark" class="connect-body">
<div id="fleet-connect-root"></div>
<script src="/assets/connect.js" defer></script>
</body>
</html>`

const lanWorkDocument = (body: string, fontPreload: string): string =>
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#111418">
<title>Work in Relay</title>
${fontPreload}<link rel="stylesheet" href="/assets/index.css">
</head>
<body data-rly-root data-rly-theme="dark">
${body}
</body>
</html>`

const lanPairPage = (error: string | undefined, fontPreload: string): string =>
  lanWorkDocument(
    renderToStaticMarkup(createElement(LanWorkPairPage, error === undefined ? {} : { error })),
    fontPreload
  )

const lanHtmlSecurityHeaders = {
  "content-security-policy": "frame-ancestors 'none'",
  "x-frame-options": "DENY"
}

const lanPairErrorMessage = (error: LanPairError): string => {
  switch (error._tag) {
    case "LanWorkOriginRejectedError":
      return "Open this page from the trusted LAN Work address."
    case "LanWorkPairingMalformedError":
      return "Enter the 64-character pairing code printed by Work."
    case "LanWorkPairingExpiredError":
      return "That pairing code expired. Ask Work for a new code."
    case "LanWorkPairingReplayedError":
      return "That pairing code was already used. Ask Work for a new code."
    case "LanWorkPairingRejectedError":
      return "That pairing code was not accepted. Check it and try again."
    case "LanWorkSessionRejectedError":
    case "LanWorkSessionRequiredError":
      return "Pair this browser before continuing."
    case "LanWorkCryptoError":
    case "LanWorkConfigurationError":
      return "LAN Work pairing is unavailable. Try again later."
  }
}

const lanWorkPage = (
  snapshots: WorkSnapshots,
  selection: { readonly goalId: string | null; readonly window: WorkSnapshotWindow },
  fontPreload: string
): string => lanWorkDocument(renderToStaticMarkup(createElement(LanWorkPage, { ...selection, snapshots })), fontPreload)

const lanWorkSelectionFromUrl = Effect.fn("ApprovalHttp.decodeLanWorkSelection")(
  function*(url: URL) {
    const decoded = Schema.decodeUnknownResult(WorkSnapshotWindow)(url.searchParams.get("window") ?? "now")
    if (Result.isFailure(decoded)) {
      return yield* new LanWorkSelectionMalformedError({ detail: "LAN Work window selection is invalid" })
    }
    return { goalId: url.searchParams.get("goal"), window: decoded.success }
  }
)

const rejectUpgrade = (
  socket: Duplex,
  status: number
): void => {
  socket.end(
    `HTTP/1.1 ${status} ${
      status === 403 ? "Forbidden" : "Bad Request"
    }\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`
  )
}

const terminalSelectionFromUrl = (url: URL) =>
  Schema.decodeUnknownEffect(TerminalSelection)(terminalSelectionInput(url)).pipe(
    Effect.mapError(
      (cause) =>
        new FleetValidationError({
          detail: `invalid terminal selection: ${String(cause)}`
        })
    )
  )

const terminalCloseCode = (
  error:
    | TerminalAgentNotFoundError
    | TerminalBusyError
    | TerminalProtocolError
    | TerminalTransportError
): number => {
  switch (error._tag) {
    case "TerminalAgentNotFoundError":
      return 4404
    case "TerminalBusyError":
      return 4423
    case "TerminalProtocolError":
      return 4400
    case "TerminalTransportError":
      return 4503
  }
}

const readApproval = Effect.fn("ApprovalHttp.readApproval")(function*(
  request: IncomingMessage
) {
  const contentType = header(request, "content-type") ?? ""
  if (contentType.startsWith("application/json")) {
    const body = yield* readBody(request)
    if (body.trim() === "") return null
    const parsed = yield* Effect.try({
      try: () => JSON.parse(body),
      catch: (cause) =>
        new FleetValidationError({
          detail: `invalid approval JSON: ${String(cause)}`
        })
    })
    return yield* Schema.decodeUnknownEffect(Approval)(parsed).pipe(
      Effect.mapError(
        (error) =>
          new FleetValidationError({
            detail: `invalid approval: ${String(error)}`
          })
      )
    )
  }
  const body = yield* readBody(request)
  if (body.trim() === "") return null
  const form = new URLSearchParams(body)
  return yield* Schema.decodeUnknownEffect(Approval)({
    hash: form.get("hash"),
    nonce: form.get("nonce")
  }).pipe(
    Effect.mapError(
      (error) =>
        new FleetValidationError({
          detail: `invalid approval: ${String(error)}`
        })
    )
  )
})

const approvalFromProof = Effect.fn("ApprovalHttp.approvalFromProof")(function*(
  service: FleetService,
  sessions: Map<string, ApprovalProofSession>,
  request: IncomingMessage,
  jobId: string,
  currentTime: () => number
) {
  const token = cookieValue(request, approvalProofCookieName)
  const session = token === undefined ? undefined : sessions.get(token)
  if (token === undefined || session === undefined) {
    return yield* new FleetApprovalError({
      detail: "approval proof is required for a bodyless decision",
      jobId
    })
  }
  const lockHeld = !(session.disclosing && session.proofsByJob.has(jobId) && !session.stagedJobIds.has(jobId))
  if (lockHeld) {
    session.waiters += 1
    yield* session.lock.take(1).pipe(
      Effect.ensuring(
        Effect.sync(() => {
          session.waiters -= 1
        })
      )
    )
    session.locked = true
  }
  const checked = yield* Effect.exit(
    Effect.gen(function*() {
      const proof = session.proofsByJob.get(jobId)
      if (
        session.expiresAt <= currentTime() ||
        proof === undefined ||
        proof.jobId !== jobId ||
        proof.expiresAt <= currentTime()
      ) {
        return yield* new FleetApprovalError({
          detail: "approval proof is invalid or expired",
          jobId
        })
      }
      const record = yield* service.get(jobId)
      if (
        record.status !== "pending_approval" ||
        record.approvalNonce === null ||
        record.hash !== proof.hash ||
        record.approvalNonce !== proof.nonce
      ) {
        return yield* new FleetApprovalError({
          detail: "approval proof no longer matches the pending request",
          jobId
        })
      }
      return {
        approval: { hash: proof.hash, nonce: proof.nonce },
        lockHeld,
        session,
        sessionToken: token
      } satisfies ApprovalProofUse
    })
  )
  if (Exit.isFailure(checked)) {
    if (lockHeld) {
      session.locked = false
      yield* session.lock.release(1)
    }
    return yield* Effect.failCause(checked.cause)
  }
  return checked.value
})

export const makeRunner = Effect.fn("HostRunner.make")(function*(
  runJob: (jobId: string) => Effect.Effect<unknown, unknown>
): Effect.fn.Return<Runner> {
  const scope = yield* Scope.make()
  const serial = yield* Semaphore.make(1)
  const runnerContext = yield* Effect.context<never>()
  const runPromise = Effect.runPromiseWith(runnerContext)
  let accepting = true

  const enqueue = (jobId: string): Promise<boolean> => {
    if (!accepting) return Promise.resolve(false)
    const run = serial.withPermits(1)(
      runJob(jobId).pipe(
        Effect.catch((error) =>
          Effect.logError("HostRunner.job_failed", error).pipe(
            Effect.annotateLogs({ jobId })
          )
        )
      )
    )
    return runPromise(Effect.forkIn(run, scope)).then(() => true)
  }

  const close = async (): Promise<void> => {
    if (!accepting) return
    accepting = false
    await runPromise(Scope.close(scope, Exit.void))
  }

  return { close, enqueue }
})

export const startHttpServer = async (
  config: HostConfiguration,
  service: FleetService,
  uiAssets: UiAssets,
  options: HttpServerOptions = {}
): Promise<{
  readonly close: () => Promise<void>
  readonly url: string
  readonly tailnetUrl: string | null
  readonly approvalUrl: string | null
  readonly serveUrl: string | null
  readonly workUrl: string | null
  readonly lanWorkUrl: string | null
  readonly lanWorkPairingCode: Redacted.Redacted<string> | null
}> => {
  const isHub = config.crossHost &&
    config.host.toLowerCase() === config.approvalHub.host.toLowerCase()
  const fontPreload = fontPreloadLink(uiAssets.fonts)
  const workBindAddress = config.workBindAddress ?? "127.0.0.1"
  const approvalTls = config.approvalTls
  if (isHub && approvalTls === null) {
    throw new FleetValidationError({
      detail: "approval hub requires direct TLS certificate and private key paths"
    })
  }
  const configuredTailscale = tailscaleLayer(config.tailscaleCommand).pipe(
    Layer.provide(NodeServices.layer)
  )
  const httpRuntime = ManagedRuntime.make(
    Layer.mergeAll(
      NodeServices.layer,
      NodeCrypto.layer,
      NodeHttpClient.layerNodeHttp,
      configuredTailscale
    )
  )
  const activeServers = new Set<
    ReturnType<typeof createServer> | ReturnType<typeof createSecureServer>
  >()
  const activeHttpSockets = new Set<Duplex>()
  const activeRequestControllers = new Set<AbortController>()
  const terminalControllers = new Map<string, {
    readonly releaseIfClosing: () => Promise<void> | undefined
    readonly supersede: () => Promise<void>
  }>()
  const terminalTasks = new Set<Promise<void>>()
  const webSockets = new Set<WebSocketClient>()
  const finalizers: Array<() => Promise<void>> = [
    () => httpRuntime.dispose()
  ]
  let acceptingRequests = false
  let closed = false
  const runRequest = <A, E>(
    effect: Effect.Effect<A, E, HttpClient.HttpClient | Tailscale | Digest.Digest | SecureRandom.SecureRandom>
  ): Promise<A> => {
    const controller = new AbortController()
    activeRequestControllers.add(controller)
    return httpRuntime.runPromise(effect, { signal: controller.signal }).finally(
      () => activeRequestControllers.delete(controller)
    )
  }
  // A read older than 30 seconds is refreshed in the background, so a peer answers the hub's
  // 1.5-second fetch from its last read even while agent-usage is slow.
  const spawner = await httpRuntime.runPromise(Effect.service(ChildProcessSpawner.ChildProcessSpawner))
  // Background refreshes live in this scope; closing the server closes it before the runtime.
  const limitsScope = await httpRuntime.runPromise(Scope.make())
  finalizers.unshift(() => httpRuntime.runPromise(Scope.close(limitsScope, Exit.void)))
  const { read: localLimits } = await httpRuntime.runPromise(
    staleWhileRevalidate(
      readHostLimits(config.host, config.agentUsageLimitsCommand).pipe(
        Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner)
      ),
      Duration.seconds(30)
    ).pipe(Effect.provideService(Scope.Scope, limitsScope))
  )
  // Usage is read per range and zone, each refreshed in the background after five minutes.
  const localUsage = await httpRuntime.runPromise(
    usageCache((query) =>
      readHostUsage(config.host, config.agentUsageLimitsCommand, query).pipe(
        Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner)
      )
    ).pipe(Effect.provideService(Scope.Scope, limitsScope))
  )
  const localResources = await httpRuntime.runPromise(
    makeHostResources(config).pipe(Effect.provideService(Scope.Scope, limitsScope))
  )
  const shutdown = async (): Promise<void> => {
    if (closed) return
    closed = true
    acceptingRequests = false
    for (const controller of activeRequestControllers) controller.abort()
    for (const socket of webSockets) socket.terminate()
    for (const socket of activeHttpSockets) socket.destroy()
    const failures: Array<unknown> = []
    const serverResults = await Promise.allSettled(
      [...activeServers].map(
        (server) =>
          new Promise<void>((resolve, reject) => {
            server.close((error) => (error === undefined ? resolve() : reject(error)))
          })
      )
    )
    for (const result of serverResults) {
      if (result.status === "rejected") failures.push(result.reason)
    }
    for (const socket of webSockets) socket.terminate()
    const terminalResults = await Promise.allSettled(terminalTasks)
    for (const result of terminalResults) {
      if (result.status === "rejected") failures.push(result.reason)
    }
    for (const finalize of finalizers) {
      try {
        await finalize()
      } catch (error) {
        failures.push(error)
      }
    }
    if (failures.length > 0) {
      throw new AggregateError(failures, "hostd cleanup failed")
    }
  }

  try {
    const moduleScope = await httpRuntime.runPromise(Scope.make())
    finalizers.unshift(() => httpRuntime.runPromise(Scope.close(moduleScope, Exit.void)))
    const modules: ReadonlyArray<
      ServerModule<
        unknown,
        | HttpClient.HttpClient
        | Tailscale
        | Digest.Digest
        | SecureRandom.SecureRandom
        | FileSystem.FileSystem
        | Path.Path
      >
    > = [
      { descriptor: connectModule, handlers: Layer.succeed(ModuleServer.ModuleHandlers, { routes: [] }) },
      { descriptor: resourcesModule, handlers: Layer.succeed(ModuleServer.ModuleHandlers, { routes: [] }) },
      makeSandboxesModule({
        host: config.host,
        isHub,
        sandboxesHost: options.sandboxesHost ?? null,
        stateDirectory: config.stateDirectory,
        awsSignIn: options.awsSignIn ?? null,
        ...(options.sandboxPool == null
          ? { pool: null }
          : { pool: options.sandboxPool, poolMode: options.sandboxPoolMode }),
        // Build the effect on read. Calling pendingApprovals here would list the store at startup.
        pendingApprovals: Effect.suspend(() => service.pendingApprovals()),
        // The module has checked same origin, the served pool and the hub's own node, and passes the
        // caller's own provenance. A queued job starts like any other submission.
        submit: (payload, actor, provenance) =>
          service.submit({ payload }, actor, provenance).pipe(
            Effect.tap((record) => record.status === "queued" ? enqueueJob(record.id) : Effect.void),
            Effect.map((record) => ({ jobId: record.id, status: record.status })),
            Effect.mapError((error) =>
              new ModuleRouteFailure({
                status: error._tag === "FleetValidationError" ? 409 : 503,
                code: error._tag === "FleetValidationError" ? "rejected" : "unavailable"
              })
            )
          )
      }),
      makeCodeModule({
        host: config.host,
        isHub,
        stateDirectory: config.stateDirectory,
        codeHost: options.codeHost ?? null
      }),
      makeStacksModule({
        host: config.host,
        isHub,
        stacksHost: options.stacksHost ?? null,
        home: homedir()
      }),
      {
        descriptor: fleetHubModule,
        handlers: Layer.effect(
          ModuleServer.ModuleHandlers,
          Effect.gen(function*() {
            const context = yield* Effect.context<HttpClient.HttpClient | Tailscale>()
            const peerHistory = yield* makePeerHistoryMemo()
            const path = yield* Path.Path
            const store = yield* makeNeedsYouStore(path.join(config.stateDirectory, "needs-you.sqlite"))
            const routes = fleetFailureRoutes({
              store,
              readJob: (key) => readFleetJob(config, service, key).pipe(Effect.provideContext(context)),
              submit: (host, payload, caller) =>
                host.toLowerCase() === config.host.toLowerCase()
                  ? service.submit({ payload }, caller.login, caller.provenance).pipe(
                    Effect.tap((record) => record.status === "queued" ? enqueueJob(record.id) : Effect.void),
                    Effect.map((record) => ({ jobId: record.id, status: record.status })),
                    Effect.mapError((error) =>
                      new ModuleRouteFailure({
                        status: error._tag === "FleetValidationError" ? 409 : 503,
                        code: error._tag === "FleetValidationError" ? "rejected" : "unavailable"
                      })
                    )
                  )
                  : submitPeerJob(config, host, payload).pipe(Effect.provideContext(context))
            })
            return {
              routes,
              needsYou: readFleetNeedsYou(config, service, peerHistory, store).pipe(Effect.provideContext(context))
            }
          })
        )
      },
      ...(options.modules ?? [])
    ]
    // Installed apps: nix's apps.json, re-read when it changes and every 30 s. An app never fails startup.
    const appTokens = await httpRuntime.runPromise(makeAppTokens)
    const appGrants = await httpRuntime.runPromise(makeGrants)
    // Apps call the hub on its loopback listener, whose port is known once it listens.
    const appHubUrl = Deferred.makeUnsafe<string>()
    const appState = options.apps?.stateDirectory ?? `${config.stateDirectory}/hub-apps`
    const appUser = userInfo()
    const appSupervisor = await httpRuntime.runPromise(
      makeSupervisor({
        node: options.apps?.node ?? null,
        nodeArgs: options.apps?.nodeArgs ?? [],
        runtimeDirectory: options.apps?.runtimeDirectory === undefined
          ? `${appState}/run`
          : options.apps.runtimeDirectory,
        shortRuntimeDirectory: `${tmpdir()}/herdr-hub-${appUser.uid}`,
        logsDirectory: `${appState}/logs`,
        hubUrl: Deferred.await(appHubUrl),
        tokens: appTokens,
        user: { name: appUser.username, uid: appUser.uid },
        timing: options.apps?.timing ?? defaultTiming
      }).pipe(Effect.provideService(Scope.Scope, moduleScope))
    )
    // `herdr-hub apps restart` presents this start's token; without one the restart route refuses every request.
    const cliToken = await httpRuntime.runPromise(
      writeCliToken(`${appState}/cli`, appUser.uid).pipe(
        Effect.map((token): Redacted.Redacted<string> | null => token),
        Effect.catch((error) =>
          Effect.logWarning("hub apps: no CLI token, so `herdr-hub apps restart` is refused", error).pipe(
            Effect.as(null)
          )
        )
      )
    )
    const appRegistry = await httpRuntime.runPromise(makeAppRegistry({
      configPath: options.apps?.configPath ?? `${homedir()}/.config/herdr/apps.json`,
      cacheDirectory: `${appState}/manifests`,
      supervisor: appSupervisor,
      coreIds: modules.map((module) => module.descriptor.id),
      supportedContracts: [1],
      probeTimeoutMillis: 2_000
    }))
    // Watch the supervisor before the first reload, so no app's first start is missed.
    await httpRuntime.runPromise(appRegistry.watchRuns.pipe(Effect.provideService(Scope.Scope, moduleScope)))
    await httpRuntime.runPromise(appRegistry.reload())
    await httpRuntime.runPromise(
      Effect.all([appRegistry.watchConfig, appRegistry.reloadLoop]).pipe(
        Effect.provideService(Scope.Scope, moduleScope)
      )
    )
    const moduleContext = await httpRuntime.runPromise(
      Layer.build(
        ModuleServer.makeModuleLayer(
          modules.map((module) => module.descriptor),
          modules,
          appNeedsYouProviders(appRegistry)
        )
      ).pipe(
        Effect.provideService(Scope.Scope, moduleScope)
      )
    )
    const registry = Context.get(moduleContext, ModuleServer.ModuleRegistry)
    const tlsCredentials = isHub && approvalTls !== null
      ? await httpRuntime.runPromise(
        Effect.gen(function*() {
          const fileSystem = yield* FileSystem.FileSystem
          const read = (path: string, operation: string) =>
            fileSystem.readFileString(path).pipe(
              Effect.mapError(
                (cause) =>
                  new FleetOperationError({
                    cause,
                    detail: `cannot read approval TLS material at ${path}`,
                    operation
                  })
              )
            )
          return {
            certificate: yield* read(
              approvalTls.certificatePath,
              "hostd.approval_tls.read_certificate"
            ),
            privateKey: yield* read(
              approvalTls.privateKeyPath,
              "hostd.approval_tls.read_private_key"
            )
          }
        })
      )
      : null
    const respond = async <A>(
      response: ServerResponse,
      effect: Effect.Effect<
        A,
        ApiError,
        HttpClient.HttpClient | Tailscale
      >,
      status = 200,
      headers: Readonly<Record<string, ResponseHeaderValue>> = {}
    ): Promise<void> => {
      const result = await runRequest(Effect.result(effect))
      if (Result.isSuccess(result)) {
        json(response, status, result.success, headers)
        return
      }
      const mapped = apiError(result.failure)
      json(response, mapped.status, mapped.body, headers)
    }
    const statePath = `${config.stateDirectory}/approval-app.sqlite`
    const approvalStore = await httpRuntime.runPromise(
      ApprovalAppStore.open(statePath)
    )
    finalizers.unshift(() => Promise.resolve().then(() => approvalStore.close()))
    const digestService = await httpRuntime.runPromise(Digest.Digest)
    const secureRandom = await httpRuntime.runPromise(SecureRandom.SecureRandom)
    const activityStore = await httpRuntime.runPromise(
      AgentActivityStore.open(statePath)
    )
    finalizers.unshift(() => Promise.resolve().then(() => activityStore.close()))
    // Browser sessions (`/v1/session`) and the one-time code `herdr-hub login` trades for a local session.
    const sessionScope = await httpRuntime.runPromise(Scope.make())
    finalizers.unshift(() => httpRuntime.runPromise(Scope.close(sessionScope, Exit.void)))
    const personSessions = await httpRuntime.runPromise(
      makePersonSessions(`${config.stateDirectory}/person-sessions.sqlite`).pipe(
        Effect.provideService(Scope.Scope, sessionScope)
      )
    )
    const localLogin = await httpRuntime.runPromise(makeLocalLogin)
    // The request's facts the gate decides on, read when it arrives. `hubOrigin` is the listener's own origin.
    const gateFacts = (request: IncomingMessage, mode: ListenerMode, hubOrigin: string) => ({
      method: request.method ?? "GET",
      remoteAddress: request.socket.remoteAddress,
      headerLogin: header(request, "tailscale-user-login"),
      sessionToken: readCookie(header(request, "cookie"), sessionCookieOn(mode)),
      csrf: header(request, csrfHeader),
      cli: cliToken !== null && presentsCliToken(header(request, cliTokenHeader), cliToken),
      fetchDest: header(request, "sec-fetch-dest"),
      accept: header(request, "accept"),
      originOk: header(request, "origin") === hubOrigin
    })
    type GateFacts = ReturnType<typeof gateFacts>
    const gateSession = (facts: GateFacts) =>
      facts.sessionToken === undefined ? Effect.succeed(null) : personSessions.read(facts.sessionToken)
    // What the listener's own facts and the session the hub verified say about the caller.
    const gateInput = Effect.fn("HostHttp.gateInput")(
      function*(mode: ListenerMode, facts: GateFacts, serviceRoute: boolean) {
        const session = yield* gateSession(facts)
        if (mode === "local") {
          const input: PrincipalInput = {
            _tag: "Loopback",
            remoteAddress: facts.remoteAddress ?? "",
            headerLogin: facts.headerLogin,
            cli: facts.cli,
            session
          }
          return input
        }
        if (facts.remoteAddress === undefined) return yield* new GateCallerUnknown()
        // Asked per request: an address can change nodes, and an answer reused for another node would be wrong.
        const tailscale = yield* Tailscale
        const identity = yield* tailscale.whois(facts.remoteAddress)
        const input: PrincipalInput = {
          _tag: "Tailnet",
          login: identity.UserProfile.LoginName,
          nodeId: identity.Node.StableID,
          serviceRoute,
          session
        }
        return input
      }
    )
    /**
     * The front door (`access-gate.ts`): its verdict for a request, and the caller it read. A caller the hub
     * can't read (WhoIs or the session store unavailable) fails; the request is then refused. An admitted
     * session is renewed, as the session read is.
     */
    const gate = Effect.fn("HostHttp.gate")(function*(facts: GateFacts, mode: ListenerMode, pathname: string) {
      const family = routeFamily(facts.method, pathname)
      const document = isDocument(family, facts.method, facts)
      if (!callerNeeded(family)) {
        return gateVerdict(config, {
          method: facts.method,
          family,
          principal: { _tag: "Anonymous" },
          afterLogin: null,
          document,
          csrfOk: false,
          originOk: facts.originOk
        })
      }
      const input = yield* gateInput(mode, facts, family.id === "connect.service").pipe(
        // The request is refused as identity_unavailable; the cause is only in the log.
        Effect.tapError((error) =>
          Effect.logWarning("access gate: couldn't read the caller", error).pipe(
            Effect.annotateLogs({ listener: mode, family: family.id, reason: error._tag })
          )
        )
      )
      const principal = principalFor(config, input)
      const token = facts.sessionToken
      const csrfOk = token === undefined ? false : yield* csrfMatches(token, facts.csrf)
      const verdict = gateVerdict(config, {
        method: facts.method,
        family,
        principal,
        afterLogin: principalAfterLogin(config, input),
        document,
        csrfOk,
        originOk: facts.originOk
      })
      const sessioned = (principal._tag === "Person" || principal._tag === "Local") && principal.session
      if (verdict._tag === "Pass" && sessioned && token !== undefined) {
        yield* personSessions.touch(token).pipe(Effect.ignore({ log: true }))
      }
      if (verdict._tag !== "Pass") {
        yield* Effect.logDebug("access gate: refused").pipe(
          Effect.annotateLogs({ listener: mode, family: family.id, principal: principal._tag, verdict: verdict._tag })
        )
      }
      return verdict
    })
    /** Runs the gate for an HTTP request; answers and returns false when it doesn't pass. */
    const admit = async (
      request: IncomingMessage,
      response: ServerResponse,
      mode: ListenerMode,
      hubOrigin: string,
      pathname: string
    ): Promise<boolean> => {
      const result = await runRequest(Effect.result(gate(gateFacts(request, mode, hubOrigin), mode, pathname)))
      if (Result.isFailure(result)) {
        json(response, 503, { error: "identity_unavailable" })
        return false
      }
      switch (result.success._tag) {
        case "Pass":
          return true
        case "LoginRequired":
          // A browser document shows the login gate; anything else tells the page to.
          if (result.success.document) {
            response.writeHead(200, {
              "cache-control": "no-store",
              "content-security-policy": "frame-ancestors 'none'",
              "content-type": "text/html; charset=utf-8",
              "x-frame-options": "DENY"
            })
            response.end(loginGatePage(fontPreload))
          } else {
            json(response, 401, { error: "login_required" })
          }
          return false
        case "Forbidden":
          json(response, 403, { error: "forbidden" })
          return false
        case "CsrfRequired":
          json(response, 403, { error: "csrf_required" })
          return false
        case "OriginRequired":
          json(response, 403, { error: "origin_required" })
          return false
        case "Unknown":
          json(response, 404, { error: "not_found" })
          return false
      }
    }
    const hueScope = await httpRuntime.runPromise(Scope.make())
    finalizers.unshift(() => httpRuntime.runPromise(Scope.close(hueScope, Exit.void)))
    const hueEnrichment = await httpRuntime.runPromise(
      makeConnectHueEnrichment(statePath).pipe(Effect.provideService(Scope.Scope, hueScope))
    )
    const relationshipStore = await httpRuntime.runPromise(
      AgentRelationshipStore.open(statePath)
    )
    finalizers.unshift(() => Promise.resolve().then(() => relationshipStore.close()))
    const archiveStore = await httpRuntime.runPromise(AgentArchiveStore.open(statePath))
    finalizers.unshift(() => Promise.resolve().then(() => archiveStore.close()))
    const postStore = await httpRuntime.runPromise(AgentPostStore.open(statePath))
    finalizers.unshift(() => Promise.resolve().then(() => postStore.close()))
    const blockedPushStore = await httpRuntime.runPromise(BlockedPushStore.open(statePath))
    finalizers.unshift(() => Promise.resolve().then(() => blockedPushStore.close()))
    const workStore = await httpRuntime.runPromise(WorkStore.open(statePath))
    finalizers.unshift(() => Promise.resolve().then(() => workStore.close()))
    const work = await httpRuntime.runPromise(makeWorkService(workStore))
    const { close: detachTaskWork } = await httpRuntime.runPromise(attachTaskWorkReader(
      service,
      work.snapshots().pipe(Effect.map((snapshot) => snapshot.now))
    ))
    finalizers.unshift(() => httpRuntime.runPromise(detachTaskWork))
    // Relay's harness lives in this scope; closing the server closes it (and its store) before the stores
    // its capabilities read.
    const relayScope = await httpRuntime.runPromise(Scope.make())
    finalizers.unshift(() => httpRuntime.runPromise(Scope.close(relayScope, Exit.void)))
    const relayOptions = options.relay
    const relayMount: RelayHubMount | null = relayOptions === undefined
      ? null
      : await httpRuntime.runPromise(
        Effect.gen(function*() {
          const remote = yield* Effect.context<HttpClient.HttpClient | Tailscale>()
          /** A read failure as the model sees it; the cause goes to hostd's log. */
          const asRead = (what: string) => <A, X>(effect: Effect.Effect<A, X, HttpClient.HttpClient | Tailscale>) =>
            effect.pipe(
              Effect.tapError((cause) => Effect.logWarning(`Relay could not read ${what}`, cause)),
              Effect.mapError(() =>
                new HubReadFailed({
                  message: `The hub could not read ${what}.`,
                  fix: "Retry; if it repeats, check hostd's log on the hub."
                })
              ),
              Effect.provide(remote)
            )
          const reads: HubRelayReads = {
            host: config.host,
            agents: asRead("the fleet's agents")(
              Effect.gen(function*() {
                const observedAt = now()
                const peers = yield* fleetPeers(config)
                return yield* fleetConnectAgents(
                  localConnectAgents(config, service, activityStore, relationshipStore, observedAt, hueEnrichment).pipe(
                    Effect.provideService(Digest.Digest, digestService)
                  ),
                  peers.map(connectPeerTarget),
                  { store: archiveStore, observedAt, posts: postStore }
                )
              })
            ),
            pendingJobs: asRead("the pending approvals")(
              Effect.gen(function*() {
                const pending = yield* readFleetPendingJobs(config, service, relayPendingPagesPerHost)
                if (Result.isFailure(pending.local)) return yield* pending.local.failure
                if (Result.isFailure(pending.peers)) return yield* pending.peers.failure
                return {
                  jobs: [
                    ...pending.local.success.items,
                    ...pending.remote.flatMap(({ result }) => Result.isSuccess(result) ? result.success.items : [])
                  ],
                  more: pending.local.success.more ||
                    pending.remote.some(({ result }) => Result.isSuccess(result) && result.success.more),
                  unreachable: pending.remote.flatMap(({ peer, result }) => Result.isFailure(result) ? [peer.host] : [])
                }
              })
            ),
            localJob: (jobId) =>
              asRead(`job ${jobId}`)(
                service.get(jobId).pipe(
                  Effect.map(sanitizeJobRecord),
                  Effect.catchTag("FleetJobNotFoundError", () => Effect.succeed(null))
                )
              ),
            work: asRead("the work board")(Effect.map(work.snapshots(), ({ now }) => now))
          }
          const capabilities = hubCapabilities(reads)
          return yield* makeRelayHubMount({
            directory: relayOptions.directory,
            instructions: relayInstructions,
            backends: relayOptions.backends ?? cliBackends,
            capabilities: (relay) => [
              relay.register(capabilities.listAgents),
              relay.register(capabilities.listPendingApprovals),
              relay.register(capabilities.getJob),
              relay.register(capabilities.getWorkBoard)
            ]
          })
        }).pipe(Effect.provideService(Scope.Scope, relayScope))
      )
    const now = options.now ?? (() => httpRuntime.runSync(Clock.currentTimeMillis))
    const approvalProofSessions = new Map<string, ApprovalProofSession>()
    let pendingApprovalProofSnapshot: {
      readonly observedAt: number
      readonly pendingJobIds: Set<string>
    } | undefined
    let pendingApprovalProofDisclosureGeneration = 0
    const approvalProofSessionsByRequest = new WeakMap<IncomingMessage, ApprovalProofSession>()
    const approvalProofMutationsByRequest = new WeakMap<IncomingMessage, ApprovalProofMutation>()
    const approvalProofJobReferenceCounts = new Map<string, number>()
    let pendingApprovalProofRefresh: Effect.Effect<ReadonlyArray<JobRecord>, FleetOperationError> | undefined
    const activeApprovalProofs = (): ReadonlyArray<ApprovalProof> =>
      [...approvalProofSessions.values()].flatMap(({ proofsByJob }) => [...proofsByJob.values()])
    const retainApprovalProofJob = (jobId: string): void => {
      approvalProofJobReferenceCounts.set(
        jobId,
        (approvalProofJobReferenceCounts.get(jobId) ?? 0) + 1
      )
      pendingApprovalProofSnapshot?.pendingJobIds.add(jobId)
    }
    const releaseApprovalProofJob = (jobId: string): void => {
      const referenceCount = approvalProofJobReferenceCounts.get(jobId)
      if (referenceCount === undefined) return
      if (referenceCount === 1) {
        approvalProofJobReferenceCounts.delete(jobId)
        pendingApprovalProofSnapshot?.pendingJobIds.delete(jobId)
        return
      }
      approvalProofJobReferenceCounts.set(jobId, referenceCount - 1)
    }
    const deleteApprovalProof = (session: ApprovalProofSession, jobId: string): void => {
      if (!session.proofsByJob.delete(jobId)) return
      releaseApprovalProofJob(jobId)
    }
    const releaseApprovalProofs = (session: ApprovalProofSession): void => {
      for (const jobId of session.proofsByJob.keys()) {
        releaseApprovalProofJob(jobId)
      }
    }
    const pruneApprovalProofSnapshot = (): void => {
      if (pendingApprovalProofSnapshot === undefined) return
      for (const jobId of pendingApprovalProofSnapshot.pendingJobIds) {
        if (!approvalProofJobReferenceCounts.has(jobId)) {
          pendingApprovalProofSnapshot.pendingJobIds.delete(jobId)
        }
      }
    }
    const discardApprovalProofMutation = (request: IncomingMessage): void => {
      const mutation = approvalProofMutationsByRequest.get(request)
      if (mutation === undefined) return
      approvalProofMutationsByRequest.delete(request)
      approvalProofSessionsByRequest.delete(request)
      const { session } = mutation
      for (const jobId of session.proofsByJob.keys()) {
        releaseApprovalProofJob(jobId)
      }
      session.proofsByJob.clear()
      if (mutation.created) {
        approvalProofSessions.delete(session.token)
      } else {
        session.expiresAt = mutation.previousExpiresAt
        for (const [jobId, proof] of mutation.previousProofs) {
          session.proofsByJob.set(jobId, proof)
          retainApprovalProofJob(jobId)
        }
      }
      for (const jobId of session.stagedJobIds) {
        session.stagedJobIds.delete(jobId)
      }
      session.disclosing = false
      session.locked = false
      httpRuntime.runSync(session.lock.release(1))
    }
    const approvalProofSessionFor = (
      request: IncomingMessage,
      observedAt: number
    ): ApprovalProofSession | undefined => {
      const requestSession = approvalProofSessionsByRequest.get(request)
      if (requestSession !== undefined) return requestSession
      const token = cookieValue(request, approvalProofCookieName)
      if (token === undefined) return undefined
      const session = approvalProofSessions.get(token)
      if (session === undefined || (!session.locked && session.waiters === 0 && session.expiresAt <= observedAt)) {
        if (session !== undefined) {
          releaseApprovalProofs(session)
          approvalProofSessions.delete(token)
        }
        return undefined
      }
      return session
    }
    const renewApprovalProofSession = (
      session: ApprovalProofSession,
      observedAt: number
    ): void => {
      const expiresAt = observedAt + approvalProofLifetimeMs
      session.expiresAt = expiresAt
      for (const [jobId, proof] of session.proofsByJob) {
        session.proofsByJob.set(jobId, { ...proof, expiresAt })
      }
    }
    const pruneApprovalProofSession = Effect.fn("ApprovalHttp.pruneApprovalProofSession")(
      function*(session: ApprovalProofSession, observedAt: number) {
        const snapshot = pendingApprovalProofSnapshot
        let pendingJobIds: ReadonlySet<string>
        if (
          snapshot !== undefined &&
          observedAt - snapshot.observedAt < approvalProofPruneIntervalMs
        ) {
          pendingJobIds = snapshot.pendingJobIds
        } else {
          const disclosureGenerationAtStart = pendingApprovalProofDisclosureGeneration
          let refresh = pendingApprovalProofRefresh
          if (refresh === undefined) {
            const proofIds = [...new Set(activeApprovalProofs().map(({ jobId }) => jobId))]
            const refreshRequest = Effect.forEach(proofIds, (jobId) =>
              service.get(jobId).pipe(
                Effect.mapError(
                  (cause) =>
                    new FleetOperationError({
                      cause,
                      detail: "could not refresh approval proof retention",
                      operation: "approval.proof.prune"
                    })
                )
              )).pipe(
                Effect.ensuring(
                  Effect.sync(() => {
                    pendingApprovalProofRefresh = undefined
                  })
                )
              )
            refresh = yield* Effect.cached(refreshRequest)
            pendingApprovalProofRefresh = refresh
          }
          const pendingRecords = yield* refresh
          const pendingRecordIds = new Set(pendingRecords.map((record) => record.id))
          const refreshedPendingJobIds = new Set(
            activeApprovalProofs().flatMap((proof) =>
              pendingRecordIds.has(proof.jobId) || proof.generation > disclosureGenerationAtStart
                ? [proof.jobId]
                : []
            )
          )
          if (pendingApprovalProofDisclosureGeneration === disclosureGenerationAtStart) {
            pendingApprovalProofSnapshot = {
              observedAt,
              pendingJobIds: refreshedPendingJobIds
            }
          } else {
            const mergedPendingJobIds = new Set(pendingApprovalProofSnapshot?.pendingJobIds ?? [])
            for (const jobId of refreshedPendingJobIds) {
              mergedPendingJobIds.add(jobId)
            }
            pendingApprovalProofSnapshot = {
              observedAt: Math.max(pendingApprovalProofSnapshot?.observedAt ?? 0, observedAt),
              pendingJobIds: mergedPendingJobIds
            }
          }
          pendingJobIds = pendingApprovalProofSnapshot?.pendingJobIds ?? refreshedPendingJobIds
        }
        pruneApprovalProofSnapshot()
        for (const jobId of session.proofsByJob.keys()) {
          if (!pendingJobIds.has(jobId)) deleteApprovalProof(session, jobId)
        }
      }
    )
    const issueApprovalProofs: ApprovalProofIssuer = Effect.fn("ApprovalHttp.issueApprovalProofs")(
      function*(records: ReadonlyArray<JobRecord>, request: IncomingMessage) {
        const observedAt = now()
        for (const [token, session] of approvalProofSessions) {
          if (!session.locked && session.waiters === 0 && session.expiresAt <= observedAt) {
            releaseApprovalProofs(session)
            approvalProofSessions.delete(token)
          }
        }
        const pendingRecords = records.filter(
          (record) => record.status === "pending_approval" && record.approvalNonce !== null
        )
        if (pendingRecords.length === 0) return
        const existingMutation = approvalProofMutationsByRequest.get(request)
        let session = existingMutation?.session ?? approvalProofSessionFor(request, observedAt)
        if (session === undefined) {
          const token = yield* secureRandom.uuidV4()
          const lock = Semaphore.makeUnsafe(1)
          yield* lock.take(1)
          session = {
            disclosing: true,
            expiresAt: observedAt,
            locked: true,
            waiters: 0,
            lock,
            proofsByJob: new Map<string, ApprovalProof>(),
            stagedJobIds: new Set<string>(),
            token
          }
          if (approvalProofSessions.size >= approvalProofSessionMaxCount) {
            const emptySession = [...approvalProofSessions].find(
              ([, candidate]) => !candidate.locked && candidate.waiters === 0 && candidate.proofsByJob.size === 0
            )
            if (emptySession === undefined) {
              yield* lock.release(1)
              return yield* new FleetOperationError({
                cause: "approval proof session limit",
                detail: "approval proof session capacity reached",
                operation: "approval.proof.session-capacity"
              })
            }
            approvalProofSessions.delete(emptySession[0])
          }
          approvalProofSessions.set(token, session)
          approvalProofMutationsByRequest.set(request, {
            created: true,
            previousExpiresAt: session.expiresAt,
            previousProofs: new Map(),
            session
          })
        } else if (existingMutation === undefined) {
          const selectedSession = session
          selectedSession.waiters += 1
          yield* selectedSession.lock.take(1).pipe(
            Effect.ensuring(
              Effect.sync(() => {
                selectedSession.waiters -= 1
              })
            )
          )
          session.locked = true
          session.disclosing = true
          approvalProofMutationsByRequest.set(request, {
            created: false,
            previousExpiresAt: session.expiresAt,
            previousProofs: new Map(session.proofsByJob),
            session
          })
          yield* pruneApprovalProofSession(session, observedAt)
        }
        const missingProofCount = pendingRecords.reduce(
          (count, record) => count + (session.proofsByJob.has(record.id) ? 0 : 1),
          0
        )
        if (session.proofsByJob.size + missingProofCount > approvalProofSessionMaxProofCount) {
          return yield* new FleetOperationError({
            cause: "approval proof count limit",
            detail: "approval proof count capacity reached",
            operation: "approval.proof.count-capacity"
          })
        }
        for (const record of pendingRecords) {
          if (record.approvalNonce === null) continue
          if (!session.proofsByJob.has(record.id)) {
            pendingApprovalProofDisclosureGeneration += 1
            retainApprovalProofJob(record.id)
            session.proofsByJob.set(record.id, {
              expiresAt: session.expiresAt,
              generation: pendingApprovalProofDisclosureGeneration,
              hash: record.hash,
              jobId: record.id,
              nonce: record.approvalNonce
            })
            session.stagedJobIds.add(record.id)
          }
        }
        approvalProofSessionsByRequest.set(request, session)
      }
    )
    const approvalProofHeaders = (
      request: IncomingMessage,
      records: ReadonlyArray<SanitizedJobRecord>,
      secure: boolean,
      completedAt: number
    ) => {
      const mutation = approvalProofMutationsByRequest.get(request)
      const session = mutation?.session ?? approvalProofSessionFor(request, completedAt)
      if (session === undefined) return {}
      if (mutation !== undefined) {
        renewApprovalProofSession(session, completedAt)
      }
      const shouldSetCookie = records.some((record) => {
        const proof = session.proofsByJob.get(record.id)
        return proof !== undefined && proof.expiresAt > completedAt
      })
      if (!shouldSetCookie) {
        discardApprovalProofMutation(request)
        return {}
      }
      if (mutation !== undefined) {
        approvalProofMutationsByRequest.delete(request)
        for (const jobId of session.stagedJobIds) {
          session.stagedJobIds.delete(jobId)
        }
        session.disclosing = false
        session.locked = false
        httpRuntime.runSync(session.lock.release(1))
      }
      return {
        "cache-control": "no-store",
        "set-cookie": approvalProofCookie(session.token, secure)
      }
    }
    if (options.lanWork !== undefined && config.allowedUsers.length === 0) {
      throw new LanWorkConfigurationError({
        detail: "LAN Work requires at least one configured allowed user"
      })
    }
    if (
      options.lanWork !== undefined &&
      (options.lanWork.address === "0.0.0.0" || options.lanWork.address === "::" ||
        options.lanWork.address === "::0") &&
      options.lanWork.host === undefined
    ) {
      throw new LanWorkConfigurationError({
        detail: "LAN Work wildcard listeners require an explicit browser host"
      })
    }
    let lanWorkPairing: LanWorkPairing | null = null
    const runJob = Effect.fn("HostRunner.runJob")(function*(jobId: string) {
      const record = yield* service.get(jobId)
      return yield* record.payload.kind === "agent.delegate" &&
          record.payload.channel === "coordinator_chat"
        // The hub's chat is gone; a chat job queued before the upgrade still runs as a chat, not as
        // an ordinary delegation, and its reply stays on its job record.
        ? service.runCoordinatorChat(jobId)
        : service.run(jobId)
    })
    const runner = await Effect.runPromise(makeRunner(runJob))
    finalizers.unshift(() => runner.close())
    const enqueueJob = (jobId: string) =>
      Effect.promise(() => runner.enqueue(jobId)).pipe(
        Effect.flatMap((accepted) =>
          accepted
            ? Effect.void
            : Effect.fail(
              new FleetOperationError({
                cause: jobId,
                detail: "job runner is closed",
                operation: "hostd.runner.enqueue"
              })
            )
        )
      )
    const vapidKeys = isHub
      ? await Effect.runPromise(
        approvalStore.getOrCreateVapidKeys(generateVapidKeys)
      )
      : null
    const pushSender = vapidKeys === null
      ? null
      : (options.pushSender ??
        makePushSender(
          vapidKeys,
          config.pushSubject,
          approvalStore,
          config.pushAllowedOrigins
        ))
    const workerScope = await Effect.runPromise(Scope.make())
    finalizers.unshift(() => Effect.runPromise(Scope.close(workerScope, Exit.void)))
    const terminalConnector = options.terminalConnector ??
      (await httpRuntime.runPromise(makeHerdrTerminalConnector(config, service)))
    const webSocketServer = new WebSocketServer({
      noServer: true,
      maxPayload: terminalCommandMaxPayloadBytes,
      perMessageDeflate: false
    })

    const watchSocket = (socket: WebSocketClient): void => {
      let alive = true
      socket.on("error", () => socket.terminate())
      const heartbeat = setInterval(() => {
        if (!alive) {
          socket.terminate()
          return
        }
        alive = false
        socket.ping()
      }, 25_000)
      heartbeat.unref()
      socket.on("pong", () => {
        alive = true
      })
      socket.once("close", () => clearInterval(heartbeat))
    }

    const closeSocket = (
      socket: WebSocketClient,
      code: number,
      reason: string
    ): void => {
      if (socket.readyState === WebSocketClient.OPEN) {
        socket.close(code, reason)
      }
    }

    const attachTerminal = async (
      socket: WebSocketClient,
      selection: typeof TerminalSelection.Type
    ): Promise<void> => {
      const key = `${selection.host.toLowerCase()}:${selection.agentId}`
      const previous = terminalControllers.get(key)
      const closingRelease = previous?.releaseIfClosing()
      if (previous !== undefined && closingRelease === undefined && selection.takeover !== true) {
        closeSocket(socket, 4423, "agent already controlled")
        return
      }
      if (previous === undefined && terminalControllers.size >= 4) {
        closeSocket(socket, 4429, "terminal connection limit reached")
        return
      }
      const scope = Scope.makeUnsafe()
      let finalized = false
      let released = false
      let finalizePromise: Promise<void> | undefined
      let idleTimer: NodeJS.Timeout | undefined
      let previousRelease = Promise.resolve()
      const releaseReservation = (): void => {
        if (released) return
        released = true
        if (terminalControllers.get(key) === controller) terminalControllers.delete(key)
      }
      const finalize = async (): Promise<void> => {
        if (finalized) return finalizePromise
        finalized = true
        if (idleTimer !== undefined) clearTimeout(idleTimer)
        const cleanup = Effect.runPromise(
          releaseTerminalScope(scope, workerScope, selection)
        )
        finalizePromise = (previous === undefined ? cleanup : cleanup.finally(() => previousRelease))
          .finally(releaseReservation)
        return finalizePromise
      }
      const finalizeFromSocket = (): void => {
        void finalize().catch((error) =>
          Effect.runPromise(
            Effect.logError("HostHttp.terminal_finalize_failed", error)
          )
        )
      }
      const controller = {
        // The socket may close before its callback runs; reconnect must join that cleanup.
        releaseIfClosing: (): Promise<void> | undefined => {
          if (!finalized && socket.readyState === WebSocketClient.OPEN) return undefined
          return finalize()
        },
        supersede: (): Promise<void> => {
          const reason = TerminalTakenOverClose.make({ code: 4_424, reason: "taken_over" })
          closeSocket(socket, reason.code, reason.reason)
          return finalize()
        }
      }
      terminalControllers.set(key, controller)
      try {
        socket.once("close", finalizeFromSocket)
        socket.once("error", finalizeFromSocket)
        if (previous !== undefined) {
          previousRelease = closingRelease ?? previous.supersede()
          await previousRelease
          if (finalized || terminalControllers.get(key) !== controller || socket.readyState !== WebSocketClient.OPEN) {
            return
          }
        }
        const openFiber = await Effect.runPromise(
          Effect.forkIn(
            Effect.result(Scope.provide(scope)(terminalConnector.open(selection))),
            scope
          )
        )
        const openExit = await Effect.runPromise(Fiber.await(openFiber))
        if (Exit.isFailure(openExit)) {
          if (Cause.hasInterruptsOnly(openExit.cause)) return
          await Effect.runPromise(Effect.failCause(openExit.cause))
          return
        }
        const opened = openExit.value
        if (Result.isFailure(opened)) {
          closeSocket(
            socket,
            terminalCloseCode(opened.failure),
            opened.failure._tag
          )
          return
        }
        if (finalized || socket.readyState !== WebSocketClient.OPEN) {
          return
        }
        const session = opened.success
        const inputQueue = await Effect.runPromise(
          Queue.dropping<typeof TerminalClientCommand.Type>(64)
        )
        const inputLoop = Stream.fromQueue(inputQueue).pipe(
          Stream.runForEach(session.send),
          Effect.catch((error) => Effect.sync(() => closeSocket(socket, terminalCloseCode(error), error._tag)))
        )
        await Effect.runPromise(Effect.forkIn(inputLoop, scope))
        const resetIdle = (): void => {
          if (idleTimer !== undefined) clearTimeout(idleTimer)
          idleTimer = setTimeout(
            () => closeSocket(socket, 4408, "terminal idle timeout"),
            30 * 60 * 1_000
          )
          idleTimer.unref()
        }
        resetIdle()
        const readySignal = JSON.stringify(
          Schema.decodeUnknownSync(TerminalServerSignal)({
            type: "terminal.ready"
          })
        )
        setImmediate(() => {
          if (socket.readyState === WebSocketClient.OPEN) {
            socket.send(readySignal)
          }
        })
        socket.on("message", (data, isBinary) => {
          if (finalized || socket.readyState !== WebSocketClient.OPEN) return
          if (isBinary) {
            closeSocket(socket, 4400, "binary client frames are forbidden")
            return
          }
          resetIdle()
          try {
            const command = Schema.decodeUnknownSync(TerminalClientCommand)(
              JSON.parse(data.toString())
            )
            if (!Queue.offerUnsafe(inputQueue, command)) {
              closeSocket(socket, 4429, "terminal input queue limit reached")
            }
          } catch {
            closeSocket(socket, 4400, "invalid terminal command")
          }
        })
        const scrollSignals = makeLatestSignalSender({
          bufferedAmount: () => socket.bufferedAmount,
          isOpen: () => socket.readyState === WebSocketClient.OPEN,
          send: (payload) => socket.send(payload)
        }, 100)
        socket.once("close", scrollSignals.dispose)
        const eventLoop = Stream.runForEach(session.events, (event) =>
          Effect.sync(() => {
            if (socket.readyState !== WebSocketClient.OPEN) return
            if (event.type === "terminal.frame") {
              const payload = Buffer.from(event.bytes, "base64")
              if (!terminalBufferCanAccept(socket.bufferedAmount, payload.byteLength)) {
                closeSocket(socket, 4429, "terminal output backpressure limit hit")
                return
              }
              socket.send(payload, { binary: true })
            } else if (event.type === "terminal.scroll_state") {
              // The pane's scroll position as the connector read it. Under backpressure the newest one
              // waits for the buffer to drain; the connector reports only changes, so none may be lost.
              relayScrollState(
                selection,
                JSON.stringify(Schema.decodeUnknownSync(TerminalServerSignal)(event)),
                scrollSignals.offer
              )
            } else {
              const payload = JSON.stringify(
                Schema.decodeUnknownSync(TerminalServerSignal)({
                  type: "terminal.closed",
                  reason: "terminal ended"
                })
              )
              if (!terminalBufferCanAccept(socket.bufferedAmount, Buffer.byteLength(payload))) {
                closeSocket(socket, 4429, "terminal output backpressure limit hit")
                return
              }
              socket.send(payload)
              closeSocket(socket, 1000, "terminal closed")
            }
          })).pipe(
            Effect.tap(() => Effect.sync(() => closeSocket(socket, 1000, "terminal ended"))),
            Effect.catch((error) => Effect.sync(() => closeSocket(socket, terminalCloseCode(error), error._tag)))
          )
        const eventFiber = await Effect.runPromise(
          Effect.forkIn(eventLoop, scope)
        )
        await Effect.runPromise(Fiber.await(eventFiber))
      } catch (error) {
        closeSocket(socket, 4503, "terminal unavailable")
        throw error
      } finally {
        closeSocket(socket, 1000, "terminal ended")
        await finalize()
      }
    }

    const proxyTerminal = async (
      socket: WebSocketClient,
      selection: typeof TerminalSelection.Type
    ): Promise<void> => {
      const peers = await httpRuntime.runPromise(fleetPeers(config))
      const peer = peers.find(
        (candidate) => candidate.host.toLowerCase() === selection.host.toLowerCase()
      )
      if (peer === undefined || peer.urls === null) {
        closeSocket(socket, 4404, "host unavailable")
        return
      }
      if (selection.takeover === true) {
        const capability = await httpRuntime.runPromise(
          Effect.result(requireRemoteTerminalTakeover(peer.urls.terminalUrl))
        )
        if (Result.isFailure(capability)) {
          closeSocket(
            socket,
            capability.failure.reason === "unsupported" ? 4_423 : 4_503,
            capability.failure.reason === "unsupported" ? "agent already controlled" : "remote host unavailable"
          )
          return
        }
        if (closed || socket.readyState !== WebSocketClient.OPEN) return
      }
      const remoteUrl = remoteTerminalUrl(peer.urls.terminalUrl, selection)
      const remote = new WebSocketClient(remoteUrl, {
        headers: { host: remoteUrl.host },
        maxPayload: terminalFrameMaxPayload,
        perMessageDeflate: false
      })
      const remoteClosed = new Promise<void>((resolve) => remote.once("close", () => resolve()))
      webSockets.add(remote)
      const connectTimeout = setTimeout(() => {
        remote.terminate()
        closeSocket(socket, 4408, "remote terminal connection timeout")
      }, 5_000)
      connectTimeout.unref()
      remote.once("open", () => {
        clearTimeout(connectTimeout)
        watchSocket(remote)
        socket.on("message", (data, isBinary) => {
          if (isBinary || remote.readyState !== WebSocketClient.OPEN) {
            closeSocket(socket, 4400, "invalid terminal command")
            return
          }
          try {
            const decoded = Schema.decodeUnknownSync(TerminalClientCommand)(
              JSON.parse(data.toString())
            )
            const encoded = JSON.stringify(decoded)
            if (
              !terminalBufferCanAccept(
                remote.bufferedAmount,
                Buffer.byteLength(encoded)
              )
            ) {
              closeSocket(socket, 4429, "remote input backpressure limit hit")
              remote.close(4429, "remote input backpressure limit hit")
              return
            }
            remote.send(encoded)
          } catch {
            closeSocket(socket, 4400, "invalid terminal command")
          }
        })
      })
      // Scroll states hold the newest value under backpressure, as on a local terminal.
      const scrollSignals = makeLatestSignalSender({
        bufferedAmount: () => socket.bufferedAmount,
        isOpen: () => socket.readyState === WebSocketClient.OPEN,
        send: (payload) => socket.send(payload)
      }, 100)
      socket.once("close", scrollSignals.dispose)
      remote.on("message", (data, isBinary) => {
        if (isRelayedScrollState(data, isBinary)) {
          relayScrollState(selection, rawText(data), scrollSignals.offer)
          return
        }
        if (socket.readyState === WebSocketClient.OPEN) {
          const payloadBytes = Array.isArray(data)
            ? data.reduce((bytes, part) => bytes + part.byteLength, 0)
            : data.byteLength
          if (!terminalBufferCanAccept(socket.bufferedAmount, payloadBytes)) {
            closeSocket(socket, 4429, "terminal output backpressure limit hit")
            if (remote.readyState === WebSocketClient.OPEN) {
              remote.close(4429, "browser backpressure limit hit")
            }
            return
          }
          socket.send(data, { binary: isBinary })
        }
      })
      remote.once("unexpected-response", (_request, response) => {
        clearTimeout(connectTimeout)
        response.resume()
        closeSocket(socket, 4403, "remote host rejected connection")
        remote.terminate()
      })
      remote.once("error", () => {
        clearTimeout(connectTimeout)
        closeSocket(socket, 4503, "remote host unavailable")
      })
      remote.once("close", (code, reason) => {
        clearTimeout(connectTimeout)
        webSockets.delete(remote)
        const relayedCode = relayTerminalCloseCode(code)
        closeSocket(
          socket,
          relayedCode,
          relayedCode === code
            ? reason.toString()
            : "remote terminal closed abnormally"
        )
      })
      socket.once("close", () => {
        webSockets.delete(remote)
        if (remote.readyState === WebSocketClient.CONNECTING) {
          remote.terminate()
        } else if (remote.readyState === WebSocketClient.OPEN) {
          remote.close(1000, "browser disconnected")
        }
      })
      await remoteClosed
    }

    const listen = async (
      address: string,
      port: number,
      mode: ListenerMode,
      tls: TlsCredentials | null = null
    ) => {
      let expectedHost = mode === "serve"
        ? new URL(config.approvalHub.url).host.toLowerCase()
        : mode === "lan" && options.lanWork?.host !== undefined
        ? options.lanWork.host.toLowerCase()
        : ""
      const expectedOrigin = (): string =>
        mode === "serve"
          ? new URL(config.approvalHub.url).origin
          : `http://${expectedHost}`
      const aggregatesFleet = listenerAggregatesFleet(mode, isHub)
      const requestHandler = async (
        request: IncomingMessage,
        response: ServerResponse
      ) => {
        try {
          const url = pathOf(request)
          const workRoute = (request.method === "GET" && url.pathname === workSnapshotPath) ||
            (request.method === "POST" &&
              (url.pathname === workCheckpointPath || url.pathname === workPullRequestAttachPath))
          if (mode === "work" && !workRoute) {
            json(response, 404, { error: "not_found" })
            return
          }
          if (header(request, "host")?.toLowerCase() !== expectedHost) {
            json(response, 403, {
              error: "FleetAuthorizationError",
              actor: "host"
            })
            return
          }
          if (!acceptingRequests) {
            json(response, 503, { error: "starting" })
            return
          }
          // The hub's own listeners are behind login; per-host listeners keep their node checks.
          if (listenerServesSuperapp(mode) && !(await admit(request, response, mode, expectedOrigin(), url.pathname))) {
            return
          }
          // Agents report to the notification hub only; any super-app listener may read the posts back.
          const postsRead = request.method === "GET" && url.pathname === "/v1/connect/posts" &&
            listenerServesSuperapp(mode)
          if (
            (url.pathname === "/v1/connect/posts" || url.pathname === "/v1/connect/me") && mode !== "serve" &&
            !postsRead
          ) {
            json(response, 403, { error: "Denied" })
            return
          }
          if (request.method === "GET" && url.pathname === "/assets/index.css") {
            response.writeHead(200, {
              "cache-control": "no-cache, must-revalidate",
              "content-type": "text/css; charset=utf-8"
            })
            response.end(uiAssets.stylesheet)
            return
          }
          if (
            mode !== "lan" &&
            request.method === "GET" &&
            url.pathname === "/assets/approval.js"
          ) {
            response.writeHead(200, {
              "cache-control": "no-cache, must-revalidate",
              "content-type": "text/javascript; charset=utf-8"
            })
            response.end(uiAssets.script)
            return
          }
          if (mode !== "lan" && request.method === "GET" && url.pathname === "/assets/connect.js") {
            response.writeHead(200, {
              "cache-control": "no-cache, must-revalidate",
              "content-type": "text/javascript; charset=utf-8"
            })
            response.end(uiAssets.connectScript)
            return
          }
          if (
            mode !== "lan" &&
            request.method === "GET" &&
            url.pathname === "/assets/approval-sw.js"
          ) {
            response.writeHead(200, {
              "cache-control": "no-cache, must-revalidate",
              "content-type": "text/javascript; charset=utf-8",
              "service-worker-allowed": "/"
            })
            response.end(uiAssets.worker)
            return
          }
          if (
            mode !== "lan" &&
            request.method === "GET" &&
            url.pathname === "/manifest.webmanifest"
          ) {
            response.writeHead(200, {
              "cache-control": "no-cache, must-revalidate",
              "content-type": "application/manifest+json; charset=utf-8"
            })
            response.end(relayManifest)
            return
          }
          if (
            mode !== "lan" &&
            request.method === "GET" &&
            // The old path stays: an install made before the rename keeps asking for it.
            (url.pathname === "/assets/relay-icon.svg" || url.pathname === "/assets/approval-icon.svg" ||
              url.pathname === "/assets/relay-favicon.svg")
          ) {
            response.writeHead(200, {
              "cache-control": "no-cache, must-revalidate",
              "content-type": "image/svg+xml; charset=utf-8"
            })
            response.end(url.pathname === "/assets/relay-favicon.svg" ? relayFavicon : relayIcon)
            return
          }
          const iconMatch = /^\/assets\/([^/]+\.png)$/.exec(url.pathname)
          const icon = mode === "lan" || request.method !== "GET" || iconMatch?.[1] === undefined
            ? null
            : await uiAssets.icon(iconMatch[1])
          if (icon !== null) {
            response.writeHead(200, {
              "cache-control": "no-cache, must-revalidate",
              "content-type": "image/png"
            })
            response.end(icon)
            return
          }
          const fontMatch = /^\/assets\/([^/]+\.woff2)$/.exec(url.pathname)
          const font = fontMatch?.[1] === undefined
            ? undefined
            : uiAssets.fonts.get(fontMatch[1])
          if (request.method === "GET" && font !== undefined) {
            response.writeHead(200, {
              "cache-control": "public, max-age=31536000, immutable",
              "content-type": "font/woff2"
            })
            response.end(font)
            return
          }
          if (mode === "lan" && lanWorkPairing !== null) {
            const pairing = lanWorkPairing
            const origin = header(request, "origin")
            const requireLanOrigin = (required: boolean): Effect.Effect<void, LanWorkOriginRejectedError> =>
              origin === expectedOrigin() || (!required && origin === undefined)
                ? Effect.void
                : Effect.fail(
                  new LanWorkOriginRejectedError({
                    detail: "LAN Work requires the exact browser origin"
                  })
                )
            const authorizeLanSession = pairing.authorizeSession(
              readLanWorkSessionCookie(header(request, "cookie"))
            )
            const readPairRequest = Effect.fn("ApprovalHttp.readLanPairRequest")(function*() {
              const mediaType = (header(request, "content-type") ?? "")
                .split(";", 1)[0]
                ?.trim()
                .toLowerCase()
              const body = yield* readBody(request).pipe(
                Effect.mapError(
                  (error) => new LanWorkPairingMalformedError({ detail: error.detail })
                )
              )
              if (mediaType === "application/json") {
                const unknown = yield* Effect.try({
                  try: () => JSON.parse(body),
                  catch: (cause) =>
                    new LanWorkPairingMalformedError({
                      detail: `invalid LAN Work pairing JSON: ${String(cause)}`
                    })
                })
                const input = yield* Schema.decodeUnknownEffect(LanWorkPairRequestInput)(unknown).pipe(
                  Effect.mapError(
                    (cause) =>
                      new LanWorkPairingMalformedError({
                        detail: `invalid LAN Work pairing object: ${String(cause)}`
                      })
                  )
                )
                return yield* decodeLanWorkPairRequest(input)
              }
              if (mediaType === "application/x-www-form-urlencoded") {
                const form = new URLSearchParams(body)
                const values = form.getAll("pairingCode")
                if (values.length !== 1) {
                  return yield* new LanWorkPairingMalformedError({
                    detail: "LAN Work pairing request requires one pairingCode"
                  })
                }
                const input = yield* Schema.decodeUnknownEffect(LanWorkPairRequestInput)({ pairingCode: values[0] })
                  .pipe(
                    Effect.mapError(
                      (cause) =>
                        new LanWorkPairingMalformedError({
                          detail: `invalid LAN Work pairing object: ${String(cause)}`
                        })
                    )
                  )
                return yield* decodeLanWorkPairRequest(input)
              }
              return yield* new LanWorkPairingMalformedError({
                detail: "LAN Work pairing content type is unsupported"
              })
            })
            const pairFailure = (error: LanPairError): void => {
              const mapped = apiError(error)
              const acceptsHtml = (header(request, "accept") ?? "").includes("text/html")
              if (acceptsHtml) {
                response.writeHead(mapped.status, {
                  "cache-control": "no-store",
                  "content-type": "text/html; charset=utf-8",
                  ...lanHtmlSecurityHeaders
                })
                response.end(lanPairPage(lanPairErrorMessage(error), fontPreload))
              } else {
                json(response, mapped.status, mapped.body)
              }
            }
            if (request.method === "GET" && url.pathname === "/pair") {
              if (origin !== undefined && origin !== expectedOrigin()) {
                pairFailure(new LanWorkOriginRejectedError({ detail: "LAN Work requires the exact browser origin" }))
                return
              }
              if (url.search !== "") {
                pairFailure(new LanWorkPairingMalformedError({ detail: "LAN Work pairing URL must be plain /pair" }))
                return
              }
              const session = await runRequest(Effect.result(authorizeLanSession))
              if (Result.isSuccess(session)) {
                response.writeHead(303, { location: "/" })
                response.end()
              } else {
                response.writeHead(200, {
                  "cache-control": "no-store",
                  "content-type": "text/html; charset=utf-8",
                  ...lanHtmlSecurityHeaders
                })
                response.end(lanPairPage(undefined, fontPreload))
              }
              return
            }
            if (request.method === "POST" && url.pathname === "/pair") {
              const result = await runRequest(
                Effect.result(
                  Effect.gen(function*() {
                    yield* requireLanOrigin(true)
                    if (url.search !== "") {
                      return yield* new LanWorkPairingMalformedError({
                        detail: "LAN Work pairing URL must be plain /pair"
                      })
                    }
                    const requestBody = yield* readPairRequest()
                    return yield* pairing.consume(requestBody.pairingCode)
                  })
                )
              )
              if (Result.isFailure(result)) {
                pairFailure(result.failure)
              } else {
                response.writeHead(303, {
                  "cache-control": "no-store",
                  location: "/",
                  "set-cookie": lanWorkSessionCookie(result.success)
                })
                response.end()
              }
              return
            }
            if (request.method === "GET" && url.pathname === "/") {
              const selection = await runRequest(Effect.result(lanWorkSelectionFromUrl(url)))
              if (Result.isFailure(selection)) {
                const mapped = apiError(selection.failure)
                json(response, mapped.status, mapped.body)
                return
              }
              const result = await runRequest(
                Effect.result(
                  requireLanOrigin(false).pipe(
                    Effect.andThen(authorizeLanSession),
                    Effect.andThen(work.snapshots(now()))
                  )
                )
              )
              if (Result.isSuccess(result)) {
                response.writeHead(200, {
                  "cache-control": "no-store",
                  "content-type": "text/html; charset=utf-8",
                  ...lanHtmlSecurityHeaders
                })
                response.end(lanWorkPage(result.success, selection.success, fontPreload))
              } else if (
                result.failure._tag === "LanWorkSessionRequiredError" ||
                result.failure._tag === "LanWorkSessionRejectedError"
              ) {
                response.writeHead(303, { location: "/pair" })
                response.end()
              } else {
                const mapped = apiError(result.failure)
                json(response, mapped.status, mapped.body)
              }
              return
            }
            if (request.method === "GET" && url.pathname === workSnapshotPath) {
              await respond(
                response,
                requireLanOrigin(true).pipe(
                  Effect.andThen(authorizeLanSession),
                  Effect.andThen(work.snapshots(now()))
                ),
                200,
                { "cache-control": "no-store" }
              )
              return
            }
            json(response, 404, { error: "not_found" })
            return
          }
          // Apps reach the hub on its loopback listener only, with their own token, never a browser session.
          if (
            await handleAppServicesRoute<HttpClient.HttpClient | Tailscale | Digest.Digest | SecureRandom.SecureRandom>(
              request,
              response,
              url,
              {
                listener: mode,
                registry: appRegistry,
                grants: appGrants,
                tokens: appTokens,
                host: {
                  host: config.host,
                  isHub,
                  hosts: config.machines.map(({ host }) => host)
                },
                // The same fleet reads the Connect page makes: every peer's on the hub, this host's elsewhere.
                fleetRead: (fleetRead) =>
                  answerFleetRead({
                    limits: isHub ? hubLimits(localLimits, fleetLimitsPeers(config)) : fleetLimits(localLimits, []),
                    usage: (query) =>
                      isHub
                        ? hubUsage(query, localUsage(query), fleetUsagePeers(config))
                        : fleetUsage(query, localUsage(query), [])
                  }, fleetRead),
                submitJob: (payload, caller) =>
                  Schema.decodeUnknownEffect(JobPayload)(payload).pipe(
                    Effect.mapError(() => new AppServiceRefused({ code: "rejected" })),
                    Effect.flatMap((decoded) =>
                      service.submit({ payload: decoded }, caller.login, caller.provenance).pipe(
                        Effect.tap((record) => record.status === "queued" ? enqueueJob(record.id) : Effect.void),
                        Effect.map((record) => ({ jobId: record.id, status: record.status })),
                        Effect.mapError((error) =>
                          new AppServiceRefused({
                            code: error._tag === "FleetValidationError" ? "rejected" : "unavailable"
                          })
                        )
                      )
                    )
                  ),
                relayPost: () => Effect.fail(new AppServiceRefused({ code: "unavailable" })),
                readJson: (schema) => readJson(request, schema),
                runtime: httpRuntime
              }
            )
          ) {
            return
          }

          const authorized = mode === "approval"
            ? tailnetActor(request, config, config.approvalNodes)
            : mode === "tailnet" || mode === "serve"
            ? tailnetActor(request, config, null)
            : actor(request, config, true)
          const loopbackAuthorized = authorizeLoopback({
            login: header(request, "tailscale-user-login"),
            remoteAddress: request.socket.remoteAddress
          })
          const workPeerAuthorized = authorizeLoopbackPeer({
            login: header(request, "tailscale-user-login"),
            remoteAddress: request.socket.remoteAddress
          })

          // Module routes and proxied app requests authorize their caller the same way.
          const moduleAuthorize = mode === "approval" || mode === "tailnet" || mode === "serve"
            ? tailnetIdentity(request, config, mode === "approval" ? config.approvalNodes : null).pipe(
              Effect.map((identity) => moduleCallerFor(config, identity))
            )
            : authorized.pipe(Effect.map((login) => {
              // A direct loopback viewer is on this machine; a proxied one may not be.
              const provenance = submissionProvenance(mode, request)
              const sameNode = provenance === "verified_local_listener"
              return { login, sameNode, owner: sameNode, provenance }
            }))

          // Logging in and out: `/v1/session` opens and ends browser sessions and decides nothing else.
          if (url.pathname === "/v1/session" || url.pathname.startsWith("/v1/session/")) {
            const answered = await runRequest(sessionRoute({ config, sessions: personSessions, localLogin }, {
              listener: mode,
              method: request.method ?? "GET",
              pathname: url.pathname,
              cookieToken: readCookie(header(request, "cookie"), sessionCookieOn(mode)),
              csrf: header(request, csrfHeader),
              cli: cliToken !== null && presentsCliToken(header(request, cliTokenHeader), cliToken),
              origin: header(request, "origin"),
              headerLogin: header(request, "tailscale-user-login"),
              sameOrigin: sameOrigin(request, expectedOrigin()),
              identity: tailnetIdentity(request, config, null),
              body: readJson(request, Schema.Unknown)
            }))
            if (answered !== null) {
              json(
                response,
                answered.status,
                answered.body,
                answered.setCookie === undefined ? {} : { "set-cookie": answered.setCookie }
              )
              return
            }
          }

          const moduleUrl = sandboxesModuleUrl(request.method ?? "GET", url) ?? url
          if (moduleUrl.pathname === "/v1/modules" || moduleUrl.pathname.startsWith("/v1/modules/")) {
            const result = await runRequest(
              ModuleServer.dispatchModuleRoute({
                method: request.method ?? "GET",
                url: moduleUrl,
                listener: mode,
                authorize: moduleAuthorize,
                sameOrigin: sameOrigin(request, expectedOrigin()),
                readJson: () => readJson(request, Schema.Json)
              }).pipe(Effect.provideService(ModuleServer.ModuleRegistry, registry), Effect.result)
            )
            if (Result.isFailure(result)) {
              const mapped = apiError(result.failure)
              json(response, mapped.status, mapped.body)
            } else if (result.success === null) {
              json(response, 404, { error: "not_found" })
            } else {
              json(response, result.success.status, result.success.body)
            }
            return
          }

          if (
            listenerServesSuperapp(mode) &&
            await handleAppsRoute<
              ApiError,
              HttpClient.HttpClient | Tailscale | Digest.Digest | SecureRandom.SecureRandom
            >(request, response, url, {
              listener: mode,
              registry: appRegistry,
              grants: appGrants,
              authorize: moduleAuthorize,
              sameOrigin: sameOrigin(request, expectedOrigin()),
              cliRestart: { token: cliToken, restart: (id) => appSupervisor.restart(id) },
              refuse: (target, error) => {
                const mapped = apiError(error)
                json(target, mapped.status, mapped.body)
              },
              runtime: httpRuntime
            })
          ) {
            return
          }

          if (
            listenerServesSuperapp(mode) &&
            relayMount !== null &&
            await handleRelayRoute<ApiError, HttpClient.HttpClient | Tailscale>(request, response, url, {
              host: config.host,
              mount: relayMount,
              authorize: authorized,
              // A decision is an approval: only an approval node decides. Loopback is the hub's own agents, so
              // the local listener refuses every decision.
              authorizeDecision: mode === "local"
                ? Effect.fail(new FleetAuthorizationError({ actor: "local" }))
                : tailnetActor(request, config, config.approvalNodes),
              sameOrigin: sameOrigin(request, expectedOrigin()),
              readJson: (schema) => readJson(request, schema),
              refuse: (target, error) => {
                const mapped = apiError(error)
                json(target, mapped.status, mapped.body)
              },
              runtime: httpRuntime
            })
          ) {
            return
          }

          const approvalSurface = mode === "approval" || mode === "serve"
          const dashboard = Effect.fn("HostHttp.dashboard")(function*(request: IncomingMessage, viewer: string) {
            const observedAt = now()
            // Only listeners that serve the super-app show apps, each as this listener may open it.
            const apps = listenerServesSuperapp(mode)
              ? (yield* appRegistry.apps).map(stateOn(mode))
              : []
            const resolvedLocalPage = approvalSurface
              ? yield* service.pendingApprovalPage(null)
              : { records: [], nextCursor: null }
            if (approvalSurface) {
              yield* issueApprovalProofs(resolvedLocalPage.records, request)
            }
            const state = yield* Effect.all({
              history: dashboardHistory(service, null),
              status: service.status()
            })
            let directory: ApprovalDirectory | null = null
            let pendingApprovals: DashboardSnapshot["pendingApprovals"] = {
              local: approvalSurface
                ? resolvedLocalPage.records.map(sanitizeJobRecord)
                : state.history.records.filter(
                  (record) => record.status === "pending_approval"
                ),
              remote: [],
              failures: [],
              nextCursors: approvalSurface && resolvedLocalPage.nextCursor !== null
                ? [{ host: config.host, cursor: resolvedLocalPage.nextCursor }]
                : []
            }
            if (approvalSurface) {
              const currentUrl = mode === "serve"
                ? config.approvalHub.url
                : `http://${expectedHost}/`
              const peersResult = yield* Effect.result(fleetPeers(config))
              directory = Result.isSuccess(peersResult)
                ? {
                  currentUrl,
                  links: peersResult.success.map((peer) => ({
                    host: peer.host,
                    online: peer.online,
                    url: peer.urls === null ? null : peer.urls.approvalUrl
                  })),
                  error: null
                }
                : {
                  currentUrl,
                  links: [],
                  error: peersResult.failure.detail
                }
              if (Result.isSuccess(peersResult)) {
                const aggregated = yield* aggregatePeerPending(
                  peersResult.success
                )
                pendingApprovals = {
                  local: resolvedLocalPage.records.map(sanitizeJobRecord),
                  ...aggregated,
                  nextCursors: resolvedLocalPage.nextCursor === null
                    ? aggregated.nextCursors
                    : [
                      { host: config.host, cursor: resolvedLocalPage.nextCursor },
                      ...aggregated.nextCursors
                    ]
                }
              } else {
                pendingApprovals = {
                  local: resolvedLocalPage.records.map(sanitizeJobRecord),
                  remote: [],
                  nextCursors: resolvedLocalPage.nextCursor === null
                    ? []
                    : [{ host: config.host, cursor: resolvedLocalPage.nextCursor }],
                  failures: config.machines
                    .filter(
                      ({ host }) => host.toLowerCase() !== config.host.toLowerCase()
                    )
                    .map(
                      ({ host }): PendingApprovalFailure => ({
                        host,
                        reason: "unavailable"
                      })
                    )
                }
              }
            }
            return yield* budgetDashboardSnapshot(
              {
                host: config.host,
                observedAt,
                approvalsEnabled: approvalSurface,
                approvalApp: {
                  canonical: mode === "serve",
                  canonicalUrl: config.approvalHub.url,
                  pushEnabled: mode === "serve",
                  superapp: listenerServesSuperapp(mode),
                  fleet: config.crossHost,
                  workEnabled: listenerServesWork(mode, config.crossHost),
                  sandboxesEnabled: sandboxesListedOn(mode) && servesSandboxes({
                    host: config.host,
                    isHub,
                    sandboxesHost: options.sandboxesHost ?? null,
                    pool: options.sandboxPool ?? null
                  })
                },
                apps: { viewer, states: apps },
                work: null,
                status: state.status,
                records: state.history.records,
                historyNextCursor: state.history.nextCursor,
                directory,
                pendingApprovals
              } satisfies DashboardSnapshot
            )
          })

          if (request.method === "GET" && url.pathname === "/v1/dashboard") {
            const result = await runRequest(
              Effect.result(Effect.flatMap(authorized, (viewer) => dashboard(request, viewer)))
            )
            if (Result.isFailure(result)) {
              discardApprovalProofMutation(request)
              const mapped = apiError(result.failure)
              json(response, mapped.status, mapped.body)
            } else {
              json(
                response,
                200,
                result.success,
                approvalProofHeaders(
                  request,
                  result.success.pendingApprovals.local,
                  mode === "serve",
                  now()
                )
              )
            }
            return
          }

          if (
            approvalSurface &&
            request.method === "GET" &&
            url.pathname === "/v1/dashboard-history"
          ) {
            const effect = Effect.gen(function*() {
              yield* authorized
              const cursor = yield* decodePendingApprovalCursor(url)
              return yield* dashboardHistory(service, cursor)
            })
            await respond(response, effect)
            return
          }

          if (
            approvalSurface &&
            request.method === "GET" &&
            url.pathname === "/v1/pending-approval"
          ) {
            const effect = Effect.gen(function*() {
              yield* authorized
              const target = yield* Schema.decodeUnknownEffect(
                ApprovalNotificationCandidate
              )({
                host: url.searchParams.get("host"),
                jobId: url.searchParams.get("jobId")
              }).pipe(
                Effect.mapError(
                  () =>
                    new FleetValidationError({
                      detail: "pending approval target requires valid host and jobId"
                    })
                )
              )
              return yield* resolvePendingApprovalTarget(
                config,
                service,
                target,
                issueApprovalProofs,
                request
              )
            })
            const result = await runRequest(Effect.result(effect))
            if (Result.isFailure(result)) {
              discardApprovalProofMutation(request)
              const mapped = apiError(result.failure)
              json(response, mapped.status, mapped.body)
            } else {
              const records = result.success._tag === "local" ? [result.success.record] : []
              json(
                response,
                200,
                result.success,
                approvalProofHeaders(request, records, mode === "serve", now())
              )
            }
            return
          }

          const servesWork = listenerServesWork(mode, config.crossHost)
          if (
            (mode === "serve" || (mode === "local" && !config.crossHost)) &&
            request.method === "GET" &&
            url.pathname === "/v1/work/recovery-context"
          ) {
            const authorization = mode === "serve" ? authorized : loopbackAuthorized
            const inspection = Effect.gen(function*() {
              yield* authorization
              const goalId = url.searchParams.get("goalId")
              if (goalId === null) {
                return yield* new FleetValidationError({
                  detail: "missing Work goal ID"
                })
              }
              return yield* work.recoveryContext(goalId)
            })
            await respond(response, inspection, 200, {
              "cache-control": "no-store"
            })
            return
          }
          if (
            (mode === "serve" || (mode === "local" && !config.crossHost)) &&
            request.method === "GET" &&
            url.pathname === "/v1/work/recovery-preflight"
          ) {
            const authorization = mode === "serve" ? authorized : loopbackAuthorized
            const inspection = Effect.gen(function*() {
              yield* authorization
              const encoded = url.searchParams.get("target")
              if (encoded === null) {
                return yield* new FleetValidationError({
                  detail: "missing Work recovery target"
                })
              }
              const target = yield* Schema.decodeEffect(Schema.fromJsonString(WorkRecoveryTarget), {
                onExcessProperty: "error"
              })(encoded).pipe(
                Effect.mapError(
                  () =>
                    new FleetValidationError({
                      detail: "invalid Work recovery target"
                    })
                )
              )
              return yield* work.recoveryPreflight(target)
            })
            await respond(response, inspection, 200, {
              "cache-control": "no-store"
            })
            return
          }
          if (
            (mode === "serve" || (mode === "local" && !config.crossHost)) &&
            request.method === "GET" &&
            url.pathname === "/v1/work/admission-preflight"
          ) {
            const authorization = mode === "serve" ? authorized : loopbackAuthorized
            const inspection = Effect.gen(function*() {
              yield* authorization
              const encoded = url.searchParams.get("target")
              if (encoded === null) {
                return yield* new FleetValidationError({ detail: "missing Work admission target" })
              }
              const target = yield* Schema.decodeEffect(Schema.fromJsonString(WorkAdmissionTarget), {
                onExcessProperty: "error"
              })(encoded).pipe(
                Effect.mapError(() => new FleetValidationError({ detail: "invalid Work admission target" }))
              )
              return yield* work.admissionPreflight(target)
            })
            await respond(response, inspection, 200, { "cache-control": "no-store" })
            return
          }
          if (
            (mode === "serve" || (mode === "local" && !config.crossHost)) &&
            request.method === "GET" &&
            url.pathname === "/v1/work/pull-request-link"
          ) {
            const authorization = mode === "serve" ? authorized : loopbackAuthorized
            const inspection = Effect.gen(function*() {
              yield* authorization
              const identity = yield* Schema.decodeUnknownEffect(WorkPullRequestLinkRequest)({
                repository: url.searchParams.get("repository"),
                pullRequest: Number(url.searchParams.get("pullRequest")),
                goalId: url.searchParams.get("goalId"),
                laneId: url.searchParams.get("laneId")
              }).pipe(Effect.mapError(() => new FleetValidationError({ detail: "invalid PR Work link identity" })))
              const link = yield* work.inspectPullRequest(identity)
              return {
                repository: identity.repository,
                pullRequest: identity.pullRequest,
                goalId: link.goal.id,
                goalEventId: link.goalEventId,
                goalOwner: link.goal.owner,
                lane: link.lane,
                binding: {
                  dispatchRequestId: link.binding.request.dispatchRequestId,
                  worker: link.binding.request.worker
                }
              }
            })
            await respond(response, inspection, 200, { "cache-control": "no-store" })
            return
          }
          if (
            servesWork &&
            request.method === "GET" &&
            url.pathname === workSnapshotPath
          ) {
            const workAuthorization = mode === "work"
              ? Effect.as(workPeerAuthorized, "lan")
              : mode === "local"
              ? loopbackAuthorized
              : authorized
            await respond(response, Effect.andThen(workAuthorization, work.snapshots(now())))
            return
          }

          if (
            servesWork &&
            request.method === "POST" &&
            url.pathname === workPullRequestAttachPath
          ) {
            const workAuthorization = mode === "work"
              ? Effect.as(workPeerAuthorized, "lan")
              : mode === "local"
              ? loopbackAuthorized
              : authorized
            const effect = Effect.gen(function*() {
              yield* workAuthorization
              yield* authorizeOriginlessMutation(request)
              const input = yield* readJson(request, WorkPullRequestAttach)
              return yield* work.attachPullRequest(input)
            })
            await respond(response, effect, 201)
            return
          }

          if (
            servesWork &&
            request.method === "POST" &&
            url.pathname === workCheckpointPath
          ) {
            const workAuthorization = mode === "work"
              ? Effect.as(workPeerAuthorized, "lan")
              : mode === "local"
              ? loopbackAuthorized
              : authorized
            const effect = Effect.gen(function*() {
              const approvalPage = mode === "work"
                ? undefined
                : yield* Effect.map(
                  Tailscale,
                  (tailscale) => (host: string) => resolveApprovalPage(config, tailscale, host)
                )
              return yield* recordWorkCheckpointRequest(
                workAuthorization,
                authorizeOriginlessMutation(request).pipe(
                  Effect.andThen(readJson(request, WorkGoalCheckpoint))
                ),
                work,
                approvalPage
              )
            })
            await respond(response, effect, 201)
            return
          }

          if (
            mode === "serve" &&
            request.method === "GET" &&
            url.pathname === "/v1/push/config"
          ) {
            await respond(
              response,
              Effect.andThen(
                authorized,
                Effect.succeed({
                  canonicalUrl: config.approvalHub.url,
                  enabled: vapidKeys !== null,
                  publicKey: vapidKeys?.publicKey ?? null
                })
              )
            )
            return
          }

          if (
            mode === "serve" &&
            request.method === "GET" &&
            url.pathname === "/v1/push/subscriptions"
          ) {
            const effect = Effect.gen(function*() {
              const who = yield* authorized
              const removal = yield* Schema.decodeUnknownEffect(
                PushSubscriptionRemoval
              )({ endpoint: url.searchParams.get("endpoint") }).pipe(
                Effect.mapError(
                  (cause) =>
                    new FleetValidationError({
                      detail: `invalid subscription endpoint: ${String(cause)}`
                    })
                )
              )
              return {
                subscribed: yield* approvalStore.hasSubscription(
                  removal.endpoint,
                  who
                )
              }
            })
            await respond(response, effect)
            return
          }

          if (mode === "serve" && url.pathname === "/v1/push/blocked-settings") {
            if (request.method === "GET") {
              await respond(
                response,
                Effect.gen(function*() {
                  const who = yield* authorized
                  return yield* blockedPushStore.settings(who).pipe(
                    Effect.mapError(() => new Unavailable({ operation: "push.settings" }))
                  )
                }),
                200,
                { "cache-control": "no-store" }
              )
              return
            }
            if (request.method === "PATCH") {
              await respond(
                response,
                Effect.gen(function*() {
                  const who = yield* authorized
                  yield* sameOrigin(request, expectedOrigin())
                  const mutation = yield* readJson(request, BlockedPushMutation)
                  return yield* blockedPushStore.mutateSettings(who, mutation).pipe(
                    Effect.mapError(() => new Unavailable({ operation: "push.settings" }))
                  )
                })
              )
              return
            }
          }
          if (mode === "serve" && request.method === "POST" && url.pathname === "/v1/push/stage-heartbeat") {
            await respond(
              response,
              Effect.gen(function*() {
                const who = yield* authorized
                yield* sameOrigin(request, expectedOrigin())
                const heartbeat = yield* readJson(request, StageHeartbeat)
                yield* blockedPushStore.heartbeat(who, heartbeat).pipe(
                  Effect.mapError(() => new Unavailable({ operation: "push.heartbeat" }))
                )
                return { accepted: true }
              })
            )
            return
          }

          if (
            mode === "serve" &&
            request.method === "POST" &&
            url.pathname === "/v1/push/subscriptions"
          ) {
            const effect = Effect.gen(function*() {
              const who = yield* authorized
              yield* sameOrigin(request, expectedOrigin())
              const subscription = yield* readJson(
                request,
                PushSubscriptionRecord
              )
              yield* validatePushEndpoint(
                subscription.endpoint,
                config.pushAllowedOrigins
              )
              yield* approvalStore.putSubscription(subscription, who)
              return { subscribed: true }
            })
            await respond(response, effect, 201)
            return
          }

          if (
            mode === "serve" &&
            request.method === "DELETE" &&
            url.pathname === "/v1/push/subscriptions"
          ) {
            const effect = Effect.gen(function*() {
              const who = yield* authorized
              yield* sameOrigin(request, expectedOrigin())
              const removal = yield* readJson(request, PushSubscriptionRemoval)
              yield* approvalStore.deleteOwnedSubscription(
                removal.endpoint,
                who
              )
              return { subscribed: false }
            })
            await respond(response, effect)
            return
          }

          if (
            approvalSurface &&
            request.method === "GET" &&
            url.pathname === "/v1/dashboard-pending"
          ) {
            const effect = Effect.gen(function*() {
              yield* authorized
              const continuation = yield* decodePendingApprovalContinuation(url)
              return yield* dashboardPendingPage(
                config,
                service,
                continuation,
                issueApprovalProofs,
                request
              )
            })
            const result = await runRequest(Effect.result(effect))
            if (Result.isFailure(result)) {
              discardApprovalProofMutation(request)
              const mapped = apiError(result.failure)
              json(response, mapped.status, mapped.body)
            } else {
              json(
                response,
                200,
                result.success,
                approvalProofHeaders(request, result.success.local, mode === "serve", now())
              )
            }
            return
          }

          if (
            mode === "tailnet" &&
            request.method === "GET" &&
            url.pathname === "/v1/pending-approvals"
          ) {
            const effect = Effect.gen(function*() {
              yield* authorized
              const cursor = yield* decodePendingApprovalCursor(url)
              return yield* localPendingSummary(config.host, service, cursor)
            })
            await respond(
              response,
              effect
            )
            return
          }

          if (
            mode === "tailnet" &&
            request.method === "GET" &&
            url.pathname === "/v1/connect/terminal/capabilities"
          ) {
            await respond(
              response,
              Effect.gen(function*() {
                yield* authorizeOriginlessMutation(request)
                yield* tailnetActor(request, config, [config.approvalHub.nodeId])
                return TerminalCapabilities.make({ takeover: true })
              })
            )
            return
          }

          if (
            mode === "tailnet" &&
            request.method === "GET" &&
            url.pathname === "/v1/connect/agents/local"
          ) {
            await respond(
              response,
              Effect.andThen(
                tailnetActor(request, config, [config.approvalHub.nodeId]),
                localConnectAgents(
                  config,
                  service,
                  activityStore,
                  relationshipStore,
                  now(),
                  hueEnrichment
                ).pipe(
                  Effect.provideService(Digest.Digest, digestService)
                )
              )
            )
            return
          }

          // The hub's own question to a peer: only the approval hub's node may ask.
          if (
            mode === "tailnet" &&
            request.method === "GET" &&
            url.pathname === "/v1/connect/limits/local"
          ) {
            await respond(
              response,
              Effect.andThen(tailnetActor(request, config, [config.approvalHub.nodeId]), localLimits)
            )
            return
          }

          // The hub's usage question to a peer, for one range and zone: only the approval hub's node may ask.
          if (
            mode === "tailnet" &&
            request.method === "GET" &&
            url.pathname === "/v1/connect/usage/local"
          ) {
            await respond(
              response,
              Effect.andThen(
                tailnetActor(request, config, [config.approvalHub.nodeId]),
                Effect.flatMap(decodeUsageQuery(url), localUsage)
              )
            )
            return
          }

          if (request.method === "GET" && url.pathname === "/v1/host/resources") {
            await respond(response, Effect.andThen(authorized, localResources.read), 200, {
              "cache-control": "no-store"
            })
            return
          }

          // The Usage tab: on the hub every peer's read for the range and zone, anywhere else just this host's.
          if (request.method === "GET" && url.pathname === "/v1/connect/usage") {
            await respond(
              response,
              Effect.andThen(
                authorized,
                Effect.flatMap(decodeUsageQuery(url), (query) =>
                  aggregatesFleet
                    ? hubUsage(query, localUsage(query), fleetUsagePeers(config))
                    : fleetUsage(query, localUsage(query), []))
              )
            )
            return
          }

          // Every listener that serves a dashboard serves its limits: on the hub every peer's read,
          // anywhere else just this host's.
          if (request.method === "GET" && url.pathname === "/v1/connect/limits") {
            await respond(
              response,
              Effect.andThen(
                authorized,
                aggregatesFleet ? hubLimits(localLimits, fleetLimitsPeers(config)) : fleetLimits(localLimits, [])
              )
            )
            return
          }

          if (
            listenerServesSuperapp(mode) &&
            request.method === "GET" &&
            url.pathname === "/v1/connect/agents"
          ) {
            await respond(
              response,
              Effect.andThen(
                authorized,
                Effect.gen(function*() {
                  const cursor = yield* decodeConnectAgentCursor(url)
                  const observedAt = now()
                  const peers = aggregatesFleet ? yield* fleetPeers(config) : []
                  const directory = yield* fleetConnectAgents(
                    localConnectAgents(
                      config,
                      service,
                      activityStore,
                      relationshipStore,
                      observedAt,
                      hueEnrichment
                    ).pipe(
                      Effect.provideService(Digest.Digest, digestService)
                    ),
                    peers.map(connectPeerTarget),
                    { store: archiveStore, observedAt, posts: postStore }
                  )
                  return yield* pageFleetConnectAgents(
                    {
                      ...directory,
                      hosts: aggregatesFleet ? config.machines.slice(0, 256).map(({ host }) => host) : [config.host]
                    },
                    cursor
                  )
                })
              )
            )
            return
          }

          const resolveReporter = Effect.fn("Connect.resolveReporter")(function*() {
            if (header(request, "origin") !== undefined) {
              yield* sameOrigin(request, expectedOrigin()).pipe(Effect.mapError(() => new Denied()))
            }
            const address = request.socket.remoteAddress
            if (address === undefined) return yield* new Denied()
            const tailscale = yield* Tailscale
            const identity = yield* tailscale.whois(address).pipe(
              Effect.mapError(() => new Unavailable({ operation: "posts.whois" }))
            )
            yield* authorizeWhois(identity, config.allowedUsers, null).pipe(Effect.mapError(() => new Denied()))
            const machine = config.machines.find(({ nodeId }) => nodeId === identity.Node.StableID)
            if (machine === undefined) return yield* new Denied()
            return Effect.fn("Connect.bindReporter")(function*(agentId: string) {
              const observedAt = now()
              const inventory = yield* (machine.host.toLowerCase() === config.host.toLowerCase()
                ? localConnectAgents(config, service, activityStore, relationshipStore, observedAt, hueEnrichment).pipe(
                  Effect.provideService(Digest.Digest, digestService)
                )
                : Effect.gen(function*() {
                  const peers = yield* fleetPeers(config)
                  const peer = peers.find(({ host }) => host.toLowerCase() === machine.host.toLowerCase())
                  if (peer === undefined) return yield* new Unavailable({ operation: "posts.peer" })
                  return yield* fetchPeerConnectAgents(connectPeerTarget(peer), { timeout: "reporter" })
                })).pipe(
                  Effect.mapError((error) =>
                    error._tag === "ConnectPeerError" && Schema.is(ConnectStoreBusyError)(error.cause)
                      ? error.cause
                      : new Unavailable({ operation: "posts.inventory" })
                  )
                )
              if (inventory.complete !== true) return yield* new Unavailable({ operation: "posts.inventory" })
              if (!inventory.agents.some((agent) => agent.id === agentId)) {
                return yield* new UnboundAgent({ agentId })
              }
              return { host: machine.host, agentId, observedAt }
            })
          })

          if (url.pathname === "/v1/connect/me") {
            if (mode !== "serve") {
              json(response, 403, { error: "Denied" })
              return
            }
            if (request.method === "POST") {
              await respond(
                response,
                Effect.gen(function*() {
                  const bindReporter = yield* resolveReporter()
                  const agentId = yield* Schema.decodeUnknownEffect(ConnectAgent.fields.id)(
                    header(request, "x-herdr-agent-id")
                  ).pipe(
                    Effect.mapError(() => new UnboundAgent({ agentId: "current-pane" }))
                  )
                  const target = yield* bindReporter(agentId)
                  const input = yield* readJson(request, Schema.Unknown).pipe(
                    Effect.mapError((error) => new InvalidReport({ detail: error.detail }))
                  )
                  const body = yield* decodeRelaySelfBody(input)
                  return yield* postStore.selfUpdate(target.host, target.agentId, body, target.observedAt)
                })
              )
              return
            }
          }

          if (url.pathname === "/v1/connect/posts") {
            if (mode !== "serve" && !postsRead) {
              json(response, 403, { error: "Denied" })
              return
            }
            if (request.method === "POST") {
              await respond(
                response,
                Effect.gen(function*() {
                  const bindReporter = yield* resolveReporter()
                  const input = yield* readJson(request, Schema.Unknown).pipe(
                    Effect.mapError((error) => new InvalidReport({ detail: error.detail }))
                  )
                  const body = yield* decodeRelayPostRequest(input)
                  const target = yield* bindReporter(body.agentId)
                  return yield* postStore.post(target.host, target.agentId, body, target.observedAt)
                })
              )
              return
            }
            if (request.method === "GET") {
              await respond(
                response,
                Effect.gen(function*() {
                  yield* authorized
                  const target = yield* Schema.decodeUnknownEffect(Schema.Struct({
                    host: ConnectPost.fields.host,
                    agentId: ConnectPost.fields.agentId
                  }))({ host: url.searchParams.get("host"), agentId: url.searchParams.get("agentId") }).pipe(
                    Effect.mapError(() => new InvalidReport({ detail: "host and agentId required" }))
                  )
                  const rawCursor = url.searchParams.get("cursor")
                  const cursor = rawCursor === null ?
                    null :
                    yield* Schema.decodeUnknownEffect(Schema.NumberFromString)(rawCursor).pipe(
                      Effect.flatMap((sequence) => Schema.decodeUnknownEffect(ConnectPostCursor)({ sequence })),
                      Effect.mapError(() => new InvalidReport({ detail: "invalid post cursor" }))
                    )
                  return yield* postStore.page(target.host, target.agentId, cursor, now())
                })
              )
              return
            }
          }

          if (listenerServesSuperapp(mode) && request.method === "GET" && url.pathname === "/v1/connect/archive") {
            await respond(
              response,
              Effect.andThen(
                authorized,
                Effect.gen(function*() {
                  const cursor = yield* decodeConnectArchiveCursor(url)
                  return yield* archiveStore.page(cursor).pipe(
                    Effect.mapError((cause) =>
                      new FleetOperationError({
                        operation: "connect.archive",
                        detail: "could not read agent archive",
                        cause
                      })
                    )
                  )
                })
              )
            )
            return
          }

          if (
            !approvalSurface &&
            request.method === "GET" &&
            url.pathname === "/v1/status"
          ) {
            await respond(response, Effect.andThen(authorized, service.status()))
            return
          }
          if (
            !approvalSurface &&
            request.method === "GET" &&
            url.pathname === "/v1/history"
          ) {
            const rawLimit = Number(url.searchParams.get("limit") ?? "50")
            const limit = Number.isInteger(rawLimit)
              ? Math.min(Math.max(rawLimit, 1), 500)
              : 50
            const effect = Effect.gen(function*() {
              yield* authorized
              const cursor = yield* decodePendingApprovalCursor(url)
              return yield* service.historyPage(cursor, limit)
            })
            await respond(response, effect)
            return
          }
          const jobMatch = /^\/v1\/jobs\/([^/]+)$/.exec(url.pathname)
          const jobIdSegment = jobMatch?.[1]
          if (
            !approvalSurface &&
            request.method === "GET" &&
            jobIdSegment !== undefined
          ) {
            await respond(
              response,
              Effect.gen(function*() {
                yield* authorized
                const jobId = yield* decodeJobPathSegment(jobIdSegment)
                return yield* service.get(jobId)
              })
            )
            return
          }
          if (
            !approvalSurface &&
            request.method === "POST" &&
            url.pathname === "/v1/jobs"
          ) {
            const effect = Effect.gen(function*() {
              const who = yield* authorized
              yield* authorizeOriginlessMutation(request)
              const input = yield* readJson(request, JobRequest)
              const record = yield* service.submit(input, who, submissionProvenance(mode, request))
              if (record.status === "queued") yield* enqueueJob(record.id)
              return record
            })
            await respond(response, effect, 202)
            return
          }
          const approvalMatch = /^\/v1\/jobs\/([^/]+)\/(approve|reject)$/.exec(
            url.pathname
          )
          const approvalJobId = approvalMatch?.[1]
          const decision = approvalMatch?.[2]
          if (
            approvalSurface &&
            request.method === "POST" &&
            approvalJobId !== undefined &&
            (decision === "approve" || decision === "reject")
          ) {
            let proofSession: ApprovalProofSession | undefined
            const effect = Effect.gen(function*() {
              // A decision needs an approval node on the hub's listener too: fleet hosts run agents under the
              // same login, and a script can read the proof and set any Origin, so the login alone is no person.
              const who = yield* tailnetActor(request, config, config.approvalNodes)
              yield* sameOrigin(request, expectedOrigin())
              const jobId = yield* decodeJobPathSegment(approvalJobId)
              const submittedApproval = yield* readApproval(request)
              let approval: Approval
              let proofSessionToken: string | undefined
              if (submittedApproval === null) {
                const proof = yield* approvalFromProof(
                  service,
                  approvalProofSessions,
                  request,
                  jobId,
                  now
                )
                approval = proof.approval
                proofSession = proof.lockHeld ? proof.session : undefined
                proofSessionToken = proof.sessionToken
              } else {
                approval = submittedApproval
              }
              const record = decision === "approve"
                ? yield* service.approve(jobId, approval, who)
                : yield* service.reject(jobId, approval, who)
              if (proofSessionToken !== undefined) {
                const proofSession = approvalProofSessions.get(proofSessionToken)
                if (proofSession !== undefined) {
                  deleteApprovalProof(proofSession, jobId)
                }
              }
              if (record.status === "queued") yield* enqueueJob(record.id)
              return sanitizeJobRecord(record)
            }).pipe(
              Effect.ensuring(
                Effect.sync(() => {
                  if (proofSession !== undefined) {
                    proofSession.locked = false
                    httpRuntime.runSync(proofSession.lock.release(1))
                    proofSession = undefined
                  }
                })
              )
            )
            if (
              header(request, "content-type")?.startsWith(
                "application/x-www-form-urlencoded"
              ) === true
            ) {
              const result = await runRequest(Effect.result(effect))
              if (Result.isFailure(result)) {
                const mapped = apiError(result.failure)
                json(response, mapped.status, mapped.body)
              } else {
                response.writeHead(303, { location: "/" })
                response.end()
              }
              return
            }
            await respond(response, effect)
            return
          }
          if (request.method === "GET" && url.pathname === "/") {
            const result = await runRequest(
              Effect.result(Effect.flatMap(authorized, (viewer) => dashboard(request, viewer)))
            )
            if (Result.isFailure(result)) {
              discardApprovalProofMutation(request)
              const mapped = apiError(result.failure)
              json(response, mapped.status, mapped.body)
              return
            }
            response.writeHead(200, {
              "cache-control": "no-cache, must-revalidate",
              "content-security-policy": "frame-ancestors 'none'",
              "content-type": "text/html; charset=utf-8",
              "x-frame-options": "DENY",
              ...approvalProofHeaders(
                request,
                result.success.pendingApprovals.local,
                mode === "serve",
                now()
              )
            })
            response.end(dashboardPage(result.success, fontPreload))
            return
          }
          if (
            listenerServesSuperapp(mode) &&
            request.method === "GET" &&
            url.pathname === "/connect/"
          ) {
            const result = await runRequest(Effect.result(authorized))
            if (Result.isFailure(result)) {
              const mapped = apiError(result.failure)
              json(response, mapped.status, mapped.body)
              return
            }
            response.writeHead(200, {
              "cache-control": "no-cache, must-revalidate",
              "content-security-policy": "frame-ancestors 'none'",
              "content-type": "text/html; charset=utf-8",
              "x-frame-options": "DENY"
            })
            response.end(connectPage(fontPreload))
            return
          }
          json(response, 404, { error: "not_found" })
        } catch (error) {
          if (closed || response.destroyed) return
          json(response, 500, { error: "internal", detail: String(error) })
        }
      }
      const server = tls === null
        ? createServer(requestHandler)
        : await httpRuntime.runPromise(
          Effect.try({
            try: () =>
              createSecureServer(
                { cert: tls.certificate, key: tls.privateKey },
                requestHandler
              ),
            catch: (cause) =>
              new FleetOperationError({
                cause,
                detail: "approval TLS certificate or private key is invalid",
                operation: "hostd.approval_tls.create_server"
              })
          })
        )

      server.on("connection", (connection) => {
        activeHttpSockets.add(connection)
        connection.once("close", () => activeHttpSockets.delete(connection))
      })

      server.on("upgrade", async (request, socket, head) => {
        const url = pathOf(request)
        const isServeTerminal = listenerServesSuperapp(mode) && url.pathname === "/v1/connect/session"
        const isTailnetTerminal = mode === "tailnet" && url.pathname === "/v1/connect/terminal"
        if (!isServeTerminal && !isTailnetTerminal) {
          rejectUpgrade(socket, 404)
          return
        }
        if (header(request, "host")?.toLowerCase() !== expectedHost) {
          rejectUpgrade(socket, 403)
          return
        }
        if (!acceptingRequests) {
          rejectUpgrade(socket, 503)
          return
        }
        const access = Effect.gen(function*() {
          if (isServeTerminal && mode === "local") {
            // The loopback is this machine only: an unproxied local request may open this host's
            // terminals, never a peer's. Remote sessions stay on the tailnet listener under WhoIs.
            yield* actor(request, config, true)
            yield* sameOrigin(request, expectedOrigin())
            if (submissionProvenance(mode, request) !== "verified_local_listener") {
              return yield* new FleetAuthorizationError({ actor: "proxied-loopback" })
            }
            const selection = yield* terminalSelectionFromUrl(url)
            if (selection.host.toLowerCase() !== config.host.toLowerCase()) {
              return yield* new FleetAuthorizationError({ actor: selection.host })
            }
            return selection
          } else if (isServeTerminal) {
            yield* tailnetActor(request, config, null)
            yield* sameOrigin(request, expectedOrigin())
          } else {
            // Only the hub's own WebSocket client dials this path, and it sends no Origin. Every
            // browser upgrade carries one, so a page open in a browser on the hub node is refused
            // even though its socket peer is the hub.
            yield* authorizeOriginlessMutation(request)
            yield* tailnetActor(request, config, [config.approvalHub.nodeId])
          }
          return yield* terminalSelectionFromUrl(url)
        })
        const result = await httpRuntime.runPromise(Effect.result(access)).catch(
          () => null
        )
        if (result === null) {
          socket.destroy()
          return
        }
        if (Result.isFailure(result)) {
          rejectUpgrade(socket, 403)
          return
        }
        // A browser's terminal is behind the same front door as the hub's pages; a peer's terminal route
        // admits the hub's own node, as below.
        const admitted = isServeTerminal
          ? await runRequest(Effect.result(gate(gateFacts(request, mode, expectedOrigin()), mode, url.pathname))).catch(
            () => null
          )
          : Result.succeed<GateVerdict>({ _tag: "Pass" })
        // Shutdown aborted the gate, or it died: nothing can answer this socket any more.
        if (admitted === null) {
          socket.destroy()
          return
        }
        if (Result.isFailure(admitted) || admitted.success._tag !== "Pass") {
          rejectUpgrade(
            socket,
            Result.isFailure(admitted) ? 503 : admitted.success._tag === "LoginRequired" ? 401 : 403
          )
          return
        }
        if (closed || !acceptingRequests) {
          rejectUpgrade(socket, 503)
          return
        }
        webSocketServer.handleUpgrade(request, socket, head, (webSocket) => {
          watchSocket(webSocket)
          webSockets.add(webSocket)
          webSocket.once("close", () => webSockets.delete(webSocket))
          const task = isTailnetTerminal ||
              result.success.host.toLowerCase() === config.host.toLowerCase()
            ? attachTerminal(webSocket, result.success)
            : proxyTerminal(webSocket, result.success)
          terminalTasks.add(task)
          void task.then(
            () => terminalTasks.delete(task),
            () => {
              terminalTasks.delete(task)
              closeSocket(webSocket, 4503, "terminal unavailable")
            }
          )
        })
      })

      await new Promise<void>((resolve, reject) => {
        server.once("error", reject)
        server.listen(port, address, resolve)
      })
      const decodedAddress = Schema.decodeUnknownResult(TcpAddress)(server.address())
      if (Result.isFailure(decodedAddress)) {
        throw new FleetOperationError({
          cause: decodedAddress.failure,
          detail: "hostd did not receive a TCP address",
          operation: "hostd.listen.address"
        })
      }
      const bound = decodedAddress.success
      if (mode !== "serve") {
        expectedHost = listenerAuthority(
          mode === "lan" && options.lanWork?.host !== undefined
            ? options.lanWork.host
            : bound.address,
          bound.port
        )
      }
      activeServers.add(server)
      return {
        server,
        url: `${tls === null ? "http" : "https"}://${mode === "lan" ? expectedHost : `${bound.address}:${bound.port}`}`
      }
    }

    const tailscaleIp = config.crossHost
      ? await httpRuntime.runPromise(
        Effect.flatMap(Tailscale, (tailscale) => tailscale.ipv4)
      )
      : null
    if (tailscaleIp === "") {
      throw new FleetOperationError({
        cause: tailscaleIp,
        detail: "tailscale ip -4 returned no address",
        operation: "hostd.tailscale.ipv4"
      })
    }

    const recoveredJobIds = await Effect.runPromise(service.recover())
    const local = await listen("127.0.0.1", config.localPort, "local")
    Deferred.doneUnsafe(appHubUrl, Effect.succeed(local.url))
    const lan = options.lanWork === undefined
      ? null
      : await listen(options.lanWork.address, options.lanWork.port, "lan")
    if (tailscaleIp === null) {
      const work = await listen(workBindAddress, config.port, "work")
      for (const jobId of recoveredJobIds) {
        await Effect.runPromise(enqueueJob(jobId))
      }
      lanWorkPairing = options.lanWork === undefined
        ? null
        : await httpRuntime.runPromise(makeLanWorkPairing(now))
      acceptingRequests = true
      return {
        url: local.url,
        tailnetUrl: null,
        approvalUrl: null,
        serveUrl: null,
        workUrl: work.url,
        lanWorkUrl: lan?.url ?? null,
        lanWorkPairingCode: lan === null || lanWorkPairing === null
          ? null
          : lanWorkPairing.pairingCode,
        close: shutdown
      }
    }

    const remote = await listen(tailscaleIp, config.port, "tailnet")
    const approval = isHub
      ? null
      : await listen(tailscaleIp, config.approvalPort, "approval")
    const serve = isHub
      ? await listen(tailscaleIp, config.approvalPort, "serve", tlsCredentials)
      : null
    for (const jobId of recoveredJobIds) {
      await Effect.runPromise(enqueueJob(jobId))
    }
    if (pushSender !== null) {
      await httpRuntime.runPromise(
        Effect.forkIn(
          makePushWorker({
            allowedPushOrigins: config.pushAllowedOrigins,
            allowedUsers: config.allowedUsers,
            loadCandidates: () => notificationCandidates(config, service),
            send: pushSender,
            store: approvalStore
          }),
          workerScope
        )
      )
      await httpRuntime.runPromise(Effect.forkIn(
        makeBlockedPushWorker({
          allowedPushOrigins: config.pushAllowedOrigins,
          allowedUsers: config.allowedUsers,
          store: blockedPushStore,
          subscriptions: approvalStore,
          send: pushSender,
          loadObservations: () =>
            Effect.gen(function*() {
              const observedAt = now()
              const local = yield* Effect.result(
                localConnectAgents(config, service, activityStore, relationshipStore, observedAt, hueEnrichment).pipe(
                  Effect.provideService(Digest.Digest, digestService)
                )
              )
              const peers = yield* Effect.result(fleetPeers(config))
              if (Result.isFailure(peers)) {
                yield* Effect.logWarning("BlockedPushWorker.peer_directory_unavailable", peers.failure)
              }
              const targets = Result.isSuccess(peers)
                ? peers.success.map(connectPeerTarget)
                : config.machines.filter((machine) => machine.host.toLowerCase() !== config.host.toLowerCase())
                  .map((machine) => ({ host: machine.host, online: false, agentsUrl: null, terminalUrl: null }))
              return yield* loadBlockedPushObservations(
                Effect.fromResult(local),
                config.host,
                targets,
                postStore,
                observedAt
              )
            })
        }),
        workerScope
      ))
    }
    lanWorkPairing = options.lanWork === undefined
      ? null
      : await httpRuntime.runPromise(makeLanWorkPairing(now))
    acceptingRequests = true
    return {
      url: local.url,
      tailnetUrl: remote.url,
      approvalUrl: approval?.url ?? serve?.url ?? null,
      serveUrl: serve?.url ?? null,
      workUrl: null,
      lanWorkUrl: lan?.url ?? null,
      lanWorkPairingCode: lan === null || lanWorkPairing === null
        ? null
        : lanWorkPairing.pairingCode,
      close: shutdown
    }
  } catch (error) {
    try {
      await shutdown()
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        "hostd startup and cleanup both failed",
        { cause: cleanupError }
      )
    }
    throw error
  }
}
