/**
 * @title PermissionService — permission state management
 *
 * Ref<Config> backed by `~/.codecommit/permissions.json`.
 *
 * On construction (Layer build time), reads the file
 * into a Ref. All subsequent `check()` calls are O(1) Ref lookups — no disk
 * I/O. Only `set()` mutates the Ref AND writes to disk (atomic: tmp → rename).
 * Every mutation runs under one lock, so a read-modify-write can't be overwritten by a concurrent one
 * finishing in between, and the shared temp file is only ever written by one save at a time.
 *
 * Key invariant: an operation missing from the file defaults to `"allow"`,
 * which means "prompt the user". A fresh install with empty permissions.json
 * prompts for every API call — zero-trust by default.
 *
 * @module
 */
import { Config, Context, Effect, Layer, Ref, Schema, Semaphore } from "effect"
import * as FileSystem from "effect/FileSystem"
import { ConfigError } from "../Errors.js"
import { allOperations, getOperationMeta, type OperationName, registerOperation } from "./operations.js"

export type { BuiltinOperation, OperationMeta, OperationName } from "./operations.js"
export { allOperations, getOperationMeta, registerOperation }

// On-disk format. Schema decoding with defaults means
// corrupt or missing files gracefully degrade to empty state (everything prompts).

export const PermissionState = Schema.Literals(["always_allow", "allow", "deny"])
export type PermissionState = typeof PermissionState.Type
const emptyPermissions: Record<string, PermissionState> = {}
const defaultPermissionState: PermissionState = "allow"

const AuditConfig = Schema.Struct({
  enabled: Schema.Boolean.pipe(Schema.withDecodingDefaultTypeKey(Effect.succeed(false))),
  retentionDays: Schema.Number.pipe(Schema.withDecodingDefaultTypeKey(Effect.succeed(30)))
})

const PermissionsConfig = Schema.Struct({
  permissions: Schema.Record(Schema.String, PermissionState).pipe(
    Schema.withDecodingDefaultTypeKey(Effect.succeed(emptyPermissions))
  ),
  audit: AuditConfig.pipe(
    Schema.withDecodingDefaultTypeKey(Effect.succeed(Schema.decodeSync(AuditConfig)({})))
  )
})

type PermissionsConfig = typeof PermissionsConfig.Type

const decodeConfig = Schema.decodeUnknownSync(PermissionsConfig)
const decodeConfigText = Schema.decodeUnknownEffect(Schema.fromJsonString(PermissionsConfig))

/**
 * Reads the owner's persisted policy before each host-owned provider call, so revocations apply
 * without restarting another application. Missing policy means a prompt would be required;
 * unreadable or invalid policy fails closed. The path is server-private and this reader cannot grant.
 */
export const makeSavedPermissionCheck = Effect.fn("PermissionService.makeSavedPermissionCheck")(
  function*(path: string) {
    const fs = yield* FileSystem.FileSystem
    return Effect.fn("PermissionService.checkSaved")(function*(operation: OperationName) {
      const exists = yield* fs.exists(path).pipe(
        Effect.mapError((cause) => new ConfigError({ message: "Couldn't read saved permissions", cause }))
      )
      if (!exists) return defaultPermissionState
      const config = yield* fs.readFileString(path).pipe(
        Effect.flatMap(decodeConfigText),
        Effect.mapError((cause) => new ConfigError({ message: "Couldn't decode saved permissions", cause }))
      )
      return config.permissions[operation] ?? defaultPermissionState
    })
  }
)

// Uses Effect FileSystem — works in Bun, Node, tests.
// Atomic write: write to .tmp, then rename. Prevents corruption on crash.

const resolvePermissionsPath = Config.String("HOME").pipe(
  Config.orElse(() => Config.String("USERPROFILE")),
  Config.map((h) => `${h}/.codecommit/permissions.json`)
)

const loadFromDisk = (fs: FileSystem.FileSystem, path: string): Effect.Effect<PermissionsConfig> =>
  fs.readFileString(path).pipe(
    Effect.flatMap(decodeConfigText),
    // Any failure → empty config → everything prompts
    // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
    Effect.catch(() => Effect.succeed(decodeConfig({})))
  )

const saveToDisk = (fs: FileSystem.FileSystem, path: string, config: PermissionsConfig): Effect.Effect<void> =>
  Effect.gen(function*() {
    const dir = path.replace(/\/[^/]+$/, "")
    // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
    yield* fs.makeDirectory(dir, { recursive: true }).pipe(Effect.catch(() => Effect.void))
    const tmpPath = `${path}.tmp`
    yield* fs.writeFileString(tmpPath, JSON.stringify(config, null, 2))
    yield* fs.rename(tmpPath, path)
    // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
  }).pipe(Effect.catch(() => Effect.void))

