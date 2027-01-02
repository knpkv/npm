/** The app runner: its arguments, and the attached listener's caller, grant and shell services. */
import { NodeCrypto, NodeHttpClient, NodeServices } from "@effect/platform-node"
import { describe, expect, it } from "@effect/vitest"
import { BrowserOpener } from "@knpkv/browser-pairing/launch"
import { Effect, FileSystem, Layer, Result, Schedule, Schema, Sink, Stdio, Stream } from "effect"
import { createServer, type IncomingHttpHeaders, request as httpRequest, type Server } from "node:http"
import { tmpdir, userInfo } from "node:os"
import process from "node:process"
import { ShellServices } from "../src/hub-client.js"
import {
  AppId,
  type AppManifestInput,
  hubHeaders,
  ModuleHandlers,
  moduleReadRoute,
  ModuleRouteFailure
} from "../src/index.js"
import { readRunMode, serveApp, serveAttached } from "../src/node.js"
import { moduleWriteRoute } from "../src/route.js"

const manifest: AppManifestInput = {
  contract: 1,
  id: Schema.decodeSync(AppId)("probe"),
  package: "@knpkv/probe",
  version: "1.0.0",
  module: {
    id: "probe",
    label: "Probe",
    defaultPage: "overview",
    pages: [{ id: "overview", label: "Overview" }],
    listeners: ["local"],
    requires: ["read"]
  },
  services: ["jobs.submit"],
  nav: { order: 1, primary: true, mobile: false },
  standalone: { defaultPort: 3199 }
}

let nextPipe = 0

/** Where a test app listens: a unix socket in `directory`, or a uniquely named pipe on Windows. */
const endpointIn = (directory: string, name: string): string =>
  process.platform === "win32"
    ? `\\\\.\\pipe\\hub-test-${name}-${directory.split(/[\\/]/u).at(-1) ?? "tmp"}-${++nextPipe}`
    : `${directory}/${name}.sock`

const Empty = Schema.fromURLSearchParams(Schema.Struct({}))
const handlers = Layer.effect(
  ModuleHandlers,
  Effect.gen(function*() {
    const shell = yield* ShellServices
    return {
      routes: [
        moduleReadRoute("/who", Empty, Schema.String, (_query, caller) => Effect.succeed(caller.login)),
        moduleWriteRoute("POST", "/job", Empty, Schema.Json, Schema.String, (payload) =>
          shell.submitJob(payload).pipe(
            Effect.map((accepted) => accepted.jobId),
            Effect.mapError((error) => new ModuleRouteFailure({ status: 503, code: error._tag }))
          ))
      ]
    }
  })
)

/** One request over the app's endpoint. */
const onEndpoint = (socket: string, method: string, path: string, headers: Record<string, string>, body?: string) =>
  Effect.callback<{ readonly status: number; readonly body: string }, Error>((resume) => {
    const outgoing = httpRequest({ socketPath: socket, method, path, headers }, (incoming) => {
      const chunks: Array<Buffer> = []
      incoming.on("data", (chunk: Buffer) => chunks.push(chunk))
      incoming.on(
        "end",
        () => resume(Effect.succeed({ status: incoming.statusCode ?? 0, body: Buffer.concat(chunks).toString() }))
      )
    })
    outgoing.on("error", (error) => resume(Effect.fail(error)))
    outgoing.end(body)
  })

describe("readRunMode", () => {
  it("is standalone otherwise, on the manifest's port unless --port says", () => {
    expect(readRunMode(manifest, [])).toEqual(Result.succeed({ _tag: "Standalone", port: 3199, open: true }))
    expect(readRunMode(manifest, ["serve", "--port", "4000", "--no-open"])).toEqual(
      Result.succeed({ _tag: "Standalone", port: 4000, open: false })
    )
  })

  it("refuses unknown arguments, P0's --socket among them", () => {
    expect(Result.isFailure(readRunMode(manifest, ["--socket", "/run/probe.sock"]))).toBe(true)
    expect(Result.isFailure(readRunMode(manifest, ["launch"]))).toBe(true)
    expect(Result.isFailure(readRunMode(manifest, ["--port", "seventy"]))).toBe(true)
    expect(Result.isFailure(readRunMode(manifest, ["--port", "70000"]))).toBe(true)
    expect(Result.isFailure(readRunMode(manifest, ["--port", "-1"]))).toBe(true)
  })
})

