/**
 * XDG-compliant config path resolution and secure file I/O for Atlassian tools.
 *
 * **Mental model**
 *
 * - **Injectable home directory**: {@link HomeDirectoryTag} is an Effect service so tests
 *   can substitute a temp dir without touching env vars. {@link HomeDirectoryLive} reads
 *   `HOME` / `USERPROFILE` via Effect `Config`.
 * - **XDG hierarchy**: `~/.config/atlassian/<toolName>/` — respects `XDG_CONFIG_HOME` override.
 * - **Secure by default**: {@link ensureConfigDir} creates dirs at `0o700`;
 *   {@link writeSecureFile} writes at `0o600`.
 *
 * **Common tasks**
 *
 * - Resolve config dir: {@link getConfigDir}
 * - Get auth file path: {@link getAuthPath}
 * - Write credential files: {@link writeSecureFile}
 *
 * @module
 */
import * as Config from "effect/Config"
import * as Context from "effect/Context"
import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import type * as PlatformError from "effect/PlatformError"
import * as Random from "effect/Random"

/**
 * Error when home directory cannot be determined.
 *
 * @category Errors
 */
export class HomeDirectoryError extends Data.TaggedError("HomeDirectoryError")<{
  readonly cause?: unknown
}> {
  override get message(): string {
    return this.cause === undefined
      ? "Cannot determine home directory: HOME/USERPROFILE not set"
      : "Cannot determine the config directory: its environment settings could not be read"
  }
}

// A config source that fails to read (not one that lacks the key) is reported as a typed failure, so
// callers can handle it like any other storage error.
const readSetting = <A>(setting: Config.Config<A>): Effect.Effect<A, HomeDirectoryError> =>
  Effect.mapError(setting, (cause) => new HomeDirectoryError({ cause }))

/**
 * Service for getting the home directory.
 * Allows mocking in tests.
 *
 * @category Services
 */
export interface HomeDirectory {
  readonly get: () => Effect.Effect<string, HomeDirectoryError>
}

/**
 * Tag for the HomeDirectory service.
 *
 * @category Services
 */
export class HomeDirectoryTag extends Context.Service<
  HomeDirectoryTag,
  HomeDirectory
>()("@knpkv/atlassian-common/HomeDirectory") {}

const HomeSetting = Config.option(Config.String("HOME"))
const UserProfileSetting = Config.option(Config.String("USERPROFILE"))

/**
 * Default implementation using HOME/USERPROFILE env vars.
 *
 * @category Layers
 */
export const HomeDirectoryLive: Layer.Layer<HomeDirectoryTag> = Layer.succeed(
  HomeDirectoryTag,
  {
    get: () =>
      Effect.gen(function*() {
        // USERPROFILE is read only when HOME is unset: a HOME that fails to read is that failure, cause kept.
        const home = yield* readSetting(HomeSetting)
        const opt = Option.isSome(home) ? home : yield* readSetting(UserProfileSetting)
        return yield* Option.match(opt, {
          onNone: () => Effect.fail(new HomeDirectoryError({})),
          onSome: (home) => Effect.succeed(home)
        })
      })
  }
)

const XdgConfigHome = Config.option(Config.String("XDG_CONFIG_HOME"))

/**
 * XDG config directory for Atlassian tools.
 * Returns ~/.config/atlassian by default.
 *
 * @category Utilities
 */
export const getConfigDir = (
  toolName?: string
): Effect.Effect<string, HomeDirectoryError, HomeDirectoryTag | Path.Path> =>
  Effect.gen(function*() {
    const homeDir = yield* HomeDirectoryTag
    const pathSvc = yield* Path.Path
    const home = yield* homeDir.get()

    // Use XDG_CONFIG_HOME if set, otherwise ~/.config
    const xdgOpt = yield* readSetting(XdgConfigHome)
    const xdgConfig = Option.getOrElse(xdgOpt, () => pathSvc.join(home, ".config"))
    const baseDir = pathSvc.join(xdgConfig, "atlassian")

    return toolName ? pathSvc.join(baseDir, toolName) : baseDir
  })

/**
 * Get auth file path for a specific tool.
 *
 * @category Utilities
 */
