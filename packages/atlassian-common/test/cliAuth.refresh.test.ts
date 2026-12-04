/** @effect-diagnostics strictEffectProvide:skip-file */
/**
 * What a failed token refresh is allowed to do to the stored credential.
 *
 * Atlassian rotates refresh tokens, so a refresh that does not complete leaves
 * the client unable to tell whether the grant landed. `JiraApiConfigLive` builds
 * on every CLI invocation, and jcf's statusline runs one every 30 seconds, so a
 * bad network window must never cost the user their login.
 *
 * The rules: a failed refresh never deletes the profile. Only Atlassian
 * rejecting the refresh token itself (`invalid_grant`) asks the user to log in
 * again, as `LoginExpiredError`; anything else — timeout, transport failure,
 * rate limit, bad client credentials — fails with the original error so the
 * next run can retry.
 */
import { NodeFileSystem, NodePath, NodeServices } from "@effect/platform-node"
import { describe, expect, it } from "@effect/vitest"
import { ConfigProvider } from "effect"
import * as Clock from "effect/Clock"
import * as Data from "effect/Data"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Fiber from "effect/Fiber"
import * as FileSystem from "effect/FileSystem"
import type { HttpClientRequest } from "effect/http"
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import { PlatformError, SystemError } from "effect/PlatformError"
import * as Redacted from "effect/Redacted"
import * as Ref from "effect/Ref"
import * as Scheduler from "effect/Scheduler"
import * as Schema from "effect/Schema"
import { TestClock } from "effect/testing"
import { makeAtlassianCliAuth, NodeCliAuthLive } from "../src/cli-auth/index.js"
import { loadActiveProfileToken, loadProfiles, saveProfiles, saveProfileToken } from "../src/config/AuthProfiles.js"
import { HomeDirectoryLive } from "../src/config/ConfigPaths.js"
import type { OAuthToken } from "../src/config/OAuthSchemas.js"
import { saveOAuthConfig } from "../src/config/TokenStorage.js"

const TOOL = "test-cli"

class TestAuthMissing extends Data.TaggedError("TestAuthMissing") {}

const authOptions = {
  toolName: TOOL,
  commandName: "test",
  productName: "Test",
  scopes: ["offline_access"],
  authMissing: () => new TestAuthMissing()
}

const expiredToken = {
  access_token: "expired-access",
  refresh_token: "rotating-refresh",
  expires_at: 0,
  token_type: "Bearer",
  scope: "offline_access",
  cloud_id: "cloud-1",
  site_url: "https://example.atlassian.net",
  user: { account_id: "account-1", name: "Test User", email: "test@example.com" }
}

const storage = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer, HomeDirectoryLive)

// The auth also needs a spawner (browser launch during login) and Crypto (PKCE).
// Without them construction dies as a defect, which no `catchTag` would see — and
// the assertions below would then pass without the refresh ever running.
const getAccessTokenWith = (client: Layer.Layer<HttpClient.HttpClient>) =>
  makeAtlassianCliAuth(authOptions).pipe(
    Effect.flatMap((auth) => auth.getAccessToken()),
    Effect.provide(Layer.mergeAll(client, NodeServices.layer, NodeCliAuthLive))
  )

// A client that never answers — the stall case, driven by TestClock. It reports
// when the request has actually been issued so the test can advance the clock at
// a point where the refresh deadline is registered; adjusting before that would
// move past the deadline before it exists and hang.
const stalledClient = (issued: Deferred.Deferred<void>) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make(() => Effect.flatMap(Deferred.succeed(issued, undefined), () => Effect.never))
  )

const respondingClient = (status: number, body: string) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) => Effect.succeed(HttpClientResponse.fromWeb(request, new Response(body, { status }))))
  )

// A client that answers with the one thing that does prove the token is dead.
const rejectingClient = respondingClient(400, JSON.stringify({ error: "invalid_grant" }))

// A rotation that only completes once the test says so, so interruption can be
// aimed at the exact window between the grant and the token being persisted.
const gatedClient = (issued: Deferred.Deferred<void>, release: Deferred.Deferred<void>) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) =>
      Effect.gen(function*() {
        yield* Deferred.succeed(issued, undefined)
        yield* Deferred.await(release)
        return HttpClientResponse.fromWeb(
          request,
          new Response(
            JSON.stringify({
              access_token: "fresh-access",
              refresh_token: "rotated-refresh",
              expires_in: 3600,
              scope: "offline_access",
              token_type: "Bearer"
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          )
        )
      })
    )
  )

// `HomeDirectoryLive` resolves HOME through the ambient ConfigProvider, so the
// test home can be injected rather than set on `process.env` — a global that
// parallel tests would race each other to overwrite and restore. The directory
// is scoped, so it is removed when the effect finishes either way.
const withHome = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const home = yield* fs.makeTempDirectoryScoped({ prefix: "atlassian-cli-auth-" })
    return yield* effect.pipe(Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: { HOME: home } }))))
  }).pipe(Effect.scoped, Effect.provide(NodeFileSystem.layer))

const storedToken = loadActiveProfileToken(TOOL).pipe(Effect.provide(storage))

// Both the token and the client config have to be on disk, or `getConfig`
// short-circuits the refresh before any request is made and the assertions
// below would pass without exercising anything.
const seedToken = (token: OAuthToken) =>
  Effect.gen(function*() {
    yield* saveOAuthConfig(TOOL, { clientId: "client-1", clientSecret: "secret-1" })
    yield* saveProfileToken(TOOL, token)
  }).pipe(Effect.provide(storage))

const seedExpiredToken = seedToken(expiredToken)

class MissingMemoryFile extends Data.TaggedError("MissingMemoryFile")<{ readonly path: string }> {}

// An in-memory store for tests that need an exact interleaving: every operation is synchronous, so
// the scheduler, not disk latency, decides when fibers switch. `onRead` runs after a read has taken
// its content and before it returns, so a reader paused there holds what the file said at that
// moment. `onWrite` runs before a write lands and can fail it; a failed write leaves the file cut to half
// its new content, as a real write that truncates first can. The files map is shared by every build of
// the returned layer.
const memoryStore = (
  onRead: (path: string) => Effect.Effect<void, PlatformError> = () => Effect.void,
  onWrite: (path: string) => Effect.Effect<void, PlatformError> = () => Effect.void
) => {
  const files = new Map<string, string>()
  const fileSystem = FileSystem.layerNoop({
    exists: (path) => Effect.sync(() => files.has(path)),
    readFileString: (path) =>
      Effect.suspend(() => {
        const content = files.get(path)
        return content === undefined ? Effect.die(new MissingMemoryFile({ path })) : Effect.succeed(content)
      }).pipe(Effect.tap(() => onRead(path))),
    writeFileString: (path, content) =>
      onWrite(path).pipe(
        Effect.tapError(() =>
          Effect.sync(() => {
            files.set(path, content.slice(0, Math.floor(content.length / 2)))
          })
        ),
        Effect.andThen(
          Effect.sync(() => {
            files.set(path, content)
          })
        )
      ),
    rename: (from, to) =>
      Effect.suspend(() => {
        const content = files.get(from)
        if (content === undefined) return Effect.die(new MissingMemoryFile({ path: from }))
        files.set(to, content)
        files.delete(from)
        return Effect.void
      }),
    makeDirectory: () => Effect.void,
    chmod: () => Effect.void,
    remove: (path) =>
      Effect.sync(() => {
        files.delete(path)
      })
  })
  return Layer.mergeAll(fileSystem, NodePath.layer, HomeDirectoryLive)
}
type MemoryStore = ReturnType<typeof memoryStore>

const withMemoryHome = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: { HOME: "/memory-home" } }))))

const seedMemory = (store: MemoryStore, token: OAuthToken) =>
  Effect.gen(function*() {
    yield* saveOAuthConfig(TOOL, { clientId: "client-1", clientSecret: "secret-1" })
    yield* saveProfileToken(TOOL, token)
  }).pipe(Effect.provide(store))

const memoryAuth = (store: MemoryStore, client: Layer.Layer<HttpClient.HttpClient>) =>
  makeAtlassianCliAuth(authOptions).pipe(
    // The memory store comes last, so its FileSystem replaces the one in NodeServices
    Effect.provide(Layer.mergeAll(client, NodeServices.layer, NodeCliAuthLive, store))
  )

// The live clock, except that its first `currentTimeMillis` read signals `reached` and waits for `resume`.
const holdingClock = Effect.gen(function*() {
  const live = yield* Clock.Clock
  const reached = yield* Deferred.make<void>()
  const resume = yield* Deferred.make<void>()
  const held = yield* Ref.make(false)
  const hold = Ref.getAndSet(held, true).pipe(
    Effect.flatMap((done) =>
      done ? Effect.void : Deferred.succeed(reached, undefined).pipe(Effect.andThen(Deferred.await(resume)))
    )
  )
  const clock: Clock.Clock = {
    currentTimeMillisUnsafe: () => live.currentTimeMillisUnsafe(),
    currentTimeMillis: hold.pipe(Effect.andThen(live.currentTimeMillis)),
    currentTimeNanosUnsafe: () => live.currentTimeNanosUnsafe(),
    currentTimeNanos: live.currentTimeNanos,
    monotonicTimeNanosUnsafe: () => live.monotonicTimeNanosUnsafe(),
    monotonicTimeNanos: live.monotonicTimeNanos,
    sleep: (duration) => live.sleep(duration)
  }
  return { clock, reached, resume }
})

const decodeRefreshRequest = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ refresh_token: Schema.String }))
)

const isProfilesFile = (path: string) => /[\\/]profiles\.json$/.test(path)
// The profiles file or the temporary file a save writes before renaming it over the profiles file.
const isProfilesWrite = (path: string) => /[\\/]profiles\.json/.test(path)

const isAuthMirror = (path: string) => /[\\/]auth\.json/.test(path)

// A `memoryStore` write hook that fails the next profiles write once `failNext` is set, and only that one.
const failNextProfilesWrite = (failNext: Ref.Ref<boolean>) => (path: string) =>
  Ref.getAndSet(failNext, false).pipe(
    Effect.flatMap((fail) =>
      fail && isProfilesWrite(path)
        ? Effect.fail(
          new PlatformError(new SystemError({ _tag: "Unknown", module: "FileSystem", method: "writeFileString" }))
        )
        : Effect.void
    )
  )

// A point a store operation can be held at. Once armed by `pauseNext`, the next `hit` reports that it
// happened and then waits for `resume`. One hit per arming; later hits pass straight through.
const pausePoint = Effect.gen(function*() {
  const armed = yield* Ref.make<
    Option.Option<{ readonly reached: Deferred.Deferred<void>; readonly resume: Deferred.Deferred<void> }>
  >(Option.none())
  const hit = Ref.getAndSet(armed, Option.none()).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.void,
        onSome: ({ reached, resume }) =>
          Deferred.succeed(reached, undefined).pipe(Effect.andThen(Deferred.await(resume)))
      })
    )
  )
  const pauseNext = Effect.gen(function*() {
    const reached = yield* Deferred.make<void>()
    const resume = yield* Deferred.make<void>()
    yield* Ref.set(armed, Option.some({ reached, resume }))
    return { reached: Deferred.await(reached), resume: Deferred.succeed(resume, undefined) }
  })
  return { hit, pauseNext }
})

