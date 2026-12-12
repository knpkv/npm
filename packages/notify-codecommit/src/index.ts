/**
 * An AWS CodeCommit source for `@knpkv/notify-core`: pull requests the caller authored or reviews, across
 * every repository of every configured account.
 *
 * **Mental model**
 *
 * - Each poll asks STS who the caller is per account, lists every repository, reads its open pull
 *   requests, and keeps those the caller wrote or sits in an approval pool of. Only those have their
 *   activity and comments read, so the cost follows the pull requests you follow, not the account.
 * - A merged or closed pull request leaves the open list at once, so the keys in the poll's `Recall` that
 *   are no longer open are read again by id. A closed one is returned until {@link CLOSED_FOR_MS} after
 *   its last activity, long enough for the close itself to be told even after a missed pass.
 * - Credentials come from the AWS profile (SSO included) through `@knpkv/codecommit-core`. An expired
 *   session fails the poll as `auth:<profile>` with the login command to run.
 * - Accounts are read at once. A poll longer than {@link POLL_TIMEOUT} fails as `timeout`.
 * - One source fails as a whole, so one expired profile would hold back every account's activity.
 *   {@link makeCodeCommitSources} builds one source per account, each failing and recovering alone.
 *
 * @module
 */
import type { CodeCommitReadAccount, CodeCommitReadError } from "@knpkv/codecommit-core/ReadClient.js"
import { CodeCommitActivityClient, CodeCommitReadClient, relationOf } from "@knpkv/codecommit-core/ReadClient.js"
import type { Item, Recall, Source } from "@knpkv/notify-core"
import { SourceFailed } from "@knpkv/notify-core"
import type * as Cause from "effect/Cause"
import * as Clock from "effect/Clock"
import * as Duration from "effect/Duration"
import * as Effect from "effect/Effect"
import * as Stream from "effect/Stream"
import { itemOf, keyOf, parseKey, type PullRequestRead } from "./PullRequest.js"

export * from "./PullRequest.js"

/** Options for {@link makeCodeCommitSource}. */
export interface CodeCommitSourceOptions {
  /** The source's name in state and banners. Default `codecommit`. */
  readonly name?: string | undefined
  /** The AWS profiles and regions to read. Every repository in each is read. */
  readonly accounts: ReadonlyArray<CodeCommitReadAccount>
}

/** How long after its last activity a merged or closed pull request is still read. */
export const CLOSED_FOR_MS = 24 * 60 * 60 * 1000
/** Longest a whole poll may take. */
export const POLL_TIMEOUT = Duration.seconds(90)
/** Repositories and pull requests read at once, per account. */
export const CONCURRENCY = 4

const failure = (source: string) => (error: CodeCommitReadError | Cause.TimeoutError): SourceFailed => {
  switch (error._tag) {
    case "AwsCredentialError":
      return new SourceFailed({
        source,
        reason: `auth:${error.profile}`,
        detail: `AWS credentials for ${error.profile} (${error.region}) are not usable`,
        fix: `aws sso login --profile ${error.profile}`
      })
    case "AwsThrottleError":
      return new SourceFailed({
        source,
        reason: "throttled",
        detail: `CodeCommit throttled ${error.operation} after ${error.retryCount} retries`
      })
    case "AwsApiError":
      return new SourceFailed({
        source,
        reason: `api:${error.operation}`,
        detail: `CodeCommit ${error.operation} failed for ${error.profile} (${error.region})`
      })
    case "CodeCommitReadNotFoundError":
      return new SourceFailed({
        source,
        reason: `not-found:${error.operation}`,
        detail: `${error.operation}: not found`
      })
    case "CodeCommitMalformedResponseError":
      return new SourceFailed({
        source,
        reason: `malformed:${error.operation}`,
        detail: `CodeCommit answered ${error.operation} in an unexpected shape (${error.diagnosticCode})`
      })
    case "CodeCommitBlobTooLargeError":
      return new SourceFailed({ source, reason: "blob-too-large", detail: `${error.operation}: blob too large` })
    case "TimeoutError":
      return new SourceFailed({
        source,
        reason: "timeout",
        detail: `CodeCommit was not read within ${Duration.format(POLL_TIMEOUT)}`
      })
  }
}

/**
 * Builds the source. Needs `CodeCommitReadClient` and `CodeCommitActivityClient` (their `live` layers,
 * over `AwsClientConfig` and an `HttpClient`).
 */
