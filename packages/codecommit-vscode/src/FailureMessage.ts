/**
 * The one line a person reads when opening or showing a pull request fails: what went wrong and,
 * where there is one, what to do next. Never carries a token or a sign-in URL; failures hold none.
 */
import type { AwsApiError, AwsCredentialError, AwsThrottleError } from "@knpkv/codecommit-core/Errors.js"
import { type GitCheckoutError, gitFailureSummary } from "@knpkv/codecommit-core/ProfileGitCheckout.js"
import type {
  CodeCommitReadError,
  PullRequestAccountNotFoundError,
  PullRequestAccountSignInRequiredError
} from "@knpkv/codecommit-core/ReadClient.js"
import type { CodeCommitReviewConflictError } from "@knpkv/codecommit-core/ReviewClient.js"
import { Match, Schema } from "effect"
import type * as PlatformError from "effect/PlatformError"

import { AccountPickCancelledError } from "./AccountPicker.js"
import { ApprovalDeclinedError, type NotAReviewCheckoutError, type ReviewedHeadChangedError } from "./Approval.js"
import type { ReviewConfigUnreadableError } from "./Candidates.js"
import type { CheckoutBusyError } from "./CheckoutLock.js"
import type { BlobRequestInvalidError, ChangedPathInvalidError } from "./DiffDocument.js"
import type { EditorCallError } from "./EditorCall.js"
import { OpenDeclinedError } from "./OpenConsent.js"
import type { InvalidPullRequestUrlError, MergeBaseMissingError } from "./OpenPullRequest.js"
import type { ReviewMetadataInvalidError } from "./ReviewMetadata.js"

/** Every failure the extension's flows report to a person. */
export type ReviewFailure =
  | AccountPickCancelledError
  | ApprovalDeclinedError
  | BlobRequestInvalidError
  | ChangedPathInvalidError
  | CheckoutBusyError
  | CodeCommitReadError
  | CodeCommitReviewConflictError
  | EditorCallError
  | GitCheckoutError
  | InvalidPullRequestUrlError
  | MergeBaseMissingError
  | NotAReviewCheckoutError
  | OpenDeclinedError
  | PlatformError.PlatformError
  | PullRequestAccountNotFoundError
  | PullRequestAccountSignInRequiredError
  | ReviewConfigUnreadableError
  | ReviewedHeadChangedError
  | ReviewMetadataInvalidError

const signInHint = (profiles: ReadonlyArray<string>) =>
  profiles.map((profile) => `aws sso login --profile '${profile.replaceAll("'", "'\\''")}'`).join(" or ")

const awsFailure = (error: AwsApiError | AwsCredentialError | AwsThrottleError) =>
  Match.valueTags(error, {
    AwsApiError: ({ operation, profile }) => `CodeCommit ${operation} failed for profile ${profile}.`,
    AwsCredentialError: ({ profile }) => `Profile ${profile} needs a sign-in: run ${signInHint([profile])}.`,
    AwsThrottleError: ({ operation }) => `CodeCommit throttled ${operation}; try again in a moment.`
  })

const conflictMessage = ({ reason }: CodeCommitReviewConflictError): string => {
  switch (reason) {
    case "source-commit-changed":
    case "revision-changed":
      return "The PR was updated after this checkout; open it again and review the new head."
    case "pull-request-closed":
      return "The PR is closed or merged; its approval cannot change."
    case "approval-by-author":
      return "CodeCommit does not let a PR's author approve it or revoke an approval."
    case "approval-rules-unsatisfied":
    case "caller-account-changed":
    case "destination-commit-changed":
    case "destination-reference-changed":
    case "merge-conflict":
    case "repository-account-changed":
    case "repository-changed":
      return `CodeCommit refused: the PR changed (${reason}); open it again.`
  }
}

