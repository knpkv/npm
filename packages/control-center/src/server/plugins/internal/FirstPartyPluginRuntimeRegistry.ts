import { missingScopes } from "@knpkv/atlassian-common/config"
import { HomeDirectoryLive } from "@knpkv/atlassian-common/profile-storage"
import { ClockifyApiClient, ClockifyApiConfig } from "@knpkv/clockify-api-client"
import * as AwsClientConfig from "@knpkv/codecommit-core/AwsClientConfig.js"
import * as ReadClient from "@knpkv/codecommit-core/ReadClient.js"
import * as ReviewClient from "@knpkv/codecommit-core/ReviewClient.js"
import { ConfluenceApiClient, ConfluenceApiConfig } from "@knpkv/confluence-api-client"
import {
  AdfSchemaValidatorLayer,
  AtlaskitTransformersLayer,
  MarkdownConverterLayer
} from "@knpkv/confluence-to-markdown"
import { JiraApiClient, JiraApiConfig, type JiraApiConfigContract } from "@knpkv/jira-api-client"
import * as Clock from "effect/Clock"
import * as Digest from "effect/crypto/Digest"
import * as SecureRandom from "effect/crypto/SecureRandom"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import { Base64, Hex } from "effect/encoding"
import * as FileSystem from "effect/FileSystem"
import * as HttpClient from "effect/http/HttpClient"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as Redacted from "effect/Redacted"
import * as Schema from "effect/Schema"

import { NegotiatedPluginDescriptorV1 } from "../../../domain/plugins/descriptor.js"
import type { ProviderId } from "../../../domain/sourceRevision.js"
import { Persistence } from "../../persistence/Persistence.js"
import type { StoredPluginConfiguration } from "../../persistence/repositories/pluginConfigurationModels.js"
import type { PluginRuntimeRecord } from "../../persistence/repositories/pluginRuntimeModels.js"
import type { SecretRef } from "../../secrets/SecretRef.js"
import { SecretStore } from "../../secrets/SecretStore.js"
import { CONTROL_CENTER_JIRA_OAUTH_SCOPES } from "../atlassian/AtlassianOAuthScopes.js"
import { loadAtlassianProfile } from "../atlassian/AtlassianProfiles.js"
import { AtlassianBasicAuthEmail } from "../AtlassianBasicAuth.js"
import {
  clockifyReadOnlyPluginDescriptor,
  ClockifyReadPluginConfiguration,
  clockifyReadPluginDescriptor,
  makeClockifyReadPluginRuntime
} from "../clockify/ClockifyReadPlugin.js"
import {
  CodeCommitPluginConfiguration,
  codeCommitPluginDefinition,
  codeCommitPluginDescriptor
} from "../codecommit/CodeCommitPluginDefinition.js"
import {
  codePipelinePluginDefinition,
  codePipelinePluginDescriptor
} from "../codepipeline/CodePipelinePluginDefinition.js"
import {
  canonicalCodePipelinePrincipalArn,
  CodePipelineReadClient,
  type CodePipelineReadClientService
} from "../codepipeline/CodePipelineReadClient.js"
import { ConfluencePageAdapterConfiguration } from "../confluence/ConfluencePageAdapter.js"
import { confluencePageClientLayer } from "../confluence/ConfluencePageClient.js"
import {
  confluencePagePluginDefinition,
  confluencePagePluginDescriptor,
  historicalConfluenceReadPluginDescriptor
} from "../confluence/ConfluencePagePluginDefinition.js"
import { PluginConfigurationFailure, PluginUnsupportedCapabilityFailure } from "../failures.js"
import {
  JiraReadPluginConfiguration,
  jiraReadPluginDescriptor,
  makeJiraReadPluginRuntime
} from "../jira/JiraReadPlugin.js"
import { negotiatePluginDescriptorV1 } from "../negotiation.js"
import type { PluginRuntimeScope } from "../PluginConnectionMap.js"
import { buildPluginDefinitionLayerFromNegotiatedDescriptor } from "../PluginDefinition.js"
import { AuthorizedPluginExecutor } from "./AuthorizedPluginExecutor.js"
import {
  PluginRuntimeAccountDigest,
  PluginRuntimeAuthority,
  PluginRuntimeSourceDigest
} from "./PluginRuntimeAuthority.js"
import { PluginRuntimeAuthoritySource } from "./PluginRuntimeAuthoritySource.js"
import { PluginRuntimeRegistry, type PluginRuntimeRegistryV1 } from "./PluginRuntimeRegistry.js"

const CLOCKIFY_API_ORIGIN = "https://api.clockify.me/api"
const readOnlyExecutorLayer = Layer.succeed(AuthorizedPluginExecutor, {
  preflight: () =>
    Effect.fail(
      new PluginUnsupportedCapabilityFailure({
        capabilityId: "action.execute",
        requestedVersion: 1,
        diagnosticCode: "first-party-runtime-read-only"
      })
    ),
  executeAuthorizedAction: () =>
    Effect.fail(
      new PluginUnsupportedCapabilityFailure({
        capabilityId: "action.execute",
        requestedVersion: 1,
        diagnosticCode: "first-party-runtime-read-only"
      })
    ),
  requestCancellation: () =>
    Effect.fail(
      new PluginUnsupportedCapabilityFailure({
        capabilityId: "action.cancel",
        requestedVersion: 1,
        diagnosticCode: "first-party-runtime-read-only"
      })
    ),
  reconcile: () =>
    Effect.fail(
      new PluginUnsupportedCapabilityFailure({
        capabilityId: "action.reconcile",
        requestedVersion: 1,
        diagnosticCode: "first-party-runtime-read-only"
      })
    )
})

type Configuration = StoredPluginConfiguration
type ConfigurationValue = Configuration[number]

interface LoadedRuntime {
  readonly configuration: Configuration
  readonly configurationDigest: string
  readonly configurationRevision: number
  readonly connectionRevision: number
  readonly descriptor: NegotiatedPluginDescriptorV1
  readonly descriptorGeneration:
    | "current"
    | "compatible-atlassian"
    | "compatible-codecommit"
    | "compatible-clockify"
    | "compatible-codepipeline"
    | "legacy-atlassian"
  readonly runtime: PluginRuntimeRecord
}

