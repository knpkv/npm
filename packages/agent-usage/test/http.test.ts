import { NodeCrypto, NodeHttpClient, NodeHttpServer, NodeServices } from "@effect/platform-node"
import { SqliteClient } from "@effect/sql-sqlite-node"
import { describe, expect, it } from "@effect/vitest"
import * as OwnerSession from "@knpkv/browser-pairing/owner-session"
import { Effect, Layer, Queue, SubscriptionRef } from "effect"
import { Etag, HttpClient, HttpPlatform, HttpRouter, HttpServer } from "effect/http"
import { createServer, request } from "node:http"
import type { Socket } from "node:net"
import { UsageStore } from "../src/core/Store.js"
import { application } from "../src/server/HttpApplication.js"
import { makeOwnerSession } from "../src/server/OwnerSession.js"
import { RuntimeState } from "../src/server/Runtime.js"
import { cookieOf } from "./ownerSessionFixture.js"

const secrets = makeOwnerSession("http://127.0.0.1:3112")

const TestApp = Layer.unwrap(Effect.map(secrets, (security) =>
  HttpRouter.serve(application).pipe(
    Layer.provide(UsageStore.layer.pipe(Layer.provide(SqliteClient.layer({ filename: ":memory:" })))),
    Layer.provideMerge(RuntimeState.layer("host-a")),
    Layer.provide(Etag.layer),
    Layer.provide(HttpPlatform.layer),
    Layer.provideMerge(Layer.succeed(OwnerSession.OwnerSession, security))
  ))).pipe(
    Layer.provideMerge(HttpServer.layerTestClient),
    Layer.provide(NodeHttpClient.layerNodeHttp),
    Layer.provideMerge(NodeHttpServer.layer(createServer, { host: "127.0.0.1", port: 0 })),
    Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer))
  )

/**
 * Opens `/api/live` with a cookie, which a WebSocket client cannot set, and yields each text frame
 * the server sends. Server frames are unmasked and these are short, so the parse stays small.
 */
const openLive = (port: number, cookie: string) =>
  Effect.gen(function*() {
    const messages = yield* Queue.unbounded<string>()
    const opened = yield* Effect.acquireRelease(
      Effect.callback<{ readonly socket: Socket; readonly head: Buffer }>((resume) => {
        const handshake = request({
          host: "127.0.0.1",
          port,
          path: "/api/live",
          headers: {
            connection: "Upgrade",
            upgrade: "websocket",
            "sec-websocket-version": "13",
            "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==",
            cookie
          }
        })
        // Bytes that arrived with the handshake (often the first frame) come as `head`.
        handshake.on("upgrade", (_response, upgraded, head) => resume(Effect.succeed({ socket: upgraded, head })))
        handshake.on("response", (response) => resume(Effect.die(`refused with ${response.statusCode}`)))
        handshake.end()
      }),
      (upgraded) => Effect.sync(() => upgraded.socket.destroy())
    )
    let buffered = Buffer.alloc(0)
    const receive = (chunk: Buffer) => {
      buffered = Buffer.concat([buffered, chunk])
      while (buffered.length >= 2 && (buffered[1] ?? 0) < 126 && buffered.length >= 2 + (buffered[1] ?? 0)) {
        const length = buffered[1] ?? 0
        if (((buffered[0] ?? 0) & 0x0f) === 1) Queue.offerUnsafe(messages, buffered.subarray(2, 2 + length).toString())
        buffered = buffered.subarray(2 + length)
      }
    }
    receive(opened.head)
    opened.socket.on("data", receive)
    return messages
  })

const usagePath = (timeZone: string) =>
  `/api/usage?from=${Date.parse("2026-09-01T00:00:00Z")}&to=${Date.parse("2026-09-08T00:00:00Z")}&timeZone=${
    encodeURIComponent(timeZone)
  }&bucket=day&agent=all`

