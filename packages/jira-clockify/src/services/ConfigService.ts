/**
 * User configuration persistence for jcf defaults (JQL, project, billable).
 *
 * **Mental model**
 *
 * - **File-backed with defaults**: Reads `~/.jcf/config.json`, merging stored values over
 *   {@link defaultJcfConfig}. Missing or corrupt files silently fall back to defaults.
 * - **Partial updates**: {@link ConfigServiceContract.set} merges a patch over the current config.
 *
 * @module
 */
import * as Context from "effect/Context"
import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as EffectRecord from "effect/Record"
import * as Schema from "effect/Schema"
import * as SchemaTransformation from "effect/SchemaTransformation"
import { defaultSessionAgentSettings, SessionAgentSettings } from "../agent/agentSettings.js"
import { isTicketKey } from "../agent/sessions.js"
import { HomeDirectory } from "./HomeDirectory.js"

export interface JcfConfig {
  /** Provider, model and effort read afresh for each session attribution or description. */
  readonly sessionAgent: SessionAgentSettings
  readonly defaultJql: string
  readonly refreshInterval: number
  readonly projectMap: Record<string, string>
  readonly workspaceId: string | null
  readonly defaultProjectId: string | null
  readonly defaultProjectName: string | null
  readonly defaultBillable: boolean
  /**
   * Session Roots: directory prefixes (`~` allowed) whose Agent Sessions may become Proposed
   * Worklogs. Empty means nothing is opted in, so `reconcile --agent` finds nothing — an
   * allowlist, because a denylist grows with every side project.
   */
  readonly sessionRoots: ReadonlyArray<string>
  /**
   * Standing Attributions: directory prefix → Issue Key, for recurring work with no natural
   * ticket (release notes, known-issues documents). Matched longest-prefix-first, and always
   * loses to a branch or path signal, so adding one can only ever add attribution.
   */
  readonly sessionTicketMap: Record<string, string>
  /**
   * Idle Cap in seconds: the longest gap between two Session Activity events still counted as
   * work. 5 minutes is the only setting that produced defensible daily totals over the author's
   * transcripts; 15 gave 6–12h days and 30 gave 11–13h.
   */
  readonly sessionIdleCapSeconds: number
  /**
   * Below this Coding Agent confidence, an attribution is reported but never offered for
   * confirmation, so "yes" at the confirm prompt stays usually-correct.
   */
  readonly sessionConfidenceFloor: number
  /**
   * Dwell Floor in seconds: the shortest stretch that may own time on its own.
   *
   * Concurrent sessions interleave their prompts, and read literally that says the work changed
   * ticket every few minutes. It did not. Fifteen minutes is a working granularity; zero turns the
   * rule off and reports the raw interleaving, which is a day of unreadable slivers.
   */
  readonly sessionDwellSeconds: number
  /**
   * Whether a proposal may name an Issue Key that is not assigned to you.
   *
   * `"assigned"` offers only your own tickets, because a branch cannot tell authoring from
   * reviewing: checking out a colleague's PR puts their key on the branch, and that key then arrives
   * as a proposal for your timesheet. `"any"` offers whatever the signals placed — right for someone
   * who works on tickets assigned to a team rather than a person.
   *
   * Withheld, never dropped: an unowned row is still reported, with its hours, and
   * {@link JcfConfig.sessionOwnershipOverrides} is how one becomes proposable for good.
   */
  readonly sessionOwnership: SessionOwnership
  /**
   * Issue Keys to treat as yours whatever Jira says — your work on somebody else's ticket.
   *
   * Per key rather than a switch, because the honest answer to "is this mine?" differs ticket by
   * ticket, and answering it once should not have to be answered again next week.
   */
  readonly sessionOwnershipOverrides: ReadonlyArray<string>
  /** Globally excluded session tickets. Overlapping eligible sessions absorb their time; solo time is only reported. */
  readonly sessionIgnoredTickets: ReadonlyArray<string>
}

/** Whether a proposal may name only your own Issue Keys, or any; see {@link JcfConfig.sessionOwnership}. */
export const SessionOwnership = Schema.Literals(["assigned", "any"])
export type SessionOwnership = typeof SessionOwnership.Type