const withoutReleasePublicationCapabilities = (
  descriptor: NegotiatedPluginDescriptorV1
): NegotiatedPluginDescriptorV1 => ({
  ...descriptor,
  capabilities: descriptor.capabilities.filter(
    ({ capabilityId }) => capabilityId !== "action.execute" && capabilityId !== "action.reconcile"
  )
})

const configurationFailure = (diagnosticCode: string): PluginConfigurationFailure =>
  new PluginConfigurationFailure({ diagnosticCode })

const mapConfigurationFailure = <Success, Failure, Requirements>(
  diagnosticCode: string,
  effect: Effect.Effect<Success, Failure, Requirements>
): Effect.Effect<Success, PluginConfigurationFailure, Requirements> =>
  Effect.catch(effect, () => Effect.fail(configurationFailure(diagnosticCode)))

const findValue = (configuration: Configuration, key: string): ConfigurationValue | undefined =>
  configuration.find((value) => value.key === key)

const textValue = (
  configuration: Configuration,
  key: string,
  tag: "text" | "url" = "text"
): Effect.Effect<string, PluginConfigurationFailure> => {
  const value = findValue(configuration, key)
  return value?._tag === tag
    ? Effect.succeed(value.value)
    : Effect.fail(configurationFailure(`plugin-configuration-${key}-invalid`))
}

const integerValue = (
  configuration: Configuration,
  key: string
): Effect.Effect<number, PluginConfigurationFailure> => {
  const value = findValue(configuration, key)
  return value?._tag === "integer"
    ? Effect.succeed(value.value)
    : Effect.fail(configurationFailure(`plugin-configuration-${key}-invalid`))
}

const secretValue = (
  configuration: Configuration,
  key: string
): Effect.Effect<SecretRef, PluginConfigurationFailure> => {
  const value = findValue(configuration, key)
  return value?._tag === "secret-reference"
    ? Effect.succeed(value.ref)
    : Effect.fail(configurationFailure(`plugin-configuration-${key}-invalid`))
}

const requireExactKeys = (
  configuration: Configuration,
  expectedKeys: ReadonlySet<string>
): Effect.Effect<void, PluginConfigurationFailure> =>
  configuration.length === expectedKeys.size && configuration.every(({ key }) => expectedKeys.has(key))
    ? Effect.void
    : Effect.fail(configurationFailure("plugin-configuration-keys-invalid"))

const decodeSecret = Effect.fn("FirstPartyPluginRuntime.decodeSecret")(function*(ref: SecretRef) {
  const secrets = yield* SecretStore
  const lease = yield* mapConfigurationFailure("plugin-credential-unavailable", secrets.resolve(ref))
  return yield* lease.withBytes((bytes) =>
    Effect.try({
      try: () => new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      catch: () => configurationFailure("plugin-credential-encoding-invalid")
    }).pipe(
      Effect.filterOrFail(
        (value) => value.length > 0,
        () => configurationFailure("plugin-credential-empty")
      )
    )
  )
})

const credentialTextValue = Effect.fn("FirstPartyPluginRuntime.credentialTextValue")(function*(
  configuration: Configuration,
  key: string
) {
  const value = findValue(configuration, key)
  if (value?._tag === "text") {
    return { generation: "legacy-text", value: value.value }
  }
  if (value?._tag === "secret-reference") {
    return { generation: value.ref, value: yield* decodeSecret(value.ref) }
  }
  return yield* configurationFailure(`plugin-configuration-${key}-invalid`)
})

const decodeDescriptor = (
  runtime: PluginRuntimeRecord
): Effect.Effect<NegotiatedPluginDescriptorV1, PluginConfigurationFailure> =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(NegotiatedPluginDescriptorV1))(
    runtime.descriptorJson
  ).pipe(Effect.mapError(() => configurationFailure("plugin-runtime-descriptor-invalid")))

const expectedDescriptor = (providerId: ProviderId) => {
  switch (providerId) {
    case "codecommit":
      return codeCommitPluginDefinition.rawDescriptor
    case "codepipeline":
      return codePipelinePluginDefinition.rawDescriptor
    case "jira":
      return jiraReadPluginDescriptor
    case "confluence":
      return confluencePagePluginDescriptor
    case "clockify":
      return clockifyReadPluginDescriptor
  }
}

const jiraDescriptorSnapshot = (configurationFields: ReadonlyArray<unknown>) => ({
  contractId: "dev.knpkv.control-center.plugin",
  contractVersion: { major: 1, minor: 0, patch: 0 },
  pluginId: "dev.knpkv.jira.read",
  adapterVersion: { major: 0, minor: 1, patch: 0 },
  displayName: "Jira issue reader",
  configurationFields,
  capabilities: [{ capabilityId: "entity.read", supportedVersions: [1], requirement: "required" }]
})

