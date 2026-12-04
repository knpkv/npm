/**
 * OAuth2 login, token refresh and profile management for an Atlassian CLI.
 *
 * **Mental model**
 *
 * - **One flow, many CLIs**: `jira` and `confluence` differ only in the storage
 *   namespace, scopes, the names in their messages and their "not logged in"
 *   error. {@link makeAtlassianCliAuth} takes those as options; each CLI keeps
 *   its own service tag and public interface and delegates to this.
 * - **Refresh lock**: a `Ref` of in-flight refreshes keyed by refresh token
 *   prevents concurrent refreshes of one credential — the first caller refreshes,
 *   the others on that token await the same Deferred. A caller on another profile
 *   never joins it.
 * - **Browser-based login**: starts a local callback server, opens the browser,
 *   and awaits the OAuth code with a 5-minute timeout. A browser that will not
 *   open is reported on stderr and the wait continues: the URL is printed first.
 *
 * @example
 * ```ts
 * const layer = Layer.effect(
 *   JiraAuth,
 *   makeAtlassianCliAuth({ toolName: "jira-cli", commandName: "jira", productName: "Jira", scopes, authMissing })
 * ).pipe(Layer.provide(NodeCliAuthLive))
 * ```
 *
 * @module
 */
import * as Clock from "effect/Clock"
import * as Console from "effect/Console"
import * as Crypto from "effect/Crypto"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as HttpClient from "effect/http/HttpClient"
import * as Path from "effect/Path"
import type * as PlatformError from "effect/PlatformError"
import { ChildProcessSpawner } from "effect/process"
import * as Redacted from "effect/Redacted"
import * as Ref from "effect/Ref"
import * as Semaphore from "effect/Semaphore"
import { buildAuthUrl, computeCodeChallenge, generateCodeVerifier } from "../auth/OAuthEndpoints.js"
import { LoginExpiredError, OAuthError } from "../auth/OAuthErrors.js"
import {
  buildOAuthTokenAt,
  exchangeCodeForTokens,
  getAccessibleResources,
  getUserInfo,
  refreshToken,
  revokeToken
} from "../auth/OAuthOperations.js"
import { generateUUID } from "../auth/uuid.js"
import type { AuthProfile } from "../config/AuthProfiles.js"
import {
  deleteActiveProfile,
  deleteProfileBySelector,
  loadActiveProfile,
  loadActiveProfileToken,
  loadProfiles,
  mirrorActiveToken,
  rotateProfileToken,
  saveProfileToken,
  setActiveProfileBySelector
} from "../config/AuthProfiles.js"
import type { HomeDirectoryError } from "../config/ConfigPaths.js"
import { HomeDirectoryTag } from "../config/ConfigPaths.js"
import type { OAuthConfig, OAuthToken, OAuthUser } from "../config/OAuthSchemas.js"
import type { FileSystemError } from "../config/TokenStorage.js"
import { isTokenExpiredAt, loadOAuthConfig, saveOAuthConfig } from "../config/TokenStorage.js"
import { callbackUrl, HttpServerFactoryTag, startCallbackServer } from "./internal/oauthServer.js"
import { openBrowser } from "./openBrowser.js"

type StorageError = FileSystemError | HomeDirectoryError | PlatformError.PlatformError

/**
 * What distinguishes one Atlassian CLI's auth from another's.
 *
 * @category Types
 */
export interface AtlassianCliAuthOptions<MissingError> {
  /** Storage namespace under `~/.config/atlassian/` (e.g. `"jira-cli"`). */
  readonly toolName: string
  /** Binary name used in hints such as "Run 'jira auth login'". */
  readonly commandName: string
  /** Product name used in "No Jira sites found for this account". */
  readonly productName: string
  /** OAuth scopes requested at login. */
  readonly scopes: ReadonlyArray<string>
  /** The CLI's own "not logged in" error, so callers keep catching their tag. */
  readonly authMissing: () => MissingError
  /**
   * Consulted only when the tool has no stored OAuth config; a config it returns
   * is saved under {@link toolName}, migrating it.
   */
  readonly legacyOAuthConfig?: Effect.Effect<
    OAuthConfig | null,
    FileSystemError | HomeDirectoryError,
    FileSystem.FileSystem | Path.Path | HomeDirectoryTag
  >
}

/**
 * Options for the login method.
 *
 * @category Types
 */
export interface LoginOptions {
  /** Site URL to select (for accounts with multiple sites) */
  readonly siteUrl?: string
}

/**
 * Information about an accessible Atlassian site.
 *
 * @category Types
 */
export interface AccessibleSite {
  readonly id: string
  readonly name: string
  readonly url: string
}

/**
 * Who an Atlassian CLI is: the part of {@link AtlassianCliAuthOptions} its `auth` commands also read.
 * A CLI defines it once and passes the same value to both, so the setup text lists exactly the
 * scopes `login` requests.
 *
 * @category Types
 */
export type AtlassianCliDescriptor = Pick<AtlassianCliAuthOptions<never>, "commandName" | "productName" | "scopes">

/**
 * The auth operations an Atlassian CLI exposes.
 *
 * @category Types
 */
