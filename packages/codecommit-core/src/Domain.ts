/**
 * Domain models for CodeCommit operations.
 *
 * Provides branded types for compile-time ID safety, `Schema.Class` models
 * with computed properties, and `Schema.Literal` enumerations. Central types
 * include {@link PullRequest} (with approval rules, approver ARNs, and
 * review detection), {@link ApprovalRule} (per-PR rule with pool members
 * and satisfaction state), and {@link PersistentNotification} (including
 * approval_requested and review_reminder types).
 *
 * **Mental model**
 *
 * - ApprovalRule: per-PR rule with pool members (normalized names) + raw ARNs
 * - needsMyReview: standalone fn (not method) so it works with wire objects too
 * - PersistentNotificationType: includes approval_requested, review_reminder
 *
 * **Gotchas**
 *
 * - ApprovalRule uses `Schema.Class`, but instances round-trip as plain objects
 *   through JSON without class instance checks
 *
 * **Common tasks**
 *
 * - Define approval rule: {@link ApprovalRule}
 * - Check review needed: {@link needsMyReview}
 * - PR console URL: {@link codecommitConsoleUrl}
 * - Notification types: {@link PersistentNotificationType}
 *
 * **Quickstart**
 *
 * ```ts
 * import { needsMyReview, PullRequest } from "./Domain.js"
 *
 * declare const pr: PullRequest
 * if (needsMyReview(pr, "alice")) {
 *   console.log(`Review needed: ${pr.consoleUrl}`)
 * }
 * ```
 *
 * @category Domain
 * @module
 */
import { Data, Effect, Match, Schema, SchemaGetter, SchemaIssue } from "effect"
import type { IdentityLifecycle } from "./IdentityLifecycle.js"

// ---------------------------------------------------------------------------
// Branded Types
// ---------------------------------------------------------------------------

/**
 * Branded pull request identifier.
 *
 * @category Domain
 */
export const PullRequestId = Schema.String.pipe(Schema.brand("PullRequestId"))
export type PullRequestId = typeof PullRequestId.Type

/**
 * Branded repository name.
 *
 * @category Domain
 */
export const RepositoryName = Schema.String.pipe(Schema.brand("RepositoryName"))
export type RepositoryName = typeof RepositoryName.Type

/**
 * Branded AWS profile name.
 *
 * @category Domain
 */
export const AwsProfileName = Schema.String.pipe(Schema.brand("AwsProfileName"))
export type AwsProfileName = typeof AwsProfileName.Type

/**
 * Branded AWS region name.
 *
 * @category Domain
 */
export const AwsRegion = Schema.String.pipe(Schema.brand("AwsRegion"))
export type AwsRegion = typeof AwsRegion.Type

/**
 * Branded comment identifier.
 *
 * @category Domain
 */
export const CommentId = Schema.String.pipe(Schema.brand("CommentId"))
export type CommentId = typeof CommentId.Type

/**
 * Branded sandbox identifier.
 *
 * @category Domain
 */
export const SandboxId = Schema.String.pipe(Schema.brand("SandboxId"))
export type SandboxId = typeof SandboxId.Type

// ---------------------------------------------------------------------------
// Enumerations
// ---------------------------------------------------------------------------

/**
 * Pull request status.
 *
 * @category Domain
 */
export const PullRequestStatus = Schema.Literals(["OPEN", "CLOSED", "MERGED"])
export type PullRequestStatus = typeof PullRequestStatus.Type

/** Normalizes provider/cache account identifiers; blank values are unresolved, not identities. */
export const normalizeAccountId = (value: string | null | undefined): string | undefined => {
  const normalized = value?.trim()
  return normalized === undefined || normalized.length === 0 ? undefined : normalized
}

/**
 * Notification severity type.
 *
 * @category Domain
 */
export const NotificationType = Schema.Literals(["error", "info", "warning", "success"])
export type NotificationType = typeof NotificationType.Type

/**
 * Application loading status.
 *
 * @category Domain
 */
