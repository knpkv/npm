import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem"
import * as NodePath from "@effect/platform-node/NodePath"
import { describe, expect, it, layer } from "@effect/vitest"
import {
  Cause,
  ConfigProvider,
  Deferred,
  Effect,
  Exit,
  Fiber,
  FileSystem,
  Layer,
  Logger,
  Path,
  Predicate,
  Schema,
  Sink,
  Stream
} from "effect"
import * as PlatformError from "effect/PlatformError"
import * as ChildProcess from "effect/process/ChildProcess"
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner"
import * as TestClock from "effect/testing/TestClock"
import { streamEvents } from "../src/index.js"
import { makeStreamOutputSchemaFile } from "../src/internal/outputSchema.js"

const nodeFileSystemAndPath = Layer.merge(NodeFileSystem.layer, NodePath.layer)

const fakeProcessLayer = (
  calls: Array<ChildProcess.Command>,
  stdout: Stream.Stream<Uint8Array>,
  exitCode: Effect.Effect<ChildProcessSpawner.ExitCode> = Effect.succeed(ChildProcessSpawner.ExitCode(0)),
  options?: {
    readonly kills?: Array<"killed">
    readonly releases?: Array<"released">
    readonly running?: { value: boolean }
    readonly stderr?: Stream.Stream<Uint8Array>
  }
): Layer.Layer<ChildProcessSpawner.ChildProcessSpawner> =>
  Layer.succeed(
    ChildProcessSpawner.ChildProcessSpawner,
    ChildProcessSpawner.make((command) => {
      calls.push(command)
      const handle = ChildProcessSpawner.makeHandle({
        all: stdout,
        exitCode,
        exitStatus: Effect.map(exitCode, (code) => ({ _tag: "Exited", code })),
        getInputFd: () => Sink.drain,
        getOutputFd: () => Stream.empty,
        isRunning: Effect.sync(() => options?.running?.value ?? false),
        kill: () =>
          Effect.sync(() => {
            if (options?.running !== undefined) options.running.value = false
            options?.kills?.push("killed")
          }),
        pid: ChildProcessSpawner.ProcessId(42),
        stderr: options?.stderr ?? Stream.empty,
        stdin: Sink.drain,
        stdout,
        unref: Effect.succeed(Effect.void)
      })
      const acquire = Effect.sync(() => {
        if (options?.running !== undefined) options.running.value = true
        return handle
      })
      return options?.releases === undefined
        ? acquire
        : Effect.acquireRelease(
          acquire,
          () =>
            Effect.sync(() => {
              if (options.running?.value === true) {
                options.running.value = false
                options.kills?.push("killed")
              }
              options.releases?.push("released")
            })
        )
    })
  )

const expectProviderPhase = (
  error: { readonly reason: unknown },
  phase: "configuration" | "process" | "protocol" | "timeout"
) => {
  expect(error.reason).toMatchObject({
    _tag: "InternalProviderError",
    metadata: { "codex-cli": { phase } }
  })
}

