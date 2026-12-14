/**
 * @internal
 */
import { Array as Arr, Context, Effect, Option, pipe, Schema } from "effect"
import { AwsProfileName, AwsRegion } from "../Domain.js"
import type { ConfigError, ProfileDetectionError } from "../Errors.js"
import { defaultReviewConfig, ReviewConfig } from "../ReviewProfile.js"

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const decodingDefault = <A>(value: A): Effect.Effect<A, Schema.SchemaError, never> => Effect.succeed(value)

interface SandboxVolumeMountDefault {
  readonly hostPath: string
  readonly containerPath: string
  readonly readonly: boolean
}

const decodeAwsRegion = Schema.decodeSync(AwsRegion)
const emptyStrings: Array<string> = []
const emptyEnv: Record<string, string> = {}
const emptyVolumeMounts: Array<SandboxVolumeMountDefault> = []
const defaultAccountRegions: Array<AwsRegion> = [decodeAwsRegion("us-east-1")]
export const defaultSandboxImage =
  "codercom/code-server@sha256:b88ed46a6ace76a0294a17a24f39aa88032ed0a3692c3d8ab5433b47ab57ccbf"
const legacyDefaultSandboxImage = "codercom/code-server:latest"

export class DetectedProfile extends Schema.Class<DetectedProfile>("DetectedProfile")({
  name: Schema.NonEmptyString.pipe(Schema.brand("AwsProfileName")),
  region: Schema.optionalKey(AwsRegion),
  /** Present when the profile signs in through IAM Identity Center (`sso_session` or `sso_start_url`). */
  sso: Schema.optionalKey(Schema.Literal(true))
}) {}

export const SandboxConfig = Schema.Struct({
  image: Schema.String.pipe(Schema.withDecodingDefaultTypeKey(decodingDefault(defaultSandboxImage))),
  extensions: Schema.Array(Schema.String).pipe(Schema.withDecodingDefaultTypeKey(decodingDefault(emptyStrings))),
  setupCommands: Schema.Array(Schema.String).pipe(
    Schema.withDecodingDefaultTypeKey(decodingDefault(emptyStrings))
  ),
  env: Schema.Record(Schema.String, Schema.String).pipe(
    Schema.withDecodingDefaultTypeKey(decodingDefault(emptyEnv))
  ),
  volumeMounts: Schema.Array(
    Schema.Struct({
      hostPath: Schema.String,
      containerPath: Schema.String,
      readonly: Schema.Boolean.pipe(Schema.withDecodingDefaultTypeKey(decodingDefault(true)))
    })
  ).pipe(
    Schema.withDecodingDefaultTypeKey(
      decodingDefault(emptyVolumeMounts)
    )
  ),
  cloneDepth: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).pipe(
    Schema.withDecodingDefaultTypeKey(decodingDefault(0))
  )
})

export type SandboxConfig = typeof SandboxConfig.Type

export const defaultSandboxConfig: SandboxConfig = Schema.decodeSync(SandboxConfig)({})

export const AccountConfig = Schema.Struct({
  profile: AwsProfileName,
  regions: Schema.Array(AwsRegion).pipe(
    Schema.withDecodingDefaultTypeKey(decodingDefault(defaultAccountRegions))
  ),
  enabled: Schema.Boolean.pipe(Schema.withDecodingDefaultTypeKey(decodingDefault(true)))
})

export type AccountConfig = typeof AccountConfig.Type

export const TuiConfig = Schema.Struct({
  accounts: Schema.Array(AccountConfig),
  autoDetect: Schema.Boolean.pipe(Schema.withDecodingDefaultTypeKey(decodingDefault(true))),
  autoRefresh: Schema.Boolean.pipe(Schema.withDecodingDefaultTypeKey(decodingDefault(true))),
  refreshIntervalSeconds: Schema.Number.pipe(Schema.withDecodingDefaultTypeKey(decodingDefault(300))),
  review: ReviewConfig.pipe(
    Schema.withDecodingDefaultTypeKey(decodingDefault(defaultReviewConfig))
  ),
  sandbox: SandboxConfig.pipe(
    Schema.withDecodingDefaultTypeKey(decodingDefault(defaultSandboxConfig))
  )
})