export const AppStatus = Schema.Literals(["idle", "loading", "error"])
export type AppStatus = typeof AppStatus.Type

/**
 * Which notifications a list shows: system messages, or those about a pull request. No filter lists both.
 *
 * @category Domain
 */
export const NotificationFilter = Schema.Literals(["system", "prs"])
export type NotificationFilter = typeof NotificationFilter.Type

/**
 * Sandbox statuses before a container serves it: it is being created, its repository cloned, or its
 * container started.
 *
 * @category Domain
 */
export const SandboxProvisioningStatus = Schema.Literals(["creating", "cloning", "starting"])
export type SandboxProvisioningStatus = typeof SandboxProvisioningStatus.Type

/**
 * Sandbox statuses of a sandbox that is provisioning or running.
 *
 * @category Domain
 */
export const SandboxActiveStatus = Schema.Literals([...SandboxProvisioningStatus.literals, "running"])
export type SandboxActiveStatus = typeof SandboxActiveStatus.Type

/**
 * Sandbox statuses of a sandbox that is over: it stopped, or it failed.
 *
 * @category Domain
 */
export const SandboxTerminalStatus = Schema.Literals(["stopped", "error"])
export type SandboxTerminalStatus = typeof SandboxTerminalStatus.Type

/**
 * Sandbox lifecycle status, in lifecycle order: the active statuses, `stopping`, then the terminal ones.
 * `stopping` belongs to neither group.
 *
 * @category Domain
 */
export const SandboxStatus = Schema.Literals([
  ...SandboxActiveStatus.literals,
  "stopping",
  ...SandboxTerminalStatus.literals
])
export type SandboxStatus = typeof SandboxStatus.Type

// ---------------------------------------------------------------------------
// Domain Models
// ---------------------------------------------------------------------------

/**
 * AWS account reference (profile + region).
 *
 * @category Domain
 */
export class Account extends Schema.Class<Account>("Account")({
  profile: AwsProfileName,
  region: AwsRegion,
  awsAccountId: Schema.optional(Schema.String),
  repoAccountId: Schema.optional(Schema.String)
}) {}

/**
 * Approval rule attached to a pull request.
 *
 * @category Domain
 */
export class ApprovalRule extends Schema.Class<ApprovalRule>("ApprovalRule")({
  ruleName: Schema.String,
  requiredApprovals: Schema.Number,
  poolMembers: Schema.Array(Schema.String),
  poolMemberArns: Schema.Array(Schema.String).pipe(Schema.withDecodingDefaultTypeKey(Effect.succeed([]))),
  satisfied: Schema.Boolean,
  fromTemplate: Schema.optional(Schema.String)
}) {}

/**
 * Why CodeCommit could not say whether a pull request's approval rules are satisfied. Reasons carry
 * no provider text, which can include account paths; the account's notification keeps that.
 *
 * @category Domain
 */
export const ApprovalUnknownReason = Schema.TaggedUnion({
  /** `codecommit:EvaluatePullRequestApprovalRules` is denied, typically a missing IAM grant. */
  NotPermitted: {},
  /** AWS was still throttling the evaluation after retries. */
  Throttled: {},
  /** Any other failure the provider returned; the provider's error is logged, not stored. */
  ProviderFailed: {}
})

/**
 * @category Domain
 */
export type ApprovalUnknownReason = typeof ApprovalUnknownReason.Type

/**
 * An {@link ApprovalUnknownReason} as its bare tag, for flat representations: the cache column and the
 * cached-row API response.
 *
 * @category Domain
 */
export const ApprovalUnknownTag = Schema.Literals(["NotPermitted", "Throttled", "ProviderFailed"])

/**
 * @category Domain
 */
export type ApprovalUnknownTag = typeof ApprovalUnknownTag.Type

/**
 * CodeCommit pull request.
 *
 * @category Domain
 */
