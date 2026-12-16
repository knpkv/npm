import { describe, expect, it } from "@effect/vitest"
import { AppId } from "@knpkv/hub-app"
import { Effect, FileSystem, Option, Path, Schema } from "effect"
import type { HttpClientRequest } from "effect/http"
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http"
import { cliTokenHeader } from "../src/apps/cli-token.js"
import { makeHubClient } from "../src/apps/cli.js"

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
const scriptedHub = (answer: (request: HttpClientRequest.HttpClientRequest) => Response | "unreachable") => {
  const sent: Array<Sent> = []
  const client = HttpClient.make((request) =>
    Effect.gen(function*() {
      sent.push({ method: request.method, url: request.url, token: request.headers[cliTokenHeader] })
      const reply = answer(request)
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
        expect(http.sent).toEqual([{ method: "GET", url: "http://127.0.0.1:4180/v1/apps", token: "start-token" }])
      }))

    it.effect("reports no states when the hub is unreachable, answers non-JSON, or never wrote a token", () =>
      Effect.gen(function*() {
        const unreachable = yield* client({
          url: hub,
          http: scriptedHub(() => "unreachable").client,
          files: tokenFile("start-token").fileSystem
        })
        expect(yield* unreachable.states).toEqual(Option.none())

        const notJson = yield* client({
          url: hub,
          http: scriptedHub(() => new Response("<html>login</html>", { status: 200 })).client,
          files: tokenFile("start-token").fileSystem
        })
        expect(yield* notJson.states).toEqual(Option.none())

        const unknownTag = yield* client({
          url: hub,
          http: scriptedHub(() => Response.json({ contract: 1, apps: [{ _tag: "Bogus" }] })).client,
          files: tokenFile("start-token").fileSystem
        })
        expect(yield* unknownTag.states).toEqual(Option.none())

        const noTokenHttp = scriptedHub(() => Response.json(statesBody))
        const noToken = yield* client({ url: hub, http: noTokenHttp.client, files: tokenFile(null).fileSystem })
        expect(yield* noToken.states).toEqual(Option.none())
        expect(noTokenHttp.sent).toEqual([])
      }))

    it.effect("asks nothing when no hub port is configured", () =>
      Effect.gen(function*() {
        const http = scriptedHub(() => Response.json(statesBody))
        const hubClient = yield* client({ url: null, http: http.client, files: tokenFile("start-token").fileSystem })
        expect(yield* hubClient.states).toEqual(Option.none())
        const restarted = yield* Effect.flip(hubClient.restart(app))
        expect(restarted._tag).toBe("HubNotRunning")
        expect(http.sent).toEqual([])
      }))

    it.effect("restarts with POST v1/apps/<id>/restart: 202 is true, 404 is false, anything else is not running", () =>
      Effect.gen(function*() {
        const restarted = scriptedHub(() => new Response(null, { status: 202 }))
        const accepted = yield* client({ url: hub, http: restarted.client, files: tokenFile("start-token").fileSystem })
        expect(yield* accepted.restart(app)).toBe(true)
        expect(restarted.sent).toEqual([{
          method: "POST",
          url: "http://127.0.0.1:4180/v1/apps/notes/restart",
          token: "start-token"
        }])

        const missing = yield* client({
          url: hub,
          http: scriptedHub(() => new Response(null, { status: 404 })).client,
          files: tokenFile("start-token").fileSystem
        })
        expect(yield* missing.restart(app)).toBe(false)

        const refused = yield* client({
          url: hub,
          http: scriptedHub(() => new Response(null, { status: 401 })).client,
          files: tokenFile("start-token").fileSystem
        })
        expect((yield* Effect.flip(refused.restart(app)))._tag).toBe("HubNotRunning")

        const unreachable = yield* client({
          url: hub,
          http: scriptedHub(() => "unreachable").client,
          files: tokenFile("start-token").fileSystem
        })
        expect((yield* Effect.flip(unreachable.restart(app)))._tag).toBe("HubNotRunning")

        const noToken = scriptedHub(() => new Response(null, { status: 202 }))
        const tokenless = yield* client({ url: hub, http: noToken.client, files: tokenFile(null).fileSystem })
        expect((yield* Effect.flip(tokenless.restart(app)))._tag).toBe("HubNotRunning")
        expect(noToken.sent).toEqual([])
      }))
  })
})
