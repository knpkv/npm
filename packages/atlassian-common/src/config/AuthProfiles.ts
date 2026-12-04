/**
 * Multi-account/site auth profile storage for Atlassian CLIs.
 *
 * **Mental model**
 *
 * - `profiles.json` is the source of truth for multiple logged-in accounts/sites.
 * - The active profile is mirrored to the legacy `auth.json` token file so older
 *   single-profile consumers keep working.
 * - Existing single-token installs are treated as a one-profile store on read.
 *
 * @module
 */
import * as Clock from "effect/Clock"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import type * as Path from "effect/Path"
import * as Schema from "effect/Schema"
import {
  ensureConfigDir,
  getProfilesPath,
  type HomeDirectoryError,
  type HomeDirectoryTag,
  writeSecureFile
} from "./ConfigPaths.js"
import { type OAuthToken, OAuthTokenSchema } from "./OAuthSchemas.js"
import { deleteToken, FileSystemError, loadToken, saveToken } from "./TokenStorage.js"

/**
 * A persisted Atlassian auth profile.
 *
 * @category Schema
 */
export const AuthProfileSchema = Schema.Struct({
  /** Stable identifier derived from account and cloud IDs. */
  id: Schema.String,
  /** Human-readable profile label. */
  name: Schema.String,
  /** OAuth token and selected site metadata. */
  token: OAuthTokenSchema,
  /** ISO timestamp when the profile was first created. */
  created_at: Schema.String,
  /** ISO timestamp when the profile was last updated. */
  updated_at: Schema.String
})

/**
 * Type for a persisted Atlassian auth profile.
 *
 * @category Types
 */
export type AuthProfile = Schema.Schema.Type<typeof AuthProfileSchema>

/**
 * Schema for the profile registry file.
 *
 * @category Schema
 */
export const AuthProfilesFileSchema = Schema.Struct({
  /** Active profile ID. Omitted when no profile is active. */
  activeProfileId: Schema.optional(Schema.String),
  /** Known auth profiles for this CLI. */
  profiles: Schema.Array(AuthProfileSchema)
})

/**
 * Type for the profile registry file.
 *
 * @category Types
 */
export type AuthProfilesFile = Schema.Schema.Type<typeof AuthProfilesFileSchema>

const emptyProfiles = (): AuthProfilesFile => ({ profiles: [] })

const decodeJson = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json))

const parseJsonOrNull = (content: string): Schema.Json | null => {
  try {
    return decodeJson(content)
  } catch {
    return null
  }
}

const hostFromUrl = (url: string): string => {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

const normalizeProfileIdPart = (value: string): string =>
  value.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "")

/**
 * Build a stable profile ID from token site and user identity.
 *
 * @category Utilities
 */
export const profileIdFromToken = (token: OAuthToken): string => {
  const account = token.user?.account_id ? normalizeProfileIdPart(token.user.account_id) : "unknown-account"
  const site = normalizeProfileIdPart(token.cloud_id || hostFromUrl(token.site_url))
  return `${account}@${site}`
}

/**
 * Build a readable profile label from token site and user identity.
 *
 * @category Utilities
 */
export const profileNameFromToken = (token: OAuthToken): string => {
  const site = hostFromUrl(token.site_url)
  if (!token.user) return site
  const email = token.user.email.length > 0 ? ` (${token.user.email})` : ""
  return `${token.user.name}${email} @ ${site}`
}

/**
 * Create a profile record from an OAuth token.
 *
 * @category Utilities
 */
export const profileFromToken = (token: OAuthToken, now: Date): AuthProfile => {
  const timestamp = now.toISOString()
  return {
    id: profileIdFromToken(token),
    name: profileNameFromToken(token),
    token,
    created_at: timestamp,
    updated_at: timestamp
  }
}

const activeProfileFromStore = (store: AuthProfilesFile): AuthProfile | null => {
  if (store.profiles.length === 0) return null
  if (!store.activeProfileId) return store.profiles[0] ?? null
  return store.profiles.find((profile) => profile.id === store.activeProfileId) ?? store.profiles[0] ?? null
}

// Put `profile` first and make it active, replacing the stored profile with its id.
const withActiveProfile = (store: AuthProfilesFile, profile: AuthProfile): AuthProfilesFile => ({
  activeProfileId: profile.id,
  profiles: [profile, ...store.profiles.filter((stored) => stored.id !== profile.id)]
})

const withoutProfile = (store: AuthProfilesFile, profile: AuthProfile): AuthProfilesFile => {
  const profiles = store.profiles.filter((stored) => stored.id !== profile.id)
  const activeProfileId = store.activeProfileId === profile.id ? profiles[0]?.id : store.activeProfileId
  return { activeProfileId, profiles }
}

const storeFromLegacyToken = (token: OAuthToken | null, now: Date): AuthProfilesFile =>
  token === null
    ? emptyProfiles()
    : {
      activeProfileId: profileIdFromToken(token),
      profiles: [profileFromToken(token, now)]
    }