export class PullRequest extends Schema.Class<PullRequest>("PullRequest")({
  id: PullRequestId,
  title: Schema.String,
  description: Schema.optional(Schema.String),
  author: Schema.String,
  repositoryName: RepositoryName,
  creationDate: Schema.Date,
  lastModifiedDate: Schema.Date,
  link: Schema.String,
  account: Account,
  status: PullRequestStatus,
  sourceBranch: Schema.String,
  destinationBranch: Schema.String,
  isMergeable: Schema.Boolean,
  /** The last known approval. Read approval through {@link approvalOf}, which accounts for `approvalUnknown`. */
  isApproved: Schema.Boolean,
  /** Set when the last evaluation failed: `isApproved` is then only the last known value. */
  approvalUnknown: Schema.optionalKey(ApprovalUnknownReason),
  commentCount: Schema.optional(Schema.Number),
  healthScore: Schema.optional(Schema.Number),
  fetchedAt: Schema.optional(Schema.Date),
  approvedBy: Schema.Array(Schema.String),
  approvedByArns: Schema.Array(Schema.String).pipe(Schema.withDecodingDefaultTypeKey(Effect.succeed([]))),
  /** Set when the last approver read failed: `approvedBy` is then only the last known list. */
  approversUnknown: Schema.optionalKey(Schema.Literal(true)),
  commentedBy: Schema.Array(Schema.String),
  filesChanged: Schema.optional(Schema.Number),
  approvalRules: Schema.Array(ApprovalRule).pipe(Schema.withDecodingDefaultTypeKey(Effect.succeed([])))
}) {
  get consoleUrl(): string {
    return codecommitConsoleUrl(this.account.region, this.repositoryName, this.id)
  }
}

/**
 * A pull request's approval as a reader should treat it: unknown whenever the last evaluation failed,
 * whatever the last known `isApproved` says.
 *
 * @category Domain
 */
export type Approval =
  | { readonly _tag: "Approved" }
  /** CodeCommit evaluates no approval rules as approved: nothing to satisfy (a sign-off is voluntary). */
  | { readonly _tag: "NotRequired" }
  | { readonly _tag: "Pending" }
  | { readonly _tag: "Unknown"; readonly reason: ApprovalUnknownReason }

/**
 * The single read path for approval. Works with domain instances, cache rows mapped to them, and plain
 * wire objects.
 *
 * @category Domain
 */
export const approvalOf = (
  pr: {
    readonly isApproved: boolean
    readonly approvalRules: ReadonlyArray<unknown>
    readonly approvalUnknown?: ApprovalUnknownReason | undefined
  }
): Approval =>
  pr.approvalUnknown !== undefined
    ? { _tag: "Unknown", reason: pr.approvalUnknown }
    : pr.isApproved && pr.approvalRules.length === 0
    ? { _tag: "NotRequired" }
    : pr.isApproved
    ? { _tag: "Approved" }
    : { _tag: "Pending" }

/**
 * The label every surface shows for an {@link Approval} of `NotRequired`.
 *
 * @category Domain
 */
export const approvalNotRequiredLabel = "No approval required"

/**
 * The label every surface shows for an {@link Approval} of `Unknown`.
 *
 * @category Domain
 */
export const approvalUnknownLabel = "Approval unknown"

/**
 * The label every surface shows while `approversUnknown` is set, instead of a count or names.
 *
 * @category Domain
 */
export const approversUnknownLabel = "Approvers unknown"

/**
 * Who approved, as far as is known now: none while the last approver read failed, because the
 * last known list may name an approval since revoked. Surfaces that mark people as approved read
 * this, not `approvedBy`.
 *
 * @category Domain
 */
export const currentApprovers = (
  pr: { readonly approvedBy: ReadonlyArray<string>; readonly approversUnknown?: true | undefined }
): ReadonlyArray<string> => pr.approversUnknown === true ? [] : pr.approvedBy

/**
 * Approver ARNs as far as is known now: none while the last approver read failed, like
 * {@link currentApprovers}.
 *
 * @category Domain
 */
