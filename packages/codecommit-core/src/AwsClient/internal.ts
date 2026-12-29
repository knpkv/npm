/**
 * Shared helpers, parameter types, and transport schemas for all AwsClient
 * method files.
 *
 * Provides {@link withAwsContext} (credential acquisition + service provision +
 * throttle-retry + timeout), {@link throttleRetry} (exponential backoff on
 * ThrottlingException), {@link normalizeAuthor} (ARN → human name), and
 * {@link PullRequestDetail} (internal transport type for single-PR fetch
 * with approval rules, approver ARNs, and repo account ID).
 *
 * **Mental model**
 *
 * - {@link withAwsContext}: acquires credentials, provides Credentials + Region +
 *   HttpClient + AwsClientConfig to inner effect, wraps with optional throttle-retry + timeout
 * - {@link throttleRetry}: exponential backoff on AWS ThrottlingException
 * - {@link normalizeAuthor}: `arn:aws:sts::ACCT:assumed-role/Role/Session` → `Session`
 * - {@link PullRequestDetail}: transport type for single-PR path. Uses inline struct
 *   for `approvalRules` — Schema.Class constructors reject plain objects.
 *
 * **Gotchas**
 *
 * - `withAwsContext` effect type includes `AwsClientConfig` — inner effects
 *   that use `throttleRetry` need this in their context
 * - `PullRequestDetail.approvalRules` intentionally diverges from `Domain.ApprovalRule`
 *
 * @internal
 */
import * as DistilledCredentials from "@distilled.cloud/aws/Credentials"
import * as DistilledRegion from "@distilled.cloud/aws/Region"
import { Duration, Effect, Redacted, Schedule, Schema } from "effect"
import { HttpClient } from "effect/http"
import * as Predicate from "effect/Predicate"
import { AwsClientConfig, type AwsClientConfigContract, type AwsCredentialIdentity } from "../AwsClientConfig.js"
import {
  type Account,
  ApprovalUnknownReason,
  type AwsProfileName,
  type AwsRegion,
  PullRequestStatus
} from "../Domain.js"
import { AwsApiError, AwsCredentialError } from "../Errors.js"

export { AwsApiError, AwsCredentialError } from "../Errors.js"
export type { AwsClientError } from "../Errors.js"

/**
 * Check if an error is an AWS throttling exception.
 * Inspects structured error properties instead of pretty-printing.
 */
export const isThrottlingError = <UnparsedInput>(error: UnparsedInput): boolean => {
  const name = Predicate.hasProperty(error, "name") ? String(error.name) : ""
  const code = Predicate.hasProperty(error, "code") ? String(error.code).toLowerCase() : ""
  const message = Predicate.isError(error)
    ? error.message.toLowerCase()
    : Predicate.hasProperty(error, "message")
    ? String(error.message).toLowerCase()
    : ""
  return name === "ThrottlingException"
    || name === "TooManyRequestsException"
    || code === "throttling"
    || code === "requestlimitexceeded"
    || code === "slowdown"
    || message.includes("rate exceed")
    || message.includes("too many requests")
}

type AwsRuntimeEnv =
  | AwsClientConfig
  | DistilledCredentials.Credentials
  | DistilledRegion.Region
  | HttpClient.HttpClient

const makeThrottleSchedule = (config: AwsClientConfigContract) =>
  Schedule.max([
    Schedule.exponential(config.retryBaseDelay, 2).pipe(Schedule.jittered),
    Schedule.recurs(config.maxRetries)
  ]).pipe(
    Schedule.modifyDelay(({ duration }) =>
      Effect.succeed(Duration.min(duration, Duration.fromInputUnsafe(config.maxRetryDelay)))
    )
  )

/**
 * Pipe-friendly throttle retry. Reads schedule config from AwsClientConfig context.
 */
export const throttleRetry = <A, E, R>(
  effect: Effect.Effect<A, E, R>
): Effect.Effect<A, E, R | AwsClientConfig> =>
  Effect.flatMap(AwsClientConfig, (config) =>
    effect.pipe(
      Effect.retry({ schedule: makeThrottleSchedule(config), while: isThrottlingError })
    ))