const jiraWebBaseUrlField = {
  _tag: "url",
  key: "webBaseUrl",
  label: "Jira site URL",
  description: "HTTPS Jira Cloud tenant root URL under atlassian.net, without query or credentials.",
  required: true
}
const jiraSiteIdField = {
  _tag: "text",
  key: "siteId",
  label: "Site ID",
  description: "Stable Atlassian cloud identity, discovered automatically by OAuth.",
  required: true
}
const jiraProjectIdField = {
  _tag: "text",
  key: "projectId",
  label: "Project ID",
  description: "Immutable Jira project ID followed by this connection.",
  required: true
}
const jiraOAuthFields = [
  {
    _tag: "text",
    key: "authMode",
    label: "Authentication",
    description: "OAuth profile or API token fallback.",
    required: true
  },
  {
    _tag: "text",
    key: "oauthProfileId",
    label: "OAuth profile",
    description: "Shared local Atlassian OAuth profile identifier.",
    required: false
  },
  {
    _tag: "text",
    key: "email",
    label: "Account email",
    description: "Atlassian account email used only for API token fallback.",
    required: false
  },
  {
    _tag: "secret-reference",
    key: "apiToken",
    label: "API token",
    description: "Owner-only Atlassian API token resolved only for the scoped runtime.",
    required: false,
    secretKind: "token"
  }
]
const jiraLegacyCredentialFields = [
  {
    _tag: "text",
    key: "email",
    label: "Account email",
    description: "Atlassian account email used for Jira Cloud basic authentication.",
    required: true
  },
  { ...jiraOAuthFields[3], required: true }
]
const jiraReaderFields = [
  {
    _tag: "integer",
    key: "pageSize",
    label: "Activity page size",
    description: "Comments and history entries requested per Jira page.",
    required: true,
    minimum: 1,
    maximum: 50
  },
  {
    _tag: "integer",
    key: "maximumPages",
    label: "Maximum activity pages",
    description: "Hard request limit for comments and history independently.",
    required: true,
    minimum: 1,
    maximum: 5
  },
  {
    _tag: "integer",
    key: "operationTimeoutMillis",
    label: "Request timeout",
    description: "Maximum milliseconds for each Jira provider request.",
    required: true,
    minimum: 1_000,
    maximum: 120_000
  }
]
const historicalJiraV02Descriptor = {
  contractId: "dev.knpkv.control-center.plugin",
  contractVersion: { major: 1, minor: 0, patch: 0 },
  pluginId: "dev.knpkv.jira.read",
  adapterVersion: { major: 0, minor: 2, patch: 0 },
  displayName: "Jira issue reader",
  configurationFields: [
    jiraWebBaseUrlField,
    jiraSiteIdField,
    jiraProjectIdField,
    ...jiraOAuthFields,
    ...jiraReaderFields
  ],
  capabilities: ["entity.read", "sync.incremental"].map((capabilityId) => ({
    capabilityId,
    supportedVersions: [1],
    requirement: "required"
  }))
}
const historicalJiraDescriptors = [
  historicalJiraV02Descriptor,
  jiraDescriptorSnapshot([
    jiraWebBaseUrlField,
    jiraSiteIdField,
    jiraProjectIdField,
    ...jiraOAuthFields,
    ...jiraReaderFields
  ]),
  jiraDescriptorSnapshot([jiraWebBaseUrlField, ...jiraLegacyCredentialFields, ...jiraReaderFields]),
  jiraDescriptorSnapshot([jiraWebBaseUrlField, ...jiraOAuthFields, ...jiraReaderFields]),
  jiraDescriptorSnapshot([jiraWebBaseUrlField, jiraSiteIdField, ...jiraOAuthFields, ...jiraReaderFields])
]

const historicalConfluenceDescriptors = [historicalConfluenceReadPluginDescriptor, {
  contractId: "dev.knpkv.control-center.plugin",
  contractVersion: { major: 1, minor: 0, patch: 0 },
  pluginId: "dev.knpkv.confluence",
  adapterVersion: { major: 0, minor: 1, patch: 0 },
  displayName: "Confluence Cloud",
  configurationFields: [
    {
      _tag: "url",
      key: "siteBaseUrl",
      label: "Site URL",
      description: "HTTPS Confluence Cloud tenant root URL under atlassian.net.",
      required: true
    },
    {
      _tag: "text",
      key: "authMode",
      label: "Authentication",
      description: "OAuth profile or API token fallback.",
      required: true
    },
    {
      _tag: "text",
      key: "oauthProfileId",
      label: "OAuth profile",
      description: "Shared local Atlassian OAuth profile identifier.",
      required: false
    },
    {
      _tag: "text",
      key: "email",
      label: "Account email",
      description: "Atlassian account email used only for API token fallback.",
      required: false
    },
    {
      _tag: "secret-reference",
      key: "apiToken",
      label: "API token",
      description: "Owner-only Atlassian API token resolved only for the scoped runtime.",
      required: false,
      secretKind: "token"
    },
    {
      _tag: "text",
      key: "siteId",
      label: "Site ID",
      description: "Stable Atlassian site identity used for connection isolation.",
      required: true
    },
    {
      _tag: "text",
      key: "spaceId",
      label: "Space ID",
      description: "Confluence space visible through this connection.",
      required: true
    },
    {
      _tag: "text",
      key: "probePageId",
      label: "Health page ID",
      description: "Readable page used for a bounded connection health check.",
      required: true
    }
  ],
  capabilities: [{ capabilityId: "entity.read", supportedVersions: [1], requirement: "required" }]
}, {
  contractId: "dev.knpkv.control-center.plugin",
  contractVersion: { major: 1, minor: 0, patch: 0 },
  pluginId: "dev.knpkv.confluence",
  adapterVersion: { major: 0, minor: 1, patch: 0 },
  displayName: "Confluence Cloud",
  configurationFields: [
    {
      _tag: "url",
      key: "siteBaseUrl",
      label: "Site URL",
      description: "HTTPS Confluence Cloud tenant root URL under atlassian.net.",
      required: true
    },
    {
      _tag: "text",
      key: "email",
      label: "Account email",
      description: "Atlassian account email used for Confluence Cloud basic authentication.",
      required: true
    },
    {
      _tag: "secret-reference",
      key: "apiToken",
      label: "API token",
      description: "Owner-only Atlassian API token resolved only for the scoped runtime.",
      required: true,
      secretKind: "token"
    },
    {
      _tag: "text",
      key: "siteId",
      label: "Site ID",
      description: "Stable Atlassian site identity used for connection isolation.",
      required: true
    },
    {
      _tag: "text",
      key: "spaceId",
      label: "Space ID",
      description: "Confluence space visible through this connection.",
      required: true
    },
    {
      _tag: "text",
      key: "probePageId",
      label: "Health page ID",
      description: "Readable page used for a bounded connection health check.",
      required: true
    }
  ],
  capabilities: [{ capabilityId: "entity.read", supportedVersions: [1], requirement: "required" }]
}]

/** Frozen descriptor accepted for persisted read-only CodeCommit runtimes. @internal */
export const historicalCodeCommitDescriptor = {
  contractId: "dev.knpkv.control-center.plugin",
  contractVersion: { major: 1, minor: 0, patch: 0 },
  pluginId: "dev.knpkv.codecommit",
  adapterVersion: { major: 0, minor: 1, patch: 0 },
  displayName: "AWS CodeCommit",
  configurationFields: [
    {
      _tag: "text",
      key: "profile",
      label: "AWS profile",
      description: "Local AWS credential profile resolved by the CodeCommit owning package.",
      required: true
    },
    {
      _tag: "text",
      key: "region",
      label: "AWS region",
      description: "AWS region containing the configured CodeCommit repository.",
      required: true
    },
    {
      _tag: "text",
      key: "repositoryName",
      label: "Repository",
      description: "One CodeCommit repository normalized by this connection.",
      required: true
    }
  ],
  capabilities: ["entity.read", "sync.incremental", "diff.inventory"].map((capabilityId) => ({
    capabilityId,
    supportedVersions: [1],
    requirement: "required"
  }))
}