export const currentApproverArns = (
  pr: { readonly approvedByArns: ReadonlyArray<string>; readonly approversUnknown?: true | undefined }
): ReadonlyArray<string> => pr.approversUnknown === true ? [] : pr.approvedByArns

/**
 * The sentence every surface shows to explain an unknown approval.
 *
 * @category Domain
 */
export const approvalUnknownReasonText: (reason: ApprovalUnknownReason) => string = Match.valueTags({
  NotPermitted: () => "Not allowed to check approval rules (codecommit:EvaluatePullRequestApprovalRules).",
  Throttled: () => "AWS throttled the approval check; it is retried on the next refresh.",
  ProviderFailed: () => "AWS could not evaluate the approval rules; refresh to retry. The provider error is in the log."
})

/**
 * Robust identity comparison for matching a caller against an author or
 * approval-pool member.
 *
 * Both sides normally arrive already normalised by `normalizeAuthor`
 * (ARN → trailing `/`-segment), so the happy path is a plain equality. Under
 * cross-account SSO / assumed-role setups the two strings can still diverge —
 * e.g. one side is a full ARN or `AWSReservedSSO_<perm>_<id>/<user>` form while
 * the other is the bare username, or they differ only in case. This is a
 * SUPERSET of exact match: it still matches when the strings are equal, and
 * additionally matches when, after case-folding and reducing each side to its
 * final `/`- or `:`-segment (the username), the username segments are equal.
 * It deliberately anchors on the username segment so unrelated users never match.
 *
 * @category Domain
 */
export const identityMatches = (callerUsername: string, prAuthor: string): boolean => {
  const norm = (s: string) => s.trim().toLowerCase()
  const tail = (s: string) => {
    const segments = norm(s).split(/[/:]/).filter((seg) => seg.length > 0)
    return segments[segments.length - 1] ?? ""
  }
  const a = norm(callerUsername)
  const b = norm(prAuthor)
  if (a === "" || b === "") return false
  if (a === b) return true
  const ta = tail(callerUsername)
  const tb = tail(prAuthor)
  return ta !== "" && ta === tb
}

/**
 * Check if a PR needs review from the given user.
 * Standalone function so it works with both Schema.Class instances and plain wire objects.
 *
 * Uses {@link identityMatches} (a superset of exact equality) for the
 * caller-vs-pool-member and caller-vs-approver comparisons so SSO/ARN identity
 * forms still match when they refer to the same user.
 */
export const needsMyReview = (
  pr: {
    readonly approvalRules: ReadonlyArray<ApprovalRule>
    readonly approvedBy: ReadonlyArray<string>
    readonly approvalUnknown?: ApprovalUnknownReason | undefined
    readonly approversUnknown?: true | undefined
  },
  currentUser: string | undefined
): boolean => {
  if (currentUser === undefined || currentUser.length === 0) return false
  // While approval is unknown, which rules are satisfied is only last known, so review is not certain;
  // nor while approvers are unknown, since the user may already be one of them.
  if (pr.approvalUnknown !== undefined || pr.approversUnknown === true) return false
  if (pr.approvedBy.some((approver) => identityMatches(currentUser, approver))) return false
  return pr.approvalRules.some(
    (rule) => !rule.satisfied && rule.poolMembers.some((member) => identityMatches(currentUser, member))
  )
}

/**
 * Pull requests a queue or list may show.
 *
 * A disabled account keeps its cached rows so re-enabling it needs no provider
 * round trip, so every queue drops them on read. URL-addressable surfaces — the
 * PR detail route, a notification link, a stats jump — keep resolving against
 * the whole cache, which is why this is a list filter rather than a filter on
 * the cache itself.
 *
 * `enabledProfiles` must come from the persisted config, never from
 * `AppState.accounts`: that snapshot is rebuilt from AWS profile detection,
 * which comes back empty when there is no readable `~/.aws/config` and would
 * silently un-hide everything. `undefined` says enablement is not known — the
 * list passes through, because showing one pull request too many beats blanking
 * the queue — while an empty set says nothing is enabled and hides everything.
 *
 * @category Domain
 */
