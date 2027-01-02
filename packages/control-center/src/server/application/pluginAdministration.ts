import { HomeDirectoryLive, isTokenExpired } from "@knpkv/atlassian-common/profile-storage"
import { discoverAwsProfiles } from "@knpkv/codecommit-core/ConfigService/detectProfiles.js"
import * as Clock from "effect/Clock"
import * as Config from "effect/Config"
import * as Context from "effect/Context"
import type * as Digest from "effect/crypto/Digest"
import * as SecureRandom from "effect/crypto/SecureRandom"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import type * as HttpClient from "effect/http/HttpClient"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import type * as Scope from "effect/Scope"

import * as Predicate from "effect/Predicate"
import type {
  AwsRegionDiscoveryRequest,
  CreatePluginConnectionBatchResult,
  CreatePluginConnectionRequest,
  CreatePluginConnectionResponse,
  CreatePluginConnectionsResponse,
  PatchPluginConfigurationRequest,
  PatchProviderAccountRequest,
  PluginAdministrationDiagnostic,
  PluginConfiguration,
  PluginConfigurationMetadata,
  PluginConfigurationPatchValue,
  PluginConnectionAdministration,
  PluginConnectionIdentity,
  PluginConnectionSetupFailureClass,
  PluginConnectionSummary,
  PluginConnectionTestResult,
  PluginCredentialReplacement,
  ProviderAccountSummary,
  RedactedPluginConfigurationValue
} from "../../api/plugins.js"
import { CreatePluginConnectionValue, PluginConfigurationKey } from "../../api/plugins.js"
import type { PluginHealth } from "../../domain/freshness.js"
import type { PluginConnectionId, ProviderAccountId, WorkspaceId } from "../../domain/identifiers.js"
import { NegotiatedPluginDescriptorV1 } from "../../domain/plugins/descriptor.js"
import type { PluginDiscoveryV1 } from "../../domain/plugins/discovery.js"
import {
  ApplicationConflict,
  ApplicationInvalidRequest,
  type ApplicationRateLimited,
  type ApplicationResourceNotFound,
  ApplicationServiceUnavailable,
  PluginAdministration,
  type PluginAdministrationService
} from "../api/ApplicationServices.js"
import { Persistence, type PersistenceOperationFailure } from "../persistence/Persistence.js"
import type { PluginConnectionRecord, ProviderAccountRecord } from "../persistence/repositories/models.js"
import { PluginConnectionDisplayName, ProviderAccountDisplayName } from "../persistence/repositories/models.js"
import type { StoredPluginConfigurationValue } from "../persistence/repositories/pluginConfigurationModels.js"
import {
  StoredPluginConfiguration,
  StoredPluginConfigurationKey
} from "../persistence/repositories/pluginConfigurationModels.js"
import {
  type AtlassianOAuthGrantOperations,
  makeAtlassianOAuthGrants
} from "../plugins/atlassian/AtlassianOAuthGrants.js"
import { discoverAtlassianProfiles, loadAtlassianProfile } from "../plugins/atlassian/AtlassianProfiles.js"
import { firstPartyService, firstPartyServiceCatalog } from "../plugins/catalog/firstPartyServiceCatalog.js"
import { type PluginFailure, pluginFailureClass, pluginFailureSafeMessage } from "../plugins/failures.js"
import { supportsFirstPartySynchronization } from "../plugins/firstPartySynchronization.js"
import { negotiatePluginDescriptorV1 } from "../plugins/negotiation.js"
import { PluginConnection } from "../plugins/PluginConnection.js"
import type { PluginConnectionMapV1 } from "../plugins/PluginConnectionMap.js"
import { DomainEventWakeups } from "../runtime/DomainEventWakeups.js"
import { SecretRef } from "../secrets/SecretRef.js"
import { SecretStore } from "../secrets/SecretStore.js"
import { AwsRegionDiscovery } from "./awsRegionDiscovery.js"
import { AwsResourceDiscovery, awsResourceDiscoveryLayer } from "./awsResourceDiscovery.js"
import { assertConnectionOwnership, materializeConnectionOwnership } from "./connectionOwnership.js"
import { mapPersistenceRead, mapPersistenceReadError, mapPersistenceWriteError } from "./errors.js"
import { appendPortfolioInvalidation } from "./portfolioInvalidation.js"

const MAXIMUM_PLUGIN_CONNECTIONS = 100
const MAXIMUM_PROVIDER_ACCOUNTS = 100
const MAXIMUM_FOLLOWED_RESOURCES = 100
const MAXIMUM_DISCOVERED_AWS_PROFILES = 100
const MAXIMUM_DISCOVERED_ATLASSIAN_PROFILES = 100
const MAXIMUM_CONNECTION_TEST_MESSAGE_LENGTH = 200
const secretEncoder = new TextEncoder()
const secretDecoder = new TextDecoder("utf-8", { fatal: true })

const mapAdministrationWriteError = (
  error:
    | ApplicationConflict
    | ApplicationInvalidRequest
    | ApplicationResourceNotFound
    | ApplicationServiceUnavailable
    | PersistenceOperationFailure
) => {
  // Application errors pass through; every persistence failure goes to the shared write mapping.
  if (
    error._tag === "ApplicationConflict" ||
    error._tag === "ApplicationInvalidRequest" ||
    error._tag === "ApplicationResourceNotFound" ||
    error._tag === "ApplicationServiceUnavailable"
  ) return error
  return mapPersistenceWriteError(error)
}

type AtlassianProviderId = Extract<PluginConnectionRecord["providerId"], "jira" | "confluence">
type AtlassianConfigurationValue =
  | CreatePluginConnectionValue
  | PluginConfigurationPatchValue
  | StoredPluginConfigurationValue
type PluginAdministrationOAuthRequirements =
  | Digest.Digest
  | SecureRandom.SecureRandom
  | DomainEventWakeups
  | FileSystem.FileSystem
  | HttpClient.HttpClient
  | Path.Path
  | Persistence
  | Scope.Scope
  | SecretStore

const isAtlassianProvider = (
  providerId: PluginConnectionRecord["providerId"]
): providerId is AtlassianProviderId => providerId === "jira" || providerId === "confluence"

const configuredText = (
  values: ReadonlyArray<AtlassianConfigurationValue>,
  key: string
): string | null => {
  const value = values.find((candidate) => candidate.key === key)
  return value !== undefined && (value._tag === "text" || value._tag === "url")
    ? value.value
    : null
}

const rejectBoundAtlassianIdentityChange = Effect.fn(
  "PluginAdministration.rejectBoundAtlassianIdentityChange"
)(function*(
  connection: PluginConnectionRecord,
  current: ReadonlyArray<StoredPluginConfigurationValue>,
  replacement: ReadonlyArray<PluginConfigurationPatchValue>
) {
  if (!isAtlassianProvider(connection.providerId) || connection.followedResourceId === null) return
  const identityKeys = connection.providerId === "jira"
    ? ["webBaseUrl", "siteId", "projectId"]
    : ["siteBaseUrl", "siteId", "spaceId"]
  if (identityKeys.some((key) => configuredText(current, key) !== configuredText(replacement, key))) {
    return yield* new ApplicationInvalidRequest()
  }
})

const validateAtlassianOAuthProfile = Effect.fn("PluginAdministration.validateAtlassianOAuthProfile")(function*(
  providerId: PluginConnectionRecord["providerId"],
  values: ReadonlyArray<AtlassianConfigurationValue>,
  fileSystem: FileSystem.FileSystem,
  path: Path.Path
) {
  if (!isAtlassianProvider(providerId) || configuredText(values, "authMode") !== "oauth") return
  const profileId = configuredText(values, "oauthProfileId")
  const siteUrl = configuredText(values, providerId === "jira" ? "webBaseUrl" : "siteBaseUrl")
  if (profileId === null || siteUrl === null) return yield* new ApplicationInvalidRequest()
  const profile = yield* loadAtlassianProfile(providerId, profileId).pipe(
    Effect.provide([
      HomeDirectoryLive,
      Layer.succeed(FileSystem.FileSystem, fileSystem),
      Layer.succeed(Path.Path, path)
    ]),
    Effect.mapError(() => new ApplicationInvalidRequest())
  )
  if (profile === null || isTokenExpired(profile.token, 0)) return yield* new ApplicationInvalidRequest()
  const expectedSite = yield* Schema.decodeUnknownEffect(Schema.URLFromString)(siteUrl).pipe(
    Effect.mapError(() => new ApplicationInvalidRequest())
  )
  const profileSite = yield* Schema.decodeUnknownEffect(Schema.URLFromString)(profile.token.site_url).pipe(
    Effect.mapError(() => new ApplicationInvalidRequest())
  )
  if (
    profileSite.origin !== expectedSite.origin ||
    profile.token.cloud_id !== configuredText(values, "siteId")
  ) {
    return yield* new ApplicationInvalidRequest()
  }
})

const invalidateAtlassianOAuthProfileRuntimes = Effect.fn(
  "PluginAdministration.invalidateAtlassianOAuthProfileRuntimes"
)(function*(
  persistence: Persistence["Service"],
  secrets: SecretStore["Service"],
  pluginConnections: PluginConnectionMapV1 | null,
  workspaceId: WorkspaceId,
  profileId: string
) {
  if (pluginConnections === null) return
  const connections = yield* persistence.pluginConnections.list(workspaceId).pipe(
    Effect.mapError(() => unavailable())
  )
  if (connections.length > MAXIMUM_PLUGIN_CONNECTIONS) return yield* unavailable()
  for (const connection of connections) {
    if (!isAtlassianProvider(connection.providerId)) continue
    const configuration = yield* persistence.pluginConfigurations.get(
      workspaceId,
      connection.pluginConnectionId
    ).pipe(Effect.mapError(() => unavailable()))
    if (Option.isNone(configuration) || configuredText(configuration.value.values, "authMode") !== "oauth") continue
    const storedProfile = configuration.value.values.find(({ key }) => key === "oauthProfileId")
    const usesCompletedProfile = storedProfile?._tag === "text"
      ? storedProfile.value === profileId
      : storedProfile?._tag === "secret-reference"
      ? yield* Effect.scoped(
        secrets.resolve(storedProfile.ref).pipe(
          Effect.flatMap((lease) =>
            lease.withBytes((bytes) =>
              Effect.try({
                try: () => secretDecoder.decode(bytes) === profileId,
                catch: () => unavailable()
              })
            )
          ),
          Effect.catchTag("SecretNotFoundError", () => Effect.succeed(false)),
          Effect.mapError(() => unavailable())
        )
      )
      : false
    if (usesCompletedProfile) {
      yield* pluginConnections.invalidate({ workspaceId, pluginConnectionId: connection.pluginConnectionId })
    }
  }
})

