/**
 * The refreshes one auth instance remembers: which token each spent refresh token was traded for, whether
 * that token reached the profile store, and whether Atlassian has since rejected its own refresh token.
 * Pure functions over an immutable map, so the table's rules can be checked without a store or a clock.
 *
 * @internal
 */
import type { OAuthError } from "../../auth/OAuthErrors.js"
import type { OAuthToken } from "../../config/OAuthSchemas.js"

// How many refreshes one instance remembers. An entry outlives its use once its login is logged in again
// or removed, so only the newest stay; a long-running watcher refreshes far fewer times than this between
// two reads of the same token.
export const ROTATIONS_KEPT = 32

/**
 * A token a refresh granted, whether it has reached the profile store, and the grant that rejected its
 * refresh token (`null` until one does).
 */
export interface Rotation {
  readonly successor: OAuthToken
  readonly saved: boolean
  readonly rejected: OAuthError | null
}

/** The rejection recorded for a remembered successor's refresh token, or `null` when none was. */
export const rejectionOf = (known: ReadonlyMap<string, Rotation>, refreshToken: string): OAuthError | null =>
  [...known.values()].find((rotation) => rotation.successor.refresh_token === refreshToken)?.rejected ?? null

/** Record that Atlassian rejected `refreshToken`, for every remembered successor holding it. */
export const markRejected = (
  known: ReadonlyMap<string, Rotation>,
  refreshToken: string,
  error: OAuthError
): ReadonlyMap<string, Rotation> =>
  new Map(
    [...known].map(([spent, rotation]): readonly [string, Rotation] => [
      spent,
      rotation.successor.refresh_token === refreshToken ? { ...rotation, rejected: error } : rotation
    ])
  )

/**
 * The newest token granted from `refreshToken`, following each successor's own refresh, or `null` when
 * none was. A caller that read its token several refreshes ago lands on the live one, not on a successor
 * whose refresh token is spent too.
 */
export const newestGranted = (
  known: ReadonlyMap<string, Rotation>,
  refreshToken: string,
  hops = 0
): OAuthToken | null => {
  const next = known.get(refreshToken)?.successor
  if (next === undefined || hops >= ROTATIONS_KEPT) return null
  return newestGranted(known, next.refresh_token, hops + 1) ?? next
}

/** Whether this instance's rotations lead from refresh token `from`, in one or more grants, to `to`. */
export const leadsTo = (known: ReadonlyMap<string, Rotation>, from: string, to: string, hops = 0): boolean => {
  const next = known.get(from)?.successor
  if (next === undefined || hops >= ROTATIONS_KEPT) return false
  return next.refresh_token === to || leadsTo(known, next.refresh_token, to, hops + 1)
}

/**
 * Keep at most `ROTATIONS_KEPT` rotations, dropping the oldest saved one first, then the oldest rejected
 * one. A saved rotation's token is in the store, so the table only shortens a caller's path to it. A
 * rejected one still stops this instance sending its dead refresh token again, so it outlasts saved ones.
 * A rotation that never reached the store and was never rejected holds the only live refresh token of its
 * login, so it goes only when every kept rotation is like it, which takes that many failed saves in a row.
 */
export const boundRotations = (known: ReadonlyMap<string, Rotation>): ReadonlyMap<string, Rotation> => {
  if (known.size <= ROTATIONS_KEPT) return known
  const entries = [...known]
  const oldestSaved = entries.findIndex(([, rotation]) => rotation.saved)
  const oldestRejected = entries.findIndex(([, rotation]) => rotation.rejected !== null)
  const drop = oldestSaved !== -1 ? oldestSaved : oldestRejected !== -1 ? oldestRejected : 0
  return boundRotations(new Map(entries.filter((_, index) => index !== drop)))
}

/**
 * Mark the rotations from `refreshToken` up to the one that granted `persisted` as saved: the store now
 * holds `persisted`, so every token before it is spent. Later rotations stay as they are; they may not
 * have reached the store.
 */
export const markSaved = (
  known: ReadonlyMap<string, Rotation>,
  refreshToken: string,
  persisted: OAuthToken,
  hops = 0
): ReadonlyMap<string, Rotation> => {
  const rotation = known.get(refreshToken)
  // A chain cannot be longer than the table, so this ends even on a cycle.
  if (rotation === undefined || hops >= ROTATIONS_KEPT) return known
  const marked = new Map(known).set(refreshToken, { ...rotation, saved: true })
  return rotation.successor.refresh_token === persisted.refresh_token
    ? marked
    : markSaved(marked, rotation.successor.refresh_token, persisted, hops + 1)
}