const readProfilesFile = (
  toolName: string
): Effect.Effect<
  AuthProfilesFile | null,
  FileSystemError | HomeDirectoryError,
  FileSystem.FileSystem | Path.Path | HomeDirectoryTag
> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const profilesPath = yield* getProfilesPath(toolName)

    const exists = yield* fs.exists(profilesPath).pipe(
      Effect.mapError((cause) => new FileSystemError({ operation: "check", path: profilesPath, cause }))
    )
    if (!exists) return null

    const content = yield* fs.readFileString(profilesPath).pipe(
      Effect.mapError((cause) => new FileSystemError({ operation: "read", path: profilesPath, cause }))
    )

    const parsed = parseJsonOrNull(content)
    if (parsed === null) {
      yield* Effect.logWarning(`Corrupted profiles.json at ${profilesPath} - could not parse JSON`)
      return null
    }

    return yield* Schema.decodeUnknownEffect(AuthProfilesFileSchema)(parsed).pipe(
      Effect.catch((e) =>
        Effect.logWarning(`Invalid profile schema in ${profilesPath}: ${e}`).pipe(
          Effect.map(() => null)
        )
      )
    )
  })

/**
 * Load all auth profiles for a tool.
 *
 * Falls back to the legacy single-token file when `profiles.json` does not exist.
 *
 * @category Profile Storage
 */
export const loadProfiles = (
  toolName: string
): Effect.Effect<
  AuthProfilesFile,
  FileSystemError | HomeDirectoryError,
  FileSystem.FileSystem | Path.Path | HomeDirectoryTag
> =>
  Effect.gen(function*() {
    const profiles = yield* readProfilesFile(toolName)
    if (profiles !== null) return profiles
    const legacyToken = yield* loadToken(toolName)
    const nowMs = yield* Clock.currentTimeMillis
    return storeFromLegacyToken(legacyToken, new Date(nowMs))
  })

/**
 * Write `profiles.json` alone, without the `auth.json` mirror, and return the store as written. Once this
 * succeeds the profiles are stored: `profiles.json` is the store, `auth.json` only a copy for older readers.
 *
 * @category Profile Storage
 */
export const writeProfilesFile = (
  toolName: string,
  store: AuthProfilesFile
) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    yield* ensureConfigDir(toolName)
    const profilesPath = yield* getProfilesPath(toolName)
    const normalized: AuthProfilesFile = {
      activeProfileId: activeProfileFromStore(store)?.id,
      profiles: store.profiles
    }
    yield* writeSecureFile(profilesPath, JSON.stringify(normalized, null, 2)).pipe(
      Effect.provideService(FileSystem.FileSystem, fs)
    )
    return normalized
  })

/**
 * Mirror the active profile of `store` to the legacy `auth.json`, or delete it when none is active.
 *
 * @category Profile Storage
 */
export const mirrorActiveToken = (
  toolName: string,
  store: AuthProfilesFile
) => {
  const active = activeProfileFromStore(store)
  return active !== null ? saveToken(toolName, active.token) : deleteToken(toolName)
}

/**
 * Save auth profiles and mirror the active profile to `auth.json`.
 *
 * @category Profile Storage
 */
export const saveProfiles = (
  toolName: string,
  store: AuthProfilesFile
) =>
  writeProfilesFile(toolName, store).pipe(
    Effect.flatMap((written) => mirrorActiveToken(toolName, written))
  )

/**
 * Insert or update a profile from a token and make it active.
 *
 * @category Profile Storage
 */
export const saveProfileToken = (
  toolName: string,
  token: OAuthToken
) =>
  Effect.gen(function*() {
    const store = yield* loadProfiles(toolName)
    const nowMs = yield* Clock.currentTimeMillis
    const next = profileFromToken(token, new Date(nowMs))
    const existing = store.profiles.find((stored) => stored.id === next.id)
    const profile: AuthProfile = existing !== undefined ? { ...next, created_at: existing.created_at } : next
    yield* saveProfiles(toolName, withActiveProfile(store, profile))
    return profile
  })

/**
 * Store a refreshed token in `profiles.json`, but only while a profile still holds the refresh token that
 * was sent to Atlassian, in one load and save. The refreshed token goes into that profile in place, keeping
 * its id, creation time and position. No other profile is written, even one whose id the refreshed token
 * maps to, and the active profile stays as it is: a switch made while the grant was in flight is kept.
 * The `auth.json` mirror is left to the caller (`mirrorActiveToken`), so it can tell a token that is stored
 * from one that is not, whatever happens to the mirror.
 *
 * `skipIf` runs after the store is read and before anything is written; when it gives `true`, nothing is
 * written. A caller uses it to drop a write whose token went bad while the read was under way.
 *
 * Returns the saved profile and the store as written, or `null` when nothing was written.
 *
 * @category Profile Storage
 */