export const makeCodeCommitSource = Effect.fn("notify.makeCodeCommitSource")(function*(
  options: CodeCommitSourceOptions
) {
  const read = yield* CodeCommitReadClient
  const activity = yield* CodeCommitActivityClient
  const name = options.name ?? "codecommit"
  const parallel = { concurrency: CONCURRENCY }

  const hydrate = (account: CodeCommitReadAccount, revision: PullRequestRead["revision"]) =>
    Effect.all({
      events: Stream.runCollect(activity.streamPullRequestEvents({ account, pullRequestId: revision.pullRequestId })),
      comments: Stream.runCollect(
        activity.streamPullRequestComments({ account, pullRequestId: revision.pullRequestId })
      )
    }).pipe(Effect.map(({ comments, events }): PullRequestRead => ({ account, revision, events, comments })))

  const openIn = (account: CodeCommitReadAccount) =>
    Stream.runCollect(activity.streamRepositories(account)).pipe(
      Effect.flatMap((repositories) =>
        Effect.forEach(
          repositories,
          (repositoryName) => Stream.runCollect(read.streamPullRequests({ account, repositoryName, status: "OPEN" })),
          parallel
        )
      ),
      Effect.map((pages) => pages.flat())
    )

  /** Recalled pull requests of this account that left the open list, read by id. A deleted one is skipped. */
  const recalledIn = (account: CodeCommitReadAccount, recall: Recall, open: ReadonlySet<string>, now: number) =>
    Effect.forEach(
      recall.keys.flatMap((key) => {
        const parts = parseKey(key)
        return parts !== undefined && parts.profile === account.profile && parts.region === account.region &&
            !open.has(key)
          ? [parts.pullRequestId]
          : []
      }),
      (pullRequestId) =>
        read.getPullRequest({ account, pullRequestId }).pipe(
          Effect.map((revision) => [revision]),
          Effect.catchTag("CodeCommitReadNotFoundError", () => Effect.succeed([]))
        ),
      parallel
    ).pipe(
      Effect.map((found) =>
        found.flat().filter((revision) =>
          revision.status === "OPEN" || now - revision.lastActivityDate.getTime() < CLOSED_FOR_MS
        )
      )
    )

  const pollAccount = (account: CodeCommitReadAccount, recall: Recall, now: number) =>
    Effect.gen(function*() {
      const caller = (yield* read.discoverAccount(account)).arn
      const open = yield* openIn(account)
      const openKeys = new Set(open.map((revision) => keyOf(account, revision.pullRequestId)))
      const recalled = yield* recalledIn(account, recall, openKeys, now)
      const followed = [...open, ...recalled].filter((revision) => relationOf(caller, revision) !== "none")
      const reads = yield* Effect.forEach(followed, (revision) => hydrate(account, revision), parallel)
      return reads.flatMap((pullRequest) => {
        const item = itemOf(caller, pullRequest)
        return item === undefined ? [] : [item]
      })
    })

  const failed = failure(name)
  const poll = (recall: Recall) =>
    Effect.gen(function*() {
      const now = yield* Clock.currentTimeMillis
      const perAccount = yield* Effect.forEach(options.accounts, (account) => pollAccount(account, recall, now), {
        concurrency: "unbounded"
      })
      return perAccount.flat()
    }).pipe(
      Effect.timeout(POLL_TIMEOUT),
      Effect.mapError(failed),
      Effect.map((items): ReadonlyArray<Item> => items)
    )

  return { name, poll } satisfies Source
})

/**
 * One source per account, so an expired profile is told alone while the other accounts keep telling.
 * With one account the source keeps `name`; with more, each is `<name>:<profile>`, or
 * `<name>:<profile>/<region>` when a profile is listed for several regions.
 */
export const makeCodeCommitSources = (options: CodeCommitSourceOptions) => {
  const base = options.name ?? "codecommit"
  const nameOf = (account: CodeCommitReadAccount): string => {
    if (options.accounts.length === 1) return base
    const sameProfile = options.accounts.filter((other) => other.profile === account.profile).length
    return sameProfile > 1 ? `${base}:${account.profile}/${account.region}` : `${base}:${account.profile}`
  }
  return Effect.forEach(
    options.accounts,
    (account) => makeCodeCommitSource({ name: nameOf(account), accounts: [account] })
  )
}
