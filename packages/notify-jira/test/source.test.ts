/**
 * How a failed Jira call reaches the person: refused credentials as `auth` with a fix, whatever the body;
 * an HTML page behind a 200 (a proxy, a login wall) as a decode failure rather than "Jira answered 200";
 * more issues than a poll reads as a failure, never a partial read. And a busy issue, whose comments the
 * search cut, has them read in full.
 */
import { describe, expect, it } from "@effect/vitest"
import { Effect, Predicate, Redacted } from "effect"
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

type Answer = readonly [number, unknown]

/**
 * A Jira that answers by path: `routes` maps a path to its status and JSON body, or to a function of the
 * request URL for paged reads; anything else is 404.
 */
const routed = (routes: Readonly<Record<string, Answer | ((url: URL) => Answer)>>) =>
  HttpClient.make((request) => {
    const url = new URL(request.url)
    for (const [key, value] of request.urlParams.params) url.searchParams.append(key, String(value))
    const route = routes[url.pathname]
    const [status, body] = route === undefined ? [404, {}] : Predicate.isFunction(route) ? route(url) : route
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

  it.effect("a full page of comments with no total is followed by the next page", () =>
    Effect.gen(function*() {
      const comment = (id: number) => ({
        id: String(id),
        author: { accountId: "acc-ann", displayName: "Ann" },
        created: "2026-12-01T10:00:00.000Z",
        body: { type: "doc", content: [{ type: "text", text: `c${id}` }] }
      })
      const source = yield* sourceOn(routed({
        "/rest/api/3/myself": myself,
        "/rest/api/3/search/jql": [200, {
          isLast: true,
          issues: [{
            key: "ABC-1",
            fields: { summary: "Busy", assignee: { accountId: ME }, comment: { comments: [], total: 101 } }
          }]
        }],
        "/rest/api/3/issue/ABC-1/comment": (url) =>
          url.searchParams.get("startAt") === "100"
            ? [200, { comments: [comment(100)] }]
            : [200, { comments: Array.from({ length: 100 }, (_, n) => comment(n)) }]
      }))
      const items = yield* source.poll({ keys: [] })
      expect(items[0]?.events.length).toBe(101)
    }))

  it.effect("a watched issue's long changelog is not read: none of it is told", () =>
    Effect.gen(function*() {
      const source = yield* sourceOn(routed({
        "/rest/api/3/myself": myself,
        "/rest/api/3/search/jql": [200, {
          isLast: true,
          issues: [{
            key: "ABC-2",
            fields: { summary: "Watched", assignee: { accountId: "acc-ann" } },
            changelog: { histories: [], total: 5000 }
          }]
        }]
      }))
      const items = yield* source.poll({ keys: [] })
      expect(items.map((item) => item.key)).toEqual(["ABC-2"])
    }))
})
