/**
 * Persistent token and OAuth config storage with schema validation and secure file I/O.
 *
 * **Mental model**
 *
 * - **Load returns null, not error**: {@link loadToken} and {@link loadOAuthConfig} return
 *   `null` for missing/corrupt files — callers decide whether absence is an error.
 * - **Save is atomic**: Writes go through {@link writeSecureFile}, which writes a `0o600` temporary
 *   file and renames it over the old one.
 * - **Schema-gated reads**: JSON is parsed then validated via `Schema.decodeUnknownEffect` —
 *   corrupt data is treated as absent rather than crashing.
 *
 * **Common tasks**
 *
 * - Load stored token: {@link loadToken}
 * - Persist after refresh: {@link saveToken}
 * - Check expiration: {@link isTokenExpired}
 *
 * @module
 */
import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import type * as Path from "effect/Path"
import type * as PlatformError from "effect/PlatformError"
import * as Schema from "effect/Schema"
import { unsafeCurrentTimeMillis } from "../internal/legacyWallClock.js"
import { type HomeDirectoryError, type HomeDirectoryTag } from "./ConfigPaths.js"
import { ensureConfigDir, getAuthPath, getOAuthConfigPath, writeSecureFile } from "./ConfigPaths.js"
import { type OAuthConfig, OAuthConfigSchema, type OAuthToken, OAuthTokenSchema } from "./OAuthSchemas.js"

const decodeJson = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json))

const parseJsonOrNull = (content: string): Schema.Json | null => {
  try {
    return decodeJson(content)
  } catch {
    return null
  }
}

/**
 * Error during file system operations.
 *
 * @category Errors
 */
export class FileSystemError extends Data.TaggedError("FileSystemError")<{
  readonly operation: string
  readonly path: string
  readonly cause?: unknown
}> {
  override get message(): string {
    return `Failed to ${this.operation} file at ${this.path}`
  }
}

/**
 * Load stored OAuth token from disk.
 *
 * @param toolName - The tool name (e.g., "confluence", "jira")
 * @returns The stored token or null if not found/invalid
 *
 * @category Token Storage
 */
export const loadToken = (
  toolName: string
): Effect.Effect<
  OAuthToken | null,
  FileSystemError | HomeDirectoryError,
  FileSystem.FileSystem | Path.Path | HomeDirectoryTag
> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const tokenPath = yield* getAuthPath(toolName)

    const exists = yield* fs.exists(tokenPath).pipe(
      Effect.mapError((cause) => new FileSystemError({ operation: "check", path: tokenPath, cause }))
    )
    if (!exists) {
      return null
    }

    const content = yield* fs.readFileString(tokenPath).pipe(
      Effect.mapError((cause) => new FileSystemError({ operation: "read", path: tokenPath, cause }))
    )

    const parsed = yield* Effect.sync(() => parseJsonOrNull(content))
    if (parsed === null) {
      yield* Effect.logWarning(`Corrupted auth.json at ${tokenPath} — could not parse JSON`)
      return null
    }

    return yield* Schema.decodeUnknownEffect(OAuthTokenSchema)(parsed).pipe(
      Effect.catch((e) =>
        Effect.logWarning(`Invalid token schema in ${tokenPath}: ${e}`).pipe(
          Effect.map(() => null)
        )
      )
    )
  })

/**
 * Save OAuth token to disk with secure permissions.
 *
 * @param toolName - The tool name (e.g., "confluence", "jira")
 * @param token - The token to save
 *
 * @category Token Storage
 */
export const saveToken = (
  toolName: string,
  token: OAuthToken
): Effect.Effect<
  void,
  FileSystemError | HomeDirectoryError | PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path | HomeDirectoryTag
> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    yield* ensureConfigDir(toolName)
    const tokenPath = yield* getAuthPath(toolName)

    yield* writeSecureFile(tokenPath, JSON.stringify(token, null, 2)).pipe(
      Effect.provideService(FileSystem.FileSystem, fs)
    )
  })

