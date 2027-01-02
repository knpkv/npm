/**
 * Bulk PR fetch — streams all open PRs across repos for one account.
 *
 * Lists all repositories, discovers PR IDs per repo, then fetches full
 * details (approval rules, evaluation state, merge conflicts, approvers,
 * repo account ID) per PR and decodes into {@link PullRequest} domain objects.
 *
 * **Mental model**
 *
 * ```
 * listRepos → listPRIds → fetchPRDetails → getRepoAccount → decodePullRequest
 *                               │                  │
 *                       evaluateApprovalRules   getRepository
 *                       getPullRequest          (cached per repo)
 *                       getApprovalStates
 * ```
 *
 * - Two API responses merged per PR: `getPullRequest.approvalRules` (rule defs)
 *   + `evaluateApprovalRules` (satisfied names). Cross-ref via {@link buildApprovalRules}.
 * - {@link parseRuleContent}: AWS JSON `{Version, Statements[{ApprovalPoolMembers}]}`
 *   → `poolMembers` (normalized) + `poolMemberArns` (raw ARNs).
 * - {@link fetchRepoAccountId}: `getRepository` once per repo (cached). Needed for
 *   cross-account SSO where `getCallerIdentity` ≠ CodeCommit account.
 *
 * **Gotchas**
 *
 * - `evaluateApprovalRules.approvalRulesSatisfied` is `string[]` of rule NAMES, not full objects
 * - `parseRuleContent` falls back silently on malformed JSON (warns if content truthy)
 * - `fetchApprovalEvaluation` uses `throttleRetry` — needs `AwsClientConfig` in context
 *
 * @internal
 */
import type { Credentials, Region } from "@distilled.cloud/aws"
import type {
  ListPullRequestsError,
  ListPullRequestsInput,
  ListPullRequestsOutput
} from "@distilled.cloud/aws/codecommit"
import * as codecommit from "@distilled.cloud/aws/codecommit"
import * as DistilledCredentials from "@distilled.cloud/aws/Credentials"
import * as DistilledRegion from "@distilled.cloud/aws/Region"
import { Retry } from "@distilled.cloud/aws/Retry"
import { Data, Effect, Option, Predicate, Schema, SchemaGetter, Stream } from "effect"
import { HttpClient } from "effect/http"
import { AwsClientConfig } from "../AwsClientConfig.js"
import { isCredentialInvalidCause } from "../AwsCredentialErrors.js"
import {
  Account,
  ApprovalRule,
  ApprovalUnknownReason,
  codecommitConsoleUrl,
  normalizeAccountId,
  PullRequest,
  PullRequestStatus
} from "../Domain.js"
import type { AwsClientError } from "../Errors.js"
import { parseRuleContent } from "./approvalRuleContent.js"
import {
  type AccountParams,
  acquireCredentials,
  isThrottlingError,
  makeApiError,
  normalizeAuthor,
  signingCredentials,
  throttleRetry
} from "./internal.js"
import { currentReadRetry } from "./readRetry.js"

type AwsMethodEnv = AwsClientConfig | Credentials.Credentials | Region.Region | HttpClient.HttpClient
type AwsStreamEnv = Credentials.Credentials | Region.Region | HttpClient.HttpClient

const listPullRequestsPages = (
  input: ListPullRequestsInput
): Stream.Stream<ListPullRequestsOutput, ListPullRequestsError, AwsStreamEnv> =>
  codecommit.listPullRequests.pages(input)

// ---------------------------------------------------------------------------
// Sub-helpers
// ---------------------------------------------------------------------------

/** CodeCommit answered GetPullRequest without a pull request: nothing was read, so nothing can be reported about it. */
export class MissingPullRequestResponse extends Data.TaggedError("MissingPullRequestResponse")<{
  readonly pullRequestId: string
}> {}

const decodeAccount = Schema.decodeSync(Account)
const decodeApprovalRule = Schema.decodeSync(ApprovalRule)

