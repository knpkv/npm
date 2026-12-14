import { describe, expect, it } from "@effect/vitest"
import { ConfigService, PermissionService, PRService } from "@knpkv/codecommit-core"
import type { Domain } from "@knpkv/codecommit-core"
import { PermissionGateLiveTag } from "@knpkv/codecommit-core/PermissionService/PermissionGateLive.js"
import { Effect, FileSystem, Layer, Path, Schema, SubscriptionRef } from "effect"
import { Etag, HttpPlatform, HttpRouter } from "effect/http"
import { HttpApiTest } from "effect/http-api"
import { CodeCommitApi, OwnerSessionAuth } from "../src/server/Api.js"
import { ConfigLive, ConfigPayloadErrorsLive } from "../src/server/handlers/config-live.js"
import { PermissionsLive } from "../src/server/handlers/permissions-live.js"

const transport = Layer.mergeAll(
  Path.layer,
  Etag.layerWeak,
  HttpPlatform.layer,
  Layer.succeed(OwnerSessionAuth, { ownerCookie: (httpEffect) => httpEffect }),
  ConfigPayloadErrorsLive
).pipe(Layer.provideMerge(FileSystem.layerNoop({})))

const savedOperation: PermissionService.OperationName = "getPullRequest"

// The service answers with states the handler cannot guess, so a handler that restates core's default
// (or reads the saved map itself) shows up as a mismatch.
const permissionFixture = Layer.mergeAll(
  Layer.mock(PermissionService.PermissionService, {
    check: (operation) => Effect.succeed(operation === savedOperation ? "deny" : "always_allow"),
    getAll: () => Effect.succeed({ [savedOperation]: "deny" })
  }),
  Layer.mock(PermissionGateLiveTag, {})
)

describe("permissions list", () => {
  it.layer(PermissionsLive.pipe(Layer.provideMerge(permissionFixture), Layer.provideMerge(transport)))(
    "takes each state from the permission service",
    (it) => {
      it.effect("lists every operation with the state `check` returns", () =>
        Effect.gen(function*() {
          const client = yield* HttpApiTest.groups(CodeCommitApi, ["permissions"])
          const listed = yield* client.permissions.list()
          expect(listed.map((entry) => entry.operation)).toEqual(
            PermissionService.allOperations().map(([operation]) => operation)
          )
          for (const entry of listed) {
            expect(entry.state).toBe(entry.operation === savedOperation ? "deny" : "always_allow")
          }
        }))
    }
  )
})

const unreadableConfigFixture = Layer.unwrap(
  Effect.gen(function*() {
    const state = yield* SubscriptionRef.make<Domain.AppState>({ accounts: [], pullRequests: [], status: "idle" })
    return Layer.mergeAll(
      Layer.mock(ConfigService.ConfigService, { load: Effect.fail("unreadable") }),
      Layer.mock(PRService.PRService, { state })
    )
  })
)

describe("config list", () => {
  it.layer(ConfigLive.pipe(
    // Other config endpoints read files per request; this test never reaches them.
    HttpRouter.provideRequest(Layer.mergeAll(Path.layer, FileSystem.layerNoop({}))),
    Layer.provideMerge(unreadableConfigFixture),
    Layer.provideMerge(transport)
  ))(
    "with an unreadable config",
    (it) => {
      it.effect("shows the config schema's own defaults", () =>
        Effect.gen(function*() {
          const client = yield* HttpApiTest.groups(CodeCommitApi, ["config"])
          const listed = yield* client.config.list()
          const defaults = yield* Schema.decodeEffect(ConfigService.TuiConfig)({ accounts: [] })
          expect(listed).toEqual({
            accounts: [],
            autoDetect: defaults.autoDetect,
            autoRefresh: defaults.autoRefresh,
            refreshIntervalSeconds: defaults.refreshIntervalSeconds,
            currentUser: undefined,
            review: defaults.review,
            sandbox: defaults.sandbox
          })
        }))
    }
  )
})