/** The values every unset field falls back to, and what `jcf config reset` restores. */
export const defaultJcfConfig: JcfConfig = {
  sessionAgent: defaultSessionAgentSettings,
  defaultJql: "assignee = currentUser() AND status != Done ORDER BY updated DESC",
  refreshInterval: 30,
  projectMap: {},
  workspaceId: null,
  defaultProjectId: null,
  defaultProjectName: null,
  defaultBillable: true,
  sessionRoots: [],
  sessionTicketMap: {},
  sessionIdleCapSeconds: 300,
  sessionConfidenceFloor: 0.7,
  sessionDwellSeconds: 900,
  sessionOwnership: "assigned",
  sessionOwnershipOverrides: [],
  sessionIgnoredTickets: []
}

/** `~/.jcf/config.json` exists but cannot be read or parsed, so a change to it would lose what it holds. */
export class ConfigUnreadable extends Data.TaggedError("ConfigUnreadable")<{ readonly path: string }> {
  override get message() {
    return `Could not read ${this.path}. Fix or remove it, then try again; nothing was changed.`
  }
}

/** The new configuration could not be written. */
export class ConfigNotSaved extends Data.TaggedError("ConfigNotSaved")<{ readonly path: string }> {
  override get message() {
    return `Could not save ${this.path}. Check that the folder is writable.`
  }
}

export interface ConfigServiceContract {
  /** The configuration. An unreadable file is reported as a warning, and jcf's defaults apply. */
  readonly get: Effect.Effect<JcfConfig>
  /** Merge `patch` into the saved configuration. Fails, changing nothing, when the file cannot be read or written. */
  readonly set: (patch: Partial<JcfConfig>) => Effect.Effect<void, ConfigUnreadable | ConfigNotSaved>
  readonly configDir: Effect.Effect<string>
  /** Whether `~/.jcf/config.json` exists; when it does not, `get` is jcf's defaults. */
  readonly fileExists: Effect.Effect<boolean>
}

export class ConfigService extends Context.Service<ConfigService, ConfigServiceContract>()("jcf/ConfigService") {}

const CONFIG_DIR = ".jcf"
const CONFIG_FILE = "config.json"

/**
 * One stored field, left out when the stored value is invalid: that field falls back to its
 * default, and the rest of the file still applies.
 */
const lenient = <S extends Schema.Top>(schema: S) =>
  Schema.optionalKey(schema.pipe(Schema.catchDecoding(() => Effect.succeedNone)))

/** Strings, keeping only the real Issue Keys. */
const IssueKeys = Schema.Array(Schema.String).pipe(
  Schema.decodeTo(
    Schema.Array(Schema.String),
    SchemaTransformation.transform({
      decode: (keys: ReadonlyArray<string>): ReadonlyArray<string> => keys.filter(isTicketKey),
      encode: (keys: ReadonlyArray<string>) => keys
    })
  )
)

/** A directory-prefix → Issue Key map, keeping only the entries whose value is a real Issue Key. */
const TicketMap = Schema.Record(Schema.String, Schema.String).pipe(
  Schema.decodeTo(
    Schema.Record(Schema.String, Schema.String),
    SchemaTransformation.transform({
      decode: (map: { readonly [prefix: string]: string }) => EffectRecord.filter(map, isTicketKey),
      encode: (map: { readonly [prefix: string]: string }) => map
    })
  )
)

/**
 * A finite, positive number of seconds.
 *
 * Zero is rejected rather than merely odd: an Idle Cap of zero makes every presence window
 * zero-length, so both `reconcile --agent` and `watch` report nothing to propose, forever, with
 * nothing on screen to explain it. `jcf config set idle-cap` already refuses it — this is the same
 * rule for the file, which is the other way in.
 */
const PositiveSeconds = Schema.Finite.check(Schema.isGreaterThan(0))

/**
 * A confidence in `[0, 1]`.
 *
 * Narrower than a plain number because the value is compared against a confidence that is itself
 * clamped to `[0, 1]`. There is no `jcf config set` subcommand for this field, so hand-editing the
 * file is the only way to set it — which is exactly where `70` gets written for "70%". Accepting it
 * would withhold every Coding Agent attribution from then on, permanently and with nothing to point
 * at. Out of range falls back to the default instead.
 */
