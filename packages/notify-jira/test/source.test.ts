/**
 * How a failed Jira call reaches the person: refused credentials as `auth` with a fix, whatever the body;
 * an HTML page behind a 200 (a proxy, a login wall) as a decode failure rather than "Jira answered 200";
 * more issues than a poll reads as a failure, never a partial read. And a busy issue, whose comments the
 * search cut, has them read in full.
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

/** A Jira that answers by path: `routes` maps a path to its status and JSON body; anything else is 404. */
const routed = (routes: Readonly<Record<string, readonly [number, unknown]>>) =>
  HttpClient.make((request) => {
    const [status, body] = routes[new URL(request.url).pathname] ?? [404, {}]
    return Effect.succeed(
      HttpClientResponse.fromWeb(
        request,
        new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
      )
    )
  })

const sourceOn = (client: HttpClient.HttpClient) =>
  makeJiraSource({
    site: "https://example.atlassian.net",
    email: "someone@example.test",
    apiToken: Redacted.make("token")
  }).pipe(Effect.provideService(HttpClient.HttpClient, client))

const ME = "acc-me"
const myself: readonly [number, unknown] = [200, { accountId: ME }]

const pollWith = (status: number, body: string) =>
  makeJiraSource({
    site: "https://example.atlassian.net",
    email: "someone@example.test",
    apiToken: Redacted.make("token")
  }).pipe(
    Effect.flatMap((source) => Effect.flip(source.poll({ keys: [] }))),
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

  it.effect("a 401 with a login page for a body is still `auth`", () =>
    Effect.gen(function*() {
      const failure = yield* pollWith(401, "<html>sign in</html>")
      expect(failure.reason).toBe("auth")
    }))

  it.effect("more issues than a poll reads fail it rather than report a partial read", () =>
    Effect.gen(function*() {
      const source = yield* sourceOn(routed({
        "/rest/api/3/myself": myself,
        "/rest/api/3/search/jql": [200, { issues: [], isLast: false, nextPageToken: "more" }]
      }))
      const failure = yield* Effect.flip(source.poll({ keys: [] }))
      expect(failure.reason).toBe("too-many-issues")
    }))
})

describe("makeJiraSource reads", () => {
  it.effect("an issue whose comments the search cut has them read in full", () =>
    Effect.gen(function*() {
      const source = yield* sourceOn(routed({
        "/rest/api/3/myself": myself,
        "/rest/api/3/search/jql": [200, {
          isLast: true,
          issues: [{
            key: "ABC-1",
            fields: { summary: "Busy", assignee: { accountId: ME }, comment: { comments: [], total: 1 } },
            changelog: { histories: [], total: 0 }
          }]
        }],
        "/rest/api/3/issue/ABC-1/comment": [200, {
          total: 1,
          comments: [{
            id: "1",
            author: { accountId: "acc-ann", displayName: "Ann" },
            created: "2026-12-01T10:00:00.000Z",
            body: { type: "doc", content: [{ type: "text", text: "hello" }] }
          }]
        }]
      }))
      const items = yield* source.poll({ keys: [] })
      expect(items.flatMap((item) => item.events.map((event) => event.text))).toEqual(["Ann: hello"])
    }))
})
