import { assert, describe, it } from "@effect/vitest"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"
import { HttpApiClient } from "effect/http-api"
import * as HttpClient from "effect/http/HttpClient"
import * as HttpClientError from "effect/http/HttpClientError"
import * as Redacted from "effect/Redacted"
import * as Result from "effect/Result"

import { ControlCenterApi } from "../../src/api/controlCenterApi.js"
import { PluginConfigurationKey } from "../../src/api/plugins.js"
import { PluginConnectionId } from "../../src/domain/identifiers.js"
import { LiveConnectionConfigurationError, loadLiveConnectionConfiguration } from "./liveConnectionConfiguration.js"
import {
  assertSensitiveTextAbsent,
  LiveIntegrationRequestError,
  makeSecretSafeLiveHttpClient,
  redactAuthenticatedLiveResponse,
  redactLiveRequestFailure,
  withSecretSafePairingCode
} from "./liveSecretAssertions.js"

const completeEnvironment = {
  CONTROL_CENTER_LIVE_INTEGRATION: "1",
  CONTROL_CENTER_TEST_ATLASSIAN_SITE_ID: "site-123",
  CONTROL_CENTER_TEST_ATLASSIAN_SITE_URL: "https://knpkv.atlassian.net/",
  CONTROL_CENTER_TEST_AWS_REGION: "eu-west-1",
  CONTROL_CENTER_TEST_CODECOMMIT_REPOSITORY: "control-center-live",
  CONTROL_CENTER_TEST_CODEPIPELINE_PIPELINE: "control-center-live",
  CONTROL_CENTER_TEST_CONFLUENCE_PAGE_ID: "123456",
  CONTROL_CENTER_TEST_CONFLUENCE_SPACE_ID: "654321",
  CONTROL_CENTER_TEST_JIRA_PROJECT_ID: "10000",
  CONFLUENCE_API_KEY: "confluence-token",
  CONFLUENCE_EMAIL: "owner@example.com",
  JIRA_API_KEY: "jira-token",
  JIRA_EMAIL: "owner@example.com"
}

const provideEnvironment = (environment: Readonly<Record<string, string>>) =>
  ConfigProvider.layer(ConfigProvider.fromEnv({ env: environment }))