describe("streamEvents", () => {
  it.effect("keeps ordinary streams filesystem-free", () =>
    Effect.gen(function*() {
      const ordinaryCalls: Array<ChildProcess.Command> = []
      yield* streamEvents({ cwd: "/workspace", prompt: "Start" }).pipe(
        Stream.provide(fakeProcessLayer(
          ordinaryCalls,
          Stream.make("{\"type\":\"turn.completed\"}\n").pipe(Stream.encodeText)
        )),
        Stream.runDrain
      )
      expect(ordinaryCalls).toHaveLength(1)
    }))

  it.effect("streams every validated raw event including native tool calls", () =>
    Effect.gen(function*() {
      const calls: Array<ChildProcess.Command> = []
      const threadStarted = "{\"type\":\"thread.started\",\"thread_id\":\"thread-1\"}"
      const toolStarted = "{\"type\":\"item.started\",\"item\":{\"type\":\"command_execution\",\"command\":\"pwd\"}}"
      const toolCompleted =
        "{\"type\":\"item.completed\",\"item\":{\"type\":\"command_execution\",\"status\":\"completed\"}}"
      const turnCompleted = "{\"type\":\"turn.completed\"}"
      const lines = [threadStarted, toolStarted, toolCompleted, turnCompleted]
      const releases: Array<"released"> = []
      const stdout = Stream.make(
        `${threadStarted}\n${toolStarted.slice(0, 35)}`,
        `${toolStarted.slice(35)}\n${toolCompleted}\n${turnCompleted}\n`
      ).pipe(Stream.encodeText)

      const events = yield* streamEvents({ cwd: "/workspace", prompt: "Run pwd" }).pipe(
        Stream.provide(fakeProcessLayer(calls, stdout, undefined, { releases })),
        Stream.runCollect
      )

      expect(Array.from(events)).toEqual(lines)
      expect(releases).toEqual(["released"])
      const command = calls[0]
      expect(command === undefined ? undefined : ChildProcess.isStandardCommand(command)).toBe(true)
      if (command !== undefined && ChildProcess.isStandardCommand(command)) {
        expect(command.args).toContain("--json")
        expect(command.args).toContain("--ephemeral")
        expect(command.args).toContain("read-only")
        expect(command.args).not.toContain("--cd")
        expect(command.options.cwd).toBe("/workspace")
      }
    }))

  it.effect("passes a scoped native output schema to streamed turns", () =>
    Effect.gen(function*() {
      const calls: Array<ChildProcess.Command> = []
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      yield* streamEvents({
        cwd: "/workspace",
        outputSchema: Schema.Struct({ findings: Schema.Tuple([]), explanation: Schema.String }),
        prompt: "Explain the patch"
      }).pipe(
        Stream.provide(fakeProcessLayer(
          calls,
          Stream.make("{\"type\":\"turn.completed\"}\n").pipe(Stream.encodeText)
        )),
        Stream.runDrain
      )

      const command = calls[0]
      expect(command !== undefined && ChildProcess.isStandardCommand(command)).toBe(true)
      if (command !== undefined && ChildProcess.isStandardCommand(command)) {
        const schemaIndex = command.args.indexOf("--output-schema")
        expect(schemaIndex).toBeGreaterThan(-1)
        const schemaFile = command.args[schemaIndex + 1]
        expect(schemaFile).toMatch(/ai-codex-output-.*\.json$/u)
        if (Predicate.isString(schemaFile)) {
          expect(yield* fileSystem.exists(schemaFile)).toBe(false)
          expect(yield* fileSystem.exists(path.dirname(schemaFile))).toBe(false)
        }
      }
    }).pipe(
      // This Vitest Effect is the entry point that owns the complete filesystem layer lifetime.
      // @effect-diagnostics-next-line strictEffectProvide:off
      Effect.provide(nodeFileSystemAndPath)
    ))

  it.effect("rejects schemas whose provider representation needs a different codec", () =>
    Effect.gen(function*() {
      const fileSystem = yield* FileSystem.FileSystem
      const result = yield* makeStreamOutputSchemaFile(
        fileSystem,
        Schema.Struct({ maybe: Schema.optional(Schema.String) })
      ).pipe(Effect.exit)

      if (Exit.isSuccess(result)) {
        yield* result.value.cleanup
      }
      expect(Exit.isFailure(result)).toBe(true)
      if (Exit.isFailure(result)) {
        expect(result.cause.reasons.find(Cause.isFailReason)?.error).toMatchObject({
          _tag: "CodexTransportError",
          phase: "configuration"
        })
      }
    }).pipe(
      // This Vitest Effect is the entry point that owns the complete filesystem layer lifetime.
      // @effect-diagnostics-next-line strictEffectProvide:off
      Effect.provide(nodeFileSystemAndPath)
    ))

  it.effect("rewrites Effect refinements to Codex-compatible schema keywords", () =>
    Effect.gen(function*() {
      const fileSystem = yield* FileSystem.FileSystem
      const contents = yield* Effect.acquireUseRelease(
        makeStreamOutputSchemaFile(
          fileSystem,
          Schema.Struct({
            findings: Schema.Array(Schema.Struct({ id: Schema.String })).check(Schema.isMaxLength(0)),
            verdict: Schema.String.check(Schema.isNonEmpty())
          })
        ),
        ({ path }) => fileSystem.readFileString(path),
        ({ cleanup }) => cleanup
      )

      expect(contents).toContain("\"maxItems\":0")
      expect(contents).not.toContain("\"allOf\"")
    }).pipe(
      // This Vitest Effect is the entry point that owns the complete filesystem layer lifetime.
      // @effect-diagnostics-next-line strictEffectProvide:off
      Effect.provide(NodeFileSystem.layer)
    ))

  it.effect("emits the first event without waiting for process completion", () =>
    Effect.gen(function*() {
      const calls: Array<ChildProcess.Command> = []
      const releases: Array<"released"> = []
      const stdout = Stream.make("{\"type\":\"turn.started\"}\n").pipe(
        Stream.encodeText,
        Stream.concat(Stream.never)
      )

      const events = yield* streamEvents({ cwd: "/workspace", prompt: "Start" }).pipe(
        Stream.provide(fakeProcessLayer(calls, stdout, Effect.never, { releases })),
        Stream.take(1),
        Stream.runCollect
      )

      expect(Array.from(events)).toEqual(["{\"type\":\"turn.started\"}"])
      expect(releases).toEqual(["released"])
    }))

  it.effect("terminates and releases a live process when its consumer is interrupted", () =>
    Effect.gen(function*() {
      const calls: Array<ChildProcess.Command> = []
      const firstEvent = yield* Deferred.make<void>()
      const kills: Array<"killed"> = []
      const releases: Array<"released"> = []
      const running = { value: false }
      const stdout = Stream.make("{\"type\":\"turn.started\"}\n").pipe(
        Stream.encodeText,
        Stream.concat(Stream.never)
      )
      const fiber = yield* streamEvents({ cwd: "/workspace", prompt: "Start" }).pipe(
        Stream.provide(fakeProcessLayer(calls, stdout, Effect.never, {
          kills,
          releases,
          running,
          stderr: Stream.never
        })),
        Stream.tap(() => Deferred.succeed(firstEvent, void 0)),
        Stream.runDrain,
        Effect.forkChild({ startImmediately: true })
      )

      yield* Deferred.await(firstEvent)
      expect(running.value).toBe(true)
      expect(kills).toEqual([])
      expect(releases).toEqual([])

      yield* Fiber.interrupt(fiber)

      expect(running.value).toBe(false)
      expect(kills).toEqual(["killed"])
      expect(releases).toEqual(["released"])
    }))

  it.effect("uses the isolated environment for native event streams", () =>
    Effect.gen(function*() {
      const calls: Array<ChildProcess.Command> = []
      yield* streamEvents({
        cwd: "/workspace",
        environment: { CUSTOM_PROVIDER_KEY: "custom-provider-key" },
        prompt: "Start"
      }).pipe(
        Stream.provide(fakeProcessLayer(
          calls,
          Stream.make("{\"type\":\"turn.completed\"}\n").pipe(Stream.encodeText)
        )),
        Stream.provide(ConfigProvider.layer(ConfigProvider.fromEnv({
          env: {
            AWS_SECRET_ACCESS_KEY: "aws-secret-canary",
            CODEX_API_KEY: "codex-api-key",
            HOME: "/home/reviewer",
            PATH: "/reviewed/bin"
          }
        }))),
        Stream.runDrain
      )

      const command = calls[0]
      expect(command !== undefined && ChildProcess.isStandardCommand(command)).toBe(true)
      if (command !== undefined && ChildProcess.isStandardCommand(command)) {
        expect(command.options.extendEnv).toBe(false)
        expect(command.options.env).toEqual({
          CODEX_API_KEY: "codex-api-key",
          CUSTOM_PROVIDER_KEY: "custom-provider-key",
          HOME: "/home/reviewer",
          PATH: "/reviewed/bin"
        })
        expect(command.options.env).not.toHaveProperty("AWS_SECRET_ACCESS_KEY")
      }
    }))

  it.effect("maps environment provider failures before spawning native event streams", () =>
    Effect.gen(function*() {
      const calls: Array<ChildProcess.Command> = []
      const failingProvider = ConfigProvider.make(() =>
        Effect.fail(new ConfigProvider.SourceError({ message: "environment unavailable" }))
      )
      const error = yield* streamEvents({ cwd: "/workspace", prompt: "Start" }).pipe(
        Stream.provide(fakeProcessLayer(calls, Stream.empty)),
        Stream.provide(ConfigProvider.layer(failingProvider)),
        Stream.runDrain,
        Effect.flip
      )

      expectProviderPhase(error, "configuration")
      expect(calls).toHaveLength(0)
    }))

  it.effect("accepts a multibyte prompt exactly at its UTF-8 byte limit", () =>
    Effect.gen(function*() {
      const calls: Array<ChildProcess.Command> = []
      const stdout = Stream.make("{\"type\":\"turn.completed\"}\n").pipe(Stream.encodeText)

      yield* streamEvents({ cwd: "/workspace", maxPromptBytes: 4, prompt: "éé" }).pipe(
        Stream.provide(fakeProcessLayer(calls, stdout)),
        Stream.runDrain
      )

      expect(calls).toHaveLength(1)
    }))

  it.effect("rejects an oversized multibyte prompt before spawning", () =>
    Effect.gen(function*() {
      const calls: Array<ChildProcess.Command> = []
      const exit = yield* streamEvents({ cwd: "/workspace", maxPromptBytes: 3, prompt: "éé" }).pipe(
        Stream.provide(fakeProcessLayer(calls, Stream.empty)),
        Stream.runDrain,
        Effect.exit
      )

      expect(Exit.isFailure(exit)).toBe(true)
      expect(calls).toHaveLength(0)
    }))

  it.effect("rejects malformed JSONL through the typed error channel", () =>
    Effect.gen(function*() {
      const calls: Array<ChildProcess.Command> = []
      const releases: Array<"released"> = []
      const error = yield* streamEvents({ cwd: "/workspace", prompt: "Start" }).pipe(
        Stream.provide(fakeProcessLayer(
          calls,
          Stream.make("not-json\n").pipe(Stream.encodeText),
          undefined,
          { releases }
        )),
        Stream.runDrain,
        Effect.flip
      )

      expectProviderPhase(error, "protocol")
      expect(releases).toEqual(["released"])
    }))

  it.effect("rejects valid JSON that is not a Codex event", () =>
    Effect.gen(function*() {
      const calls: Array<ChildProcess.Command> = []
      const releases: Array<"released"> = []
      const error = yield* streamEvents({ cwd: "/workspace", prompt: "Start" }).pipe(
        Stream.provide(fakeProcessLayer(calls, Stream.make("42\n").pipe(Stream.encodeText), undefined, { releases })),
        Stream.runDrain,
        Effect.flip
      )

      expectProviderPhase(error, "protocol")
      expect(releases).toEqual(["released"])
    }))

  it.effect("times out and releases a never-ending process", () =>
    Effect.gen(function*() {
      const calls: Array<ChildProcess.Command> = []
      const releases: Array<"released"> = []
      const fiber = yield* streamEvents({ cwd: "/workspace", prompt: "Wait", timeout: "1 second" }).pipe(
        Stream.provide(fakeProcessLayer(calls, Stream.never, Effect.never, {
          releases,
          stderr: Stream.never
        })),
        Stream.runDrain,
        Effect.forkChild({ startImmediately: true })
      )

      yield* Effect.yieldNow
      yield* TestClock.adjust("1 second")
      const error = yield* Fiber.join(fiber).pipe(Effect.flip)

      expect(calls).toHaveLength(1)
      expectProviderPhase(error, "timeout")
      expect(releases).toEqual(["released"])
    }))

  it.effect("fails and releases when stdout exceeds its bound", () =>
    Effect.gen(function*() {
      const calls: Array<ChildProcess.Command> = []
      const releases: Array<"released"> = []
      const error = yield* streamEvents({
        cwd: "/workspace",
        maxOutputBytes: 4,
        prompt: "Start"
      }).pipe(
        Stream.provide(fakeProcessLayer(
          calls,
          Stream.make("{\"type\":\"turn.started\"}\n").pipe(Stream.encodeText),
          undefined,
          { releases }
        )),
        Stream.runDrain,
        Effect.flip
      )

      expectProviderPhase(error, "process")
      expect(releases).toEqual(["released"])
    }))

  it.effect("fails and releases when stderr exceeds its bound", () =>
    Effect.gen(function*() {
      const calls: Array<ChildProcess.Command> = []
      const releases: Array<"released"> = []
      const error = yield* streamEvents({
        cwd: "/workspace",
        maxStderrBytes: 4,
        prompt: "Start"
      }).pipe(
        Stream.provide(fakeProcessLayer(calls, Stream.never, Effect.never, {
          releases,
          stderr: Stream.make("stderr overflow").pipe(Stream.encodeText)
        })),
        Stream.runDrain,
        Effect.flip
      )

      expectProviderPhase(error, "process")
      expect(releases).toEqual(["released"])
    }))

  it.effect("reports a non-zero exit after emitted events and releases", () =>
    Effect.gen(function*() {
      const calls: Array<ChildProcess.Command> = []
      const releases: Array<"released"> = []
      const error = yield* streamEvents({ cwd: "/workspace", prompt: "Start" }).pipe(
        Stream.provide(fakeProcessLayer(
          calls,
          Stream.make("{\"type\":\"turn.started\"}\n").pipe(Stream.encodeText),
          Effect.succeed(ChildProcessSpawner.ExitCode(9)),
          {
            releases,
            stderr: Stream.make("provider failed").pipe(Stream.encodeText)
          }
        )),
        Stream.runDrain,
        Effect.flip
      )

      expectProviderPhase(error, "process")
      expect(releases).toEqual(["released"])
    }))
})