export const rotateProfileToken = (
  toolName: string,
  spentRefreshToken: string,
  token: OAuthToken,
  options: { readonly skipIf?: Effect.Effect<boolean> } = {}
) =>
  Effect.gen(function*() {
    const store = yield* loadProfiles(toolName)
    const spent = store.profiles.find((stored) => stored.token.refresh_token === spentRefreshToken)
    if (spent === undefined) return null
    if (options.skipIf !== undefined && (yield* options.skipIf)) return null
    const nowMs = yield* Clock.currentTimeMillis
    const profile: AuthProfile = {
      ...profileFromToken(token, new Date(nowMs)),
      id: spent.id,
      created_at: spent.created_at
    }
    const written = yield* writeProfilesFile(toolName, {
      ...store,
      profiles: store.profiles.map((stored) => stored.id === spent.id ? profile : stored)
    })
    return { profile, store: written }
  })

/**
 * Store a refreshed token, but only while a profile still holds the refresh token that was sent to
 * Atlassian: `rotateProfileToken`, then the `auth.json` mirror.
 *
 * Used after a refresh grant: a re-login or removal that landed while the grant was in flight has
 * already replaced or dropped the spent token, and the refresh must not overwrite the new login or
 * bring the removed profile back. Returns the saved profile, or `null` when nothing was written.
 *
 * @category Profile Storage
 */
export const saveRotatedToken = (
  toolName: string,
  spentRefreshToken: string,
  token: OAuthToken
) =>
  rotateProfileToken(toolName, spentRefreshToken, token).pipe(
    Effect.flatMap((rotated) =>
      rotated === null
        ? Effect.succeed(null)
        : mirrorActiveToken(toolName, rotated.store).pipe(Effect.as(rotated.profile))
    )
  )

/**
 * Load the active auth profile.
 *
 * @category Profile Storage
 */
export const loadActiveProfile = (
  toolName: string
) =>
  loadProfiles(toolName).pipe(
    Effect.map(activeProfileFromStore)
  )

/**
 * Load the active OAuth token.
 *
 * @category Profile Storage
 */
export const loadActiveProfileToken = (
  toolName: string
) =>
  loadActiveProfile(toolName).pipe(
    Effect.map((profile) => profile?.token ?? null)
  )

/**
 * Set the active profile by ID.
 *
 * @category Profile Storage
 */
export const setActiveProfile = (
  toolName: string,
  profileId: string
) =>
  Effect.gen(function*() {
    const store = yield* loadProfiles(toolName)
    const profile = store.profiles.find((stored) => stored.id === profileId)
    if (!profile) return null
    yield* saveProfiles(toolName, { ...store, activeProfileId: profile.id })
    return profile
  })

/**
 * Resolve a profile by ID, name, site URL, cloud ID, or account ID.
 *
 * @category Utilities
 */
export const findProfile = (
  profiles: ReadonlyArray<AuthProfile>,
  selector: string
): AuthProfile | null =>
  profiles.find((profile) =>
    profile.id === selector ||
    profile.name === selector ||
    profile.token.site_url === selector ||
    profile.token.cloud_id === selector ||
    profile.token.user?.account_id === selector
  ) ?? null

/**
 * Set the active profile using a flexible selector.
 *
 * @category Profile Storage
 */
export const setActiveProfileBySelector = (
  toolName: string,
  selector: string
) =>
  Effect.gen(function*() {
    const store = yield* loadProfiles(toolName)
    const profile = findProfile(store.profiles, selector)
    if (!profile) return null
    yield* saveProfiles(toolName, { ...store, activeProfileId: profile.id })
    return profile
  })

/**
 * Remove a profile by ID.
 *
 * @category Profile Storage
 */
export const deleteProfile = (
  toolName: string,
  profileId: string
) =>
  Effect.gen(function*() {
    const store = yield* loadProfiles(toolName)
    const profile = store.profiles.find((stored) => stored.id === profileId)
    if (!profile) return null
    yield* saveProfiles(toolName, withoutProfile(store, profile))
    return profile
  })

/**
 * Remove a profile using a flexible selector.
 *
 * @category Profile Storage
 */
export const deleteProfileBySelector = (
  toolName: string,
  selector: string
) =>
  Effect.gen(function*() {
    const store = yield* loadProfiles(toolName)
    const profile = findProfile(store.profiles, selector)
    if (!profile) return null
    return yield* deleteProfile(toolName, profile.id)
  })

/**
 * Remove the active profile.
 *
 * @category Profile Storage
 */
export const deleteActiveProfile = (
  toolName: string
) =>
  Effect.gen(function*() {
    const active = yield* loadActiveProfile(toolName)
    if (!active) {
      yield* deleteToken(toolName)
      return null
    }
    return yield* deleteProfile(toolName, active.id)
  })