export interface AtlassianCliAuth<MissingError> {
  /** Configure OAuth client credentials */
  readonly configure: (config: OAuthConfig) => Effect.Effect<void, StorageError>
  /** Check if OAuth is configured */
  readonly isConfigured: () => Effect.Effect<boolean, StorageError>
  /** Start OAuth login flow. Returns list of sites if multiple are available and none was chosen. */
  readonly login: (
    options?: LoginOptions
  ) => Effect.Effect<ReadonlyArray<AccessibleSite> | void, OAuthError | StorageError>
  /** Revoke (best effort) and remove stored authentication */
  readonly logout: () => Effect.Effect<void, OAuthError | StorageError>
  /**
   * Get access token, refreshing if needed. Fails with {@link LoginExpiredError} when Atlassian rejects the
   * stored refresh token; the profile stays until the user logs in again or removes it.
   */
  readonly getAccessToken: () => Effect.Effect<
    Redacted.Redacted<string>,
    MissingError | OAuthError | LoginExpiredError | StorageError
  >
  /** Get cloud ID from stored token */
  readonly getCloudId: () => Effect.Effect<string, MissingError | StorageError>
  /** Get site URL from stored token */
  readonly getSiteUrl: () => Effect.Effect<string, MissingError | StorageError>
  /** Get current user info from stored token */
  readonly getCurrentUser: () => Effect.Effect<OAuthUser | null, StorageError>
  /** Get active auth profile */
  readonly getActiveProfile: () => Effect.Effect<AuthProfile | null, StorageError>
  /** List stored auth profiles */
  readonly listProfiles: () => Effect.Effect<ReadonlyArray<AuthProfile>, StorageError>
  /** Switch active profile by ID, name, site URL, cloud ID, or account ID */
  readonly switchProfile: (selector: string) => Effect.Effect<AuthProfile | null, StorageError>
  /** Remove stored profile by ID, name, site URL, cloud ID, or account ID */
  readonly removeProfile: (selector: string) => Effect.Effect<AuthProfile | null, StorageError>
  /**
   * Whether a token is stored for the active profile, not whether the login still works: a profile whose
   * refresh token Atlassian rejected stays stored until the user logs in again or removes it.
   */
  readonly isLoggedIn: () => Effect.Effect<boolean, StorageError>
}

type RefreshError = OAuthError | LoginExpiredError | StorageError
// How a claimed refresh ends: the token its grant returned, or another token for the same login, which
// each caller judges for itself once the claim is released. `failure` is the rejected grant that led to
// it, `null` when no grant was sent. `spent` is set when the token is this instance's remembered
// successor of that refresh token, whose save may have failed: the caller saves it only once it has
// checked the token against its own tries.
type RefreshStep =
  | { readonly _tag: "Granted"; readonly token: OAuthToken }
  | {
    readonly _tag: "Found"
    readonly token: OAuthToken
    readonly failure: OAuthError | null
    readonly spent: string | null
  }

const found = (token: OAuthToken, failure: OAuthError | null, spent: string | null): RefreshStep => ({
  _tag: "Found",
  token,
  failure,
  spent
})
type RefreshDeferred = Deferred.Deferred<RefreshStep, RefreshError>

// A caller's place in a credential's refresh: the owner runs it, everyone else awaits its result.
interface RefreshClaim {
  readonly deferred: RefreshDeferred
  readonly owner: boolean
}

// Atlassian rotates refresh tokens: the response carries a replacement and the
// one we sent is consumed server-side. Interrupting between the round-trip and
// the save therefore destroys the credential — the next refresh is rejected and
// the user has to log in again.
//
// Interruption is routine here, not hypothetical: this runs during layer
// construction on every CLI invocation, and jcf's nvim statusline kills the
// process on `VimLeave`. So the grant and the persist are atomic.
//
// The region carries its own deadline rather than relying on a caller's.
// `Effect.timeout` is a race, and racing an uninterruptible loser means waiting
// for it — an outer bound would go inert and, worse, an uninterruptible region
// with no deadline of its own absorbs SIGINT/SIGTERM entirely
// (`NodeRuntime.runMain`'s signal handlers only interrupt the main fiber),
// leaving a process that ignores Ctrl-C. The deadline forked inside the region
// is itself interruptible, so it does bound this.
//
// Abandoning the round-trip cannot prove the grant did not land: Atlassian may
// consume the refresh token and rotate it after we have stopped listening, and
// no client-side deadline changes that. So the deadline is paired with the rule
// in `getAccessToken` — a refresh that fails without a verdict never asks for a
// new login. The credential survives to be retried, and only a real rejection
// ends the session.
const REFRESH_TIMEOUT = "30 seconds"

/**
 * Whether two stored tokens belong to one login: the same known site and the same known account. Used to
 * accept a token another process rotated; a token with no stored site or account proves nothing.
 */
const sameLogin = (stored: OAuthToken, refreshing: OAuthToken): boolean =>
  refreshing.cloud_id !== "" &&
  stored.cloud_id === refreshing.cloud_id &&
  stored.user !== undefined &&
  refreshing.user !== undefined &&
  refreshing.user.account_id !== "" &&
  stored.user.account_id === refreshing.user.account_id