layer(nodeFileSystemAndPath)("Codex output schema cleanup", (it) => {
  it.effect("logs a schema directory it could not remove, and still completes the cleanup", () =>
    Effect.gen(function*() {
      const fileSystem = yield* FileSystem.FileSystem
      const stuck = FileSystem.FileSystem.of({
        ...fileSystem,
        remove: (target) =>
          Effect.fail(
            PlatformError.systemError({
              _tag: "PermissionDenied",
              module: "test",
              method: "remove",
              pathOrDescriptor: target
            })
          )
      })
      const warnings: Array<string> = []
      const logger = Logger.make<unknown, void>((entry) => {
        if (entry.logLevel === "Warn") warnings.push(String(entry.message))
      })
      const paths = yield* Path.Path
      // The real directory is removed by the scope, registered as soon as it exists, so a failing
      // assertion below cannot leak it.
      const file = yield* Effect.acquireRelease(
        makeStreamOutputSchemaFile(stuck, Schema.Struct({ verdict: Schema.String })),
        (created) => fileSystem.remove(paths.dirname(created.path), { recursive: true }).pipe(Effect.orDie)
      )
      yield* file.cleanup.pipe(Effect.withLogger(logger))
      expect(warnings.join("\n")).toContain("Could not remove the Codex output schema directory")
    }).pipe(Effect.scoped))
})