export const listedForEnabledAccounts = <A extends { readonly account: { readonly profile: string } }>(
  pullRequests: ReadonlyArray<A>,
  enabledProfiles: ReadonlySet<string> | undefined
): ReadonlyArray<A> =>
  enabledProfiles === undefined
    ? pullRequests
    : pullRequests.filter((pullRequest) => enabledProfiles.has(pullRequest.account.profile))

const consoleDomainForRegion = (region: string): string =>
  region.startsWith("cn-")
    ? "console.amazonaws.cn"
    : region.startsWith("us-gov-")
    ? "console.amazonaws-us-gov.com"
    : "console.aws.amazon.com"

export const codecommitConsoleUrl = (region: string, repo: string, prId: string): string =>
  `https://${region}.${
    consoleDomainForRegion(
      region
    )
  }/codesuite/codecommit/repositories/${repo}/pull-requests/${prId}?region=${region}`

const CodeCommitLocatorRegion = AwsRegion.check(
  Schema.isPattern(/^[a-z]{2}(?:-gov)?-[a-z0-9-]+-[0-9]+$/u)
)
// `.` and `..` match the character class but name a directory step, not a repository: a caller
// joining the name into a path would leave the folder it meant.
const CodeCommitLocatorRepositoryName = RepositoryName.check(
  Schema.isPattern(/^[A-Za-z0-9._-]{1,100}$/u),
  Schema.makeFilter((name: string) => name !== "." && name !== "..", { expected: "a repository name, not . or .." })
)
const CodeCommitLocatorPullRequestId = PullRequestId.check(
  Schema.isPattern(/^[0-9]{1,200}$/u)
)

/** Provider coordinates recovered from an AWS CodeCommit console pull-request URL. */
export const CodeCommitPullRequestLocator = Schema.Struct({
  region: CodeCommitLocatorRegion,
  repositoryName: CodeCommitLocatorRepositoryName,
  pullRequestId: CodeCommitLocatorPullRequestId
})
export type CodeCommitPullRequestLocator = typeof CodeCommitPullRequestLocator.Type

const codeCommitConsoleHost =
  /^(?<region>[a-z]{2}(?:-gov)?-[a-z0-9-]+-\d+)\.(?<domain>console\.aws\.amazon\.com|console\.amazonaws\.cn|console\.amazonaws-us-gov\.com)$/u
const codeCommitPullRequestPath =
  /^\/codesuite\/codecommit\/repositories\/(?<repositoryName>[A-Za-z0-9._-]{1,100})\/pull-requests\/(?<pullRequestId>[0-9]{1,200})(?:\/(?<view>activity|changes|commits|details))?\/?$/u

const parseCodeCommitPullRequestUrl = (input: string): CodeCommitPullRequestLocator | null => {
  if (!URL.canParse(input)) return null
  const url = new URL(input)
  const host = codeCommitConsoleHost.exec(url.hostname)
  const path = codeCommitPullRequestPath.exec(url.pathname)
  const region = host?.groups?.region
  const domain = host?.groups?.domain
  const repositoryName = path?.groups?.repositoryName
  const pullRequestId = path?.groups?.pullRequestId
  const view = path?.groups?.view
  const queryRegions = url.searchParams.getAll("region")
  if (
    url.protocol !== "https:" ||
    url.port.length > 0 ||
    url.username.length > 0 ||
    url.password.length > 0 ||
    (url.hash.length > 0 && view !== "activity") ||
    region === undefined ||
    domain === undefined ||
    repositoryName === undefined ||
    pullRequestId === undefined ||
    domain !== consoleDomainForRegion(region) ||
    queryRegions.length > 1 ||
    (queryRegions.length === 1 && queryRegions[0] !== region)
  ) return null
  return {
    region: AwsRegion.make(region),
    repositoryName: RepositoryName.make(repositoryName),
    pullRequestId: PullRequestId.make(pullRequestId)
  }
}