const validateStoredAtlassianAuthentication = Effect.fn(
  "PluginAdministration.validateStoredAtlassianAuthentication"
)(function*(
  providerId: PluginConnectionRecord["providerId"],
  descriptor: typeof NegotiatedPluginDescriptorV1.Type,
  values: ReadonlyArray<StoredPluginConfigurationValue>,
  secrets: SecretStore["Service"],
  fileSystem: FileSystem.FileSystem,
  path: Path.Path
) {
  if (
    !isAtlassianProvider(providerId) ||
    (descriptor.descriptor.pluginId !== "dev.knpkv.jira.read" &&
      descriptor.descriptor.pluginId !== "dev.knpkv.confluence")
  ) return
  const authMode = configuredText(values, "authMode")
  const valuesByKey = new Map<string, StoredPluginConfigurationValue>(
    values.map((value) => [value.key, value])
  )
  const hasCredential = (key: string): boolean => valuesByKey.get(key)?._tag === "secret-reference"
  const usesLegacyAuthentication = descriptor.descriptor.configurationFields.every(
    ({ key }) => key !== "authMode" && key !== "oauthProfileId"
  )
  if (authMode === null && usesLegacyAuthentication) {
    const email = valuesByKey.get("email")
    if ((email?._tag !== "text" && email?._tag !== "secret-reference") || !hasCredential("apiToken")) {
      return yield* new ApplicationInvalidRequest()
    }
    return
  }
  if (authMode === "api-token") {
    if (!hasCredential("email") || !hasCredential("apiToken") || valuesByKey.has("oauthProfileId")) {
      return yield* new ApplicationInvalidRequest()
    }
    return
  }
  if (
    authMode !== "oauth" ||
    !hasCredential("oauthProfileId") ||
    valuesByKey.has("email") ||
    valuesByKey.has("apiToken")
  ) {
    return yield* new ApplicationInvalidRequest()
  }
  const storedProfile = valuesByKey.get("oauthProfileId")
  if (storedProfile?._tag !== "secret-reference") return yield* new ApplicationInvalidRequest()
  const profileId = yield* Effect.scoped(
    secrets.resolve(storedProfile.ref).pipe(
      Effect.flatMap((lease) =>
        lease.withBytes((bytes) =>
          Effect.try({
            try: () => secretDecoder.decode(bytes),
            catch: () => new ApplicationInvalidRequest()
          })
        )
      )
    )
  ).pipe(Effect.mapError(() => new ApplicationInvalidRequest()))
  yield* validateAtlassianOAuthProfile(
    providerId,
    values.map((value) => value.key === "oauthProfileId" ? { _tag: "text", key: value.key, value: profileId } : value),
    fileSystem,
    path
  )
})

const decodeNegotiatedDescriptor = (descriptorJson: string) => {
  const json = Schema.decodeUnknownResult(Schema.fromJsonString(Schema.Unknown))(descriptorJson)
  return Result.isSuccess(json)
    ? Schema.decodeUnknownResult(NegotiatedPluginDescriptorV1)(json.success)
    : json
}

const unavailable = (): ApplicationServiceUnavailable => new ApplicationServiceUnavailable({ retryAt: null })

const readRuntime = (
  persistence: Persistence["Service"],
  workspaceId: WorkspaceId,
  pluginConnectionId: PluginConnectionId
) =>
  persistence.pluginRuntime.getRuntime(workspaceId, pluginConnectionId).pipe(
    Effect.mapError(() => unavailable())
  )

const connectionSummary = Effect.fn("PluginAdministration.connectionSummary")(function*(
  persistence: Persistence["Service"],
  connection: PluginConnectionRecord
) {
  const runtime = yield* persistence.pluginRuntime.getRuntime(
    connection.workspaceId,
    connection.pluginConnectionId
  ).pipe(
    Effect.map(Option.some),
    Effect.catchTag("RecordNotFoundError", () => Effect.succeed(Option.none())),
    Effect.mapError(() => unavailable())
  )
  const supportsSynchronization = Option.match(runtime, {
    onNone: () => false,
    onSome: ({ descriptorJson }) => {
      const descriptor = decodeNegotiatedDescriptor(descriptorJson)
      return Result.isSuccess(descriptor) &&
        supportsFirstPartySynchronization(connection.providerId, descriptor.success)
    }
  })
  return {
    pluginConnectionId: connection.pluginConnectionId,
    providerAccountId: connection.providerAccountId,
    followedResourceId: connection.followedResourceId,
    providerId: connection.providerId,
    displayName: connection.displayName,
    isEnabled: connection.isEnabled,
    supportsSynchronization,
    health: connection.isEnabled
      ? Option.isSome(runtime) ? runtime.value.health : null
      : { _tag: "disabled", checkedAt: connection.updatedAt },
    ...(Option.isSome(runtime) && { runtimeRevision: runtime.value.revision }),
    updatedAt: connection.updatedAt
  } satisfies PluginConnectionSummary
})

const listPluginConnections = Effect.fn("PluginAdministration.listConnections")(function*(
  persistence: Persistence["Service"],
  workspaceId: WorkspaceId
) {
  const connections = yield* persistence.pluginConnections.list(workspaceId).pipe(
    Effect.mapError(() => unavailable())
  )
  if (connections.length > MAXIMUM_PLUGIN_CONNECTIONS) return yield* unavailable()
  const summaries: Array<PluginConnectionSummary> = []
  for (const connection of connections) {
    const summary = yield* connectionSummary(persistence, connection)
    summaries.push(summary)
  }
  return summaries
})

const providerAccountSummary = Effect.fn("PluginAdministration.providerAccountSummary")(function*(
  persistence: Persistence["Service"],
  workspaceId: WorkspaceId,
  account: ProviderAccountRecord
) {
  const resources = yield* persistence.providerAccounts.listResources(
    workspaceId,
    account.providerAccountId
  ).pipe(Effect.mapError(() => unavailable()))
  if (resources.length > MAXIMUM_FOLLOWED_RESOURCES) return yield* unavailable()
  return {
    providerAccountId: account.providerAccountId,
    providerFamily: account.providerFamily,
    displayName: account.displayName,
    providerImmutableId: account.vendorAccountId,
    revision: account.revision,
    resources: resources
      .map((resource) => ({
        followedResourceId: resource.followedResourceId,
        providerId: resource.providerId,
        displayName: resource.displayName,
        providerImmutableId: resource.vendorResourceId,
        isEnabled: resource.isEnabled
      }))
      .sort((left, right) => left.displayName.localeCompare(right.displayName))
  } satisfies ProviderAccountSummary
})

const listProviderAccounts = Effect.fn("PluginAdministration.listProviderAccounts")(function*(
  persistence: Persistence["Service"],
  workspaceId: WorkspaceId
) {
  const accounts = yield* persistence.providerAccounts.list(workspaceId).pipe(
    Effect.mapError(() => unavailable())
  )
  if (accounts.length > MAXIMUM_PROVIDER_ACCOUNTS) return yield* unavailable()
  const summaries: Array<ProviderAccountSummary> = []
  for (const account of accounts) {
    const summary = yield* providerAccountSummary(persistence, workspaceId, account)
    summaries.push(summary)
  }
  return summaries.sort((left, right) => left.displayName.localeCompare(right.displayName))
})

const requireConnection = (
  persistence: Persistence["Service"],
  workspaceId: WorkspaceId,
  pluginConnectionId: PluginConnectionId
) => mapPersistenceRead(persistence.pluginConnections.get(workspaceId, pluginConnectionId))

const setBoundResourceEnabled = Effect.fn("PluginAdministration.setBoundResourceEnabled")(function*(
  persistence: Persistence["Service"],
  workspaceId: WorkspaceId,
  followedResourceId: PluginConnectionRecord["followedResourceId"],
  isEnabled: boolean,
  updatedAt: PluginConnectionRecord["updatedAt"]
) {
  if (followedResourceId === null) return
  const resource = yield* persistence.providerAccounts.getResource(workspaceId, followedResourceId)
  if (resource.isEnabled === isEnabled) return
  yield* persistence.providerAccounts.updateResourceMetadata(workspaceId, followedResourceId, {
    displayName: resource.displayName,
    isEnabled,
    expectedRevision: resource.revision,
    updatedAt
  })
})

const setConnectionEnabled = Effect.fn("PluginAdministration.setConnectionEnabled")(function*(
  persistence: Persistence["Service"],
  secureRandom: SecureRandom.SecureRandom["Service"],
  wakeups: DomainEventWakeups["Service"],
  pluginConnections: PluginConnectionMapV1 | null,
  workspaceId: WorkspaceId,
  pluginConnectionId: PluginConnectionId,
  isEnabled: boolean
) {
  const current = yield* requireConnection(persistence, workspaceId, pluginConnectionId)
  if (current.isEnabled === isEnabled) return yield* connectionSummary(persistence, current)
  if (isEnabled && pluginConnections === null) return yield* unavailable()
  const updatedAt = yield* DateTime.now
  const updated = yield* Effect.uninterruptible(
    persistence.transact(Effect.gen(function*() {
      const changed = yield* persistence.pluginConnections.updateMetadata(workspaceId, pluginConnectionId, {
        displayName: current.displayName,
        isEnabled,
        expectedRevision: current.revision,
        updatedAt
      })
      yield* setBoundResourceEnabled(persistence, workspaceId, current.followedResourceId, isEnabled, updatedAt)
      yield* appendPortfolioInvalidation({
        workspaceId,
        pluginConnectionId,
        releaseId: null,
        occurredAt: updatedAt,
        reason: "plugin-health",
        ...(!isEnabled && { health: { _tag: "disabled", checkedAt: updatedAt } satisfies PluginHealth })
      }).pipe(
        Effect.provideService(SecureRandom.SecureRandom, secureRandom),
        Effect.provideService(Persistence, persistence)
      )
      return changed
    })).pipe(
      Effect.mapError(mapPersistenceWriteError),
      Effect.tap(() =>
        pluginConnections === null
          ? Effect.void
          : pluginConnections.invalidate({ workspaceId, pluginConnectionId })
      ),
      Effect.tap(() => wakeups.notify(workspaceId))
    )
  )
  return yield* connectionSummary(persistence, updated)
})