const EpochFallback = new Date(0)

/** CodeCommit reported a pull request status this client does not know, or none at all. */
export class UnknownPullRequestStatus extends Schema.TaggedError<UnknownPullRequestStatus>()(
  "UnknownPullRequestStatus",
  {
    pullRequestId: Schema.String,
    status: Schema.optional(Schema.String)
  }
) {
  override get message() {
    const reported = this.status === undefined ? "no status" : `status ${this.status}`
    return `CodeCommit reported ${reported} for pull request ${this.pullRequestId}, which this version does not know`
  }
}

const isPullRequestStatus = Schema.is(PullRequestStatus)

/**
 * Read CodeCommit's status for one pull request. Merge metadata wins: CodeCommit reports a merged pull
 * request as `CLOSED`. Any other value must be a known status, so a status CodeCommit adds later fails
 * the read rather than passing for one this client knows.
 */
export const decodePullRequestStatus = (
  pullRequestId: string,
  status: string | undefined,
  isMerged: boolean
): Effect.Effect<PullRequestStatus, UnknownPullRequestStatus> => {
  if (isMerged) return Effect.succeed("MERGED")
  return isPullRequestStatus(status)
    ? Effect.succeed(status)
    : Effect.fail(new UnknownPullRequestStatus({ pullRequestId, status }))
}

/**
 * CodeCommit could not say whether a revision's approval rules are satisfied — for example
 * `codecommit:EvaluatePullRequestApprovalRules` is denied. Approval is unknown, not "pending".
 */
export class ApprovalEvaluationError extends Schema.TaggedError<ApprovalEvaluationError>()(
  "ApprovalEvaluationError",
  {
    pullRequestId: Schema.String,
    revisionId: Schema.String,
    cause: Schema.Defect()
  }
) {
  /** Shown to the user as-is (e.g. the web detail view), so it names the operation and the provider's reason. */
  override get message(): string {
    const reason = Predicate.hasProperty(this.cause, "message") && Predicate.isString(this.cause.message)
      ? this.cause.message
      : "no provider message"
    return `EvaluatePullRequestApprovalRules failed for pull request ${this.pullRequestId}: ${reason}`
  }
}

/**
 * Evaluate which approval rules are satisfied/not, returning just the boolean + satisfied rule names.
 * A failed evaluation fails: callers surface it rather than list the pull request as unapproved.
 */
export const fetchApprovalEvaluation = (
  pullRequestId: string,
  revisionId: string
): Effect.Effect<
  { readonly isApproved: boolean; readonly satisfiedNames: Set<string> },
  ApprovalEvaluationError,
  AwsMethodEnv
> =>
  throttleRetry(
    codecommit.evaluatePullRequestApprovalRules({ pullRequestId, revisionId })
  ).pipe(
    Effect.map((r) => ({
      isApproved: r.evaluation?.approved ?? false,
      satisfiedNames: new Set(r.evaluation?.approvalRulesSatisfied ?? [])
    })),
    Effect.mapError((cause) => new ApprovalEvaluationError({ pullRequestId, revisionId, cause }))
  )

/** Provider tags that mean the caller may not evaluate approval rules. */
const notPermittedTags = new Set(["AccessDeniedException", "AccessDenied", "NotAuthorized"])

const tagOf = <Cause>(cause: Cause, key: "_tag" | "code"): string =>
  Predicate.hasProperty(cause, key) && Predicate.isString(cause[key]) ? cause[key] : ""

/** Why an evaluation failed, decided from the provider error's type, never its message text. */
export const approvalUnknownReasonOf = (error: ApprovalEvaluationError): ApprovalUnknownReason =>
  isThrottlingError(error.cause)
    ? ApprovalUnknownReason.cases.Throttled.make({})
    : notPermittedTags.has(tagOf(error.cause, "_tag")) ||
        (tagOf(error.cause, "_tag") === "UnknownAwsError" && notPermittedTags.has(tagOf(error.cause, "code")))
    ? ApprovalUnknownReason.cases.NotPermitted.make({})
    : ApprovalUnknownReason.cases.ProviderFailed.make({})

