/**
 * Approve or revoke the pull request open in this window, as the reviewed head.
 *
 * The approval names the head the checkout was cloned at, not whatever CodeCommit shows now: if the
 * author pushed since, the review client's preflight refuses with `source-commit-changed` and nothing
 * is approved. The destination side is read fresh, so a busy destination branch does not block it.
 * The person confirms first; the editor shows a modal, tests answer directly.
 */
import { GitCheckoutDirtyError, GitCheckoutHeadMismatchError } from "@knpkv/codecommit-core/ProfileGitCheckout.js"
import { CodeCommitReadClient } from "@knpkv/codecommit-core/ReadClient.js"
import { CodeCommitReviewClient } from "@knpkv/codecommit-core/ReviewClient.js"
import { Context, Effect, Option, Schema } from "effect"

import type { EditorCallError } from "./EditorCall.js"
import { ReviewCheckout } from "./ReviewCheckout.js"
import { readReviewMetadata, type ReviewMetadata } from "./ReviewMetadata.js"

/** Which approval change to make. */
export type ApprovalChange = "approve" | "revoke-approval"

/** What the person is asked to confirm. */
export interface ApprovalPrompt {
  readonly change: ApprovalChange
  readonly metadata: ReviewMetadata
}

/** The folder open in this window is not a review checkout, so there is nothing to approve. */
export class NotAReviewCheckoutError extends Schema.TaggedError<NotAReviewCheckoutError>()(
  "NotAReviewCheckoutError",
  { path: Schema.String }
) {}

/** The person declined the approval change. */
export class ApprovalDeclinedError extends Schema.TaggedError<ApprovalDeclinedError>()(
  "ApprovalDeclinedError",
  { change: Schema.Literals(["approve", "revoke-approval"]), pullRequestId: Schema.String }
) {}

/**
 * The checkout moved to another head (another open of the same PR) after this window listed its
 * changed files: approving would name a head the person never saw.
 */
export class ReviewedHeadChangedError extends Schema.TaggedError<ReviewedHeadChangedError>()(
  "ReviewedHeadChangedError",
  { pullRequestId: Schema.String, shownCommit: Schema.String, checkoutCommit: Schema.String }
) {}

/** Asks the person whether to make one approval change. */
export class ApprovalConsent extends Context.Service<ApprovalConsent, {
  readonly confirm: (prompt: ApprovalPrompt) => Effect.Effect<void, ApprovalDeclinedError | EditorCallError>
}>()("@knpkv/codecommit-vscode/ApprovalConsent") {}

/**
 * Approve or revoke the checkout's pull request at the head it was cloned at; returns the receipt's summary.
 * `shownCommit` is the head the changed-files view was listed from: a checkout that moved since is refused
 * before the person is asked.
 */
export const changeApproval = Effect.fn("Approval.change")(function*(
  input: { readonly checkoutPath: string; readonly change: ApprovalChange; readonly shownCommit: string }
) {
  const maybeMetadata = yield* readReviewMetadata(input.checkoutPath)
  if (Option.isNone(maybeMetadata)) return yield* new NotAReviewCheckoutError({ path: input.checkoutPath })
  const metadata = maybeMetadata.value
  if (metadata.sourceCommit !== input.shownCommit) {
    return yield* new ReviewedHeadChangedError({
      pullRequestId: metadata.pullRequestId,
      shownCommit: input.shownCommit,
      checkoutCommit: metadata.sourceCommit
    })
  }
  const consent = yield* ApprovalConsent
  const readClient = yield* CodeCommitReadClient
  const reviewClient = yield* CodeCommitReviewClient
  const checkout = yield* ReviewCheckout

  // The diff's right side is the working file, so what the person read is the checkout as it is
  // now: it must still be the recorded head, with no tracked file edited.
  const state = yield* checkout.state(input.checkoutPath)
  if (state.head !== metadata.sourceCommit) {
    return yield* new GitCheckoutHeadMismatchError({
      path: input.checkoutPath,
      expected: metadata.sourceCommit,
      actual: state.head
    })
  }
  if (state.changedPaths.length > 0) {
    return yield* new GitCheckoutDirtyError({ path: input.checkoutPath, changedPaths: state.changedPaths })
  }

  yield* consent.confirm({ change: input.change, metadata })
  const account = { profile: metadata.profile, region: metadata.region }
  const current = yield* readClient.getPullRequest({ account, pullRequestId: metadata.pullRequestId })
  const receipt = yield* reviewClient.execute({
    _tag: input.change,
    target: {
      account,
      repositoryName: metadata.repositoryName,
      pullRequestId: metadata.pullRequestId,
      revisionId: current.revisionId,
      sourceCommit: metadata.sourceCommit,
      destinationCommit: current.destinationCommit,
      destinationReference: current.destinationReference
    }
  })
  return receipt.summary
})
