/**
 * Git over CodeCommit HTTPS, signed by one AWS profile, with no stored keys.
 *
 * Every command runs with `aws codecommit credential-helper` as the only credential helper, so a
 * global keychain helper neither answers nor stores the short-lived signature. The clone keeps a
 * local helper pinned to the profile, so plain `git` in an editor terminal keeps working.
 *
 * @example
 * ```ts
 * yield* ensureCheckout({
 *   account: { profile, region },
 *   remote: codeCommitCloneUrl({ region, repositoryName }),
 *   path: `${home}/.codecommit/review/${accountId}/${region}/${repositoryName}/pr-${pullRequestId}`,
 *   sourceReference: pullRequest.sourceReference,
 *   sourceCommit: pullRequest.sourceCommit
 * })
 * ```
 *
 * @module
 */
import { Array, Effect, Match, pipe, Schema, Stream, String } from "effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

import * as ChildEnv from "./ChildEnv.js"

/** Profile and region whose credentials sign the git requests. */
export interface GitProfileAccount {
  readonly profile: string
  readonly region: string
}

/** A git command ran and exited non-zero. */
export class GitCommandError extends Schema.TaggedError<GitCommandError>()("GitCommandError", {
  args: Schema.Array(Schema.String),
  exitCode: Schema.Finite,
  stderr: Schema.String
}) {}

/** git could not be started or its output could not be read. */
export class GitSpawnError extends Schema.TaggedError<GitSpawnError>()("GitSpawnError", {
  args: Schema.Array(Schema.String),
  message: Schema.String
}) {}

/** Errors of {@link runProfileGit}. */
export type GitRunError = GitCommandError | GitSpawnError

/** The existing clone has uncommitted or untracked changes; checking out would lose them. */
export class GitCheckoutDirtyError extends Schema.TaggedError<GitCheckoutDirtyError>()("GitCheckoutDirtyError", {
  path: Schema.String,
  changedPaths: Schema.Array(Schema.String)
}) {}

/** The existing clone at the path tracks a different remote. */
export class GitCheckoutRemoteMismatchError
  extends Schema.TaggedError<GitCheckoutRemoteMismatchError>()("GitCheckoutRemoteMismatchError", {
    path: Schema.String,
    expected: Schema.String,
    actual: Schema.String
  })
{}

/** The reviewed commit is not in the clone after fetching the source branch. */
export class GitCheckoutCommitMissingError
  extends Schema.TaggedError<GitCheckoutCommitMissingError>()("GitCheckoutCommitMissingError", {
    path: Schema.String,
    commit: Schema.String
  })
{}

/** After checkout, HEAD is not the reviewed commit. */
export class GitCheckoutHeadMismatchError
  extends Schema.TaggedError<GitCheckoutHeadMismatchError>()("GitCheckoutHeadMismatchError", {
    path: Schema.String,
    expected: Schema.String,
    actual: Schema.String
  })
{}

/** Errors of {@link ensureCheckout}. */
export type GitCheckoutError =
  | GitRunError
  | GitCheckoutDirtyError
  | GitCheckoutRemoteMismatchError
  | GitCheckoutCommitMissingError
  | GitCheckoutHeadMismatchError

/** CodeCommit's HTTPS clone URL for a repository. */
export const codeCommitCloneUrl = (repository: { readonly region: string; readonly repositoryName: string }): string =>
  `https://git-codecommit.${repository.region}.amazonaws.com/v1/repos/${repository.repositoryName}`

const ambientHelper = "!aws codecommit credential-helper $@"

/**
 * One shell word for `value`. Git runs a `!` helper through `sh` on every command in the clone,
 * so a profile name with a space, `;` or `$(…)` must reach `aws` as data, never as shell syntax.
 */
