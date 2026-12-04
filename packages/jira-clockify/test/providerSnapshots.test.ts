/**
 * A verified Jira snapshot is pinned to one login, not to one access token.
 *
 * `jcf sync reconcile --agent` verifies Jira, spends hours attributing sessions, then reads Jira
 * again through the same snapshot. An OAuth token lasts about an hour, so a snapshot that kept the
 * token it was verified with failed that read with a 401 and threw the whole run away. These tests
 * pin the two halves of the rule: a refreshed token for the same login reaches the wire, and any
 * other login never does.
 */
import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import { HttpClient, HttpClientResponse } from "effect/http"
import * as Option from "effect/Option"
import * as Redacted from "effect/Redacted"
import { ClockifyAuth, ClockifyAuthMissingError } from "../src/services/ClockifyAuth.js"
import { JiraAccess, type JiraConnection } from "../src/services/JiraAccess.js"
import { make as makeProviderSnapshots, sameJiraLogin } from "../src/services/ProviderSnapshots.js"

const login = (accessToken: string, overrides: Partial<JiraConnection> = {}): JiraConnection => ({
  method: "oauth",
  credential: { type: "oauth2", accessToken: Redacted.make(accessToken), cloudId: "cloud-1" },
  cloudId: "cloud-1",
  siteUrl: "https://example.atlassian.net",
  accountId: "account-1",
  displayName: "Test User",
  ...overrides
})

/** A Jira that answers every request as `account-1` and records the bearer token each one carried. */
const recordingJira = (tokens: Array<string>) =>
  HttpClient.make((request) => {
    tokens.push((request.headers["authorization"] ?? "").replace(/^Bearer /u, ""))
    return Effect.succeed(HttpClientResponse.fromWeb(
      request,
      new Response(JSON.stringify({ accountId: "account-1" }), {
        status: 200,
        headers: { "content-type": "application/json" }
      })
    ))
  })

/** A JiraAccess whose stored login the test swaps mid-operation, as a refresh or re-login would. */
const swappableAccess = (current: { value: JiraConnection }) => ({
  connection: Effect.sync(() => Option.some(current.value)),
  verifyToken: () => Effect.die("not used"),
  saveToken: () => Effect.die("not used"),
  removeToken: Effect.die("not used")
})

const noClockify = {
  getConfig: Effect.fail(new ClockifyAuthMissingError({ message: "not used" })),
  save: () => Effect.die("not used"),
  isConfigured: Effect.succeed(false)
}

/** Verify a snapshot, swap the stored login, then make one more request through the snapshot. */
const readAfterSwap = (next: JiraConnection) =>
  Effect.gen(function*() {
    const tokens: Array<string> = []
    const current = { value: login("verified-token") }
    const snapshots = yield* makeProviderSnapshots.pipe(
      Effect.provideService(HttpClient.HttpClient, recordingJira(tokens)),
      Effect.provideService(JiraAccess, swappableAccess(current)),
      Effect.provideService(ClockifyAuth, noClockify)
    )
    const state = yield* snapshots.jira
    expect(state.availability).toBe("verified")
    current.value = next
    yield* state.snapshot!.client.getCurrentUser({})
    return tokens
  })

describe("Jira write snapshot", () => {
  it.effect("sends the refreshed token of the same login, not the one it verified with", () =>
    Effect.gen(function*() {
      const tokens = yield* readAfterSwap(login("refreshed-token"))
      expect(tokens).toEqual(["verified-token", "refreshed-token"])
    }))

  // Fail closed: a different account or site must never borrow the pinned operation's authority.
  it.effect("keeps the verified token when the stored login is now someone else", () =>
    Effect.gen(function*() {
      const tokens = yield* readAfterSwap(login("other-account-token", { accountId: "account-2" }))
      expect(tokens).toEqual(["verified-token", "verified-token"])
    }))
})

describe("sameJiraLogin", () => {
  it("only the token may differ", () => {
    const pinned = login("a")
    expect(sameJiraLogin(pinned, login("b"))).toBe(true)
    expect(sameJiraLogin(pinned, login("b", { cloudId: "cloud-2" }))).toBe(false)
    expect(sameJiraLogin(pinned, login("b", { siteUrl: "https://other.atlassian.net" }))).toBe(false)
    expect(sameJiraLogin(pinned, login("b", { method: "api-token" }))).toBe(false)
    expect(sameJiraLogin(pinned, login("b", { accountId: "account-2" }))).toBe(false)
  })

  // An OAuth profile stored without user info has no account to compare, so another such login on
  // the same site must not pass as the same one.
  it("an unknown account matches nothing", () => {
    expect(sameJiraLogin(login("a", { accountId: "" }), login("b", { accountId: "" }))).toBe(false)
  })
})