/**
 * Whether a failed refresh means Atlassian rejected the refresh token itself, the one verdict that
 * ends the session: the caller then gets {@link LoginExpiredError}, telling the user to log in again.
 *
 * A refresh can fail without saying anything about the token — transport error, timeout,
 * interruption — and the grant may even have been consumed server-side, so those fail with the
 * original error and the next call retries: a re-login there turned a flaky network into a logout.
 *
 * Not every 4xx is a verdict either. `429` is the one this most needs to survive — several
 * `jira`/`jcf` processes on an expired token hit the endpoint together, one wins the rotation and the
 * rest are rate-limited — while `408`/`425` restate the timeout case and `407` and other middlebox
 * replies never came from Atlassian at all.
 *
 * Status alone is still too coarse. `refreshToken` sends the client credentials in the body, so a
 * wrong or rotated `clientSecret` comes back as `400 invalid_client`; asking for a login there
 * sends the user after a config problem with the wrong fix. Only `invalid_grant` means the stored token
 * is spent — on a `403` too, since a bare 403 is just as likely to come from a proxy or WAF. An
 * unparseable body leaves `errorCode` absent and is not a verdict.
 */
const isSpentGrant = (error: OAuthError): boolean =>
  error.step === "refresh" &&
  error.errorCode === "invalid_grant" &&
  (error.status === 400 || error.status === 403)

// How many refreshes one instance remembers. An entry outlives its use once its login is logged in again
// or removed, so only the newest stay; a long-running watcher refreshes far fewer times than this between
// two reads of the same token.
const ROTATIONS_KEPT = 32

/**
 * A token a refresh granted, whether it has reached the profile store, and the grant that rejected its
 * refresh token (`null` until one does).
 */
interface Rotation {
  readonly successor: OAuthToken
  readonly saved: boolean
  readonly rejected: OAuthError | null
}

/** The rejection recorded for a remembered successor's refresh token, or `null` when none was. */
const rejectionOf = (known: ReadonlyMap<string, Rotation>, refreshToken: string): OAuthError | null =>
  [...known.values()].find((rotation) => rotation.successor.refresh_token === refreshToken)?.rejected ?? null