/**
 * Decodes a shared AWS Console PR link into provider coordinates.
 *
 * The URL does not identify an AWS account. Callers must resolve the locator
 * within their authenticated workspace and reject ambiguous matches.
 */
export const CodeCommitPullRequestUrl = Schema.String.check(
  Schema.isTrimmed(),
  Schema.isNonEmpty(),
  Schema.isMaxLength(2_048)
).pipe(
  Schema.decodeTo(CodeCommitPullRequestLocator, {
    decode: SchemaGetter.transformEffect((input, options) => {
      const locator = parseCodeCommitPullRequestUrl(input)
      return locator === null
        ? Effect.fail(
          new SchemaIssue.InvalidValue({ expected: "an AWS CodeCommit pull-request console URL" }, input, options)
        )
        : Effect.succeed(locator)
    }),
    encode: SchemaGetter.transform(({ pullRequestId, region, repositoryName }) =>
      codecommitConsoleUrl(region, repositoryName, pullRequestId)
    )
  })
)

/**
 * Code sandbox instance for a pull request.
 *
 * @category Domain
 */
export class Sandbox extends Schema.Class<Sandbox>("Sandbox")({
  id: SandboxId,
  pullRequestId: PullRequestId,
  awsAccountId: Schema.String,
  repositoryName: RepositoryName,
  region: AwsRegion,
  sourceBranch: Schema.String,
  containerId: Schema.optional(Schema.String),
  port: Schema.optional(Schema.Number),
  workspacePath: Schema.String,
  status: SandboxStatus,
  error: Schema.optional(Schema.String),
  createdAt: Schema.Date,
  lastActivityAt: Schema.Date
}) {}

/**
 * Comment on a pull request.
 *
 * @category Domain
 */
export class PRComment extends Schema.Class<PRComment>("PRComment")({
  id: CommentId,
  content: Schema.String,
  author: Schema.String,
  creationDate: Schema.Date,
  inReplyTo: Schema.optional(CommentId),
  deleted: Schema.Boolean,
  filePath: Schema.optional(Schema.String),
  lineNumber: Schema.optional(Schema.Number)
}) {}

/**
 * Recursive comment thread (root comment + nested replies).
 *
 * @category Domain
 */
export interface CommentThread {
  readonly root: PRComment
  readonly replies: ReadonlyArray<CommentThread>
}

/** Provider-relative side of a pull-request file position. */
export const RelativeFileVersion = Schema.Literals(["BEFORE", "AFTER"])
export type RelativeFileVersion = typeof RelativeFileVersion.Type

/**
 * Comments grouped by file location in a pull request.
 *
 * @category Domain
 */
export interface PRCommentLocation {
  readonly filePath?: string
  readonly beforeCommitId?: string
  readonly afterCommitId?: string
  readonly relativeFileVersion?: RelativeFileVersion
  readonly comments: ReadonlyArray<CommentThread>
}

// ---------------------------------------------------------------------------
// JSON-safe comment schemas (for HTTP API wire format)
// ---------------------------------------------------------------------------

const PRCommentJson = Schema.Struct({
  id: Schema.String,
  content: Schema.String,
  author: Schema.String,
  creationDate: Schema.String,
  inReplyTo: Schema.optional(Schema.String),
  deleted: Schema.Boolean,
  filePath: Schema.optional(Schema.String),
  lineNumber: Schema.optional(Schema.Number)
})

export interface CommentThreadJsonEncoded {
  readonly root: typeof PRCommentJson.Type
  readonly replies: ReadonlyArray<CommentThreadJsonEncoded>
}

const CommentThreadJson: Schema.Codec<CommentThreadJsonEncoded> = Schema.Struct({
  root: PRCommentJson,
  replies: Schema.Array(Schema.suspend((): Schema.Codec<CommentThreadJsonEncoded> => CommentThreadJson))
})

/**
 * JSON-safe schema for comment locations (HTTP wire format).
 * Dates are ISO strings, no branded types.
 *
 * @category Domain
 */
