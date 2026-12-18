/**
 * The read-only document behind a diff side that is not a working-tree file.
 *
 * The editor addresses it by a URI whose query is a {@link BlobRequest} as JSON. Anything can build
 * such a URI, so the query names only a side and a repository-relative path: the checkout is the
 * folder open in this window and the commit is the merge base or source commit in its review record. A query cannot
 * point git at another directory or another revision. An absent side is an empty document.
 */
import { Effect, Option, Schema } from "effect"

import { ReviewCheckout } from "./ReviewCheckout.js"
import { readReviewMetadata } from "./ReviewMetadata.js"

const isRepositoryPath = (path: string) =>
  path.length > 0 && !path.startsWith("/") && !path.includes("\0") &&
  path.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..")

/** A path inside the repository: relative, `/`-separated, never leaving the repository root. */
export const RepositoryPath = Schema.String.check(
  Schema.makeFilter(isRepositoryPath, { expected: "a relative path inside the repository" })
)

/**
 * Which file to show: at the merge base, at the source commit (a symlink or submodule, which the
 * working tree would resolve), or nothing because the file is absent on that side.
 */
export const BlobRequest = Schema.Struct({
  side: Schema.Literals(["base", "source", "absent"]),
  path: RepositoryPath
})

/** A decoded {@link BlobRequest}. */
export type BlobRequest = typeof BlobRequest.Type

/** {@link BlobRequest} as the JSON text carried in a URI query. */
export const BlobRequestJson = Schema.fromJsonString(BlobRequest)

/** The URI query is not a request this extension made, or this window holds no review. */
export class BlobRequestInvalidError extends Schema.TaggedError<BlobRequestInvalidError>()(
  "BlobRequestInvalidError",
  { query: Schema.String }
) {}

/**
 * CodeCommit named a changed file by a path that is not inside the repository. Its diff is not
 * opened: the path would reach outside the checkout.
 */
export class ChangedPathInvalidError extends Schema.TaggedError<ChangedPathInvalidError>()(
  "ChangedPathInvalidError",
  { path: Schema.String }
) {}

/** A changed file's path, checked to stay inside the repository before it is joined to the checkout. */
export const repositoryPath = (path: string) =>
  Schema.decodeEffect(RepositoryPath)(path).pipe(Effect.mapError(() => new ChangedPathInvalidError({ path })))

/** The query text for a request; a path outside the repository fails typed instead of throwing. */
export const encodeBlobRequest = (request: BlobRequest) =>
  Schema.encodeEffect(BlobRequestJson)(request).pipe(
    Effect.mapError(() => new ChangedPathInvalidError({ path: request.path }))
  )

/** The document text for a URI query, read from the review checkout open in this window. */
export const readBlobDocument = Effect.fn("readBlobDocument")(function*(
  input: { readonly checkoutPath: string; readonly query: string }
) {
  const checkout = yield* ReviewCheckout
  const invalid = new BlobRequestInvalidError({ query: input.query })
  const request = yield* Schema.decodeEffect(BlobRequestJson)(input.query).pipe(Effect.mapError(() => invalid))
  if (request.side === "absent") return ""

  const maybeMetadata = yield* readReviewMetadata(input.checkoutPath)
  if (Option.isNone(maybeMetadata)) return yield* invalid

  return yield* checkout.show({
    checkoutPath: input.checkoutPath,
    commit: request.side === "base" ? maybeMetadata.value.baseCommit : maybeMetadata.value.sourceCommit,
    path: request.path
  })
})
