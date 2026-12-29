/** Isolated application over real engine logic and fake providers. Controls never encode API replies. */
import { NodeCrypto, NodeFileSystem, NodeHttpServer, NodePath, NodeRuntime, NodeServices } from "@effect/platform-node"
import * as OwnerSession from "@knpkv/browser-pairing/owner-session"
import { ReconcileService } from "@knpkv/jira-clockify"
import { FAKE_HOME, makeFakeHeadless } from "@knpkv/jira-clockify/testing.js"
import { Config, Effect, Layer, Queue, Ref, Schema } from "effect"
import { Etag, HttpPlatform, HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"
import { createServer } from "node:http"
import { apiApplication, StaticRouter } from "../../src/server/HttpApplication.js"
import { makeOwnerSession } from "../../src/server/OwnerSession.js"

// This executable composes isolated engine services and a real loopback HTTP listener.
// @effect-diagnostics strictEffectProvide:off
/** The port Playwright picked for this run; the fixture binds it and every URL it prints uses it. */
const BrowserPort = Config.Int("JCF_WEB_BROWSER_PORT")
const mondays = ["2026-09-07", "2026-09-14"]
type Hold = "hold" | "hold-start" | null
type Command = "activity" | "finish"

const Scenario = Schema.NullOr(Schema.Literals(["seconds", "whole-minutes", "sub-hour-seconds", "overlap"]))
type Scenario = typeof Scenario.Type

/** Two evidence blocks per week, including their five-minute trailing presence. */
const transcriptsFor = (hours: ReadonlyArray<number>, firstBlockSeconds = 3600) =>
  Object.fromEntries(mondays.flatMap((day) =>
    hours.map((hour) => {
      const id = `${day}-${hour}`
      const start = new Date(`${day}T${String(hour).padStart(2, "0")}:00:00`).getTime()
      const activeSeconds = hour === 11 ? firstBlockSeconds - 300 : 3300
      const eventCount = Math.ceil(activeSeconds / 60) + 1
      return [
        `repo/${id}.jsonl`,
        Array.from({ length: eventCount }, (_, minute) =>
          JSON.stringify({
            cwd: `${FAKE_HOME}/dev/work/repo`,
            gitBranch: "feature/PROJ-123",
            isSidechain: false,
            message: { content: "Implement PROJ-123", role: "user" },
            sessionId: id,
            timestamp: new Date(start + Math.min(minute * 60, activeSeconds) * 1000).toISOString(),
            type: "user",
            uuid: `${id}-${minute}`,
            version: "9.9.9"
          })).join("\n")
      ]
    })
  ))

/** Every reset owns fresh providers, retained plans and one-time credentials. */
const makeFixture = Effect.fn("BrowserFixture.make")(function*(
  origin: string,
  seed: boolean = true,
  savedEditing: boolean = false,
  scenario: Scenario = null,
  jiraConnected: boolean = true
) {
  const next = yield* Ref.make<Hold>(null)
  const pending = yield* Ref.make<Queue.Queue<Command> | null>(null)
  const security = yield* makeOwnerSession(origin)
  const fake = makeFakeHeadless({
    jiraLoggedIn: jiraConnected,
    config: { sessionRoots: [`${FAKE_HOME}/dev/work`], sessionOwnership: "any" },
    describer: () => "Improved weekly time review and tested approval behavior",
    transcripts: transcriptsFor(
      savedEditing ? [9, 11, 14] : [11, 14],
      scenario === "seconds"
        ? 5027
        : scenario === "whole-minutes"
        ? 4980
        : scenario === "sub-hour-seconds"
        ? 3027
        : 3600
    ),
    clockifyEntries: [
      ...(scenario === "overlap" ? [] : mondays.map((day) => ({
        description: "[PROJ-123] Review weekly time",
        start: new Date(`${day}T09:00:00`).toISOString(),
        end: new Date(`${day}T10:00:00`).toISOString()
      }))),
      ...(scenario === "overlap" ?
        mondays.map((day) => ({
          description: "[PROJ-123] Review weekly time",
          start: new Date(`${day}T11:00:00`).toISOString(),
          end: new Date(`${day}T11:30:00`).toISOString()
        })) :
        []),
      ...(savedEditing ?
        [{
          id: "unkeyed",
          description: "Planning without a ticket",
          start: new Date("2026-09-07T11:00:00").toISOString(),
          end: new Date("2026-09-07T12:00:00").toISOString()
        }, {
          id: "overnight",
          description: "Overnight operation",
          start: new Date("2026-09-07T23:30:00").toISOString(),
          end: new Date("2026-09-08T00:30:00").toISOString()
        }] :
        [])
    ],
    jiraWorklogs: {
      "PROJ-123": mondays.flatMap((day) => [
        ...(scenario === "overlap"
          ? []
          : [{ started: new Date(`${day}T09:00:00`).toISOString(), timeSpentSeconds: 3600 }]),
        ...(scenario === "overlap"
          ? [{ started: new Date(`${day}T11:00:00`).toISOString(), timeSpentSeconds: 1800 }]
          : [])
      ])
    }
  })
  // Keep fixture filesystem and credentials inside the engine. Static assets use the host platform.
  const engine = Layer.effect(
    ReconcileService.ReconcileService,
    Effect.gen(function*() {
      const reconcile = yield* ReconcileService.ReconcileService
      const controlled = ReconcileService.ReconcileService.of({
        ...reconcile,
        proposeFromSessions: (period, options) =>
          Effect.gen(function*() {
            const hold = yield* Ref.getAndSet(next, null)
            if (hold !== null) {
              const commands = yield* Queue.unbounded<Command>()
              yield* Ref.set(pending, commands)
              const report = (event: ReconcileService.SessionProposalProgress) =>
                options?.onProgress?.(event) ?? Effect.void
              const activity = (kind: "status" | "text" | "request" | "response", text: string) =>
                report({ _tag: "AgentActivity", batch: 1, batches: 2, kind, text })
              const output = Effect.forEach(
                ["Checking session context. ", "Matched PROJ-5662."],
                (text) => activity("text", text)
              )
              yield* report({
                _tag: "SessionAttributed",
                done: 2,
                total: 8,
                gitBranch: "main",
                cwd: `${FAKE_HOME}/dev/work/repo`,
                outcome: { _tag: "Placed", ticketKey: "PROJ-5662", confidence: 1 }
              })
              if (hold === "hold-start") {
                yield* activity("request", "Match the session about PROJ-5662 using its supplied evidence.")
                yield* activity("status", "Agent started")
              } else yield* output
              let outputs = 0
              while (true) {
                const command = yield* Queue.take(commands)
                if (command === "finish") break
                if (outputs === 0) yield* output
                else {
                  yield* activity("response", "{\"answers\":[{\"ticketKey\":\"PROJ-5662\"}]}")
                  yield* activity("status", "Answer received")
                }
                outputs += 1
              }
              yield* Ref.set(pending, null)
            }
            return yield* reconcile.proposeFromSessions(period, options)
          })
      })
      return controlled
    })
  ).pipe(Layer.provideMerge(fake.layer))
  const app = Layer.mergeAll(
    apiApplication.pipe(Layer.provide(engine)),
    // The built client is a host file; the fake engine's in-memory FileSystem would hide it.
    StaticRouter.pipe(Layer.provide(Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)))
  ).pipe(
    Layer.provideMerge(Layer.succeed(OwnerSession.OwnerSession, security)),
    Layer.provide(Etag.layer),
    Layer.provide(HttpPlatform.layer.pipe(Layer.provide(Layer.merge(NodeServices.layer, NodeCrypto.layer)))),
    Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer))
  )
  const web = HttpRouter.toWebHandler(app, { disableLogger: true })
  // A fixture that cannot serve the built client fails here, not as a Playwright webServer timeout.
  yield* Effect.promise(async () => {
    const response = await web.handler(new Request(`${origin}/`))
    return { body: await response.text(), status: response.status }
  }).pipe(Effect.flatMap((root) =>
    root.status === 200 && root.body.includes("<div id=")
      ? Effect.void
      : Effect.die(new Error(`fixture does not serve dist/client: GET / -> ${root.status}`))
  ))
  // Seed by reading through the real routes. Saved plans, IDs and JSON codecs remain application-owned.
  yield* Effect.forEach(
    seed ? mondays : [],
    (monday) =>
      // Without Jira there is no Jira-only week to seed.
      Effect.forEach(jiraConnected ? ["both", "jira", "clockify"] : ["both", "clockify"], (scope) =>
        Effect.promise(async () => {
          const response = await web.handler(
            new Request(`${origin}/api/week/?monday=${monday}&only=${scope}`, {
              headers: { cookie: security.sessionCookie }
            })
          )
          const body = await response.text()
          if (response.status !== 200) {
            return { status: response.status, body }
          }
          return null
        }).pipe(Effect.flatMap((failure) =>
          failure === null ? Effect.void : Effect.die(failure)
        )))
  ).pipe(Effect.onError(() => Effect.promise(() => web.dispose())))
  const code = yield* security.mintBootstrapCode
  return {
    web,
    url: OwnerSession.bootstrapUrl(origin, code),
    observations: Effect.sync(() => ({
      clockifyWrites: fake.world.createdClockifyEntries.length,
      jiraWrites: fake.world.jiraWorklogs.length,
      clockifyWriteSeconds: fake.world.createdClockifyEntries.map((entry) =>
        entry.end === undefined ? 0 : (new Date(entry.end).getTime() - new Date(entry.start).getTime()) / 1000
      ),
      jiraWriteSeconds: fake.world.jiraWorklogs.map((entry) => entry.timeSpentSeconds),
      transcriptReads: fake.world.transcriptReads.length,
      describeCalls: fake.world.describeBatches.length,
      clockifyUpdates: fake.world.updatedClockifyEntries,
      jiraUpdates: fake.world.updatedJiraWorklogs
    })),
    hold: (mode: Hold) => Ref.set(next, mode),
    command: (command: Command) =>
      Ref.get(pending).pipe(
        Effect.flatMap((queue) => queue === null ? Effect.void : Queue.offer(queue, command).pipe(Effect.asVoid))
      )
  }
})

