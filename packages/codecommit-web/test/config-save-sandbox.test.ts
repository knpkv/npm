import { describe, expect, it } from "@effect/vitest"
import { ConfigService, PRService } from "@knpkv/codecommit-core"
import type { Domain } from "@knpkv/codecommit-core"
import { Effect, FileSystem, Layer, Path, Ref, Schema, Struct, SubscriptionRef } from "effect"
import { Etag, HttpPlatform, HttpRouter } from "effect/http"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { ConfigGroup, OwnerSessionAuth } from "../src/server/Api.js"
import { ConfigLive } from "../src/server/handlers/config-live.js"

// Only the config group, under the same API id so ConfigLive serves it. Requests go in as raw JSON,
// so the server's own decoding is what is tested, not the typed client's encoding.
class ConfigOnlyApi extends HttpApi.make("CodeCommitApi").add(ConfigGroup).middleware(OwnerSessionAuth) {}

const storedConfig = Schema.decodeSync(ConfigService.TuiConfig)({ accounts: [] })

// The save body as sent over the wire. "NaN" is how JSON carries a number that is not finite.
interface SaveFields {
  readonly refreshIntervalSeconds?: number | "NaN"
  readonly sandbox?: ConfigService.SandboxConfig | Omit<ConfigService.SandboxConfig, "env">
}

const serveConfig = Effect.fn("serveConfig")(function*() {
  const saved = yield* Ref.make<ReadonlyArray<ConfigService.TuiConfig>>([])
  const state = yield* SubscriptionRef.make<Domain.AppState>({ accounts: [], pullRequests: [], status: "idle" })
  const services = Layer.mergeAll(
    Layer.mock(ConfigService.ConfigService, {
      load: Effect.succeed(storedConfig),
      save: (config) => Ref.update(saved, (configs) => [...configs, config])
    }),
    Layer.mock(PRService.PRService, { refresh: Effect.void, state })
  )
  const web = HttpRouter.toWebHandler(
    HttpApiBuilder.layer(ConfigOnlyApi).pipe(
      Layer.provide(ConfigLive.pipe(HttpRouter.provideRequest(Layer.mergeAll(Path.layer, FileSystem.layerNoop({}))))),
      Layer.provide(services),
      Layer.provide(Layer.succeed(OwnerSessionAuth, { ownerCookie: (httpEffect) => httpEffect })),
      Layer.provide(Layer.mergeAll(Etag.layerWeak, HttpPlatform.layer, Path.layer)),
      Layer.provide(FileSystem.layerNoop({}))
    ),
    { disableLogger: true }
  )
  yield* Effect.addFinalizer(() => Effect.promise(() => web.dispose()))
  const save = (fields: SaveFields) =>
    Effect.promise(async () => {
      const body = JSON.stringify({
        accounts: [],
        autoDetect: storedConfig.autoDetect,
        autoRefresh: storedConfig.autoRefresh,
        refreshIntervalSeconds: storedConfig.refreshIntervalSeconds,
        ...fields
      })
      const response = await web.handler(
        new Request("http://127.0.0.1/api/config/save", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body
        })
      )
      return response.status
    })
  return { save, saved }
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
