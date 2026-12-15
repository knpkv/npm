/**
 * Diff logic for generating persistent notifications from state changes.
 *
 * Compares cached vs fresh PR data to produce notification events: field
 * changes ({@link diffPR}), comment changes ({@link diffComments}), and
 * approval pool membership transitions ({@link diffApprovalPools} — fires
 * `approval_requested` when the current user transitions from not-in-pool
 * to in-pool).
 *
 * **Common tasks**
 *
 * - Diff PR fields: {@link diffPR}
 * - Diff approval pools: {@link diffApprovalPools}
 * - Diff comments: {@link diffComments}
 *
 * @module
 */
import type { ApprovalRule, CommentThread, PRCommentLocation, PullRequestStatus } from "../Domain.js"

export interface NewNotification {
  readonly pullRequestId: string
  readonly awsAccountId: string
  readonly repositoryName?: string
  readonly accountRegion?: string
  readonly type: string
  readonly message: string
  readonly title?: string
  readonly profile?: string
}

export interface DiffablePR {
  readonly id: string
  readonly title: string
  readonly description?: string | null | undefined
  readonly repositoryName: string
  readonly accountProfile: string
  readonly accountRegion?: string
  readonly status: PullRequestStatus
  readonly isApproved: boolean | number
  /** Set (non-null) when the approval evaluation failed: `isApproved` is then only the last known value. */
  readonly approvalUnknownReason?: string | null | undefined
  /** Whether the cached `isApproved` came from a successful evaluation, rather than a first-seen placeholder. */
  readonly approvalBaselineKnown?: boolean | number | null | undefined
  /** With no rules, CodeCommit's "approved" means nothing needed sign-off, not that anyone approved. */
  readonly approvalRules?: ReadonlyArray<object> | null | undefined
  readonly isMergeable: boolean | number
  readonly commentCount?: number | null | undefined
}

const isEnabled = (value: boolean | number): boolean => value === true || value === 1

export const diffPR = (
  cached: DiffablePR,
  fresh: DiffablePR,
  awsAccountId: string
): Array<NewNotification> => {
  const base = {
    pullRequestId: fresh.id,
    awsAccountId,
    profile: fresh.accountProfile,
    ...((fresh.accountRegion !== undefined) && { accountRegion: fresh.accountRegion }),
    repositoryName: fresh.repositoryName
  }
  const label = `#${fresh.id} ${fresh.title} (${fresh.repositoryName})`
  const notifications: Array<NewNotification> = []

  // Skip comment diff when cached count is null/undefined (first fetch — no baseline to compare)
  if (cached.commentCount != null) {
    const freshComments = fresh.commentCount ?? 0
    if (freshComments > cached.commentCount) {
      notifications.push({ ...base, type: "new_comment", title: fresh.title, message: `New comments on ${label}` })
    }
  }

  const freshApproved = isEnabled(fresh.isApproved)
  const cachedApproved = isEnabled(cached.isApproved)
  const freshMergeable = isEnabled(fresh.isMergeable)
  const cachedMergeable = isEnabled(cached.isMergeable)

  // Only a real change is announced: the fresh evaluation is known, and so is what it is compared with
  // (a known cached evaluation, or the last known value an unknown row keeps over a known baseline; a
  // pull request first seen while its evaluation fails holds a placeholder instead). Approval is
  // compared as a state, not a flag: only reaching rule-backed Approved is a grant, and only leaving it
  // for rule-backed Pending a revocation. Without rules nothing was approved, so adding or removing
  // rules, or a flip of the evaluation with none, is not announced.
  const ruleBacked = (pr: DiffablePR) => (pr.approvalRules?.length ?? 0) > 0
  const approvedByRules = (pr: DiffablePR, approved: boolean) => ruleBacked(pr) && approved
  const cachedKnown = cached.approvalUnknownReason == null || isEnabled(cached.approvalBaselineKnown ?? false)
  const granted = approvedByRules(fresh, freshApproved) && !approvedByRules(cached, cachedApproved)
  const revoked = approvedByRules(cached, cachedApproved) && ruleBacked(fresh) && !freshApproved
  if (fresh.approvalUnknownReason == null && cachedKnown && (granted || revoked)) {
    notifications.push({
      ...base,
      type: "approval_changed",
      title: fresh.title,
      message: `Approval ${granted ? "granted" : "revoked"} on ${label}`
    })
  }

  // Mergeability means something only while the pull request is open: a merged or closed one reads as not mergeable.
  if (fresh.status === "OPEN" && freshMergeable !== cachedMergeable) {
    notifications.push({
      ...base,
      type: "merge_changed",
      title: fresh.title,
      message: `${label} is ${freshMergeable ? "now mergeable" : "no longer mergeable"}`
    })
  }

  if (fresh.title !== cached.title) {
    notifications.push({ ...base, type: "title_changed", title: fresh.title, message: `Title changed on ${label}` })
  }

  if (fresh.description !== cached.description) {
    notifications.push({
      ...base,
      type: "description_changed",
      title: fresh.title,
      message: `Description updated on ${label}`
    })
  }

  if (fresh.status !== cached.status) {
    if (fresh.status === "MERGED") {
      notifications.push({ ...base, type: "pr_merged", title: fresh.title, message: `${label} was merged` })
    } else if (fresh.status === "CLOSED") {
      notifications.push({ ...base, type: "pr_closed", title: fresh.title, message: `${label} was closed` })
    } else if (fresh.status === "OPEN" && cached.status === "CLOSED") {
      notifications.push({ ...base, type: "pr_reopened", title: fresh.title, message: `${label} was reopened` })
    }
  }

  return notifications
}

