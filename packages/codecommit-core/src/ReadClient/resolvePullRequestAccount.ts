/**
 * Finds which configured AWS account holds the pull request a console URL names.
 *
 * A console PR URL carries region, repository and pull-request id but no account. Callers pass
 * the enabled accounts (for example from `~/.codecommit/config.json`); each one in the URL's region
 * is asked for the pull request, and only those whose repository matches count.
 *
 * @example
 * ```ts
 * const locator = yield* Schema.decodeUnknownEffect(CodeCommitPullRequestUrl)(url)
 * const result = yield* resolvePullRequestAccount(locator, accountsFromConfig(config))
 * // result._tag === "Found" | "Ambiguous"
 * ```
 *
 * @module
 */
import { Array, Data, Effect, Match, pipe, Schema } from "effect"

import type { AccountConfig } from "../ConfigService/internal.js"
import {
  AwsProfileName,
  AwsRegion,
  type CodeCommitPullRequestLocator,
  PullRequestId,
  RepositoryName
} from "../Domain.js"
import type { CodeCommitReadError } from "./errors.js"
import type { CodeCommitPullRequestRevision, CodeCommitReadAccount } from "./models.js"
import { CodeCommitReadClient } from "./ReadClient.js"

const PROBE_CONCURRENCY = 4

/** One account that holds the pull request, with the revision read from it. */
export interface PullRequestAccountMatch {
  readonly account: CodeCommitReadAccount
  readonly pullRequest: CodeCommitPullRequestRevision
}

/** A candidate account that could not be asked, so a match there can't be ruled out. */
export interface PullRequestAccountUnreachable {
  readonly account: CodeCommitReadAccount
  readonly reason: "sign-in-required" | "throttled" | "provider-error"
}

/**
 * Outcome of a successful resolution: exactly one account holds the pull request (`Found`), or
 * several hold one with this id in a repository of this name and the caller picks (`Ambiguous`).
 * `unreachable` lists candidates that could not be asked, so a match there can't be ruled out.
 */
export type PullRequestAccountResolution = Data.TaggedEnum<{
  Found: {
    readonly match: PullRequestAccountMatch
    readonly unreachable: ReadonlyArray<PullRequestAccountUnreachable>
  }
  Ambiguous: {
    readonly matches: Array.NonEmptyReadonlyArray<PullRequestAccountMatch>
    readonly unreachable: ReadonlyArray<PullRequestAccountUnreachable>
  }
}>

/** Constructors and `$is` / `$match` for {@link PullRequestAccountResolution}. */
export const PullRequestAccountResolution = Data.taggedEnum<PullRequestAccountResolution>()

/** No reachable candidate holds the pull request, and none needs a sign-in. */
export class PullRequestAccountNotFoundError extends Schema.TaggedError<PullRequestAccountNotFoundError>()(
  "PullRequestAccountNotFoundError",
  {
    region: AwsRegion,
    repositoryName: RepositoryName,
    pullRequestId: PullRequestId,
    probedProfiles: Schema.Array(AwsProfileName),
    unreachableProfiles: Schema.Array(AwsProfileName)
  }
) {}

/** No match found, and at least one candidate profile needs `aws sso login` before it can be asked. */
export class PullRequestAccountSignInRequiredError extends Schema.TaggedError<PullRequestAccountSignInRequiredError>()(
  "PullRequestAccountSignInRequiredError",
  {
    region: AwsRegion,
    repositoryName: RepositoryName,
    pullRequestId: PullRequestId,
    profiles: Schema.Array(AwsProfileName)
  }
) {}

/** Errors of {@link resolvePullRequestAccount}. */
export type PullRequestAccountResolutionError =
  | PullRequestAccountNotFoundError
  | PullRequestAccountSignInRequiredError

type ProbeOutcome = Data.TaggedEnum<{
  Match: { readonly match: PullRequestAccountMatch }
  Absent: {}
  Unreachable: { readonly unreachable: PullRequestAccountUnreachable }
}>

const ProbeOutcome = Data.taggedEnum<ProbeOutcome>()

