import { NodeHttpServer } from "@effect/platform-node"
import * as NodeCrypto from "@effect/platform-node/NodeCrypto"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, describe, it } from "@effect/vitest"
import { Duration, Effect, Fiber, Layer, Result, Schema } from "effect"
import { HttpRouter, HttpServer, HttpServerResponse } from "effect/http"
import { HttpApiError } from "effect/http-api"
import * as TestClock from "effect/testing/TestClock"

import { ApiBindConfiguration } from "../../src/server/api/ApiConfiguration.js"
import { clientRateLimitKey, requestBoundaryLayer } from "../../src/server/api/RequestBoundary.js"
import {
  consumeRequestToken,
  DEFAULT_REQUEST_LIMIT_POLICY,
  RequestLimitPolicy,
  requestRateLimiterLayer,
  withRequestTimeout
} from "../../src/server/api/RequestLimits.js"
import { decodeBindConfig } from "../../src/server/security/BindConfig.js"

const bindLayer = Layer.effect(ApiBindConfiguration, decodeBindConfig({}))
const limitPolicyLayer = Layer.succeed(RequestLimitPolicy, {
  ...DEFAULT_REQUEST_LIMIT_POLICY,
  maximumBodyBytes: 256 * 1024,
  pairing: { limit: 1, window: Duration.minutes(1) },
  read: { limit: 1, window: Duration.minutes(1) },
  "agent-read": { limit: 1, window: Duration.minutes(1) },
  mutation: { limit: 1, window: Duration.minutes(1) },
  synchronization: { limit: 1, window: Duration.minutes(1) },
  agent: { limit: 1, window: Duration.minutes(1) },
  media: { limit: 1, window: Duration.minutes(1) },
  readTimeout: Duration.seconds(5),
  mutationTimeout: Duration.millis(25),
  synchronizationTimeout: Duration.millis(250),
  agentTimeout: Duration.seconds(5)
})

const schemaDefect = (kind: HttpApiError.HttpApiSchemaError["kind"]) =>
  Schema.decodeUnknownEffect(Schema.String)(42).pipe(
    Effect.mapError((cause) => new HttpApiError.HttpApiSchemaError({ cause, kind })),
    Effect.orDie,
    Effect.as(HttpServerResponse.text("unreachable"))
  )

const webHandlerLayer = Layer.mergeAll(
  HttpRouter.add("POST", "/api/v1/session/pair", HttpServerResponse.text("ok")),
  HttpRouter.add("GET", "/api/ping", HttpServerResponse.text("pong")),
  HttpRouter.add("GET", "/api/v1/agent/providers", HttpServerResponse.text("providers")),
  HttpRouter.add(
    "GET",
    "/api/v1/agent/pull-requests/entity/reviews/job/suggestions/suggestion/publication-preview",
    HttpServerResponse.text("preview")
  ),
  HttpRouter.add("POST", "/api/v1/agent/releases/release-1/jobs", HttpServerResponse.text("job")),
  HttpRouter.add("GET", "/api/schema-request", schemaDefect("Payload")),
  HttpRouter.add("POST", "/api/schema-response", schemaDefect("Body")),
  HttpRouter.add(
    "POST",
    "/api/v1/plugins/01890f6f-6d6a-7cc0-98d2-000000000204/sync",
    Effect.sleep(Duration.millis(75)).pipe(Effect.as(HttpServerResponse.jsonUnsafe({ result: "synchronized" })))
  ),
  HttpRouter.add(
    "POST",
    "/api/slow-mutation",
    Effect.sleep(Duration.millis(75)).pipe(Effect.as(HttpServerResponse.text("too late")))
  ),
  HttpRouter.add("GET", "/asset.js", HttpServerResponse.text("asset")),
  requestBoundaryLayer,
  HttpServer.layerServices
).pipe(
  Layer.provide([
    bindLayer,
    limitPolicyLayer,
    requestRateLimiterLayer,
    NodeHttpServer.layerHttpServices,
    NodeServices.layer,
    NodeCrypto.layer
  ])
)