/** Saves the whole file atomically (temp file, then rename); a failure names the path. */
const writeToDisk = (
  fs: FileSystem.FileSystem,
  path: string,
  config: PermissionsConfig
): Effect.Effect<void, ConfigError> =>
  Effect.gen(function*() {
    yield* fs.makeDirectory(path.replace(/\/[^/]+$/, ""), { recursive: true })
    const tmpPath = `${path}.tmp`
    yield* fs.writeFileString(tmpPath, JSON.stringify(config, null, 2))
    yield* fs.rename(tmpPath, path)
  }).pipe(Effect.mapError((cause) => new ConfigError({ message: `Couldn't save ${path}`, cause })))

export interface PermissionServiceContract {
  readonly check: (operation: OperationName) => Effect.Effect<PermissionState>
  readonly set: (operation: OperationName, state: PermissionState) => Effect.Effect<void>
  /**
   * Sets every operation of one category (for example all reads) in one atomic write, so first run can
   * grant CodeCommit reads at once while writes keep prompting. Memory changes only after the file is
   * saved; a failed save fails here instead of leaving a grant that disappears on restart.
   */
  readonly setCategory: (category: "read" | "write", state: PermissionState) => Effect.Effect<void, ConfigError>
  readonly getAll: () => Effect.Effect<Record<string, PermissionState>>
  readonly resetAll: () => Effect.Effect<void>
  readonly isAuditEnabled: () => Effect.Effect<boolean>
  readonly getAuditRetention: () => Effect.Effect<number>
  readonly setAudit: (
    opts: { enabled?: boolean | undefined; retentionDays?: number | undefined }
  ) => Effect.Effect<void>
}

const makePermissionService = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const permPath = yield* resolvePermissionsPath.pipe(
    // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
    Effect.catch(() => Effect.succeed("/tmp/.codecommit/permissions.json"))
  )
  // In-memory state. All check() calls read from here.
  // Only set() mutates it AND writes to disk.
  const initial = yield* loadFromDisk(fs, permPath)
  const configRef = yield* Ref.make<PermissionsConfig>(initial)
  const mutation = yield* Semaphore.make(1)

  // O(1) — Ref.get + property lookup. The "allow" default is the key invariant:
  // missing operation → prompt the user.
  const check = (operation: OperationName): Effect.Effect<PermissionState> =>
    Ref.get(configRef).pipe(Effect.map((c) => c.permissions[operation] ?? defaultPermissionState))

  const set = (operation: OperationName, state: PermissionState): Effect.Effect<void> =>
    Effect.gen(function*() {
      yield* Ref.update(configRef, (c) => ({
        ...c,
        permissions: { ...c.permissions, [operation]: state }
      }))
      const config = yield* Ref.get(configRef)
      yield* saveToDisk(fs, permPath, config)
    }).pipe(mutation.withPermit)

  const setCategory = (category: "read" | "write", state: PermissionState): Effect.Effect<void, ConfigError> =>
    Effect.gen(function*() {
      const current = yield* Ref.get(configRef)
      const granted = Object.fromEntries(
        allOperations()
          .filter(([, meta]) => meta.category === category)
          .map(([operation]) => [operation, state])
      )
      const next = { ...current, permissions: { ...current.permissions, ...granted } }
      // Saved, then applied, with no interruption between: memory never disagrees with a saved file.
      yield* Effect.uninterruptible(writeToDisk(fs, permPath, next).pipe(Effect.andThen(Ref.set(configRef, next))))
    }).pipe(mutation.withPermit)

  const getAll = (): Effect.Effect<Record<string, PermissionState>> =>
    Ref.get(configRef).pipe(Effect.map((c) => c.permissions))

  const resetAll = (): Effect.Effect<void> =>
    Effect.gen(function*() {
      yield* Ref.update(configRef, (c) => ({ ...c, permissions: {} }))
      const config = yield* Ref.get(configRef)
      yield* saveToDisk(fs, permPath, config)
    }).pipe(mutation.withPermit)

  const isAuditEnabled = (): Effect.Effect<boolean> => Ref.get(configRef).pipe(Effect.map((c) => c.audit.enabled))

  const getAuditRetention = (): Effect.Effect<number> =>
    Ref.get(configRef).pipe(Effect.map((c) => c.audit.retentionDays))

  const setAudit = (
    opts: { enabled?: boolean | undefined; retentionDays?: number | undefined }
  ): Effect.Effect<void> =>
    Effect.gen(function*() {
      yield* Ref.update(configRef, (c) => ({
        ...c,
        audit: {
          enabled: opts.enabled ?? c.audit.enabled,
          retentionDays: opts.retentionDays ?? c.audit.retentionDays
        }
      }))
      const config = yield* Ref.get(configRef)
      yield* saveToDisk(fs, permPath, config)
    }).pipe(mutation.withPermit)

  return {
    check,
    set,
    setCategory,
    getAll,
    resetAll,
    isAuditEnabled,
    getAuditRetention,
    setAudit
  } satisfies PermissionServiceContract
})

// Context.Service key with an explicit live layer for v4 beta.
// The effect block runs once at Layer construction: reads file, creates Ref.
// FileSystem comes from the providing layer (PlatformLive in Server.ts).
export class PermissionService extends Context.Service<
  PermissionService,
  PermissionServiceContract
>()("PermissionService") {
  static readonly Default = Layer.effect(PermissionService, makePermissionService)
}