/**
 * Evaluate a revision's approval rules without failing: a failed evaluation leaves approval unknown,
 * with no satisfied rules, and logs the provider's message.
 */
export const evaluateApproval = (
  pullRequestId: string,
  revisionId: string
): Effect.Effect<
  {
    readonly isApproved: boolean
    readonly satisfiedNames: Set<string>
    readonly approvalUnknown: ApprovalUnknownReason | undefined
  },
  ApprovalEvaluationError,
  AwsMethodEnv
> =>
  fetchApprovalEvaluation(pullRequestId, revisionId).pipe(
    Effect.map((evaluation) => ({ ...evaluation, approvalUnknown: undefined })),
    // Credentials that stopped working are not an unknown approval: the failure stays typed, so the
    // refresh marks the account signed out rather than listing it as signed in.
    Effect.catchIf((error) => !isCredentialInvalidCause(error.cause), (error) =>
      Effect.logWarning(error.message).pipe(
        Effect.as({
          isApproved: false,
          satisfiedNames: new Set<string>(),
          approvalUnknown: approvalUnknownReasonOf(error)
        })
      ))
  )

/** Plain data shape matching ApprovalRule — avoids Schema.Class branding. */
export interface ApprovalRuleData {
  readonly ruleName: string
  readonly satisfied: boolean
  readonly requiredApprovals: number
  readonly poolMembers: Array<string>
  readonly poolMemberArns: Array<string>
  readonly fromTemplate?: string
}

/**
 * Build ApprovalRule data from getPullRequest's raw rules + evaluation satisfaction state.
 * Filters out rules with empty names (phantom rules from missing AWS data).
 */
export const buildApprovalRules = (
  rawRules: ReadonlyArray<
    {
      approvalRuleName?: string | undefined
      approvalRuleContent?: string | undefined
      originApprovalRuleTemplate?: { approvalRuleTemplateName?: string | undefined } | undefined
    }
  >,
  satisfiedNames: Set<string>
): Effect.Effect<Array<ApprovalRuleData>> =>
  Effect.forEach(
    rawRules.filter((rule) => rule.approvalRuleName),
    (rule) =>
      parseRuleContent(rule.approvalRuleContent).pipe(
        Effect.map((parsed) => ({
          ruleName: rule.approvalRuleName ?? "",
          satisfied: satisfiedNames.has(rule.approvalRuleName ?? ""),
          ...parsed,
          ...(rule.originApprovalRuleTemplate?.approvalRuleTemplateName !== undefined &&
            { fromTemplate: rule.originApprovalRuleTemplate.approvalRuleTemplateName })
        }))
      )
  )

/** The listing's raw names for a read's approver fields. */
const rawApproverFields = ({ approvedBy, approvedByArns, approversUnknown }: ApproverFields) => ({
  approvers: approvedBy,
  approverArns: approvedByArns,
  ...(approversUnknown !== undefined && { approversUnknown })
})

/**
 * Fetch approval + merge status for a single PR.
 */
const fetchPRDetails = (id: string, repoName: string) =>
  Effect.gen(function*() {
    const resp = yield* codecommit.getPullRequest({ pullRequestId: id })
    const pr = resp.pullRequest
    if (pr === undefined) return yield* new MissingPullRequestResponse({ pullRequestId: id })
    const status = yield* decodePullRequestStatus(
      id,
      pr.pullRequestStatus,
      pr.pullRequestTargets?.[0]?.mergeMetadata?.isMerged === true
    )

    const revisionId = pr.revisionId ?? ""
    const [evaluation, isMergeable, approvers] = yield* Effect.all([
      evaluateApproval(id, revisionId),
      fetchMergeStatus(repoName, pr.pullRequestTargets?.[0]),
      fetchApprovers(id, revisionId)
    ])

    const approvalRules = yield* buildApprovalRules(pr.approvalRules ?? [], evaluation.satisfiedNames)
    return {
      ...pr,
      status,
      repoName,
      isApproved: evaluation.isApproved,
      approvalUnknown: evaluation.approvalUnknown,
      isMergeable,
      ...rawApproverFields(approverFields(approvers)),
      approvalRules
    }
  })