const Confidence = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }))

/**
 * What `~/.jcf/config.json` may hold: one entry per {@link JcfConfig} field, which `satisfies`
 * enforces, so a new setting cannot be saved and then silently dropped on the next read.
 */
const StoredConfig = Schema.Struct(
  {
    sessionAgent: lenient(SessionAgentSettings),
    defaultJql: lenient(Schema.String),
    refreshInterval: lenient(Schema.Number),
    projectMap: lenient(Schema.Record(Schema.String, Schema.String)),
    workspaceId: lenient(Schema.NullOr(Schema.String)),
    defaultProjectId: lenient(Schema.NullOr(Schema.String)),
    defaultProjectName: lenient(Schema.NullOr(Schema.String)),
    defaultBillable: lenient(Schema.Boolean),
    sessionRoots: lenient(Schema.Array(Schema.String)),
    sessionTicketMap: lenient(TicketMap),
    sessionIdleCapSeconds: lenient(PositiveSeconds),
    sessionConfidenceFloor: lenient(Confidence),
    // Zero is meaningful here, unlike an Idle Cap: it turns the Dwell Floor off.
    sessionDwellSeconds: lenient(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))),
    sessionOwnership: lenient(SessionOwnership),
    sessionOwnershipOverrides: lenient(IssueKeys),
    sessionIgnoredTickets: lenient(IssueKeys)
  } satisfies { readonly [Field in keyof JcfConfig]-?: Schema.Top }
)

const decodeStoredConfig = Schema.decodeUnknownOption(StoredConfig)

/**
 * The stored fields worth keeping, out of whatever `~/.jcf/config.json` happens to contain.
 *
 * Exported for testing: this is the one place a hand-edited file meets the rest of jcf, and a value
 * that gets through here wrongly is one that changes behaviour with nothing on screen to explain it.
 */
export const parseConfigPatch = (content: string): Partial<JcfConfig> => {
  const parsed: unknown = JSON.parse(content)
  const stored: Option.Option<Partial<JcfConfig>> = decodeStoredConfig(parsed)
  return Option.getOrElse(stored, (): Partial<JcfConfig> => ({}))
}

export const layer = Layer.effect(
  ConfigService,
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const home = (yield* HomeDirectory).path
    const dir = path.join(home, CONFIG_DIR)
    const filePath = path.join(dir, CONFIG_FILE)

    const ensureDir = Effect.gen(function*() {
      const exists = yield* fs.exists(dir)
      if (!exists) yield* fs.makeDirectory(dir, { recursive: true })
    })

    const readStrict: Effect.Effect<JcfConfig, ConfigUnreadable> = Effect.gen(function*() {
      const exists = yield* fs.exists(filePath)
      if (!exists) return defaultJcfConfig
      const content = yield* fs.readFileString(filePath)
      const parsed = yield* Effect.try({
        try: () => parseConfigPatch(content),
        catch: (): "invalid-json" => "invalid-json"
      })
      return { ...defaultJcfConfig, ...parsed }
    }).pipe(Effect.mapError(() => new ConfigUnreadable({ path: filePath })))

    const read: Effect.Effect<JcfConfig> = readStrict.pipe(
      Effect.catch((error) =>
        Effect.logWarning(`Could not read ${error.path}; using jcf's defaults until it is fixed.`).pipe(
          Effect.as(defaultJcfConfig)
        )
      )
    )

    const write = (config: JcfConfig) =>
      Effect.gen(function*() {
        yield* ensureDir
        yield* fs.writeFileString(filePath, JSON.stringify(config, null, 2))
      })

    return {
      get: read,
      set: (patch) =>
        Effect.gen(function*() {
          const current = yield* readStrict
          yield* write({ ...current, ...patch }).pipe(Effect.mapError(() => new ConfigNotSaved({ path: filePath })))
        }),
      configDir: Effect.succeed(dir),
      // An unreadable folder reads as "no file": `get` then serves defaults, which is what this reports.
      fileExists: fs.exists(filePath).pipe(
        Effect.catch((error) => Effect.logWarning(`Could not check for ${filePath}`, error).pipe(Effect.as(false)))
      )
    }
  })
)