/** Frozen descriptor accepted for the immediately previous action-capable CodeCommit runtime. @internal */
export const historicalActionCodeCommitDescriptor = {
  contractId: "dev.knpkv.control-center.plugin",
  contractVersion: { major: 1, minor: 0, patch: 0 },
  pluginId: "dev.knpkv.codecommit",
  adapterVersion: { major: 0, minor: 1, patch: 0 },
  displayName: "AWS CodeCommit",
  configurationFields: [
    {
      _tag: "text",
      key: "profile",
      label: "AWS profile",
      description: "Local AWS credential profile resolved by the CodeCommit owning package.",
      required: true
    },
    {
      _tag: "text",
      key: "region",
      label: "AWS region",
      description: "AWS region containing the configured CodeCommit repository.",
      required: true
    },
    {
      _tag: "text",
      key: "repositoryName",
      label: "Repository",
      description: "One CodeCommit repository normalized by this connection.",
      required: true
    }
  ],
  capabilities: [
    "entity.read",
    "sync.incremental",
    "action.propose",
    "action.execute",
    "action.reconcile",
    "diff.inventory"
  ].map((capabilityId) => ({
    capabilityId,
    supportedVersions: [1],
    requirement: "required"
  }))
}

/** Frozen descriptor accepted for the previous v1 complete-diff CodeCommit runtime. @internal */
export const historicalCompleteDiffCodeCommitDescriptor = {
  ...historicalActionCodeCommitDescriptor,
  capabilities: [
    ...historicalActionCodeCommitDescriptor.capabilities,
    {
      capabilityId: "diff.content",
      supportedVersions: [1],
      requirement: "required"
    }
  ]
}

/** Frozen read-only CodePipeline descriptor accepted before governed actions and evidence reads. @internal */
export const historicalReadOnlyCodePipelineDescriptor = {
  contractId: "dev.knpkv.control-center.plugin",
  contractVersion: { major: 1, minor: 0, patch: 0 },
  pluginId: "dev.knpkv.aws-codepipeline",
  adapterVersion: { major: 0, minor: 1, patch: 0 },
  displayName: "AWS CodePipeline",
  configurationFields: [
    {
      _tag: "text",
      key: "profile",
      label: "AWS profile",
      description: "Local AWS credential profile resolved only by the server-side adapter.",
      required: true
    },
    {
      _tag: "text",
      key: "region",
      label: "AWS region",
      description: "AWS region containing the configured pipeline.",
      required: true
    },
    {
      _tag: "text",
      key: "pipelineName",
      label: "Pipeline",
      description: "One CodePipeline pipeline normalized by this connection.",
      required: true
    },
    {
      _tag: "integer",
      key: "maximumExecutionPages",
      label: "Execution pages",
      description: "Maximum single-execution provider pages read by one synchronization run.",
      required: true,
      minimum: 1,
      maximum: 20
    },
    {
      _tag: "integer",
      key: "actionPageSize",
      label: "Action page size",
      description: "Maximum action executions requested from one provider page.",
      required: true,
      minimum: 1,
      maximum: 100
    },
    {
      _tag: "integer",
      key: "maximumActionPages",
      label: "Action pages",
      description: "Maximum action-execution pages read for one pipeline execution.",
      required: true,
      minimum: 1,
      maximum: 5
    },
    {
      _tag: "integer",
      key: "maximumActionsPerExecution",
      label: "Actions per execution",
      description: "Hard normalization limit for action executions under one execution.",
      required: true,
      minimum: 1,
      maximum: 200
    },
    {
      _tag: "integer",
      key: "operationTimeoutMillis",
      label: "Request timeout",
      description: "Maximum milliseconds for credential and CodePipeline provider requests.",
      required: true,
      minimum: 1_000,
      maximum: 120_000
    }
  ],
  capabilities: ["entity.read", "sync.incremental"].map((capabilityId) => ({
    capabilityId,
    supportedVersions: [1],
    requirement: "required"
  }))
}

const expectedDescriptors = (providerId: ProviderId): ReadonlyArray<unknown> => {
  if (providerId === "jira") return [jiraReadPluginDescriptor, ...historicalJiraDescriptors]
  if (providerId === "confluence") {
    return [confluencePagePluginDescriptor, ...historicalConfluenceDescriptors]
  }
  if (providerId === "codecommit") {
    return [
      codeCommitPluginDescriptor,
      historicalCompleteDiffCodeCommitDescriptor,
      historicalActionCodeCommitDescriptor,
      historicalCodeCommitDescriptor
    ]
  }
  if (providerId === "codepipeline") {
    return [codePipelinePluginDescriptor, historicalReadOnlyCodePipelineDescriptor]
  }
  if (providerId === "clockify") {
    return [clockifyReadPluginDescriptor, clockifyReadOnlyPluginDescriptor]
  }
  return [expectedDescriptor(providerId)]
}

const loadRuntime = Effect.fn("FirstPartyPluginRuntime.load")(function*(scope: PluginRuntimeScope) {
  const persistence = yield* Persistence
  const connection = yield* mapConfigurationFailure(
    "plugin-connection-unavailable",
    persistence.pluginConnections.get(scope.workspaceId, scope.pluginConnectionId)
  )
  if (!connection.isEnabled) {
    return yield* configurationFailure("plugin-connection-disabled")
  }
  const configurationOption = yield* mapConfigurationFailure(
    "plugin-configuration-unavailable",
    persistence.pluginConfigurations.get(scope.workspaceId, scope.pluginConnectionId)
  )
  if (Option.isNone(configurationOption)) {
    return yield* configurationFailure("plugin-configuration-missing")
  }
  const runtime = yield* mapConfigurationFailure(
    "plugin-runtime-unavailable",
    persistence.pluginRuntime.getRuntime(scope.workspaceId, scope.pluginConnectionId)
  )
  const descriptor = yield* decodeDescriptor(runtime)
  const expected = yield* Effect.forEach(expectedDescriptors(connection.providerId), negotiatePluginDescriptorV1)
  const descriptorGeneration = expected.findIndex(
    (candidate) => JSON.stringify(descriptor) === JSON.stringify(candidate)
  )
  if (
    runtime.providerId !== connection.providerId ||
    runtime.descriptorSchemaVersion !== descriptor.descriptor.contractVersion.major ||
    descriptorGeneration < 0
  ) {
    return yield* configurationFailure("plugin-runtime-source-mismatch")
  }
  return {
    configuration: configurationOption.value.values,
    configurationDigest: configurationOption.value.configurationDigest,
    configurationRevision: configurationOption.value.revision,
    connectionRevision: connection.revision,
    descriptor,
    descriptorGeneration: descriptorGeneration === 0
      ? "current"
      : connection.providerId === "codecommit"
      ? "compatible-codecommit"
      : connection.providerId === "codepipeline"
      ? "compatible-codepipeline"
      : connection.providerId === "clockify"
      ? "compatible-clockify"
      : connection.providerId === "jira" && (descriptorGeneration === 1 || descriptorGeneration === 2)
      ? "compatible-atlassian"
      : "legacy-atlassian",
    runtime
  } satisfies LoadedRuntime
})