export type TuiConfig = typeof TuiConfig.Type

/** Migrate only the mutable image tag previously emitted by the settings UI. */
export const migrateLegacySandboxImage = (config: TuiConfig): TuiConfig =>
  config.sandbox.image === legacyDefaultSandboxImage
    ? { ...config, sandbox: { ...config.sandbox, image: defaultSandboxImage } }
    : config

export const accountsFromDetected = (detected: ReadonlyArray<DetectedProfile>): TuiConfig["accounts"] =>
  detected.map((profile) => ({
    profile: profile.name,
    regions: profile.region !== undefined && profile.region.length > 0 ? [profile.region] : [],
    enabled: false
  }))

const defaultTuiConfig: TuiConfig = Schema.decodeSync(TuiConfig)({ accounts: [] })

/** A fresh config: the schema's decoding defaults, with the detected profiles listed as disabled accounts. */
export const makeDefaultConfig = (detected: ReadonlyArray<DetectedProfile> = []): TuiConfig => ({
  ...defaultTuiConfig,
  accounts: accountsFromDetected(detected)
})

// ---------------------------------------------------------------------------
// INI Parsing (Schema-validated)
// ---------------------------------------------------------------------------

const decodeDetectedProfile = Schema.decodeUnknownOption(DetectedProfile)

interface RawSection {
  readonly name: string
  readonly region?: string
  readonly sso?: true
}

/** `[sso-session …]` and `[services …]` sections configure sign-in and endpoints; they are not profiles. */
const nonProfileSection = /^(?:sso-session|services)\s/u
const ssoKeys: ReadonlySet<string> = new Set(["sso_session", "sso_start_url"])

const parseIniSections = (content: string): Array<RawSection> => {
  const lines = content.split("\n")
  const sections: Array<RawSection> = []
  let current: { name: string; region?: string; sso?: true } | null = null

  for (const line of lines) {
    const trimmed = line.trim()
    if (trimmed.length === 0 || trimmed.startsWith("#") || trimmed.startsWith(";")) continue

    const profileMatch = trimmed.match(/^\[(?:profile\s+)?(.+)\]$/)
    if (profileMatch?.[1] !== undefined) {
      if (current !== null) sections.push(current)
      const header = profileMatch[1].trim()
      current = nonProfileSection.test(header) ? null : { name: header }
    } else if (current !== null && trimmed.includes("=")) {
      const [key, ...valueParts] = trimmed.split("=")
      const name = key?.trim().toLowerCase() ?? ""
      if (ssoKeys.has(name) && valueParts.join("=").trim().length > 0) current.sso = true
      if (name === "region") {
        const region = valueParts.join("=").trim()
        if (region.length === 0) delete current.region
        else current.region = region
      }
    }
  }
  if (current !== null) sections.push(current)
  return sections
}

export const parseAwsConfig = (content: string): ReadonlyArray<DetectedProfile> =>
  pipe(
    parseIniSections(content),
    Arr.map((section) => decodeDetectedProfile(section)),
    Arr.filter(Option.isSome),
    Arr.map((profile) => profile.value),
    Arr.dedupeWith((a, b) => a.name === b.name)
  )

// ---------------------------------------------------------------------------
// Internal service: resolved config paths
// ---------------------------------------------------------------------------

export class ConfigPaths extends Context.Service<
  ConfigPaths,
  {
    readonly configPath: Effect.Effect<string, ConfigError>
    readonly homePath: Effect.Effect<string, ProfileDetectionError>
  }
>()("@knpkv/codecommit-core/ConfigPaths") {}
