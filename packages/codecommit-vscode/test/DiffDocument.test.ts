import { NodeServices } from "@effect/platform-node"
import { assert, describe, it } from "@effect/vitest"
import { AwsProfileName, PullRequestId, RepositoryName } from "@knpkv/codecommit-core/Domain.js"
import { CodeCommitCommitId } from "@knpkv/codecommit-core/ReadClient.js"
import { Array, Effect, Ref, Result } from "effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"

import {
  BlobRequestInvalidError,
  ChangedPathInvalidError,
  encodeBlobRequest,
  readBlobDocument,
  repositoryPath
} from "../src/DiffDocument.js"
import { type BlobAtCommit, ReviewCheckout } from "../src/ReviewCheckout.js"
import { ReviewMetadata, writeReviewMetadata } from "../src/ReviewMetadata.js"
import { checkout, region } from "./fixtures.js"

const metadata = new ReviewMetadata({
  profile: AwsProfileName.make("team-a.reviewer"),
  region,
  accountId: "111111111111",
  repositoryName: RepositoryName.make("payments-api"),
  pullRequestId: PullRequestId.make("42"),
  title: "Review in code-server",
  sourceReference: "refs/heads/feature/review",
  sourceCommit: CodeCommitCommitId.make("head-commit-42"),
  baseCommit: CodeCommitCommitId.make("merge-base-42")
})

/** A temp directory, made a review checkout holding {@link metadata} when `withRecord` is set. */
const checkoutDirectory = Effect.fn("checkoutDirectory")(function*({ withRecord }: { readonly withRecord: boolean }) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const checkoutPath = yield* fs.makeTempDirectoryScoped({ prefix: "codecommit-blob-" })
  if (withRecord) {
    yield* fs.makeDirectory(path.join(checkoutPath, ".git"))
    yield* writeReviewMetadata({ checkoutPath, metadata })
  }
  return checkoutPath
})

/** Reads one query against a checkout, recording what git was asked to show. */
const readIn = Effect.fn("readIn")(function*(input: { readonly checkoutPath: string; readonly query: string }) {
  const asked = yield* Ref.make<ReadonlyArray<BlobAtCommit>>([])
  const result = yield* readBlobDocument(input).pipe(
    Effect.provideService(
      ReviewCheckout,
      checkout({ show: (blob) => Ref.update(asked, Array.append(blob)).pipe(Effect.as("line\n")) })
    ),
    Effect.result
  )
  return { result, asked: yield* Ref.get(asked) }
})

it.layer(NodeServices.layer)("readBlobDocument", (it) => {
  it.effect("shows the file at the review's merge base in the open checkout, untouched", () =>
    Effect.gen(function*() {
      const checkoutPath = yield* checkoutDirectory({ withRecord: true })
      const query = yield* encodeBlobRequest({ side: "base", path: "src/a b.ts" })
      const { asked, result } = yield* readIn({ checkoutPath, query })
      assert.deepStrictEqual(result, Result.succeed("line\n"))
      assert.deepStrictEqual(asked, [{ checkoutPath, path: "src/a b.ts", commit: "merge-base-42" }])
    }))

  /** A symlink or submodule's new side is the blob git stores, not whatever the link points at on disk. */
  it.effect("shows a source side as the blob at the review's source commit", () =>
    Effect.gen(function*() {
      const checkoutPath = yield* checkoutDirectory({ withRecord: true })
      const query = yield* encodeBlobRequest({ side: "source", path: "link" })
      const { asked, result } = yield* readIn({ checkoutPath, query })
      assert.deepStrictEqual(result, Result.succeed("line\n"))
      assert.deepStrictEqual(asked, [{ checkoutPath, path: "link", commit: "head-commit-42" }])
    }))

  it.effect("shows an absent side as an empty document without asking git", () =>
    Effect.gen(function*() {
      const checkoutPath = yield* checkoutDirectory({ withRecord: true })
      const query = yield* encodeBlobRequest({ side: "absent", path: "src/added.ts" })
      const { asked, result } = yield* readIn({ checkoutPath, query })
      assert.deepStrictEqual(result, Result.succeed(""))
      assert.deepStrictEqual(asked, [])
    }))

  it.effect("reads from the open checkout at its merge base whatever checkout or commit a query names", () =>
    Effect.gen(function*() {
      const checkoutPath = yield* checkoutDirectory({ withRecord: true })
      const query = JSON.stringify({ side: "base", path: "src/a.ts", checkoutPath: "/", commit: "HEAD" })
      const { asked } = yield* readIn({ checkoutPath, query })
      assert.deepStrictEqual(asked, [{ checkoutPath, path: "src/a.ts", commit: "merge-base-42" }])
    }))

  it.effect("refuses the old query shape, which carried its own checkout and commit", () =>
    Effect.gen(function*() {
      const checkoutPath = yield* checkoutDirectory({ withRecord: true })
      const query = JSON.stringify({ checkoutPath: "/", path: "etc/passwd", commit: "HEAD" })
      const { asked, result } = yield* readIn({ checkoutPath, query })
      assert.deepStrictEqual(result, Result.fail(new BlobRequestInvalidError({ query })))
      assert.deepStrictEqual(asked, [])
    }))

  it.effect("refuses a path that leaves the repository", () =>
    Effect.gen(function*() {
      const checkoutPath = yield* checkoutDirectory({ withRecord: true })
      for (const path of ["../outside.ts", "src/../../outside.ts", "/etc/passwd", "", "src//a.ts"]) {
        const query = JSON.stringify({ side: "base", path })
        const { asked, result } = yield* readIn({ checkoutPath, query })
        assert.deepStrictEqual(result, Result.fail(new BlobRequestInvalidError({ query })))
        assert.deepStrictEqual(asked, [])
      }
    }))

  it.effect("refuses a base side when the open folder is not a review checkout", () =>
    Effect.gen(function*() {
      const checkoutPath = yield* checkoutDirectory({ withRecord: false })
      const query = yield* encodeBlobRequest({ side: "base", path: "src/a.ts" })
      const { asked, result } = yield* readIn({ checkoutPath, query })
      assert.deepStrictEqual(result, Result.fail(new BlobRequestInvalidError({ query })))
      assert.deepStrictEqual(asked, [])
    }))
})

describe("encodeBlobRequest and repositoryPath", () => {
  it.effect("fail typed, not thrown, on a changed-file path that leaves the repository", () =>
    Effect.gen(function*() {
      for (const path of ["a//b", "../outside.ts", "/etc/passwd"]) {
        const encoded = yield* Effect.result(encodeBlobRequest({ side: "base", path }))
        const joined = yield* Effect.result(repositoryPath(path))
        assert.deepStrictEqual(encoded, Result.fail(new ChangedPathInvalidError({ path })))
        assert.deepStrictEqual(joined, Result.fail(new ChangedPathInvalidError({ path })))
      }
      assert.deepStrictEqual(yield* Effect.result(repositoryPath("src/a.ts")), Result.succeed("src/a.ts"))
    }))
})