/**
 * Fetch who approved a PR (ARN list of approvers with APPROVE state). None when the read fails, logged:
 * the caller keeps the last known approvers rather than reading the failure as "nobody approved".
 * Credentials that stopped working are not unknown approvers: that failure stays typed, so the refresh
 * marks the account signed out.
 */
export const fetchApprovers = (
  pullRequestId: string,
  revisionId: string
): Effect.Effect<
  Option.Option<{ readonly names: Array<string>; readonly arns: Array<string> }>,
  Effect.Error<ReturnType<typeof codecommit.getPullRequestApprovalStates>>,
  AwsMethodEnv
> =>
  throttleRetry(
    codecommit.getPullRequestApprovalStates({ pullRequestId, revisionId })
  ).pipe(
    Effect.map((r) => {
      const approved = (r.approvals ?? [])
        .filter((a): a is typeof a & { userArn: string } =>
          a.approvalState === "APPROVE" && a.userArn !== undefined && a.userArn !== ""
        )
      return Option.some({
        names: approved.map((a) => normalizeAuthor(a.userArn)),
        arns: approved.map((a) => a.userArn)
      })
    }),
    Effect.catchIf((error) => !isCredentialInvalidCause(error), (error) =>
      Effect.logWarning("approver read failed; keeping the last known approvers", error).pipe(
        Effect.as(Option.none())
      ))
  )

/** A read's approver fields: the approvers, or an empty placeholder marked unknown when the read failed. */
export interface ApproverFields {
  readonly approvedBy: Array<string>
  readonly approvedByArns: Array<string>
  readonly approversUnknown?: true
}
export const approverFields = (
  approvers: Option.Option<{ readonly names: Array<string>; readonly arns: Array<string> }>
): ApproverFields =>
  Option.match(approvers, {
    onNone: (): ApproverFields => ({ approvedBy: [], approvedByArns: [], approversUnknown: true }),
    onSome: ({ arns, names }): ApproverFields => ({ approvedBy: names, approvedByArns: arns })
  })

/**
 * Check PR merge status.
 */
export const fetchMergeStatus = (
  repoName: string,
  target?: { destinationCommit?: string | undefined; sourceCommit?: string | undefined }
) => {
  if (target === undefined) return Effect.succeed(true)
  return throttleRetry(
    codecommit.getMergeConflicts({
      repositoryName: repoName,
      destinationCommitSpecifier: target.destinationCommit ?? "",
      sourceCommitSpecifier: target.sourceCommit ?? "",
      mergeOption: "THREE_WAY_MERGE"
    })
  ).pipe(
    Effect.map((r) => r.mergeable ?? false),
    // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
    Effect.catchIf(() => true, () => Effect.succeed(false))
  )
}

// Bidirectional Schema: raw AWS PR data (enriched) ↔ PullRequest
const RawPullRequest = Schema.Struct({
  pullRequestId: Schema.optional(Schema.String),
  title: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  authorArn: Schema.optional(Schema.String),
  lastActivityDate: Schema.optional(Schema.Date),
  creationDate: Schema.optional(Schema.Date),
  status: PullRequestStatus,
  pullRequestTargets: Schema.optional(Schema.Array(Schema.Struct({
    sourceReference: Schema.optional(Schema.String),
    destinationReference: Schema.optional(Schema.String)
  }))),
  repoName: Schema.String,
  isApproved: Schema.Boolean,
  approvalUnknown: Schema.optional(ApprovalUnknownReason),
  isMergeable: Schema.Boolean,
  approvers: Schema.Array(Schema.String),
  approverArns: Schema.Array(Schema.String).pipe(Schema.withDecodingDefaultTypeKey(Effect.succeed([]))),
  approversUnknown: Schema.optionalKey(Schema.Literal(true)),
  approvalRules: Schema.Array(ApprovalRule).pipe(Schema.withDecodingDefaultTypeKey(Effect.succeed([]))),
  accountProfile: Schema.String,
  accountRegion: Schema.String,
  repoAccountId: Schema.optional(Schema.String)
})

