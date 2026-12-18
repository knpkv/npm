import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"

import { AwsProfileName, AwsRegion, CodeCommitPullRequestUrl } from "../src/Domain.js"
import { AwsApiError, AwsCredentialError } from "../src/Errors.js"
import type { CodeCommitReadAccount } from "../src/ReadClient/models.js"
import { CodeCommitReadClient } from "../src/ReadClient/ReadClient.js"
import { CodeCommitReadProvider, type CodeCommitReadProviderService } from "../src/ReadClient/ReadProvider.js"
import { accountsFromConfig, resolvePullRequestAccount } from "../src/ReadClient/resolvePullRequestAccount.js"

const region = AwsRegion.make("eu-west-1")
const usRegion = AwsRegion.make("us-east-1")

/**
 * A profile's name says how its account answers: `team-b.payments-api` holds PR 42 in
 * payments-api, `team-c.missing` has no PR 42, `team-d.signed-out` needs `aws sso login`.
 */
type Answer = "payments-api" | "other-repo" | "missing" | "signed-out" | "broken"
const answers: ReadonlyArray<Answer> = ["payments-api", "other-repo", "missing", "signed-out", "broken"]

const account = (profile: `${string}.${Answer}`, accountRegion = region): CodeCommitReadAccount => ({
  profile: AwsProfileName.make(profile),
  region: accountRegion
})

const profiles = (...names: ReadonlyArray<string>) => names.map((name) => AwsProfileName.make(name))

const pullRequestIn = (repositoryName: string) => ({
  pullRequest: {
    pullRequestId: "42",
    revisionId: "revision-42",
    title: "Review in code-server",
    authorArn: "arn:aws:sts::111111111111:assumed-role/Developer/author-01",
    pullRequestStatus: "OPEN",
    pullRequestTargets: [{
      repositoryName,
      sourceReference: "refs/heads/feature/review",
      destinationReference: "refs/heads/main",
      sourceCommit: "head-commit-42",
      destinationCommit: "base-commit-42",
      mergeBase: "merge-base-42"
    }],
    creationDate: new Date("2026-12-17T08:00:00.000Z"),
    lastActivityDate: new Date("2026-12-17T09:00:00.000Z")
  }
})

/** A read these tests never make: a typed provider failure, so a stray call shows as provider-error. */
const unused = (operation: string) => () =>
  Effect.fail(
    new AwsApiError({ operation, profile: AwsProfileName.make("unused"), region, cause: "not read by these tests" })
  )

/** Answers getPullRequest from the profile name; every other read is unused here. */
const provider: CodeCommitReadProviderService = {
  getCallerIdentity: unused("getCallerIdentity"),
  getBlob: unused("getBlob"),
  getCommit: unused("getCommit"),
  listPullRequestsPage: unused("listPullRequestsPage"),
  getRepository: unused("getRepository"),
  getDifferencesPage: unused("getDifferencesPage"),
  listRepositoriesPage: unused("listRepositoriesPage"),
  getPullRequest: ({ account: requested }) => {
    const apiError = (tag: string) =>
      new AwsApiError({
        operation: "getPullRequest",
        profile: requested.profile,
        region: requested.region,
        cause: { _tag: tag }
      })
    const replies = {
      "payments-api": () => Effect.succeed(pullRequestIn("payments-api")),
      "other-repo": () => Effect.succeed(pullRequestIn("other-repo")),
      missing: () => Effect.fail(apiError("PullRequestDoesNotExistException")),
      "signed-out": () =>
        Effect.fail(new AwsCredentialError({ profile: requested.profile, region: requested.region, cause: "expired" })),
      broken: () => Effect.fail(apiError("InternalServerError"))
    } satisfies Record<Answer, () => ReturnType<CodeCommitReadProviderService["getPullRequest"]>>
    const answer = answers.find((candidate) => requested.profile.endsWith(`.${candidate}`))

    return answer === undefined ? Effect.fail(apiError("UnscriptedProfile")) : replies[answer]()
  }
}

