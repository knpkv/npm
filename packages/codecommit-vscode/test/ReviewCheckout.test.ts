/**
 * The live git layer's `origin/HEAD` setter, against a real repository in a temp directory: a clone
 * points `origin/HEAD` at the remote's default branch, and the review needs the destination instead.
 */
import { NodeServices } from "@effect/platform-node"
import { assert, describe, it } from "@effect/vitest"
import * as ChildEnv from "@knpkv/codecommit-core/ChildEnv.js"
import { Effect, Layer, Option } from "effect"
import * as FileSystem from "effect/FileSystem"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

import * as ReviewCheckout from "../src/ReviewCheckout.js"

/**
 * Runs git in `cwd` with a fixed identity and returns its trimmed output. A pre-commit hook exports
 * `GIT_DIR` and `GIT_INDEX_FILE`; they are cleared, or this setup would commit and move refs in the
 * repository running the hook instead of the temp one.
 */
const git = (cwd: string, args: ReadonlyArray<string>) =>
  Effect.gen(function*() {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const output = yield* spawner.string(
      ChildProcess.make("git", [
        "-c",
        "user.name=Reviewer",
        "-c",
        "user.email=reviewer@example.test",
        "-c",
        "commit.gpgsign=false",
        ...args
      ], {
        cwd,
        env: ChildEnv.gitChildEnv({}),
        extendEnv: true
      })
    )
    return output.trim()
  })

/** A repository with one commit and `origin/main` and `origin/develop` tracking it, `origin/HEAD` on develop. */
const repositoryWithRemoteBranches = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const directory = yield* fs.makeTempDirectoryScoped({ prefix: "codecommit-origin-head-" })
  yield* git(directory, ["init", "--quiet"])
  yield* git(directory, ["commit", "--quiet", "--allow-empty", "-m", "initial"])
  const head = yield* git(directory, ["rev-parse", "HEAD"])
  yield* git(directory, ["update-ref", "refs/remotes/origin/main", head])
  yield* git(directory, ["update-ref", "refs/remotes/origin/develop", head])
  yield* git(directory, ["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/develop"])
  return directory
})

// Tests spawn git with the inherited environment (`extendEnv`); an empty host map only means no
// ambient AWS variable needs clearing here.
const testLayer = ReviewCheckout.layer.pipe(
  Layer.provideMerge(Layer.merge(NodeServices.layer, ChildEnv.layerHostEnvironment({})))
)

describe("branchOfReference", () => {
  it("names the branch of a branch reference", () => {
    assert.deepStrictEqual(ReviewCheckout.branchOfReference("refs/heads/main"), Option.some("main"))
    assert.deepStrictEqual(ReviewCheckout.branchOfReference("refs/heads/release/1.2"), Option.some("release/1.2"))
  })

  it("names none for other references and names git would read as an option", () => {
    assert.deepStrictEqual(ReviewCheckout.branchOfReference("refs/tags/v1"), Option.none())
    assert.deepStrictEqual(ReviewCheckout.branchOfReference("refs/heads/"), Option.none())
    assert.deepStrictEqual(ReviewCheckout.branchOfReference("refs/heads/--delete"), Option.none())
  })
})

it.layer(testLayer)("pointOriginHead", (it) => {
  it.effect("points origin/HEAD at the given branch", () =>
    Effect.scoped(Effect.gen(function*() {
      const checkout = yield* ReviewCheckout.ReviewCheckout
      const directory = yield* repositoryWithRemoteBranches

      const pointed = yield* checkout.pointOriginHead(directory, "main")
      const originHead = yield* git(directory, ["symbolic-ref", "refs/remotes/origin/HEAD"])
      assert.isTrue(pointed)
      assert.strictEqual(originHead, "refs/remotes/origin/main")
    })))

  it.effect("refuses, leaving origin/HEAD alone, when the clone has no such remote branch", () =>
    Effect.scoped(Effect.gen(function*() {
      const checkout = yield* ReviewCheckout.ReviewCheckout
      const directory = yield* repositoryWithRemoteBranches

      const pointed = yield* checkout.pointOriginHead(directory, "missing")
      const originHead = yield* git(directory, ["symbolic-ref", "refs/remotes/origin/HEAD"])
      assert.isFalse(pointed)
      assert.strictEqual(originHead, "refs/remotes/origin/develop")
    })))
})