describe("HTTP boundary", () => {
  it.layer(TestApp)((it) => {
    it.effect("refuses usage without the owner session cookie", () =>
      Effect.gen(function*() {
        const client = yield* HttpClient.HttpClient
        const response = yield* client.get(usagePath("UTC"))
        expect(response.status).toBe(401)
      }))

    it.effect("serves an empty week to the owner, one period per local day", () =>
      Effect.gen(function*() {
        const client = yield* HttpClient.HttpClient
        const security = yield* OwnerSession.OwnerSession
        const response = yield* client.get(usagePath("Europe/Berlin"), {
          headers: { cookie: cookieOf(security) }
        })
        expect(response.status).toBe(200)
        const body = yield* response.json
        expect(body).toMatchObject({ bookings: [], cells: [], unpriced: { tokens: 0, models: [] }, ignoredKeys: [] })
        expect(body).toHaveProperty("periods.length", 8)
      }))

    it.effect("rejects an unknown time zone as a typed API error", () =>
      Effect.gen(function*() {
        const client = yield* HttpClient.HttpClient
        const security = yield* OwnerSession.OwnerSession
        const response = yield* client.get(usagePath("Mars/Olympus"), {
          headers: { cookie: cookieOf(security) }
        })
        expect(response.status).toBe(400)
        expect(yield* response.json).toMatchObject({ _tag: "ApiError" })
      }))

    it.effect("marks every API response private and uncacheable, refusals included", () =>
      Effect.gen(function*() {
        const client = yield* HttpClient.HttpClient
        const security = yield* OwnerSession.OwnerSession
        const refused = yield* client.get("/api/status")
        expect(refused.status).toBe(401)
        expect(refused.headers["cache-control"]).toBe("private, no-store")
        const served = yield* client.get("/api/status", {
          headers: { cookie: cookieOf(security) }
        })
        expect(served.status).toBe(200)
        expect(served.headers["cache-control"]).toBe("private, no-store")
      }))

    it.effect("answers a path whose percent-encoding does not decode without a server error", () =>
      Effect.gen(function*() {
        const client = yield* HttpClient.HttpClient
        for (const path of ["/%E0%A4%A", "/assets/%ZZ.js", "/%"]) {
          const response = yield* client.get(path)
          expect([400, 404]).toContain(response.status)
        }
      }))

    it.effect("guards the sessions read like every other: no cookie, a foreign site, or an empty range", () =>
      Effect.gen(function*() {
        const client = yield* HttpClient.HttpClient
        const security = yield* OwnerSession.OwnerSession
        const path = "/api/sessions?from=1000&to=2000&booking=ticket%3ARLY-142&agent=all"
        expect((yield* client.get(path)).status).toBe(401)
        const foreign = yield* client.get(path, {
          headers: { cookie: cookieOf(security), "sec-fetch-site": "cross-site" }
        })
        expect(foreign.status).toBe(403)
        const empty = yield* client.get("/api/sessions?from=2000&to=2000&booking=ticket%3ARLY-142&agent=all", {
          headers: { cookie: cookieOf(security) }
        })
        expect(empty.status).toBe(400)
        const served = yield* client.get(path, { headers: { cookie: cookieOf(security) } })
        expect(served.status).toBe(200)
        expect(yield* served.json).toEqual({ booking: "ticket:RLY-142", sessions: [], omitted: 0 })
      }))

    it.effect("refuses a browser read started by another site", () =>
      Effect.gen(function*() {
        const client = yield* HttpClient.HttpClient
        const security = yield* OwnerSession.OwnerSession
        const response = yield* client.get("/api/status", {
          headers: {
            cookie: cookieOf(security),
            "sec-fetch-site": "cross-site"
          }
        })
        expect(response.status).toBe(403)
      }))
  })
})

describe("live updates socket", () => {
  it.layer(TestApp)((it) => {
    it.effect("refuses an upgrade without the owner session, and one from another origin", () =>
      Effect.gen(function*() {
        const client = yield* HttpClient.HttpClient
        const security = yield* OwnerSession.OwnerSession
        const upgrade = {
          connection: "Upgrade",
          upgrade: "websocket",
          "sec-websocket-version": "13",
          "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ=="
        }
        expect((yield* client.get("/api/live", { headers: upgrade })).status).toBe(401)
        const foreign = yield* client.get("/api/live", {
          headers: {
            ...upgrade,
            cookie: cookieOf(security),
            origin: "http://evil.example"
          }
        })
        expect(foreign.status).toBe(403)
      }))

    it.effect("tells the owner the current versions, then each change", () =>
      Effect.gen(function*() {
        const security = yield* OwnerSession.OwnerSession
        const server = yield* HttpServer.HttpServer
        const state = yield* RuntimeState
        const port = server.address._tag === "UnixPathAddress" ? 0 : server.address.port
        const messages = yield* openLive(port, cookieOf(security))
        expect(JSON.parse(yield* Queue.take(messages))).toEqual({ usage: 0, limits: 0, status: 0 })
        yield* SubscriptionRef.update(state.versions, (versions) => ({ ...versions, limits: versions.limits + 1 }))
        expect(JSON.parse(yield* Queue.take(messages))).toEqual({ usage: 0, limits: 1, status: 0 })
      }))
  })
})