// A memory store whose next profiles read (`pauseNextRead`) or profiles write (`pauseNextWrite`), once
// armed, is held there: a read after it has taken the file's content, a write before it lands. `onWrite`
// is the `memoryStore` hook, run after any write pause.
const pausingStoreWith = (onWrite: (path: string) => Effect.Effect<void, PlatformError> = () => Effect.void) =>
  Effect.gen(function*() {
    const read = yield* pausePoint
    const write = yield* pausePoint
    const store = memoryStore(
      (path) => isProfilesFile(path) ? read.hit : Effect.void,
      (path) => (isProfilesWrite(path) ? write.hit : Effect.void).pipe(Effect.andThen(onWrite(path)))
    )
    return { store, pauseNextRead: read.pauseNext, pauseNextWrite: write.pauseNext }
  })
const pausingStore = pausingStoreWith()

// The same login logged in again, by another process or command, while a refresh was in flight.
const reloggedToken = {
  ...expiredToken,
  access_token: "relogin-access",
  refresh_token: "relogin-refresh",
  expires_at: 4_102_444_800_000
}

// Another process sharing the store wins the rotation while this one's request is in flight: the
// winner's token lands on disk, then Atlassian answers this process's spent refresh token.
const rotatedToken = {
  ...expiredToken,
  access_token: "rotated-elsewhere-access",
  refresh_token: "rotated-elsewhere-refresh",
  expires_at: 4_102_444_800_000
}

// A test client's own failure (a store write it makes) fails the request as a transport error, which is
// the failure a client may return.
const transportFailure = (request: HttpClientRequest.HttpClientRequest, cause: unknown) =>
  new HttpClientError.HttpClientError({ reason: new HttpClientError.TransportError({ request, cause }) })

const losingRaceClient = (status: number, body: string, landed: OAuthToken = rotatedToken) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) =>
      saveProfileToken(TOOL, landed).pipe(
        Effect.provide(storage),
        Effect.as(HttpClientResponse.fromWeb(request, new Response(body, { status }))),
        Effect.mapError((cause) => transportFailure(request, cause))
      )
    )
  )

const invalidGrant = () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })
const tooManyRequests = () => new Response("Too Many Requests", { status: 429 })
const revoked = () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 403 })
const granted = (name: string, expiresIn: number) =>
  new Response(
    JSON.stringify({
      access_token: `${name}-access`,
      refresh_token: `${name}-refresh`,
      expires_in: expiresIn,
      scope: "offline_access",
      token_type: "Bearer"
    }),
    { status: 200, headers: { "content-type": "application/json" } }
  )

// Answers each refresh request with `answer(refreshToken, attempt)`, where `attempt` counts the requests
// that carried that refresh token, from 1. `sent` records every refresh token sent, in order.
const scriptedClient = <E>(
  sent: Ref.Ref<ReadonlyArray<string>>,
  answer: (refreshToken: string, attempt: number) => Effect.Effect<Response, E>
) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) =>
      Effect.gen(function*() {
        const body = request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "{}"
        const { refresh_token } = decodeRefreshRequest(body)
        const before = yield* Ref.getAndUpdate(sent, (all) => [...all, refresh_token])
        const response = yield* answer(refresh_token, before.filter((token) => token === refresh_token).length + 1)
        return HttpClientResponse.fromWeb(request, response)
      }).pipe(Effect.mapError((cause) => transportFailure(request, cause)))
    )
  )

