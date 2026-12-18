/**
 * Lets the code-server frame on a console page use the session you signed in with in a normal tab.
 *
 * code-server's login cookie is `SameSite=Lax`, and Firefox keeps a framed site's cookies in a separate
 * jar per top-level site. So inside the console page the frame never sees that cookie, and signing in
 * inside the frame does not stick either. The background script copies the cookie into the jars of the
 * console sites as `SameSite=None`, and removes the copies when you sign out.
 *
 * The copy stays `httpOnly` on code-server's own host: the console page cannot read it, and the frame's
 * address carries no secret.
 */
import { CODE_SERVER_ORIGIN } from "./EntryUrl.js"

/** code-server's login cookie. */
export const SESSION_COOKIE = "code-server-session"

/**
 * The top-level sites whose cookie jars get the copy: the commercial console's
 * (`eu-central-1.console.aws.amazon.com` is in `https://amazon.com`). Firefox keys a jar by site, so
 * any `amazon.com` page that frames code-server would send it; China and GovCloud get no copy.
 */
export const CONSOLE_SITES: ReadonlyArray<string> = ["https://amazon.com"]

/**
 * The one cookie the background script reads at start. Firefox host permissions take no port
 * (bugs 1362809, 1468162) and cookies are not kept per port, so the code names the cookie itself.
 */
export const SIGN_IN_QUERY = { url: `${CODE_SERVER_ORIGIN}/`, name: SESSION_COOKIE }

/** The part of Firefox's `cookies.Cookie` the bridge reads. */
export interface Cookie {
  readonly name: string
  readonly value: string
  readonly domain: string
  readonly path: string
  readonly expirationDate?: number
  readonly partitionKey?: { readonly topLevelSite?: string }
  /** The cookie store: `firefox-default`, a container's, or a private window's. Copies stay in it. */
  readonly storeId: string
}

/**
 * The part of Firefox's `cookies.onChanged` details the bridge reads. An overwrite fires a removal with
 * cause `overwrite` and then the new cookie; that removal is not a sign-out.
 */
export interface CookieChange {
  readonly removed: boolean
  readonly cause: "evicted" | "expired" | "explicit" | "expired_overwrite" | "overwrite"
  readonly cookie: Cookie
}

/** Arguments for `cookies.set`. */
export interface SetCookie {
  readonly storeId: string
  readonly url: string
  readonly name: string
  readonly value: string
  readonly path: string
  readonly httpOnly: true
  readonly secure: true
  readonly sameSite: "no_restriction"
  readonly expirationDate?: number
  readonly partitionKey: { readonly topLevelSite: string }
}

/** Arguments for `cookies.remove`. */
export interface RemoveCookie {
  readonly storeId: string
  readonly url: string
  readonly name: string
  readonly partitionKey: { readonly topLevelSite: string }
}

/** What the background script does with the cookie jar. */
export type BridgeStep =
  | { readonly _tag: "Set"; readonly details: SetCookie }
  | { readonly _tag: "Remove"; readonly details: RemoveCookie }

const codeServerHost = new URL(CODE_SERVER_ORIGIN).hostname

/** True for the login cookie code-server set in a normal tab, not for one of the bridge's copies. */
export const isSignInCookie = (cookie: Cookie): boolean =>
  cookie.name === SESSION_COOKIE && cookie.domain === codeServerHost && cookie.partitionKey?.topLevelSite === undefined

/**
 * The copy of a sign-in cookie for one console site's jar, in the store the sign-in happened in (a
 * container's session never lands in the default store); a session cookie stays a session cookie.
 */
const copyFor = (cookie: Cookie, topLevelSite: string): SetCookie => {
  const details: SetCookie = {
    storeId: cookie.storeId,
    url: `http://${codeServerHost}${cookie.path}`,
    name: SESSION_COOKIE,
    value: cookie.value,
    path: cookie.path,
    httpOnly: true,
    secure: true,
    sameSite: "no_restriction",
    partitionKey: { topLevelSite }
  }
  return cookie.expirationDate === undefined ? details : { ...details, expirationDate: cookie.expirationDate }
}

/**
 * The steps that mirror one sign-in cookie, present or removed, into every console site's jar of the
 * same store. The removal half of an overwrite is skipped: run unordered, it could delete the fresh copy.
 */
export const bridgeSteps = (change: CookieChange): ReadonlyArray<BridgeStep> => {
  if (!isSignInCookie(change.cookie)) return []
  if (change.removed && change.cause === "overwrite") return []
  const { path, storeId } = change.cookie
  const url = `http://${codeServerHost}${path}`
  return CONSOLE_SITES.map((topLevelSite): BridgeStep =>
    change.removed
      ? { _tag: "Remove", details: { storeId, url, name: SESSION_COOKIE, partitionKey: { topLevelSite } } }
      : { _tag: "Set", details: copyFor(change.cookie, topLevelSite) }
  )
}