const clientLayer = CodeCommitReadClient.layer.pipe(Layer.provide(Layer.succeed(CodeCommitReadProvider, provider)))

const locator = Schema.decodeSync(CodeCommitPullRequestUrl)(
  "https://eu-west-1.console.aws.amazon.com/codesuite/codecommit/repositories/payments-api/pull-requests/42/changes?region=eu-west-1"
)

it.layer(clientLayer)("resolvePullRequestAccount", (it) => {
  it.effect("picks the one account whose pull request lives in the URL's repository", () =>
    Effect.gen(function*() {
      const result = yield* resolvePullRequestAccount(locator, [
        account("team-a.other-repo"),
        account("team-b.payments-api"),
        account("team-c.missing")
      ])
      assert.strictEqual(result._tag, "Found")
      if (result._tag !== "Found") return
      assert.strictEqual(result.match.account.profile, "team-b.payments-api")
      assert.strictEqual(result.match.pullRequest.sourceCommit, "head-commit-42")
      assert.deepStrictEqual(result.unreachable, [])
    }))

  it.effect("returns every match when two accounts hold the same repository and id", () =>
    Effect.gen(function*() {
      const result = yield* resolvePullRequestAccount(locator, [
        account("team-a.payments-api"),
        account("team-b.payments-api")
      ])
      assert.strictEqual(result._tag, "Ambiguous")
      if (result._tag !== "Ambiguous") return
      assert.deepStrictEqual(
        result.matches.map((match) => match.account.profile),
        profiles("team-a.payments-api", "team-b.payments-api")
      )
    }))

  it.effect("asks only accounts in the URL's region", () =>
    Effect.gen(function*() {
      // Asking the us-east-1 account would add a second match and make the result ambiguous.
      const result = yield* resolvePullRequestAccount(locator, [
        account("team-a.payments-api"),
        account("team-us.payments-api", usRegion)
      ])
      assert.strictEqual(result._tag, "Found")
    }))

  it.effect("reports sign-in, not absence, when the only unanswered profile is signed out", () =>
    Effect.gen(function*() {
      const error = yield* resolvePullRequestAccount(locator, [
        account("team-a.missing"),
        account("team-b.signed-out")
      ]).pipe(Effect.flip)
      assert.strictEqual(error._tag, "PullRequestAccountSignInRequiredError")
      if (error._tag !== "PullRequestAccountSignInRequiredError") return
      assert.deepStrictEqual(error.profiles, profiles("team-b.signed-out"))
    }))

  it.effect("fails not-found naming every probed profile when no account holds it", () =>
    Effect.gen(function*() {
      const error = yield* resolvePullRequestAccount(locator, [
        account("team-a.missing"),
        account("team-b.other-repo"),
        account("team-c.broken")
      ]).pipe(Effect.flip)
      assert.strictEqual(error._tag, "PullRequestAccountNotFoundError")
      if (error._tag !== "PullRequestAccountNotFoundError") return
      assert.deepStrictEqual(error.probedProfiles, profiles("team-a.missing", "team-b.other-repo", "team-c.broken"))
      assert.deepStrictEqual(error.unreachableProfiles, profiles("team-c.broken"))
    }))

  it.effect("keeps a match but lists the profiles it could not ask", () =>
    Effect.gen(function*() {
      const result = yield* resolvePullRequestAccount(locator, [
        account("team-a.payments-api"),
        account("team-b.signed-out")
      ])
      assert.strictEqual(result._tag, "Found")
      assert.deepStrictEqual(
        result.unreachable.map((entry) => [entry.account.profile, entry.reason]),
        [["team-b.signed-out", "sign-in-required"]]
      )
    }))
})

describe("accountsFromConfig", () => {
  it("expands enabled accounts per region and drops disabled ones", () => {
    const accounts = accountsFromConfig([
      { profile: AwsProfileName.make("team-a.missing"), regions: [region, usRegion], enabled: true },
      { profile: AwsProfileName.make("team-off.missing"), regions: [region], enabled: false }
    ])
    assert.deepStrictEqual(accounts, [account("team-a.missing"), account("team-a.missing", usRegion)])
  })
})
