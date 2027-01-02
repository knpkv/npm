import * as NodeCrypto from "@effect/platform-node/NodeCrypto"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, describe, it } from "@effect/vitest"
import { AgentContextFingerprint, AgentProviderId } from "@knpkv/ai-runtime"
import * as Context from "effect/Context"
import * as DateTime from "effect/DateTime"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Cookies from "effect/http/Cookies"
import * as FetchHttpClient from "effect/http/FetchHttpClient"
import * as HttpClient from "effect/http/HttpClient"
import * as HttpClientRequest from "effect/http/HttpClientRequest"
import * as HttpClientResponse from "effect/http/HttpClientResponse"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as Predicate from "effect/Predicate"
import * as Redacted from "effect/Redacted"
import * as Ref from "effect/Ref"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as TestClock from "effect/testing/TestClock"
import { createServer } from "node:net"

import {
  AgentModelId,
  DurableAgentProviderId,
  type ReviewAgentProfile,
  ReviewAgentProfileId
} from "../../src/api/agent.js"
import { makeControlCenterApiClient } from "../../src/api/client.js"
import { PairingCode, SessionSummary } from "../../src/api/session.js"
import { PluginHealth } from "../../src/domain/freshness.js"
import {
  EntityId,
  EnvironmentId,
  GovernedActionId,
  JobId,
  PersonId,
  PluginConnectionId,
  ReleaseId,
  RoleAssignmentId,
  SessionId,
  WorkspaceId,
  WorkspaceSettingsMutationId
} from "../../src/domain/identifiers.js"
import { PluginSyncPageV1 } from "../../src/domain/plugins/events.js"
import type { PrReviewSubject } from "../../src/domain/prReview.js"
import { UtcTimestamp } from "../../src/domain/utcTimestamp.js"
import { GovernedWorkspaceSettingsSections, type WorkspaceSettingsV1 } from "../../src/domain/workspaceSettings.js"
import {
  type PrReviewSandboxCommandResult,
  type PrReviewSandboxSession,
  PrReviewSandboxSessions
} from "../../src/server/agent/internal/PrReviewSandboxSession.js"
import { PrReviewSourceWorkspace } from "../../src/server/agent/internal/PrReviewSourceWorkspace.js"
import { ReleaseAgentJobs } from "../../src/server/api/ApplicationServices.js"
import { synchronizeFakeReleaseFromMap } from "../../src/server/application/releaseSynchronization.js"
import { ReviewSuggestionPublicationGateway } from "../../src/server/application/ReviewSuggestionPublicationGateway.js"
import { authorizeWorkspaceSettingsGovernanceRequest } from "../../src/server/governance/GovernedHumanMutationPolicyEvaluator.js"
import { makeWorkspaceGovernedActionPolicyDefinitions } from "../../src/server/governance/internal/GovernedActionPolicyEvaluator.js"
import { Database, databaseLayer } from "../../src/server/persistence/Database.js"
import {
  Persistence,
  persistenceLayer,
  persistenceLayerFromDatabase
} from "../../src/server/persistence/Persistence.js"
import { BlobRoot, LocalDatabaseUrl, type PersistenceConfig } from "../../src/server/persistence/PersistenceConfig.js"
import {
  AgentEventCursor,
  AgentLeaseOwner,
  AgentThreadEventPageSize
} from "../../src/server/persistence/repositories/agentJobModels.js"
import { DeliveryGraphRepository } from "../../src/server/persistence/repositories/deliveryGraphRepository.js"
import { GovernedActionRepository } from "../../src/server/persistence/repositories/governedActionRepository.js"
import { PluginConnectionDisplayName, WorkspaceName } from "../../src/server/persistence/repositories/models.js"
import { PluginStreamKey } from "../../src/server/persistence/repositories/pluginRuntimeModels.js"
import { PluginRuntimeRepository } from "../../src/server/persistence/repositories/pluginRuntimeRepository.js"
import { QuarantineRepository } from "../../src/server/persistence/repositories/quarantineRepository.js"
import { makeFakePluginRuntime } from "../../src/server/plugins/fake/FakePluginDefinition.js"
import { type FakePluginScenario, fakeSyncScriptKey } from "../../src/server/plugins/fake/FakePluginScenario.js"
import {
  PluginRuntimeAccountDigest,
  PluginRuntimeAuthority,
  PluginRuntimeSourceDigest
} from "../../src/server/plugins/internal/PluginRuntimeAuthority.js"
import { pluginRuntimeAuthoritySourceLayer } from "../../src/server/plugins/internal/PluginRuntimeAuthorityRepository.js"
import { PluginRuntimeAuthoritySource } from "../../src/server/plugins/internal/PluginRuntimeAuthoritySource.js"
import { PluginRuntimeRegistry } from "../../src/server/plugins/internal/PluginRuntimeRegistry.js"
import { PluginConnection } from "../../src/server/plugins/PluginConnection.js"
import { PluginConnectionMap, type PluginConnectionMapV1 } from "../../src/server/plugins/PluginConnectionMap.js"
import { ControlCenterBootstrap } from "../../src/server/runtime/Bootstrap.js"
import {
  makeControlCenterApplicationComposition,
  makeControlCenterServer
} from "../../src/server/runtime/ControlCenterServer.js"
import { DomainEventWakeups } from "../../src/server/runtime/DomainEventWakeups.js"
import {
  GovernedActionExecutionStartup,
  governedActionExecutionStartupFromRegistryLayer
} from "../../src/server/runtime/GovernedActionExecutionStartup.js"
import { ReleaseSynchronizationStartup } from "../../src/server/runtime/ReleaseSynchronizationStartup.js"
import { ServerLifecycle } from "../../src/server/runtime/ServerLifecycle.js"
import { SecretRoot, SecretStore } from "../../src/server/secrets/SecretStore.js"
import { decodeBindConfig } from "../../src/server/security/BindConfig.js"
import { makeStaticFixture } from "../fixtures/staticRoot.js"
import {
  ACTION_ID as AUTHORIZED_ACTION_ID,
  CONNECTION_ID as AUTHORIZED_CONNECTION_ID,
  seedGovernedAction,
  seedGovernedActionAuthorityRoots,
  seedGovernedActionCurrentInputs,
  WORKSPACE_ID as AUTHORIZED_WORKSPACE_ID
} from "../governance/fixtures/authorizedGovernedAction.js"

const WORKSPACE_ID = WorkspaceId.make("01890f6f-6d6a-7cc0-98d2-000000000071")
const MISSING_ACTION_ID = GovernedActionId.make("01890f6f-6d6a-7cc0-98d2-000000000079")
const OWNER_ID = PersonId.make("01890f6f-6d6a-7cc0-98d2-000000000072")
const PLUGIN_ID = PluginConnectionId.make("01890f6f-6d6a-7cc0-98d2-000000000073")
const RELEASE_ID = ReleaseId.make("01890f6f-6d6a-7cc0-98d2-000000000074")
const APPROVER_ID = PersonId.make("01890f6f-6d6a-7cc0-98d2-000000000075")
const ENVIRONMENT_ID = EnvironmentId.make("01890f6f-6d6a-7cc0-98d2-000000000076")
const OWNER_ASSIGNMENT_ID = RoleAssignmentId.make("01890f6f-6d6a-7cc0-98d2-000000000077")
const APPROVER_ASSIGNMENT_ID = RoleAssignmentId.make("01890f6f-6d6a-7cc0-98d2-000000000078")
const RELEASE_STREAM = PluginStreamKey.make("releases")
const PUBLIC_SERVER_EXCLUDES_EXECUTION_CAPABILITY: Extract<
  Layer.Success<ReturnType<typeof makeControlCenterServer>>,
  GovernedActionExecutionStartup
> extends never ? true : false = true
const FIXTURE_TIME_INPUT = "2024-07-14T09:02:00.000Z"
const FIXTURE_TIME = Schema.decodeSync(UtcTimestamp)(FIXTURE_TIME_INPUT)
const GOVERNED_SOURCE_TIME = Schema.decodeSync(UtcTimestamp)("2026-07-15T10:00:00.000Z")
const GOVERNED_AUTHORITY_TIME = Schema.decodeSync(UtcTimestamp)("2026-07-15T10:01:00.000Z")
const GOVERNED_FIXTURE_TIME = Schema.decodeSync(UtcTimestamp)("2026-07-15T10:02:00.000Z")
const AUTHORIZED_WORKSPACE = Schema.decodeSync(WorkspaceId)(AUTHORIZED_WORKSPACE_ID)
const AUTHORIZED_CONNECTION = Schema.decodeSync(PluginConnectionId)(AUTHORIZED_CONNECTION_ID)
const AUTHORIZED_ACTION = Schema.decodeSync(GovernedActionId)(AUTHORIZED_ACTION_ID)
const SETTINGS_OWNER_ID = PersonId.make("01890f6f-6d6a-7cc0-98d2-000000000091")
const SETTINGS_SESSION_ID = SessionId.make("01890f6f-6d6a-7cc0-98d2-000000000092")
const SETTINGS_MUTATION_ID = WorkspaceSettingsMutationId.make(
  "01890f6f-6d6a-7cc0-98d2-000000000093"
)