/** Record that Atlassian rejected `refreshToken`, for every remembered successor holding it. */
const markRejected = (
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
const newestGranted = (known: ReadonlyMap<string, Rotation>, refreshToken: string, hops = 0): OAuthToken | null => {
  const next = known.get(refreshToken)?.successor
  if (next === undefined || hops >= ROTATIONS_KEPT) return null
  return newestGranted(known, next.refresh_token, hops + 1) ?? next
}

/** Whether this instance's rotations lead from refresh token `from`, in one or more grants, to `to`. */
const leadsTo = (known: ReadonlyMap<string, Rotation>, from: string, to: string, hops = 0): boolean => {
  const next = known.get(from)?.successor
  if (next === undefined || hops >= ROTATIONS_KEPT) return false
  return next.refresh_token === to || leadsTo(known, next.refresh_token, to, hops + 1)
}

/**
 * Keep at most `ROTATIONS_KEPT` rotations, dropping the oldest saved or rejected ones first. A rotation
 * that never reached the store and was never rejected holds the only live refresh token of its login, so
 * it goes only when every kept rotation is like it, which takes that many failed saves in a row.
 */
const boundRotations = (known: ReadonlyMap<string, Rotation>): ReadonlyMap<string, Rotation> => {
  if (known.size <= ROTATIONS_KEPT) return known
  const entries = [...known]
  const oldestSaved = entries.findIndex(([, rotation]) => rotation.saved || rotation.rejected !== null)
  const drop = oldestSaved === -1 ? 0 : oldestSaved
  return boundRotations(new Map(entries.filter((_, index) => index !== drop)))
}

/**
 * Mark the rotations from `refreshToken` up to the one that granted `persisted` as saved: the store now
 * holds `persisted`, so every token before it is spent. Later rotations stay as they are; they may not
 * have reached the store.
 */
const markSaved = (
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

/**
 * Build an Atlassian CLI's auth operations.
 *
 * Requires an `HttpClient`, a `ChildProcessSpawner` (browser launch), `Crypto`
 * (PKCE), the callback-server factory, and the file system and home directory the
 * tokens are stored under. `NodeCliAuthLive` supplies the last three on Node.
 *
 * @category Constructors
 */
export const makeAtlassianCliAuth = Effect.fn("AtlassianCliAuth.make")(
  <MissingError>(
    options: AtlassianCliAuthOptions<MissingError>
  ): Effect.Effect<
    AtlassianCliAuth<MissingError>,
    never,
    | HttpClient.HttpClient
    | ChildProcessSpawner.ChildProcessSpawner
    | Crypto.Crypto
    | HttpServerFactoryTag
    | FileSystem.FileSystem
    | Path.Path
    | HomeDirectoryTag
  > =>
    Effect.gen(function*() {
      const { authMissing, commandName, productName, scopes, toolName } = options
      const httpClient = yield* HttpClient.HttpClient
      const childProcessSpawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const cryptoService = yield* Crypto.Crypto
      const serverFactory = yield* HttpServerFactoryTag

      const withHttp = Effect.provideService(HttpClient.HttpClient, httpClient)
      const withCrypto = Effect.provideService(Crypto.Crypto, cryptoService)
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const homeDirectory = yield* HomeDirectoryTag
      const withStorage = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
        effect.pipe(
          Effect.provideService(FileSystem.FileSystem, fileSystem),
          Effect.provideService(Path.Path, path),
          Effect.provideService(HomeDirectoryTag, homeDirectory)
        )

      // Every profile write loads the whole store, changes it and saves it back. Refreshes of different
      // logins run side by side, so their writes take this one permit in turn: otherwise one save can
      // overwrite another's rotated token and leave that profile holding a spent refresh token. Only the
      // store write waits; the HTTP calls still run in parallel. Other instances and processes are not
      // covered: the store has no file lock.
      const storeWrites = yield* Semaphore.make(1)
      const serialWrite = Semaphore.withPermit(storeWrites)
      const loadToken = () => loadActiveProfileToken(toolName).pipe(withStorage)
      const saveToken = (token: OAuthToken) => saveProfileToken(toolName, token).pipe(withStorage, serialWrite)
      const deleteToken = () => deleteActiveProfile(toolName).pipe(withStorage, serialWrite)
      const rotations = yield* Ref.make<ReadonlyMap<string, Rotation>>(new Map())
      // A refreshed token is stored only over the profile still holding the refresh token it spent: a
      // re-login or removal that landed during the grant wins, and the caller still gets its token. Only a
      // `profiles.json` write that happened marks rotations saved: when no profile held the spent token (a
      // delayed caller whose token was already replaced), `token` may still be missing from the store. A
      // failed `auth.json` mirror after it still fails the save, but leaves the rotation marked saved. The
      // write and the mark cannot be interrupted apart: an interrupt between them would leave a stored
      // rotation counted as unsaved, and the table could drop another login's live token in its place.
      const writeRefreshedToken = (spentRefreshToken: string, token: OAuthToken) =>
        rotateProfileToken(toolName, spentRefreshToken, token).pipe(
          Effect.tap((rotated) =>
            rotated === null
              ? Effect.void
              : Ref.update(rotations, (known) => markSaved(known, spentRefreshToken, token))
          ),
          Effect.uninterruptible,
          Effect.flatMap((rotated) => rotated === null ? Effect.void : mirrorActiveToken(toolName, rotated.store)),
          withStorage
        )
      const saveRefreshedToken = (spentRefreshToken: string, token: OAuthToken) =>
        writeRefreshedToken(spentRefreshToken, token).pipe(serialWrite)
      // A remembered successor is saved the same way, except one whose refresh token Atlassian has since
      // rejected: writing it would only replace whatever the store holds with a dead credential. The check
      // runs under the write permit, so a rejection recorded while this save waited for it still counts.
      const saveRemembered = (spentRefreshToken: string, token: OAuthToken) =>
        Ref.get(rotations).pipe(
          Effect.flatMap((known) =>
            rejectionOf(known, token.refresh_token) === null
              ? writeRefreshedToken(spentRefreshToken, token)
              : Effect.void
          ),
          serialWrite
        )
      // Another process sharing this store (`jira`, `jcf`, a second `jcf watch`) may have rotated the
      // token while this one was refreshing: Atlassian then answers this process's spent refresh token
      // with an error, often `invalid_grant`. The rotated token on disk is good, so take it, and never
      // treat the loss of that race as a verdict on the session. Only when it is the same login, though:
      // a profile switch mid-refresh also leaves a fresh token on disk, and returning it would send this
      // caller's requests as another account or to another site. `null` when no replacement is stored.
      // Only the profile the spent token was read from is looked at, active or not (another login may have
      // been switched to after the rotation landed). Another profile of the same login can hold a separate
      // grant, with other scopes, and is never taken in its place. The replacement is returned however
      // close to expiry it is: whether it still needs a refresh is `moveTo`'s call.
      const storedLogin = Effect.fn("AtlassianCliAuth.storedLogin")(
        function*(sourceId: string, like: OAuthToken) {
          const store = yield* loadProfiles(toolName).pipe(withStorage)
          const stored = store.profiles.find((profile) => profile.id === sourceId)?.token
          return stored !== undefined && sameLogin(stored, like) ? stored : null
        }
      )
      const rotatedElsewhere = Effect.fn("AtlassianCliAuth.rotatedElsewhere")(
        function*(sourceId: string, spent: OAuthToken) {
          const stored = yield* storedLogin(sourceId, spent)
          return stored?.refresh_token === spent.refresh_token ? null : stored
        }
      )
      const saveConfig = (config: OAuthConfig) => saveOAuthConfig(toolName, config).pipe(withStorage)
      const legacyOAuthConfig = options.legacyOAuthConfig
      const loadConfig = Effect.fn("AtlassianCliAuth.loadConfig")(() =>
        Effect.gen(function*() {
          const config = yield* loadOAuthConfig(toolName)
          if (config !== null || legacyOAuthConfig === undefined) return config
          const legacy = yield* legacyOAuthConfig
          if (legacy !== null) {
            yield* saveOAuthConfig(toolName, legacy)
          }
          return legacy
        }).pipe(withStorage)
      )

      const refreshLock = yield* Ref.make<ReadonlyMap<string, RefreshDeferred>>(new Map())
      // Tokens this instance got from a refresh, keyed by the refresh token it spent. A caller that read its
      // token before a refresh here finished takes the successor instead of sending the spent refresh token
      // again. The key is the exact credential, so this works for logins with no stored account, which the
      // store lookup in `rotatedElsewhere` cannot match.
      // An entry stays after its access token expires: its save may have failed, and its refresh token is
      // then the only live one. Entries chain (X granted S, S granted T), so a caller still holding X
      // follows to T. At most `ROTATIONS_KEPT` stay, and saved ones are dropped first (see `boundRotations`).
      const rememberRotation = (spentRefreshToken: string, successor: OAuthToken) =>
        successor.refresh_token === spentRefreshToken
          ? Effect.void
          : Ref.update(rotations, (known) => {
            const next = new Map(known)
            next.delete(spentRefreshToken)
            next.set(spentRefreshToken, { successor, saved: false, rejected: null })
            return boundRotations(next)
          })
      const latestRotation = Effect.fn("AtlassianCliAuth.latestRotation")((spent: OAuthToken) =>
        Ref.get(rotations).pipe(Effect.map((known) => newestGranted(known, spent.refresh_token)))
      )
      const refreshedInto = Effect.fn("AtlassianCliAuth.refreshedInto")((earlier: OAuthToken, later: OAuthToken) =>
        Ref.get(rotations).pipe(Effect.map((known) => leadsTo(known, earlier.refresh_token, later.refresh_token)))
      )
      const rejectionFor = Effect.fn("AtlassianCliAuth.rejectionFor")((token: OAuthToken) =>
        Ref.get(rotations).pipe(Effect.map((known) => rejectionOf(known, token.refresh_token)))
      )
      // Only a rejection of the refresh token itself is kept: any other failure may pass on a retry.
      const recordRejection = (token: OAuthToken, error: OAuthError) =>
        isSpentGrant(error)
          ? Ref.update(rotations, (known) => markRejected(known, token.refresh_token, error))
          : Effect.void

      // The URL is printed before this runs, so a browser that will not open is
      // reported and the wait for the callback continues.
      const openBrowserOrWarn = Effect.fn("AtlassianCliAuth.openBrowserOrWarn")((url: string): Effect.Effect<void> =>
        openBrowser(url).pipe(
          Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, childProcessSpawner),
          Effect.catchTags({
            BrowserOpenError: (error) =>
              Console.error(
                `Could not open a browser (${error.command} exited ${error.exitCode}); visit the URL above.`
              ),
            PlatformError: () => Console.error("Could not open a browser; visit the URL above.")
          })
        )
      )

      const getConfig = Effect.fn("AtlassianCliAuth.getConfig")(
        (): Effect.Effect<OAuthConfig, OAuthError | StorageError> =>
          Effect.gen(function*() {
            const config = yield* loadConfig()
            if (config === null) {
              return yield* new OAuthError({
                step: "authorize",
                cause: `OAuth not configured. Run '${commandName} auth configure' first.`
              })
            }
            return config
          })
      )

      const refreshAndPersist = Effect.fn("AtlassianCliAuth.refreshAndPersist")(
        (token: OAuthToken, config: OAuthConfig): Effect.Effect<OAuthToken, OAuthError | StorageError> =>
          Effect.uninterruptible(
            Effect.gen(function*() {
              const updated = yield* refreshToken(token, config).pipe(
                withHttp,
                Effect.timeout(REFRESH_TIMEOUT),
                Effect.catchTag("TimeoutError", () =>
                  Effect.fail(new OAuthError({ step: "refresh", cause: `no response within ${REFRESH_TIMEOUT}` })))
              )
              yield* rememberRotation(token.refresh_token, updated)
              yield* saveRefreshedToken(token.refresh_token, updated)
              return updated
            })
          )
      )

      const isConfigured = Effect.fn("AtlassianCliAuth.isConfigured")(() =>
        loadConfig().pipe(Effect.map((config) =>
          config !== null
        ))
      )

      const login = Effect.fn("AtlassianCliAuth.login")(
        (loginOptions?: LoginOptions): Effect.Effect<ReadonlyArray<AccessibleSite> | void, OAuthError | StorageError> =>
          Effect.gen(function*() {
            const config = yield* getConfig()
            const state = yield* generateUUID().pipe(withCrypto)
            const codeVerifier = yield* generateCodeVerifier().pipe(withCrypto)
            const codeChallenge = yield* computeCodeChallenge(codeVerifier).pipe(withCrypto)

            const { code, port } = yield* Effect.scoped(
              Effect.gen(function*() {
                const { codePromise, port } = yield* startCallbackServer(state).pipe(
                  Effect.provideService(HttpServerFactoryTag, serverFactory)
                )
                const authUrl = buildAuthUrl({
                  clientId: config.clientId,
                  state,
                  port,
                  redirectUri: callbackUrl(port),
                  scopes: [...scopes],
                  codeChallenge
                })

                yield* Console.log(`Opening browser for Atlassian login (callback on port ${port})...`)
                yield* Console.log(`If browser doesn't open, visit: ${authUrl}`)
                yield* openBrowserOrWarn(authUrl)
                yield* Console.log("Waiting for authorization (press Ctrl+C to cancel)...")

                const code = yield* codePromise.pipe(
                  Effect.timeout("5 minutes"),
                  Effect.catchTag("TimeoutError", () =>
                    Effect.fail(new OAuthError({ step: "authorize", cause: "Authorization timed out" })))
                )
                return { code, port }
              })
            )

            yield* Console.log("Exchanging code for tokens...")
            const tokens = yield* exchangeCodeForTokens(code, config, {
              port,
              redirectUri: callbackUrl(port),
              codeVerifier
            }).pipe(withHttp)

            yield* Console.log("Fetching accessible sites...")
            const sites = yield* getAccessibleResources(tokens.access_token).pipe(withHttp)

            const [first, ...others] = sites
            if (first === undefined) {
              return yield* new OAuthError({
                step: "authorize",
                cause: `No ${productName} sites found for this account`
              })
            }

            let site = first
            if (others.length > 0) {
              const siteUrl = loginOptions?.siteUrl
              if (siteUrl === undefined || siteUrl === "") {
                yield* Console.log(`Multiple ${productName} sites found. Please select one:`)
                for (const s of sites) {
                  yield* Console.log(`  - ${s.name}: ${s.url}`)
                }
                yield* Console.log(`\nRun '${commandName} auth login --site <url>' to select a site`)
                return sites.map((s) => ({ id: s.id, name: s.name, url: s.url }))
              }
              const matched = sites.find((s) =>
                s.url === siteUrl
              )
              if (matched === undefined) {
                const available = sites.map((s) => `  - ${s.name}: ${s.url}`).join("\n")
                return yield* new OAuthError({
                  step: "authorize",
                  cause: `Site '${siteUrl}' not found. Available sites:\n${available}`
                })
              }
              site = matched
            }

            yield* Console.log("Fetching user info...")
            const user = yield* getUserInfo(tokens.access_token).pipe(withHttp)

            const nowMs = yield* Clock.currentTimeMillis
            yield* saveToken(buildOAuthTokenAt(tokens, site, user, nowMs))
            yield* Console.log(`Logged in as ${user.name} (${user.email})`)
            return undefined
          })
      )

      const logout = Effect.fn("AtlassianCliAuth.logout")((): Effect.Effect<void, OAuthError | StorageError> =>
        Effect.gen(function*() {
          const token = yield* loadToken()
          if (token === null) {
            yield* Console.log("Not logged in")
            return
          }

          const config = yield* loadConfig()
          if (config !== null) {
            yield* revokeToken(token, config).pipe(
              withHttp,
              Effect.tap(() => Effect.log("Token revoked with Atlassian")),
              Effect.catch((error) => Effect.log(`Warning: Failed to revoke token: ${error.message}`))
            )
          }

          yield* deleteToken()
        })
      )

      // Claim the lock as the acquire step of acquireUseRelease, so an interrupt can never land between
      // the claim and the registration of its release and leave an entry no one completes. Only the
      // refresh itself and a waiter's await stay interruptible. Every exit of the owner (success,
      // failure, interruption) is published to the waiters and clears the entry. Keyed by the refresh
      // token, so a caller whose active profile was switched mid-refresh never joins another login's
      // refresh and receives that account's token.
      const claimRefresh = (
        refreshToken: string,
        refresh: Effect.Effect<RefreshStep, RefreshError>
      ): Effect.Effect<RefreshStep, RefreshError> =>
        Effect.acquireUseRelease(
          Deferred.make<RefreshStep, RefreshError>().pipe(
            Effect.flatMap((deferred) =>
              Ref.modify(refreshLock, (inFlight): readonly [RefreshClaim, ReadonlyMap<string, RefreshDeferred>] => {
                const current = inFlight.get(refreshToken)
                return current !== undefined
                  ? [{ deferred: current, owner: false }, inFlight]
                  : [{ deferred, owner: true }, new Map(inFlight).set(refreshToken, deferred)]
              })
            )
          ),
          // Another fiber is already refreshing this credential: await its result
          (claim) => claim.owner ? refresh : Deferred.await(claim.deferred),
          (claim, exit) =>
            claim.owner
              ? Ref.update(refreshLock, (inFlight) => {
                const next = new Map(inFlight)
                next.delete(refreshToken)
                return next
              }).pipe(Effect.andThen(Deferred.done(claim.deferred, exit)), Effect.asVoid)
              : Effect.void
        )

      // Refresh `token`, read from `source`. One claim per credential is in flight in this instance at a
      // time, and each caller visits a credential at most once along the tokens it follows. A claim is
      // released before the token it found is refreshed, so no caller waits on one claim while holding
      // another, and a failure of that token's refresh is never recovered as this one's. Every caller
      // awaiting a claim gets the same step and judges it by its own `tried` (the refresh tokens it already
      // claimed), carrying the last rejected grant (`lastFailure`) along.
      const refreshFrom = (
        source: AuthProfile,
        token: OAuthToken,
        tried: ReadonlySet<string> = new Set(),
        lastFailure: OAuthError | null = null
      ): Effect.Effect<OAuthToken, RefreshError> => {
        const nowTried = new Set(tried).add(token.refresh_token)
        return claimRefresh(token.refresh_token, attemptRefresh(source, token)).pipe(
          Effect.flatMap((step) =>
            step._tag === "Granted"
              ? Effect.succeed(step.token)
              : moveTo(source, step.token, step.spent, nowTried, step.failure ?? lastFailure)
          )
        )
      }

      // A found token is used while its access token works, and refreshed from its own refresh token once
      // it has expired: a grant answered for another token says nothing about it. A remembered successor
      // (`spent` set) is saved first, unless this caller already tried it and its access token has expired:
      // the caller has nothing to save then, since a stale save may have put the predecessor back. A tried
      // successor whose access token still works is saved, and one Atlassian rejected never is (see
      // `saveRemembered`). A failed save is logged: the successor is still this caller's to use, the next
      // call saves it again, and the save error would hide why a refresh failed. Expiry is checked again
      // after the save, which can take long enough for the access token to run out. A tried token is not
      // refreshed again: the store is read once more for a token this caller can still use, and failing
      // that the refresh ends with `failure`.
      const moveTo = Effect.fn("AtlassianCliAuth.moveTo")((
        source: AuthProfile,
        next: OAuthToken,
        spent: string | null,
        tried: ReadonlySet<string>,
        failure: OAuthError | null
      ): Effect.Effect<OAuthToken, RefreshError> =>
        Effect.gen(function*() {
          const isTried = tried.has(next.refresh_token)
          if (isTried && (yield* isExpiredNow(next))) return yield* lastChance(source, next, tried, failure)
          if (spent !== null) {
            yield* saveRemembered(spent, next).pipe(
              Effect.catch((saveError) => Effect.logWarning(`Could not save a refreshed login: ${saveError.message}`))
            )
          }
          if (!(yield* isExpiredNow(next))) return next
          return yield* isTried ? lastChance(source, next, tried, failure) : refreshFrom(source, next, tried, failure)
        })
      )

      // The caller was pointed back at a token it already tried. Another process may have stored a good one
      // since the store was last read, even one with the same refresh token and a fresh access token;
      // otherwise the last rejected grant ends the refresh. A store that cannot be read is logged and the
      // refresh ends the same way.
      const lastChance = Effect.fn("AtlassianCliAuth.lastChance")((
        source: AuthProfile,
        cycled: OAuthToken,
        tried: ReadonlySet<string>,
        failure: OAuthError | null
      ): Effect.Effect<OAuthToken, RefreshError> =>
        Effect.gen(function*() {
          const stored = yield* storedLogin(source.id, cycled).pipe(
            Effect.catch((readError) =>
              Effect.logWarning(`Could not read the stored logins after a failed refresh: ${readError.message}`).pipe(
                Effect.as(null)
              )
            )
          )
          const expired = stored === null ? true : yield* isExpiredNow(stored)
          if (stored !== null && !expired) return stored
          if (stored !== null && !tried.has(stored.refresh_token)) {
            return yield* refreshFrom(source, stored, tried, failure)
          }
          return yield* failure === null
            ? Effect.fail(
              new OAuthError({ step: "refresh", cause: "the stored login kept switching between refresh tokens" })
            )
            : refreshFailure(source, failure)
        })
      )

      // A token's access token is used to its last second here: the expiry buffer only decides when a
      // stored token is refreshed before use.
      const isExpiredNow = (token: OAuthToken): Effect.Effect<boolean> =>
        Clock.currentTimeMillis.pipe(Effect.map((nowMs) => isTokenExpiredAt(token, nowMs, 0)))

      // A rejected refresh token asks the user to log in again, and any other failure is passed on for the
      // next call to retry. The profile is never deleted here: deleting could drop a token another process
      // is saving into it right now, and a login that really ended is fixed by logging in again.
      const refreshFailure = (source: AuthProfile, error: OAuthError): Effect.Effect<never, RefreshError> =>
        isSpentGrant(error)
          ? Effect.fail(
            new LoginExpiredError({ profile: source.name, loginCommand: `${commandName} auth login`, cause: error })
          )
          : Effect.fail(error)

      const attemptRefresh = Effect.fn("AtlassianCliAuth.attemptRefresh")((
        source: AuthProfile,
        token: OAuthToken
      ): Effect.Effect<RefreshStep, RefreshError> =>
        Effect.gen(function*() {
          // This caller read its token before claiming the refresh. Another caller on the same credential may
          // have refreshed (maybe more than once) and released the claim in between, and a grant with the
          // spent refresh token would fail. Its save may have failed too, leaving the spent token on disk: the
          // caller saves it again (only while a profile still holds the spent token, so a re-login or removal
          // stays), then refreshes from that successor once it has expired as well.
          const successor = yield* latestRotation(token)
          if (successor !== null) {
            return found(successor, null, token.refresh_token)
          }
          // Atlassian already rejected this refresh token here: sending it again only repeats the refusal.
          const rejection = yield* rejectionFor(token)
          if (rejection !== null) return yield* recoverRefresh(source, token, rejection)
          // A stored token this instance refreshed into `token` is behind it, not past it: `token`'s save failed.
          const rotated = yield* rotatedElsewhere(source.id, token)
          if (rotated !== null && !(yield* refreshedInto(rotated, token))) return found(rotated, null, null)
          const config = yield* getConfig()
          // stderr, not stdout: this fires from inside layer construction, so it
          // lands ahead of whatever the command prints. On `--json` that used to
          // put a line of prose in front of the document, and the release
          // automation parsing it failed *after* the remote writes had happened.
          yield* Console.error("Token expired, refreshing...")
          // A granted token is used to its last second, however short the grant. Only a failed grant is
          // recovered. A storage failure is returned as it is: after a granted refresh, `profiles.json` may
          // already hold the new token while the `auth.json` mirror failed, and recovering would read that
          // token back and report success over the failed mirror.
          return yield* refreshAndPersist(token, config).pipe(
            Effect.map((granted): RefreshStep => ({ _tag: "Granted", token: granted })),
            Effect.catchTag(
              "OAuthError",
              (error) => recordRejection(token, error).pipe(Effect.andThen(recoverRefresh(source, token, error)))
            )
          )
        })
      )

      // A failed grant may only mean another process won the rotation: its token is on disk, so take it.
      // Otherwise the grant's own failure is returned. A store that cannot be read here is logged and that
      // failure is returned: it says why the refresh failed, and a read error would hide it.
      const recoverRefresh = Effect.fn("AtlassianCliAuth.recoverRefresh")((
        source: AuthProfile,
        token: OAuthToken,
        error: OAuthError
      ): Effect.Effect<RefreshStep, RefreshError> =>
        Effect.gen(function*() {
          const rotated = yield* rotatedElsewhere(source.id, token).pipe(
            Effect.catch((readError) =>
              Effect.logWarning(`Could not read the stored logins after a failed refresh: ${readError.message}`).pipe(
                Effect.as(null)
              )
            )
          )
          return rotated !== null
            ? found(rotated, error, null)
            : yield* refreshFailure(source, error)
        })
      )

      const getAccessToken = Effect.fn("AtlassianCliAuth.getAccessToken")(
        (): Effect.Effect<Redacted.Redacted<string>, MissingError | RefreshError> =>
          Effect.gen(function*() {
            const source = yield* loadActiveProfile(toolName).pipe(withStorage)
            if (source === null) {
              return yield* Effect.fail(authMissing())
            }
            // A refresh here may have been granted while its save failed, or a stale save put the spent token
            // back. Go on from its successor as a refresh that found it would: save it (only while a profile
            // still holds the spent token, so a re-login or removal stays) and use it to its last second,
            // refreshing with its refresh token once it has expired too.
            const unsaved = yield* latestRotation(source.token)
            if (unsaved !== null) {
              const next = yield* moveTo(source, unsaved, source.token.refresh_token, new Set(), null)
              return Redacted.make(next.access_token)
            }

            const nowMs = yield* Clock.currentTimeMillis
            if (!isTokenExpiredAt(source.token, nowMs)) {
              return Redacted.make(source.token.access_token)
            }

            const result = yield* refreshFrom(source, source.token)
            return Redacted.make(result.access_token)
          })
      )

      const storedTokenField =
        <A>(read: (token: OAuthToken) => A) => (): Effect.Effect<A, MissingError | StorageError> =>
          loadToken().pipe(
            Effect.flatMap((token) => (token === null ? Effect.fail(authMissing()) : Effect.succeed(read(token))))
          )

      return {
        configure: Effect.fn("AtlassianCliAuth.configure")(saveConfig),
        isConfigured,
        login,
        logout,
        getAccessToken,
        getCloudId: Effect.fn("AtlassianCliAuth.getCloudId")(storedTokenField((token) => token.cloud_id)),
        getSiteUrl: Effect.fn("AtlassianCliAuth.getSiteUrl")(storedTokenField((token) => token.site_url)),
        getCurrentUser: Effect.fn("AtlassianCliAuth.getCurrentUser")(() =>
          loadToken().pipe(Effect.map((token) => token?.user ?? null))
        ),
        getActiveProfile: Effect.fn("AtlassianCliAuth.getActiveProfile")(() =>
          loadActiveProfile(toolName).pipe(withStorage)
        ),
        listProfiles: Effect.fn("AtlassianCliAuth.listProfiles")(() =>
          loadProfiles(toolName).pipe(
            Effect.map((store) => store.profiles),
            withStorage
          )
        ),
        switchProfile: Effect.fn("AtlassianCliAuth.switchProfile")((selector) =>
          setActiveProfileBySelector(toolName, selector).pipe(withStorage, serialWrite)
        ),
        removeProfile: Effect.fn("AtlassianCliAuth.removeProfile")((selector) =>
          deleteProfileBySelector(toolName, selector).pipe(withStorage, serialWrite)
        ),
        isLoggedIn: Effect.fn("AtlassianCliAuth.isLoggedIn")(() =>
          loadToken().pipe(Effect.map((token) => token !== null))
        )
      }
    })
)
