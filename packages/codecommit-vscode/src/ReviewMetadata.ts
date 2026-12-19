/**
 * What a review checkout remembers about its pull request, and where checkouts live.
 *
 * Opening a pull request clones it, writes this record into the clone's `.git`, then reopens the
 * window on the clone. The reopened window reads the record back to rebuild the changed-files view,
 * so it must hold everything that view needs without asking CodeCommit which account to use.
 */
import { AwsProfileName, AwsRegion, PullRequestId, RepositoryName } from "@knpkv/codecommit-core/Domain.js"
import { CodeCommitCommitId } from "@knpkv/codecommit-core/ReadClient.js"
import { Effect, Option, Schema } from "effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"

/** The record written to {@link metadataPath}. */
export class ReviewMetadata extends Schema.Class<ReviewMetadata>("ReviewMetadata")({
  profile: AwsProfileName,
  region: AwsRegion,
  accountId: Schema.NonEmptyString,
  repositoryName: RepositoryName,
  pullRequestId: PullRequestId,
  title: Schema.NonEmptyString,
  sourceReference: Schema.NonEmptyString,
  sourceCommit: CodeCommitCommitId,
  /** The merge base the diff's left side is read from, so the diff matches CodeCommit's. */
  baseCommit: CodeCommitCommitId,
  /**
   * The branch the pull request merges into, such as `refs/heads/main`. GitLens names the compare's
   * left side by it when it still points at the merge base. Absent in records written before it was
   * kept; those compare against the merge base's SHA.
   */
  destinationReference: Schema.optionalKey(Schema.NonEmptyString)
}) {}

/** JSON text of {@link ReviewMetadata}, both ways. */
export const ReviewMetadataJson = Schema.fromJsonString(ReviewMetadata)

const METADATA_FILE = "codecommit-review.json"

/** Where a clone keeps its {@link ReviewMetadata}: inside `.git`, so it never shows as a change. */
export const metadataPath = (path: Path.Path, checkoutPath: string): string =>
  path.join(checkoutPath, ".git", METADATA_FILE)

/**
 * One directory per pull request, keyed by account so two accounts' same-named repositories with
 * the same pull request id never share a clone.
 */
export const reviewCheckoutPath = (
  path: Path.Path,
  checkout: {
    readonly reviewRoot: string
    readonly accountId: string
    readonly region: string
    readonly repositoryName: string
    readonly pullRequestId: string
  }
): string =>
  path.join(
    checkout.reviewRoot,
    checkout.accountId,
    checkout.region,
    checkout.repositoryName,
    `pr-${checkout.pullRequestId}`
  )

/** The record in a checkout's `.git` is not one this extension wrote. */
export class ReviewMetadataInvalidError extends Schema.TaggedError<ReviewMetadataInvalidError>()(
  "ReviewMetadataInvalidError",
  { path: Schema.String }
) {}

/** Write the record into the checkout's `.git`. */
export const writeReviewMetadata = Effect.fn("ReviewMetadata.write")(function*(
  checkout: { readonly checkoutPath: string; readonly metadata: ReviewMetadata }
) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  // A constructed record always encodes, so a failure here is a defect, not an outcome.
  const text = yield* Schema.encodeEffect(ReviewMetadataJson)(checkout.metadata).pipe(Effect.orDie)

  yield* fs.writeFileString(metadataPath(path, checkout.checkoutPath), text)
})

/**
 * The record of the folder open in this window. A folder that is not a review checkout has none:
 * that is `Option.none()`, not a failure.
 */
export const readReviewMetadata = Effect.fn("ReviewMetadata.read")(function*(checkoutPath: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const file = metadataPath(path, checkoutPath)
  const present = yield* fs.exists(file)
  if (!present) return Option.none<ReviewMetadata>()

  const text = yield* fs.readFileString(file)
  const metadata = yield* Schema.decodeEffect(ReviewMetadataJson)(text).pipe(
    Effect.mapError(() => new ReviewMetadataInvalidError({ path: file }))
  )

  return Option.some(metadata)
})