export const getAuthPath = (
  toolName: string
): Effect.Effect<string, HomeDirectoryError, HomeDirectoryTag | Path.Path> =>
  Effect.gen(function*() {
    const path = yield* Path.Path
    const configDir = yield* getConfigDir(toolName)
    return path.join(configDir, "auth.json")
  })

/**
 * Get OAuth config file path for a specific tool.
 *
 * @category Utilities
 */
export const getOAuthConfigPath = (
  toolName: string
): Effect.Effect<string, HomeDirectoryError, HomeDirectoryTag | Path.Path> =>
  Effect.gen(function*() {
    const path = yield* Path.Path
    const configDir = yield* getConfigDir(toolName)
    return path.join(configDir, "oauth.json")
  })

/**
 * Get auth profiles file path for a specific tool.
 *
 * @category Utilities
 */
export const getProfilesPath = (
  toolName: string
): Effect.Effect<string, HomeDirectoryError, HomeDirectoryTag | Path.Path> =>
  Effect.gen(function*() {
    const path = yield* Path.Path
    const configDir = yield* getConfigDir(toolName)
    return path.join(configDir, "profiles.json")
  })

/**
 * Ensure config directory exists with secure permissions.
 *
 * @category Utilities
 */
export const ensureConfigDir = (
  toolName: string
): Effect.Effect<
  string,
  HomeDirectoryError | PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path | HomeDirectoryTag
> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const configDir = yield* getConfigDir(toolName)

    yield* fs.makeDirectory(configDir, { recursive: true })

    // Set secure permissions (owner only)
    yield* fs.chmod(configDir, 0o700)

    return configDir
  })

// How many temporary names a write tries before giving up. Each is a fresh random draw, so a second clash
// takes two writers drawing the same sequence, which only a shared seed does.
const TEMP_NAME_ATTEMPTS = 5

/**
 * Create a temporary file next to `filePath` holding `content` and return its path. The name is created
 * exclusively, so a writer only ever writes and later removes a file it created: a name another write
 * already holds is skipped for a new one. A failed write removes the file it created.
 */
const createTempFile = (
  fs: FileSystem.FileSystem,
  filePath: string,
  content: string,
  attempt = 1
): Effect.Effect<string, PlatformError.PlatformError> =>
  Effect.gen(function*() {
    const suffix = (yield* Random.nextIntBetween(0, Number.MAX_SAFE_INTEGER)).toString(36)
    const tempPath = `${filePath}.${suffix}.tmp`
    return yield* fs.writeFileString(tempPath, content, { flag: "wx", mode: 0o600 }).pipe(
      Effect.as(tempPath),
      Effect.catch((error) =>
        error.reason._tag !== "AlreadyExists"
          // The file is this write's own: it was created, then the write failed
          ? fs.remove(tempPath).pipe(Effect.ignore({ log: true }), Effect.andThen(Effect.fail(error)))
          : attempt < TEMP_NAME_ATTEMPTS
          ? createTempFile(fs, filePath, content, attempt + 1)
          : Effect.fail(error)
      )
    )
  })

/**
 * Write a file readable only by its owner (600), replacing it in one step.
 *
 * The content goes to a temporary file next to `filePath`, which is then renamed over it, so a write
 * that fails part-way leaves the old file whole. Writing in place would truncate it
 * first: a credential store cut short there reads as corrupt and can be rebuilt from less than it held.
 * Each write creates its own temporary file and removes it when the write fails; it never touches
 * another write's. A write runs to the end once started, even when interrupted: an interrupt between
 * creating the temporary file and removing it would leave a copy of the credentials beside the store.
 *
 * @category Utilities
 */
export const writeSecureFile = (
  filePath: string,
  content: string
): Effect.Effect<void, PlatformError.PlatformError, FileSystem.FileSystem> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const tempPath = yield* createTempFile(fs, filePath, content)

    yield* Effect.gen(function*() {
      // Set secure permissions (owner only); `mode` above is narrowed by the umask
      yield* fs.chmod(tempPath, 0o600)
      yield* fs.rename(tempPath, filePath)
    }).pipe(Effect.onError(() => fs.remove(tempPath).pipe(Effect.ignore({ log: true }))))
  }).pipe(Effect.uninterruptible)