const runtimeDigest = Effect.fn("FirstPartyPluginRuntime.digest")(function*(value: string) {
  const digestService = yield* Digest.Digest
  const bytes = yield* Effect.fromResult(Base64.decode(Base64.encode(value))).pipe(
    Effect.mapError(() => configurationFailure("plugin-runtime-authority-encoding-failed"))
  )
  const digest = yield* digestService.digest(Digest.sha256, bytes)
  return Hex.encode(digest)
})

const authorityLayer = Effect.fn("FirstPartyPluginRuntime.authorityLayer")(function*(
  scope: PluginRuntimeScope,
  loaded: LoadedRuntime,
  credentialGeneration: string
) {
  const authoritySource = yield* PluginRuntimeAuthoritySource
  const source = JSON.stringify([
    scope.workspaceId,
    scope.pluginConnectionId,
    loaded.runtime.providerId,
    loaded.connectionRevision,
    loaded.configurationRevision,
    loaded.configurationDigest,
    loaded.runtime.revision,
    loaded.runtime.descriptorGeneration,
    loaded.runtime.descriptorDigest,
    credentialGeneration
  ])
  const digest = yield* runtimeDigest(source)
  const accountDigest = PluginRuntimeAccountDigest.make(`sha256:${digest}`)
  const current = yield* authoritySource.publish({
    scope,
    expected: {
      providerId: loaded.runtime.providerId,
      connectionRevision: loaded.connectionRevision,
      descriptorGeneration: loaded.runtime.descriptorGeneration,
      configuration: {
        _tag: "present",
        revision: loaded.configurationRevision,
        digest: PluginRuntimeSourceDigest.make(loaded.configurationDigest)
      },
      descriptorDigest: PluginRuntimeSourceDigest.make(loaded.runtime.descriptorDigest)
    },
    accountDigest,
    activatedAt: yield* DateTime.now
  }).pipe(
    Effect.mapError(() => configurationFailure("plugin-runtime-authority-publication-failed"))
  )
  return {
    accountDigest,
    layer: Layer.succeed(PluginRuntimeAuthority, current.runtimeAuthorityToken)
  }
})

interface AtlassianAuthenticationMode {
  readonly includesModeKey: boolean
  readonly value: string
}

const atlassianAuthenticationMode = (
  loaded: LoadedRuntime
): Effect.Effect<AtlassianAuthenticationMode, PluginConfigurationFailure> => {
  const { configuration } = loaded
  if (findValue(configuration, "authMode") !== undefined) {
    return Effect.map(textValue(configuration, "authMode"), (value) => ({ includesModeKey: true, value }))
  }
  return loaded.descriptorGeneration === "legacy-atlassian" &&
      findValue(configuration, "email") !== undefined &&
      findValue(configuration, "apiToken") !== undefined
    ? Effect.succeed({ includesModeKey: false, value: "api-token" })
    : Effect.fail(configurationFailure("plugin-configuration-authMode-invalid"))
}

const atlassianAuthentication = Effect.fn("FirstPartyPluginRuntime.atlassianAuthentication")(function*(
  loaded: LoadedRuntime,
  authMode: string,
  provider: "jira" | "confluence",
  expectedSiteOrigin: string,
  expectedCloudId?: string
) {
  if (authMode === "oauth") {
    const profileCredential = yield* credentialTextValue(loaded.configuration, "oauthProfileId")
    const profile = yield* loadAtlassianProfile(provider, profileCredential.value).pipe(
      // @effect-diagnostics-next-line strictEffectProvide:off
      Effect.provide(HomeDirectoryLive),
      Effect.mapError(() => configurationFailure("plugin-oauth-profile-unavailable"))
    )
    if (profile === null) return yield* configurationFailure("plugin-oauth-profile-unavailable")
    const profileSite = yield* Schema.decodeUnknownEffect(Schema.URLFromString)(profile.token.site_url).pipe(
      Effect.mapError(() => configurationFailure("plugin-oauth-profile-invalid"))
    )
    if (
      profileSite.origin !== expectedSiteOrigin ||
      (expectedCloudId !== undefined && profile.token.cloud_id !== expectedCloudId)
    ) {
      return yield* configurationFailure("plugin-oauth-profile-site-mismatch")
    }
    if (profile.token.expires_at <= (yield* Clock.currentTimeMillis)) {
      return yield* configurationFailure("plugin-oauth-profile-expired")
    }
    return {
      credentialGeneration: `oauth:${profile.id}:${profile.updated_at}`,
      releasePublicationEnabled: provider !== "jira" ||
        missingScopes(profile.token, CONTROL_CENTER_JIRA_OAUTH_SCOPES).length === 0,
      auth: {
        type: "oauth2",
        accessToken: Redacted.make(profile.token.access_token),
        cloudId: profile.token.cloud_id
      },
      verifiedUser: profile.token.user === undefined
        ? null
        : {
          accountId: profile.token.user.account_id,
          displayName: profile.token.user.name,
          publicName: profile.token.user.name
        }
    } satisfies {
      readonly credentialGeneration: string
      readonly releasePublicationEnabled: boolean
      readonly auth: JiraApiConfigContract["auth"]
      readonly verifiedUser: {
        readonly accountId: string
        readonly displayName: string
        readonly publicName: string
      } | null
    }
  }
  if (authMode !== "api-token") return yield* configurationFailure("plugin-authentication-mode-invalid")
  const emailCredential = yield* credentialTextValue(loaded.configuration, "email")
  const email = yield* Schema.decodeUnknownEffect(AtlassianBasicAuthEmail)(
    emailCredential.value
  ).pipe(Effect.mapError(() => configurationFailure("plugin-configuration-schema-invalid")))
  const apiTokenRef = yield* secretValue(loaded.configuration, "apiToken")
  const apiToken = yield* decodeSecret(apiTokenRef)
  return {
    credentialGeneration: `api-token:${emailCredential.generation}\0${apiTokenRef}`,
    releasePublicationEnabled: true,
    auth: { type: "basic", email, apiToken: Redacted.make(apiToken) },
    verifiedUser: null
  } satisfies {
    readonly credentialGeneration: string
    readonly releasePublicationEnabled: boolean
    readonly auth: JiraApiConfigContract["auth"]
    readonly verifiedUser: {
      readonly accountId: string
      readonly displayName: string
      readonly publicName: string
    } | null
  }
})