const fakeDescriptor = {
  contractId: "dev.knpkv.control-center.plugin",
  contractVersion: { major: 1, minor: 0, patch: 0 },
  pluginId: "dev.knpkv.fake-jira",
  adapterVersion: { major: 0, minor: 1, patch: 0 },
  displayName: "Deterministic Jira",
  configurationFields: [],
  capabilities: [{ capabilityId: "sync.incremental", supportedVersions: [1], requirement: "required" }]
}

const governedDescriptor = {
  contractId: "dev.knpkv.control-center.plugin",
  contractVersion: { major: 1, minor: 0, patch: 0 },
  pluginId: "dev.knpkv.jira",
  adapterVersion: { major: 1, minor: 2, patch: 3 },
  displayName: "Governed Jira",
  configurationFields: [],
  capabilities: [
    { capabilityId: "action.execute", supportedVersions: [1], requirement: "required" },
    { capabilityId: "action.reconcile", supportedVersions: [1], requirement: "required" }
  ]
}

const fakeReleasePage = {
  checkpointAfterPage: "checkpoint-1",
  hasMore: false,
  events: [{
    _tag: "UpsertEntity",
    eventId: "release-event-1",
    observedAt: "2024-07-14T09:01:00.000Z",
    revision: "release-r1",
    entityType: "release",
    vendorImmutableId: "provider-release-42",
    sourceUrl: "https://jira.example/releases/42",
    title: "Payments 2.18.0",
    attributes: {
      releaseId: RELEASE_ID,
      serviceName: "payments-api",
      version: "2.18.0-rc.1",
      lifecycle: "candidate",
      targetEnvironmentIds: [ENVIRONMENT_ID],
      staleAfterSeconds: 300,
      collaborators: [
        { personId: OWNER_ID, assignmentId: OWNER_ASSIGNMENT_ID, vendorPersonId: "ada", role: "release-owner" },
        {
          personId: APPROVER_ID,
          assignmentId: APPROVER_ASSIGNMENT_ID,
          vendorPersonId: "grace",
          role: "release-approver"
        }
      ]
    }
  }, {
    _tag: "UpsertPerson",
    eventId: "person-1",
    observedAt: "2024-07-14T09:01:00.000Z",
    revision: "person-r1",
    vendorPersonId: "ada",
    displayName: "Ada Lovelace",
    avatarUrl: null,
    active: true
  }, {
    _tag: "UpsertPerson",
    eventId: "person-2",
    observedAt: "2024-07-14T09:01:00.000Z",
    revision: "person-r1",
    vendorPersonId: "grace",
    displayName: "Grace Hopper",
    avatarUrl: null,
    active: true
  }]
}

const fakeScenario: FakePluginScenario = {
  descriptor: fakeDescriptor,
  discover: { _tag: "outage" },
  health: { _tag: "success", value: { _tag: "healthy", checkedAt: "2024-07-14T09:02:00.000Z" } },
  sync: {
    [fakeSyncScriptKey("releases", null)]: [{
      _tag: "success",
      value: fakeReleasePage
    }]
  },
  readEntity: { _tag: "outage" },
  proposeAction: { _tag: "outage" },
  preflight: { _tag: "outage" },
  executeAuthorizedAction: { _tag: "outage" },
  requestCancellation: { _tag: "outage" },
  reconcile: {}
}

const governedScenario: FakePluginScenario = {
  ...fakeScenario,
  descriptor: governedDescriptor,
  preflight: {
    _tag: "success",
    value: { _tag: "ready", checkedRevision: "1", checkedAt: "2026-07-15T10:02:00.000Z" }
  },
  executeAuthorizedAction: {
    _tag: "success",
    value: {
      _tag: "confirmed",
      receipt: {
        providerOperationId: "provider-operation-runtime-smoke",
        status: "succeeded",
        safeSummary: "Runtime smoke action completed",
        observedAt: "2026-07-15T10:02:00.000Z"
      }
    }
  }
}

const makeFakeConnectionMap = Effect.gen(function*() {
  const runtime = yield* makeFakePluginRuntime(fakeScenario)
  const runtimeContext = yield* Layer.build(runtime.layer)
  const connectionContext = Context.make(PluginConnection, Context.get(runtimeContext, PluginConnection))
  return {
    contextEffect: (_scope) => Effect.succeed(connectionContext),
    invalidate: () => Effect.void
  } satisfies PluginConnectionMapV1
})

class EphemeralPortFixtureError extends Schema.TaggedError<EphemeralPortFixtureError>()(
  "EphemeralPortFixtureError",
  { message: Schema.String }
) {}

const acquireEphemeralPort = Effect.tryPromise({
  try: () =>
    new Promise<number>((resolve, reject) => {
      const probe = createServer()
      probe.once("error", reject)
      // ast-grep-ignore: no-released-ephemeral-test-port -- the built CLI takes its port as an argument; follow-up: let it bind 0 and report its port.
      probe.listen(0, "127.0.0.1", () => {
        const address = probe.address()
        if (address === null || Predicate.isString(address)) {
          probe.close()
          reject(new Error("ephemeral listener did not expose an internet port"))
          return
        }
        probe.close((error) => error === undefined ? resolve(address.port) : reject(error))
      })
    }),
  catch: () => new EphemeralPortFixtureError({ message: "could not reserve an ephemeral test port" })
})

const makeCodexCliFixture = Effect.gen(function*() {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "control-center-runtime-codex-" })
  const executable = path.join(root, "codex")
  yield* fileSystem.writeFileString(
    executable,
    [
      "#!/bin/sh",
      "if [ \"$1\" = \"--version\" ]; then",
      "  printf '%s\\n' 'codex-cli 1.2.3'",
      "  exit 0",
      "fi",
      "printf '%s\\n' \\",
      "  '{\"thread_id\":\"runtime-thread\",\"type\":\"thread.started\"}' \\",
      "  '{\"item\":{\"text\":\"Release context is ready.\",\"type\":\"agent_message\"},\"type\":\"item.completed\"}' \\",
      "  '{\"type\":\"turn.completed\",\"usage\":{\"input_tokens\":7,\"output_tokens\":3}}'"
    ].join("\n")
  )
  yield* fileSystem.chmod(executable, 0o700)
  return executable
})

const enableCodexAgentProvider = Effect.fn(
  "ControlCenterServerSmoke.enableCodexAgentProvider"
)(function*() {
  const database = yield* Database
  const persistence = yield* Persistence
  yield* database.sql`INSERT INTO persons (
    workspace_id, person_id, display_name, avatar_json, is_active,
    revision, created_at, updated_at
  ) VALUES (
    ${WORKSPACE_ID}, ${SETTINGS_OWNER_ID}, 'Settings Owner',
    '{"_tag":"initials","text":"SO"}', 1, 1,
    ${FIXTURE_TIME_INPUT}, ${FIXTURE_TIME_INPUT}
  )`
  yield* database.sql`INSERT INTO sessions (
    workspace_id, session_id, token_hash, csrf_hash, actor_kind,
    person_id, agent_id, permission, created_at, last_seen_at,
    idle_expires_at, absolute_expires_at, revoked_at
  ) VALUES (
    ${WORKSPACE_ID}, ${SETTINGS_SESSION_ID}, ${"c".repeat(64)}, ${"d".repeat(64)},
    'human', ${SETTINGS_OWNER_ID}, NULL, 'workspace-owner',
    ${FIXTURE_TIME_INPUT}, ${FIXTURE_TIME_INPUT},
    '2026-07-31T09:00:00.000Z', '2026-08-30T09:00:00.000Z', NULL
  )`
  const current = yield* persistence.workspaceSettings.get(WORKSPACE_ID)
  const settings: WorkspaceSettingsV1 = {
    ...current.settings,
    agent: {
      ...current.settings.agent,
      allowedProviders: ["codex"]
    }
  }
  const acknowledgedGovernedSections = GovernedWorkspaceSettingsSections.make(["agent"])
  const request = {
    workspaceId: WORKSPACE_ID,
    mutationId: SETTINGS_MUTATION_ID,
    expectedRevision: current.revision,
    settings,
    acknowledgedGovernedSections,
    actorPersonId: SETTINGS_OWNER_ID,
    sessionId: SETTINGS_SESSION_ID
  }
  const governanceAuthority = yield* authorizeWorkspaceSettingsGovernanceRequest(
    Schema.decodeSync(SessionSummary)({
      sessionId: SETTINGS_SESSION_ID,
      workspaceId: WORKSPACE_ID,
      actor: { _tag: "human", personId: SETTINGS_OWNER_ID },
      permission: "workspace-owner",
      createdAt: FIXTURE_TIME_INPUT,
      lastSeenAt: FIXTURE_TIME_INPUT,
      idleExpiresAt: "2026-07-31T09:00:00.000Z",
      absoluteExpiresAt: "2026-08-30T09:00:00.000Z",
      revokedAt: null
    }),
    request,
    FIXTURE_TIME
  )
  yield* persistence.workspaceSettings.update(WORKSPACE_ID, {
    mutationId: SETTINGS_MUTATION_ID,
    expectedRevision: current.revision,
    settings,
    acknowledgedGovernedSections,
    actorPersonId: SETTINGS_OWNER_ID,
    sessionId: SETTINGS_SESSION_ID,
    governanceAuthority,
    updatedAt: FIXTURE_TIME
  })
})