describe("Atlassian CLI token refresh", () => {
  // jcf turns a failed token read into an empty credential, so losing this race used to surface as
  // a 401 at the end of a three-hour `jcf sync reconcile --agent` run, discarding all of it.
  it.effect("uses the token another process rotated when this refresh loses the race", () =>
    withHome(
      Effect.gen(function*() {
        yield* seedExpiredToken

        const token = yield* getAccessTokenWith(losingRaceClient(400, JSON.stringify({ error: "invalid_grant" })))

        expect(Redacted.value(token)).toBe("rotated-elsewhere-access")
        // The winner's credential is the session now; `invalid_grant` on the spent one must not delete it.
        const after = yield* storedToken
        expect(after?.refresh_token).toBe("rotated-elsewhere-refresh")
      })
    ))

  it.effect("uses the token another process rotated when this refresh is rate-limited", () =>
    withHome(
      Effect.gen(function*() {
        yield* seedExpiredToken

        const token = yield* getAccessTokenWith(losingRaceClient(429, "Too Many Requests"))

        expect(Redacted.value(token)).toBe("rotated-elsewhere-access")
      })
    ))

  // A profile switch while this refresh is in flight also lands a fresh token on disk. It belongs to
  // someone else, so this caller gets the refresh failure, never that token, and even an
  // `invalid_grant` for the spent token leaves the other login's credential in place.
  const withAccount = (token: OAuthToken, accountId: string): OAuthToken => ({
    ...token,
    user: { account_id: accountId, name: "Test User", email: "test@example.com" }
  })
  const { user: _user, ...rotatedWithoutUser } = rotatedToken
  const foreignTokens: ReadonlyArray<readonly [string, OAuthToken, OAuthToken]> = [
    ["another account on the same site", expiredToken, withAccount(rotatedToken, "account-2")],
    ["the same account on another site", expiredToken, { ...rotatedToken, cloud_id: "cloud-2" }],
    ["a profile stored without user info", expiredToken, rotatedWithoutUser],
    ["a login whose account id is empty", withAccount(expiredToken, ""), withAccount(rotatedToken, "")],
    [
      "a login with no site id, on another site",
      { ...expiredToken, cloud_id: "" },
      { ...rotatedToken, cloud_id: "", site_url: "https://other.atlassian.net" }
    ]
  ]
  const refusals: ReadonlyArray<readonly [number, string]> = [
    [429, "Too Many Requests"],
    [400, JSON.stringify({ error: "invalid_grant" })]
  ]
  it.effect.each(
    foreignTokens.flatMap(([name, seeded, landed]) =>
      refusals.map(([status, body]): readonly [string, OAuthToken, OAuthToken, number, string] => [
        `${name} (${status})`,
        seeded,
        landed,
        status,
        body
      ])
    )
  )("does not take or delete a fresh token from %s", ([, seeded, landed, status, body]) =>
    withHome(
      Effect.gen(function*() {
        yield* seedToken(seeded)

        const exit = yield* getAccessTokenWith(losingRaceClient(status, body, landed)).pipe(Effect.exit)

        expect(exit._tag).toBe("Failure")
        const after = yield* storedToken
        expect(after?.refresh_token).toBe("rotated-elsewhere-refresh")
      })
    ))

  // The spent credential is dead, but its profile stays, and so does the login switched to mid-refresh,
  // which is the active profile by then. The caller is told to log in again.
  it.effect("keeps every profile when another login was switched to mid-refresh", () =>
    withHome(
      Effect.gen(function*() {
        yield* seedExpiredToken

        const error = yield* getAccessTokenWith(
          losingRaceClient(400, JSON.stringify({ error: "invalid_grant" }), withAccount(rotatedToken, "account-2"))
        ).pipe(Effect.flip)

        expect(error._tag).toBe("LoginExpiredError")
        const after = yield* loadProfiles(TOOL).pipe(Effect.provide(storage))
        expect(after.profiles.map((profile) => profile.token.refresh_token).sort()).toEqual([
          "rotated-elsewhere-refresh",
          "rotating-refresh"
        ])
        expect(after.activeProfileId).toBe("account-2@cloud-1")
      })
    ))

  // Another process rotates this login, then another login is switched to, all before this refresh's
  // `invalid_grant` arrives. The rotated token is still this caller's, though no longer active.
  it.effect("finds this login's rotated token after another login was switched to", () =>
    withHome(
      Effect.gen(function*() {
        yield* seedExpiredToken
        const other = withAccount(rotatedToken, "account-2")
        const client = Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make((request) =>
            Effect.gen(function*() {
              yield* saveProfileToken(TOOL, rotatedToken)
              yield* saveProfileToken(TOOL, { ...other, refresh_token: "other-login-refresh" })
              return HttpClientResponse.fromWeb(
                request,
                new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })
              )
            }).pipe(Effect.provide(storage), Effect.mapError((cause) => transportFailure(request, cause)))
          )
        )

        const token = yield* getAccessTokenWith(client)

        expect(Redacted.value(token)).toBe("rotated-elsewhere-access")
        const after = yield* loadProfiles(TOOL).pipe(Effect.provide(storage))
        expect(after.activeProfileId).toBe("account-2@cloud-1")
        expect(after.profiles.map((profile) => profile.token.refresh_token).sort()).toEqual([
          "other-login-refresh",
          "rotated-elsewhere-refresh"
        ])
      })
    ))

  // The winner's token expires within the refresh buffer but still works, so it is handed out as it
  // is, and a late `invalid_grant` for the spent token leaves it stored.
  it.effect("uses a rotated token close to expiry when the spent one is rejected", () =>
    withHome(
      Effect.gen(function*() {
        yield* seedExpiredToken

        const nearlyExpired = { ...rotatedToken, expires_at: 4 * 60 * 1000 }
        const token = yield* getAccessTokenWith(
          losingRaceClient(400, JSON.stringify({ error: "invalid_grant" }), nearlyExpired)
        )

        expect(Redacted.value(token)).toBe("rotated-elsewhere-access")
        const after = yield* storedToken
        expect(after?.refresh_token).toBe("rotated-elsewhere-refresh")
      })
    ))

  // The winner's access token has already expired. Its refresh token is live, so this caller refreshes
  // from it instead of reporting the spent token's rejection as an ended login.
  it.effect("refreshes from a rotated token whose access token has expired", () =>
    withHome(
      Effect.gen(function*() {
        yield* seedExpiredToken
        const expiredReplacement = { ...rotatedToken, expires_at: 0 }
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        const client = Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make((request) =>
            Effect.gen(function*() {
              const body = request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "{}"
              const { refresh_token } = decodeRefreshRequest(body)
              yield* Ref.update(sent, (all) => [...all, refresh_token])
              if (refresh_token !== "rotated-elsewhere-refresh") {
                yield* saveProfileToken(TOOL, expiredReplacement).pipe(
                  Effect.provide(storage),
                  Effect.mapError((cause) => transportFailure(request, cause))
                )
                return HttpClientResponse.fromWeb(
                  request,
                  new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })
                )
              }
              return HttpClientResponse.fromWeb(
                request,
                new Response(
                  JSON.stringify({
                    access_token: "replacement-refreshed-access",
                    refresh_token: "replacement-refreshed-refresh",
                    expires_in: 3600,
                    scope: "offline_access",
                    token_type: "Bearer"
                  }),
                  { status: 200, headers: { "content-type": "application/json" } }
                )
              )
            })
          )
        )

        const token = yield* getAccessTokenWith(client)

        expect(Redacted.value(token)).toBe("replacement-refreshed-access")
        expect(yield* Ref.get(sent)).toEqual(["rotating-refresh", "rotated-elsewhere-refresh"])
        const after = yield* storedToken
        expect(after?.refresh_token).toBe("replacement-refreshed-refresh")
      })
    ))

  // A stale save puts the spent token back while the replacement is refreshed: A is rejected and B lands,
  // then B is rejected and A lands again. The caller asks for a login after one try of each and never
  // follows A again, which would wait forever on the claim it still held, or loop.
  it.effect("asks for a login when the stored token switches back to one already tried", () =>
    withHome(
      Effect.gen(function*() {
        yield* seedExpiredToken
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        const client = Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make((request) =>
            Effect.gen(function*() {
              const body = request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "{}"
              const { refresh_token } = decodeRefreshRequest(body)
              const before = yield* Ref.getAndUpdate(sent, (all) => [...all, refresh_token])
              // A loop would otherwise never end: stop it with a failure no assertion below accepts
              if (before.length >= 4) {
                return HttpClientResponse.fromWeb(request, new Response("loop", { status: 500 }))
              }
              yield* saveProfileToken(
                TOOL,
                refresh_token === "rotated-elsewhere-refresh" ? expiredToken : { ...rotatedToken, expires_at: 0 }
              ).pipe(Effect.provide(storage), Effect.mapError((cause) => transportFailure(request, cause)))
              return HttpClientResponse.fromWeb(
                request,
                new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })
              )
            })
          )
        )

        const error = yield* getAccessTokenWith(client).pipe(Effect.flip, Effect.timeout("5 seconds"))

        expect(error._tag).toBe("LoginExpiredError")
        expect(yield* Ref.get(sent)).toEqual(["rotating-refresh", "rotated-elsewhere-refresh"])
      })
    ))

  // The caller read A, then B, already expired, was stored before it claimed the refresh. B is refreshed
  // and rate-limited: that failure is B's, returned once, never recovered as A's by sending B again.
  it.live("returns a stored replacement's failed refresh without retrying it", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const { pauseNextRead, store } = yield* pausingStore
        yield* seedMemory(store, expiredToken)
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        const client = Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make((request) =>
            Effect.gen(function*() {
              const body = request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "{}"
              const { refresh_token } = decodeRefreshRequest(body)
              yield* Ref.update(sent, (all) => [...all, refresh_token])
              return HttpClientResponse.fromWeb(request, new Response("Too Many Requests", { status: 429 }))
            })
          )
        )
        const auth = yield* memoryAuth(store, client)

        const heldRead = yield* pauseNextRead
        const held = yield* auth.getAccessToken().pipe(Effect.flip, Effect.forkChild({ startImmediately: true }))
        yield* heldRead.reached // holds A
        yield* saveProfileToken(TOOL, { ...rotatedToken, expires_at: 0 }).pipe(Effect.provide(store))
        yield* heldRead.resume

        expect(yield* Fiber.join(held)).toMatchObject({ _tag: "OAuthError", status: 429 })
        expect(yield* Ref.get(sent)).toEqual(["rotated-elsewhere-refresh"])
      })
    ))

  // This instance refreshed A into G earlier and remembers it. Now G is rejected and a stale save puts A
  // back. Following A must not save G from that memory: that writes a rejected token over the stored one,
  // and a failed write would replace the rejection with its own error. Nor may it follow G again, which
  // only repeats G's refusal. A later call, which reads A again and finds G in memory, does neither: no
  // profile is written after the stale save, and G is sent once.
  it.live.each([
    { name: "the store accepts writes", failWrite: false },
    { name: "the next profiles write fails", failWrite: true }
  ])(
    "asks for a login when a stale save restores a token this instance already refreshed ($name)",
    ({ failWrite }) =>
      withMemoryHome(
        Effect.gen(function*() {
          const failNext = yield* Ref.make(false)
          const store = memoryStore(undefined, failNextProfilesWrite(failNext))
          yield* seedMemory(store, expiredToken)
          const sent = yield* Ref.make<ReadonlyArray<string>>([])
          const client = scriptedClient(sent, (refreshToken, attempt) =>
            attempt > 1
              ? Effect.succeed(tooManyRequests())
              : refreshToken === "rotating-refresh"
              ? Effect.succeed(granted("grant-1", 0))
              : saveProfileToken(TOOL, expiredToken).pipe(
                Effect.provide(store),
                Effect.andThen(Ref.set(failNext, failWrite)),
                Effect.as(invalidGrant())
              ))
          const auth = yield* memoryAuth(store, client)

          const first = yield* auth.getAccessToken()
          const error = yield* auth.getAccessToken().pipe(Effect.flip)
          const later = yield* auth.getAccessToken().pipe(Effect.flip)

          expect(Redacted.value(first)).toBe("grant-1-access")
          expect(error).toMatchObject({ _tag: "LoginExpiredError", cause: { status: 400 } })
          expect(later).toMatchObject({ _tag: "LoginExpiredError", cause: { status: 400 } })
          expect(yield* Ref.get(sent)).toEqual(["rotating-refresh", "grant-1-refresh"])
          const stored = yield* loadActiveProfileToken(TOOL).pipe(Effect.provide(store))
          expect(stored?.refresh_token).toBe("rotating-refresh")
          expect(yield* Ref.get(failNext)).toBe(failWrite)
        })
      )
  )

  // As above, but a login lands right after the recovery read took A. Before asking for a login, the caller
  // pointed back at G reads the store once more and uses that login while its access token works, even when
  // it carries G's refresh token.
  it.live.each([
    { name: "a new refresh token", late: reloggedToken },
    {
      name: "the tried refresh token",
      late: { ...reloggedToken, access_token: "late-access", refresh_token: "grant-1-refresh" }
    }
  ])(
    "uses a login stored after the recovery read when the refresh ends on a token it tried ($name)",
    ({ late }) =>
      withMemoryHome(
        Effect.gen(function*() {
          const { pauseNextRead, store } = yield* pausingStore
          yield* seedMemory(store, expiredToken)
          const recovery = yield* Deferred.make<Effect.Success<typeof pauseNextRead>>()
          const sent = yield* Ref.make<ReadonlyArray<string>>([])
          const client = scriptedClient(sent, (refreshToken, attempt) =>
            attempt > 1
              ? Effect.succeed(tooManyRequests())
              : refreshToken === "rotating-refresh"
              ? Effect.succeed(granted("grant-1", 0))
              : saveProfileToken(TOOL, expiredToken).pipe(
                Effect.provide(store),
                Effect.andThen(pauseNextRead),
                Effect.flatMap((paused) => Deferred.succeed(recovery, paused)),
                Effect.as(invalidGrant())
              ))
          const auth = yield* memoryAuth(store, client)

          yield* auth.getAccessToken()
          const second = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
          const paused = yield* Deferred.await(recovery)
          yield* paused.reached // the recovery read holds A
          yield* saveProfileToken(TOOL, late).pipe(Effect.provide(store))
          yield* paused.resume

          expect(Redacted.value(yield* Fiber.join(second))).toBe(late.access_token)
          expect(yield* Ref.get(sent)).toEqual(["rotating-refresh", "grant-1-refresh"])
        })
      )
  )

  // C1's grant for A is revoked (403) and it follows B, whose refresh C2 already owns: C1 joins that claim.
  // B is rejected (400) and a stale save puts A back. C2 never tried A and refreshes it; C1 did, so it asks
  // for a login with B's rejection, the last grant on its path, instead of following A again. Had C1
  // claimed B itself after C2 released it, it would have found A with only its own 403 to report.
  it.live("asks for a login when a joined refresh ends on a token the caller already tried", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const { pauseNextRead, store } = yield* pausingStore
        yield* seedMemory(store, expiredToken)
        const aIssued = yield* Deferred.make<void>()
        const aRelease = yield* Deferred.make<void>()
        const bIssued = yield* Deferred.make<void>()
        const bRelease = yield* Deferred.make<void>()
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        const client = scriptedClient(sent, (refreshToken, attempt) =>
          attempt > 1
            ? Effect.succeed(tooManyRequests())
            : refreshToken === "rotating-refresh"
            ? Deferred.succeed(aIssued, undefined).pipe(
              Effect.andThen(Deferred.await(aRelease)),
              Effect.as(revoked())
            )
            : Deferred.succeed(bIssued, undefined).pipe(
              Effect.andThen(Deferred.await(bRelease)),
              Effect.andThen(saveProfileToken(TOOL, expiredToken).pipe(Effect.provide(store))),
              Effect.as(invalidGrant())
            ))
        const auth = yield* memoryAuth(store, client)

        // C1 must reach C2's claim before B is released. Once resumed it runs without yielding to the
        // scheduler, so the test's single yield lets it get there however small the operation budget is.
        const c1 = yield* auth.getAccessToken().pipe(
          Effect.flip,
          Effect.provideService(Scheduler.PreventSchedulerYield, true),
          Effect.forkChild({ startImmediately: true })
        )
        yield* Deferred.await(aIssued)
        yield* saveProfileToken(TOOL, { ...rotatedToken, expires_at: 0 }).pipe(Effect.provide(store))
        const c2 = yield* auth.getAccessToken().pipe(Effect.flip, Effect.forkChild({ startImmediately: true }))
        yield* Deferred.await(bIssued)
        const recovery = yield* pauseNextRead
        yield* Deferred.succeed(aRelease, undefined)
        yield* recovery.reached // C1's recovery read holds B
        yield* recovery.resume
        yield* Effect.yieldNow // C1 runs on from that read into C2's claim before this fiber resumes
        yield* Deferred.succeed(bRelease, undefined)

        expect(yield* Fiber.join(c1)).toMatchObject({ _tag: "LoginExpiredError", cause: { status: 400 } })
        expect(yield* Fiber.join(c2)).toMatchObject({ _tag: "OAuthError", status: 429 })
        expect(yield* Ref.get(sent)).toEqual(["rotating-refresh", "rotated-elsewhere-refresh", "rotating-refresh"])
      })
    ))

  // C1's grant for A is rate-limited and it follows B; C3 starts on B and joins that claim. B is rejected
  // and the store holds A again, logged in afresh with a minute left. Both callers use it: C1 tried A's
  // refresh token, but A's access token works, and C3 never tried A at all. A login stored after C1's
  // recovery read reaches neither: C3 takes A from the joined claim, not from a read of its own.
  it.live("hands every caller of a joined refresh the stored token whose access token still works", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const { pauseNextRead, store } = yield* pausingStore
        yield* seedMemory(store, expiredToken)
        const now = yield* Clock.currentTimeMillis
        const restored = { ...expiredToken, access_token: "restored-access", expires_at: now + 60_000 }
        const bIssued = yield* Deferred.make<void>()
        const bRelease = yield* Deferred.make<void>()
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        const client = scriptedClient(sent, (refreshToken, attempt) =>
          attempt > 1
            ? Effect.succeed(tooManyRequests())
            : refreshToken === "rotating-refresh"
            ? saveProfileToken(TOOL, { ...rotatedToken, expires_at: 0 }).pipe(
              Effect.provide(store),
              Effect.as(tooManyRequests())
            )
            : Deferred.succeed(bIssued, undefined).pipe(
              Effect.andThen(Deferred.await(bRelease)),
              Effect.andThen(saveProfileToken(TOOL, restored).pipe(Effect.provide(store))),
              Effect.as(invalidGrant())
            ))
        const auth = yield* memoryAuth(store, client)

        const c1 = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
        yield* Deferred.await(bIssued)
        const start = yield* pauseNextRead
        // C3 must reach C1's claim before B is released: pinned as C1 is in the test above
        const c3 = yield* auth.getAccessToken().pipe(
          Effect.provideService(Scheduler.PreventSchedulerYield, true),
          Effect.forkChild({ startImmediately: true })
        )
        yield* start.reached // C3's read holds B
        yield* start.resume
        yield* Effect.yieldNow // C3 runs on from that read into C1's claim before this fiber resumes
        const recovery = yield* pauseNextRead
        yield* Deferred.succeed(bRelease, undefined)
        yield* recovery.reached // C1's recovery read holds the restored A
        yield* saveProfileToken(TOOL, reloggedToken).pipe(Effect.provide(store))
        yield* recovery.resume

        expect(Redacted.value(yield* Fiber.join(c1))).toBe("restored-access")
        expect(Redacted.value(yield* Fiber.join(c3))).toBe("restored-access")
        expect(yield* Ref.get(sent)).toEqual(["rotating-refresh", "rotated-elsewhere-refresh"])
      })
    ))

  // As in the stale-save test above, but a second caller takes G from memory while the first caller's
  // refresh of G is out, and its save of G waits for the write permit until G has been rejected. The save
  // looks for a rejection once it holds the permit, so it writes nothing, and the second caller asks for a
  // login without sending G again.
  it.live("does not save a remembered token rejected while its save waited", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const { pauseNextRead, store } = yield* pausingStore
        yield* seedMemory(store, expiredToken)
        const gIssued = yield* Deferred.make<void>()
        const gRelease = yield* Deferred.make<void>()
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        const client = scriptedClient(sent, (refreshToken, attempt) =>
          attempt > 1
            ? Effect.succeed(tooManyRequests())
            : refreshToken === "rotating-refresh"
            ? Effect.succeed(granted("grant-1", 0))
            : Deferred.succeed(gIssued, undefined).pipe(
              Effect.andThen(Deferred.await(gRelease)),
              Effect.as(invalidGrant())
            ))
        const auth = yield* memoryAuth(store, client)

        yield* auth.getAccessToken() // A to G, saved
        const c1 = yield* auth.getAccessToken().pipe(Effect.flip, Effect.forkChild({ startImmediately: true }))
        yield* Deferred.await(gIssued)
        yield* saveProfileToken(TOOL, expiredToken).pipe(Effect.provide(store)) // the stale save
        const permit = yield* pauseNextRead
        const holder = yield* auth.switchProfile("nobody").pipe(Effect.forkChild({ startImmediately: true }))
        yield* permit.reached // the switch holds the write permit
        // C2 reads A, takes G from memory and waits for the permit; it runs there without yielding
        const c2 = yield* auth.getAccessToken().pipe(
          Effect.flip,
          Effect.provideService(Scheduler.PreventSchedulerYield, true),
          Effect.forkChild({ startImmediately: true })
        )
        yield* Deferred.succeed(gRelease, undefined)
        expect(yield* Fiber.join(c1)).toMatchObject({ _tag: "LoginExpiredError", cause: { status: 400 } })
        yield* permit.resume

        expect(yield* Fiber.join(holder)).toBeNull()
        expect(yield* Fiber.join(c2)).toMatchObject({ _tag: "LoginExpiredError", cause: { status: 400 } })
        expect(yield* Ref.get(sent)).toEqual(["rotating-refresh", "grant-1-refresh"])
        expect((yield* loadActiveProfileToken(TOOL).pipe(Effect.provide(store)))?.refresh_token).toBe(
          "rotating-refresh"
        )
      })
    ))

  // As above, but G is rejected after the second caller's save of G holds the write permit and has read
  // the store. The save looks for a rejection again right before it writes, so it writes nothing: the
  // store keeps A instead of a dead credential, and the second caller asks for a login without sending G.
  it.live("does not save a remembered token rejected while its save read the store", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const { pauseNextRead, store } = yield* pausingStore
        yield* seedMemory(store, expiredToken)
        const gIssued = yield* Deferred.make<void>()
        const gRelease = yield* Deferred.make<void>()
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        const client = scriptedClient(sent, (refreshToken, attempt) =>
          attempt > 1
            ? Effect.succeed(tooManyRequests())
            : refreshToken === "rotating-refresh"
            ? Effect.succeed(granted("grant-1", 0))
            : Deferred.succeed(gIssued, undefined).pipe(
              Effect.andThen(Deferred.await(gRelease)),
              Effect.as(invalidGrant())
            ))
        const auth = yield* memoryAuth(store, client)

        yield* auth.getAccessToken() // A to G, saved
        const c1 = yield* auth.getAccessToken().pipe(Effect.flip, Effect.forkChild({ startImmediately: true }))
        yield* Deferred.await(gIssued)
        yield* saveProfileToken(TOOL, expiredToken).pipe(Effect.provide(store)) // the stale save
        const callerRead = yield* pauseNextRead
        const c2 = yield* auth.getAccessToken().pipe(Effect.flip, Effect.forkChild({ startImmediately: true }))
        yield* callerRead.reached // C2 reads A
        const saveRead = yield* pauseNextRead
        yield* callerRead.resume
        yield* saveRead.reached // C2 takes G from memory, holds the permit and reads the store to save it
        yield* Deferred.succeed(gRelease, undefined)
        expect(yield* Fiber.join(c1)).toMatchObject({ _tag: "LoginExpiredError", cause: { status: 400 } })
        yield* saveRead.resume

        expect(yield* Fiber.join(c2)).toMatchObject({ _tag: "LoginExpiredError", cause: { status: 400 } })
        expect(yield* Ref.get(sent)).toEqual(["rotating-refresh", "grant-1-refresh"])
        expect((yield* loadActiveProfileToken(TOOL).pipe(Effect.provide(store)))?.refresh_token).toBe(
          "rotating-refresh"
        )
      })
    ))

  // This instance refreshed B into C, then a stale save put A back. A is revoked while a save puts B back,
  // so the caller follows B to C, whose save fails. C is still this caller's: the failed save is logged, and
  // the caller uses C while its access token works and refreshes it once it has expired. Returning the
  // storage error would end a login that still works and hide the grant's own answer.
  it.live.each([
    { name: "C's access token works", expiresIn: 3600, access: "grant-c-access", extra: [] },
    { name: "C's access token has expired", expiresIn: 0, access: "grant-d-access", extra: ["grant-c-refresh"] }
  ])("goes on from a remembered token whose save fails ($name)", ({ access, expiresIn, extra }) =>
    withMemoryHome(
      Effect.gen(function*() {
        const failNext = yield* Ref.make(false)
        const store = memoryStore(undefined, failNextProfilesWrite(failNext))
        const tokenB = { ...expiredToken, access_token: "b-access", refresh_token: "b-refresh" }
        yield* seedMemory(store, tokenB)
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        const client = scriptedClient(sent, (refreshToken, attempt) =>
          attempt > 1
            ? Effect.succeed(tooManyRequests())
            : refreshToken === "b-refresh"
            ? Effect.succeed(granted("grant-c", expiresIn))
            : refreshToken === "rotating-refresh"
            ? saveProfileToken(TOOL, tokenB).pipe(
              Effect.provide(store),
              Effect.andThen(Ref.set(failNext, true)),
              Effect.as(revoked())
            )
            : Effect.succeed(granted("grant-d", 3600)))
        const auth = yield* memoryAuth(store, client)

        yield* auth.getAccessToken() // B to C, saved
        yield* saveProfileToken(TOOL, expiredToken).pipe(Effect.provide(store)) // the stale save
        const token = yield* auth.getAccessToken()

        expect(Redacted.value(token)).toBe(access)
        expect(yield* Ref.get(sent)).toEqual(["b-refresh", "rotating-refresh", ...extra])
        expect(yield* Ref.get(failNext)).toBe(false) // C's save was tried, and failed
      })
    ))

  // A remembered token is saved before it is used, and the save can outlast its access token. Expiry is
  // checked again after the save, so the caller refreshes the token instead of handing out a dead one.
  it.effect("refreshes a remembered token whose access token ran out while it was saved", () =>
    withMemoryHome(
      Effect.gen(function*() {
        yield* TestClock.setTime(1_000_000)
        const { pauseNextWrite, store } = yield* pausingStore
        yield* seedMemory(store, expiredToken)
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        const client = scriptedClient(sent, (refreshToken, attempt) =>
          attempt > 1
            ? Effect.succeed(tooManyRequests())
            : Effect.succeed(refreshToken === "rotating-refresh" ? granted("grant-1", 60) : granted("grant-2", 3600)))
        const auth = yield* memoryAuth(store, client)

        yield* auth.getAccessToken() // A to G, saved, a minute left
        yield* saveProfileToken(TOOL, expiredToken).pipe(Effect.provide(store)) // the stale save
        const save = yield* pauseNextWrite
        const second = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
        yield* save.reached // the caller takes G from memory and saves it again
        yield* TestClock.adjust(61_000)
        yield* save.resume

        expect(Redacted.value(yield* Fiber.join(second))).toBe("grant-2-access")
        expect(yield* Ref.get(sent)).toEqual(["rotating-refresh", "grant-1-refresh"])
      })
    ))

  // The same for a token just granted: its first save can outlast a short grant too, and the caller
  // refreshes it instead of handing out a dead one.
  it.effect("refreshes a granted token whose access token ran out during its first save", () =>
    withMemoryHome(
      Effect.gen(function*() {
        yield* TestClock.setTime(1_000_000)
        const { pauseNextWrite, store } = yield* pausingStore
        yield* seedMemory(store, expiredToken)
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        const client = scriptedClient(sent, (refreshToken, attempt) =>
          attempt > 1
            ? Effect.succeed(tooManyRequests())
            : Effect.succeed(refreshToken === "rotating-refresh" ? granted("grant-1", 60) : granted("grant-2", 3600)))
        const auth = yield* memoryAuth(store, client)

        const save = yield* pauseNextWrite
        const call = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
        yield* save.reached // A to G, a minute left, being saved
        yield* TestClock.adjust(61_000)
        yield* save.resume

        expect(Redacted.value(yield* Fiber.join(call))).toBe("grant-2-access")
        expect(yield* Ref.get(sent)).toEqual(["rotating-refresh", "grant-1-refresh"])
      })
    ))

  // Every save outlasts its grant, as on a store that hangs for minutes per write. The caller stops after
  // six refresh tokens with a refresh failure instead of trading grants for ever.
  it.effect("stops refreshing when every grant runs out during its save", () =>
    withMemoryHome(
      Effect.gen(function*() {
        yield* TestClock.setTime(1_000_000)
        const slowSaves = yield* Ref.make(false)
        const { store } = yield* pausingStoreWith((path) =>
          Ref.get(slowSaves).pipe(
            Effect.flatMap((slow) => slow && isProfilesWrite(path) ? TestClock.adjust(61_000) : Effect.void)
          )
        )
        yield* seedMemory(store, expiredToken)
        const grants = yield* Ref.make(0)
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        const client = scriptedClient(sent, () =>
          Ref.updateAndGet(grants, (count) => count + 1).pipe(
            Effect.map((count) => granted(`grant-${count}`, 60))
          ))
        const auth = yield* memoryAuth(store, client)
        yield* Ref.set(slowSaves, true)

        const error = yield* auth.getAccessToken().pipe(Effect.flip)

        expect(error).toMatchObject({ _tag: "OAuthError", cause: "every granted token expired during its save" })
        expect(yield* Ref.get(sent)).toEqual([
          "rotating-refresh",
          "grant-1-refresh",
          "grant-2-refresh",
          "grant-3-refresh",
          "grant-4-refresh",
          "grant-5-refresh"
        ])
      })
    ))

  // The config directory cannot be found after a rejected grant: the environment source fails to read.
  // That is a storage failure like any other, logged on the way to the login request the grant earned.
  it.live("asks for a login when the environment cannot be read after a rejected grant", () =>
    Effect.gen(function*() {
      const broken = yield* Ref.make(false)
      const home = ConfigProvider.fromEnv({ env: { HOME: "/memory-home" } })
      const provider = ConfigProvider.make((path) =>
        Ref.get(broken).pipe(
          Effect.flatMap((isBroken) =>
            isBroken && path[0] === "XDG_CONFIG_HOME"
              ? Effect.fail(new ConfigProvider.SourceError({ message: "environment unreadable" }))
              : home.load(path)
          )
        )
      )
      yield* Effect.gen(function*() {
        const store = memoryStore()
        yield* seedMemory(store, expiredToken)
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        const client = scriptedClient(sent, (_refreshToken, attempt) =>
          attempt > 1
            ? Effect.succeed(tooManyRequests())
            : Ref.set(broken, true).pipe(Effect.as(invalidGrant())))
        const auth = yield* memoryAuth(store, client)

        const error = yield* auth.getAccessToken().pipe(Effect.flip)

        expect(error).toMatchObject({ _tag: "LoginExpiredError", cause: { status: 400 } })
        expect(yield* Ref.get(sent)).toEqual(["rotating-refresh"])
      }).pipe(Effect.provide(ConfigProvider.layer(provider)))
    }))

  // A granted refresh reaches `profiles.json` but its `auth.json` mirror fails. The caller gets that
  // storage failure: reading the new token back from `profiles.json` would report a clean save.
  it.effect("returns a failed auth.json mirror after a granted refresh", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const failMirror = yield* Ref.make(false)
        const store = memoryStore(() => Effect.void, (path) =>
          Ref.get(failMirror).pipe(
            Effect.flatMap((fail) =>
              fail && isAuthMirror(path)
                ? Effect.fail(
                  new PlatformError(
                    new SystemError({ _tag: "Unknown", module: "FileSystem", method: "writeFileString" })
                  )
                )
                : Effect.void
            )
          ))
        yield* seedMemory(store, expiredToken)
        const release = yield* Deferred.make<void>()
        yield* Deferred.succeed(release, undefined)
        const auth = yield* memoryAuth(
          store,
          sequencedClient(yield* Deferred.make<void>(), release, yield* Ref.make(0))
        )

        yield* Ref.set(failMirror, true)
        const error = yield* auth.getAccessToken().pipe(Effect.flip)

        expect(error._tag).toBe("PlatformError")
        expect((yield* loadActiveProfileToken(TOOL).pipe(Effect.provide(store)))?.refresh_token).toBe(
          "grant-1-refresh"
        )
      })
    ))

  it.effect("keeps the stored credential when the refresh never answers", () =>
    withHome(
      Effect.gen(function*() {
        yield* seedExpiredToken

        const issued = yield* Deferred.make<void>()
        const attempt = getAccessTokenWith(stalledClient(issued)).pipe(Effect.exit)
        const fiber = yield* attempt.pipe(Effect.forkChild({ startImmediately: true }))

        yield* Deferred.await(issued)
        yield* TestClock.adjust("31 seconds")
        const exit = yield* Fiber.join(fiber)

        expect(exit._tag).toBe("Failure")
        // The point of the test: a stall is not evidence, so the token survives.
        const after = yield* storedToken
        expect(after?.refresh_token).toBe("rotating-refresh")
      })
    ))

  // Rate limiting is the case this most needs to survive: several `jira`/`jcf`
  // processes on one expired token hit the endpoint together, one wins the
  // rotation and the rest get 429. Treating that as a verdict on the token
  // would log the user out precisely when things are busiest.
  it.effect("keeps the stored credential when the provider rate-limits", () =>
    withHome(
      Effect.gen(function*() {
        yield* seedExpiredToken

        const error = yield* getAccessTokenWith(respondingClient(429, "Too Many Requests")).pipe(Effect.flip)

        expect(error._tag).toBe("OAuthError")
        const after = yield* storedToken
        expect(after?.refresh_token).toBe("rotating-refresh")
      })
    ))

  // `refreshToken` sends the client credentials in the body, so a wrong or
  // rotated secret comes back as `400 invalid_client` — a config problem, not a
  // dead token. Deleting here would destroy a working credential and force a
  // re-login that fails identically until `jira auth configure` is run.
  it.effect("keeps the stored credential when the client credentials are rejected", () =>
    withHome(
      Effect.gen(function*() {
        yield* seedExpiredToken

        const error = yield* getAccessTokenWith(
          respondingClient(400, JSON.stringify({ error: "invalid_client" }))
        ).pipe(Effect.flip)

        expect(error._tag).toBe("OAuthError")
        const after = yield* storedToken
        expect(after?.refresh_token).toBe("rotating-refresh")
      })
    ))

  // A bare 403 is as likely to be a proxy or WAF as Atlassian revoking
  // anything, so the code has to say so explicitly.
  it.effect("keeps the stored credential on a 403 that does not say invalid_grant", () =>
    withHome(
      Effect.gen(function*() {
        yield* seedExpiredToken

        const error = yield* getAccessTokenWith(respondingClient(403, "<html>Forbidden</html>")).pipe(Effect.flip)

        expect(error._tag).toBe("OAuthError")
        const after = yield* storedToken
        expect(after?.refresh_token).toBe("rotating-refresh")
      })
    ))

  it.effect("asks for a login on a 403 revocation and keeps the profile", () =>
    withHome(
      Effect.gen(function*() {
        yield* seedExpiredToken

        const error = yield* getAccessTokenWith(respondingClient(403, JSON.stringify({ error: "invalid_grant" }))).pipe(
          Effect.flip
        )

        expect(error._tag).toBe("LoginExpiredError")
        const after = yield* storedToken
        expect(after?.refresh_token).toBe("rotating-refresh")
      })
    ))

  // An unparseable body is no verdict at all, so the conservative reading wins.
  it.effect("keeps the stored credential when the error body is unparseable", () =>
    withHome(
      Effect.gen(function*() {
        yield* seedExpiredToken

        const error = yield* getAccessTokenWith(respondingClient(400, "not json at all")).pipe(Effect.flip)

        expect(error._tag).toBe("OAuthError")
        const after = yield* storedToken
        expect(after?.refresh_token).toBe("rotating-refresh")
      })
    ))

  // The atomicity half: once the grant is out, the replacement must reach disk
  // even though the caller has already given up on the fiber.
  it.effect("persists the rotated token even when interrupted mid-rotation", () =>
    withHome(
      Effect.gen(function*() {
        yield* seedExpiredToken
        const issued = yield* Deferred.make<void>()
        const release = yield* Deferred.make<void>()

        const fiber = yield* getAccessTokenWith(gatedClient(issued, release)).pipe(
          Effect.exit,
          Effect.forkChild({ startImmediately: true })
        )

        yield* Deferred.await(issued) // the grant is in flight
        const interrupting = yield* Fiber.interrupt(fiber).pipe(Effect.forkChild({ startImmediately: true }))
        yield* Deferred.succeed(release, undefined) // now let it answer
        yield* Fiber.join(interrupting)

        // The interrupt could not tear the rotation in half, so the replacement
        // is on disk rather than lost with the token it consumed.
        const after = yield* storedToken
        expect(after?.refresh_token).toBe("rotated-refresh")
      })
    ))

  // A second caller that arrives mid-refresh waits on the first caller's
  // result. If the first caller is interrupted, the waiter must still settle
  // instead of blocking forever on a result nobody will publish. The waiter is
  // let go only once it has read the expired credential: from there it runs
  // without suspending until it waits on the owner's refresh, so it has joined
  // before the owner is interrupted.
  it.live("settles a waiting caller when the refreshing caller is interrupted", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const { pauseNextRead, store } = yield* pausingStore
        yield* seedMemory(store, expiredToken)
        const issued = yield* Deferred.make<void>()
        const release = yield* Deferred.make<void>()
        const auth = yield* memoryAuth(store, gatedClient(issued, release))

        const owner = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
        yield* Deferred.await(issued) // the owner holds the refresh lock, grant in flight
        const waiterRead = yield* pauseNextRead
        yield* waiterRead.resume
        const waiter = yield* auth.getAccessToken().pipe(Effect.exit, Effect.forkChild({ startImmediately: true }))
        yield* waiterRead.reached
        const interrupting = yield* Fiber.interrupt(owner).pipe(Effect.forkChild({ startImmediately: true }))
        yield* Deferred.succeed(release, undefined)
        yield* Fiber.join(interrupting)

        const settled = yield* Fiber.join(waiter).pipe(Effect.timeoutOption("2 seconds"))
        expect(settled._tag).toBe("Some")
      })
    ))

  // The owner is interrupted while it holds the refresh lock, before any grant is sent: parked on its
  // second read of the stored logins, the one inside the claim. A waiter that joined gets the
  // interruption, and the lock is gone, so the next call on the same expired credential claims it
  // again and gets a token instead of the dead owner's interruption.
  it.live("frees the refresh lock when its owner is interrupted", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const { pauseNextRead, store } = yield* pausingStore
        yield* seedMemory(store, expiredToken)
        const release = yield* Deferred.make<void>()
        yield* Deferred.succeed(release, undefined)
        const auth = yield* memoryAuth(store, gatedClient(yield* Deferred.make<void>(), release))

        const beforeClaim = yield* pauseNextRead
        const owner = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
        yield* beforeClaim.reached
        const insideClaim = yield* pauseNextRead
        yield* beforeClaim.resume
        yield* insideClaim.reached
        // Pre-resumed, so the waiter runs straight on to await the owner's refresh once its read is seen
        const waiterRead = yield* pauseNextRead
        yield* waiterRead.resume
        const waiter = yield* auth.getAccessToken().pipe(Effect.exit, Effect.forkChild({ startImmediately: true }))
        yield* waiterRead.reached
        yield* Fiber.interrupt(owner)

        const waited = yield* Fiber.join(waiter)
        const next = yield* auth.getAccessToken().pipe(Effect.timeoutOption("2 seconds"))

        expect(Exit.hasInterrupts(waited)).toBe(true)
        expect(Option.map(next, Redacted.value)).toEqual(Option.some("fresh-access"))
      })
    ))

  // Answers refresh requests in order: the first is held until `release`, later ones answer at once.
  // Each grant carries its request number, so a test can tell whose refresh a caller got.
  // Answers grant n with `grant-n-*` tokens; the first grant waits for `release`. `sent` records the
  // refresh token each grant request carried. With `rejectSpent`, a refresh token sent before is answered
  // with `invalid_grant`, as Atlassian answers a rotated one.
  const sequencedClient = (
    issued: Deferred.Deferred<void>,
    release: Deferred.Deferred<void>,
    count: Ref.Ref<number>,
    grant: {
      readonly expiresIn?: number
      readonly sent?: Ref.Ref<ReadonlyArray<string>>
      readonly rejectSpent?: boolean
    } = {}
  ) =>
    Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make((request) =>
        Effect.gen(function*() {
          if (grant.sent !== undefined && request.body._tag === "Uint8Array") {
            const { refresh_token } = decodeRefreshRequest(new TextDecoder().decode(request.body.body))
            const before = yield* Ref.getAndUpdate(grant.sent, (sent) => [...sent, refresh_token])
            if (grant.rejectSpent === true && before.includes(refresh_token)) {
              return HttpClientResponse.fromWeb(
                request,
                new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })
              )
            }
          }
          const n = yield* Ref.updateAndGet(count, (c) => c + 1)
          if (n === 1) {
            yield* Deferred.succeed(issued, undefined)
            yield* Deferred.await(release)
          }
          return HttpClientResponse.fromWeb(
            request,
            new Response(
              JSON.stringify({
                access_token: `grant-${n}-access`,
                refresh_token: `grant-${n}-refresh`,
                expires_in: grant.expiresIn ?? 3600,
                scope: "offline_access",
                token_type: "Bearer"
              }),
              { status: 200, headers: { "content-type": "application/json" } }
            )
          )
        })
      )
    )

  const otherAccount: OAuthToken = {
    ...expiredToken,
    access_token: "other-expired-access",
    refresh_token: "other-refresh",
    user: { account_id: "account-2", name: "Other User", email: "other@example.com" }
  }

  // A caller whose active profile was switched while another login's refresh is in flight must
  // refresh its own credential, never join that refresh and receive the other account's token.
  it.live("does not hand a caller on another profile the in-flight refresh's token", () =>
    withHome(
      Effect.gen(function*() {
        yield* seedToken(otherAccount)
        yield* seedExpiredToken // account-1 active
        const issued = yield* Deferred.make<void>()
        const release = yield* Deferred.make<void>()
        const count = yield* Ref.make(0)
        const auth = yield* makeAtlassianCliAuth(authOptions).pipe(
          Effect.provide(Layer.mergeAll(sequencedClient(issued, release, count), NodeServices.layer, NodeCliAuthLive))
        )

        const owner = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
        yield* Deferred.await(issued) // account-1's grant is in flight
        yield* saveProfileToken(TOOL, otherAccount).pipe(Effect.provide(storage)) // switch to account-2
        const switched = yield* auth.getAccessToken().pipe(Effect.timeoutOption("2 seconds"))
        yield* Deferred.succeed(release, undefined)
        const own = yield* Fiber.join(owner)

        expect(switched._tag).toBe("Some")
        expect(Option.map(switched, Redacted.value)).toEqual(Option.some("grant-2-access"))
        expect(Redacted.value(own)).toBe("grant-1-access")
      })
    ))

  it.live("serves callers on one credential with a single refresh", () =>
    withMemoryHome(
      Effect.gen(function*() {
        // Armed once the first grant is in flight: completes when the second caller reads the store.
        const armed = yield* Ref.make<Option.Option<Deferred.Deferred<void>>>(Option.none())
        const store = memoryStore((path) =>
          isProfilesFile(path)
            ? Ref.get(armed).pipe(
              Effect.flatMap(
                Option.match({
                  onNone: () => Effect.void,
                  onSome: (read) => Deferred.succeed(read, undefined).pipe(Effect.asVoid)
                })
              )
            )
            : Effect.void
        )
        yield* seedMemory(store, expiredToken)
        const issued = yield* Deferred.make<void>()
        const release = yield* Deferred.make<void>()
        const count = yield* Ref.make(0)
        const auth = yield* memoryAuth(store, sequencedClient(issued, release, count))

        const first = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
        yield* Deferred.await(issued)
        const secondRead = yield* Deferred.make<void>()
        yield* Ref.set(armed, Option.some(secondRead))
        const second = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
        // The second caller has read the still-expired credential, so only the lock keeps it from a
        // request of its own.
        yield* Deferred.await(secondRead)
        yield* Deferred.succeed(release, undefined)

        expect(Redacted.value(yield* Fiber.join(first))).toBe("grant-1-access")
        expect(Redacted.value(yield* Fiber.join(second))).toBe("grant-1-access")
        expect(yield* Ref.get(count)).toBe(1)
      })
    ))

  // Two logins refreshing at once each save their rotation by loading, changing and saving the whole
  // store. Once both grants are in flight, the first store read waits for a second one, so unserialised
  // saves both read before either writes and the later write drops the other's rotated token. With
  // saves serialised the second read cannot come while the first save runs, so the wait gives up
  // after 200ms and the saves go one after the other.
  it.live("keeps both rotations when two logins refresh at once", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const armed = yield* Ref.make(false)
        const reads = yield* Ref.make(0)
        const paired = yield* Deferred.make<void>()
        const store = memoryStore((path) =>
          Effect.gen(function*() {
            if (!isProfilesFile(path) || !(yield* Ref.get(armed))) return
            const n = yield* Ref.updateAndGet(reads, (c) => c + 1)
            if (n === 1) yield* Deferred.await(paired).pipe(Effect.timeoutOption("200 millis"))
            else yield* Deferred.succeed(paired, undefined)
          })
        )
        yield* seedMemory(store, otherAccount)
        yield* seedMemory(store, expiredToken) // account-1 active
        const count = yield* Ref.make(0)
        const firstIssued = yield* Deferred.make<void>()
        const bothIssued = yield* Deferred.make<void>()
        // Every request waits until both are in flight, so both grants land together.
        const client = Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make((request) =>
            Effect.gen(function*() {
              const n = yield* Ref.updateAndGet(count, (c) => c + 1)
              if (n === 2) yield* Ref.set(armed, true)
              yield* Deferred.succeed(n === 1 ? firstIssued : bothIssued, undefined)
              yield* Deferred.await(bothIssued)
              return HttpClientResponse.fromWeb(
                request,
                new Response(
                  JSON.stringify({
                    access_token: `grant-${n}-access`,
                    refresh_token: `grant-${n}-refresh`,
                    expires_in: 3600,
                    scope: "offline_access",
                    token_type: "Bearer"
                  }),
                  { status: 200, headers: { "content-type": "application/json" } }
                )
              )
            })
          )
        )
        const auth = yield* memoryAuth(store, client)

        const first = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
        yield* Deferred.await(firstIssued)
        yield* saveProfileToken(TOOL, otherAccount).pipe(Effect.provide(store)) // switch to account-2
        const second = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))

        expect(Redacted.value(yield* Fiber.join(first))).toBe("grant-1-access")
        expect(Redacted.value(yield* Fiber.join(second))).toBe("grant-2-access")
        const after = yield* loadProfiles(TOOL).pipe(Effect.provide(store))
        expect(after.profiles.map((profile) => profile.token.refresh_token).sort()).toEqual([
          "grant-1-refresh",
          "grant-2-refresh"
        ])
      })
    ))

  // A caller that read the expired credential just before another caller's refresh finished and
  // released the claim must take that refresh's token, not send a second grant with the spent one.
  // Also for a login stored without an account and for a grant shorter than the five-minute expiry
  // buffer, which the store cannot match to the spent credential.
  const { user: _legacyUser, ...expiredWithoutUser } = expiredToken
  it.live.each([
    { name: "an hour-long grant", seeded: expiredToken, expiresIn: 3600 },
    { name: "a login stored without an account", seeded: expiredWithoutUser, expiresIn: 3600 },
    { name: "a grant shorter than the expiry buffer", seeded: expiredToken, expiresIn: 240 }
  ])(
    "sends one grant when a caller claims the refresh after the first one finished ($name)",
    ({ expiresIn, seeded }) =>
      withMemoryHome(
        Effect.gen(function*() {
          const { pauseNextRead, store } = yield* pausingStore
          yield* seedMemory(store, seeded)
          const issued = yield* Deferred.make<void>()
          const release = yield* Deferred.make<void>()
          const count = yield* Ref.make(0)
          const sent = yield* Ref.make<ReadonlyArray<string>>([])
          const auth = yield* memoryAuth(store, sequencedClient(issued, release, count, { expiresIn, sent }))

          const first = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
          yield* Deferred.await(issued)
          const secondRead = yield* pauseNextRead
          const second = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
          yield* secondRead.reached // the second caller holds the expired credential
          yield* Deferred.succeed(release, undefined)
          expect(Redacted.value(yield* Fiber.join(first))).toBe("grant-1-access") // claim released
          yield* secondRead.resume

          expect(Redacted.value(yield* Fiber.join(second))).toBe("grant-1-access")
          expect(yield* Ref.get(sent)).toEqual(["rotating-refresh"])
        })
      )
  )

  // The active profile holds this caller's expired credential while another profile of the same login,
  // a separate grant, holds a fresh one. That grant may carry other scopes, so the caller refreshes its
  // own credential instead of taking it, and the other profile is left alone.
  it.live("refreshes its own credential when another profile of the same login is fresh", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const store = memoryStore()
        yield* seedMemory(store, reloggedToken) // canonical id, fresh
        const seeded = yield* loadProfiles(TOOL).pipe(Effect.provide(store))
        yield* saveProfiles(TOOL, {
          activeProfileId: "legacy-id",
          // The fresh profile comes first, so a lookup by login alone would find it before the active one
          profiles: [
            ...seeded.profiles,
            { id: "legacy-id", name: "Legacy", token: expiredToken, created_at: "", updated_at: "" }
          ]
        }).pipe(Effect.provide(store))
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        const release = yield* Deferred.make<void>()
        yield* Deferred.succeed(release, undefined)
        const auth = yield* memoryAuth(
          store,
          sequencedClient(yield* Deferred.make<void>(), release, yield* Ref.make(0), { sent })
        )

        expect(Redacted.value(yield* auth.getAccessToken())).toBe("grant-1-access")
        expect(yield* Ref.get(sent)).toEqual(["rotating-refresh"])
        const after = yield* loadProfiles(TOOL).pipe(Effect.provide(store))
        expect(Object.fromEntries(after.profiles.map((profile) => [profile.id, profile.token.refresh_token]))).toEqual({
          "legacy-id": "grant-1-refresh",
          "account-1@cloud-1": "relogin-refresh"
        })
      })
    ))

  // The grant lands but its save fails. The caller sees the storage error; the next caller takes the
  // granted token from memory without spending the old refresh token again, and saves it this time, so
  // the store no longer holds the spent one.
  // The retry may come after the granted access token has expired too: it then refreshes with the
  // granted refresh token, never the spent one, which would be rejected and drop the profile.
  it.live.each([
    {
      name: "while the granted token is fresh",
      expiresIn: 3600,
      sent: ["rotating-refresh"],
      access: "grant-1-access",
      stored: "grant-1-refresh"
    },
    {
      name: "after the granted token expired",
      expiresIn: 0,
      sent: ["rotating-refresh", "grant-1-refresh"],
      access: "grant-2-access",
      stored: "grant-2-refresh"
    }
  ])(
    "saves a granted token on the next call after its first save failed, $name",
    ({ access, expiresIn, sent: expectedSent, stored }) =>
      withMemoryHome(
        Effect.gen(function*() {
          const failNext = yield* Ref.make(false)
          const store = memoryStore(() => Effect.void, failNextProfilesWrite(failNext))
          yield* seedMemory(store, expiredToken)
          const sent = yield* Ref.make<ReadonlyArray<string>>([])
          const release = yield* Deferred.make<void>()
          yield* Deferred.succeed(release, undefined)
          const auth = yield* memoryAuth(
            store,
            sequencedClient(yield* Deferred.make<void>(), release, yield* Ref.make(0), { expiresIn, sent })
          )

          yield* Ref.set(failNext, true)
          const failed = yield* auth.getAccessToken().pipe(Effect.exit)
          const beforeRetry = yield* loadActiveProfileToken(TOOL).pipe(Effect.provide(store))
          const retried = yield* auth.getAccessToken()

          expect(failed._tag).toBe("Failure")
          expect(beforeRetry?.refresh_token).toBe("rotating-refresh")
          expect(Redacted.value(retried)).toBe(access)
          expect(yield* Ref.get(sent)).toEqual(expectedSent)
          const after = yield* loadActiveProfileToken(TOOL).pipe(Effect.provide(store))
          expect(after?.refresh_token).toBe(stored)
        })
      )
  )

  // A save that fails partway leaves the profiles file as it was, so the other login stored beside this
  // one survives, and the next call saves the granted token over the whole file.
  it.live("keeps every profile when a refresh's save fails partway", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const failNext = yield* Ref.make(false)
        const store = memoryStore(() => Effect.void, failNextProfilesWrite(failNext))
        yield* seedMemory(store, otherAccount)
        yield* seedMemory(store, expiredToken) // account-1 active
        const release = yield* Deferred.make<void>()
        yield* Deferred.succeed(release, undefined)
        const auth = yield* memoryAuth(
          store,
          sequencedClient(yield* Deferred.make<void>(), release, yield* Ref.make(0))
        )

        yield* Ref.set(failNext, true)
        const failed = yield* auth.getAccessToken().pipe(Effect.exit)
        const beforeRetry = yield* loadProfiles(TOOL).pipe(Effect.provide(store))
        const retried = yield* auth.getAccessToken()

        expect(failed._tag).toBe("Failure")
        expect(beforeRetry.profiles.map((profile) => profile.token.refresh_token).sort()).toEqual([
          "other-refresh",
          "rotating-refresh"
        ])
        expect(Redacted.value(retried)).toBe("grant-1-access")
        const after = yield* loadProfiles(TOOL).pipe(Effect.provide(store))
        expect(after.profiles.map((profile) => profile.token.refresh_token).sort()).toEqual([
          "grant-1-refresh",
          "other-refresh"
        ])
      })
    ))

  // A login's granted token failed to save, then another login refreshed often enough to fill the table
  // of remembered rotations. The saved rotations go first, so the unsaved one is still there when the
  // first login is used again: it refreshes from its granted token and never sends the spent one.
  it.live("keeps an unsaved rotation while another login rotates many times", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const failNext = yield* Ref.make(false)
        const store = memoryStore(() => Effect.void, failNextProfilesWrite(failNext))
        yield* seedMemory(store, otherAccount)
        yield* seedMemory(store, expiredToken) // account-1 active
        const release = yield* Deferred.make<void>()
        yield* Deferred.succeed(release, undefined)
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        // Zero-second grants, so every call refreshes and is remembered
        const auth = yield* memoryAuth(
          store,
          sequencedClient(yield* Deferred.make<void>(), release, yield* Ref.make(0), {
            expiresIn: 0,
            sent,
            rejectSpent: true
          })
        )

        yield* Ref.set(failNext, true)
        expect((yield* auth.getAccessToken().pipe(Effect.exit))._tag).toBe("Failure")
        yield* auth.switchProfile("account-2")
        // As many as the table keeps, so one more rotation must leave it
        for (let rotation = 0; rotation < 32; rotation++) yield* auth.getAccessToken()
        yield* auth.switchProfile("account-1")
        const back = yield* auth.getAccessToken()

        expect(Redacted.value(back)).toBe("grant-34-access")
        expect((yield* Ref.get(sent)).filter((token) => token === "rotating-refresh")).toHaveLength(1)
        expect((yield* loadActiveProfileToken(TOOL).pipe(Effect.provide(store)))?.refresh_token).toBe(
          "grant-34-refresh"
        )
      })
    ))

  // A caller paused holding X while this instance rotates the login X to S (saved) and S to T (save
  // failed). The caller then finds T but cannot save it, since the store holds S, not X. T is still only in
  // memory, so it must stay through another login's rotations and be saved when the login is used again.
  it.live("keeps a rotation a delayed caller could not save while another login rotates many times", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const failNext = yield* Ref.make(false)
        const { pauseNextRead, store } = yield* pausingStoreWith(failNextProfilesWrite(failNext))
        yield* seedMemory(store, otherAccount)
        yield* seedMemory(store, expiredToken) // account-1 active
        const release = yield* Deferred.make<void>()
        yield* Deferred.succeed(release, undefined)
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        // Four minutes, inside the five-minute buffer, so every call refreshes the token it reads from disk
        const auth = yield* memoryAuth(
          store,
          sequencedClient(yield* Deferred.make<void>(), release, yield* Ref.make(0), {
            expiresIn: 240,
            sent,
            rejectSpent: true
          })
        )

        const heldRead = yield* pauseNextRead
        const held = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
        yield* heldRead.reached // holds X
        expect(Redacted.value(yield* auth.getAccessToken())).toBe("grant-1-access") // X to S, saved
        yield* Ref.set(failNext, true)
        expect((yield* auth.getAccessToken().pipe(Effect.exit))._tag).toBe("Failure") // S to T, unsaved
        yield* heldRead.resume
        expect(Redacted.value(yield* Fiber.join(held))).toBe("grant-2-access")
        yield* auth.switchProfile("account-2")
        for (let rotation = 0; rotation < 32; rotation++) yield* auth.getAccessToken()
        yield* auth.switchProfile("account-1")
        const back = yield* auth.getAccessToken()

        expect(Redacted.value(back)).toBe("grant-2-access")
        expect((yield* Ref.get(sent)).filter((token) => token === "grant-1-refresh")).toHaveLength(1)
        expect((yield* loadActiveProfileToken(TOOL).pipe(Effect.provide(store)))?.refresh_token).toBe(
          "grant-2-refresh"
        )
      })
    ))

  // A login's granted token failed to reach `profiles.json`. Another login then rotates as often as the
  // table keeps, each time storing its token in `profiles.json` while the legacy `auth.json` mirror fails.
  // Those rotations are stored, so they leave the table before the first login's unsaved one.
  it.live("keeps an unsaved rotation while another login's rotations fail only their legacy mirror", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const failNext = yield* Ref.make(false)
        const failMirror = yield* Ref.make(false)
        const failProfiles = failNextProfilesWrite(failNext)
        const store = memoryStore(() => Effect.void, (path) =>
          failProfiles(path).pipe(
            Effect.andThen(Ref.get(failMirror)),
            Effect.flatMap((fail) =>
              fail && isAuthMirror(path)
                ? Effect.fail(
                  new PlatformError(
                    new SystemError({ _tag: "Unknown", module: "FileSystem", method: "writeFileString" })
                  )
                )
                : Effect.void
            )
          ))
        yield* seedMemory(store, otherAccount)
        yield* seedMemory(store, expiredToken) // account-1 active
        const release = yield* Deferred.make<void>()
        yield* Deferred.succeed(release, undefined)
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        // Zero-second grants, so every call refreshes and is remembered
        const auth = yield* memoryAuth(
          store,
          sequencedClient(yield* Deferred.make<void>(), release, yield* Ref.make(0), {
            expiresIn: 0,
            sent,
            rejectSpent: true
          })
        )

        yield* Ref.set(failNext, true)
        expect((yield* auth.getAccessToken().pipe(Effect.exit))._tag).toBe("Failure")
        yield* auth.switchProfile("account-2")
        yield* Ref.set(failMirror, true)
        for (let rotation = 0; rotation < 32; rotation++) {
          expect((yield* auth.getAccessToken().pipe(Effect.exit))._tag).toBe("Failure")
        }
        yield* Ref.set(failMirror, false)
        yield* auth.switchProfile("account-1")
        const back = yield* auth.getAccessToken()

        expect(Redacted.value(back)).toBe("grant-34-access")
        expect((yield* Ref.get(sent)).filter((token) => token === "rotating-refresh")).toHaveLength(1)
        expect((yield* loadActiveProfileToken(TOOL).pipe(Effect.provide(store)))?.refresh_token).toBe(
          "grant-34-refresh"
        )
      })
    ))

  // A login's granted token failed to reach `profiles.json`. Another login then rotates as often as the
  // table keeps: each grant's first save fails, and the retry that stores it is interrupted once its
  // profiles write has started. That write still lands, so those rotations count as saved and leave the
  // table before the first login's unsaved one.
  it.live("keeps an unsaved rotation while another login's stored retries are interrupted", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const failNext = yield* Ref.make(false)
        const failProfiles = failNextProfilesWrite(failNext)
        const gate = yield* Ref.make<
          Option.Option<{ readonly landing: Deferred.Deferred<void>; readonly release: Deferred.Deferred<void> }>
        >(Option.none())
        const store = memoryStore(() => Effect.void, (path) =>
          failProfiles(path).pipe(
            Effect.andThen(isProfilesWrite(path) ? Ref.getAndSet(gate, Option.none()) : Effect.succeed(Option.none())),
            Effect.flatMap(Option.match({
              onNone: () => Effect.void,
              onSome: ({ landing, release }) =>
                Deferred.succeed(landing, undefined).pipe(Effect.andThen(Deferred.await(release)))
            }))
          ))
        const stored = loadActiveProfileToken(TOOL).pipe(Effect.provide(store))
        yield* seedMemory(store, otherAccount)
        yield* seedMemory(store, expiredToken) // account-1 active
        const release = yield* Deferred.make<void>()
        yield* Deferred.succeed(release, undefined)
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        // Zero-second grants, so every call refreshes and is remembered
        const auth = yield* memoryAuth(
          store,
          sequencedClient(yield* Deferred.make<void>(), release, yield* Ref.make(0), {
            expiresIn: 0,
            sent,
            rejectSpent: true
          })
        )

        yield* Ref.set(failNext, true)
        expect((yield* auth.getAccessToken().pipe(Effect.exit))._tag).toBe("Failure")
        yield* auth.switchProfile("account-2")
        for (let rotation = 0; rotation < 32; rotation++) {
          yield* Ref.set(failNext, true)
          expect((yield* auth.getAccessToken().pipe(Effect.exit))._tag).toBe("Failure")
          const landing = yield* Deferred.make<void>()
          const resume = yield* Deferred.make<void>()
          yield* Ref.set(gate, Option.some({ landing, release: resume }))
          const retry = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
          yield* Deferred.await(landing)
          const interrupting = yield* Fiber.interrupt(retry).pipe(Effect.forkChild({ startImmediately: true }))
          yield* Deferred.succeed(resume, undefined)
          yield* Fiber.join(interrupting)
          expect((yield* stored)?.refresh_token).toBe(`grant-${rotation + 2}-refresh`)
        }
        yield* auth.switchProfile("account-1")
        const back = yield* auth.getAccessToken()

        expect(Redacted.value(back)).toBe("grant-34-access")
        expect((yield* Ref.get(sent)).filter((token) => token === "rotating-refresh")).toHaveLength(1)
        expect((yield* stored)?.refresh_token).toBe("grant-34-refresh")
      })
    ))

  // The refresh is rate-limited and the stored logins cannot be read when it looks for another process's
  // rotation. The caller gets the rate limit, which says why the refresh failed, not the read error.
  it.live("returns the refresh's own error when the store cannot be read afterwards", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const requested = yield* Ref.make(false)
        const store = memoryStore((path) =>
          Ref.get(requested).pipe(
            Effect.flatMap((failRead) =>
              failRead && isProfilesFile(path)
                ? Effect.fail(
                  new PlatformError(
                    new SystemError({ _tag: "Unknown", module: "FileSystem", method: "readFileString" })
                  )
                )
                : Effect.void
            )
          )
        )
        yield* seedMemory(store, expiredToken)
        const client = Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make((request) =>
            Ref.set(requested, true).pipe(
              Effect.as(HttpClientResponse.fromWeb(request, new Response("Too Many Requests", { status: 429 })))
            )
          )
        )
        const auth = yield* memoryAuth(store, client)

        const error = yield* auth.getAccessToken().pipe(Effect.flip)

        expect(error).toMatchObject({ _tag: "OAuthError", status: 429 })
      })
    ))

  // Another process loses the grant race: Atlassian rejects its spent refresh token while this one's grant
  // is still in flight. The loser asks for a login and leaves the profile, so the winner's token, granted
  // after the rejection, still lands in it.
  it.live("keeps the winner's grant when another process's refresh is rejected first", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const store = memoryStore()
        yield* seedMemory(store, expiredToken)
        const issued = yield* Deferred.make<void>()
        const release = yield* Deferred.make<void>()
        const winner = yield* memoryAuth(store, sequencedClient(issued, release, yield* Ref.make(0)))
        const loser = yield* memoryAuth(store, rejectingClient)

        const winning = yield* winner.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
        yield* Deferred.await(issued)
        const lost = yield* loser.getAccessToken().pipe(Effect.flip)
        const afterLoss = yield* loadActiveProfileToken(TOOL).pipe(Effect.provide(store))
        yield* Deferred.succeed(release, undefined)

        expect(lost._tag).toBe("LoginExpiredError")
        expect(afterLoss?.refresh_token).toBe("rotating-refresh")
        expect(Redacted.value(yield* Fiber.join(winning))).toBe("grant-1-access")
        const after = yield* loadActiveProfileToken(TOOL).pipe(Effect.provide(store))
        expect(after?.refresh_token).toBe("grant-1-refresh")
      })
    ))

  // A caller finds no rotation and claims the refresh only after another caller's refresh released it:
  // that refresh was granted, already expired (a zero-second grant), and failed to save, so the store
  // still holds the spent token. Inside the claim the caller must save that grant and refresh from it,
  // never send the spent token, which Atlassian rejects. The late caller's clock holds it on its first
  // read, after the rotation lookup and before the claim, until the first refresh has released the lock.
  it.live("refreshes from a rotation that expired unsaved before the claim", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const failNext = yield* Ref.make(false)
        const store = memoryStore(() => Effect.void, failNextProfilesWrite(failNext))
        yield* seedMemory(store, expiredToken)
        const issued = yield* Deferred.make<void>()
        const release = yield* Deferred.make<void>()
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        const auth = yield* memoryAuth(
          store,
          sequencedClient(issued, release, yield* Ref.make(0), { expiresIn: 0, sent, rejectSpent: true })
        )
        const { clock, reached, resume } = yield* holdingClock

        const first = yield* auth.getAccessToken().pipe(Effect.exit, Effect.forkChild({ startImmediately: true }))
        yield* Deferred.await(issued)
        yield* Ref.set(failNext, true)
        const late = yield* auth
          .getAccessToken()
          .pipe(Effect.provideService(Clock.Clock, clock), Effect.forkChild({ startImmediately: true }))
        yield* Deferred.await(reached)
        yield* Deferred.succeed(release, undefined)
        const firstExit = yield* Fiber.join(first)
        yield* Deferred.succeed(resume, undefined)

        expect(Exit.isFailure(firstExit)).toBe(true)
        expect(Redacted.value(yield* Fiber.join(late))).toBe("grant-2-access")
        expect(yield* Ref.get(sent)).toEqual(["rotating-refresh", "grant-1-refresh"])
      })
    ))

  // A caller paused holding a login stored without an account while two refreshes rotate it, X to S to T.
  // The store cannot match that login, so only the chain this instance remembers leads the caller to T.
  it.live("takes the newest token for a credential read two refreshes ago", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const { pauseNextRead, store } = yield* pausingStore
        yield* seedMemory(store, expiredWithoutUser)
        const release = yield* Deferred.make<void>()
        yield* Deferred.succeed(release, undefined)
        const sent = yield* Ref.make<ReadonlyArray<string>>([])
        // Four minutes, inside the five-minute buffer, so the second caller refreshes S again from disk
        const auth = yield* memoryAuth(
          store,
          sequencedClient(yield* Deferred.make<void>(), release, yield* Ref.make(0), { expiresIn: 240, sent })
        )

        const heldRead = yield* pauseNextRead
        const held = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
        yield* heldRead.reached // holds X
        expect(Redacted.value(yield* auth.getAccessToken())).toBe("grant-1-access") // X to S
        expect(Redacted.value(yield* auth.getAccessToken())).toBe("grant-2-access") // S to T
        yield* heldRead.resume

        expect(Redacted.value(yield* Fiber.join(held))).toBe("grant-2-access")
        expect(yield* Ref.get(sent)).toEqual(["rotating-refresh", "grant-1-refresh"])
      })
    ))

  // A profile switch that finishes while a refresh's grant is in flight stays: the refresh saves its
  // token into its own profile and does not make that profile active again.
  it.live("keeps a profile switch made while the grant is in flight", () =>
    withMemoryHome(
      Effect.gen(function*() {
        const store = memoryStore()
        yield* seedMemory(store, otherAccount)
        yield* seedMemory(store, expiredToken) // account-1 active
        const issued = yield* Deferred.make<void>()
        const release = yield* Deferred.make<void>()
        const auth = yield* memoryAuth(store, sequencedClient(issued, release, yield* Ref.make(0)))

        const refreshing = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
        yield* Deferred.await(issued)
        yield* auth.switchProfile("account-2")
        yield* Deferred.succeed(release, undefined)

        expect(Redacted.value(yield* Fiber.join(refreshing))).toBe("grant-1-access")
        const activeToken = yield* loadActiveProfileToken(TOOL).pipe(Effect.provide(store))
        expect(activeToken?.user?.account_id).toBe("account-2")
        const after = yield* loadProfiles(TOOL).pipe(Effect.provide(store))
        expect(after.profiles.map((profile) => profile.token.refresh_token).sort()).toEqual([
          "grant-1-refresh",
          "other-refresh"
        ])
      })
    ))

  // A refresh stores its token only over the profile still holding the refresh token it spent: a
  // re-login or a removal that lands while the grant is in flight is the newer word on that login.
  it.live.each([
    {
      name: "a re-login",
      act: (store: MemoryStore) => saveProfileToken(TOOL, reloggedToken).pipe(Effect.provide(store)),
      stored: ["relogin-refresh"]
    },
    {
      name: "a removal",
      act: (store: MemoryStore) => saveProfiles(TOOL, { profiles: [] }).pipe(Effect.provide(store)),
      stored: []
    }
  ])("keeps $name that lands while the grant is in flight", ({ act, stored }) =>
    withMemoryHome(
      Effect.gen(function*() {
        const store = memoryStore()
        yield* seedMemory(store, expiredToken)
        const issued = yield* Deferred.make<void>()
        const release = yield* Deferred.make<void>()
        const count = yield* Ref.make(0)
        const auth = yield* memoryAuth(store, sequencedClient(issued, release, count))

        const refreshing = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
        yield* Deferred.await(issued)
        yield* act(store)
        yield* Deferred.succeed(release, undefined)

        // The caller still gets the token it was granted, but the store keeps the newer state
        expect(Redacted.value(yield* Fiber.join(refreshing))).toBe("grant-1-access")
        const after = yield* loadProfiles(TOOL).pipe(Effect.provide(store))
        expect(after.profiles.map((profile) => profile.token.refresh_token)).toEqual(stored)
      })
    ))

  // Switching or removing a profile also loads and saves the whole store, so it takes the same permit
  // as the refresh's save. The refresh's store read waits for a second read; without the permit the
  // profile command reads the same old store and one of the two writes is lost. With it the command
  // waits, the pairing gives up after 200ms, and the writes go one after the other.
  it.live.each([
    {
      name: "a profile switch",
      act: (auth: Effect.Success<ReturnType<typeof memoryAuth>>) => auth.switchProfile("account-2"),
      active: "account-2",
      stored: ["grant-1-refresh", "other-refresh"]
    },
    {
      name: "a profile removal",
      act: (auth: Effect.Success<ReturnType<typeof memoryAuth>>) => auth.removeProfile("account-2"),
      active: "account-1",
      stored: ["grant-1-refresh"]
    }
  ])("keeps the rotation and $name that overlap its save", ({ act, active, stored }) =>
    withMemoryHome(
      Effect.gen(function*() {
        const armed = yield* Ref.make(false)
        const reads = yield* Ref.make(0)
        const firstRead = yield* Deferred.make<void>()
        const paired = yield* Deferred.make<void>()
        const store = memoryStore((path) =>
          Effect.gen(function*() {
            if (!isProfilesFile(path) || !(yield* Ref.get(armed))) return
            const n = yield* Ref.updateAndGet(reads, (c) => c + 1)
            if (n === 1) {
              yield* Deferred.succeed(firstRead, undefined)
              yield* Deferred.await(paired).pipe(Effect.timeoutOption("200 millis"))
            } else yield* Deferred.succeed(paired, undefined)
          })
        )
        yield* seedMemory(store, otherAccount)
        yield* seedMemory(store, expiredToken) // account-1 active
        const issued = yield* Deferred.make<void>()
        const release = yield* Deferred.make<void>()
        const count = yield* Ref.make(0)
        const auth = yield* memoryAuth(store, sequencedClient(issued, release, count))

        const refreshing = yield* auth.getAccessToken().pipe(Effect.forkChild({ startImmediately: true }))
        yield* Deferred.await(issued)
        yield* Ref.set(armed, true) // the next profiles read is the refresh's save
        yield* Deferred.succeed(release, undefined)
        yield* Deferred.await(firstRead)
        const command = yield* act(auth).pipe(Effect.forkChild({ startImmediately: true }))

        expect(Redacted.value(yield* Fiber.join(refreshing))).toBe("grant-1-access")
        yield* Fiber.join(command)
        const after = yield* loadProfiles(TOOL).pipe(Effect.provide(store))
        const activeToken = yield* loadActiveProfileToken(TOOL).pipe(Effect.provide(store))
        expect(activeToken?.user?.account_id).toBe(active)
        expect(after.profiles.map((profile) => profile.token.refresh_token).sort()).toEqual(stored)
      })
    ))

  // Deleting the profile could drop a token another process is about to save into it; logging in again
  // replaces it, and `isLoggedIn` keeps reporting a stored token until then.
  it.effect("keeps the stored credential when the provider rejects it", () =>
    withHome(
      Effect.gen(function*() {
        yield* seedExpiredToken

        const error = yield* getAccessTokenWith(rejectingClient).pipe(Effect.flip)

        expect(error._tag).toBe("LoginExpiredError")
        const after = yield* storedToken
        expect(after?.refresh_token).toBe("rotating-refresh")
      })
    ))

  it.effect("names the CLI's own login command when the token is spent", () =>
    withHome(
      Effect.gen(function*() {
        yield* seedExpiredToken

        const error = yield* getAccessTokenWith(rejectingClient).pipe(Effect.flip)

        expect(error).toMatchObject({
          _tag: "LoginExpiredError",
          profile: "Test User (test@example.com) @ example.atlassian.net",
          loginCommand: "test auth login",
          cause: { _tag: "OAuthError", step: "refresh", status: 400, errorCode: "invalid_grant" }
        })
        expect(error.message).toBe(
          "The login for Test User (test@example.com) @ example.atlassian.net has expired. Run 'test auth login' to log in again."
        )
      })
    ))

  it.effect("fails with the CLI's own error when nobody is logged in", () =>
    withHome(
      Effect.gen(function*() {
        const error = yield* getAccessTokenWith(rejectingClient).pipe(Effect.flip)
        expect(error._tag).toBe("TestAuthMissing")
      })
    ))
})
