/**
 * The git boundary of a review: place a clone at the pull request's head, and read one file as it
 * was at a commit. Tests replace the whole service; the live layer runs git through core's
 * profile-scoped helpers.
 */
import * as ChildEnv from "@knpkv/codecommit-core/ChildEnv.js"
import {
  ensureCheckout,
  type EnsureCheckoutInput,
  type EnsureCheckoutResult,
  type GitCheckoutError,
  GitCommandError,
  GitSpawnError
} from "@knpkv/codecommit-core/ProfileGitCheckout.js"
import { Context, Effect, Layer, Stream } from "effect"
import type * as FileSystem from "effect/FileSystem"
import type * as Path from "effect/Path"
import type * as PlatformError from "effect/PlatformError"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

/** One file's content at one commit of a checkout. */
export interface BlobAtCommit {
  readonly checkoutPath: string
  readonly commit: string
  readonly path: string
}

/** Git operations a review needs. */
export interface ReviewCheckoutService {
  readonly ensure: (
    input: EnsureCheckoutInput
  ) => Effect.Effect<EnsureCheckoutResult, GitCheckoutError | PlatformError.PlatformError>
  /** The file's bytes as text, untrimmed: a lost final newline would show as a change in the diff. */
  readonly show: (blob: BlobAtCommit) => Effect.Effect<string, GitCommandError | GitSpawnError>
}

/** The {@link ReviewCheckoutService} in context. */
export class ReviewCheckout extends Context.Service<ReviewCheckout, ReviewCheckoutService>()(
  "@knpkv/codecommit-vscode/ReviewCheckout"
) {}

const decodeText = <E>(stream: Stream.Stream<Uint8Array, E>) => stream.pipe(Stream.decodeText(), Stream.mkString)

/**
 * `git show <commit>:<path>` in the checkout. Reads local objects only, so it runs without the
 * profile; the hook-exported `GIT_DIR` family is still cleared so the checkout is the repository.
 */
const showBlob = Effect.fn("ReviewCheckout.show")(function*(blob: BlobAtCommit) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const host = yield* ChildEnv.HostEnvironment
  const args = ["show", "--end-of-options", `${blob.commit}:${blob.path}`]

  const finished = yield* Effect.scoped(Effect.gen(function*() {
    const handle = yield* spawner.spawn(
      ChildProcess.make("git", args, {
        cwd: blob.checkoutPath,
        env: ChildEnv.gitChildEnv(host.variables, { GIT_TERMINAL_PROMPT: "0" }),
        extendEnv: true,
        stdout: "pipe",
        stderr: "pipe"
      })
    )
    const [stdout, stderr, exitCode] = yield* Effect.all(
      [decodeText(handle.stdout), decodeText(handle.stderr), handle.exitCode],
      { concurrency: "unbounded" }
    )

    return { stdout, stderr, exitCode }
  })).pipe(Effect.mapError((cause) => new GitSpawnError({ args, message: cause.message })))

  if (finished.exitCode !== 0) {
    return yield* new GitCommandError({ args, exitCode: finished.exitCode, stderr: finished.stderr.trim() })
  }

  return finished.stdout
})

/** Git through the host's `git`, with core's profile-pinned clone. */
export const layer = Layer.effect(
  ReviewCheckout,
  Effect.gen(function*() {
    const services = yield* Effect.context<
      ChildProcessSpawner.ChildProcessSpawner | ChildEnv.HostEnvironment | FileSystem.FileSystem | Path.Path
    >()

    return ReviewCheckout.of({
      ensure: (input) => ensureCheckout(input).pipe(Effect.provideContext(services)),
      show: (blob) => showBlob(blob).pipe(Effect.provideContext(services))
    })
  })
)
