/**
 * `ensureCheckout` against a scripted git: each test lists git's replies by command, and an
 * unscripted command fails the spawn, so the recorded calls are exactly the commands run.
 *
 * One case runs real git against a local bare repository. It proves what a script cannot: that a
 * clone left without a checkout by a failed call is resumed rather than read as dirty, and that
 * re-pinning leaves exactly one empty reset entry before the pinned helper.
 */
import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, it } from "@effect/vitest"
import { Array, Effect, Layer, Sink, Stream } from "effect"
import * as FileSystem from "effect/FileSystem"
import * as PlatformError from "effect/PlatformError"
import { ChildProcessSpawner, type CommandLine } from "effect/process"

import * as ChildEnv from "../src/ChildEnv.js"
import {
  codeCommitCloneUrl,
  ensureCheckout,
  GitCheckoutCommitMissingError,
  GitCommandError,
  gitFailureSummary,
  GitSpawnError,
  pinnedCredentialHelper,
  profileCredentialArgs,
  runProfileGit
} from "../src/ProfileGitCheckout.js"

const account = { profile: "review-profile", region: "eu-west-1" }
const remote = codeCommitCloneUrl({ region: "eu-west-1", repositoryName: "review-repo" })
const commit = "0123456789abcdef0123456789abcdef01234567"
const sourceReference = "refs/heads/feature/review"

interface Reply {
  readonly stdout?: string
  readonly stderr?: string
  readonly exitCode?: number
}

interface Spawned {
  readonly args: ReadonlyArray<CommandLine.Word>
  readonly cwd: string | undefined
  readonly env: Readonly<Record<string, CommandLine.Word | undefined>> | undefined
  readonly extendEnv: boolean | undefined
}

const textStream = (text: string) => Stream.encodeText(Stream.make(text))

const unscripted = (line: string) =>
  new PlatformError.PlatformError(
    new PlatformError.SystemError({ _tag: "NotFound", module: "ChildProcess", method: "spawn", description: line })
  )

const handleFor = (reply: Reply) =>
  ChildProcessSpawner.makeHandle({
    all: Stream.empty,
    exitCode: Effect.succeed(ChildProcessSpawner.ExitCode(reply.exitCode ?? 0)),
    exitStatus: Effect.succeed({ _tag: "Exited", code: ChildProcessSpawner.ExitCode(reply.exitCode ?? 0) }),
    getInputFd: () => Sink.drain,
    getOutputFd: () => Stream.empty,
    isRunning: Effect.succeed(false),
    kill: () => Effect.void,
    pid: ChildProcessSpawner.ProcessId(7),
    stderr: textStream(reply.stderr ?? ""),
    stdin: Sink.drain,
    stdout: textStream(reply.stdout ?? ""),
    unref: Effect.succeed(Effect.void)
  })

/**
 * A spawner answering git from `script`, keyed by the command after the credential `-c` options.
 * A spawn that is not `git` led by exactly those options fails, so every test checks the prefix.
 * `spawned` records every call, credential options stripped, in order.
 */
const scriptedGit = (script: Readonly<Record<string, Reply>>) => {
  const spawned: Array<Spawned> = []
  const spawner = ChildProcessSpawner.make((command) =>
    Effect.gen(function*() {
      if (command._tag !== "StandardCommand") {
        return yield* unscripted("piped command")
      }
      const prefix = command.args.slice(0, profileCredentialArgs.length)
      if (command.command !== "git" || prefix.join("\n") !== profileCredentialArgs.join("\n")) {
        return yield* unscripted(`${command.command} without the credential options`)
      }
      const args = command.args.slice(profileCredentialArgs.length)
      spawned.push({ args, cwd: command.options.cwd, env: command.options.env, extendEnv: command.options.extendEnv })
      const reply = script[args.join(" ")]
      if (reply === undefined) {
        return yield* unscripted(args.join(" "))
      }

      return handleFor(reply)
    })
  )

  return { spawned, spawner }
}

const host = ChildEnv.HostEnvironment.of({ variables: { PATH: "/usr/bin", AWS_ACCESS_KEY_ID: "ambient-key" } })

