/**
 * The documented way to run jcf-web from a checkout works: `pnpm start serve` in this package.
 *
 * It runs with a fresh, empty HOME on a free loopback port, must print the one-time URL within a
 * minute, and must serve the built client at that origin. Run after `pnpm build`, as the README says.
 */
import { NodeHttpClient, NodeRuntime, NodeServices } from "@effect/platform-node"
import { Console, Effect, Fiber, FileSystem, Option, Path, Predicate, Schema, Stream } from "effect"
import { HttpClient } from "effect/http"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { createServer } from "node:net"

class WorkspaceStartError extends Schema.TaggedError<WorkspaceStartError>()("WorkspaceStartError", {
  message: Schema.String
}) {}

/** A port the kernel just handed out, released so the server can take it. */
const availableLoopbackPort = Effect.callback<number, WorkspaceStartError>((resume) => {
  const probe = createServer()
  probe.once("error", () => resume(Effect.fail(new WorkspaceStartError({ message: "No free loopback port" }))))
  probe.listen(0, "127.0.0.1", () => {
    const address = probe.address()
    probe.close(() =>
      resume(
        address === null || Predicate.isString(address)
          ? Effect.fail(new WorkspaceStartError({ message: "The port probe had no address" }))
          : Effect.succeed(address.port)
      )
    )
  })
})

const program = Effect.scoped(
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const scriptPath = yield* path.fromFileUrl(new URL(import.meta.url))
    const packageRoot = path.dirname(path.dirname(scriptPath))
    const home = yield* fs.makeTempDirectoryScoped({ prefix: "jcf-web-start-" })
    const port = yield* availableLoopbackPort
    const child = yield* Effect.acquireRelease(
      spawner.spawn(ChildProcess.make("pnpm", ["start", "serve"], {
        cwd: packageRoot,
        // The caller's environment, as a person running `pnpm start serve` has it, with home, every XDG base
        // directory (a shell profile may export them, and they outrank HOME) and the port isolated.
        env: {
          HOME: home,
          XDG_CONFIG_HOME: path.join(home, ".config"),
          XDG_STATE_HOME: path.join(home, ".local/state"),
          XDG_CACHE_HOME: path.join(home, ".cache"),
          XDG_DATA_HOME: path.join(home, ".local/share"),
          PORT: String(port)
        },
        extendEnv: true,
        stdout: "pipe",
        stderr: "pipe"
      })),
      (handle) => handle.kill().pipe(Effect.ignore({ log: "Warn", message: "Could not stop pnpm start serve" }))
    ).pipe(Effect.mapError(() => new WorkspaceStartError({ message: "pnpm start serve could not run" })))

    // Kept so a start that fails says why, not only that it failed.
    const stderr = yield* Stream.mkString(Stream.decodeText(child.stderr)).pipe(Effect.forkScoped)
    const line = yield* Stream.decodeText(child.stdout).pipe(
      Stream.splitLines,
      Stream.filter((text) => text.startsWith("jcf week view: ")),
      Stream.runHead,
      Effect.timeout("60 seconds"),
      Effect.mapError(() => new WorkspaceStartError({ message: "pnpm start serve printed no URL within a minute" }))
    )
    if (Option.isNone(line)) {
      const output = yield* Fiber.join(stderr).pipe(
        Effect.catch((error) => Effect.succeed(`(its stderr could not be read: ${String(error)})`))
      )
      return yield* new WorkspaceStartError({
        message: `pnpm start serve exited before printing its URL. Its stderr ended with:\n${output.slice(-2000)}`
      })
    }
    const advertised = new URL(line.value.slice("jcf week view: ".length))
    if (advertised.origin !== `http://127.0.0.1:${port}` || advertised.hash === "") {
      return yield* new WorkspaceStartError({
        message: `pnpm start serve printed an unexpected URL origin: ${advertised.origin}`
      })
    }
    const response = yield* HttpClient.get(advertised.origin)
    const html = yield* response.text
    if (response.status !== 200 || !html.includes("id=\"root\"")) {
      return yield* new WorkspaceStartError({ message: `GET / answered ${response.status} without the client` })
    }
    yield* Console.log("pnpm start serve in the workspace prints its URL and serves the client")
  })
)

// This script is its own entry point.
NodeRuntime.runMain(program.pipe(Effect.provide([NodeServices.layer, NodeHttpClient.layerFetch])))