const run = Effect.gen(function*() {
  const port = yield* BrowserPort
  const origin = `http://127.0.0.1:${port}`
  let fixture = yield* makeFixture(origin)
  yield* Effect.addFinalizer(() => Effect.promise(() => fixture.web.dispose()))
  const routes = HttpRouter.use((router) =>
    Effect.gen(function*() {
      yield* router.add(
        "GET",
        "/__test/observations",
        Effect.suspend(() => fixture.observations).pipe(
          Effect.flatMap((observations) => HttpServerResponse.json(observations))
        )
      )
      yield* router.add(
        "POST",
        "/__test/reset",
        Effect.gen(function*() {
          const request = yield* HttpServerRequest.HttpServerRequest
          const seed = new URL(request.url, origin).searchParams.get("seed") !== "false"
          yield* Effect.promise(() => fixture.web.dispose())
          const parameters = new URL(request.url, origin).searchParams
          const scenario = Schema.decodeUnknownSync(Scenario)(parameters.get("scenario"))
          fixture = yield* makeFixture(
            origin,
            seed,
            parameters.get("savedEditing") === "true",
            scenario,
            parameters.get("jira") !== "off"
          )
          return yield* HttpServerResponse.json({ url: fixture.url })
        })
      )
      yield* router.add(
        "GET",
        "/__test/hold",
        Effect.suspend(() => fixture.hold("hold")).pipe(Effect.as(HttpServerResponse.text("ok")))
      )
      yield* router.add(
        "GET",
        "/__test/hold-start",
        Effect.suspend(() => fixture.hold("hold-start")).pipe(Effect.as(HttpServerResponse.text("ok")))
      )
      yield* router.add(
        "GET",
        "/__test/activity",
        Effect.suspend(() => fixture.command("activity")).pipe(Effect.as(HttpServerResponse.text("ok")))
      )
      yield* router.add(
        "GET",
        "/__test/finish",
        Effect.suspend(() => fixture.command("finish")).pipe(Effect.as(HttpServerResponse.text("ok")))
      )
      // Adapt requests only. The real application owns bootstrap, cookies, CSRF, codecs and streaming.
      yield* router.add(
        "*",
        "/*",
        Effect.gen(function*() {
          const incoming = yield* HttpServerRequest.HttpServerRequest
          const controller = new AbortController()
          yield* Effect.addFinalizer(() => Effect.sync(() => controller.abort()))
          const request = yield* HttpServerRequest.toWeb(incoming, { signal: controller.signal })
          const response = yield* Effect.promise(() => fixture.web.handler(request))
          return HttpServerResponse.fromWeb(response)
        })
      )
    })
  )
  return yield* Layer.launch(
    HttpRouter.serve(routes).pipe(
      Layer.provide(NodeHttpServer.layerServer(createServer, { host: "127.0.0.1", port })),
      Layer.provide(Etag.layer),
      Layer.provide(HttpPlatform.layer.pipe(Layer.provide(NodeServices.layer))),
      Layer.provide(NodeServices.layer)
    )
  )
})

NodeRuntime.runMain(run.pipe(Effect.scoped, Effect.provide([NodeServices.layer, NodeCrypto.layer])))
