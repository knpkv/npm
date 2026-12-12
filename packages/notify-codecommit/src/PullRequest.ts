/**
 * A CodeCommit pull request as the notifier sees it, and the events it tells.
 *
 * **Mental model**
 *
 * - A pull request is followed when the caller authored it or sits in one of its approval pools; any
 *   other is not an item at all.
 * - Its events are its comments (deleted ones dropped) and the activity CodeCommit records: opened,
 *   pushed, approved or revoked, rules overridden, merged, closed, reopened. Approval rule edits are
 *   bookkeeping and not told.
 * - `byMe` is decided by identity, not by name: an assumed-role session and its role count as one.
 * - Event ids are built from what CodeCommit returns (comment ids; event kind, time and actor), so they
 *   stay the same on every read.
 *
 * @module
 */
import type {
  CodeCommitPullRequestComment,
  CodeCommitPullRequestEvent,
  CodeCommitPullRequestRevision,
  CodeCommitReadAccount
} from "@knpkv/codecommit-core/ReadClient.js"
import { isCaller, relationOf } from "@knpkv/codecommit-core/ReadClient.js"
import type { Item, ItemEvent } from "@knpkv/notify-core"

/** Characters of a comment shown in a banner line. */
export const COMMENT_PREVIEW = 140

type Account = CodeCommitReadAccount
type Revision = CodeCommitPullRequestRevision
type Comment = CodeCommitPullRequestComment
type Event = CodeCommitPullRequestEvent

/** Everything read about one pull request in one poll. */
export interface PullRequestRead {
  readonly account: Account
  readonly revision: Revision
  readonly events: ReadonlyArray<Event>
  readonly comments: ReadonlyArray<Comment>
}

/** The item key: account, region and pull request id, unique across every configured account. */
export const keyOf = (account: Account, pullRequestId: string): string =>
  `${account.profile}/${account.region}/${pullRequestId}`

/** The parts of a key {@link keyOf} made, or `undefined` for a key it did not make. */
export const parseKey = (
  key: string
): { readonly profile: string; readonly region: string; readonly pullRequestId: string } | undefined => {
  const parts = key.split("/")
  const pullRequestId = parts.at(-1)
  const region = parts.at(-2)
  const profile = parts.slice(0, -2).join("/")
  return pullRequestId === undefined || region === undefined || profile === "" || pullRequestId === ""
    ? undefined
    : { profile, region, pullRequestId }
}

/** The console's domain in the region's partition: China and GovCloud have their own. */
const consoleDomain = (region: string): string =>
  region.startsWith("cn-")
    ? "console.amazonaws.cn"
    : region.startsWith("us-gov-")
    ? "console.amazonaws-us-gov.com"
    : "console.aws.amazon.com"

/** The pull request's page in the AWS console of the account's partition. */
export const consoleUrl = (account: Account, repositoryName: string, pullRequestId: string): string =>
  `https://${account.region}.${consoleDomain(account.region)}/codesuite/codecommit/repositories/` +
  `${encodeURIComponent(repositoryName)}/pull-requests/${pullRequestId}/details?region=${account.region}`

/**
 * A person's short name from their ARN: the session or user name, which is the last path segment
 * (`assumed-role/Dev/ann@example.com` → `ann@example.com`).
 */
export const whoOf = (arn: string | null): string => {
  if (arn === null) return "Someone"
  const name = arn.split("/").at(-1)
  return name === undefined || name === "" ? arn : name
}

/** One line of at most {@link COMMENT_PREVIEW} characters, cut between code points so an emoji is never split. */
export const preview = (text: string): string => {
  const line = text.replace(/\s+/gu, " ").trim()
  const points = Array.from(line)
  return points.length <= COMMENT_PREVIEW ? line : `${points.slice(0, COMMENT_PREVIEW - 1).join("")}…`
}

const commentEvent = (caller: string, comment: Comment): ReadonlyArray<ItemEvent> => {
  if (comment.deleted) return []
  const who = whoOf(comment.authorArn)
  const where = comment.inReplyTo !== null
    ? `${who} replied`
    : comment.location === null
    ? who
    : `${who} on ${comment.location.filePath}`
  return [{
    id: `comment:${comment.commentId}`,
    at: comment.creationDate.getTime(),
    byMe: comment.authorArn !== null && isCaller(caller, comment.authorArn),
    text: `${where}: ${preview(comment.content)}`
  }]
}

const verbOf = (event: Event): string | undefined => {
  switch (event._tag) {
    case "Created":
      return "opened it"
    case "SourceReferenceUpdated":
      return "pushed new commits"
    case "StatusChanged":
      return event.status === "CLOSED" ? "closed it" : "reopened it"
    case "MergeStateChanged":
      return event.isMerged ? "merged it" : undefined
    case "ApprovalStateChanged":
      return event.approvalStatus === "APPROVE" ? "approved" : "revoked their approval"
    case "ApprovalRuleOverridden":
      return event.overrideStatus === "OVERRIDE" ? "overrode the approval rules" : undefined
    case "ApprovalRuleCreated":
    case "ApprovalRuleUpdated":
    case "ApprovalRuleDeleted":
    case "Unknown":
      return undefined
  }
}

const activityEvent = (caller: string, event: Event): ReadonlyArray<ItemEvent> => {
  const verb = verbOf(event)
  if (verb === undefined) return []
  const at = event.eventDate.getTime()
  return [{
    id: `${event._tag}:${at}:${event.actorArn ?? "-"}`,
    at,
    byMe: event.actorArn !== null && isCaller(caller, event.actorArn),
    text: `${whoOf(event.actorArn)} ${verb}`
  }]
}

/** The pull request as an item for `caller` (an ARN), or `undefined` when they neither wrote nor review it. */
export const itemOf = (caller: string, read: PullRequestRead): Item | undefined => {
  const { account, revision } = read
  if (relationOf(caller, revision) === "none") return undefined
  return {
    key: keyOf(account, revision.pullRequestId),
    title: `${revision.repositoryName}: ${revision.title}`,
    url: consoleUrl(account, revision.repositoryName, revision.pullRequestId),
    events: [
      ...read.comments.flatMap((comment) => commentEvent(caller, comment)),
      ...read.events.flatMap((event) => activityEvent(caller, event))
    ]
  }
}
