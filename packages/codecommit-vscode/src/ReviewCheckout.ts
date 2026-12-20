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
import { Context, Effect, Layer, Option, Stream } from "effect"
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
  /** Where the checkout's HEAD is and which tracked files differ from it. */
  readonly state: (checkoutPath: string) => Effect.Effect<CheckoutState, GitCommandError | GitSpawnError>
  /** Whether the checkout's object store holds the commit, read locally without fetching. */
  readonly hasCommit: (checkoutPath: string, commit: string) => Effect.Effect<boolean, GitSpawnError>
  /** The commit `ref` names in the checkout, read locally; `Option.none()` when it names none. */
  readonly resolveCommit: (checkoutPath: string, ref: string) => Effect.Effect<Option.Option<string>, GitSpawnError>
  /**
   * Points `origin/HEAD` at `origin/<branch>`, locally. A clone sets it to the remote's default
   * branch, which may not be the pull request's destination; tools that read the default branch,
   * such as GitLens, then compare against the wrong one. `false` when git refuses, for example when
   * the clone has no `origin/<branch>`.
   */
  readonly pointOriginHead: (checkoutPath: string, branch: string) => Effect.Effect<boolean, GitSpawnError>
}

const BRANCH_PREFIX = "refs/heads/"

/**
 * The branch a branch reference names: `refs/heads/main` → `main`. None for any other reference,
 * and for a name git would read as an option.
 */
export const branchOfReference = (reference: string): Option.Option<string> => {
  const branch = reference.startsWith(BRANCH_PREFIX) ? reference.slice(BRANCH_PREFIX.length) : ""
  return branch.length > 0 && !branch.startsWith("-") ? Option.some(branch) : Option.none()
}

/** A checkout's HEAD and its tracked files with local changes, staged or not. */
export interface CheckoutState {
  readonly head: string
  readonly changedPaths: ReadonlyArray<string>
}

/** The {@link ReviewCheckoutService} in context. */
export class ReviewCheckout extends Context.Service<ReviewCheckout, ReviewCheckoutService>()(
  "@knpkv/codecommit-vscode/ReviewCheckout"
) {}

const decodeText = <E>(stream: Stream.Stream<Uint8Array, E>) => stream.pipe(Stream.decodeText(), Stream.mkString)

/**
 * One local git command in the checkout, its stdout untrimmed. Reads local state only, so it runs
 * without the profile; the hook-exported `GIT_DIR` family is still cleared so the checkout is the
 * repository.
 */
const runLocalGit = Effect.fn("ReviewCheckout.runLocalGit")(function*(
  checkoutPath: string,
  args: ReadonlyArray<string>
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const host = yield* ChildEnv.HostEnvironment

  const finished = yield* Effect.scoped(Effect.gen(function*() {
    const handle = yield* spawner.spawn(
      ChildProcess.make("git", args, {
        cwd: checkoutPath,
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

/** `git show <commit>:<path>` in the checkout. */
const showBlob = (blob: BlobAtCommit) =>
  runLocalGit(blob.checkoutPath, ["show", "--end-of-options", `${blob.commit}:${blob.path}`])

/**
 * Paths of `git status --porcelain=v1 -z` entries: `XY path`, NUL-ended. A rename or copy is
 * followed by an extra entry, its source path, which is kept as a path too.
 */
export const changedPathsOfStatus = (status: string): ReadonlyArray<string> =>
  status.split("\0").filter((entry) => entry.length > 0).map((entry) => /^.. /u.test(entry) ? entry.slice(3) : entry)

/**
 * HEAD and the tracked files that differ from it. Untracked files are left out: the diff's right
 * side is a tracked file, and an untracked one cannot change what the person reviewed.
 */
const checkoutState = Effect.fn("ReviewCheckout.state")(function*(checkoutPath: string) {
  const head = yield* runLocalGit(checkoutPath, ["rev-parse", "--verify", "HEAD"])
  const status = yield* runLocalGit(checkoutPath, ["status", "--porcelain=v1", "-z", "--untracked-files=no"])
  return { head: head.trim(), changedPaths: changedPathsOfStatus(status) } satisfies CheckoutState
})

/** `git cat-file -e <commit>^{commit}`: exit 0 when present, a non-zero exit when not. */
const hasCommit = (checkoutPath: string, commit: string) =>
  runLocalGit(checkoutPath, ["cat-file", "-e", "--end-of-options", `${commit}^{commit}`]).pipe(
    Effect.as(true),
    Effect.catchTag("GitCommandError", () => Effect.succeed(false))
  )

/** `git rev-parse --verify --quiet <ref>^{commit}`: the SHA, or a non-zero exit when `ref` names no commit. */
const resolveCommit = (checkoutPath: string, ref: string) =>
  runLocalGit(checkoutPath, ["rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`]).pipe(
    Effect.map((sha) => Option.some(sha.trim())),
    Effect.catchTag("GitCommandError", () => Effect.succeed(Option.none<string>()))
  )

/** `git remote set-head origin <branch>`: writes the symbolic ref, no network. */
const pointOriginHead = (checkoutPath: string, branch: string) =>
  runLocalGit(checkoutPath, ["remote", "set-head", "--end-of-options", "origin", branch]).pipe(
    Effect.as(true),
    Effect.catchTag("GitCommandError", () => Effect.succeed(false))
  )

/** Git through the host's `git`, with core's profile-pinned clone. */
export const layer = Layer.effect(
  ReviewCheckout,
  Effect.gen(function*() {
    const services = yield* Effect.context<
      ChildProcessSpawner.ChildProcessSpawner | ChildEnv.HostEnvironment | FileSystem.FileSystem | Path.Path
    >()

    return ReviewCheckout.of({
      ensure: (input) => ensureCheckout(input).pipe(Effect.provideContext(services)),
      show: (blob) => showBlob(blob).pipe(Effect.provideContext(services)),
      state: (checkoutPath) => checkoutState(checkoutPath).pipe(Effect.provideContext(services)),
      hasCommit: (checkoutPath, commit) => hasCommit(checkoutPath, commit).pipe(Effect.provideContext(services)),
      resolveCommit: (checkoutPath, ref) => resolveCommit(checkoutPath, ref).pipe(Effect.provideContext(services)),
      pointOriginHead: (checkoutPath, branch) =>
        pointOriginHead(checkoutPath, branch).pipe(Effect.provideContext(services))
    })
  })
)