const shellQuote = (value: string): string => `'${value.replaceAll("'", `'\\''`)}'`

/** Helper value pinned to one profile and region, for the clone's own config. */
export const pinnedCredentialHelper = (account: GitProfileAccount): string =>
  `!aws --profile ${shellQuote(account.profile)} --region ${shellQuote(account.region)} codecommit credential-helper $@`

/** `-c` options that make the CodeCommit helper the only credential helper for one command. */
export const profileCredentialArgs: ReadonlyArray<string> = [
  "-c",
  "credential.helper=",
  "-c",
  `credential.helper=${ambientHelper}`,
  "-c",
  "credential.UseHttpPath=true"
]

/** Text for a person: git's own stderr when it has one. */
export const gitFailureSummary = (error: GitRunError): string =>
  Match.valueTags(error, {
    GitCommandError: ({ exitCode, stderr }) => String.isNonEmpty(stderr) ? stderr : `git exited with code ${exitCode}`,
    GitSpawnError: ({ message }) => `git could not start: ${message}`
  })

const decodeText = <E>(stream: Stream.Stream<Uint8Array, E>) => stream.pipe(Stream.decodeText(), Stream.mkString)

/**
 * Run `git <args>` under the profile, returning trimmed stdout.
 *
 * `git` and `aws` resolve from PATH, so the environment extends the host's. Ambient AWS
 * credentials would outrank the profile and a hook's `GIT_DIR` would rebind the command,
 * so both families are cleared. Prompts are off: a missing sign-in fails instead of hanging.
 */
export const runProfileGit = Effect.fn("ProfileGitCheckout.runProfileGit")(function*(
  account: GitProfileAccount,
  command: { readonly args: ReadonlyArray<string>; readonly cwd?: string | undefined }
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const host = yield* ChildEnv.HostEnvironment
  const { args, cwd } = command
  const env = ChildEnv.gitChildEnv(
    host.variables,
    ChildEnv.profileScopedEnv(host.variables, {
      AWS_PROFILE: account.profile,
      AWS_DEFAULT_REGION: account.region,
      AWS_REGION: account.region,
      GIT_TERMINAL_PROMPT: "0"
    })
  )

  const finished = yield* Effect.scoped(Effect.gen(function*() {
    const handle = yield* spawner.spawn(
      ChildProcess.make("git", [...profileCredentialArgs, ...args], {
        cwd,
        env,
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

  return finished.stdout.trim()
})

/**
 * Paths of `git status --porcelain` lines. Output arrives trimmed, so the first line may have lost
 * the leading space of its ` M` code: drop the code token, not a fixed three columns.
 */
const changedPathsOfPorcelain = (status: string): ReadonlyArray<string> =>
  pipe(String.split(status, "\n"), Array.map((line) => line.trimStart().replace(/^\S+\s+/, "")))

/**
 * Refuse a clone of another remote, or one with local changes.
 *
 * A clone with no `.git/index` was never checked out: an earlier call failed between
 * `clone --no-checkout` and `checkout`. Its status lists every tracked file as deleted, so the
 * dirty check is skipped; there is no work tree to lose.
 */
const verifyExistingClone = Effect.fn("ProfileGitCheckout.verifyExistingClone")(function*(
  account: GitProfileAccount,
  clone: { readonly path: string; readonly remote: string; readonly checkedOut: boolean }
) {
  const { checkedOut, path, remote } = clone
  const actualRemote = yield* runProfileGit(account, { args: ["remote", "get-url", "origin"], cwd: path })
  if (actualRemote !== remote) {
    return yield* new GitCheckoutRemoteMismatchError({ path, expected: remote, actual: actualRemote })
  }
  if (!checkedOut) return

  const status = yield* runProfileGit(account, { args: ["status", "--porcelain"], cwd: path })
  if (String.isNonEmpty(status)) {
    return yield* new GitCheckoutDirtyError({ path, changedPaths: changedPathsOfPorcelain(status) })
  }
})

/**
 * Pin the clone's helper to the profile. `--replace-all` collapses earlier entries into the empty
 * reset, so running it again, or after a crash halfway through, leaves exactly reset + pinned.
 */
const pinCloneHelper = Effect.fn("ProfileGitCheckout.pinCloneHelper")(function*(
  account: GitProfileAccount,
  path: string
) {
  const configure = (args: ReadonlyArray<string>) =>
    runProfileGit(account, { args: ["config", "--local", ...args], cwd: path })

  yield* configure(["--replace-all", "credential.helper", ""])
  yield* configure(["--add", "credential.helper", pinnedCredentialHelper(account)])
  yield* configure(["credential.UseHttpPath", "true"])
})

/** What {@link ensureCheckout} needs to place a clone at the reviewed commit. */
export interface EnsureCheckoutInput {
  readonly account: GitProfileAccount
  /** Clone URL; {@link codeCommitCloneUrl} for CodeCommit. */
  readonly remote: string
  readonly path: string
  /** Branch the commit is fetched from, e.g. `refs/heads/feature/x`. */
  readonly sourceReference: string
  readonly sourceCommit: string
}

/** Result of {@link ensureCheckout}: whether the clone was created by this call. */
export interface EnsureCheckoutResult {
  readonly path: string
  readonly head: string
  readonly cloned: boolean
}

/**
 * Clone on first use, otherwise refuse a dirty or foreign clone; then fetch the source branch and
 * detach at `sourceCommit`.
 */
export const ensureCheckout = Effect.fn("ProfileGitCheckout.ensureCheckout")(function*(input: EnsureCheckoutInput) {
  const fs = yield* FileSystem.FileSystem
  const pathService = yield* Path.Path
  const { account, path, remote, sourceCommit } = input
  const git = (args: ReadonlyArray<string>) => runProfileGit(account, { args, cwd: path })

  const existing = yield* fs.exists(pathService.join(path, ".git"))
  if (existing) {
    const checkedOut = yield* fs.exists(pathService.join(path, ".git", "index"))
    yield* verifyExistingClone(account, { path, remote, checkedOut })
  } else {
    yield* runProfileGit(account, { args: ["clone", "--no-checkout", "--", remote, path] })
  }
  yield* pinCloneHelper(account, path)

  // Provider values follow `--end-of-options`, so one starting with `-` is never read as a flag.
  yield* git(["fetch", "--no-tags", "origin", "--end-of-options", input.sourceReference])
  yield* git(["cat-file", "-e", "--end-of-options", `${sourceCommit}^{commit}`]).pipe(
    Effect.catchTag(
      "GitCommandError",
      () => Effect.fail(new GitCheckoutCommitMissingError({ path, commit: sourceCommit }))
    )
  )
  yield* git(["checkout", "--detach", "--quiet", "--end-of-options", sourceCommit])

  const head = yield* git(["rev-parse", "HEAD"])
  if (head !== sourceCommit) {
    return yield* new GitCheckoutHeadMismatchError({ path, expected: sourceCommit, actual: head })
  }

  return { path, head, cloned: !existing } satisfies EnsureCheckoutResult
})