/**
 * Normalize AWS author ARN to a human-readable name.
 *
 * e.g. `arn:aws:sts::...:assumed-role/Role/SessionName` → `SessionName`
 */
export const normalizeAuthor = (arn: string): string => {
  const parts = arn.split(":")
  const identityPart = parts[parts.length - 1] ?? ""
  const segments = identityPart.split("/")
  return segments[segments.length - 1] || arn
}

/**
 * Acquire AWS credentials for a profile.
 * Reads credential timeout from AwsClientConfig context.
 */
export const acquireCredentials = (
  profile: AwsProfileName,
  region: AwsRegion
): Effect.Effect<AwsCredentialIdentity, AwsCredentialError, AwsClientConfig> =>
  Effect.flatMap(AwsClientConfig, (config) =>
    Effect.tryPromise({
      try: () => config.credentialProvider({ profile, region }),
      catch: (cause) => new AwsCredentialError({ profile, region, cause })
    }).pipe(
      Effect.timeout(config.credentialTimeout),
      Effect.catchTag("TimeoutError", (cause) => new AwsCredentialError({ profile, region, cause }))
    ))

/** Credentials in the shape the AWS client signs with: the secret key and session token stay redacted. */
export const signingCredentials = (
  identity: AwsCredentialIdentity,
  region: AwsRegion
): DistilledCredentials.ResolvedCredentials =>
  DistilledCredentials.fromAwsCredentialIdentity({
    accessKeyId: identity.accessKeyId,
    secretAccessKey: Redacted.make(identity.secretAccessKey),
    ...(identity.sessionToken !== undefined && { sessionToken: Redacted.make(identity.sessionToken) }),
    ...(identity.expiration !== undefined && { expiration: identity.expiration })
  }, region)

/**
 * Create a typed AwsApiError for a specific operation.
 */
export const makeApiError = (operation: string, profile: AwsProfileName, region: AwsRegion, cause: unknown) =>
  new AwsApiError({ operation, profile, region, cause })

/**
 * Common account parameter shape. Derived from Domain.Account.
 */
export type AccountParams = Pick<Account, "profile" | "region">

/** Applies the interrupting timeout only to operations whose outcome remains safely retryable. */
export const applyAwsOperationTimeout = <A, E, R>(
  operation: string,
  account: AccountParams,
  effect: Effect.Effect<A, E, R>,
  timeout: Duration.Input | null
): Effect.Effect<A, E | AwsApiError, R> =>
  timeout === null
    ? effect
    : effect.pipe(
      Effect.timeout(timeout),
      Effect.catchTag(
        "TimeoutError",
        (cause) => Effect.fail(makeApiError(operation, account.profile, account.region, cause))
      )
    )

/**
 * Shared combinator: acquire credentials → provide AWS services → optional retry → timeout.
 * Eliminates boilerplate repeated across all AwsClient method files.
 */
export const withAwsContext = <A, E>(
  operation: string,
  account: AccountParams,
  effect: Effect.Effect<A, E, AwsRuntimeEnv>,
  options?: { readonly retry?: boolean; readonly timeout?: "none" | "stream" }
): Effect.Effect<A, E | AwsCredentialError | AwsApiError, AwsClientConfig | HttpClient.HttpClient> =>
  Effect.gen(function*() {
    const config = yield* AwsClientConfig
    const httpClient = yield* HttpClient.HttpClient
    const credentials = yield* acquireCredentials(account.profile, account.region)
    const timeout = options?.timeout === "none"
      ? null
      : options?.timeout === "stream"
      ? config.streamTimeout
      : config.operationTimeout

    const provided = effect.pipe(
      Effect.provideService(
        DistilledCredentials.Credentials,
        Effect.succeed(signingCredentials(credentials, account.region))
      ),
      Effect.provideService(HttpClient.HttpClient, httpClient),
      Effect.provideService(DistilledRegion.Region, Effect.succeed(account.region)),
      Effect.provideService(AwsClientConfig, config)
    )
    const attempted = options?.retry === false ? provided : throttleRetry(provided)

    return yield* applyAwsOperationTimeout(operation, account, attempted, timeout)
  })

