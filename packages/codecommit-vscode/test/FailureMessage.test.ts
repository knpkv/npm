import { assert, describe, it } from "@effect/vitest"
import { AwsProfileName, AwsRegion, PullRequestId, RepositoryName } from "@knpkv/codecommit-core/Domain.js"
import { AwsCredentialError } from "@knpkv/codecommit-core/Errors.js"
import { GitCheckoutDirtyError, GitCommandError } from "@knpkv/codecommit-core/ProfileGitCheckout.js"
import { PullRequestAccountSignInRequiredError } from "@knpkv/codecommit-core/ReadClient.js"

import { AccountPickCancelledError } from "../src/AccountPicker.js"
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
})

describe("failureSeverity", () => {
  it("keeps a closed pick or a declined open quiet and pops up everything else", () => {
    assert.strictEqual(failureSeverity(new AccountPickCancelledError({ candidates: 2 })), "quiet")
    assert.strictEqual(
      failureSeverity(new OpenDeclinedError({ repositoryName: "payments-api", pullRequestId: "42" })),
      "quiet"
    )
    assert.strictEqual(
      failureSeverity(new GitCommandError({ args: ["fetch"], exitCode: 1, stderr: "" })),
      "error"
    )
  })
})
