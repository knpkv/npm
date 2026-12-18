/**
 * The pull request's changed files, each with the two sides its diff compares.
 *
 * The left side is the file at the merge base, so the diff matches CodeCommit's. The right side is
 * the working-tree file: the checkout sits at the source commit, and opening the real file keeps
 * go-to-definition and the rest of the language tooling working.
 */
import { type CodeCommitChangedFile, CodeCommitReadClient } from "@knpkv/codecommit-core/ReadClient.js"
import { Array, Data, Effect, Option, Order, pipe, Stream } from "effect"

import type { ReviewMetadata } from "./ReviewMetadata.js"

/** One side of a diff. */
export type DiffSide = Data.TaggedEnum<{
  /** The file does not exist on this side: added on the left, deleted on the right. */
  Absent: {}
  /** The file at the review's merge base. */
  AtBase: { readonly path: string }
  /** The blob at the source commit: a symlink or submodule, never followed into the working tree. */
  AtSource: { readonly path: string }
  /** The regular file in the checkout, which sits at the source commit. */
  WorkingTree: { readonly path: string }
}>

/** Git's modes for a regular file; anything else (120000 symlink, 160000 submodule) is not opened from disk. */
const isRegularFile = (mode: string) => mode === "100644" || mode === "100755"

/** Constructors and `$match` for {@link DiffSide}. */
export const DiffSide = Data.taggedEnum<DiffSide>()

/** One row of the changed-files view. */
export interface ChangedFileEntry {
  readonly status: CodeCommitChangedFile["status"]
  /** The path the row shows: the new path, or the old one for a deleted file. */
  readonly path: string
  readonly left: DiffSide
  readonly right: DiffSide
}

/**
 * The diff sides of one changed file. A file with neither side names nothing to show and has no
 * entry.
 */
export const changedFileEntry = (file: CodeCommitChangedFile): Option.Option<ChangedFileEntry> => {
  const left = file.before === null ? DiffSide.Absent() : DiffSide.AtBase({ path: file.before.path })
  const right = file.after === null
    ? DiffSide.Absent()
    : isRegularFile(file.after.mode)
    ? DiffSide.WorkingTree({ path: file.after.path })
    : DiffSide.AtSource({ path: file.after.path })
  const maybePath = Option.orElse(
    Option.map(Option.fromNullishOr(file.after), (blob) => blob.path),
    () => Option.map(Option.fromNullishOr(file.before), (blob) => blob.path)
  )

  return Option.map(maybePath, (path) => ({ status: file.status, path, left, right }))
}

const byPath = Order.mapInput(Order.String, (entry: ChangedFileEntry) => entry.path)

/** Every file the pull request changes between its merge base and source commit, sorted by path. */
export const loadChangedFiles = Effect.fn("loadChangedFiles")(function*(metadata: ReviewMetadata) {
  const client = yield* CodeCommitReadClient
  const files = yield* Stream.runCollect(client.streamChangedFiles({
    account: { profile: metadata.profile, region: metadata.region },
    repositoryName: metadata.repositoryName,
    beforeCommitSpecifier: metadata.baseCommit,
    afterCommitSpecifier: metadata.sourceCommit
  }))

  return pipe(files, Array.map(changedFileEntry), Array.getSomes, Array.sort(byPath))
})