/**
 * What kind of identity a connection test proved: the workspace when the provider named no account,
 * otherwise a signed-in user for Atlassian and Clockify, or an AWS account.
 */
export const identityKind = (input: {
  readonly providerId: PluginConnectionRecord["providerId"]
  readonly accountDiscovered: boolean
}): PluginConnectionIdentity["kind"] => {
  if (!input.accountDiscovered) return "workspace"
  switch (input.providerId) {
    case "jira":
    case "confluence":
    case "clockify":
      return "user"
    case "codecommit":
    case "codepipeline":
      return "account"
  }
}

const identityLabel = (providerId: PluginConnectionRecord["providerId"]): string => {
  switch (providerId) {
    case "jira":
    case "confluence":
      return "Atlassian user"
    case "codecommit":
    case "codepipeline":
      return "AWS account"
    case "clockify":
      return "Clockify user"
  }
}

const failureMessage = (failure: PluginFailure): string => {
  switch (failure._tag) {
    case "PluginAuthenticationFailure":
      return "The provider rejected these credentials."
    case "PluginAuthorizationFailure":
      return "These credentials cannot perform the connection check."
    case "PluginRateLimitFailure":
      return "The provider rate limit has been reached."
    case "PluginTimeoutFailure":
      return "The provider did not respond before the connection timed out."
    case "PluginMalformedResponseFailure":
      return "The provider returned an unexpected identity response."
    case "PluginOutageFailure":
      return "The provider is currently unavailable."
    case "PluginCancellationFailure":
      return "The connection check was interrupted."
    case "PluginConfigurationFailure":
      return pluginFailureSafeMessage(failure)
    case "PluginConflictFailure":
    case "PluginUnsupportedCapabilityFailure":
    case "PluginUnknownOutcomeFailure":
      return "The connection could not be verified."
  }
}

const elapsedMilliseconds = (startedAt: bigint, finishedAt: bigint): number =>
  Math.max(0, Number((finishedAt - startedAt) / 1_000_000n))

const boundedConnectionTestMessage = (message: string): string =>
  message.slice(0, MAXIMUM_CONNECTION_TEST_MESSAGE_LENGTH).trimEnd()

type LiveConnectionTestOutcome =
  | { readonly _tag: "reported-failure"; readonly health: PluginHealth }
  | {
    readonly _tag: "discovered"
    readonly discovery: PluginDiscoveryV1
    readonly health: Extract<PluginHealth, { readonly _tag: "healthy" }>
  }

interface ConnectionTestWithDiscovery {
  readonly test: PluginConnectionTestResult
  readonly discovery: PluginDiscoveryV1 | null
}

const connectionTestWithDiscovery = (
  test: PluginConnectionTestResult,
  discovery: PluginDiscoveryV1 | null = null
): ConnectionTestWithDiscovery => ({ test, discovery })

const testPluginConnection = Effect.fn("PluginAdministration.testConnection")(function*(
  persistence: Persistence["Service"],
  pluginConnections: PluginConnectionMapV1 | null,
  workspaceId: WorkspaceId,
  pluginConnectionId: PluginConnectionId,
  allowTransactionallyEnabled: boolean = false
) {
  const record = yield* requireConnection(persistence, workspaceId, pluginConnectionId)
  const startedAt = yield* Clock.currentTimeNanos
  if (record.isEnabled !== true && !allowTransactionallyEnabled) {
    const checkedAtMillis = yield* Clock.currentTimeMillis
    const finishedAt = yield* Clock.currentTimeNanos
    return connectionTestWithDiscovery({
      _tag: "failed",
      pluginConnectionId,
      providerId: record.providerId,
      checkedAt: DateTime.makeUnsafe(checkedAtMillis),
      latencyMilliseconds: elapsedMilliseconds(startedAt, finishedAt),
      failureClass: "unknown",
      retryAt: null,
      safeMessage: "This connection is disabled."
    })
  }
  if (pluginConnections === null) return yield* unavailable()

  const outcome = yield* Effect.scoped(
    Effect.gen(function*() {
      const context = yield* pluginConnections.contextEffect({ workspaceId, pluginConnectionId })
      const connection = Context.get(context, PluginConnection)
      const health = yield* connection.health
      if (health._tag !== "healthy") {
        return { _tag: "reported-failure", health } satisfies LiveConnectionTestOutcome
      }
      const discovery = yield* connection.discover
      return { _tag: "discovered", discovery, health } satisfies LiveConnectionTestOutcome
    })
  ).pipe(Effect.result)
  const finishedAt = yield* Clock.currentTimeNanos
  const latencyMilliseconds = elapsedMilliseconds(startedAt, finishedAt)
  const checkedAtMillis = yield* Clock.currentTimeMillis
  const checkedAt = DateTime.makeUnsafe(checkedAtMillis)

  if (Result.isFailure(outcome)) {
    const failure = outcome.failure
    yield* Effect.logWarning("Plugin connection test failed").pipe(
      Effect.annotateLogs({
        pluginConnectionId,
        providerId: record.providerId,
        failure: failure._tag,
        ...("operation" in failure && { operation: failure.operation }),
        ...("diagnosticCode" in failure && { diagnosticCode: failure.diagnosticCode })
      })
    )
    return connectionTestWithDiscovery({
      _tag: "failed",
      pluginConnectionId,
      providerId: record.providerId,
      checkedAt,
      latencyMilliseconds,
      failureClass: pluginFailureClass(failure),
      retryAt: failure._tag === "PluginRateLimitFailure" ? failure.retryAt : null,
      safeMessage: failureMessage(failure)
    })
  }
  if (outcome.success._tag === "reported-failure") {
    const health = outcome.success.health
    return connectionTestWithDiscovery({
      _tag: "failed",
      pluginConnectionId,
      providerId: record.providerId,
      checkedAt: health.checkedAt,
      latencyMilliseconds,
      failureClass: health._tag === "disabled" ? "unknown" : health.failureClass,
      retryAt: health._tag === "disabled" ? null : health.retryAt,
      safeMessage: health._tag === "disabled"
        ? "This connection is disabled."
        : boundedConnectionTestMessage(health.safeMessage)
    })
  }

  const discoveredIdentity = outcome.success.discovery.account ?? outcome.success.discovery.workspace
  if (discoveredIdentity === null) {
    return connectionTestWithDiscovery({
      _tag: "failed",
      pluginConnectionId,
      providerId: record.providerId,
      checkedAt: outcome.success.health.checkedAt,
      latencyMilliseconds,
      failureClass: "malformed-response",
      retryAt: null,
      safeMessage: "The provider did not return a usable account identity."
    }, outcome.success.discovery)
  }
  const identity = {
    kind: identityKind({
      providerId: record.providerId,
      accountDiscovered: outcome.success.discovery.account !== null
    }),
    label: identityLabel(record.providerId),
    displayName: discoveredIdentity.displayName,
    providerImmutableId: discoveredIdentity.providerImmutableId
  } satisfies PluginConnectionIdentity
  return connectionTestWithDiscovery({
    _tag: "healthy",
    pluginConnectionId,
    providerId: record.providerId,
    checkedAt: outcome.success.health.checkedAt,
    latencyMilliseconds,
    identity
  }, outcome.success.discovery)
})

const metadata = Effect.fn("PluginAdministration.metadata")(function*(
  persistence: Persistence["Service"],
  workspaceId: WorkspaceId,
  pluginConnectionId: PluginConnectionId
) {
  yield* requireConnection(persistence, workspaceId, pluginConnectionId)
  const negotiated = yield* negotiatedDescriptor(persistence, workspaceId, pluginConnectionId)
  return {
    pluginConnectionId,
    pluginId: negotiated.descriptor.pluginId,
    contractVersion: negotiated.descriptor.contractVersion,
    adapterVersion: negotiated.descriptor.adapterVersion,
    configurationFields: negotiated.descriptor.configurationFields,
    capabilities: negotiated.capabilities
  } satisfies PluginConfigurationMetadata
})

const negotiatedDescriptor = Effect.fn("PluginAdministration.negotiatedDescriptor")(function*(
  persistence: Persistence["Service"],
  workspaceId: WorkspaceId,
  pluginConnectionId: PluginConnectionId
) {
  const connection = yield* requireConnection(persistence, workspaceId, pluginConnectionId)
  const runtime = yield* persistence.pluginRuntime.getRuntime(workspaceId, pluginConnectionId).pipe(
    Effect.map(Option.some),
    Effect.catchTag("RecordNotFoundError", () => Effect.succeed(Option.none())),
    Effect.mapError(() => unavailable())
  )
  if (Option.isSome(runtime)) {
    const negotiated = decodeNegotiatedDescriptor(runtime.value.descriptorJson)
    if (Result.isFailure(negotiated)) return yield* unavailable()
    return negotiated.success
  }
  const catalog = firstPartyService(connection.providerId)
  if (catalog === undefined) return yield* unavailable()
  return yield* negotiatePluginDescriptorV1(catalog.rawDescriptor).pipe(
    Effect.mapError(() => unavailable())
  )
})

