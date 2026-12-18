import { assert, describe, it } from "@effect/vitest"
import { AwsProfileName, AwsRegion, PullRequestId, RepositoryName } from "@knpkv/codecommit-core/Domain.js"
import { AwsCredentialError } from "@knpkv/codecommit-core/Errors.js"
import { GitCheckoutDirtyError, GitCommandError } from "@knpkv/codecommit-core/ProfileGitCheckout.js"
import { PullRequestAccountSignInRequiredError } from "@knpkv/codecommit-core/ReadClient.js"
import { CodeCommitReviewConflictError } from "@knpkv/codecommit-core/ReviewClient.js"

import { AccountPickCancelledError } from "../src/AccountPicker.js"
import { ApprovalDeclinedError, ReviewedHeadChangedError } from "../src/Approval.js"
import { EditorCallError } from "../src/EditorCall.js"
import { failureMessage, failureSeverity } from "../src/FailureMessage.js"
import { OpenDeclinedError } from "../src/OpenConsent.js"

const region = AwsRegion.make("eu-west-1")

describe("failureMessage", () => {
  it("tells the person which profiles to sign in to", () => {
    const error = new PullRequestAccountSignInRequiredError({
      region,
      repositoryName: RepositoryName.make("payments-api"),
      pullRequestId: PullRequestId.make("42"),
      profiles: [AwsProfileName.make("team-a.reviewer"), AwsProfileName.make("team-b.reviewer")]
    })
    assert.strictEqual(
      failureMessage(error),
      "Not found in the signed-in accounts. Sign in and open again: aws sso login --profile 'team-a.reviewer' or aws sso login --profile 'team-b.reviewer'."
    )
  })

  it("names an expired profile's sign-in command", () => {
    const error = new AwsCredentialError({ profile: AwsProfileName.make("team-a.reviewer"), region, cause: "expired" })
    assert.strictEqual(
      failureMessage(error),
      "Profile team-a.reviewer needs a sign-in: run aws sso login --profile 'team-a.reviewer'."
    )
  })

  /** The hint is pasted into a shell: a quote in a profile name must not end the quoted argument. */
  it("quotes a profile name with a single quote in the sign-in command", () => {
    const error = new AwsCredentialError({ profile: AwsProfileName.make("team-a's"), region, cause: "expired" })
    assert.strictEqual(
      failureMessage(error),
      "Profile team-a's needs a sign-in: run aws sso login --profile 'team-a'\\''s'."
    )
  })

  it("lists the local changes that block a checkout", () => {
    const error = new GitCheckoutDirtyError({ path: "/review/pr-42", changedPaths: ["src/a.ts", "notes.md"] })
    assert.strictEqual(
      failureMessage(error),
      "The checkout at /review/pr-42 has local changes (src/a.ts, notes.md); commit, stash or discard them first."
    )
  })

  it("passes git's own stderr through", () => {
    const error = new GitCommandError({ args: ["fetch"], exitCode: 128, stderr: "fatal: repository not found" })
    assert.strictEqual(failureMessage(error), "fatal: repository not found")
  })

  it("tells the person to reopen when the PR moved past the reviewed head", () => {
    const error = new CodeCommitReviewConflictError({ operation: "preflight", reason: "source-commit-changed" })
    assert.strictEqual(
      failureMessage(error),
      "The PR was updated after this checkout; open it again and review the new head."
    )
  })

  it("says the author can neither approve nor revoke, since CodeCommit refuses both", () => {
    const error = new CodeCommitReviewConflictError({ operation: "revoke", reason: "approval-by-author" })
    assert.strictEqual(
      failureMessage(error),
      "CodeCommit does not let a PR's author approve it or revoke an approval."
    )
  })

  it("names the head the list showed and the head the checkout moved to", () => {
    const error = new ReviewedHeadChangedError({
      pullRequestId: "42",
      shownCommit: "aaaaaaaaaaaa1111",
      checkoutCommit: "bbbbbbbbbbbb2222"
    })
    assert.strictEqual(
      failureMessage(error),
      "PR 42 was reopened at bbbbbbbbbbbb after this list showed aaaaaaaaaaaa; the list is refreshed, review it before approving."
    )
  })

  it("names the editor call that failed", () => {
    const error = new EditorCallError({ call: "vscode.diff", message: "no editor" })
    assert.strictEqual(failureMessage(error), "The editor refused vscode.diff: no editor")
  })
})

describe("failureSeverity", () => {
  it("keeps a closed pick or a declined open quiet and pops up everything else", () => {
    assert.strictEqual(failureSeverity(new AccountPickCancelledError({ candidates: 2 })), "quiet")
    assert.strictEqual(
      failureSeverity(new OpenDeclinedError({ repositoryName: "payments-api", pullRequestId: "42" })),
      "quiet"
    )
    assert.strictEqual(
      failureSeverity(new ApprovalDeclinedError({ change: "approve", pullRequestId: "42" })),
      "quiet"
    )
    assert.strictEqual(
      failureSeverity(new GitCommandError({ args: ["fetch"], exitCode: 1, stderr: "" })),
      "error"
    )
  })
})