/** Runs `effect` against the scripted spawner, with a host environment holding one ambient key. */
const withGit =
  (spawner: ChildProcessSpawner.ChildProcessSpawner["Service"]) => <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
      Effect.provideService(ChildEnv.HostEnvironment, host)
    )

/** Commands every call runs once a clone exists: pin the helper, fetch, detach, read HEAD. */
const checkoutScript = {
  "config --local --replace-all credential.helper ": {},
  [`config --local --add credential.helper ${pinnedCredentialHelper(account)}`]: {},
  "config --local credential.UseHttpPath true": {},
  [`fetch --no-tags origin --end-of-options ${sourceReference}`]: {},
  [`cat-file -e --end-of-options ${commit}^{commit}`]: {},
  [`checkout --detach --quiet --end-of-options ${commit}`]: {},
  "rev-parse HEAD": { stdout: `${commit}\n` }
}

const freshCloneScript = (path: string) => ({
  [`clone --no-checkout -- ${remote} ${path}`]: {},
  ...checkoutScript
})

const withTempDir = <A, E, R>(use: (root: string) => Effect.Effect<A, E, R>) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const root = yield* fs.makeTempDirectoryScoped({ prefix: "profile-git-checkout-" })

    return yield* use(root)
  }).pipe(Effect.scoped)

/**
 * A directory that `ensureCheckout` takes for an existing clone. `checkedOut` writes the
 * `.git/index` a real checkout leaves; without it the clone reads as half-made.
 */
const makeExistingClone = Effect.fn(function*(path: string, clone: { readonly checkedOut: boolean }) {
  const fs = yield* FileSystem.FileSystem
  yield* fs.makeDirectory(`${path}/.git`, { recursive: true })
  if (clone.checkedOut) {
    yield* fs.writeFileString(`${path}/.git/index`, "")
  }
})

const checkoutInput = (path: string) => ({ account, remote, path, sourceReference, sourceCommit: commit })