const MAXIMUM_CONFLUENCE_USER_DISPLAY_NAME_LENGTH = 200

const boundedConfluenceUserName = (value: string): string => {
  let bounded = ""
  for (const codePoint of value.trim()) {
    if (bounded.length + codePoint.length > MAXIMUM_CONFLUENCE_USER_DISPLAY_NAME_LENGTH) break
    bounded += codePoint
  }
  return bounded.trimEnd()
}

const jiraLayer = Effect.fn("FirstPartyPluginRuntime.jiraLayer")(function*(
  loaded: LoadedRuntime,
  scope: PluginRuntimeScope
) {
  const persistence = yield* Persistence
  // Pre-stability persistence is intentionally breaking: old Jira connections
  // have neither a verified cloud ID nor an immutable project scope. Recreate
  // them rather than silently loading an unscoped reader.
  if (loaded.descriptorGeneration === "legacy-atlassian") {
    return yield* configurationFailure("plugin-configuration-migration-required")
  }
  const authMode = yield* atlassianAuthenticationMode(loaded)
  const expectedKeys = new Set([
    ...(authMode.includesModeKey ? ["authMode"] : []),
    "maximumPages",
    "operationTimeoutMillis",
    "pageSize",
    "projectId",
    "siteId",
    "webBaseUrl",
    ...(authMode.value === "oauth" ? ["oauthProfileId"] : ["apiToken", "email"])
  ])
  yield* requireExactKeys(loaded.configuration, expectedKeys)
  const configurationInput = {
    webBaseUrl: yield* textValue(loaded.configuration, "webBaseUrl", "url"),
    siteId: yield* textValue(loaded.configuration, "siteId"),
    projectId: yield* textValue(loaded.configuration, "projectId"),
    pageSize: yield* integerValue(loaded.configuration, "pageSize"),
    maximumPages: yield* integerValue(loaded.configuration, "maximumPages"),
    operationTimeoutMillis: yield* integerValue(loaded.configuration, "operationTimeoutMillis")
  }
  const configuration = yield* Schema.decodeUnknownEffect(JiraReadPluginConfiguration)(configurationInput).pipe(
    Effect.mapError(() => configurationFailure("plugin-configuration-schema-invalid"))
  )
  const authentication = yield* atlassianAuthentication(
    loaded,
    authMode.value,
    "jira",
    configuration.webBaseUrl.origin,
    configuration.siteId
  )
  const client = JiraApiClient.layer.pipe(
    Layer.provide(Layer.succeed(JiraApiConfig, {
      baseUrl: configuration.webBaseUrl.origin,
      auth: authentication.auth
    }))
  )
  const plugin = Layer.unwrap(
    makeJiraReadPluginRuntime(
      configurationInput,
      authMode.value === "oauth" ? configuration.siteId : null,
      mapConfigurationFailure(
        "workspace-settings-unavailable",
        persistence.workspaceSettings.get(scope.workspaceId)
      ).pipe(
        Effect.map(({ settings }) => settings.jira.includeControlCenterAttribution)
      ),
      authentication.releasePublicationEnabled
    ).pipe(
      Effect.map(({ definition }) =>
        buildPluginDefinitionLayerFromNegotiatedDescriptor(
          definition,
          configurationInput,
          authentication.releasePublicationEnabled
            ? loaded.descriptor
            : withoutReleasePublicationCapabilities(loaded.descriptor)
        )
      )
    )
  ).pipe(Layer.provide(client))
  return { credentialGeneration: authentication.credentialGeneration, layer: plugin }
})

const clockifyLayer = Effect.fn("FirstPartyPluginRuntime.clockifyLayer")(function*(loaded: LoadedRuntime) {
  const expectedKeys = new Set([
    "apiKey",
    "maximumConcurrency",
    "maximumPages",
    "operationTimeoutMillis",
    "pageSize",
    "userIds",
    "webBaseUrl",
    "workspaceId"
  ])
  yield* requireExactKeys(loaded.configuration, expectedKeys)
  const configurationInput = {
    webBaseUrl: yield* textValue(loaded.configuration, "webBaseUrl", "url"),
    workspaceId: yield* textValue(loaded.configuration, "workspaceId"),
    userIds: yield* textValue(loaded.configuration, "userIds"),
    pageSize: yield* integerValue(loaded.configuration, "pageSize"),
    maximumPages: yield* integerValue(loaded.configuration, "maximumPages"),
    maximumConcurrency: yield* integerValue(loaded.configuration, "maximumConcurrency"),
    operationTimeoutMillis: yield* integerValue(loaded.configuration, "operationTimeoutMillis")
  }
  const configuration = yield* Schema.decodeUnknownEffect(ClockifyReadPluginConfiguration)(configurationInput).pipe(
    Effect.mapError(() => configurationFailure("plugin-configuration-schema-invalid"))
  )
  const apiKeyRef = yield* secretValue(loaded.configuration, "apiKey")
  const apiKey = yield* decodeSecret(apiKeyRef)
  const client = ClockifyApiClient.layer.pipe(
    Layer.provide(Layer.succeed(ClockifyApiConfig, {
      apiKey: Redacted.make(apiKey),
      workspaceId: configuration.workspaceId,
      userId: configuration.userIds.split(",")[0]?.trim() ?? "",
      baseUrl: CLOCKIFY_API_ORIGIN
    }))
  )
  const plugin = Layer.unwrap(
    makeClockifyReadPluginRuntime(configurationInput).pipe(
      Effect.map(({ definition }) =>
        buildPluginDefinitionLayerFromNegotiatedDescriptor(
          definition,
          configurationInput,
          loaded.descriptor
        )
      )
    )
  ).pipe(Layer.provide(client))
  return { credentialGeneration: apiKeyRef, layer: plugin }
})

