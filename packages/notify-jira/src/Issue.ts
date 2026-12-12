/**
 * A Jira issue as the notifier sees it, and the events it tells.
 *
 * **Mental model**
 *
 * - On an issue assigned to the reader every comment, status change and reassignment is an event.
 * - On one they only report or watch, only comments that mention them are events: being in the
 *   conversation is what makes a ticket theirs to hear about.
 * - Event ids are Jira's own comment and changelog ids, so they are stable across reads.
 * - A mention is dated by the comment's last edit, so a comment edited to mention the reader still counts
 *   as new on an issue they only watch, and is the reader's own when they made that edit. A comment already
 *   told is not told again when edited.
 * - Comment bodies arrive as rich text and are flattened at decoding: a banner needs the text and the
 *   accounts it mentions, nothing else.
 *
 * @module
 */
import type { Item, ItemEvent } from "@knpkv/notify-core"

/** Characters of a comment shown in a banner line. */
export const COMMENT_PREVIEW = 140

/** One comment, flattened. */
export interface Comment {
  readonly id: string
  readonly authorId: string | undefined
  readonly authorName: string
  /** Epoch milliseconds. */
  readonly createdAt: number
  /** Epoch milliseconds of the last edit; `createdAt` when never edited. */
  readonly updatedAt: number
  /** Who made the last edit; the author when never edited. */
  readonly updatedById: string | undefined
  readonly text: string
  /** Account ids the comment mentions. */
  readonly mentions: ReadonlyArray<string>
}

/** One changelog entry, reduced to what is told. */
export interface Change {
  readonly id: string
  readonly authorId: string | undefined
  readonly authorName: string
  /** Epoch milliseconds. */
  readonly createdAt: number
  readonly items: ReadonlyArray<{
    readonly field: string
    readonly from: string | undefined
    readonly to: string | undefined
    readonly toId: string | undefined
  }>
}

/** An issue as read: who it is assigned to, its comments and its recent changelog. */
export interface Issue {
  readonly key: string
  readonly summary: string
  readonly assigneeId: string | undefined
  readonly comments: ReadonlyArray<Comment>
  readonly changes: ReadonlyArray<Change>
}

/** At most {@link COMMENT_PREVIEW} characters, cut between code points so an emoji is never split. */
export const preview = (text: string): string => {
  const points = Array.from(text)
  return points.length <= COMMENT_PREVIEW ? text : `${points.slice(0, COMMENT_PREVIEW - 1).join("")}…`
}

const commentEvents = (issue: Issue, me: string, assigned: boolean): ReadonlyArray<ItemEvent> =>
  issue.comments.flatMap((comment) => {
    const mentioned = comment.mentions.includes(me)
    if (!assigned && !mentioned) return []
    const verb = mentioned ? " mentioned you" : ""
    return [{
      id: `comment:${comment.id}`,
      at: mentioned ? comment.updatedAt : comment.createdAt,
      byMe: (mentioned ? comment.updatedById : comment.authorId) === me,
      text: `${comment.authorName}${verb}: ${preview(comment.text)}`
    }]
  })

const changeEvents = (issue: Issue, me: string): ReadonlyArray<ItemEvent> =>
  issue.changes.flatMap((change) =>
    change.items.flatMap((item): ReadonlyArray<ItemEvent> => {
      const base = { at: change.createdAt, byMe: change.authorId === me }
      if (item.field === "status") {
        return [{
          ...base,
          id: `change:${change.id}:status`,
          text: `${change.authorName}: ${item.from ?? "?"} → ${item.to ?? "?"}`
        }]
      }
      if (item.field === "assignee" && item.toId === me) {
        return [{ ...base, id: `change:${change.id}:assignee`, text: `${change.authorName} assigned it to you` }]
      }
      return []
    })
  )

/** The issue as an item for the account `me`, linked under `site` (such as `https://x.atlassian.net`). */
export const itemOf = (issue: Issue, me: string, site: string): Item => {
  const assigned = issue.assigneeId === me
  return {
    key: issue.key,
    title: `${issue.key} ${issue.summary}`.trim(),
    url: `${site.replace(/\/+$/u, "")}/browse/${issue.key}`,
    events: [...commentEvents(issue, me, assigned), ...(assigned ? changeEvents(issue, me) : [])]
  }
}
