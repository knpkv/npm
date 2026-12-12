/**
 * From a searched Jira issue to an {@link Issue}. Internal: the rich-text comment schema is recursive
 * and stays here, so the package's public types are flat.
 *
 * @internal
 */
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import { AdfNode, mentionedIds, plainText } from "./Adf.js"
import type { Change, Issue } from "./Issue.js"

const User = Schema.Struct({
  accountId: Schema.optionalKey(Schema.String),
  displayName: Schema.optionalKey(Schema.String)
})

const RawComment = Schema.Struct({
  id: Schema.String,
  author: Schema.optionalKey(User),
  created: Schema.String,
  body: Schema.optionalKey(AdfNode)
})

const RawFields = Schema.Struct({
  summary: Schema.optionalKey(Schema.String),
  assignee: Schema.optionalKey(Schema.NullOr(User)),
  comment: Schema.optionalKey(Schema.Struct({ comments: Schema.Array(RawComment) }))
})

/** The field names to request, matching what {@link toIssue} reads. */
export const FIELDS: ReadonlyArray<string> = ["summary", "assignee", "comment"]

const decodeFields = Schema.decodeUnknownEffect(RawFields)

/** A changelog history as the search returns it. */
export interface RawHistory {
  readonly id?: string
  readonly created?: string
  readonly author?: { readonly accountId?: string; readonly displayName?: string }
  readonly items?: ReadonlyArray<
    { readonly field?: string; readonly fromString?: string; readonly toString?: string; readonly to?: string }
  >
}

const changesOf = (histories: ReadonlyArray<RawHistory>): ReadonlyArray<Change> =>
  histories.flatMap((history) =>
    history.id === undefined || history.created === undefined ? [] : [{
      id: history.id,
      created: history.created,
      authorId: history.author?.accountId,
      authorName: history.author?.displayName ?? "Someone",
      items: (history.items ?? []).flatMap((item) =>
        item.field === undefined ? [] : [{ field: item.field, from: item.fromString, to: item.toString, toId: item.to }]
      )
    }]
  )

/** Decodes one searched issue's fields and changelog. */
export const toIssue = (
  key: string,
  fields: Readonly<Record<string, typeof Schema.Json.Type>>,
  histories: ReadonlyArray<RawHistory>
) =>
  Effect.map(decodeFields(fields), (raw): Issue => ({
    key,
    summary: raw.summary ?? "",
    assigneeId: raw.assignee?.accountId,
    comments: (raw.comment?.comments ?? []).map((comment) => ({
      id: comment.id,
      authorId: comment.author?.accountId,
      authorName: comment.author?.displayName ?? "Someone",
      created: comment.created,
      text: comment.body === undefined ? "" : plainText(comment.body),
      mentions: comment.body === undefined ? [] : mentionedIds(comment.body)
    })),
    changes: changesOf(histories)
  }))