export const PRCommentLocationJson = Schema.Struct({
  filePath: Schema.optional(Schema.String),
  beforeCommitId: Schema.optional(Schema.String),
  afterCommitId: Schema.optional(Schema.String),
  relativeFileVersion: Schema.optional(RelativeFileVersion),
  comments: Schema.Array(CommentThreadJson)
})

// NOTE: replies of deleted root comments are omitted — matches UI behavior
// (deleted comments hide their subtree).
const serializeThread = (t: CommentThread): CommentThreadJsonEncoded => ({
  root: {
    id: t.root.id,
    content: t.root.content,
    author: t.root.author,
    creationDate: t.root.creationDate.toISOString(),
    ...((t.root.inReplyTo != null) && { inReplyTo: t.root.inReplyTo }),
    deleted: t.root.deleted,
    ...((t.root.filePath != null) && { filePath: t.root.filePath }),
    ...((t.root.lineNumber != null) && { lineNumber: t.root.lineNumber })
  },
  replies: t.root.deleted ? [] : t.replies.map(serializeThread)
})

/**
 * Encode PRCommentLocations to JSON-safe format for HTTP responses.
 *
 * @category Domain
 */
export const encodeCommentLocations = (
  locations: ReadonlyArray<PRCommentLocation>
): ReadonlyArray<typeof PRCommentLocationJson.Type> =>
  locations.map((loc) => ({
    ...((loc.filePath != null) && { filePath: loc.filePath }),
    ...((loc.beforeCommitId != null) && { beforeCommitId: loc.beforeCommitId }),
    ...((loc.afterCommitId != null) && { afterCommitId: loc.afterCommitId }),
    ...((loc.relativeFileVersion != null) && { relativeFileVersion: loc.relativeFileVersion }),
    comments: loc.comments.map(serializeThread)
  }))

// ---------------------------------------------------------------------------
// Persistent Notification Types
// ---------------------------------------------------------------------------

export const PersistentNotificationType = Schema.Literals([
  "new_comment",
  "comment_edited",
  "comment_deleted",
  "approval_changed",
  "approval_requested",
  "review_reminder",
  "merge_changed",
  "title_changed",
  "description_changed",
  "pr_merged",
  "pr_closed",
  "pr_reopened"
])
export type PersistentNotificationType = typeof PersistentNotificationType.Type

export class PersistentNotification extends Schema.Class<PersistentNotification>("PersistentNotification")({
  id: Schema.Number,
  pullRequestId: PullRequestId,
  awsAccountId: Schema.String,
  type: PersistentNotificationType,
  message: Schema.String,
  createdAt: Schema.Date,
  read: Schema.Boolean
}) {}

export type PRSyncStatus = Data.TaggedEnum<{
  readonly Cached: { readonly fetchedAt: Date }
  readonly Syncing: { readonly fetchedAt: Date }
  readonly UpToDate: { readonly fetchedAt: Date }
  readonly Failed: { readonly fetchedAt: Date; readonly error: string }
}>
export const PRSyncStatus = Data.taggedEnum<PRSyncStatus>()

// ---------------------------------------------------------------------------
// State Models
// ---------------------------------------------------------------------------

/**
 * Notification item with timestamp.
 *
 * @category Domain
 */
export class NotificationItem extends Schema.Class<NotificationItem>("NotificationItem")({
  type: NotificationType,
  title: Schema.String,
  message: Schema.String,
  timestamp: Schema.Date,
  profile: Schema.optionalKey(Schema.String)
}) {}

/**
 * Notification state container.
 *
 * @category Domain
 */
export interface NotificationsState {
  readonly items: ReadonlyArray<NotificationItem>
}

/**
 * Account configuration in app state.
 *
 * @category Domain
 */
export interface AccountState {
  readonly profile: AwsProfileName
  readonly region: AwsRegion
  readonly enabled: boolean
}

/** Account-region scope whose pull-request list completed in the latest refresh. */
export interface PullRequestRefreshScope {
  readonly profile: AwsProfileName
  readonly region: AwsRegion
  readonly awsAccountId: string
}