const seedAuthorizedRuntimeAction = Effect.fn("ControlCenterServerSmoke.seedAuthorizedRuntimeAction")(function*(
  persistenceConfig: PersistenceConfig
) {
  const database = databaseLayer(persistenceConfig)
  const foundation = QuarantineRepository.layer.pipe(Layer.provideMerge(database))
  const actions = GovernedActionRepository.layer.pipe(Layer.provide(foundation))
  const graph = DeliveryGraphRepository.layer.pipe(Layer.provide(foundation))
  const runtimes = PluginRuntimeRepository.layer.pipe(Layer.provide(foundation))
  const authorities = pluginRuntimeAuthoritySourceLayer.pipe(Layer.provide(foundation))
  const persistence = persistenceLayerFromDatabase(persistenceConfig).pipe(Layer.provide(database))
  const services = Layer.mergeAll(foundation, actions, graph, runtimes, authorities, persistence)

  return yield* Effect.gen(function*() {
    yield* seedGovernedActionAuthorityRoots()
    const persistenceService = yield* Persistence
    const runtimeRepository = yield* PluginRuntimeRepository
    const runtimeRecord = yield* runtimeRepository.acceptPluginDescriptor(
      AUTHORIZED_WORKSPACE,
      AUTHORIZED_CONNECTION,
      "jira",
      governedDescriptor,
      0,
      GOVERNED_SOURCE_TIME
    )
    const authoritySource = yield* PluginRuntimeAuthoritySource
    const current = yield* authoritySource.publish({
      scope: {
        workspaceId: AUTHORIZED_WORKSPACE,
        pluginConnectionId: AUTHORIZED_CONNECTION
      },
      expected: {
        providerId: "jira",
        connectionRevision: 1,
        descriptorGeneration: runtimeRecord.descriptorGeneration,
        configuration: { _tag: "absent" },
        descriptorDigest: PluginRuntimeSourceDigest.make(runtimeRecord.descriptorDigest)
      },
      accountDigest: PluginRuntimeAccountDigest.make(`sha256:${"c".repeat(64)}`),
      activatedAt: GOVERNED_AUTHORITY_TIME
    })
    const settings = yield* persistenceService.workspaceSettings.get(AUTHORIZED_WORKSPACE)
    const definitions = yield* makeWorkspaceGovernedActionPolicyDefinitions(settings)
    const ownerPolicy = definitions.find(
      ({ binding }) => binding.requiredPermission === "workspace-owner"
    )
    if (ownerPolicy === undefined) {
      return yield* Effect.die("workspace-owner governed-action policy is unavailable")
    }
    yield* seedGovernedAction({
      policy: ownerPolicy.binding,
      pluginConnectionAuthorityDigest: current.runtimeAuthorityToken,
      seedAuthorityRoots: false
    })
    yield* seedGovernedActionCurrentInputs()
    return current
  }).pipe(
    // @effect-diagnostics-next-line strictEffectProvide:off
    Effect.provide(services)
  )
})