it.layer(NodeServices.layer)("scripted git", (it) => {
  it.effect("clones on first use, pins the profile helper and detaches at the commit", () =>
    withTempDir((root) => {
      const path = `${root}/pr-1`
      const git = scriptedGit(freshCloneScript(path))

      return Effect.gen(function*() {
        const result = yield* ensureCheckout(checkoutInput(path))
        assert.deepStrictEqual(result, { path, head: commit, cloned: true })
        assert.deepStrictEqual(
          Array.map(git.spawned, ({ args }) => args.join(" ")),
          Object.keys(freshCloneScript(path))
        )
      }).pipe(withGit(git.spawner))
    }))

  it.effect("signs with the profile: credential options first, ambient keys cleared, prompts off", () =>
    withTempDir((root) => {
      const git = scriptedGit({ "status --porcelain": {} })

      return Effect.gen(function*() {
        yield* runProfileGit(account, { args: ["status", "--porcelain"], cwd: root })
        const [call] = git.spawned
        assert.strictEqual(call?.cwd, root)
        assert.strictEqual(call?.extendEnv, true)
        assert.strictEqual(call?.env?.AWS_PROFILE, "review-profile")
        assert.strictEqual(call?.env?.AWS_REGION, "eu-west-1")
        assert.strictEqual(call?.env?.AWS_DEFAULT_REGION, "eu-west-1")
        assert.strictEqual(call?.env?.GIT_TERMINAL_PROMPT, "0")
        // A present key with an undefined value is the tombstone that drops the ambient key.
        assert.isTrue(Object.hasOwn(call?.env ?? {}, "AWS_ACCESS_KEY_ID"))
        assert.isUndefined(call?.env?.AWS_ACCESS_KEY_ID)
        assert.deepStrictEqual(profileCredentialArgs, [
          "-c",
          "credential.helper=",
          "-c",
          "credential.helper=!aws codecommit credential-helper $@",
          "-c",
          "credential.UseHttpPath=true"
        ])
      }).pipe(withGit(git.spawner))
    }))

  it.effect("moves an existing clean clone without cloning again", () =>
    withTempDir((root) => {
      const path = `${root}/pr-1`
      const script = { "remote get-url origin": { stdout: `${remote}\n` }, "status --porcelain": {}, ...checkoutScript }
      const git = scriptedGit(script)

      return Effect.gen(function*() {
        yield* makeExistingClone(path, { checkedOut: true })
        const result = yield* ensureCheckout(checkoutInput(path))
        assert.deepStrictEqual(result, { path, head: commit, cloned: false })
        assert.deepStrictEqual(Array.map(git.spawned, ({ args }) => args.join(" ")), Object.keys(script))
      }).pipe(withGit(git.spawner))
    }))

  it.effect("resumes a clone an earlier call left unchecked-out, without a dirty check", () =>
    withTempDir((root) => {
      const path = `${root}/pr-1`
      // No `status` in the script: a clone with no index lists every file as deleted.
      const script = { "remote get-url origin": { stdout: remote }, ...checkoutScript }
      const git = scriptedGit(script)

      return Effect.gen(function*() {
        yield* makeExistingClone(path, { checkedOut: false })
        const result = yield* ensureCheckout(checkoutInput(path))
        assert.deepStrictEqual(result, { path, head: commit, cloned: false })
        assert.deepStrictEqual(Array.map(git.spawned, ({ args }) => args.join(" ")), Object.keys(script))
      }).pipe(withGit(git.spawner))
    }))

  it.effect("quotes the pinned helper's profile and region for the shell", () =>
    Effect.sync(() => {
      assert.strictEqual(
        pinnedCredentialHelper({ profile: "x'; touch pwned; '", region: "eu-west-1" }),
        `!aws --profile 'x'\\''; touch pwned; '\\''' --region 'eu-west-1' codecommit credential-helper $@`
      )
    }))

  it.effect("refuses a clone with local edits and names them", () =>
    withTempDir((root) => {
      const path = `${root}/pr-1`
      const git = scriptedGit({
        "remote get-url origin": { stdout: remote },
        "status --porcelain": { stdout: " M src/a.ts\n?? notes.txt\n" }
      })

      return Effect.gen(function*() {
        yield* makeExistingClone(path, { checkedOut: true })
        const error = yield* ensureCheckout(checkoutInput(path)).pipe(Effect.flip)
        assert.deepStrictEqual(error._tag === "GitCheckoutDirtyError" && error.changedPaths, ["src/a.ts", "notes.txt"])
      }).pipe(withGit(git.spawner))
    }))

  it.effect("refuses a clone that tracks another remote", () =>
    withTempDir((root) => {
      const path = `${root}/pr-1`
      const elsewhere = codeCommitCloneUrl({ region: "eu-west-1", repositoryName: "other-repo" })
      const git = scriptedGit({ "remote get-url origin": { stdout: elsewhere } })

      return Effect.gen(function*() {
        yield* makeExistingClone(path, { checkedOut: true })
        const error = yield* ensureCheckout(checkoutInput(path)).pipe(Effect.flip)
        assert.deepStrictEqual(
          error._tag === "GitCheckoutRemoteMismatchError" && [error.expected, error.actual],
          [remote, elsewhere]
        )
      }).pipe(withGit(git.spawner))
    }))

  it.effect("fails with the missing commit when the branch does not contain it", () =>
    withTempDir((root) => {
      const path = `${root}/pr-1`
      const git = scriptedGit({
        ...freshCloneScript(path),
        [`cat-file -e --end-of-options ${commit}^{commit}`]: { exitCode: 128, stderr: "fatal: Not a valid object name" }
      })

      return Effect.gen(function*() {
        const error = yield* ensureCheckout(checkoutInput(path)).pipe(Effect.flip)
        assert.deepStrictEqual(error, new GitCheckoutCommitMissingError({ path, commit }))
      }).pipe(withGit(git.spawner))
    }))

  it.effect("fails when HEAD lands somewhere else", () =>
    withTempDir((root) => {
      const path = `${root}/pr-1`
      const other = "fedcba9876543210fedcba9876543210fedcba98"
      const git = scriptedGit({ ...freshCloneScript(path), "rev-parse HEAD": { stdout: other } })

      return Effect.gen(function*() {
        const error = yield* ensureCheckout(checkoutInput(path)).pipe(Effect.flip)
        assert.deepStrictEqual(
          error._tag === "GitCheckoutHeadMismatchError" && [error.expected, error.actual],
          [commit, other]
        )
      }).pipe(withGit(git.spawner))
    }))

  it.effect("reports a non-zero exit with git's stderr, and a failed spawn as GitSpawnError", () =>
    withTempDir((root) => {
      const git = scriptedGit({ "fetch origin": { exitCode: 128, stderr: "fatal: unable to access\n" } })

      return Effect.gen(function*() {
        const failed = yield* runProfileGit(account, { args: ["fetch", "origin"], cwd: root }).pipe(Effect.flip)
        assert.deepStrictEqual(
          failed,
          new GitCommandError({ args: ["fetch", "origin"], exitCode: 128, stderr: "fatal: unable to access" })
        )
        assert.strictEqual(gitFailureSummary(failed), "fatal: unable to access")

        const unstarted = yield* runProfileGit(account, { args: ["gc"], cwd: root }).pipe(Effect.flip)
        assert.strictEqual(unstarted._tag, "GitSpawnError")
        assert.match(gitFailureSummary(unstarted), /^git could not start: /)
      }).pipe(withGit(git.spawner))
    }))

  it.effect("summarises an exit with empty stderr by its code", () =>
    Effect.sync(() => {
      assert.strictEqual(
        gitFailureSummary(new GitCommandError({ args: ["clone"], exitCode: 128, stderr: "" })),
        "git exited with code 128"
      )
      assert.strictEqual(
        gitFailureSummary(new GitSpawnError({ args: ["clone"], message: "spawn git ENOENT" })),
        "git could not start: spawn git ENOENT"
      )
    }))
})