// ---------------------------------------------------------------------------
// Method Parameter Types
// ---------------------------------------------------------------------------

export interface CreatePullRequestParams {
  readonly account: AccountParams
  readonly repositoryName: string
  readonly title: string
  readonly description?: string
  readonly sourceReference: string
  readonly destinationReference: string
}

export interface ListBranchesParams {
  readonly account: AccountParams
  readonly repositoryName: string
}

export interface GetCommentsForPullRequestParams {
  readonly account: AccountParams
  readonly pullRequestId: string
  /** @deprecated Currently unused — passing repositoryName without commit IDs triggers CommitIdRequiredException. Kept for API compatibility. */
  readonly repositoryName: string
}

export interface UpdatePullRequestTitleParams {
  readonly account: AccountParams
  readonly pullRequestId: string
  readonly title: string
}

export interface UpdatePullRequestDescriptionParams {
  readonly account: AccountParams
  readonly pullRequestId: string
  readonly description: string
}

export interface GetPullRequestParams {
  readonly account: AccountParams
  readonly pullRequestId: string
}

export interface GetDifferencesParams {
  readonly account: AccountParams
  readonly repositoryName: string
  readonly beforeCommitSpecifier: string
  readonly afterCommitSpecifier: string
}

export interface DiffStats {
  readonly filesAdded: number
  readonly filesModified: number
  readonly filesDeleted: number
}

export interface CreateApprovalRuleParams {
  readonly account: AccountParams
  readonly pullRequestId: string
  readonly approvalRuleName: string
  readonly approvalRuleContent: string
}

export interface UpdateApprovalRuleParams {
  readonly account: AccountParams
  readonly pullRequestId: string
  readonly approvalRuleName: string
  readonly newApprovalRuleContent: string
}

export interface DeleteApprovalRuleParams {
  readonly account: AccountParams
  readonly pullRequestId: string
  readonly approvalRuleName: string
}

export class PullRequestDetail extends Schema.Class<PullRequestDetail>("PullRequestDetail")({
  revisionId: Schema.String,
  sourceCommit: Schema.String,
  title: Schema.String,
  description: Schema.optional(Schema.String),
  author: Schema.String,
  status: PullRequestStatus,
  repositoryName: Schema.String,
  sourceBranch: Schema.String,
  destinationBranch: Schema.String,
  creationDate: Schema.Date,
  lastActivityDate: Schema.Date,
  mergedBy: Schema.optional(Schema.String),
  approvedBy: Schema.Array(Schema.String),
  approvedByArns: Schema.Array(Schema.String).pipe(Schema.withDecodingDefaultTypeKey(Effect.succeed([]))),
  /** Set when the last approver read failed: `approvedBy` is then only the last known list. */
  approversUnknown: Schema.optionalKey(Schema.Literal(true)),
  repoAccountId: Schema.optional(Schema.String),
  /** Whether the source merges cleanly into the destination, set by the merge check after decoding. */
  isMergeable: Schema.Boolean.pipe(Schema.withDecodingDefaultTypeKey(Effect.succeed(false))),
  /** The evaluated approval, set by the evaluation step after decoding; meaningless while `approvalUnknown` is set. */
  isApproved: Schema.Boolean.pipe(Schema.withDecodingDefaultTypeKey(Effect.succeed(false))),
  /** Set when this read's approval evaluation failed. */
  approvalUnknown: Schema.optional(ApprovalUnknownReason),
  // Inline struct instead of Domain.ApprovalRule — Schema.Class constructors reject plain objects
  // from buildApprovalRules(). PullRequestDetail is an internal transport type, not a domain boundary.
  approvalRules: Schema.Array(Schema.Struct({
    ruleName: Schema.String,
    requiredApprovals: Schema.Number,
    poolMembers: Schema.Array(Schema.String),
    poolMemberArns: Schema.Array(Schema.String).pipe(Schema.withDecodingDefaultTypeKey(Effect.succeed([]))),
    satisfied: Schema.Boolean,
    fromTemplate: Schema.optional(Schema.String)
  })).pipe(Schema.withDecodingDefaultTypeKey(Effect.succeed([])))
}) {}