const RawToPullRequest = RawPullRequest.pipe(
  Schema.decodeTo(PullRequest, {
    decode: SchemaGetter.transform((raw) => {
      const target = raw.pullRequestTargets?.[0]
      const sourceBranch = target?.sourceReference?.replace(/^refs\/heads\//, "") ?? "unknown"
      const destinationBranch = target?.destinationReference?.replace(/^refs\/heads\//, "") ?? "unknown"
      return {
        id: raw.pullRequestId ?? "",
        title: raw.title ?? "",
        description: raw.description,
        author: raw.authorArn === undefined || raw.authorArn === "" ? "unknown" : normalizeAuthor(raw.authorArn),
        repositoryName: raw.repoName,
        creationDate: raw.creationDate ?? EpochFallback,
        // Without a last-activity date, the creation date: activity is never earlier, so it is a safe
        // floor, and both reads give the row the same comparable version.
        lastModifiedDate: raw.lastActivityDate ?? raw.creationDate ?? EpochFallback,
        link: codecommitConsoleUrl(raw.accountRegion, raw.repoName, raw.pullRequestId ?? ""),
        account: decodeAccount({
          profile: raw.accountProfile,
          region: raw.accountRegion,
          repoAccountId: raw.repoAccountId
        }),
        status: raw.status,
        sourceBranch,
        destinationBranch,
        isMergeable: raw.isMergeable,
        isApproved: raw.isApproved,
        ...(raw.approvalUnknown !== undefined && { approvalUnknown: raw.approvalUnknown }),
        approvedBy: raw.approvers,
        approvedByArns: raw.approverArns,
        ...(raw.approversUnknown !== undefined && { approversUnknown: raw.approversUnknown }),
        commentedBy: [],
        approvalRules: raw.approvalRules
      }
    }),
    encode: SchemaGetter.transform((pr) => ({
      pullRequestId: pr.id,
      title: pr.title,
      description: pr.description,
      authorArn: pr.author,
      lastActivityDate: pr.lastModifiedDate,
      creationDate: pr.creationDate,
      status: pr.status,
      pullRequestTargets: [{
        sourceReference: pr.sourceBranch,
        destinationReference: pr.destinationBranch
      }],
      repoName: pr.repositoryName,
      isApproved: pr.isApproved,
      approvalUnknown: pr.approvalUnknown,
      isMergeable: pr.isMergeable,
      approvers: pr.approvedBy ?? [],
      approverArns: pr.approvedByArns ?? [],
      ...(pr.approversUnknown !== undefined && { approversUnknown: pr.approversUnknown }),
      approvalRules: (pr.approvalRules ?? []).map((rule) => decodeApprovalRule(rule)),
      accountProfile: pr.account.profile,
      accountRegion: pr.account.region,
      repoAccountId: pr.account.repoAccountId
    }))
  })
)

// Effectful decode — ParseError in error channel instead of thrown defect
const decodePullRequest = <UnparsedInput>(raw: UnparsedInput) => Schema.decodeUnknownEffect(RawToPullRequest)(raw)

// ---------------------------------------------------------------------------
// Stream builders
// ---------------------------------------------------------------------------

const listAllRepositories = () =>
  codecommit.listRepositories.pages({}).pipe(
    Stream.flatMap((page) => Stream.fromIterable(page.repositories ?? [])),
    Stream.map((repo) => repo.repositoryName ?? "")
  )

export const fetchRepoAccountId = (
  repoName: string
): Effect.Effect<string | undefined, never, AwsStreamEnv> =>
  codecommit.getRepository({ repositoryName: repoName }).pipe(
    Effect.map((r) => normalizeAccountId(r.repositoryMetadata?.accountId)),
    Effect.tapError((e) => Effect.logWarning("fetchRepoAccountId failed", e)),
    // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
    Effect.catch(() => Effect.void.pipe(Effect.as(undefined)))
  )

const listPullRequestIds = (
  repoName: string,
  status: "OPEN" | "CLOSED"
): Stream.Stream<{ readonly id: string; readonly repoName: string }, unknown, AwsStreamEnv> =>
  listPullRequestsPages({ repositoryName: repoName, pullRequestStatus: status }).pipe(
    Stream.flatMap((page) => Stream.fromIterable(page.pullRequestIds ?? [])),
    Stream.map((id) => ({ id, repoName }))
  )

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

/**
 * Stream every pull request of one account. A pull request whose approval rules cannot be evaluated is
 * still listed, with `approvalUnknown` set. Any other failure (listing, reading, decoding) fails the
 * stream with an `AwsApiError`. That includes a status this client does not know
 * (`UnknownPullRequestStatus`), on purpose: the pull requests after it in the stream are not read, and
 * the refresh keeps that scope's cached rows and reports the error until the client knows the status,
 * rather than recording a pull request under a status it does not have.
 */
export const getPullRequests = (
  account: AccountParams,
  options?: { status?: "OPEN" | "CLOSED"; repositoryName?: string }
): Stream.Stream<PullRequest, AwsClientError, AwsClientConfig | HttpClient.HttpClient> => {
  const pullRequestsEffect: Effect.Effect<
    Stream.Stream<PullRequest, AwsClientError, AwsClientConfig>,
    AwsClientError,
    AwsClientConfig | HttpClient.HttpClient
  > = Effect.gen(function*() {
    const config = yield* AwsClientConfig
    const httpClient = yield* HttpClient.HttpClient
    const credentials = yield* acquireCredentials(account.profile, account.region)
    const retryPolicy = yield* currentReadRetry
    const status = options?.status ?? "OPEN"

    // Cache repo account IDs (one getRepository call per repo, not per PR)
    const repoAccountCache = new Map<string, string | undefined>()
    const getRepoAccount = (repoName: string) => {
      const cached = repoAccountCache.get(repoName)
      if (repoAccountCache.has(repoName)) return Effect.succeed(cached)
      return fetchRepoAccountId(repoName).pipe(
        Effect.tap((id) => Effect.sync(() => repoAccountCache.set(repoName, id)))
      )
    }

    const repositories = options?.repositoryName === undefined
      ? listAllRepositories()
      : Stream.make(options.repositoryName)

    const stream = repositories.pipe(
      Stream.flatMap((repoName) => listPullRequestIds(repoName, status), { concurrency: 2 }),
      Stream.mapEffect(({ id, repoName }) => throttleRetry(fetchPRDetails(id, repoName)), { concurrency: 3 }),
      // Serial, as before: one GetRepository per repository, cached before the next pull request asks.
      Stream.mapEffect((pr) =>
        getRepoAccount(pr.repoName).pipe(
          Effect.flatMap((repoAcct) =>
            decodePullRequest({
              ...pr,
              accountProfile: account.profile,
              accountRegion: account.region,
              repoAccountId: repoAcct
            })
          )
        )
      ),
      Stream.mapError((cause) => makeApiError("getPullRequests", account.profile, account.region, cause))
    )

    return stream.pipe(
      Stream.provideService(
        DistilledCredentials.Credentials,
        Effect.succeed(signingCredentials(credentials, account.region))
      ),
      Stream.provideService(HttpClient.HttpClient, httpClient),
      Stream.provideService(DistilledRegion.Region, Effect.succeed(account.region)),
      Stream.provideService(Retry, retryPolicy),
      Stream.timeout(config.streamTimeout)
    )
  })

  return Stream.unwrap(pullRequestsEffect)
}