const confluenceLayer = Effect.fn("FirstPartyPluginRuntime.confluenceLayer")(function*(loaded: LoadedRuntime) {
  const authMode = yield* atlassianAuthenticationMode(loaded)
  const expectedKeys = new Set([
    ...(authMode.includesModeKey ? ["authMode"] : []),
    "probePageId",
    "siteBaseUrl",
    "siteId",
    "spaceId",
    ...(authMode.value === "oauth" ? ["oauthProfileId"] : ["apiToken", "email"])
  ])
  yield* requireExactKeys(loaded.configuration, expectedKeys)
  const storedConfigurationInput = {
    siteBaseUrl: yield* textValue(loaded.configuration, "siteBaseUrl", "url"),
    siteId: yield* textValue(loaded.configuration, "siteId"),
    spaceId: yield* textValue(loaded.configuration, "spaceId"),
    probePageId: yield* textValue(loaded.configuration, "probePageId"),
    ...((authMode.value === "oauth") && { oauthVerifiedSiteId: yield* textValue(loaded.configuration, "siteId") })
  }
  const configuration = yield* Schema.decodeUnknownEffect(ConfluencePageAdapterConfiguration)(
    storedConfigurationInput
  ).pipe(
    Effect.mapError(() => configurationFailure("plugin-configuration-schema-invalid"))
  )
  const authentication = yield* atlassianAuthentication(
    loaded,
    authMode.value,
    "confluence",
    configuration.siteBaseUrl.origin,
    configuration.siteId
  )
  const configurationWithCachedIdentity = {
    ...storedConfigurationInput,
    ...(!(authentication.verifiedUser === null) && {
      oauthVerifiedUser: {
        ...authentication.verifiedUser,
        displayName: boundedConfluenceUserName(authentication.verifiedUser.displayName),
        publicName: boundedConfluenceUserName(authentication.verifiedUser.publicName)
      }
    })
  }
  const configurationInput = Option.isSome(
      Schema.decodeUnknownOption(ConfluencePageAdapterConfiguration)(configurationWithCachedIdentity)
    )
    ? configurationWithCachedIdentity
    : storedConfigurationInput
  const apiClient = ConfluenceApiClient.layer.pipe(
    Layer.provide(Layer.succeed(ConfluenceApiConfig, {
      baseUrl: configuration.siteBaseUrl.origin,
      auth: authentication.auth
    }))
  )
  const pageClient = confluencePageClientLayer.pipe(Layer.provide(apiClient))
  const converter = MarkdownConverterLayer.pipe(
    Layer.provide(Layer.merge(AdfSchemaValidatorLayer, AtlaskitTransformersLayer))
  )
  const plugin = buildPluginDefinitionLayerFromNegotiatedDescriptor(
    confluencePagePluginDefinition,
    configurationInput,
    loaded.descriptor
  ).pipe(
    Layer.provide(Layer.merge(pageClient, converter))
  )
  return { credentialGeneration: authentication.credentialGeneration, layer: plugin }
})

export type CodeCommitClientsLayer = Layer.Layer<
  ReadClient.CodeCommitReadClient | ReviewClient.CodeCommitReviewClient,
  never,
  HttpClient.HttpClient
>

const liveCodeCommitClients = (
  awsConfiguration: Layer.Layer<AwsClientConfig.AwsClientConfig>
) => {
  const readClient = ReadClient.CodeCommitReadClient.live.pipe(Layer.provide(awsConfiguration))
  const reviewProvider = ReviewClient.CodeCommitReviewProviderLive.pipe(
    Layer.provide(awsConfiguration)
  )
  const reviewClient = ReviewClient.CodeCommitReviewClient.layer.pipe(
    Layer.provide(Layer.merge(readClient, reviewProvider))
  )
  return Layer.merge(readClient, reviewClient)
}

/** Bind only CodeCommit and its identity lookup to a dedicated transport. @internal */
export const codeCommitClientsLayer = (
  httpClient?: HttpClient.HttpClient,
  awsConfiguration: Layer.Layer<AwsClientConfig.AwsClientConfig> = AwsClientConfig.Default
): CodeCommitClientsLayer =>
  httpClient === undefined
    ? liveCodeCommitClients(awsConfiguration)
    : liveCodeCommitClients(awsConfiguration).pipe(
      Layer.provide(Layer.succeed(HttpClient.HttpClient, httpClient))
    )

const codeCommitLayer = Effect.fn("FirstPartyPluginRuntime.codeCommitLayer")(function*(
  loaded: LoadedRuntime,
  clients: CodeCommitClientsLayer
) {
  const expectedKeys = new Set(["profile", "region", "repositoryName"])
  yield* requireExactKeys(loaded.configuration, expectedKeys)
  const profile = yield* credentialTextValue(loaded.configuration, "profile")
  const region = yield* textValue(loaded.configuration, "region")
  const configuration = yield* Schema.decodeUnknownEffect(CodeCommitPluginConfiguration)({
    profile: profile.value,
    region,
    repositoryName: yield* textValue(loaded.configuration, "repositoryName")
  }).pipe(Effect.mapError(() => configurationFailure("plugin-configuration-schema-invalid")))
  const identity = yield* Effect.gen(function*() {
    const readClient = yield* ReadClient.CodeCommitReadClient
    return yield* readClient.discoverAccount(configuration)
  }).pipe(
    // @effect-diagnostics-next-line strictEffectProvide:off
    Effect.provide(clients),
    Effect.mapError(() => configurationFailure("plugin-credential-identity-unavailable"))
  )
  return {
    credentialGeneration: `${profile.generation}\0${region}\0${identity.accountId}\0${identity.arn}`,
    layer: buildPluginDefinitionLayerFromNegotiatedDescriptor(
      codeCommitPluginDefinition,
      { ...configuration, runtimeIdentity: identity },
      loaded.descriptor
    ).pipe(Layer.provide(clients))
  }
})