describe("attached runner", () => {
  it.layer(Layer.mergeAll(NodeServices.layer, NodeHttpClient.layerNodeHttp), { excludeTestServices: true })((it) => {
    it.effect("answers with the hub's caller, refuses without one, and hands the grant to shell services", () =>
      Effect.gen(function*() {
        const fileSystem = yield* FileSystem.FileSystem
        const directory = yield* fileSystem.makeTempDirectoryScoped({ directory: tmpdir(), prefix: "hub-app-" })
        const clientDirectory = `${directory}/client`
        yield* fileSystem.makeDirectory(clientDirectory)
        yield* fileSystem.writeFileString(`${clientDirectory}/client.js`, "export default {}\n")

        // A stand-in hub: records what the app sent to the jobs service.
        const seen: Array<
          { readonly authorization: string | undefined; readonly app: unknown; readonly body: string }
        > = []
        const hub = yield* Effect.acquireRelease(
          Effect.callback<Server>((resume) => {
            const server = createServer((request, response) => {
              const chunks: Array<Buffer> = []
              request.on("data", (chunk: Buffer) => chunks.push(chunk))
              request.on("end", () => {
                seen.push({
                  authorization: request.headers.authorization,
                  app: request.headers[hubHeaders.app],
                  body: Buffer.concat(chunks).toString()
                })
                response.writeHead(200, { "content-type": "application/json" })
                response.end(JSON.stringify({ jobId: "job-1", status: "queued" }))
              })
            })
            server.listen(0, "127.0.0.1", () => resume(Effect.succeed(server)))
          }),
          (server) =>
            Effect.callback<void>((resume) => {
              server.close(() => resume(Effect.void))
            })
        )
        const { port } = Schema.decodeUnknownSync(Schema.Struct({ port: Schema.Number }))(hub.address())

        const endpoint = endpointIn(directory, "probe")
        const secret = "s".repeat(43)
        const handshake = JSON.stringify({
          v: 1,
          endpoint,
          hubUrl: `http://127.0.0.1:${port}`,
          hubToken: "app-token",
          appSecret: secret
        })
        const hubStdin = yield* Layer.build(
          Stdio.layerTest({
            stdin: Stream.make(new TextEncoder().encode(`${handshake}\n`)).pipe(Stream.concat(Stream.never))
          })
        )
        yield* serveAttached({ manifest, handlers, clientDirectory }).pipe(
          Effect.provideContext(hubStdin),
          Effect.forkScoped
        )
        // Every request below comes from the hub, so it carries the spawn's secret.
        const onSocket = (method: string, path: string, headers: Record<string, string>, body?: string) =>
          onEndpoint(endpoint, method, path, { ...headers, [hubHeaders.appSecret]: secret }, body)
        yield* onSocket("GET", "/app/health", {}).pipe(
          Effect.retry({ schedule: Schedule.spaced("20 millis"), times: 100 })
        )

        // The hub's own reads are served to the hub.
        expect((yield* onSocket("GET", "/app/badge", {})).status).toBe(200)
        const served = yield* onSocket("GET", "/app/manifest", {})
        expect(JSON.parse(served.body).client).toEqual({ entry: "client.js", css: [] })

        const caller = JSON.stringify({ login: "viewer", sameNode: false, provenance: "authenticated_remote" })
        const local = { [hubHeaders.listener]: "local" }
        expect((yield* onSocket("GET", "/v1/modules/probe/who", local)).status).toBe(403)
        // The hub names the listener that admitted the request; the descriptor's own `listeners` decide.
        expect((yield* onSocket("GET", "/v1/modules/probe/who", { [hubHeaders.caller]: caller })).status)
          .toBe(403)
        expect(
          (yield* onSocket("GET", "/v1/modules/probe/who", {
            [hubHeaders.caller]: caller,
            [hubHeaders.listener]: "serve"
          })).status
        ).toBe(404)
        const who = yield* onSocket("GET", "/v1/modules/probe/who", { ...local, [hubHeaders.caller]: caller })
        expect(JSON.parse(who.body)).toBe("viewer")

        const grant = "g".repeat(43)
        const job = yield* onSocket("POST", "/v1/modules/probe/job", {
          ...local,
          [hubHeaders.caller]: caller,
          [hubHeaders.grant]: grant,
          "content-type": "application/json"
        }, JSON.stringify({ kind: "noop" }))
        expect(JSON.parse(job.body)).toBe("job-1")
        expect(seen).toEqual([{
          authorization: "Bearer app-token",
          app: "probe",
          body: JSON.stringify({ grant, payload: { kind: "noop" } })
        }])

        const ungranted = yield* onSocket("POST", "/v1/modules/probe/job", {
          ...local,
          [hubHeaders.caller]: caller,
          "content-type": "application/json"
        }, "{}")
        expect(JSON.parse(ungranted.body)).toEqual({ code: "GrantInvalid" })
        expect(seen).toHaveLength(1)
      }).pipe(Effect.scoped))
  })
})