/**
 * Why the caller is unknown in one account: only the failures core can tell apart. An expired
 * SSO login reaches core as a credential failure, with no expiry marker, so it is
 * `CredentialsUnavailable`; `ExpiredToken` from STS itself is `StsRejected`. Reasons carry no
 * message, because provider text can include profile paths; the account's notification explains.
 *
 * @category Domain
 */
export const CallerIdentityUnresolvedReason = Schema.TaggedUnion({
  /** Credentials could not be acquired: profile missing, SSO login expired, provider timed out. */
  CredentialsUnavailable: {},
  /** STS answered GetCallerIdentity with an error, e.g. ExpiredToken or AccessDenied. */
  StsRejected: {},
  /** STS was still throttling after retries. */
  Throttled: {},
  /** The pull-request refresh hit an authentication error after the identity had resolved. */
  RefreshAuthFailed: {},
  /** `aws sso logout` succeeded and nothing has resolved since. */
  SignedOut: {}
})

/** @category Domain */
export type CallerIdentityUnresolvedReason = typeof CallerIdentityUnresolvedReason.Type

/**
 * Who the caller is in one configured account, from STS GetCallerIdentity on its primary region.
 * `arn` is the raw STS Arn: for an SSO session its last segment is usually the person's email, so it
 * is a client-visible identifier that only travels to its owner over the authenticated event stream.
 *
 * @category Domain
 */
export const CallerIdentityState = Schema.TaggedUnion({
  Resolved: { accountId: Schema.String, arn: Schema.String, username: Schema.String },
  Unresolved: { reason: CallerIdentityUnresolvedReason }
})

/** @category Domain */
export type CallerIdentityState = typeof CallerIdentityState.Type

/**
 * The caller's identity per configured account, keyed by AWS profile (the same value as
 * `PullRequest.account.profile`). A profile with no key is not enabled, or not resolved yet.
 *
 * @category Domain
 */
export const CallerIdentities = Schema.Record(Schema.String, CallerIdentityState)

/** @category Domain */
export type CallerIdentities = typeof CallerIdentities.Type

/**
 * A pull request the last refresh read but could not re-evaluate: its approval rules failed to
 * evaluate, so its cached row is kept as it was and its account's refresh counts as partial.
 *
 * @category Domain
 */
export const UnevaluatedPullRequest = Schema.Struct({
  profile: AwsProfileName,
  region: AwsRegion,
  pullRequestId: Schema.String,
  repositoryName: Schema.String,
  /** Names the failed operation and the provider's reason. */
  message: Schema.String
})

/** @category Domain */
export type UnevaluatedPullRequest = typeof UnevaluatedPullRequest.Type

/**
 * Application state.
 *
 * @category Domain
 */
export interface AppState {
  readonly pullRequests: ReadonlyArray<PullRequest>
  readonly accounts: ReadonlyArray<AccountState>
  readonly status: AppStatus
  readonly statusDetail?: string | undefined
  readonly error?: string | undefined
  readonly lastUpdated?: Date
  readonly currentUser?: string
  /**
   * Per-account caller identity; absent until something is known. Written only by
   * `IdentityLifecycle.applyIdentityEvent`, like `currentUser`.
   */
  readonly callerIdentities?: CallerIdentities
  /** The identity state machine's own slice; not sent to clients. */
  readonly identityLifecycle?: IdentityLifecycle
  /** Pull requests the last refresh kept from cache because their approval rules failed to evaluate. */
  readonly unevaluatedPullRequests?: ReadonlyArray<UnevaluatedPullRequest>
  /**
   * Unused. codecommit-web no longer sets or reads it; its review count is the client-side
   * `yourReviewCount` (workbench-queue.ts). Kept for L2-7, which retires or replaces it.
   */
  readonly pendingReviewCount?: number
  /** Monotonic sequence incremented when a list refresh starts. */
  readonly refreshGeneration?: number
  readonly successfulRefreshScopes?: ReadonlyArray<PullRequestRefreshScope>
}