const redactValue = Effect.fn("PluginAdministration.redactValue")(function*(
  secrets: SecretStore["Service"],
  value: StoredPluginConfigurationValue
) {
  const key = yield* Schema.decodeUnknownEffect(PluginConfigurationKey)(value.key).pipe(
    Effect.mapError(() => unavailable())
  )
  if (value._tag === "secret-reference") {
    const resolution = yield* Effect.scoped(secrets.resolve(value.ref).pipe(Effect.asVoid)).pipe(Effect.result)
    if (Result.isFailure(resolution) && resolution.failure._tag !== "SecretNotFoundError") {
      return yield* unavailable()
    }
    return {
      _tag: "secret-reference",
      key,
      state: Result.isSuccess(resolution) ? "configured" : "missing"
    } satisfies RedactedPluginConfigurationValue
  }
  return { ...value, key } satisfies RedactedPluginConfigurationValue
})

const configuration = Effect.fn("PluginAdministration.configuration")(function*(
  persistence: Persistence["Service"],
  secrets: SecretStore["Service"],
  workspaceId: WorkspaceId,
  pluginConnectionId: PluginConnectionId
) {
  const connection = yield* requireConnection(persistence, workspaceId, pluginConnectionId)
  const descriptor = yield* negotiatedDescriptor(persistence, workspaceId, pluginConnectionId)
  const credentialKeys = new Set<string>(
    firstPartyService(connection.providerId)?.metadata.configurationFields
      .filter(({ scope }) => scope === "credential")
      .map(({ key }) => key) ?? []
  )
  const current = yield* persistence.pluginConfigurations.get(workspaceId, pluginConnectionId).pipe(
    Effect.mapError(mapPersistenceReadError)
  )
  const storedValues = Option.isSome(current)
    ? yield* Effect.forEach(current.value.values, (value) => redactValue(secrets, value))
    : []
  const valuesByKey = new Map<string, RedactedPluginConfigurationValue>(
    storedValues.map((value) => [value.key, value])
  )
  const values: Array<RedactedPluginConfigurationValue> = []
  for (const field of descriptor.descriptor.configurationFields) {
    const stored = valuesByKey.get(field.key)
    if (
      stored !== undefined &&
      ((stored._tag === field._tag && !credentialKeys.has(field.key)) ||
        (credentialKeys.has(field.key) && stored._tag === "secret-reference"))
    ) {
      values.push(stored)
    } else if (field._tag === "secret-reference" || credentialKeys.has(field.key)) {
      const key = yield* Schema.decodeUnknownEffect(PluginConfigurationKey)(field.key).pipe(
        Effect.mapError(() => unavailable())
      )
      values.push({
        _tag: "secret-reference",
        key,
        state: stored === undefined ? "missing" : "configured"
      })
    }
  }
  if (Option.isNone(current)) {
    return {
      pluginConnectionId,
      revision: 0,
      values,
      updatedAt: null
    } satisfies PluginConfiguration
  }
  return {
    pluginConnectionId,
    revision: current.value.revision,
    values,
    updatedAt: current.value.updatedAt
  } satisfies PluginConfiguration
})

const administrationDiagnostics = (
  connection: PluginConnectionSummary,
  configured: PluginConfiguration,
  synchronization: PluginConnectionAdministration["synchronization"]
): ReadonlyArray<PluginAdministrationDiagnostic> => {
  const diagnostics: Array<PluginAdministrationDiagnostic> = []
  const missingCredential = configured.values.some(
    (value) => value._tag === "secret-reference" && value.state === "missing"
  )
  if (missingCredential) {
    diagnostics.push({
      code: "connection-credentials-missing",
      severity: "critical",
      summary: "One or more local credential or profile references are unavailable.",
      observedAt: configured.updatedAt
    })
  }
  if (connection.health === null) {
    diagnostics.push({
      code: "connection-health-unverified",
      severity: "warning",
      summary: "The connection has not produced a current health result.",
      observedAt: connection.updatedAt
    })
  } else {
    switch (connection.health._tag) {
      case "healthy":
        diagnostics.push({
          code: "connection-healthy",
          severity: "information",
          summary: "The provider connection is healthy.",
          observedAt: connection.health.checkedAt
        })
        break
      case "degraded":
        diagnostics.push({
          code: `connection-degraded-${connection.health.failureClass}`,
          severity: "warning",
          summary: connection.health.safeMessage,
          observedAt: connection.health.checkedAt
        })
        break
      case "unavailable":
        diagnostics.push({
          code: `connection-unavailable-${connection.health.failureClass}`,
          severity: "critical",
          summary: connection.health.safeMessage,
          observedAt: connection.health.checkedAt
        })
        break
      case "disabled":
        diagnostics.push({
          code: "connection-disabled",
          severity: "information",
          summary: "The connection is disabled and cannot access the provider.",
          observedAt: connection.health.checkedAt
        })
        break
    }
  }
  if (synchronization?.result === "source-unavailable" || synchronization?.result === "interrupted") {
    diagnostics.push({
      code: `connection-synchronization-${synchronization.result}`,
      severity: "warning",
      summary: synchronization.result === "source-unavailable"
        ? "The most recent synchronization could not reach the provider."
        : "The most recent synchronization was interrupted.",
      observedAt: synchronization.lastAttemptAt
    })
  }
  return diagnostics
}

const connectionAdministration = Effect.fn("PluginAdministration.connectionAdministration")(function*(
  persistence: Persistence["Service"],
  secrets: SecretStore["Service"],
  synchronizationState: PluginAdministrationService["synchronization"],
  workspaceId: WorkspaceId,
  pluginConnectionId: PluginConnectionId
) {
  const connection = yield* requireConnection(persistence, workspaceId, pluginConnectionId)
  const [summary, configured, configurationMetadata] = yield* Effect.all([
    connectionSummary(persistence, connection),
    configuration(persistence, secrets, workspaceId, pluginConnectionId),
    metadata(persistence, workspaceId, pluginConnectionId)
  ])
  const synchronization = summary.supportsSynchronization && synchronizationState !== undefined
    ? yield* synchronizationState({ workspaceId, pluginConnectionId })
    : null
  const catalog = firstPartyService(connection.providerId)
  const credentialFields = catalog?.metadata.configurationFields.filter(({ scope }) => scope === "credential") ?? []
  return {
    connection: summary,
    configuration: configured,
    metadata: configurationMetadata,
    credentialFields,
    permissions: configurationMetadata.capabilities.map(({ capabilityId, version }) => ({
      capabilityId,
      version,
      state: summary.isEnabled ? "available" : "disabled"
    })),
    schedule: {
      mode: summary.supportsSynchronization ? "manual" : "unsupported",
      nextRunAt: null
    },
    synchronization,
    diagnostics: administrationDiagnostics(summary, configured, synchronization)
  } satisfies PluginConnectionAdministration
})

const matchesField = (
  field: typeof NegotiatedPluginDescriptorV1.Type["descriptor"]["configurationFields"][number],
  value: PluginConfigurationPatchValue,
  credentialKeys: ReadonlySet<string>
): boolean => {
  if (field.key !== value.key) return false
  if (credentialKeys.has(field.key)) return value._tag === "secret-reference"
  if (field._tag !== value._tag) return false
  if (field._tag === "integer" && value._tag === "integer") {
    return (field.minimum === null || value.value >= field.minimum) &&
      (field.maximum === null || value.value <= field.maximum)
  }
  if (field._tag === "select" && value._tag === "select") {
    return field.options.some(({ value: option }) => option === value.value)
  }
  return true
}

const validatePatch = Effect.fn("PluginAdministration.validatePatch")(function*(
  descriptor: typeof NegotiatedPluginDescriptorV1.Type,
  patch: PatchPluginConfigurationRequest,
  credentialKeys: ReadonlySet<string>
) {
  const valuesByKey = new Map<string, PluginConfigurationPatchValue>(
    patch.values.map((value) => [value.key, value])
  )
  for (const field of descriptor.descriptor.configurationFields) {
    const value = valuesByKey.get(field.key)
    const clearsRequiredSecret = field.required &&
      value?._tag === "secret-reference" &&
      value.operation._tag === "clear"
    if (
      (field.required && value === undefined) ||
      clearsRequiredSecret ||
      (value !== undefined && !matchesField(field, value, credentialKeys))
    ) {
      return yield* new ApplicationInvalidRequest()
    }
  }
  if (
    patch.values.some((value) => !descriptor.descriptor.configurationFields.some((field) => field.key === value.key))
  ) {
    return yield* new ApplicationInvalidRequest()
  }
})

const storeValue = Effect.fn("PluginAdministration.storeValue")(function*(
  secrets: SecretStore["Service"],
  currentValues: ReadonlyMap<string, StoredPluginConfigurationValue>,
  value: PluginConfigurationPatchValue,
  credentialKeys: ReadonlySet<string>
) {
  const key = yield* Schema.decodeUnknownEffect(StoredPluginConfigurationKey)(value.key).pipe(
    Effect.mapError(() => new ApplicationInvalidRequest())
  )
  if (value._tag !== "secret-reference") return { ...value, key } satisfies StoredPluginConfigurationValue
  if (value.operation._tag === "clear") return null
  let candidateReference: string
  if (value.operation._tag === "replace") {
    candidateReference = value.operation.reference
  } else {
    const currentValue = currentValues.get(value.key)
    if (currentValue?._tag === "text" && credentialKeys.has(value.key)) return currentValue
    if (currentValue?._tag !== "secret-reference") {
      return yield* new ApplicationInvalidRequest()
    }
    candidateReference = currentValue.ref
  }
  const ref = yield* Schema.decodeUnknownEffect(SecretRef)(candidateReference).pipe(
    Effect.mapError(() => new ApplicationInvalidRequest())
  )
  yield* Effect.scoped(secrets.resolve(ref).pipe(Effect.asVoid)).pipe(
    Effect.mapError((error) =>
      error._tag === "SecretNotFoundError" || error._tag === "SecretStoreInputError"
        ? new ApplicationInvalidRequest()
        : unavailable()
    )
  )
  return { _tag: "secret-reference", key, ref } satisfies StoredPluginConfigurationValue
})