describe("live connection configuration", () => {
  it.effect("decodes one complete configuration while retaining provider tokens as redacted values", () =>
    Effect.gen(function*() {
      const configuration = yield* loadLiveConnectionConfiguration

      assert.isTrue(configuration.awsRegion === "eu-west-1", "AWS region must decode")
      assert.isTrue(
        configuration.atlassianSiteUrl === "https://knpkv.atlassian.net/",
        "Atlassian site URL must decode"
      )
      assert.strictEqual(configuration.jiraApiKey.toString(), "<redacted>")
      assert.strictEqual(configuration.confluenceApiKey.toString(), "<redacted>")
      assert.isTrue(Redacted.value(configuration.jiraApiKey) === "jira-token", "Jira API token must decode")
    }).pipe(Effect.provide(provideEnvironment(completeEnvironment))))

  it.effect("fails before allocation when an enabled run omits required configuration", () =>
    Effect.gen(function*() {
      const result = yield* loadLiveConnectionConfiguration.pipe(Effect.result)

      assert.isTrue(Result.isFailure(result))
      if (Result.isFailure(result)) {
        assert.instanceOf(result.failure, LiveConnectionConfigurationError)
        assert.include(result.failure.requiredVariables, "CONTROL_CENTER_TEST_CODEPIPELINE_PIPELINE")
        assertSensitiveTextAbsent(JSON.stringify(result.failure), "jira-token")
      }
    }).pipe(
      Effect.provide(
        provideEnvironment({
          ...completeEnvironment,
          CONTROL_CENTER_TEST_CODEPIPELINE_PIPELINE: ""
        })
      )
    ))

  it.effect("requires the explicit activation value even when every provider fixture is configured", () =>
    Effect.gen(function*() {
      const result = yield* loadLiveConnectionConfiguration.pipe(Effect.result)

      assert.isTrue(Result.isFailure(result))
      if (Result.isFailure(result)) {
        assert.strictEqual(result.failure.diagnosticCode, "live-integration-configuration-incomplete")
      }
    }).pipe(
      Effect.provide(
        provideEnvironment({
          ...completeEnvironment,
          CONTROL_CENTER_LIVE_INTEGRATION: "0"
        })
      )
    ))

  it.effect("rejects malformed credential values before allocating live resources", () =>
    Effect.gen(function*() {
      for (
        const environment of [
          { ...completeEnvironment, JIRA_API_KEY: "   " },
          { ...completeEnvironment, CONFLUENCE_API_KEY: "x".repeat(16_385) },
          { ...completeEnvironment, JIRA_EMAIL: "not-an-email" }
        ]
      ) {
        const result = yield* loadLiveConnectionConfiguration.pipe(
          Effect.provide(provideEnvironment(environment)),
          Effect.result
        )
        assert.isTrue(Result.isFailure(result))
        if (Result.isFailure(result)) {
          assert.instanceOf(result.failure, LiveConnectionConfigurationError)
        }
      }
    }))

  it("does not echo sensitive operands when a redaction assertion fails", () => {
    const canary = "live-secret-assertion-canary"
    let renderedFailure = ""
    try {
      assertSensitiveTextAbsent(`prefix-${canary}-suffix`, canary)
    } catch (cause) {
      renderedFailure = String(cause)
    }
    assert.isFalse(renderedFailure.includes(canary))
    assert.include(renderedFailure, "redaction boundary")
  })

  it.effect("replaces transport failures at the credential-bearing HTTP client boundary", () =>
    Effect.gen(function*() {
      const tokenCanary = "live-http-request-token-canary"
      const cookieCanary = "live-http-cookie-canary"
      const csrfCanary = "live-http-csrf-canary"
      const failingClient = HttpClient.make((request) => {
        const rawFailure = new HttpClientError.HttpClientError({
          reason: new HttpClientError.TransportError({
            request,
            description: `fixture transport failed with ${tokenCanary} ${cookieCanary} ${csrfCanary}`
          })
        })
        const rawSerialization = JSON.stringify(rawFailure)
        const sentBody = request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : ""
        const sent = [...Object.values(request.headers), sentBody].join("\n")
        for (const canary of [tokenCanary, cookieCanary, csrfCanary]) {
          assert.isTrue(sent.includes(canary))
          assert.isTrue(rawSerialization.includes(canary))
        }
        return Effect.fail(rawFailure)
      })
      const authenticatedClient = failingClient.pipe(
        makeSecretSafeLiveHttpClient("authenticated-api", {
          cookie: `cc_session=${cookieCanary}`,
          "x-csrf-token": csrfCanary
        })
      )
      const apiClient = yield* HttpApiClient.makeWith(ControlCenterApi, {
        baseUrl: "http://127.0.0.1",
        httpClient: authenticatedClient,
        transformResponse: redactAuthenticatedLiveResponse
      })

      const result = yield* apiClient.plugins
        .createConnection({
          payload: {
            pluginConnectionId: PluginConnectionId.make("01890f6f-6d6a-7cc0-98d2-0000000000ff"),
            providerId: "jira",
            displayName: "Transport failure fixture",
            values: [
              {
                _tag: "secret",
                key: PluginConfigurationKey.make("apiToken"),
                value: tokenCanary
              }
            ]
          }
        })
        .pipe(Effect.result)
      assert.isTrue(Result.isFailure(result))
      if (Result.isFailure(result)) {
        assert.instanceOf(result.failure, LiveIntegrationRequestError)
        assert.strictEqual(result.failure.operation, "authenticated-api")
        for (const canary of [tokenCanary, cookieCanary, csrfCanary]) {
          assertSensitiveTextAbsent(JSON.stringify(result.failure), canary)
          assertSensitiveTextAbsent(String(result.failure), canary)
        }
      }
    }))

  it.effect("redacts generated-client encoding failures before they can retain credential payloads", () =>
    Effect.gen(function*() {
      const tokenCanary = "live-http-encoding-token-canary"
      const malformedToken = `${tokenCanary}${"x".repeat(16_384)}`
      let requests = 0
      const countingClient = HttpClient.make((request) => {
        requests += 1
        return Effect.fail(
          new HttpClientError.HttpClientError({
            reason: new HttpClientError.TransportError({
              request,
              description: "malformed payload unexpectedly reached transport"
            })
          })
        )
      })
      const apiClient = yield* HttpApiClient.makeWith(ControlCenterApi, {
        baseUrl: "http://127.0.0.1",
        httpClient: countingClient
      })

      const result = yield* apiClient.plugins
        .createConnection({
          payload: {
            pluginConnectionId: PluginConnectionId.make("01890f6f-6d6a-7cc0-98d2-0000000000fe"),
            providerId: "jira",
            displayName: "Encoding failure fixture",
            values: [
              {
                _tag: "secret",
                key: PluginConfigurationKey.make("apiToken"),
                value: malformedToken
              }
            ]
          }
        })
        .pipe(redactLiveRequestFailure("create-connection"), Effect.result)

      assert.strictEqual(requests, 0)
      assert.isTrue(Result.isFailure(result))
      if (Result.isFailure(result)) {
        assert.instanceOf(result.failure, LiveIntegrationRequestError)
        assert.strictEqual(result.failure.operation, "create-connection")
        assertSensitiveTextAbsent(JSON.stringify(result.failure), tokenCanary)
        assertSensitiveTextAbsent(String(result.failure), tokenCanary)
      }
    }))

  it.effect("redacts pairing-code validation before invoking the credential-bearing client", () =>
    Effect.gen(function*() {
      const pairingCodeCanary = "live-invalid-pairing-code-canary"
      let clientCalls = 0
      const invokeClient = () => {
        clientCalls += 1
        return Effect.succeed("client-reached")
      }

      const invalid = yield* withSecretSafePairingCode(pairingCodeCanary, invokeClient).pipe(Effect.result)
      assert.strictEqual(clientCalls, 0)
      assert.isTrue(Result.isFailure(invalid))
      if (Result.isFailure(invalid)) {
        assert.instanceOf(invalid.failure, LiveIntegrationRequestError)
        assert.strictEqual(invalid.failure.operation, "pair-owner")
        assertSensitiveTextAbsent(JSON.stringify(invalid.failure), pairingCodeCanary)
        assertSensitiveTextAbsent(String(invalid.failure), pairingCodeCanary)
      }

      const valid = yield* withSecretSafePairingCode("ab".repeat(32), invokeClient)
      assert.strictEqual(valid, "client-reached")
      assert.strictEqual(clientCalls, 1)
    }))
})