/**
 * Detect when currentUser is newly added to an approval pool.
 */
export const diffApprovalPools = (
  cachedRules: ReadonlyArray<ApprovalRule>,
  freshRules: ReadonlyArray<ApprovalRule>,
  currentUser: string | undefined,
  prId: string,
  awsAccountId: string,
  prTitle?: string,
  profile?: string,
  repositoryName?: string,
  accountRegion?: string
): Array<NewNotification> => {
  if (currentUser === undefined || currentUser === "") return []
  const wasInPool = cachedRules.some((r) => r.poolMembers.includes(currentUser))
  const nowInPool = freshRules.some((r) => r.poolMembers.includes(currentUser))

  const notifications: Array<NewNotification> = []
  const optional = {
    ...((prTitle != null) && { title: prTitle }),
    ...((profile != null) && { profile }),
    ...((repositoryName != null) && { repositoryName }),
    ...((accountRegion != null) && { accountRegion })
  }

  if (!wasInPool && nowInPool) {
    notifications.push({
      pullRequestId: prId,
      awsAccountId,
      type: "approval_requested",
      message: `Your review is requested on #${prId}`,
      ...optional
    })
  } else if (wasInPool && !nowInPool) {
    // Uses approval_changed (not a dedicated type) — removal is an approval state change
    notifications.push({
      pullRequestId: prId,
      awsAccountId,
      type: "approval_changed",
      message: `Your review is no longer required on #${prId}`,
      ...optional
    })
  }

  return notifications
}

const flattenThreadComments = (thread: CommentThread): Array<{ id: string; content: string; deleted: boolean }> => {
  const result: Array<{ id: string; content: string; deleted: boolean }> = [
    { id: thread.root.id, content: thread.root.content, deleted: thread.root.deleted }
  ]
  for (const reply of thread.replies) {
    for (const item of flattenThreadComments(reply)) {
      result.push(item)
    }
  }
  return result
}

const flattenLocations = (locations: ReadonlyArray<PRCommentLocation>) => {
  const all: Array<{ id: string; content: string; deleted: boolean }> = []
  for (const loc of locations) {
    for (const thread of loc.comments) {
      for (const item of flattenThreadComments(thread)) {
        all.push(item)
      }
    }
  }
  return all
}

export const diffComments = (
  cached: ReadonlyArray<PRCommentLocation>,
  fresh: ReadonlyArray<PRCommentLocation>,
  pullRequestId: string,
  awsAccountId: string,
  repositoryName?: string,
  accountRegion?: string
): Array<NewNotification> => {
  const base = {
    pullRequestId,
    awsAccountId,
    ...((repositoryName !== undefined) && { repositoryName }),
    ...((accountRegion !== undefined) && { accountRegion })
  }
  const cachedFlat = flattenLocations(cached)
  const freshFlat = flattenLocations(fresh)
  const cachedMap = new Map(cachedFlat.map((c) => [c.id, c]))
  const cachedIds = new Set(cachedFlat.map((c) => c.id))
  const notifications: Array<NewNotification> = []

  let hasNew = false
  let hasEdited = false
  let hasDeleted = false

  for (const f of freshFlat) {
    if (!cachedIds.has(f.id) && !hasNew) {
      notifications.push({ ...base, type: "new_comment", message: `New comment on #${pullRequestId}` })
      hasNew = true
    }
    const old = cachedMap.get(f.id)
    if (old !== undefined && old.content !== f.content && f.deleted !== true && hasEdited === false) {
      notifications.push({ ...base, type: "comment_edited", message: `Comment edited on #${pullRequestId}` })
      hasEdited = true
    }
    if (old !== undefined && old.deleted === false && f.deleted === true && hasDeleted === false) {
      notifications.push({ ...base, type: "comment_deleted", message: `Comment deleted on #${pullRequestId}` })
      hasDeleted = true
    }
  }

  return notifications
}

/** Notification types about a pull request's approval, written with its approval group. */
const approvalNotificationTypes: ReadonlySet<string> = new Set(["approval_changed", "approval_requested"])

/**
 * The notifications a write actually backs: approval ones when its approval group was written, the
 * rest when its row was. A group not written was older than the cache, so what it saw isn't current.
 */
export const notificationsFor = (
  notifications: ReadonlyArray<NewNotification>,
  written: { readonly row: boolean; readonly approval: boolean }
): ReadonlyArray<NewNotification> =>
  notifications.filter((n) => approvalNotificationTypes.has(n.type) ? written.approval : written.row)