const canonicalValues = Effect.fn("PluginAdministration.canonicalValues")(function*(
  secrets: SecretStore["Service"],
  currentValues: ReadonlyMap<string, StoredPluginConfigurationValue>,
  values: PatchPluginConfigurationRequest["values"],
  credentialKeys: ReadonlySet<string>
) {
  const stored: Array<StoredPluginConfigurationValue> = []
  for (const value of values) {
    const candidate = yield* storeValue(secrets, currentValues, value, credentialKeys)
    if (candidate !== null) stored.push(candidate)
  }
  stored.sort((left, right) => left.key < right.key ? -1 : left.key > right.key ? 1 : 0)
  return yield* Schema.decodeUnknownEffect(StoredPluginConfiguration)(stored).pipe(
    Effect.mapError(() => new ApplicationInvalidRequest())
  )
})

type FirstPartyCatalogEntry = NonNullable<ReturnType<typeof firstPartyService>>
type FirstPartyCatalogField = FirstPartyCatalogEntry["metadata"]["configurationFields"][number]

const valueMatchesCatalogField = (
  field: FirstPartyCatalogField,
  value: CreatePluginConnectionValue
): boolean => {
  if (field.key !== value.key || field.kind !== value._tag) return false
  if (value._tag === "integer") {
    return (field.minimum === null || value.value >= field.minimum) &&
      (field.maximum === null || value.value <= field.maximum)
  }
  return true
}

const defaultSetupValue = Effect.fn("PluginAdministration.defaultSetupValue")(function*(
  field: FirstPartyCatalogField
) {
  if (field.defaultValue === null) return yield* new ApplicationInvalidRequest()
  const candidate = field.kind === "integer"
    ? { _tag: "integer", key: field.key, value: Number(field.defaultValue) }
    : field.kind === "secret"
    ? null
    : { _tag: field.kind, key: field.key, value: field.defaultValue }
  if (candidate === null) return yield* new ApplicationInvalidRequest()
  const decoded = yield* Schema.decodeUnknownEffect(CreatePluginConnectionValue)(candidate).pipe(
    Effect.mapError(() => new ApplicationInvalidRequest())
  )
  if (!valueMatchesCatalogField(field, decoded)) return yield* new ApplicationInvalidRequest()
  return decoded
})

const validateSetup = Effect.fn("PluginAdministration.validateSetup")(function*(
  catalog: FirstPartyCatalogEntry,
  request: CreatePluginConnectionRequest
) {
  yield* negotiatePluginDescriptorV1(catalog.rawDescriptor).pipe(
    Effect.mapError(() => new ApplicationInvalidRequest())
  )
  yield* Schema.decodeUnknownEffect(PluginConnectionDisplayName)(request.displayName).pipe(
    Effect.mapError(() => new ApplicationInvalidRequest())
  )
  const valuesByKey = new Map(request.values.map((value) => [value.key, value]))
  if (request.values.some((value) => !catalog.metadata.configurationFields.some((field) => field.key === value.key))) {
    return yield* new ApplicationInvalidRequest()
  }
  const values: Array<CreatePluginConnectionValue> = []
  for (const field of catalog.metadata.configurationFields) {
    const supplied = valuesByKey.get(field.key)
    if (supplied === undefined && field.defaultValue === null && !field.required) continue
    const value = supplied ?? (yield* defaultSetupValue(field))
    if (!valueMatchesCatalogField(field, value)) return yield* new ApplicationInvalidRequest()
    if (field.isReadOnly && field.defaultValue !== String(value.value)) {
      return yield* new ApplicationInvalidRequest()
    }
    values.push(value)
  }
  if (!catalog.validatesSetup(values)) return yield* new ApplicationInvalidRequest()
  return values
})

const storeSetupValues = Effect.fn("PluginAdministration.storeSetupValues")(function*(
  secrets: SecretStore["Service"],
  catalog: FirstPartyCatalogEntry,
  values: ReadonlyArray<CreatePluginConnectionValue>,
  createdSecretReferences: Array<SecretRef>
) {
  const stored: Array<StoredPluginConfigurationValue> = []
  for (const value of values) {
    const key = yield* Schema.decodeUnknownEffect(StoredPluginConfigurationKey)(value.key).pipe(
      Effect.mapError(() => new ApplicationInvalidRequest())
    )
    const field = catalog.metadata.configurationFields.find((candidate) => candidate.key === value.key)
    if (field === undefined) return yield* new ApplicationInvalidRequest()
    if (value._tag === "secret" || field.scope === "credential") {
      if (!Predicate.isString(value.value)) return yield* new ApplicationInvalidRequest()
      const ref = yield* secrets.create(secretEncoder.encode(value.value)).pipe(
        Effect.mapError(() => unavailable())
      )
      createdSecretReferences.push(ref)
      stored.push({ _tag: "secret-reference", key, ref })
    } else {
      stored.push({ ...value, key })
    }
  }
  stored.sort((left, right) => left.key < right.key ? -1 : left.key > right.key ? 1 : 0)
  return yield* Schema.decodeUnknownEffect(StoredPluginConfiguration)(stored).pipe(
    Effect.mapError(() => new ApplicationInvalidRequest())
  )
})

const removeSetupSecrets = (
  secrets: SecretStore["Service"],
  references: ReadonlyArray<SecretRef>
): Effect.Effect<void> =>
  Effect.forEach(
    references,
    (reference) =>
      secrets.remove(reference).pipe(
        Effect.catch((error) => Effect.logWarning("Could not remove a setup secret", error))
      ),
    { discard: true }
  )

const removeCreatedSecretsUnlessConfigured = Effect.fn(
  "PluginAdministration.removeCreatedSecretsUnlessConfigured"
)(function*(
  persistence: Persistence["Service"],
  secrets: SecretStore["Service"],
  workspaceId: WorkspaceId,
  pluginConnectionId: PluginConnectionId,
  references: ReadonlyArray<SecretRef>
) {
  if (references.length === 0) return
  const current = yield* persistence.pluginConfigurations.get(workspaceId, pluginConnectionId).pipe(
    Effect.result
  )
  const configuredReferences = Result.isSuccess(current) && Option.isSome(current.success)
    ? new Set(
      current.success.value.values.flatMap((value) => value._tag === "secret-reference" ? [value.ref] : [])
    )
    : new Set<SecretRef>()
  if (references.every((reference) => configuredReferences.has(reference))) return
  yield* removeSetupSecrets(secrets, references)
})

const sweepSecretCleanup = Effect.fn("PluginAdministration.sweepSecretCleanup")(function*(
  persistence: Persistence["Service"],
  secrets: SecretStore["Service"]
) {
  const pending = yield* persistence.pluginConfigurations.pendingSecretCleanup()
  for (const { secretRef } of pending) {
    const removal = yield* secrets.remove(secretRef).pipe(
      Effect.catchTag("SecretNotFoundError", () => Effect.void),
      Effect.result
    )
    if (Result.isSuccess(removal)) {
      yield* persistence.pluginConfigurations.completeSecretCleanup(secretRef)
    } else {
      yield* Effect.logWarning("A superseded plugin credential remains queued for deletion")
    }
  }
})

const removeSetupSecretsUnlessConfigured = Effect.fn(
  "PluginAdministration.removeSetupSecretsUnlessConfigured"
)(function*(
  persistence: Persistence["Service"],
  secrets: SecretStore["Service"],
  workspaceId: WorkspaceId,
  pluginConnectionId: PluginConnectionId,
  references: ReadonlyArray<SecretRef>
) {
  const configuration = yield* persistence.pluginConfigurations.get(workspaceId, pluginConnectionId).pipe(
    Effect.result
  )
  if (Result.isSuccess(configuration) && Option.isNone(configuration.success)) {
    yield* removeSetupSecrets(secrets, references)
  }
})

const disableAfterSetupFailure = (
  persistence: Persistence["Service"],
  workspaceId: WorkspaceId,
  connection: PluginConnectionRecord
): Effect.Effect<void> =>
  persistence.transact(Effect.gen(function*() {
    yield* persistence.pluginConnections.updateMetadata(workspaceId, connection.pluginConnectionId, {
      displayName: connection.displayName,
      isEnabled: false,
      expectedRevision: connection.revision,
      updatedAt: connection.updatedAt
    })
    yield* setBoundResourceEnabled(
      persistence,
      workspaceId,
      connection.followedResourceId,
      false,
      connection.updatedAt
    )
  })).pipe(
    Effect.asVoid,
    Effect.catch((error) => Effect.logError("Could not disable a plugin connection after its setup failed", error))
  )

const persistSetupTestHealth = Effect.fn("PluginAdministration.persistSetupTestHealth")(function*(
  persistence: Persistence["Service"],
  secureRandom: SecureRandom.SecureRandom["Service"],
  wakeups: DomainEventWakeups["Service"],
  workspaceId: WorkspaceId,
  pluginConnectionId: PluginConnectionId,
  test: PluginConnectionTestResult
) {
  const health: PluginHealth = test._tag === "healthy"
    ? { _tag: "healthy", checkedAt: test.checkedAt }
    : {
      _tag: "unavailable",
      checkedAt: test.checkedAt,
      failureClass: test.failureClass,
      retryAt: test.retryAt,
      safeMessage: test.safeMessage
    }
  yield* persistence.transact(Effect.gen(function*() {
    const runtime = yield* persistence.pluginRuntime.getRuntime(workspaceId, pluginConnectionId)
    yield* persistence.pluginRuntime.recordHealth(
      workspaceId,
      pluginConnectionId,
      runtime.revision,
      health,
      test._tag === "healthy" ? 0 : runtime.consecutiveFailures + 1
    )
    yield* appendPortfolioInvalidation({
      workspaceId,
      pluginConnectionId,
      releaseId: null,
      occurredAt: test.checkedAt,
      reason: "plugin-health",
      health
    }).pipe(
      Effect.provideService(SecureRandom.SecureRandom, secureRandom),
      Effect.provideService(Persistence, persistence)
    )
  })).pipe(Effect.mapError(mapPersistenceWriteError))
  yield* wakeups.notify(workspaceId)
})

