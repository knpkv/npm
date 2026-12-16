import { describe, expect, it } from "@effect/vitest"
import { AppId } from "@knpkv/hub-app"
import { Effect, Fiber, FileSystem, Option, Path, Schema } from "effect"
import type { HttpClientRequest } from "effect/http"
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http"
import { TestClock } from "effect/testing"
import { cliTokenHeader } from "../src/apps/cli-token.js"
import { HubNotRunning, makeHubClient } from "../src/apps/cli.js"

// The real `makeHubClient`, run over a scripted HttpClient and an in-memory token file: the CLI's only
// client of the hub's loopback listener, which the AppsCli tests replace with a stub.

const hub = "http://127.0.0.1:4180/"
const tokenDirectory = "/state/cli"
const app = Schema.decodeSync(AppId)("notes")

interface Sent {
  readonly method: string
  readonly url: string
  readonly token: string | undefined
}

/** The hub's side, scripted per test: the answer to each request, and what the client sent. */
const scriptedHub = (
  answer: (request: HttpClientRequest.HttpClientRequest) => Response | "unreachable" | "hangs"
) => {
  const sent: Array<Sent> = []
  const client = HttpClient.make((request) =>
    Effect.gen(function*() {
      sent.push({ method: request.method, url: request.url, token: request.headers[cliTokenHeader] })
      const reply = answer(request)
      if (reply === "hangs") return yield* Effect.never
      if (reply === "unreachable") {
        return yield* new HttpClientError.HttpClientError({
          reason: new HttpClientError.TransportError({ request, description: "connection refused" })
        })
      }
      return HttpClientResponse.fromWeb(request, reply)
    })
  )
  return { sent, client }
}

/** This hub start's token file, or none when the hub never wrote one. */
const tokenFile = (token: string | null) => {
  const read: Array<string> = []
  const fileSystem = token === null
    ? FileSystem.makeNoop({})
    : FileSystem.makeNoop({
      readFileString: (path) =>
        Effect.sync(() => {
          read.push(path)
          return `${token}\n`
        })
    })
  return { read, fileSystem }
}

const client = (options: {
  readonly url: string | null
  readonly http: HttpClient.HttpClient
  readonly files: FileSystem.FileSystem
}) =>
  makeHubClient({ url: options.url, tokenDirectory }).pipe(
    Effect.provideService(HttpClient.HttpClient, options.http),
    Effect.provideService(FileSystem.FileSystem, options.files)
  )

const appsRequest: Sent = { method: "GET", url: "http://127.0.0.1:4180/v1/apps", token: "start-token" }
const restartRequest: Sent = {
  method: "POST",
  url: "http://127.0.0.1:4180/v1/apps/notes/restart",
  token: "start-token"
}

const loginRequest: Sent = {
  method: "POST",
  url: "http://127.0.0.1:4180/v1/session/local-code",
  token: "start-token"
}

const statesBody = {
  contract: 1,
  apps: [{ _tag: "Unavailable", id: "notes", manifest: null, reason: "not_running", detail: "stopped" }]
}