/** One request over loopback TCP, with its response headers. */
const overTcp = (url: string, method: string, headers: Record<string, string>) =>
  Effect.callback<{ readonly status: number; readonly body: string; readonly headers: IncomingHttpHeaders }>(
    (resume) => {
      const outgoing = httpRequest(url, { method, headers }, (incoming) => {
        const chunks: Array<Buffer> = []
        incoming.on("data", (chunk: Buffer) => chunks.push(chunk))
        incoming.on("end", () =>
          resume(Effect.succeed({
            status: incoming.statusCode ?? 0,
            body: Buffer.concat(chunks).toString(),
            headers: incoming.headers
          })))
      })
      outgoing.end()
    }
  )

describe("standalone runner", () => {
  // The sign-in link is the only thing a standalone run prints; it names the port it bound.
  const printed: Array<string> = []
  const testLayer = Layer.mergeAll(
    NodeServices.layer,
    NodeCrypto.layer,
    NodeHttpClient.layerNodeHttp,
    Layer.succeed(BrowserOpener, BrowserOpener.of({ open: () => Effect.void })),
    Stdio.layerTest({
      stdout: () =>
        Sink.forEach((chunk: string | Uint8Array) =>
          Effect.sync(() => {
            printed.push(Buffer.from(chunk).toString())
          })
        )
    })
  )

  it.layer(testLayer, { excludeTestServices: true })((it) => {
    it.effect("admits the owner through the sign-in link and ignores a forged x-hub-caller", () =>
      Effect.gen(function*() {
        const fileSystem = yield* FileSystem.FileSystem
        const directory = yield* fileSystem.makeTempDirectoryScoped({ directory: tmpdir(), prefix: "hub-app-" })
        yield* fileSystem.writeFileString(`${directory}/client.js`, "export default {}\n")
        yield* serveApp(
          { manifest, handlers, clientDirectory: directory },
          { _tag: "Standalone", port: 0, open: false },
          { _tag: "Skip", reason: "test" }
        ).pipe(Effect.forkScoped)
        const link = yield* Effect.sync(() => printed.join("")).pipe(
          Effect.flatMap((text) => {
            const line = text.split("\n").find((candidate) => candidate.startsWith("http://"))
            return line === undefined ? Effect.fail("not yet") : Effect.succeed(line.trim())
          }),
          Effect.retry({ schedule: Schedule.spaced("20 millis"), times: 100 })
        )
        const origin = new URL(link).origin
        const code = new URLSearchParams(new URL(link).hash.slice(1)).get("bootstrap_token") ?? ""
        const forgedCaller = JSON.stringify({ login: "forged", sameNode: true })
        const sameSite = { origin, "sec-fetch-site": "same-origin" }

        // The hub's reads don't exist standalone: no cookie reaches `/app/*`, so nothing there may need one.
        expect((yield* overTcp(`${origin}/app/badge`, "GET", sameSite)).status).toBe(404)
        expect((yield* overTcp(`${origin}/app/needs-you`, "GET", sameSite)).status).toBe(404)

        const anonymous = yield* overTcp(`${origin}/api/v1/modules/probe/who`, "GET", {
          ...sameSite,
          [hubHeaders.caller]: forgedCaller
        })
        expect([anonymous.status, JSON.parse(anonymous.body)]).toEqual([403, { code: "unauthorized" }])

        const spent = yield* overTcp(`${origin}/auth/bootstrap`, "POST", {
          ...sameSite,
          authorization: `Bearer ${code}`
        })
        expect(spent.status).toBe(200)
        const cookie = [spent.headers["set-cookie"] ?? []].flat()[0]?.split(";")[0] ?? ""

        const owner = yield* overTcp(`${origin}/api/v1/modules/probe/who`, "GET", {
          ...sameSite,
          cookie,
          [hubHeaders.caller]: forgedCaller
        })
        expect(owner.status).toBe(200)
        expect(JSON.parse(owner.body)).toBe(userInfo().username)
      }).pipe(Effect.scoped))
  })
})