/** A read failure as a probe outcome: not-found rules the account out, the rest leave it open. */
const outcomeOfReadError = (account: CodeCommitReadAccount) => (error: CodeCommitReadError): ProbeOutcome => {
  const unreachable = (reason: PullRequestAccountUnreachable["reason"]) =>
    ProbeOutcome.Unreachable({ unreachable: { account, reason } })

  return Match.valueTags(error, {
    CodeCommitReadNotFoundError: () => ProbeOutcome.Absent(),
    AwsCredentialError: () => unreachable("sign-in-required"),
    AwsThrottleError: () => unreachable("throttled"),
    AwsApiError: () => unreachable("provider-error"),
    CodeCommitBlobTooLargeError: () => unreachable("provider-error"),
    CodeCommitMalformedResponseError: () => unreachable("provider-error")
  })
}

/** Enabled config accounts expanded to one read account per configured region. */
export const accountsFromConfig = (
  accounts: ReadonlyArray<AccountConfig>
): ReadonlyArray<CodeCommitReadAccount> =>
  pipe(
    accounts,
    Array.filter((account) => account.enabled),
    Array.flatMap((account) => Array.map(account.regions, (region) => ({ profile: account.profile, region })))
  )

/** One match is `Found`, several are `Ambiguous`. */
const resolutionOfMatches = (
  matches: Array.NonEmptyReadonlyArray<PullRequestAccountMatch>,
  unreachable: ReadonlyArray<PullRequestAccountUnreachable>
): PullRequestAccountResolution =>
  Array.match(Array.tailNonEmpty(matches), {
    onEmpty: () => PullRequestAccountResolution.Found({ match: Array.headNonEmpty(matches), unreachable }),
    onNonEmpty: () => PullRequestAccountResolution.Ambiguous({ matches, unreachable })
  })

/** Ask every candidate in the locator's region for the pull request and classify the answers. */
export const resolvePullRequestAccount = Effect.fn("resolvePullRequestAccount")(function*(
  locator: CodeCommitPullRequestLocator,
  candidates: ReadonlyArray<CodeCommitReadAccount>
) {
  const client = yield* CodeCommitReadClient
  const inRegion = Array.filter(candidates, (account) => account.region === locator.region)

  const probe = (account: CodeCommitReadAccount) =>
    Effect.match(client.getPullRequest({ account, pullRequestId: locator.pullRequestId }), {
      onSuccess: (pullRequest) =>
        pullRequest.repositoryName === locator.repositoryName
          ? ProbeOutcome.Match({ match: { account, pullRequest } })
          : ProbeOutcome.Absent(),
      onFailure: outcomeOfReadError(account)
    })

  const outcomes = yield* Effect.forEach(inRegion, probe, { concurrency: PROBE_CONCURRENCY })
  const matches = pipe(outcomes, Array.filter(ProbeOutcome.$is("Match")), Array.map((outcome) => outcome.match))
  const unreachable = pipe(
    outcomes,
    Array.filter(ProbeOutcome.$is("Unreachable")),
    Array.map((outcome) => outcome.unreachable)
  )
  if (Array.isReadonlyArrayNonEmpty(matches)) {
    return resolutionOfMatches(matches, unreachable)
  }

  const signIn = Array.filter(unreachable, (entry) => entry.reason === "sign-in-required")
  if (Array.isReadonlyArrayNonEmpty(signIn)) {
    return yield* new PullRequestAccountSignInRequiredError({
      region: locator.region,
      repositoryName: locator.repositoryName,
      pullRequestId: locator.pullRequestId,
      profiles: Array.map(signIn, (entry) => entry.account.profile)
    })
  }

  return yield* new PullRequestAccountNotFoundError({
    region: locator.region,
    repositoryName: locator.repositoryName,
    pullRequestId: locator.pullRequestId,
    probedProfiles: Array.map(inRegion, (account) => account.profile),
    unreachableProfiles: Array.map(unreachable, (entry) => entry.account.profile)
  })
})