describe("makeHubClient", () => {
  it.layer(Path.layer)((it) => {
    it.effect("reads app states from GET v1/apps with this hub start's token", () =>
      Effect.gen(function*() {
        const http = scriptedHub(() => Response.json(statesBody))
        const files = tokenFile("start-token")
        const hubClient = yield* client({ url: hub, http: http.client, files: files.fileSystem })
        const states = yield* hubClient.states
        expect(states).toEqual(Option.some([{
          _tag: "Unavailable",
          id: "notes",
          manifest: null,
          reason: "not_running",
          detail: "stopped"
        }]))
        expect(files.read).toEqual(["/state/cli/token"])
        expect(http.sent).toEqual([appsRequest])
      }))

    it.effect("reports no states when the hub is unreachable, refuses, errors, or answers no app states", () =>
      Effect.gen(function*() {
        const answers: ReadonlyArray<Response | "unreachable"> = [
          "unreachable",
          Response.json({ error: "unauthorized" }, { status: 401 }),
          // A failed answer is none even when its body would decode as app states.
          Response.json(statesBody, { status: 500 }),
          new Response("<html>login</html>", { status: 200 }),
          Response.json({ contract: 1, apps: [{ _tag: "Bogus" }] })
        ]
        for (const answer of answers) {
          const http = scriptedHub(() => answer)
          const hubClient = yield* client({ url: hub, http: http.client, files: tokenFile("start-token").fileSystem })
          expect(yield* hubClient.states).toEqual(Option.none())
          // The request went out: none comes from the answer, not from a request never sent.
          expect(http.sent).toEqual([appsRequest])
        }
      }))

    it.effect("reports no states when the hub never answers within 5 s", () =>
      Effect.gen(function*() {
        const http = scriptedHub(() => "hangs")
        const hubClient = yield* client({ url: hub, http: http.client, files: tokenFile("start-token").fileSystem })
        const fiber = yield* Effect.forkChild(hubClient.states)
        yield* TestClock.adjust("5 seconds")
        expect(yield* Fiber.join(fiber)).toEqual(Option.none())
        expect(http.sent).toEqual([appsRequest])
      }))

    it.effect("sends nothing and reports no states when the hub never wrote a token", () =>
      Effect.gen(function*() {
        const http = scriptedHub(() => Response.json(statesBody))
        const hubClient = yield* client({ url: hub, http: http.client, files: tokenFile(null).fileSystem })
        expect(yield* hubClient.states).toEqual(Option.none())
        expect(http.sent).toEqual([])
      }))

    it.effect("asks nothing when no hub port is configured", () =>
      Effect.gen(function*() {
        const http = scriptedHub(() => Response.json(statesBody))
        const hubClient = yield* client({ url: null, http: http.client, files: tokenFile("start-token").fileSystem })
        expect(yield* hubClient.states).toEqual(Option.none())
        expect(yield* Effect.flip(hubClient.restart(app))).toBeInstanceOf(HubNotRunning)
        expect(yield* Effect.flip(hubClient.loginUrl)).toBeInstanceOf(HubNotRunning)
        expect(http.sent).toEqual([])
      }))

    it.effect("restarts with POST v1/apps/<id>/restart: 202 is true, 404 is false, anything else is not running", () =>
      Effect.gen(function*() {
        const restarted = scriptedHub(() => new Response(null, { status: 202 }))
        const accepted = yield* client({ url: hub, http: restarted.client, files: tokenFile("start-token").fileSystem })
        expect(yield* accepted.restart(app)).toBe(true)
        expect(restarted.sent).toEqual([restartRequest])

        const missing = scriptedHub(() => new Response(null, { status: 404 }))
        const notRunning = yield* client({ url: hub, http: missing.client, files: tokenFile("start-token").fileSystem })
        expect(yield* notRunning.restart(app)).toBe(false)
        expect(missing.sent).toEqual([restartRequest])

        const refusals: ReadonlyArray<Response | "unreachable"> = [new Response(null, { status: 401 }), "unreachable"]
        for (const answer of refusals) {
          const http = scriptedHub(() => answer)
          const hubClient = yield* client({ url: hub, http: http.client, files: tokenFile("start-token").fileSystem })
          expect(yield* Effect.flip(hubClient.restart(app))).toBeInstanceOf(HubNotRunning)
          expect(http.sent).toEqual([restartRequest])
        }

        const noToken = scriptedHub(() => new Response(null, { status: 202 }))
        const tokenless = yield* client({ url: hub, http: noToken.client, files: tokenFile(null).fileSystem })
        expect(yield* Effect.flip(tokenless.restart(app))).toBeInstanceOf(HubNotRunning)
        expect(noToken.sent).toEqual([])
      }))

    it.effect("logs in with a code from POST v1/session/local-code, carried in the fragment, never the token", () =>
      Effect.gen(function*() {
        const http = scriptedHub(() => Response.json({ code: "one-time-code" }))
        const hubClient = yield* client({ url: hub, http: http.client, files: tokenFile("start-token").fileSystem })
        const login = new URL(yield* hubClient.loginUrl)
        expect(login.href).toBe("http://127.0.0.1:4180/#login=one-time-code")
        expect(login.hash).toBe("#login=one-time-code")
        expect(login.search).toBe("")
        expect(login.href).not.toContain("start-token")
        expect(http.sent).toEqual([loginRequest])
      }))

    it.effect("gives no login URL when the hub refuses, is unreachable or answers no valid code", () =>
      Effect.gen(function*() {
        const answers: ReadonlyArray<Response | "unreachable"> = [
          Response.json({ code: "one-time-code" }, { status: 401 }),
          "unreachable",
          Response.json({}),
          Response.json({ code: "x".repeat(129) })
        ]
        for (const answer of answers) {
          const http = scriptedHub(() => answer)
          const hubClient = yield* client({ url: hub, http: http.client, files: tokenFile("start-token").fileSystem })
          expect(yield* Effect.flip(hubClient.loginUrl)).toBeInstanceOf(HubNotRunning)
          expect(http.sent).toEqual([loginRequest])
        }

        const noToken = scriptedHub(() => Response.json({ code: "one-time-code" }))
        const tokenless = yield* client({ url: hub, http: noToken.client, files: tokenFile(null).fileSystem })
        expect(yield* Effect.flip(tokenless.loginUrl)).toBeInstanceOf(HubNotRunning)
        expect(noToken.sent).toEqual([])
      }))
  })
})