describe("Control Center closed runtime", () => {
  it.effect("keeps review publication unavailable when governed execution has no runtime registry", () =>
    Effect.gen(function*() {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* fileSystem.makeTempDirectoryScoped({
        prefix: "control-center-runtime-publication-disabled-"
      })
      const proposalLeaseCalls = yield* Ref.make(0)
      const fakeConnections = yield* makeFakeConnectionMap
      const pluginConnections: PluginConnectionMapV1 = {
        ...fakeConnections,
        proposalContextEffect: () =>
          Ref.update(proposalLeaseCalls, (count) => count + 1).pipe(
            Effect.andThen(Effect.die("disabled publication acquired provider authority"))
          )
      }
      const composition = makeControlCenterApplicationComposition({
        bindConfig: yield* decodeBindConfig({ port: 4173 }),
        persistenceConfig: {
          blobRoot: BlobRoot.make(path.join(root, "blobs")),
          busyTimeoutMilliseconds: 5_000,
          databaseUrl: LocalDatabaseUrl.make(`file:${path.join(root, "control-center.db")}`),
          maxConnections: 1
        },
        secretRoot: SecretRoot.make(path.join(root, "secrets")),
        staticAssets: { root },
        pluginConnections,
        firstPartyPluginRuntime: false,
        governedActionExecution: { workspaceId: WORKSPACE_ID }
      })
      const publications = yield* Layer.build(
        composition.reviewSuggestionPublications.pipe(
          Layer.provide(
            Layer.succeed(
              HttpClient.HttpClient,
              HttpClient.make(() => Effect.die("disabled publication used HTTP"))
            )
          ),
          Layer.provide(SecretStore.layer({
            secretRoot: SecretRoot.make(path.join(root, "secrets"))
          })),
          Layer.provide(ServerLifecycle.layer)
        )
      )
      const result = yield* Context.get(
        publications,
        ReviewSuggestionPublicationGateway
      ).identity({
        workspaceId: WORKSPACE_ID,
        entityId: EntityId.make("01890f6f-6d6a-7cc0-98d2-00000000007a"),
        pluginConnectionId: PLUGIN_ID,
        sourceRevision: "revision-1",
        subject: {
          providerId: "codecommit",
          repository: "payments-api",
          pullRequestId: "17",
          baseRevision: "base",
          headRevision: "head"
        }
      }).pipe(Effect.result)

      assert.isTrue(Result.isFailure(result))
      if (Result.isFailure(result)) {
        assert.strictEqual(result.failure.reason, "publication-unavailable")
      }
      assert.strictEqual(yield* Ref.get(proposalLeaseCalls), 0)
    }).pipe(
      // @effect-diagnostics-next-line strictEffectProvide:off
      Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
      Effect.scoped
    ))

  it.effect("serves immutable SPA bytes and generated-client pairing plus portfolio", () =>
    Effect.gen(function*() {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const staticRoot = yield* makeStaticFixture()
      const dataRoot = yield* fileSystem.makeTempDirectoryScoped({ prefix: "control-center-runtime-data-" })
      yield* fileSystem.chmod(dataRoot, 0o700)
      const port = yield* acquireEphemeralPort
      const origin = `http://127.0.0.1:${port}`
      const bindConfig = yield* decodeBindConfig({ port })
      const persistenceConfig: PersistenceConfig = {
        blobRoot: BlobRoot.make(path.join(dataRoot, "blobs")),
        busyTimeoutMilliseconds: 5_000,
        databaseUrl: LocalDatabaseUrl.make(`file:${path.join(dataRoot, "control-center.db")}`),
        maxConnections: 1
      }
      const runtime = yield* Layer.build(makeControlCenterServer({
        bindConfig,
        persistenceConfig,
        secretRoot: SecretRoot.make(path.join(dataRoot, "secrets")),
        staticAssets: { root: staticRoot },
        bootstrap: {
          workspaceId: WORKSPACE_ID,
          workspaceName: WorkspaceName.make("Runtime smoke"),
          owner: { _tag: "human", personId: OWNER_ID }
        }
      }))
      const bootstrapState = Context.get(runtime, ControlCenterBootstrap)
      const governedExecution = Context.getOption(runtime, GovernedActionExecutionStartup)
      assert.strictEqual(bootstrapState._tag, "pairing-issued")
      assert.isTrue(PUBLIC_SERVER_EXCLUDES_EXECUTION_CAPABILITY)
      assert.isTrue(Option.isNone(governedExecution))
      if (bootstrapState._tag !== "pairing-issued") return

      const httpClient = yield* HttpClient.HttpClient
      const documentResponse = yield* httpClient.get(origin, {
        headers: { accept: "text/html" }
      })
      assert.strictEqual(
        yield* documentResponse.text,
        "<main>Runtime fixture</main>"
      )

      const requestHeaders = (client: HttpClient.HttpClient, headers: Readonly<Record<string, string>>) =>
        client.pipe(HttpClient.mapRequest(HttpClientRequest.setHeaders(headers)))
      const pairClient = yield* makeControlCenterApiClient({
        baseUrl: origin,
        transformClient: (client) => requestHeaders(client, { origin })
      })
      const [paired, pairResponse] = yield* pairClient.session.pair({
        payload: { pairingCode: PairingCode.make(Redacted.value(bootstrapState.pairingCode)) },
        responseMode: "decoded-and-response"
      })
      const sessionCookie = Option.getOrUndefined(Cookies.get(pairResponse.cookies, "cc_session"))
      assert.isDefined(sessionCookie)
      if (sessionCookie === undefined) return

      const authenticatedClient = yield* makeControlCenterApiClient({
        baseUrl: origin,
        transformClient: (client) =>
          requestHeaders(client, {
            cookie: `cc_session=${sessionCookie.valueEncoded}`,
            origin
          })
      })
      const portfolio = yield* authenticatedClient.portfolio.snapshot()

      assert.strictEqual(paired.session.workspaceId, WORKSPACE_ID)
      assert.strictEqual(portfolio.workspaceId, WORKSPACE_ID)
      assert.deepStrictEqual(portfolio.releases, [])
      assert.deepStrictEqual(portfolio.plugins, [])

      const mutationClient = yield* makeControlCenterApiClient({
        baseUrl: origin,
        transformClient: (client) =>
          requestHeaders(client, {
            cookie: `cc_session=${sessionCookie.valueEncoded}`,
            origin,
            "x-csrf-token": paired.csrfToken
          })
      })
      const secondBrowserCode = yield* mutationClient.session.issueBrowserPairingCode({
        payload: { permission: "workspace-approver" }
      })
      const [secondBrowser, secondBrowserResponse] = yield* pairClient.session.pair({
        payload: { pairingCode: secondBrowserCode.pairingCode },
        responseMode: "decoded-and-response"
      })
      assert.strictEqual(secondBrowser.session.permission, "workspace-approver")
      assert.isTrue(Option.isSome(Cookies.get(secondBrowserResponse.cookies, "cc_session")))
      const sessions = yield* authenticatedClient.session.list()
      assert.strictEqual(sessions.length, 2)
      assert.deepStrictEqual(
        sessions.map(({ sessionId }) => sessionId).sort(),
        [paired.session.sessionId, secondBrowser.session.sessionId].sort()
      )
      const rejectedAgentJob = yield* mutationClient.agent.enqueueJob({
        params: { releaseId: RELEASE_ID },
        payload: {
          providerId: DurableAgentProviderId.make("codex"),
          model: AgentModelId.make("configured-default"),
          profile: "read-only",
          prompt: "Explain the release."
        }
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(rejectedAgentJob))
      if (Result.isFailure(rejectedAgentJob)) {
        assert.strictEqual(rejectedAgentJob.failure._tag, "ServiceUnavailableApiError")
      }

      const inspectionContext = yield* Layer.build(databaseLayer(persistenceConfig))
      const inspectionDatabase = Context.get(inspectionContext, Database)
      const beforeDrain = yield* inspectionDatabase.sql<{
        readonly agentJobCount: number
        readonly auditCount: number
        readonly lastSeenAt: string
      }>`SELECT
        (SELECT COUNT(*) FROM agent_jobs) AS agentJobCount,
        (SELECT COUNT(*) FROM timeline_export_audits) AS auditCount,
        last_seen_at AS lastSeenAt
      FROM sessions
      WHERE session_id = ${paired.session.sessionId}`
      assert.strictEqual(beforeDrain[0]?.agentJobCount, 0)
      assert.strictEqual(beforeDrain[0]?.auditCount, 0)

      const lifecycle = Context.get(runtime, ServerLifecycle)
      yield* TestClock.adjust("1 minute")
      yield* lifecycle.beginDrain
      const rejectedMutation = yield* mutationClient.session.logout().pipe(Effect.result)
      assert.isTrue(Result.isFailure(rejectedMutation))
      if (Result.isFailure(rejectedMutation)) {
        assert.strictEqual(rejectedMutation.failure._tag, "ServiceUnavailableApiError")
      }
      const rejectedExport = yield* mutationClient.timeline.exportJson({
        query: { limit: 1 }
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(rejectedExport))
      if (Result.isFailure(rejectedExport)) {
        assert.strictEqual(rejectedExport.failure._tag, "ServiceUnavailableApiError")
      }
      const rejectedStream = yield* authenticatedClient.liveEvents.stream({
        headers: {},
        query: {}
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(rejectedStream))
      if (Result.isFailure(rejectedStream)) {
        assert.strictEqual(rejectedStream.failure._tag, "ServiceUnavailableApiError")
      }
      const afterDrain = yield* inspectionDatabase.sql<{
        readonly agentJobCount: number
        readonly auditCount: number
        readonly lastSeenAt: string
      }>`SELECT
        (SELECT COUNT(*) FROM agent_jobs) AS agentJobCount,
        (SELECT COUNT(*) FROM timeline_export_audits) AS auditCount,
        last_seen_at AS lastSeenAt
      FROM sessions
      WHERE session_id = ${paired.session.sessionId}`
      assert.deepStrictEqual(afterDrain, beforeDrain)
      assert.deepStrictEqual(yield* lifecycle.drainWithin("10 seconds"), { _tag: "Drained" })
    }).pipe(
      Effect.provide([FetchHttpClient.layer, NodeServices.layer, NodeCrypto.layer]),
      Effect.scoped
    ))

  it.effect("rejects pairing after drain without consuming the issued code", () =>
    Effect.gen(function*() {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const staticRoot = yield* makeStaticFixture()
      const dataRoot = yield* fileSystem.makeTempDirectoryScoped({ prefix: "control-center-runtime-drain-pair-" })
      yield* fileSystem.chmod(dataRoot, 0o700)
      const port = yield* acquireEphemeralPort
      const origin = `http://127.0.0.1:${port}`
      const persistenceConfig: PersistenceConfig = {
        blobRoot: BlobRoot.make(path.join(dataRoot, "blobs")),
        busyTimeoutMilliseconds: 5_000,
        databaseUrl: LocalDatabaseUrl.make(`file:${path.join(dataRoot, "control-center.db")}`),
        maxConnections: 1
      }
      const runtime = yield* Layer.build(makeControlCenterServer({
        bindConfig: yield* decodeBindConfig({ port }),
        persistenceConfig,
        secretRoot: SecretRoot.make(path.join(dataRoot, "secrets")),
        staticAssets: { root: staticRoot },
        bootstrap: {
          workspaceId: WORKSPACE_ID,
          workspaceName: WorkspaceName.make("Runtime drain pairing"),
          owner: { _tag: "human", personId: OWNER_ID }
        }
      }))
      const bootstrapState = Context.get(runtime, ControlCenterBootstrap)
      assert.strictEqual(bootstrapState._tag, "pairing-issued")
      if (bootstrapState._tag !== "pairing-issued") return

      yield* Context.get(runtime, ServerLifecycle).beginDrain
      const pairClient = yield* makeControlCenterApiClient({
        baseUrl: origin,
        transformClient: (client) => client.pipe(HttpClient.mapRequest(HttpClientRequest.setHeader("origin", origin)))
      })
      const rejected = yield* pairClient.session.pair({
        payload: { pairingCode: PairingCode.make(Redacted.value(bootstrapState.pairingCode)) }
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(rejected))
      if (Result.isFailure(rejected)) {
        assert.strictEqual(rejected.failure._tag, "ServiceUnavailableApiError")
      }

      const inspectionContext = yield* Layer.build(databaseLayer(persistenceConfig))
      const inspectionDatabase = Context.get(inspectionContext, Database)
      const persisted = yield* inspectionDatabase.sql<{
        readonly sessionCount: number
        readonly unusedPairingCodeCount: number
      }>`SELECT
        (SELECT COUNT(*) FROM sessions) AS sessionCount,
        (SELECT COUNT(*) FROM pairing_codes WHERE consumed_at IS NULL) AS unusedPairingCodeCount`
      assert.deepStrictEqual(persisted, [{ sessionCount: 0, unusedPairingCodeCount: 1 }])
    }).pipe(
      Effect.provide([FetchHttpClient.layer, NodeServices.layer, NodeCrypto.layer]),
      Effect.scoped
    ))

  it.effect("runs explicit cache-backed plugin synchronization before serving the authenticated portfolio", () =>
    Effect.gen(function*() {
      yield* TestClock.setTime(DateTime.toEpochMillis(GOVERNED_FIXTURE_TIME))
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const staticRoot = yield* makeStaticFixture()
      const codexExecutable = yield* makeCodexCliFixture
      const dataRoot = yield* fileSystem.makeTempDirectoryScoped({ prefix: "control-center-runtime-sync-" })
      yield* fileSystem.chmod(dataRoot, 0o700)
      const port = yield* acquireEphemeralPort
      const origin = `http://127.0.0.1:${port}`
      const bindConfig = yield* decodeBindConfig({ port })
      const persistenceConfig: PersistenceConfig = {
        blobRoot: BlobRoot.make(path.join(dataRoot, "blobs")),
        busyTimeoutMilliseconds: 5_000,
        databaseUrl: LocalDatabaseUrl.make(`file:${path.join(dataRoot, "control-center.db")}`),
        maxConnections: 1
      }
      yield* Effect.scoped(
        Effect.gen(function*() {
          const persistence = yield* Persistence
          yield* persistence.workspaces.create(WORKSPACE_ID, {
            displayName: WorkspaceName.make("Runtime sync"),
            createdAt: FIXTURE_TIME
          })
          yield* persistence.pluginConnections.create(WORKSPACE_ID, {
            pluginConnectionId: PLUGIN_ID,
            providerId: "jira",
            displayName: PluginConnectionDisplayName.make("Runtime Jira"),
            isEnabled: true,
            createdAt: FIXTURE_TIME
          })
          yield* persistence.pluginRuntime.acceptPluginDescriptor(
            WORKSPACE_ID,
            PLUGIN_ID,
            "jira",
            fakeDescriptor,
            0,
            FIXTURE_TIME
          )
        }).pipe(
          // @effect-diagnostics-next-line strictEffectProvide:off
          Effect.provide(persistenceLayer(persistenceConfig))
        )
      )
      const currentRuntimeAuthority = yield* seedAuthorizedRuntimeAction(persistenceConfig)
      const pluginConnections = yield* makeFakeConnectionMap
      const governedRuntime = yield* makeFakePluginRuntime(governedScenario)
      const governedPluginRuntimes = {
        layer: () =>
          Layer.merge(
            governedRuntime.layer,
            Layer.succeed(PluginRuntimeAuthority, currentRuntimeAuthority.runtimeAuthorityToken)
          )
      }
      // This worker has its own database client, so it finishes before the server opens another. Two clients in
      // one process can freeze each other: SQLite's busy wait blocks the thread that would release the lock.
      yield* Effect.scoped(Effect.gen(function*() {
        const internalWorker = yield* Layer.build(
          governedActionExecutionStartupFromRegistryLayer(WORKSPACE_ID).pipe(
            Layer.provide(
              Layer.succeed(PluginRuntimeRegistry, governedPluginRuntimes)
            ),
            Layer.provide(databaseLayer(persistenceConfig)),
            Layer.provide(ServerLifecycle.layer)
          )
        )
        const privateExecution = Context.get(internalWorker, GovernedActionExecutionStartup)
        assert.strictEqual(privateExecution._tag, "ready")
        if (privateExecution._tag === "ready") {
          assert.deepStrictEqual(privateExecution.recovery, {
            attempted: 0,
            advanced: 0,
            inactive: 0,
            failed: 0
          })
          const missing = yield* privateExecution.advance({
            workspaceId: WORKSPACE_ID,
            actionId: MISSING_ACTION_ID
          }).pipe(Effect.flip)
          assert.strictEqual(missing._tag, "GovernedActionExecutionStoreError")
          if (missing._tag === "GovernedActionExecutionStoreError") {
            assert.strictEqual(missing.reason, "not-found")
          }
          const beforeAuthorized = yield* governedRuntime.probe.snapshot
          assert.strictEqual(beforeAuthorized.providerMutations, 0)
          assert.lengthOf(
            beforeAuthorized.calls.filter(({ operation }) => operation === "execute-authorized-action"),
            0
          )

          assert.deepStrictEqual(
            yield* privateExecution.advance({
              workspaceId: AUTHORIZED_WORKSPACE,
              actionId: AUTHORIZED_ACTION
            }),
            { _tag: "advanced", state: "succeeded" }
          )
          const afterAuthorized = yield* governedRuntime.probe.snapshot
          assert.strictEqual(afterAuthorized.providerMutations, 1)
          assert.lengthOf(
            afterAuthorized.calls.filter(({ operation }) => operation === "execute-authorized-action"),
            1
          )
        }
      }))
      const runtime = yield* Layer.build(makeControlCenterServer({
        bindConfig,
        persistenceConfig,
        secretRoot: SecretRoot.make(path.join(dataRoot, "secrets")),
        staticAssets: { root: staticRoot },
        bootstrap: {
          workspaceId: WORKSPACE_ID,
          workspaceName: WorkspaceName.make("Runtime sync"),
          owner: { _tag: "human", personId: OWNER_ID }
        },
        releaseSynchronization: {
          input: { workspaceId: WORKSPACE_ID, pluginConnectionId: PLUGIN_ID, streamKey: "releases" },
          pluginConnections
        },
        governedActionExecution: {
          workspaceId: WORKSPACE_ID,
          pluginRuntimes: governedPluginRuntimes
        },
        releaseAgent: {
          cwd: staticRoot,
          enabledProviders: ["codex"],
          codexExecutable
        }
      }))
      const bootstrapState = Context.get(runtime, ControlCenterBootstrap)
      const governedExecution = Context.getOption(runtime, GovernedActionExecutionStartup)
      const synchronizationState = Context.get(runtime, ReleaseSynchronizationStartup)
      const runtimePersistence = Context.get(runtime, Persistence)
      const persistedRuntime = yield* runtimePersistence.pluginRuntime.getRuntime(WORKSPACE_ID, PLUGIN_ID)
      assert.strictEqual(bootstrapState._tag, "pairing-issued")
      assert.isTrue(Option.isNone(governedExecution))
      const persistedAction = yield* runtimePersistence.governedActions.read({
        workspaceId: AUTHORIZED_WORKSPACE,
        actionId: AUTHORIZED_ACTION
      })
      assert.strictEqual(persistedAction.head.state, "succeeded")
      assert.strictEqual(persistedAction.headTransition.command._tag, "recordSucceeded")
      // Starting the server runs no authorized action of its own.
      assert.strictEqual((yield* governedRuntime.probe.snapshot).providerMutations, 1)
      assert.strictEqual(persistedRuntime.health._tag, "healthy")
      assert.deepStrictEqual(synchronizationState, {
        _tag: "completed",
        outcome: { _tag: "synchronized", pagesCommitted: 1, releaseId: RELEASE_ID },
        reconciledAttempts: 0
      })
      if (bootstrapState._tag !== "pairing-issued") return

      const requestHeaders = (client: HttpClient.HttpClient, headers: Readonly<Record<string, string>>) =>
        client.pipe(HttpClient.mapRequest(HttpClientRequest.setHeaders(headers)))
      const pairClient = yield* makeControlCenterApiClient({
        baseUrl: origin,
        transformClient: (client) => requestHeaders(client, { origin })
      })
      const [paired, pairResponse] = yield* pairClient.session.pair({
        payload: { pairingCode: PairingCode.make(Redacted.value(bootstrapState.pairingCode)) },
        responseMode: "decoded-and-response"
      })
      const sessionCookie = Option.getOrUndefined(Cookies.get(pairResponse.cookies, "cc_session"))
      assert.isDefined(sessionCookie)
      if (sessionCookie === undefined) return
      const authenticatedClient = yield* makeControlCenterApiClient({
        baseUrl: origin,
        transformClient: (client) =>
          requestHeaders(client, {
            cookie: `cc_session=${sessionCookie.valueEncoded}`,
            origin
          })
      })
      const portfolio = yield* authenticatedClient.portfolio.snapshot()
      assert.strictEqual(portfolio.releases[0]?.releaseId, RELEASE_ID)
      assert.strictEqual(portfolio.releases[0]?.collaboratorCount, 2)
      assert.strictEqual(portfolio.plugins[0]?.providerId, "jira")
      const mutationClient = yield* makeControlCenterApiClient({
        baseUrl: origin,
        transformClient: (client) =>
          requestHeaders(client, {
            cookie: `cc_session=${sessionCookie.valueEncoded}`,
            origin,
            "x-csrf-token": paired.csrfToken
          })
      })
      const currentSettings = yield* mutationClient.workspaceSettings.read()
      const configuredSettings = yield* mutationClient.workspaceSettings.update({
        payload: {
          mutationId: WorkspaceSettingsMutationId.make(
            "01890f6f-6d6a-7cc0-98d2-000000000083"
          ),
          expectedRevision: currentSettings.revision,
          settings: {
            ...currentSettings.settings,
            agent: {
              ...currentSettings.settings.agent,
              allowedProviders: ["codex"]
            }
          },
          acknowledgedGovernedSections: ["agent"]
        }
      })
      assert.deepStrictEqual(configuredSettings.settings.agent.allowedProviders, ["codex"])
      const enqueued = yield* mutationClient.agent.enqueueJob({
        params: { releaseId: RELEASE_ID },
        payload: {
          providerId: DurableAgentProviderId.make("codex"),
          model: AgentModelId.make("configured-default"),
          profile: "read-only",
          prompt: "Explain the release."
        }
      })
      const durableThread = yield* runtimePersistence.agentJobs.threadAfter({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        after: AgentEventCursor.make(0),
        limit: AgentThreadEventPageSize.make(128)
      })
      assert.strictEqual(enqueued.releaseId, RELEASE_ID)
      assert.strictEqual(enqueued.state, "queued")
      const unownedReleaseChat = yield* Context.get(runtime, ReleaseAgentJobs).enqueue({
        workspaceId: AUTHORIZED_WORKSPACE,
        releaseId: RELEASE_ID,
        request: {
          providerId: DurableAgentProviderId.make("codex"),
          model: AgentModelId.make("configured-default"),
          profile: "read-only",
          prompt: "This workspace is not owned by the supervised release worker."
        }
      }).pipe(Effect.result)
      assert.isTrue(Result.isFailure(unownedReleaseChat))
      if (Result.isFailure(unownedReleaseChat)) {
        assert.strictEqual(unownedReleaseChat.failure._tag, "ApplicationServiceUnavailable")
      }
      assert.deepStrictEqual(
        durableThread.events.map(({ eventKind }) => eventKind),
        ["user-message", "job-queued"]
      )
      yield* TestClock.adjust("1 second")
      const lifecycle = Context.get(runtime, ServerLifecycle)
      yield* lifecycle.beginDrain
      yield* lifecycle.awaitWorkDrained
      const terminalThread = yield* runtimePersistence.agentJobs.threadAfter({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        after: AgentEventCursor.make(0),
        limit: AgentThreadEventPageSize.make(128)
      })
      assert.include(
        terminalThread.events.map(({ eventKind }) => eventKind),
        "job-started",
        JSON.stringify(terminalThread.events)
      )
    }).pipe(
      Effect.provide([FetchHttpClient.layer, NodeServices.layer, NodeCrypto.layer]),
      Effect.scoped
    ))

  it.effect("runs durable release chat for an initialized workspace without bootstrap", () =>
    Effect.gen(function*() {
      yield* TestClock.setTime(DateTime.toEpochMillis(FIXTURE_TIME))
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const staticRoot = yield* makeStaticFixture()
      const codexExecutable = yield* makeCodexCliFixture
      const dataRoot = yield* fileSystem.makeTempDirectoryScoped({
        prefix: "control-center-runtime-release-agent-no-bootstrap-"
      })
      yield* fileSystem.chmod(dataRoot, 0o700)
      const port = yield* acquireEphemeralPort
      const bindConfig = yield* decodeBindConfig({ port })
      const persistenceConfig: PersistenceConfig = {
        blobRoot: BlobRoot.make(path.join(dataRoot, "blobs")),
        busyTimeoutMilliseconds: 5_000,
        databaseUrl: LocalDatabaseUrl.make(
          `file:${path.join(dataRoot, "control-center.db")}`
        ),
        maxConnections: 1
      }
      const seedDatabase = databaseLayer(persistenceConfig)
      const seedPersistence = persistenceLayerFromDatabase(persistenceConfig).pipe(
        Layer.provideMerge(seedDatabase)
      )
      const pluginConnections = yield* makeFakeConnectionMap
      yield* Effect.gen(function*() {
        const persistence = yield* Persistence
        yield* persistence.workspaces.create(WORKSPACE_ID, {
          displayName: WorkspaceName.make("Runtime release agent"),
          createdAt: FIXTURE_TIME
        })
        yield* persistence.pluginConnections.create(WORKSPACE_ID, {
          pluginConnectionId: PLUGIN_ID,
          providerId: "jira",
          displayName: PluginConnectionDisplayName.make("Runtime Jira"),
          isEnabled: true,
          createdAt: FIXTURE_TIME
        })
        yield* persistence.pluginRuntime.acceptPluginDescriptor(
          WORKSPACE_ID,
          PLUGIN_ID,
          "jira",
          fakeDescriptor,
          0,
          FIXTURE_TIME
        )
        yield* enableCodexAgentProvider()
        yield* synchronizeFakeReleaseFromMap({
          workspaceId: WORKSPACE_ID,
          pluginConnectionId: PLUGIN_ID,
          streamKey: "releases"
        }).pipe(
          Effect.provideService(PluginConnectionMap, pluginConnections)
        )
      }).pipe(
        // @effect-diagnostics-next-line strictEffectProvide:off
        Effect.provide(seedPersistence.pipe(Layer.provideMerge(DomainEventWakeups.layer))),
        Effect.scoped
      )
      const runtime = yield* Layer.build(makeControlCenterServer({
        bindConfig,
        persistenceConfig,
        secretRoot: SecretRoot.make(path.join(dataRoot, "secrets")),
        staticAssets: { root: staticRoot },
        bootstrap: null,
        releaseAgent: {
          cwd: staticRoot,
          enabledProviders: ["codex"],
          workerWorkspaceId: WORKSPACE_ID,
          codexExecutable
        }
      }))
      assert.deepStrictEqual(
        Context.get(runtime, ControlCenterBootstrap),
        { _tag: "disabled" }
      )
      const persistence = Context.get(runtime, Persistence)
      const enqueued = yield* Context.get(runtime, ReleaseAgentJobs).enqueue({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        request: {
          providerId: DurableAgentProviderId.make("codex"),
          model: AgentModelId.make("configured-default"),
          profile: "read-only",
          prompt: "Explain the initialized release."
        }
      })
      assert.strictEqual(enqueued.state, "queued")
      yield* TestClock.adjust("1 second")
      const lifecycle = Context.get(runtime, ServerLifecycle)
      yield* lifecycle.beginDrain
      yield* lifecycle.awaitWorkDrained
      const terminalThread = yield* persistence.agentJobs.threadAfter({
        workspaceId: WORKSPACE_ID,
        releaseId: RELEASE_ID,
        after: AgentEventCursor.make(0),
        limit: AgentThreadEventPageSize.make(128)
      })
      assert.include(
        terminalThread.events.map(({ eventKind }) => eventKind),
        "job-completed",
        JSON.stringify(terminalThread.events)
      )
    }).pipe(
      Effect.provide([FetchHttpClient.layer, NodeServices.layer, NodeCrypto.layer]),
      Effect.scoped
    ))

  it.effect("crosses production review composition once and durably persists the provider result", () =>
    Effect.gen(function*() {
      yield* TestClock.setTime(DateTime.toEpochMillis(FIXTURE_TIME))
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const staticRoot = yield* makeStaticFixture()
      const dataRoot = yield* fileSystem.makeTempDirectoryScoped({ prefix: "control-center-runtime-review-" })
      yield* fileSystem.chmod(dataRoot, 0o700)
      const port = yield* acquireEphemeralPort
      const bindConfig = yield* decodeBindConfig({ port })
      const persistenceConfig: PersistenceConfig = {
        blobRoot: BlobRoot.make(path.join(dataRoot, "blobs")),
        busyTimeoutMilliseconds: 5_000,
        databaseUrl: LocalDatabaseUrl.make(`file:${path.join(dataRoot, "control-center.db")}`),
        maxConnections: 1
      }
      const jobId = JobId.make("01890f6f-6d6a-7cc0-98d2-000000000081")
      const subject = {
        providerId: "codecommit",
        repository: "control-center",
        pullRequestId: "212",
        baseRevision: "1".repeat(40),
        headRevision: "2".repeat(40)
      } satisfies PrReviewSubject
      const reviewProfile: ReviewAgentProfile = {
        profileId: ReviewAgentProfileId.make("openai-compatible:review-model:sbx"),
        label: "Full-project review · openai-compatible · review-model",
        budgetMillis: 1_200_000,
        networkAccess: "blocked",
        sandbox: "sbx"
      }
      const evidencePath = "packages/control-center/src/review.ts"
      const evidenceExcerpt = "const unsafe = true"
      const output = JSON.stringify({
        schemaVersion: 3,
        completion: { status: "complete" },
        orientation: null,
        suggestions: [{
          title: "Disable unsafe review behavior",
          severity: "P2",
          problem: "Unsafe review behavior is enabled.",
          impact: "The production path can accept unsafe state.",
          evidence: {
            path: evidencePath,
            startLine: 42,
            endLine: 42,
            excerpt: evidenceExcerpt
          },
          recommendation: "Use the validated safe configuration.",
          anchor: {
            _tag: "line",
            path: evidencePath,
            line: 42
          },
          relatedLocations: [],
          confidence: {
            level: "high",
            reason: "The exact added line enables the unsafe state."
          }
        }],
        notes: []
      })
      let providerCalls = 0
      const providerClient = HttpClient.make((request) => {
        providerCalls += 1
        const toolCalls = [
          {
            id: "list-project",
            type: "function",
            function: {
              name: "ReviewListFiles",
              arguments: JSON.stringify({ path: "." })
            }
          },
          {
            id: "read-instructions",
            type: "function",
            function: {
              name: "ReviewRunCommand",
              arguments: JSON.stringify({
                command: `git show ${subject.baseRevision}:AGENTS.md`
              })
            }
          },
          {
            id: "inspect-diff",
            type: "function",
            function: {
              name: "ReviewRunCommand",
              arguments: JSON.stringify({
                command: `git diff --stat ${subject.baseRevision} ${subject.headRevision}`
              })
            }
          }
        ]
        const toolCall = toolCalls[providerCalls - 1]
        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response(
              JSON.stringify({
                id: "chatcmpl_runtime_review",
                object: "chat.completion",
                model: "review-model",
                created: 1,
                choices: [{
                  index: 0,
                  finish_reason: toolCall === undefined ? "stop" : "tool_calls",
                  message: toolCall === undefined
                    ? { role: "assistant", content: output }
                    : { role: "assistant", content: null, tool_calls: [toolCall] }
                }],
                usage: {
                  prompt_tokens: 8,
                  completion_tokens: 2,
                  total_tokens: 10
                }
              }),
              {
                status: 200,
                headers: { "content-type": "application/json" }
              }
            )
          )
        )
      })
      const seedDatabase = databaseLayer(persistenceConfig)
      const seedPersistence = persistenceLayerFromDatabase(persistenceConfig).pipe(
        Layer.provideMerge(seedDatabase)
      )
      yield* Effect.gen(function*() {
        const database = yield* Database
        const persistence = yield* Persistence
        yield* persistence.workspaces.create(WORKSPACE_ID, {
          displayName: WorkspaceName.make("Runtime review"),
          createdAt: FIXTURE_TIME
        })
        const settingsSessionId = SessionId.make(
          "01890f6f-6d6a-7cc0-98d2-000000000085"
        )
        yield* database.sql`INSERT INTO persons (
          workspace_id, person_id, display_name, avatar_json, is_active,
          revision, created_at, updated_at
        ) VALUES (
          ${WORKSPACE_ID}, ${OWNER_ID}, 'Runtime Owner',
          '{"_tag":"initials","text":"RO"}', 1, 1,
          ${FIXTURE_TIME_INPUT}, ${FIXTURE_TIME_INPUT}
        )`
        yield* database.sql`INSERT INTO sessions (
          workspace_id, session_id, token_hash, csrf_hash, actor_kind,
          person_id, agent_id, permission, created_at, last_seen_at,
          idle_expires_at, absolute_expires_at, revoked_at
        ) VALUES (
          ${WORKSPACE_ID}, ${settingsSessionId}, ${"a".repeat(64)}, ${"b".repeat(64)},
          'human', ${OWNER_ID}, NULL, 'workspace-owner',
          ${FIXTURE_TIME_INPUT}, ${FIXTURE_TIME_INPUT},
          '2026-07-31T09:00:00.000Z', '2026-08-30T09:00:00.000Z', NULL
        )`
        yield* database.sql`INSERT INTO releases (
          workspace_id, release_id, current_revision, created_at, updated_at
        ) VALUES (
          ${WORKSPACE_ID}, ${RELEASE_ID}, 1, ${FIXTURE_TIME_INPUT}, ${FIXTURE_TIME_INPUT}
        )`
        const currentSettings = yield* persistence.workspaceSettings.get(WORKSPACE_ID)
        const settingsMutationId = WorkspaceSettingsMutationId.make(
          "01890f6f-6d6a-7cc0-98d2-000000000084"
        )
        const settingsCandidate: WorkspaceSettingsV1 = {
          ...currentSettings.settings,
          agent: {
            ...currentSettings.settings.agent,
            allowedProviders: ["openai-compatible"],
            toolPolicy: "review-sandbox"
          }
        }
        const acknowledgedGovernedSections = GovernedWorkspaceSettingsSections.make(["agent"])
        const settingsRequest = {
          workspaceId: WORKSPACE_ID,
          mutationId: settingsMutationId,
          expectedRevision: currentSettings.revision,
          settings: settingsCandidate,
          acknowledgedGovernedSections,
          actorPersonId: OWNER_ID,
          sessionId: settingsSessionId
        }
        const governanceAuthority = yield* authorizeWorkspaceSettingsGovernanceRequest(
          Schema.decodeSync(SessionSummary)({
            sessionId: settingsSessionId,
            workspaceId: WORKSPACE_ID,
            actor: { _tag: "human", personId: OWNER_ID },
            permission: "workspace-owner",
            createdAt: FIXTURE_TIME_INPUT,
            lastSeenAt: FIXTURE_TIME_INPUT,
            idleExpiresAt: "2026-07-31T09:00:00.000Z",
            absoluteExpiresAt: "2026-08-30T09:00:00.000Z",
            revokedAt: null
          }),
          settingsRequest,
          FIXTURE_TIME
        )
        yield* persistence.workspaceSettings.update(WORKSPACE_ID, {
          mutationId: settingsMutationId,
          expectedRevision: currentSettings.revision,
          settings: settingsCandidate,
          acknowledgedGovernedSections,
          actorPersonId: OWNER_ID,
          sessionId: settingsSessionId,
          governanceAuthority,
          updatedAt: FIXTURE_TIME
        })
        yield* persistence.agentJobs.enqueue({
          workspaceId: WORKSPACE_ID,
          releaseId: RELEASE_ID,
          jobId,
          providerId: AgentProviderId.make("openai-compatible"),
          model: "review-model",
          access: "read-only",
          userPrompt: "Review the immutable pull request.",
          prompt: "Review the immutable pull request.",
          contextFingerprint: AgentContextFingerprint.make(`sha256:${"a".repeat(64)}`),
          subjectRevision: subject.headRevision,
          task: {
            _tag: "pr-review",
            pluginConnectionId: PLUGIN_ID,
            subject,
            reviewProfile
          },
          createdAt: FIXTURE_TIME
        })
      }).pipe(
        // @effect-diagnostics-next-line strictEffectProvide:off
        Effect.provide(Layer.merge(
          seedPersistence,
          seedDatabase
        ))
      )

      let sourceUses = 0
      let sandboxCalls = 0
      const reviewExecutionCompleted = yield* Deferred.make<void>()
      const sandboxOperations = new Array<string>()
      const sourceWorkspace = PrReviewSourceWorkspace.of({
        withSource: (_request, use) => {
          sourceUses += 1
          return use("/deterministic-review-source")
        }
      })
      const sandboxOutput = (
        stdout = ""
      ): PrReviewSandboxCommandResult => ({
        exitCode: 0,
        stderr: {
          artifact: null,
          byteLength: 0,
          text: "",
          truncated: false
        },
        stdout: {
          artifact: null,
          byteLength: new TextEncoder().encode(stdout).byteLength,
          text: stdout,
          truncated: false
        }
      })
      const sandboxSession: PrReviewSandboxSession = {
        attemptId: "0123456789ab",
        baseRevision: subject.baseRevision,
        headRevision: subject.headRevision,
        jobId,
        revisions: {
          objectType: () => Effect.succeed("blob"),
          blob: () =>
            Effect.succeed(
              new TextEncoder().encode(`${"// filler\n".repeat(41)}${evidenceExcerpt}\n`)
            ),
          diff: () => Effect.succeed(`@@ -0,0 +42 @@\n+${evidenceExcerpt}\n`),
          renamedFrom: () => Effect.succeed(null),
          patchApplies: () => Effect.succeed(true)
        },
        listFiles: () =>
          Effect.sync(() => {
            sandboxOperations.push("listFiles")
            return sandboxOutput("AGENTS.md\npackages\n")
          }),
        readFile: () =>
          Effect.sync(() => {
            sandboxOperations.push("readFile")
            return sandboxOutput("# Review instructions\n")
          }),
        searchFiles: () => Effect.succeed(sandboxOutput()),
        runCommand: (command) =>
          Effect.sync(() => {
            sandboxOperations.push(command)
            if (command.startsWith("git -c core.quotePath=false diff --unified=0")) {
              return sandboxOutput(`@@ -0,0 +42 @@\n+${evidenceExcerpt}\n`)
            }
            if (
              command.startsWith(
                `git show '${subject.headRevision}:${evidencePath}' | sed -n '42,42p'`
              )
            ) {
              return sandboxOutput(`${evidenceExcerpt}\n`)
            }
            return command.startsWith("git show ")
              ? sandboxOutput("# Review instructions\n")
              : sandboxOutput("1 file changed\n")
          }),
        applyPatch: () => Effect.succeed(sandboxOutput()),
        readDiff: () => Effect.succeed(sandboxOutput()),
        listArtifacts: () => Effect.succeed([]),
        pageArtifact: () => Effect.succeed({ complete: true, nextOffset: 0, text: "" }),
        searchArtifact: () => Effect.succeed([]),
        close: Effect.void
      }
      const sandboxSessions = PrReviewSandboxSessions.of({
        withSession: (_request, use) => {
          sandboxCalls += 1
          return use(sandboxSession).pipe(
            Effect.tap(() => Deferred.succeed(reviewExecutionCompleted, undefined))
          )
        },
        reconcile: () => Effect.succeed({ removedSandboxes: [] })
      })
      const invalidRuntime = yield* Layer.build(makeControlCenterServer({
        bindConfig,
        persistenceConfig,
        secretRoot: SecretRoot.make(path.join(dataRoot, "secrets")),
        staticAssets: { root: staticRoot },
        releaseAgent: null,
        prReviewWorker: {
          workspaceId: WORKSPACE_ID,
          workspaceRoot: path.join(dataRoot, "review-workspaces"),
          leaseOwner: AgentLeaseOwner.make("runtime-review-worker"),
          sourceWorkspace,
          sandboxSessions
        }
      })).pipe(Effect.result)
      assert.isTrue(Result.isFailure(invalidRuntime))
      if (Result.isFailure(invalidRuntime)) {
        assert.isTrue(Predicate.isTagged(invalidRuntime.failure, "PrReviewWorkerConfigurationError"))
      }
      const queued = yield* Effect.gen(function*() {
        const persistence = yield* Persistence
        return yield* persistence.agentJobs.latestReview({
          workspaceId: WORKSPACE_ID,
          pluginConnectionId: PLUGIN_ID,
          subject
        })
      }).pipe(
        // @effect-diagnostics-next-line strictEffectProvide:off
        Effect.provide(seedPersistence)
      )
      assert.isTrue(Option.isSome(queued))
      if (Option.isSome(queued)) {
        assert.strictEqual(queued.value.state, "queued")
      }
      assert.strictEqual(sourceUses, 0)
      assert.strictEqual(sandboxCalls, 0)
      assert.strictEqual(providerCalls, 0)

      const runtime = yield* Layer.build(makeControlCenterServer({
        bindConfig,
        persistenceConfig,
        secretRoot: SecretRoot.make(path.join(dataRoot, "secrets")),
        staticAssets: { root: staticRoot },
        outboundHttpClient: providerClient,
        releaseAgent: {
          cwd: staticRoot,
          enabledProviders: [],
          openAiCompatible: {
            apiUrl: "https://provider-fixture.example/v1",
            model: AgentModelId.make("review-model")
          }
        },
        prReviewWorker: {
          workspaceId: WORKSPACE_ID,
          workspaceRoot: path.join(dataRoot, "review-workspaces"),
          leaseOwner: AgentLeaseOwner.make("runtime-review-worker"),
          sourceWorkspace,
          sandboxSessions
        }
      }))
      const persistence = Context.get(runtime, Persistence)
      yield* Deferred.await(reviewExecutionCompleted)
      const latest = yield* Effect.gen(function*() {
        const result = yield* persistence.agentJobs.latestReview({
          workspaceId: WORKSPACE_ID,
          pluginConnectionId: PLUGIN_ID,
          subject
        })
        return Option.isSome(result) && result.value.state !== "running"
          ? result
          : yield* Effect.fail("review worker has not durably completed its claim")
      }).pipe(
        Effect.tapError(() => Effect.yieldNow),
        Effect.retry({ times: 50 })
      )
      const retentionRuns = yield* persistence.retention.listRuns(WORKSPACE_ID)

      assert.isTrue(Option.isSome(latest))
      if (Option.isSome(latest)) {
        assert.strictEqual(latest.value.report?.suggestions[0]?.problem, "Unsafe review behavior is enabled.")
        assert.match(
          latest.value.report?.suggestions[0]?.suggestionId ?? "",
          /^sha256:[0-9a-f]{64}$/u
        )
      }
      assert.strictEqual(sourceUses, 0)
      assert.strictEqual(sandboxCalls, 1)
      assert.strictEqual(providerCalls, 4)
      assert.deepStrictEqual(
        retentionRuns.map(({ deletedCount, retentionClass, selectedCount }) => ({
          deletedCount,
          retentionClass,
          selectedCount
        })),
        [
          {
            deletedCount: 0,
            retentionClass: "sandbox-artifact",
            selectedCount: 0
          }
        ]
      )
      assert.deepStrictEqual(sandboxOperations.slice(0, 3), [
        "listFiles",
        `git show ${subject.baseRevision}:AGENTS.md`,
        `git diff --stat ${subject.baseRevision} ${subject.headRevision}`
      ])
    }).pipe(
      Effect.provide([FetchHttpClient.layer, NodeServices.layer, NodeCrypto.layer]),
      Effect.scoped
    ))

  it.effect("recovers crash-committed cache while a disabled connection remains provider-inert", () =>
    Effect.gen(function*() {
      yield* TestClock.setTime(DateTime.toEpochMillis(FIXTURE_TIME))
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const staticRoot = yield* makeStaticFixture()
      const dataRoot = yield* fileSystem.makeTempDirectoryScoped({ prefix: "control-center-runtime-disabled-" })
      yield* fileSystem.chmod(dataRoot, 0o700)
      const port = yield* acquireEphemeralPort
      const bindConfig = yield* decodeBindConfig({ port })
      const persistenceConfig: PersistenceConfig = {
        blobRoot: BlobRoot.make(path.join(dataRoot, "blobs")),
        busyTimeoutMilliseconds: 5_000,
        databaseUrl: LocalDatabaseUrl.make(`file:${path.join(dataRoot, "control-center.db")}`),
        maxConnections: 1
      }
      yield* Effect.scoped(
        Effect.gen(function*() {
          const persistence = yield* Persistence
          yield* persistence.workspaces.create(WORKSPACE_ID, {
            displayName: WorkspaceName.make("Runtime disabled recovery"),
            createdAt: FIXTURE_TIME
          })
          yield* persistence.pluginConnections.create(WORKSPACE_ID, {
            pluginConnectionId: PLUGIN_ID,
            providerId: "jira",
            displayName: PluginConnectionDisplayName.make("Disabled Jira"),
            isEnabled: false,
            createdAt: FIXTURE_TIME
          })
          yield* persistence.pluginRuntime.acceptPluginDescriptor(
            WORKSPACE_ID,
            PLUGIN_ID,
            "jira",
            fakeDescriptor,
            0,
            FIXTURE_TIME
          )
          const healthy = yield* Schema.decodeUnknownEffect(PluginHealth)({
            _tag: "healthy",
            checkedAt: FIXTURE_TIME_INPUT
          })
          const page = yield* Schema.decodeUnknownEffect(PluginSyncPageV1)(fakeReleasePage)
          yield* persistence.pluginRuntime.commitNormalizedPage(
            WORKSPACE_ID,
            PLUGIN_ID,
            "jira",
            RELEASE_STREAM,
            0,
            page,
            FIXTURE_TIME,
            healthy
          )
          yield* persistence.pluginRuntime.beginSyncAttempt(
            WORKSPACE_ID,
            PLUGIN_ID,
            "jira",
            RELEASE_STREAM,
            FIXTURE_TIME
          )
          const missingProjection = yield* persistence.releases.get(
            WORKSPACE_ID,
            RELEASE_ID
          ).pipe(Effect.result)
          assert.strictEqual(missingProjection._tag, "Failure")
        }).pipe(
          // @effect-diagnostics-next-line strictEffectProvide:off
          Effect.provide(persistenceLayer(persistenceConfig))
        )
      )
      yield* TestClock.adjust("6 minutes")

      const providerAcquisitions = yield* Ref.make(0)
      const fakeConnections = yield* makeFakeConnectionMap
      const pluginConnections = {
        contextEffect: (scope: Parameters<PluginConnectionMapV1["contextEffect"]>[0]) =>
          Ref.update(providerAcquisitions, (count) => count + 1).pipe(
            Effect.andThen(fakeConnections.contextEffect(scope))
          ),
        invalidate: fakeConnections.invalidate
      } satisfies PluginConnectionMapV1
      const runtime = yield* Layer.build(makeControlCenterServer({
        bindConfig,
        persistenceConfig,
        secretRoot: SecretRoot.make(path.join(dataRoot, "secrets")),
        staticAssets: { root: staticRoot },
        bootstrap: {
          workspaceId: WORKSPACE_ID,
          workspaceName: WorkspaceName.make("Runtime disabled recovery"),
          owner: { _tag: "human", personId: OWNER_ID }
        },
        releaseSynchronization: {
          input: { workspaceId: WORKSPACE_ID, pluginConnectionId: PLUGIN_ID, streamKey: "releases" },
          pluginConnections
        }
      }))
      const synchronizationState = Context.get(runtime, ReleaseSynchronizationStartup)
      const runtimePersistence = Context.get(runtime, Persistence)
      const release = yield* runtimePersistence.releases.get(WORKSPACE_ID, RELEASE_ID)

      assert.deepStrictEqual(synchronizationState, { _tag: "connection-disabled", reconciledAttempts: 1 })
      assert.strictEqual(yield* Ref.get(providerAcquisitions), 0)
      assert.strictEqual(release.release.id, RELEASE_ID)
      assert.strictEqual(release.release.freshness._tag, "stale")
      assert.strictEqual(release.release.freshness.pluginHealth._tag, "healthy")
      assert.strictEqual(release.release.freshness.provenance._tag, "cache")
    }).pipe(
      Effect.provide([FetchHttpClient.layer, NodeServices.layer, NodeCrypto.layer]),
      Effect.scoped
    ))
})