describe("API request boundary", () => {
  it("limits synchronization ingress before an unauthenticated request reaches route authentication", async () => {
    let authenticationAttempts = 0
    const layer = Layer.mergeAll(
      HttpRouter.add(
        "POST",
        "/api/v1/plugins/:connectionId/sync",
        Effect.sync(() => {
          authenticationAttempts++
          return HttpServerResponse.empty({ status: 401 })
        })
      ),
      requestBoundaryLayer,
      HttpServer.layerServices
    ).pipe(
      Layer.provide([
        bindLayer,
        limitPolicyLayer,
        requestRateLimiterLayer,
        NodeHttpServer.layerHttpServices,
        NodeServices.layer,
        NodeCrypto.layer
      ])
    )
    const webHandler = HttpRouter.toWebHandler(layer, { disableLogger: true })
    try {
      const url = "http://127.0.0.1:4173/api/v1/plugins/01890f6f-6d6a-7cc0-98d2-000000000204/sync"
      assert.strictEqual((await webHandler.handler(new Request(url, { method: "POST" }))).status, 401)
      const blocked = await webHandler.handler(new Request(url, { method: "POST" }))
      assert.strictEqual(blocked.status, 429)
      assert.strictEqual(blocked.headers.get("retry-after"), "60")
      assert.strictEqual(authenticationAttempts, 1)
      assert.strictEqual(DEFAULT_REQUEST_LIMIT_POLICY.synchronization.limit, 120)
    } finally {
      await webHandler.dispose()
    }
  })

  it("admits ten connections through synchronization ingress within one minute", async () => {
    const layer = Layer.mergeAll(
      HttpRouter.add("POST", "/api/v1/plugins/:connectionId/sync", HttpServerResponse.text("ok")),
      requestBoundaryLayer,
      HttpServer.layerServices
    ).pipe(Layer.provide([
      bindLayer,
      RequestLimitPolicy.defaultLayer,
      requestRateLimiterLayer,
      NodeHttpServer.layerHttpServices,
      NodeServices.layer,
      NodeCrypto.layer
    ]))
    const webHandler = HttpRouter.toWebHandler(layer, { disableLogger: true })
    try {
      for (let index = 1; index <= 10; index++) {
        const response = await webHandler.handler(
          new Request(
            `http://127.0.0.1:4173/api/v1/plugins/01890f6f-6d6a-7cc0-98d2-${String(index).padStart(12, "0")}/sync`,
            { method: "POST" }
          )
        )
        assert.strictEqual(response.status, 200, `connection ${index} exhausted shared ingress`)
      }
    } finally {
      await webHandler.dispose()
    }
  })

  it.effect("isolates trusted proxied clients while ignoring spoofed forwarding headers", () =>
    Effect.gen(function*() {
      const trustedProxy = "10.0.0.1"
      const firstClient = clientRateLimitKey([trustedProxy], trustedProxy, "192.168.1.10")
      const secondClient = clientRateLimitKey([trustedProxy], trustedProxy, "192.168.1.11")
      const untrustedFirst = clientRateLimitKey([trustedProxy], "203.0.113.9", "192.168.1.10")
      const untrustedSecond = clientRateLimitKey([trustedProxy], "203.0.113.9", "192.168.1.11")

      assert.notStrictEqual(firstClient, secondClient)
      assert.strictEqual(untrustedFirst, untrustedSecond)
      assert.strictEqual(
        clientRateLimitKey([trustedProxy], trustedProxy, "192.168.1.10, 192.168.1.11"),
        `peer:${trustedProxy}`
      )

      yield* consumeRequestToken("read", firstClient)
      const firstExhausted = yield* consumeRequestToken("read", firstClient).pipe(Effect.result)
      assert.isTrue(Result.isFailure(firstExhausted))
      yield* consumeRequestToken("read", secondClient)
    }).pipe(Effect.provide([limitPolicyLayer, requestRateLimiterLayer])))

  it("rejects compressed JSON with typed correlation and global browser headers", async () => {
    const webHandler = HttpRouter.toWebHandler(webHandlerLayer, { disableLogger: true })
    try {
      const response = await webHandler.handler(
        new Request("http://127.0.0.1:4173/api/v1/session/pair", {
          method: "POST",
          headers: {
            "content-encoding": "gzip",
            "content-type": "application/json",
            host: "127.0.0.1:4173",
            origin: "http://127.0.0.1:4173",
            "x-correlation-id": "test-boundary-1"
          },
          body: "{}"
        })
      )
      const responseText = await response.text()
      const body: unknown = responseText === "" ? null : JSON.parse(responseText)

      assert.strictEqual(response.status, 400)
      assert.match(response.headers.get("x-correlation-id") ?? "", /^[A-Za-z0-9._:-]+$/u)
      assert.strictEqual(response.headers.get("x-content-type-options"), "nosniff")
      assert.include(response.headers.get("content-security-policy") ?? "", "default-src 'none'")
      assert.deepInclude(body, {
        _tag: "InvalidRequestApiError",
        code: "invalid-request",
        correlationId: "test-boundary-1"
      })
    } finally {
      await webHandler.dispose()
    }
  })

  it("does not spend API rate-limit tokens on static traffic", async () => {
    const webHandler = HttpRouter.toWebHandler(webHandlerLayer, { disableLogger: true })
    try {
      for (const correlationId of ["static-1", "static-2"]) {
        const response = await webHandler.handler(
          new Request("http://127.0.0.1:4173/asset.js", {
            headers: { "x-correlation-id": correlationId }
          })
        )
        assert.strictEqual(response.status, 200)
        assert.strictEqual(response.headers.get("x-correlation-id"), correlationId)
      }

      const firstApiResponse = await webHandler.handler(
        new Request("http://127.0.0.1:4173/api/ping", {
          headers: { "x-correlation-id": "api-1" }
        })
      )
      const secondApiResponse = await webHandler.handler(
        new Request("http://127.0.0.1:4173/api/ping", {
          headers: { "x-correlation-id": "api-2" }
        })
      )

      assert.strictEqual(firstApiResponse.status, 200)
      assert.strictEqual(firstApiResponse.headers.get("cache-control"), "no-store")
      assert.strictEqual(secondApiResponse.status, 429)
      assert.strictEqual(secondApiResponse.headers.get("retry-after"), "60")
    } finally {
      await webHandler.dispose()
    }
  })

  it("isolates safe agent reads from ordinary reads and agent mutations", async () => {
    const webHandler = HttpRouter.toWebHandler(webHandlerLayer, { disableLogger: true })
    try {
      const request = (path: string, method: "GET" | "HEAD" | "POST", correlationId: string) =>
        webHandler.handler(
          new Request(`http://127.0.0.1:4173${path}`, {
            method,
            headers: { "x-correlation-id": correlationId }
          })
        )
      const firstMutation = await request(
        "/api/v1/agent/releases/release-1/jobs",
        "POST",
        "agent-mutation-1"
      )
      const publicationPreview = await request(
        "/api/v1/agent/pull-requests/entity/reviews/job/suggestions/suggestion/publication-preview",
        "GET",
        "publication-preview"
      )
      const publicationPreviewWithQuery = await request(
        "/api/v1/agent/pull-requests/entity/reviews/job/suggestions/suggestion/publication-preview?refresh=true",
        "GET",
        "publication-preview-query"
      )
      const publicationPreviewHead = await request(
        "/api/v1/agent/pull-requests/entity/reviews/job/suggestions/suggestion/publication-preview",
        "HEAD",
        "publication-preview-head"
      )
      const firstRead = await request("/api/v1/agent/providers", "GET", "agent-read-1")
      const secondRead = await request("/api/v1/agent/providers", "GET", "agent-read-2")
      const firstOrdinaryRead = await request("/api/ping", "GET", "ordinary-read-1")
      const secondOrdinaryRead = await request("/api/ping", "GET", "ordinary-read-2")
      const secondMutation = await request(
        "/api/v1/agent/releases/release-1/jobs",
        "POST",
        "agent-mutation-2"
      )

      assert.strictEqual(firstMutation.status, 200)
      assert.strictEqual(publicationPreview.status, 429)
      assert.strictEqual(publicationPreviewWithQuery.status, 429)
      assert.strictEqual(publicationPreviewHead.status, 429)
      assert.strictEqual(firstRead.status, 200)
      assert.strictEqual(secondRead.status, 429)
      assert.strictEqual(firstOrdinaryRead.status, 200)
      assert.strictEqual(secondOrdinaryRead.status, 429)
      assert.strictEqual(secondMutation.status, 429)
    } finally {
      await webHandler.dispose()
    }
  })

  it("marks a successful pairing response as non-cacheable", async () => {
    const webHandler = HttpRouter.toWebHandler(webHandlerLayer, { disableLogger: true })
    try {
      const response = await webHandler.handler(
        new Request("http://127.0.0.1:4173/api/v1/session/pair", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            host: "127.0.0.1:4173",
            origin: "http://127.0.0.1:4173"
          },
          body: "{}"
        })
      )

      assert.strictEqual(response.status, 200)
      assert.strictEqual(response.headers.get("cache-control"), "no-store")
    } finally {
      await webHandler.dispose()
    }
  })

  it("gives the bounded synchronization endpoint its dedicated execution budget", async () => {
    const webHandler = HttpRouter.toWebHandler(webHandlerLayer, { disableLogger: true })
    try {
      const synchronization = await webHandler.handler(
        new Request(
          "http://127.0.0.1:4173/api/v1/plugins/01890f6f-6d6a-7cc0-98d2-000000000204/sync",
          { method: "POST", headers: { "x-correlation-id": "synchronization-timeout" } }
        )
      )
      const ordinaryMutation = await webHandler.handler(
        new Request("http://127.0.0.1:4173/api/slow-mutation", {
          method: "POST",
          headers: { "x-correlation-id": "mutation-timeout" }
        })
      )

      assert.strictEqual(synchronization.status, 200)
      assert.deepStrictEqual(await synchronization.json(), { result: "synchronized" })
      assert.strictEqual(ordinaryMutation.status, 408)
    } finally {
      await webHandler.dispose()
    }
  })

  it.effect("keeps safe agent reads on the agent execution budget", () =>
    Effect.gen(function*() {
      const delayedResponse = Effect.sleep(Duration.seconds(20)).pipe(Effect.as("completed"))
      const ordinaryRead = yield* Effect.forkChild(withRequestTimeout(delayedResponse, "read"))
      const agentRead = yield* Effect.forkChild(withRequestTimeout(delayedResponse, "agent-read"))
      const agentMutation = yield* Effect.forkChild(withRequestTimeout(delayedResponse, "agent"))

      yield* TestClock.adjust(Duration.seconds(16))

      const ordinaryReadResult = yield* Fiber.join(ordinaryRead).pipe(Effect.flip)
      assert.strictEqual(ordinaryReadResult._tag, "RequestTimeLimitExceeded")
      assert.isUndefined(agentRead.pollUnsafe())
      assert.isUndefined(agentMutation.pollUnsafe())

      yield* TestClock.adjust(Duration.seconds(5))

      assert.strictEqual(yield* Fiber.join(agentRead), "completed")
      assert.strictEqual(yield* Fiber.join(agentMutation), "completed")
    }).pipe(Effect.provide(RequestLimitPolicy.defaultLayer)))

  it("distinguishes malformed client data from invalid handler output", async () => {
    const webHandler = HttpRouter.toWebHandler(webHandlerLayer, { disableLogger: true })
    try {
      const invalidRequest = await webHandler.handler(
        new Request(
          "http://127.0.0.1:4173/api/schema-request",
          { headers: { "x-correlation-id": "schema-request" } }
        )
      )
      const invalidResponse = await webHandler.handler(
        new Request(
          "http://127.0.0.1:4173/api/schema-response",
          {
            method: "POST",
            headers: { "x-correlation-id": "schema-response" }
          }
        )
      )

      assert.strictEqual(invalidRequest.status, 400)
      assert.deepInclude(await invalidRequest.json(), {
        _tag: "InvalidRequestApiError",
        correlationId: "schema-request"
      })
      assert.strictEqual(invalidResponse.status, 503)
      assert.deepInclude(await invalidResponse.json(), {
        _tag: "ServiceUnavailableApiError",
        correlationId: "schema-response"
      })
    } finally {
      await webHandler.dispose()
    }
  })

  it("rejects oversized request metadata before serving a static fallback", async () => {
    const webHandler = HttpRouter.toWebHandler(webHandlerLayer, { disableLogger: true })
    try {
      const response = await webHandler.handler(
        new Request(`http://127.0.0.1:4173/${"a".repeat(8 * 1024)}`, {
          headers: { "x-correlation-id": "metadata-limit" }
        })
      )
      const body: unknown = await response.json()

      assert.strictEqual(response.status, 400)
      assert.strictEqual(response.headers.get("x-correlation-id"), "metadata-limit")
      assert.deepInclude(body, {
        _tag: "InvalidRequestApiError",
        code: "invalid-request"
      })
    } finally {
      await webHandler.dispose()
    }
  })
})