const connectAndTest = Effect.fn("PluginAdministration.connectAndTest")(function*(
  persistence: Persistence["Service"],
  secureRandom: SecureRandom.SecureRandom["Service"],
  wakeups: DomainEventWakeups["Service"],
  secrets: SecretStore["Service"],
  pluginConnections: PluginConnectionMapV1 | null,
  fileSystem: FileSystem.FileSystem,
  path: Path.Path,
  workspaceId: WorkspaceId,
  request: CreatePluginConnectionRequest
) {
  const catalog = firstPartyService(request.providerId)
  if (catalog === undefined) return yield* new ApplicationInvalidRequest()
  const setupValues = yield* validateSetup(catalog, request)
  yield* validateAtlassianOAuthProfile(request.providerId, setupValues, fileSystem, path)
  const displayName = yield* Schema.decodeUnknownEffect(PluginConnectionDisplayName)(request.displayName).pipe(
    Effect.mapError(() => new ApplicationInvalidRequest())
  )
  const createdSecretReferences: Array<SecretRef> = []

  return yield* Effect.gen(function*() {
    const values = yield* storeSetupValues(secrets, catalog, setupValues, createdSecretReferences)
    const createdAt = yield* DateTime.now
    const draft = yield* persistence.pluginConnections.createBounded(workspaceId, {
      pluginConnectionId: request.pluginConnectionId,
      providerId: request.providerId,
      displayName,
      isEnabled: false,
      createdAt,
      maximum: MAXIMUM_PLUGIN_CONNECTIONS
    }).pipe(Effect.mapError(mapPersistenceWriteError))
    const setupConfiguration = yield* persistence.pluginConfigurations.update(
      workspaceId,
      request.pluginConnectionId,
      values,
      0,
      createdAt
    ).pipe(Effect.mapError(mapPersistenceWriteError))
    yield* Effect.uninterruptible(Effect.gen(function*() {
      const runtime = yield* persistence.pluginRuntime.acceptPluginDescriptor(
        workspaceId,
        request.pluginConnectionId,
        request.providerId,
        catalog.rawDescriptor,
        0,
        createdAt
      ).pipe(Effect.mapError(mapPersistenceWriteError))
      yield* persistence.pluginRuntime.recordHealth(
        workspaceId,
        request.pluginConnectionId,
        runtime.revision,
        { _tag: "disabled", checkedAt: createdAt },
        0
      ).pipe(Effect.mapError(mapPersistenceWriteError))
    }))

    if (pluginConnections === null) return yield* unavailable()
    const enabled = yield* persistence.pluginConnections.updateMetadata(workspaceId, request.pluginConnectionId, {
      displayName: draft.displayName,
      isEnabled: true,
      expectedRevision: draft.revision,
      updatedAt: yield* DateTime.now
    }).pipe(Effect.mapError(mapPersistenceWriteError))
    let cleanupConnection = enabled

    return yield* Effect.gen(function*() {
      yield* pluginConnections.invalidate({ workspaceId, pluginConnectionId: request.pluginConnectionId })
      const tested = yield* testPluginConnection(
        persistence,
        pluginConnections,
        workspaceId,
        request.pluginConnectionId
      )
      const bound = tested.test._tag === "healthy"
        ? yield* materializeConnectionOwnership(
          persistence,
          secureRandom,
          enabled,
          tested.discovery,
          setupConfiguration.revision
        )
        : enabled
      cleanupConnection = bound
      yield* persistSetupTestHealth(
        persistence,
        secureRandom,
        wakeups,
        workspaceId,
        request.pluginConnectionId,
        tested.test
      )
      return {
        connection: yield* connectionSummary(persistence, bound),
        configuration: yield* configuration(persistence, secrets, workspaceId, request.pluginConnectionId),
        test: tested.test
      } satisfies CreatePluginConnectionResponse
    }).pipe(Effect.tapError(() => disableAfterSetupFailure(persistence, workspaceId, cleanupConnection)))
  }).pipe(
    Effect.onExit(() =>
      removeSetupSecretsUnlessConfigured(
        persistence,
        secrets,
        workspaceId,
        request.pluginConnectionId,
        createdSecretReferences
      )
    )
  )
})

const setupFailureClass = (
  failure:
    | ApplicationConflict
    | ApplicationInvalidRequest
    | ApplicationRateLimited
    | ApplicationResourceNotFound
    | ApplicationServiceUnavailable
): PluginConnectionSetupFailureClass => {
  switch (failure._tag) {
    case "ApplicationConflict":
      return "conflict"
    case "ApplicationInvalidRequest":
      return "invalid-request"
    case "ApplicationRateLimited":
      return "rate-limited"
    case "ApplicationResourceNotFound":
      return "not-found"
    case "ApplicationServiceUnavailable":
      return "service-unavailable"
  }
}

