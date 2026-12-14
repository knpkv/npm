import { describe, expect, it } from "@effect/vitest"
import { ConfigService, PRService } from "@knpkv/codecommit-core"
import type { Domain } from "@knpkv/codecommit-core"
import { Effect, Exit, FileSystem, Layer, Option, Path, Ref, Schema, Struct, SubscriptionRef } from "effect"
import { Etag, HttpClient, HttpClientResponse, HttpPlatform, HttpRouter } from "effect/http"
import { HttpApi, HttpApiBuilder, HttpApiClient, HttpApiMiddleware } from "effect/http-api"
import { ConfigGroup, InvalidSettingsApiError, OwnerSessionAuth } from "../src/server/Api.js"
import { ConfigLive, ConfigPayloadErrorsLive } from "../src/server/handlers/config-live.js"

// Only the config group, under the same API id so ConfigLive serves it. Requests go in as raw JSON,
// so the server's own decoding is what is tested, not the typed client's encoding.
class ConfigOnlyApi extends HttpApi.make("CodeCommitApi").add(ConfigGroup).middleware(OwnerSessionAuth) {}

const storedConfig = Schema.decodeSync(ConfigService.TuiConfig)({ accounts: [] })

// The save body as sent over the wire. "NaN" is how JSON carries a number that is not finite.
interface SaveFields {
  readonly refreshIntervalSeconds?: number | "NaN"
  readonly review?:
    | ConfigService.ReviewConfig
    | {
      readonly defaultProfileId: string
      readonly profiles: ReadonlyArray<Omit<ConfigService.ReviewProfileConfig, "provider">>
    }
  readonly sandbox?: ConfigService.SandboxConfig | Omit<ConfigService.SandboxConfig, "env">
}

const saveBody = (fields: SaveFields): string =>
  JSON.stringify({
    accounts: [],
    autoDetect: storedConfig.autoDetect,
    autoRefresh: storedConfig.autoRefresh,
    refreshIntervalSeconds: storedConfig.refreshIntervalSeconds,
    ...fields
  })

const serveConfig = Effect.fn("serveConfig")(function*(stored: ConfigService.TuiConfig = storedConfig) {
  const saved = yield* Ref.make<ReadonlyArray<ConfigService.TuiConfig>>([])
  const state = yield* SubscriptionRef.make<Domain.AppState>({ accounts: [], pullRequests: [], status: "idle" })
  const services = Layer.mergeAll(
    Layer.mock(ConfigService.ConfigService, {
      load: Effect.succeed(stored),
      save: (config) => Ref.update(saved, (configs) => [...configs, config])
    }),
    Layer.mock(PRService.PRService, { refresh: Effect.void, state })
  )
  const web = HttpRouter.toWebHandler(
    HttpApiBuilder.layer(ConfigOnlyApi).pipe(
      Layer.provide(ConfigLive.pipe(HttpRouter.provideRequest(Layer.mergeAll(Path.layer, FileSystem.layerNoop({}))))),
      Layer.provide(services),
      Layer.provide(Layer.succeed(OwnerSessionAuth, { ownerCookie: (httpEffect) => httpEffect })),
      Layer.provide(ConfigPayloadErrorsLive),
      Layer.provide(Layer.mergeAll(Etag.layerWeak, HttpPlatform.layer, Path.layer)),
      Layer.provide(FileSystem.layerNoop({}))
    ),
    { disableLogger: true }
  )
  yield* Effect.addFinalizer(() => Effect.promise(() => web.dispose()))
  const post = (body: string) =>
    web.handler(
      new Request("http://127.0.0.1/api/config/save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body
      })
    )
  const get = (path: string) => web.handler(new Request(`http://127.0.0.1${path}`))
  const save = (fields: SaveFields) => Effect.promise(async () => (await post(saveBody(fields))).status)
  // The typed client the browser uses, with the body it sends swapped for `body` on the way out.
  const clientSending = (body: string) =>
    HttpApiClient.makeWith(ConfigOnlyApi, {
      baseUrl: "http://127.0.0.1",
      httpClient: HttpClient.make((request) =>
        Effect.promise(() => post(body)).pipe(Effect.map((response) => HttpClientResponse.fromWeb(request, response)))
      )
    })
  return { clientSending, get, post, save, saved }
})

