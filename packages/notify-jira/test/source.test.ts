/**
 * How a failed Jira call reaches the person: refused credentials as `auth` with a fix, an HTML page
 * behind a 200 (a proxy, a login wall) as a decode failure rather than "Jira answered 200".
 */
import { describe, expect, it } from "@effect/vitest"
import { Effect, Redacted } from "effect"
import * as HttpClient from "effect/http/HttpClient"
import * as HttpClientResponse from "effect/http/HttpClientResponse"
import { makeJiraSource } from "../src/index.js"

/** A Jira that answers every request with `body` and `status`. */
const answering = (status: number, body: string) =>
  HttpClient.make((request) =>
    Effect.succeed(
      HttpClientResponse.fromWeb(
        request,
        new Response(body, { status, headers: { "content-type": "application/json" } })
      )
    )
  )

const pollWith = (status: number, body: string) =>
  makeJiraSource({
    site: "https://example.atlassian.net",
    email: "someone@example.test",
    apiToken: Redacted.make("token")
  }).pipe(
    Effect.flatMap((source) => Effect.flip(source.poll)),
    Effect.provideService(HttpClient.HttpClient, answering(status, body))
  )

describe("makeJiraSource failures", () => {
  it.effect("refused credentials are `auth`, with what to check", () =>
    Effect.gen(function*() {
      const failure = yield* pollWith(401, "{}")
      expect(failure.reason).toBe("auth")
      expect(failure.fix).toBe("check the email and API token for https://example.atlassian.net")
    }))

  it.effect("an HTML page behind a 200 is a decode failure, not an HTTP status", () =>
    Effect.gen(function*() {
      const failure = yield* pollWith(200, "<html>sign in</html>")
      expect(failure.reason).toBe("DecodeError")
      expect(failure.detail).toContain("Decode error (200 GET https://example.atlassian.net/rest/api/3/myself)")
    }))
})
