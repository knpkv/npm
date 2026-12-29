import * as NodeServices from "@effect/platform-node/NodeServices"
import { describe, expect, it } from "@effect/vitest"
import { Clock, Duration, Effect, Exit, Fiber, Option, Sink, Stream } from "effect"
import * as FileSystem from "effect/FileSystem"
import * as PlatformError from "effect/PlatformError"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { TestClock } from "effect/testing"

import * as Clipboard from "../src/Clipboard.js"

type Outcome =
  | { readonly _tag: "exit"; readonly code: number }
  | { readonly _tag: "missing" }
  | { readonly _tag: "killed" }
  | { readonly _tag: "hangs" }

const systemError = (description: string) =>
  new PlatformError.PlatformError(
    new PlatformError.SystemError({ _tag: "Unknown", module: "ChildProcess", method: "spawn", description })
  )

const handle = (exitCode: ChildProcessSpawner.ChildProcessHandle["exitCode"], onUnref: () => void) =>
  ChildProcessSpawner.makeHandle({
    all: Stream.empty,
    exitCode,
    exitStatus: Effect.map(exitCode, (code) => ({ _tag: "Exited", code })),
    getInputFd: () => Sink.drain,
    getOutputFd: () => Stream.empty,
    isRunning: Effect.succeed(false),
    kill: () => Effect.void,
    pid: ChildProcessSpawner.ProcessId(7),
    stderr: Stream.empty,
    stdin: Sink.drain,
    stdout: Stream.empty,
    unref: Effect.sync(() => {
      onUnref()
      return Effect.void
    })
  })

const exitWith = (outcome: Outcome) => {
  switch (outcome._tag) {
    case "exit":
      return Effect.succeed(ChildProcessSpawner.ExitCode(outcome.code))
    case "killed":
      return Effect.fail(systemError("process killed by SIGKILL"))
    case "hangs":
      return Effect.never
    case "missing":
      return Effect.die("a missing helper never gets a handle")
  }
}

interface Spawned {
  readonly line: string
  readonly stdin: string
}

const stdinText = (command: ChildProcess.StandardCommand) =>
  Stream.isStream(command.options.stdin)
    ? command.options.stdin.pipe(Stream.decodeText(), Stream.mkString, Effect.orDie)
    : Effect.succeed("")

/** Runs `copyText` against a host where each helper has the given outcome; unlisted helpers are missing. */
const copyOn = (host: Readonly<Record<string, Outcome>>) => {
  const spawned: Array<Spawned> = []
  const unrefed: Array<string> = []
  const spawner = ChildProcessSpawner.make((command) =>
    Effect.gen(function*() {
      if (command._tag !== "StandardCommand") return yield* Effect.die("unexpected piped command")
      spawned.push({ line: [command.command, ...command.args].join(" "), stdin: yield* stdinText(command) })
      const outcome = host[command.command] ?? { _tag: "missing" }
      if (outcome._tag === "missing") return yield* systemError(`spawn ${command.command} ENOENT`)
      return handle(exitWith(outcome), () => unrefed.push(command.command))
    })
  )
  return Clipboard.copyText("https://example.invalid/pr/42").pipe(
    Effect.exit,
    Effect.map((exit) => ({ exit, spawned, unrefed })),
    Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner)
  )
}