describe("config save", () => {
  // A clone depth core cannot load would leave settings unreadable until a reset, so it is refused up front.
  for (const cloneDepth of [-1, 2.5]) {
    it.effect(`refuses sandbox clone depth ${cloneDepth} and writes nothing`, () =>
      Effect.gen(function*() {
        const { save, saved } = yield* serveConfig()
        const status = yield* save({ sandbox: { ...storedConfig.sandbox, cloneDepth } })
        expect(status).toBe(400)
        expect(yield* Ref.get(saved)).toEqual([])
      }))
  }

  // Core stores every sandbox field; a partial sandbox would be written with a hole.
  it.effect("refuses a sandbox without env and writes nothing", () =>
    Effect.gen(function*() {
      const { save, saved } = yield* serveConfig()
      const status = yield* save({ sandbox: Struct.omit(storedConfig.sandbox, ["env"]) })
      expect(status).toBe(400)
      expect(yield* Ref.get(saved)).toEqual([])
    }))

  // JSON writes NaN as null, which core cannot load back.
  it.effect("refuses a refresh interval that is not finite and writes nothing", () =>
    Effect.gen(function*() {
      const { save, saved } = yield* serveConfig()
      const status = yield* save({ refreshIntervalSeconds: "NaN" })
      expect(status).toBe(400)
      expect(yield* Ref.get(saved)).toEqual([])
    }))

  // Core loads only review profiles with unique ids that include the default one.
  it.effect("refuses review profiles with a repeated id and writes nothing", () =>
    Effect.gen(function*() {
      const { save, saved } = yield* serveConfig()
      const [first] = storedConfig.review.profiles
      if (first === undefined) return yield* Effect.die("core ships no default review profile")
      const status = yield* save({ review: { defaultProfileId: first.id, profiles: [first, first] } })
      expect(status).toBe(400)
      expect(yield* Ref.get(saved)).toEqual([])
    }))

  // Core stores every profile field; the old payload filled a missing provider with a default.
  it.effect("refuses a review profile without a provider and writes nothing", () =>
    Effect.gen(function*() {
      const { save, saved } = yield* serveConfig()
      const [first] = storedConfig.review.profiles
      if (first === undefined) return yield* Effect.die("core ships no default review profile")
      const status = yield* save({
        review: { defaultProfileId: first.id, profiles: [Struct.omit(first, ["provider"])] }
      })
      expect(status).toBe(400)
      expect(yield* Ref.get(saved)).toEqual([])
    }))

  it.effect("saves a valid sandbox as sent", () =>
    Effect.gen(function*() {
      const { save, saved } = yield* serveConfig()
      const sandbox: ConfigService.SandboxConfig = {
        ...storedConfig.sandbox,
        cloneDepth: 1,
        env: { FOO: "bar" },
        volumeMounts: [{ hostPath: "/srv/cache", containerPath: "/home/coder/cache", readonly: true }]
      }
      const status = yield* save({ sandbox })
      expect(status).toBe(200)
      expect((yield* Ref.get(saved)).map((config) => config.sandbox)).toStrictEqual([sandbox])
    }))
})

// The typed client needs the owner session's client side; the browser's passes requests through as well.
const ownerSessionClient = HttpApiMiddleware.layerClient(OwnerSessionAuth, ({ next, request }) => next(request))

describe("config save refusal", () => {
  it.layer(ownerSessionClient)((it) => {
    // The settings views show the failure's message, so it has to arrive typed and name the field.
    it.effect("answers a refused sandbox with InvalidSettingsApiError naming cloneDepth", () =>
      Effect.gen(function*() {
        const { post } = yield* serveConfig()
        const response = yield* Effect.promise(() =>
          post(saveBody({ sandbox: { ...storedConfig.sandbox, cloneDepth: -1 } }))
        )
        const body = yield* Effect.promise(() => response.json())
        const error = yield* Schema.decodeUnknownEffect(InvalidSettingsApiError)(body)
        expect(response.status).toBe(400)
        expect(error.message).toContain("cloneDepth")
      }))

    it.effect("reaches the typed client as InvalidSettingsApiError, not a defect", () =>
      Effect.gen(function*() {
        const { clientSending, saved } = yield* serveConfig()
        const client = yield* clientSending(saveBody({ sandbox: { ...storedConfig.sandbox, cloneDepth: -1 } }))
        const exit = yield* Effect.exit(client.config.save({
          payload: {
            accounts: [],
            autoDetect: storedConfig.autoDetect,
            autoRefresh: storedConfig.autoRefresh,
            refreshIntervalSeconds: storedConfig.refreshIntervalSeconds,
            sandbox: storedConfig.sandbox
          }
        }))
        const failure = Exit.findErrorOption(exit)
        expect(Option.map(failure, (error) => error._tag)).toStrictEqual(Option.some("InvalidSettingsApiError"))
        expect(Option.map(failure, (error) => error.message.includes("cloneDepth"))).toStrictEqual(Option.some(true))
        expect(yield* Ref.get(saved)).toEqual([])
      }))

    // Only a refused request body becomes InvalidSettingsApiError; a stored config the response cannot
    // encode is not the caller's input and keeps Effect's own empty 400.
    it.effect("leaves a response that fails to encode as Effect answers it", () =>
      Effect.gen(function*() {
        const { get } = yield* serveConfig({ ...storedConfig, sandbox: { ...storedConfig.sandbox, cloneDepth: -1 } })
        const response = yield* Effect.promise(() => get("/api/config/"))
        expect(response.status).toBe(400)
        expect(yield* Effect.promise(() => response.text())).toBe("")
      }))
  })
})