const realGitLayer = Layer.merge(NodeServices.layer, ChildEnv.layerHostEnvironment(process.env))
const identity = ["-c", "user.name=author-01", "-c", "user.email=author-01@example.com", "-c", "commit.gpgsign=false"]

it.layer(realGitLayer)("real git", (it) => {
  it.effect(
    "real git: a retry after a failed first call succeeds and keeps one reset entry before the pinned helper",
    () =>
      withTempDir((root) =>
        Effect.gen(function*() {
          const fs = yield* FileSystem.FileSystem
          const origin = `${root}/origin.git`
          const work = `${root}/work`
          const git = (args: ReadonlyArray<string>, cwd?: string) => runProfileGit(account, { args, cwd })
          yield* git(["init", "--bare", "--quiet", origin])
          yield* git(["init", "--quiet", "-b", "feature/review", work])
          yield* fs.writeFileString(`${work}/a.txt`, "a\n")
          yield* git(["add", "a.txt"], work)
          yield* git([...identity, "commit", "--quiet", "-m", "a"], work)
          yield* git(["push", "--quiet", origin, "feature/review"], work)
          const head = yield* git(["rev-parse", "HEAD"], work)
          const path = `${root}/pr-1`
          const input = { account, remote: origin, path, sourceReference, sourceCommit: head }

          // The first call clones, then stops at a commit the branch does not have: no checkout, no index.
          const missing = yield* ensureCheckout({ ...input, sourceCommit: commit }).pipe(Effect.flip)
          assert.deepStrictEqual(missing, new GitCheckoutCommitMissingError({ path, commit }))
          const result = yield* ensureCheckout(input)
          assert.deepStrictEqual(result, { path, head, cloned: false })
          // `--get-regexp` keeps the empty reset entry visible as a bare key line.
          const helpers = yield* git(["config", "--local", "--get-regexp", "^credential\\.helper$"], path)
          assert.deepStrictEqual(helpers.split("\n").map((line) => line.trim()), [
            "credential.helper",
            `credential.helper ${pinnedCredentialHelper(account)}`
          ])
        })
      ),
    30_000
  ) // A dozen real git processes; the default 5s times out under a parallel run.
})