/** Construct the secret-free plugin administration adapter over durable host state. */
export const makePluginAdministrationWithConnections = Effect.fn("PluginAdministration.makeWithConnections")(function*(
  pluginConnections: PluginConnectionMapV1 | null,
  publicOrigin = "http://127.0.0.1:4173",
  atlassianOAuthGrants?: AtlassianOAuthGrantOperations
) {
  const persistence = yield* Persistence
  const secureRandom = yield* SecureRandom.SecureRandom
  const wakeups = yield* DomainEventWakeups
  const secrets = yield* SecretStore
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const awsResourceDiscovery = yield* Effect.contextWith((context: Context.Context<never>) =>
    Effect.succeed(Context.getOption(context, AwsResourceDiscovery))
  )
  const awsRegionDiscovery = yield* Effect.contextWith((context: Context.Context<never>) =>
    Effect.succeed(Context.getOption(context, AwsRegionDiscovery))
  )
  const manualSynchronization = pluginConnections === null
    ? null
    : yield* Effect.flatMap(
      Effect.promise(() => import("./manualPluginSynchronization.js")),
      ({ makeManualPluginSynchronization }) => makeManualPluginSynchronization(pluginConnections)
    )

  const patchProviderAccount = Effect.fn("PluginAdministration.patchProviderAccount")(function*(
    workspaceId: WorkspaceId,
    providerAccountId: ProviderAccountId,
    patch: PatchProviderAccountRequest
  ) {
    const displayName = yield* Schema.decodeUnknownEffect(ProviderAccountDisplayName)(patch.displayName).pipe(
      Effect.mapError(() => new ApplicationInvalidRequest())
    )
    const current = yield* persistence.providerAccounts.get(workspaceId, providerAccountId).pipe(
      Effect.mapError(mapPersistenceReadError)
    )
    if (current.revision !== patch.expectedRevision) return yield* new ApplicationConflict()
    const updated = yield* persistence.providerAccounts.updateMetadata(workspaceId, providerAccountId, {
      displayName,
      expectedRevision: current.revision,
      updatedAt: yield* DateTime.now
    }).pipe(Effect.mapError(mapPersistenceWriteError))
    yield* wakeups.notify(workspaceId)
    return yield* providerAccountSummary(persistence, workspaceId, updated)
  })

  const reauthorizeConnection = Effect.fn("PluginAdministration.reauthorizeConnection")(function*(
    workspaceId: WorkspaceId,
    pluginConnectionId: PluginConnectionId,
    expectedRevision: number,
    credentials: ReadonlyArray<PluginCredentialReplacement>
  ) {
    yield* sweepSecretCleanup(persistence, secrets).pipe(
      Effect.catch(() => Effect.logWarning("Deferred plugin credential cleanup remains queued"))
    )
    const connection = yield* requireConnection(persistence, workspaceId, pluginConnectionId)
    const catalog = firstPartyService(connection.providerId)
    if (catalog === undefined) return yield* new ApplicationInvalidRequest()
    if (pluginConnections === null) return yield* unavailable()
    const credentialFields = catalog.metadata.configurationFields.filter(({ scope }) => scope === "credential")
    const normalizedCredentials = credentials.map(({ key, value }) => {
      const field = credentialFields.find((candidate) => candidate.key === key)
      return { key, value: field?.kind === "secret" ? value : value.trim() }
    })
    const replacementKeys = new Set(normalizedCredentials.map(({ key }) => key))
    if (
      normalizedCredentials.length === 0 ||
      replacementKeys.size !== normalizedCredentials.length ||
      normalizedCredentials.some(
        ({ key, value }) => value.length === 0 || !credentialFields.some((field) => field.key === key)
      )
    ) return yield* new ApplicationInvalidRequest()
    const current = yield* persistence.pluginConfigurations.get(workspaceId, pluginConnectionId).pipe(
      Effect.mapError(mapPersistenceReadError)
    )
    const currentRevision = Option.isSome(current) ? current.value.revision : 0
    if (currentRevision !== expectedRevision) return yield* new ApplicationConflict()
    const descriptor = yield* negotiatedDescriptor(persistence, workspaceId, pluginConnectionId)
    const replacementsByKey = new Map<string, PluginCredentialReplacement>(
      normalizedCredentials.map((replacement) => [replacement.key, replacement])
    )
    const validationValues: Array<AtlassianConfigurationValue> = [
      ...(Option.isSome(current)
        ? current.value.values.filter(({ key }) => !replacementsByKey.has(key))
        : []),
      ...normalizedCredentials.map(({ key, value }): AtlassianConfigurationValue => ({
        _tag: "text",
        key,
        value
      }))
    ]
    yield* validateAtlassianOAuthProfile(connection.providerId, validationValues, fileSystem, path)

    const createdReferences: Array<SecretRef> = []
    let candidateRuntimeLoaded = false
    const oldReferences = Option.isSome(current)
      ? current.value.values.flatMap((value) =>
        value._tag === "secret-reference" && replacementsByKey.has(value.key) ? [value.ref] : []
      )
      : []
    const updatedAt = yield* DateTime.now
    const staged = yield* Effect.gen(function*() {
      const replacementValues: Array<StoredPluginConfigurationValue> = []
      for (const { key, value } of normalizedCredentials) {
        const storedKey = yield* Schema.decodeUnknownEffect(StoredPluginConfigurationKey)(key).pipe(
          Effect.mapError(() => new ApplicationInvalidRequest())
        )
        const ref = yield* Effect.uninterruptibleMask((restore) =>
          restore(secrets.create(secretEncoder.encode(value))).pipe(
            Effect.mapError(() => unavailable()),
            Effect.tap((created) =>
              Effect.sync(() => {
                createdReferences.push(created)
              })
            )
          )
        )
        replacementValues.push({ _tag: "secret-reference", key: storedKey, ref })
      }
      const values = yield* Schema.decodeUnknownEffect(StoredPluginConfiguration)([
        ...(Option.isSome(current)
          ? current.value.values.filter(({ key }) => !replacementsByKey.has(key))
          : []),
        ...replacementValues
      ].sort((left, right) => left.key < right.key ? -1 : left.key > right.key ? 1 : 0)).pipe(
        Effect.mapError(() => new ApplicationInvalidRequest())
      )
      yield* validateStoredAtlassianAuthentication(
        connection.providerId,
        descriptor,
        values,
        secrets,
        fileSystem,
        path
      )
      return yield* persistence.transact(Effect.gen(function*() {
        yield* persistence.pluginConfigurations.update(
          workspaceId,
          pluginConnectionId,
          values,
          expectedRevision,
          updatedAt
        )
        const latest = yield* persistence.pluginConnections.get(workspaceId, pluginConnectionId)
        const enabled = latest.isEnabled
          ? latest
          : yield* persistence.pluginConnections.updateMetadata(workspaceId, pluginConnectionId, {
            displayName: latest.displayName,
            isEnabled: true,
            expectedRevision: latest.revision,
            updatedAt
          })
        if (!latest.isEnabled) {
          yield* setBoundResourceEnabled(
            persistence,
            workspaceId,
            enabled.followedResourceId,
            true,
            updatedAt
          )
        }
        candidateRuntimeLoaded = true
        yield* pluginConnections.invalidate({ workspaceId, pluginConnectionId })
        const tested = yield* testPluginConnection(
          persistence,
          pluginConnections,
          workspaceId,
          pluginConnectionId,
          true
        )
        if (tested.test._tag !== "healthy" || tested.discovery === null) {
          return yield* new ApplicationInvalidRequest()
        }
        yield* assertConnectionOwnership(persistence, enabled, tested.discovery)
        for (const reference of oldReferences) {
          yield* persistence.pluginConfigurations.requestSecretCleanup(reference, updatedAt)
        }
        return { connection: enabled, tested }
      })).pipe(Effect.mapError(mapAdministrationWriteError))
    }).pipe(
      Effect.onExit(() =>
        Effect.all([
          removeCreatedSecretsUnlessConfigured(
            persistence,
            secrets,
            workspaceId,
            pluginConnectionId,
            createdReferences
          ),
          candidateRuntimeLoaded
            ? pluginConnections.invalidate({ workspaceId, pluginConnectionId })
            : Effect.void
        ], { discard: true })
      )
    )
    yield* sweepSecretCleanup(persistence, secrets).pipe(
      Effect.catch(() => Effect.logWarning("Superseded plugin credentials remain queued for deletion"))
    )
    yield* persistSetupTestHealth(
      persistence,
      secureRandom,
      wakeups,
      workspaceId,
      pluginConnectionId,
      staged.tested.test
    ).pipe(Effect.mapError(() => unavailable()))
    return {
      connection: yield* connectionSummary(persistence, staged.connection),
      configuration: yield* configuration(persistence, secrets, workspaceId, pluginConnectionId),
      test: staged.tested.test
    } satisfies CreatePluginConnectionResponse
  })

  const revokeConnection = Effect.fn("PluginAdministration.revokeConnection")(function*(
    workspaceId: WorkspaceId,
    pluginConnectionId: PluginConnectionId,
    expectedRevision: number
  ) {
    yield* sweepSecretCleanup(persistence, secrets).pipe(
      Effect.catch(() => Effect.logWarning("Deferred plugin credential cleanup remains queued"))
    )
    const connection = yield* requireConnection(persistence, workspaceId, pluginConnectionId)
    const catalog = firstPartyService(connection.providerId)
    if (catalog === undefined) return yield* new ApplicationInvalidRequest()
    const credentialKeys = new Set<string>(
      catalog.metadata.configurationFields.filter(({ scope }) => scope === "credential").map(({ key }) => key)
    )
    const current = yield* persistence.pluginConfigurations.get(workspaceId, pluginConnectionId).pipe(
      Effect.mapError(mapPersistenceReadError)
    )
    const currentRevision = Option.isSome(current) ? current.value.revision : 0
    if (currentRevision !== expectedRevision) return yield* new ApplicationConflict()
    const oldReferences = Option.isSome(current)
      ? current.value.values.flatMap((value) =>
        value._tag === "secret-reference" && credentialKeys.has(value.key) ? [value.ref] : []
      )
      : []
    const retained = yield* Schema.decodeUnknownEffect(StoredPluginConfiguration)(
      Option.isSome(current)
        ? current.value.values.filter(({ key }) => !credentialKeys.has(key))
        : []
    ).pipe(Effect.mapError(() => new ApplicationInvalidRequest()))
    const updatedAt = yield* DateTime.now
    const updated = yield* persistence.transact(Effect.gen(function*() {
      yield* persistence.pluginConfigurations.update(
        workspaceId,
        pluginConnectionId,
        retained,
        expectedRevision,
        updatedAt
      )
      const latest = yield* persistence.pluginConnections.get(workspaceId, pluginConnectionId)
      const disabled = latest.isEnabled
        ? yield* persistence.pluginConnections.updateMetadata(workspaceId, pluginConnectionId, {
          displayName: latest.displayName,
          isEnabled: false,
          expectedRevision: latest.revision,
          updatedAt
        })
        : latest
      if (latest.isEnabled) {
        yield* setBoundResourceEnabled(
          persistence,
          workspaceId,
          disabled.followedResourceId,
          false,
          updatedAt
        )
      }
      for (const reference of oldReferences) {
        yield* persistence.pluginConfigurations.requestSecretCleanup(reference, updatedAt)
      }
      yield* appendPortfolioInvalidation({
        workspaceId,
        pluginConnectionId,
        releaseId: null,
        occurredAt: updatedAt,
        reason: "plugin-health",
        health: { _tag: "disabled", checkedAt: updatedAt }
      }).pipe(
        Effect.provideService(SecureRandom.SecureRandom, secureRandom),
        Effect.provideService(Persistence, persistence)
      )
      return disabled
    })).pipe(Effect.mapError(mapPersistenceWriteError))
    if (pluginConnections !== null) {
      yield* pluginConnections.invalidate({ workspaceId, pluginConnectionId })
    }
    yield* sweepSecretCleanup(persistence, secrets).pipe(
      Effect.catch(() => Effect.logWarning("Revoked plugin credentials remain queued for deletion"))
    )
    yield* wakeups.notify(workspaceId)
    return yield* connectionSummary(persistence, updated)
  })

  return {
    list: (workspaceId) => listPluginConnections(persistence, workspaceId),
    accounts: (workspaceId) => listProviderAccounts(persistence, workspaceId),
    patchProviderAccount: ({ patch, providerAccountId, workspaceId }) =>
      patchProviderAccount(workspaceId, providerAccountId, patch),
    discoverAwsProfiles: Effect.fn("PluginAdministration.discoverAwsProfiles")(function*() {
      const home = yield* Config.String("HOME").pipe(
        Config.orElse(() => Config.String("USERPROFILE")),
        Effect.mapError(() => unavailable())
      )
      const profiles = yield* discoverAwsProfiles(home).pipe(
        Effect.provideService(FileSystem.FileSystem, fileSystem),
        Effect.provideService(Path.Path, path)
      )
      if (profiles.length > MAXIMUM_DISCOVERED_AWS_PROFILES) return yield* unavailable()
      return profiles
        .map(({ name, region, sso }) => {
          const profile = { profile: name, region: region ?? null }
          return sso === true ? { ...profile, sso } : profile
        })
        .sort((left, right) => left.profile.localeCompare(right.profile))
    }),
    ...(!(Option.isNone(awsResourceDiscovery)) && { discoverAwsResources: awsResourceDiscovery.value.discover }),
    ...(!(Option.isNone(awsRegionDiscovery)) && {
      discoverAwsRegions: (request: AwsRegionDiscoveryRequest) => awsRegionDiscovery.value.regions(request.profile)
    }),
    discoverAtlassianProfiles: Effect.fn("PluginAdministration.discoverAtlassianProfiles")(function*() {
      const profiles = yield* discoverAtlassianProfiles().pipe(
        Effect.provide([
          HomeDirectoryLive,
          Layer.succeed(FileSystem.FileSystem, fileSystem),
          Layer.succeed(Path.Path, path)
        ]),
        Effect.mapError(() => unavailable())
      )
      if (profiles.length > MAXIMUM_DISCOVERED_ATLASSIAN_PROFILES) return yield* unavailable()
      return [...profiles].sort((left, right) => left.name.localeCompare(right.name))
    }),
    ...(!(atlassianOAuthGrants === undefined) && {
      startAtlassianOAuthGrant: ({ configuration, providers, sessionId, workspaceId }) =>
        atlassianOAuthGrants.start({ sessionId, workspaceId }, publicOrigin, providers, configuration),
      exchangeAtlassianOAuthGrant: ({ code, grantId, sessionId, workspaceId }) =>
        atlassianOAuthGrants.exchange({ sessionId, workspaceId }, grantId, code),
      completeAtlassianOAuthGrant: Effect.fn("PluginAdministration.completeAtlassianOAuthGrant")(function*({
        cloudId,
        grantId,
        sessionId,
        workspaceId
      }) {
        return yield* Effect.uninterruptible(Effect.gen(function*() {
          const profile = yield* atlassianOAuthGrants.complete({ sessionId, workspaceId }, grantId, cloudId)
          yield* invalidateAtlassianOAuthProfileRuntimes(
            persistence,
            secrets,
            pluginConnections,
            workspaceId,
            profile.profileId
          )
          return profile
        }))
      })
    }),
    connectAndTest: ({ request, workspaceId }) =>
      connectAndTest(
        persistence,
        secureRandom,
        wakeups,
        secrets,
        pluginConnections,
        fileSystem,
        path,
        workspaceId,
        request
      ),
    connectAndTestBatch: Effect.fn("PluginAdministration.connectAndTestBatch")(function*({ requests, workspaceId }) {
      const results = yield* Effect.forEach(
        requests,
        (request) =>
          connectAndTest(
            persistence,
            secureRandom,
            wakeups,
            secrets,
            pluginConnections,
            fileSystem,
            path,
            workspaceId,
            request
          ).pipe(
            Effect.match({
              onFailure: (failure) => ({
                _tag: "failed",
                pluginConnectionId: request.pluginConnectionId,
                failureClass: setupFailureClass(failure)
              } satisfies CreatePluginConnectionBatchResult),
              onSuccess: (response) => ({ _tag: "succeeded", response } satisfies CreatePluginConnectionBatchResult)
            })
          ),
        { concurrency: 1 }
      )
      return { results } satisfies CreatePluginConnectionsResponse
    }),
    setConnectionEnabled: ({ isEnabled, pluginConnectionId, workspaceId }) =>
      setConnectionEnabled(
        persistence,
        secureRandom,
        wakeups,
        pluginConnections,
        workspaceId,
        pluginConnectionId,
        isEnabled
      ),
    health: Effect.fn("PluginAdministration.health")(function*({ pluginConnectionId, workspaceId }) {
      const connection = yield* requireConnection(persistence, workspaceId, pluginConnectionId)
      if (!connection.isEnabled) {
        return {
          pluginConnectionId,
          health: { _tag: "disabled", checkedAt: connection.updatedAt }
        }
      }
      const runtime = yield* readRuntime(persistence, workspaceId, pluginConnectionId)
      return { pluginConnectionId, health: runtime.health }
    }),
    testConnection: Effect.fn("PluginAdministration.testConnection")(function*({ pluginConnectionId, workspaceId }) {
      const connection = yield* requireConnection(persistence, workspaceId, pluginConnectionId)
      const requiresInitialOwnershipBinding = connection.providerAccountId === null &&
        connection.followedResourceId === null
      const unboundConfigurationRevision = requiresInitialOwnershipBinding
        ? yield* persistence.pluginConfigurations.get(workspaceId, pluginConnectionId).pipe(
          Effect.map(Option.match({ onNone: () => 0, onSome: ({ revision }) => revision })),
          Effect.mapError(mapPersistenceReadError)
        )
        : null
      if (connection.isEnabled && requiresInitialOwnershipBinding && pluginConnections !== null) {
        yield* pluginConnections.invalidate({ workspaceId, pluginConnectionId })
      }
      const tested = yield* testPluginConnection(persistence, pluginConnections, workspaceId, pluginConnectionId)
      if (tested.test._tag === "healthy") {
        if (requiresInitialOwnershipBinding) {
          yield* materializeConnectionOwnership(
            persistence,
            secureRandom,
            connection,
            tested.discovery,
            unboundConfigurationRevision ?? 0
          ).pipe(Effect.mapError(() => unavailable()))
        } else {
          yield* assertConnectionOwnership(persistence, connection, tested.discovery).pipe(
            Effect.mapError(() => unavailable())
          )
        }
      }
      if (connection.isEnabled) {
        yield* persistSetupTestHealth(
          persistence,
          secureRandom,
          wakeups,
          workspaceId,
          pluginConnectionId,
          tested.test
        ).pipe(
          Effect.mapError(() => unavailable())
        )
      }
      return tested.test
    }),
    ...(!(manualSynchronization === null) && {
      synchronization: manualSynchronization.state,
      synchronizeConnection: manualSynchronization.synchronize
    }),
    administration: ({ pluginConnectionId, workspaceId }) =>
      connectionAdministration(
        persistence,
        secrets,
        manualSynchronization?.state,
        workspaceId,
        pluginConnectionId
      ),
    reauthorizeConnection: ({ credentials, expectedRevision, pluginConnectionId, workspaceId }) =>
      reauthorizeConnection(
        workspaceId,
        pluginConnectionId,
        expectedRevision,
        credentials
      ),
    revokeConnection: ({ expectedRevision, pluginConnectionId, workspaceId }) =>
      revokeConnection(workspaceId, pluginConnectionId, expectedRevision),
    configurationMetadata: ({ pluginConnectionId, workspaceId }) =>
      metadata(persistence, workspaceId, pluginConnectionId),
    configuration: ({ pluginConnectionId, workspaceId }) =>
      configuration(persistence, secrets, workspaceId, pluginConnectionId),
    patchConfiguration: Effect.fn("PluginAdministration.patchConfiguration")(function*({
      patch,
      pluginConnectionId,
      workspaceId
    }) {
      const connection = yield* requireConnection(persistence, workspaceId, pluginConnectionId)
      const credentialKeys = new Set<string>(
        firstPartyService(connection.providerId)?.metadata.configurationFields
          .filter(({ scope }) => scope === "credential")
          .map(({ key }) => key) ?? []
      )
      const descriptor = yield* negotiatedDescriptor(persistence, workspaceId, pluginConnectionId)
      yield* validatePatch(descriptor, patch, credentialKeys)
      const current = yield* persistence.pluginConfigurations.get(workspaceId, pluginConnectionId).pipe(
        Effect.mapError(mapPersistenceReadError)
      )
      const currentRevision = Option.isSome(current) ? current.value.revision : 0
      if (currentRevision !== patch.expectedRevision) return yield* new ApplicationConflict()
      const currentValues = new Map<string, StoredPluginConfigurationValue>(
        Option.isSome(current)
          ? current.value.values.map((value) => [value.key, value])
          : []
      )
      yield* rejectBoundAtlassianIdentityChange(
        connection,
        Option.isSome(current) ? current.value.values : [],
        patch.values
      )
      // PATCH is a full replacement: all required descriptor fields must be present.
      // Keep operations resolve only the reference stored at the expected revision. The
      // repository CAS then prevents that reference from surviving a concurrent replacement.
      const values = yield* canonicalValues(secrets, currentValues, patch.values, credentialKeys)
      yield* validateStoredAtlassianAuthentication(
        connection.providerId,
        descriptor,
        values,
        secrets,
        fileSystem,
        path
      )
      const updatedAtMillis = yield* Effect.clockWith((clock) => clock.currentTimeMillis)
      const updatedAt = DateTime.makeUnsafe(updatedAtMillis)
      yield* Effect.uninterruptible(Effect.gen(function*() {
        const updated = yield* persistence.transact(Effect.gen(function*() {
          const latestConnection = yield* persistence.pluginConnections.get(workspaceId, pluginConnectionId)
          const identityCheck = yield* rejectBoundAtlassianIdentityChange(
            latestConnection,
            Option.isSome(current) ? current.value.values : [],
            patch.values
          ).pipe(Effect.result)
          if (Result.isFailure(identityCheck)) return null
          return yield* persistence.pluginConfigurations.update(
            workspaceId,
            pluginConnectionId,
            values,
            patch.expectedRevision,
            updatedAt
          )
        })).pipe(Effect.mapError(mapPersistenceWriteError))
        if (updated === null) return yield* new ApplicationInvalidRequest()
        if (pluginConnections !== null) {
          yield* pluginConnections.invalidate({ workspaceId, pluginConnectionId })
        }
      }))
      return yield* configuration(persistence, secrets, workspaceId, pluginConnectionId)
    })
  } satisfies PluginAdministrationService
})

