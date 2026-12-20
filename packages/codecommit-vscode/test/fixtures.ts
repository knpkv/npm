/**
 * Shared fakes for the extension's tests: a raw CodeCommit provider whose answers are scripted per
 * test, and a git boundary that never spawns. Identities are synthetic.
 */
import { AwsProfileName, AwsRegion } from "@knpkv/codecommit-core/Domain.js"
import { AwsApiError } from "@knpkv/codecommit-core/Errors.js"
import { GitCommandError } from "@knpkv/codecommit-core/ProfileGitCheckout.js"
import {
  CodeCommitReadClient,
  CodeCommitReadProvider,
  type CodeCommitReadProviderService
} from "@knpkv/codecommit-core/ReadClient.js"
import { Effect, Layer, Option } from "effect"

import { ReviewCheckout, type ReviewCheckoutService } from "../src/ReviewCheckout.js"

export const region = AwsRegion.make("eu-west-1")

export const consoleUrl =
  "https://eu-west-1.console.aws.amazon.com/codesuite/codecommit/repositories/payments-api/pull-requests/42/changes?region=eu-west-1"

/** A read the test does not script: a typed provider failure, so a stray call fails the test visibly. */
export const unused = (operation: string) => () =>
  Effect.fail(new AwsApiError({ operation, profile: AwsProfileName.make("unused"), region, cause: "not scripted" }))

/** A provider where every read is unused; tests override the reads they script. */
export const provider = (overrides: Partial<CodeCommitReadProviderService>): CodeCommitReadProviderService => ({
  getCallerIdentity: unused("getCallerIdentity"),
  getBlob: unused("getBlob"),
  getCommit: unused("getCommit"),
  listPullRequestsPage: unused("listPullRequestsPage"),
  getPullRequest: unused("getPullRequest"),
  getRepository: unused("getRepository"),
  getDifferencesPage: unused("getDifferencesPage"),
  listRepositoriesPage: unused("listRepositoriesPage"),
  ...overrides
})

/**
 * The read client over a scripted provider. Fresh: Effect shares a built layer between provide
 * calls, so without it a test's own provider would be ignored for the one the suite built first.
 */
export const clientLayer = (service: CodeCommitReadProviderService) =>
  Layer.fresh(CodeCommitReadClient.layer).pipe(Layer.provide(Layer.succeed(CodeCommitReadProvider, service)))

/** PR 42 in payments-api as `get-pull-request` returns it; `mergeBase: null` leaves the field out. */
export const rawPullRequest = ({ mergeBase }: { readonly mergeBase: string | null }) => {
  const target = {
    repositoryName: "payments-api",
    sourceReference: "refs/heads/feature/review",
    destinationReference: "refs/heads/main",
    sourceCommit: "head-commit-42",
    destinationCommit: "destination-commit-42"
  }
  return {
    pullRequest: {
      pullRequestId: "42",
      revisionId: "revision-42",
      title: "Review in code-server",
      authorArn: "arn:aws:sts::111111111111:assumed-role/Developer/author-01",
      pullRequestStatus: "OPEN",
      pullRequestTargets: [mergeBase === null ? target : { ...target, mergeBase }],
      creationDate: new Date("2026-12-17T08:00:00.000Z"),
      lastActivityDate: new Date("2026-12-17T09:00:00.000Z")
    }
  }
}

/** `sts get-caller-identity` for a synthetic reviewer in account 111111111111. */
export const rawCallerIdentity = {
  Account: "111111111111",
  Arn: "arn:aws:sts::111111111111:assumed-role/Reviewer/reviewer-01"
}

/** A git boundary that places nothing and shows nothing; tests override what they script. */
export const checkout = (overrides: Partial<ReviewCheckoutService>) =>
  ReviewCheckout.of({
    ensure: (input) => Effect.succeed({ path: input.path, head: input.sourceCommit, cloned: true }),
    show: (blob) =>
      Effect.fail(
        new GitCommandError({ args: ["show", `${blob.commit}:${blob.path}`], exitCode: 128, stderr: "not scripted" })
      ),
    // A clean checkout at PR 42's head, as an open leaves it.
    state: () => Effect.succeed({ head: "head-commit-42", changedPaths: [] }),
    hasCommit: () => Effect.succeed(true),
    resolveCommit: () => Effect.succeed(Option.none()),
    pointOriginHead: () => Effect.succeed(true),
    ...overrides
  })