/** The text for one failure. */
export const failureMessage = (error: ReviewFailure): string =>
  Match.valueTags(error, {
    AccountPickCancelledError: () => "No account picked; the pull request was not opened.",
    ApprovalDeclinedError: ({ change, pullRequestId }) =>
      `PR ${pullRequestId} was not ${change === "approve" ? "approved" : "revoked"}.`,
    BlobRequestInvalidError: () => "This diff side was not made by the CodeCommit extension.",
    ChangedPathInvalidError: ({ path }) =>
      `CodeCommit names a changed file "${path}" that is not inside the repository; its diff is not opened.`,
    AwsApiError: awsFailure,
    AwsCredentialError: awsFailure,
    AwsThrottleError: awsFailure,
    CodeCommitBlobTooLargeError: ({ operation }) => `CodeCommit ${operation}: the file is too large to show.`,
    CodeCommitMalformedResponseError: ({ operation }) =>
      `CodeCommit ${operation} returned an answer this extension cannot read.`,
    CodeCommitReadNotFoundError: ({ operation }) => `CodeCommit ${operation}: not found.`,
    CodeCommitReviewConflictError: conflictMessage,
    EditorCallError: ({ call, message }) => `The editor refused ${call}: ${message}`,
    GitCommandError: gitFailureSummary,
    GitSpawnError: gitFailureSummary,
    GitCheckoutDirtyError: ({ changedPaths, path }) =>
      `The checkout at ${path} has local changes (${changedPaths.join(", ")}); commit, stash or discard them first.`,
    GitCheckoutRemoteMismatchError: ({ expected, path }) =>
      `${path} is a clone of another repository, not ${expected}; move it aside and open again.`,
    GitCheckoutCommitMissingError: ({ commit }) =>
      `Commit ${commit} is not on the source branch any more; the pull request was updated, open it again.`,
    GitCheckoutHeadMismatchError: ({ actual, expected }) =>
      `The checkout is at ${actual}, not the reviewed ${expected}.`,
    CheckoutBusyError: ({ lockPath }) =>
      `Another window is still opening this pull request. If none is, remove ${lockPath} and open again.`,
    OpenDeclinedError: ({ pullRequestId, repositoryName }) => `${repositoryName} PR ${pullRequestId} was not opened.`,
    InvalidPullRequestUrlError: () => "That is not a CodeCommit pull request URL from the AWS console.",
    NotAReviewCheckoutError: () => "This window has no review checkout open; open a PR first.",
    MergeBaseMissingError: ({ pullRequestId, repositoryName }) =>
      `CodeCommit reports no merge base for ${repositoryName} PR ${pullRequestId}, so its diff cannot be shown.`,
    PlatformError: ({ message }) => `File system: ${message}`,
    PullRequestAccountNotFoundError: ({ probedProfiles, pullRequestId, repositoryName }) =>
      `No enabled account holds ${repositoryName} PR ${pullRequestId} (asked ${probedProfiles.join(", ") || "none"}).`,
    PullRequestAccountSignInRequiredError: ({ profiles }) =>
      `Not found in the signed-in accounts. Sign in and open again: ${signInHint(profiles)}.`,
    ReviewConfigUnreadableError: ({ message }) => message,
    ReviewedHeadChangedError: ({ checkoutCommit, pullRequestId, shownCommit }) =>
      `PR ${pullRequestId} was reopened at ${checkoutCommit.slice(0, 12)} after this list showed ${
        shownCommit.slice(0, 12)
      }; the list is refreshed, review it before approving.`,
    ReviewMetadataInvalidError: ({ path }) => `${path} is not a review record this extension wrote.`
  })

/** How loudly to report a failure: `quiet` goes to the log only, `error` also pops up. */
export type FailureSeverity = "quiet" | "error"

const isPersonsChoice = Schema.is(Schema.Union([AccountPickCancelledError, ApprovalDeclinedError, OpenDeclinedError]))

/** A person closing a pick or declining an open or approval chose to stop; everything else is a real failure. */
export const failureSeverity = (error: ReviewFailure): FailureSeverity => isPersonsChoice(error) ? "quiet" : "error"