const codePipelineLayer = Effect.fn("FirstPartyPluginRuntime.codePipelineLayer")(function*(
  loaded: LoadedRuntime,
  client: CodePipelineReadClientService | undefined
) {
  const expectedKeys = new Set([
    "actionPageSize",
    "maximumActionPages",
    "maximumActionsPerExecution",
    "maximumExecutionPages",
    "operationTimeoutMillis",
    "pipelineName",
    "profile",
    "region"
  ])
  if (loaded.descriptorGeneration === "current") expectedKeys.add("maximumLogBytes")
  yield* requireExactKeys(loaded.configuration, expectedKeys)
  const profile = yield* credentialTextValue(loaded.configuration, "profile")
  const region = yield* textValue(loaded.configuration, "region")
  const configuration = {
    profile: profile.value,
    region,
    pipelineName: yield* textValue(loaded.configuration, "pipelineName"),
    maximumExecutionPages: yield* integerValue(loaded.configuration, "maximumExecutionPages"),
    actionPageSize: yield* integerValue(loaded.configuration, "actionPageSize"),
    maximumActionPages: yield* integerValue(loaded.configuration, "maximumActionPages"),
    maximumActionsPerExecution: yield* integerValue(loaded.configuration, "maximumActionsPerExecution"),
    maximumLogBytes: loaded.descriptorGeneration === "current"
      ? yield* integerValue(loaded.configuration, "maximumLogBytes")
      : 262_144,
    operationTimeoutMillis: yield* integerValue(loaded.configuration, "operationTimeoutMillis")
  }
  const clientLayer = client === undefined
    ? CodePipelineReadClient.live
    : Layer.succeed(CodePipelineReadClient, client)
  const identity = yield* Effect.gen(function*() {
    const readClient = yield* CodePipelineReadClient
    return yield* readClient.discoverAccount({
      profile: configuration.profile,
      region: configuration.region,
      operationTimeoutMillis: configuration.operationTimeoutMillis
    })
  }).pipe(
    // @effect-diagnostics-next-line strictEffectProvide:off
    Effect.provide(clientLayer),
    Effect.mapError(() => configurationFailure("plugin-credential-identity-unavailable"))
  )
  const canonicalIdentity = {
    ...identity,
    arn: canonicalCodePipelinePrincipalArn(identity.arn)
  }
  return {
    credentialGeneration: `${profile.generation}\0${region}\0${canonicalIdentity.accountId}\0${canonicalIdentity.arn}`,
    layer: buildPluginDefinitionLayerFromNegotiatedDescriptor(
      codePipelinePluginDefinition,
      { ...configuration, runtimeIdentity: canonicalIdentity },
      loaded.descriptor
    ).pipe(Layer.provide(clientLayer))
  }
})

const providerLayer = Effect.fn("FirstPartyPluginRuntime.providerLayer")(function*(
  loaded: LoadedRuntime,
  scope: PluginRuntimeScope,
  codeCommitClients: CodeCommitClientsLayer,
  codePipelineClient: CodePipelineReadClientService | undefined
) {
  switch (loaded.runtime.providerId) {
    case "jira":
      return yield* jiraLayer(loaded, scope)
    case "clockify":
      return yield* clockifyLayer(loaded)
    case "confluence":
      return yield* confluenceLayer(loaded)
    case "codecommit":
      return yield* codeCommitLayer(loaded, codeCommitClients)
    case "codepipeline":
      return yield* codePipelineLayer(loaded, codePipelineClient)
  }
})

const makeRegistry = Effect.fn("FirstPartyPluginRuntime.makeRegistry")(function*(
  codeCommitClients: CodeCommitClientsLayer,
  codePipelineClient: CodePipelineReadClientService | undefined
) {
  const persistence = yield* Persistence
  const secrets = yield* SecretStore
  const digestService = yield* Digest.Digest
  const secureRandom = yield* SecureRandom.SecureRandom
  const httpClient = yield* HttpClient.HttpClient
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const authoritySource = yield* PluginRuntimeAuthoritySource

  const requirements = Layer.mergeAll(
    Layer.succeed(Persistence, persistence),
    Layer.succeed(SecretStore, secrets),
    Layer.succeed(Digest.Digest, digestService),
    Layer.succeed(SecureRandom.SecureRandom, secureRandom),
    Layer.succeed(HttpClient.HttpClient, httpClient),
    Layer.succeed(FileSystem.FileSystem, fileSystem),
    Layer.succeed(Path.Path, path),
    Layer.succeed(PluginRuntimeAuthoritySource, authoritySource)
  )

  return {
    // LayerMap shares a memo map across keys. Isolate the complete connection graph,
    // including adapters that capture clients, while LayerMap still caches each key.
    layer: (scope) =>
      Layer.unwrap(
        Effect.gen(function*() {
          const loaded = yield* loadRuntime(scope)
          const provider = yield* providerLayer(
            loaded,
            scope,
            codeCommitClients,
            codePipelineClient
          )
          const authority = yield* authorityLayer(scope, loaded, provider.credentialGeneration)
          return Layer.mergeAll(readOnlyExecutorLayer, provider.layer, authority.layer).pipe(
            Layer.provide(requirements)
          )
        }).pipe(
          // @effect-diagnostics-next-line strictEffectProvide:off
          Effect.provide(requirements)
        )
      ).pipe(Layer.fresh)
  } satisfies PluginRuntimeRegistryV1
})

/** Injectable first-party registry used to verify complete owning-package runtime wiring. @internal */
export const makeFirstPartyPluginRuntimeRegistry = (
  codeCommitClients: CodeCommitClientsLayer,
  codePipelineClient?: CodePipelineReadClientService
): Layer.Layer<
  PluginRuntimeRegistry,
  never,
  | Persistence
  | SecretStore
  | Digest.Digest
  | SecureRandom.SecureRandom
  | HttpClient.HttpClient
  | FileSystem.FileSystem
  | Path.Path
  | PluginRuntimeAuthoritySource
> => Layer.effect(PluginRuntimeRegistry, makeRegistry(codeCommitClients, codePipelineClient))

/** Production registry for the fixed first-party provider catalog. @internal */
export const FirstPartyPluginRuntimeRegistry = makeFirstPartyPluginRuntimeRegistry(codeCommitClientsLayer())