/**
 * Delete stored OAuth token.
 *
 * @param toolName - The tool name (e.g., "confluence", "jira")
 *
 * @category Token Storage
 */
export const deleteToken = (
  toolName: string
): Effect.Effect<void, FileSystemError | HomeDirectoryError, FileSystem.FileSystem | Path.Path | HomeDirectoryTag> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const tokenPath = yield* getAuthPath(toolName)

    // Already gone is the outcome we want; any other failure leaves the token on disk, so it is reported.
    yield* fs.remove(tokenPath).pipe(
      Effect.catchIf((error) => error.reason._tag === "NotFound", () => Effect.void),
      Effect.mapError((cause) => new FileSystemError({ operation: "delete", path: tokenPath, cause }))
    )
  })

/**
 * Load OAuth client configuration from disk.
 *
 * @param toolName - The tool name (e.g., "confluence", "jira")
 * @returns The stored config or null if not found/invalid
 *
 * @category OAuth Config
 */
export const loadOAuthConfig = (
  toolName: string
): Effect.Effect<
  OAuthConfig | null,
  FileSystemError | HomeDirectoryError,
  FileSystem.FileSystem | Path.Path | HomeDirectoryTag
> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const configPath = yield* getOAuthConfigPath(toolName)

    const exists = yield* fs.exists(configPath).pipe(
      Effect.mapError((cause) => new FileSystemError({ operation: "check", path: configPath, cause }))
    )
    if (!exists) {
      return null
    }

    const content = yield* fs.readFileString(configPath).pipe(
      Effect.mapError((cause) => new FileSystemError({ operation: "read", path: configPath, cause }))
    )

    const parsed = yield* Effect.sync(() => parseJsonOrNull(content))
    if (parsed === null) {
      yield* Effect.logWarning(`Corrupted oauth config at ${configPath} — could not parse JSON`)
      return null
    }

    return yield* Schema.decodeUnknownEffect(OAuthConfigSchema)(parsed).pipe(
      Effect.catch((e) =>
        Effect.logWarning(`Invalid OAuth config schema in ${configPath}: ${e}`).pipe(
          Effect.map(() => null)
        )
      )
    )
  })

/**
 * Save OAuth client configuration to disk with secure permissions.
 *
 * @param toolName - The tool name (e.g., "confluence", "jira")
 * @param config - The config to save
 *
 * @category OAuth Config
 */
export const saveOAuthConfig = (
  toolName: string,
  config: OAuthConfig
): Effect.Effect<
  void,
  FileSystemError | HomeDirectoryError | PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path | HomeDirectoryTag
> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    yield* ensureConfigDir(toolName)
    const configPath = yield* getOAuthConfigPath(toolName)

    yield* writeSecureFile(configPath, JSON.stringify(config, null, 2)).pipe(
      Effect.provideService(FileSystem.FileSystem, fs)
    )
  })

/**
 * Check if token is expired or about to expire.
 *
 * @param token - The token to check
 * @param bufferMs - Buffer time in ms before expiration (default: 5 minutes)
 * @returns True if token is expired or will expire within buffer time
 *
 * @category Utilities
 */
export const isTokenExpiredAt = (
  token: OAuthToken,
  nowMs: number,
  bufferMs: number = 5 * 60 * 1000
): boolean => nowMs >= token.expires_at - bufferMs

/**
 * Check token expiration using the host clock.
 *
 * @deprecated Effect workflows should call {@link isTokenExpiredAt} with
 * `Clock.currentTimeMillis`. This wrapper preserves the existing synchronous
 * public API until the next major release.
 */
export const isTokenExpired = (token: OAuthToken, bufferMs: number = 5 * 60 * 1000): boolean =>
  isTokenExpiredAt(token, unsafeCurrentTimeMillis(), bufferMs)