/** Construct administration reads when no provider runtime registry is configured. */
export const makePluginAdministration = makePluginAdministrationWithConnections(null)

/** Construct administration with the process-local browser OAuth grant manager enabled. */
export const makePluginAdministrationWithOAuth = Effect.fn("PluginAdministration.makeWithOAuth")(function*(
  pluginConnections: PluginConnectionMapV1 | null,
  publicOrigin: string
): Effect.fn.Return<PluginAdministrationService, never, PluginAdministrationOAuthRequirements> {
  const grants = yield* makeAtlassianOAuthGrants()
  return yield* makePluginAdministrationWithConnections(pluginConnections, publicOrigin, grants)
})

/**
 * Resource discovery, optionally with region discovery beside it. Region discovery is read with
 * `Context.getOption`, so a composition without it (the deterministic mock) leaves its endpoint unavailable.
 */
type AwsDiscoveryLayer = Layer.Layer<AwsResourceDiscovery, never, HttpClient.HttpClient>

/** Live plugin administration layer. */
export const pluginAdministrationLayer = Layer.effect(PluginAdministration, makePluginAdministration).pipe(
  Layer.provide(awsResourceDiscoveryLayer)
)

/** Live administration layer with browser Atlassian OAuth grants. */
export const pluginAdministrationOAuthLayer = (
  publicOrigin: string,
  resourceDiscovery: AwsDiscoveryLayer = awsResourceDiscoveryLayer
): Layer.Layer<PluginAdministration, never, Exclude<PluginAdministrationOAuthRequirements, Scope.Scope>> =>
  Layer.effect(PluginAdministration, makePluginAdministrationWithOAuth(null, publicOrigin)).pipe(
    Layer.provide(resourceDiscovery)
  )

/** Live administration layer backed by the same scoped provider registry as synchronization. */
export const pluginAdministrationLayerWithConnections = (
  pluginConnections: PluginConnectionMapV1,
  publicOrigin?: string
) =>
  Layer.effect(PluginAdministration, makePluginAdministrationWithConnections(pluginConnections, publicOrigin)).pipe(
    Layer.provide(awsResourceDiscoveryLayer)
  )

/** Live administration layer backed by provider runtimes and browser Atlassian OAuth grants. */
export const pluginAdministrationOAuthLayerWithConnections = (
  pluginConnections: PluginConnectionMapV1,
  publicOrigin: string,
  resourceDiscovery: AwsDiscoveryLayer = awsResourceDiscoveryLayer
): Layer.Layer<PluginAdministration, never, Exclude<PluginAdministrationOAuthRequirements, Scope.Scope>> =>
  Layer.effect(PluginAdministration, makePluginAdministrationWithOAuth(pluginConnections, publicOrigin)).pipe(
    Layer.provide(resourceDiscovery)
  )

/** Internal factual projection reused by the portfolio adapter. */
export const listPluginConnectionSummaries = listPluginConnections

/** Secret-free fixed catalog projection consumed by the authenticated overview handler. */
export const listFirstPartyServiceMetadata = () => firstPartyServiceCatalog.map(({ metadata }) => metadata)