describe("Clipboard.copyText", () => {
  it.effect("copies with the first helper that exits 0, releases only it, and runs none after it", () =>
    Effect.gen(function*() {
      const { exit, spawned, unrefed } = yield* copyOn({
        pbcopy: { _tag: "exit", code: 0 },
        xclip: { _tag: "exit", code: 0 }
      })

      expect(Exit.isSuccess(exit)).toBe(true)
      expect(spawned).toEqual([{ line: "pbcopy", stdin: "https://example.invalid/pr/42" }])
      expect(unrefed).toEqual(["pbcopy"])
    }))

  it.effect("reaches wl-copy on a Wayland-only host", () =>
    Effect.gen(function*() {
      const { exit, spawned } = yield* copyOn({ "wl-copy": { _tag: "exit", code: 0 } })

      expect(Exit.isSuccess(exit)).toBe(true)
      expect(spawned.map((entry) => entry.line)).toEqual(["pbcopy", "wl-copy"])
    }))

  it.effect("passes over helpers that are missing or exit non-zero, in order, to reach clip.exe", () =>
    Effect.gen(function*() {
      const { exit, spawned, unrefed } = yield* copyOn({
        "wl-copy": { _tag: "exit", code: 1 },
        "clip.exe": { _tag: "exit", code: 0 }
      })

      expect(Exit.isSuccess(exit)).toBe(true)
      expect(spawned.map((entry) => entry.line)).toEqual([
        "pbcopy",
        "wl-copy",
        "xclip -selection clipboard",
        "clip.exe"
      ])
      expect(new Set(spawned.map((entry) => entry.stdin))).toEqual(new Set(["https://example.invalid/pr/42"]))
      expect(unrefed).toEqual(["clip.exe"])
    }))

  it.effect("fails with every helper's reason, causes included, when none of them copied", () =>
    Effect.gen(function*() {
      const { exit, unrefed } = yield* copyOn({ "wl-copy": { _tag: "killed" }, xclip: { _tag: "exit", code: 1 } })

      const attempts = Option.match(Exit.findErrorOption(exit), {
        onNone: () => [],
        onSome: (error) => error.attempts
      })
      expect(attempts).toHaveLength(4)
      expect(attempts[0]).toMatch(/^pbcopy: .*spawn pbcopy ENOENT/)
      expect(attempts[1]).toMatch(/^wl-copy: .*SIGKILL/)
      expect(attempts[2]).toBe("xclip exited 1")
      expect(attempts[3]).toMatch(/^clip\.exe: .*ENOENT/)
      expect(unrefed).toEqual([])
    }))

  it.effect("stops a helper that hangs and tries the next one", () =>
    Effect.gen(function*() {
      const fiber = yield* Effect.forkChild(copyOn({ pbcopy: { _tag: "hangs" }, "wl-copy": { _tag: "exit", code: 0 } }))
      yield* TestClock.adjust(Clipboard.helperTimeout)
      const { exit, spawned, unrefed } = yield* Fiber.join(fiber)

      expect(Exit.isSuccess(exit)).toBe(true)
      expect(spawned.map((entry) => entry.line)).toEqual(["pbcopy", "wl-copy"])
      expect(unrefed).toEqual(["wl-copy"])
    }))
})

// `wl-copy` and `xclip` exit 0 but leave a child in their process group to serve the selection. This
// helper does the same, on a real spawner, and checks that copying does not take the child down.
describe("Clipboard.copyTextWith on a real host", () => {
  const leavesChildServing = (pidFile: string): Clipboard.ClipboardCommand => ({
    command: "sh",
    args: ["-c", "cat >/dev/null; sleep 30 >/dev/null 2>&1 & echo $! > \"$1\"", "sh", pidFile]
  })

  it.layer(NodeServices.layer)((it) => {
    it.effect("keeps the child a successful helper leaves behind", () =>
      Effect.gen(function*() {
        const fs = yield* FileSystem.FileSystem
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
        const pidFile = `${yield* fs.makeTempDirectoryScoped()}/serving.pid`

        yield* Clipboard.copyTextWith([leavesChildServing(pidFile)], "selection")
        const pid = (yield* fs.readFileString(pidFile)).trim()
        yield* Effect.addFinalizer(() => Effect.ignore(spawner.exitCode(ChildProcess.make("kill", [pid]))))
        // Give a group signal sent at release time a moment to land before probing.
        yield* TestClock.withLive(Effect.sleep("200 millis"))

        expect(yield* spawner.exitCode(ChildProcess.make("kill", ["-0", pid]))).toBe(0)
      }))

    // A helper that hangs and ignores SIGTERM must not hold up the next one once it is stopped.
    it.effect("kills a hung helper that ignores SIGTERM and moves on", () =>
      Effect.gen(function*() {
        const ignoresTerm: Clipboard.ClipboardCommand = {
          command: "sh",
          args: ["-c", "trap '' TERM; cat >/dev/null; exec sleep 60"]
        }
        const started = yield* TestClock.withLive(Clock.currentTimeMillis)

        yield* TestClock.withLive(Clipboard.copyTextWith([ignoresTerm, { command: "true", args: [] }], "selection"))

        const elapsed = (yield* TestClock.withLive(Clock.currentTimeMillis)) - started
        expect(elapsed).toBeLessThan(Duration.toMillis(Clipboard.helperTimeout) + 3_000)
      }), 15_000)
  })
})
