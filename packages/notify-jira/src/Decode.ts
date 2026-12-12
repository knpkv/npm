/**
 * From a searched Jira issue to an {@link Issue}. Internal: the rich-text comment schema is recursive
 * and stays here, so the package's public types are flat.
 *
 * @internal
 */
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import * as SchemaTransformation from "effect/SchemaTransformation"
import { AdfNode, mentionedIds, plainText } from "./Adf.js"
import type { Change, Issue } from "./Issue.js"

const User = Schema.Struct({
  accountId: Schema.optionalKey(Schema.String),
  displayName: Schema.optionalKey(Schema.String)
})

/** A Jira timestamp, decoded to epoch milliseconds; a string that is not a date fails the decode. */
const Millis = Schema.String.check(
  Schema.makeFilter((text: string) => Number.isFinite(Date.parse(text)) ? undefined : `not a date: ${text}`)
).pipe(Schema.decodeTo(
  Schema.Finite,
  SchemaTransformation.transform({
    decode: (text) => Date.parse(text),
    encode: (millis) => new Date(millis).toISOString()
  })
))

const RawComment = Schema.Struct({
  id: Schema.String,
  author: Schema.optionalKey(Schema.NullOr(User)),
  updateAuthor: Schema.optionalKey(Schema.NullOr(User)),
  created: Millis,
  updated: Schema.optionalKey(Schema.NullOr(Millis)),
  body: Schema.optionalKey(Schema.NullOr(AdfNode))
})

const RawFields = Schema.Struct({
  summary: Schema.optionalKey(Schema.NullOr(Schema.String)),
  assignee: Schema.optionalKey(Schema.NullOr(User)),
  comment: Schema.optionalKey(Schema.NullOr(Schema.Struct({
    comments: Schema.Array(RawComment),
    total: Schema.optionalKey(Schema.NullOr(Schema.Finite))
  })))
})

const RawHistory = Schema.Struct({
  id: Schema.String,
  created: Millis,
  author: Schema.optionalKey(Schema.NullOr(User)),
  items: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.Struct({
    field: Schema.String,
    fromString: Schema.optionalKey(Schema.NullOr(Schema.String)),
    toString: Schema.optionalKey(Schema.NullOr(Schema.String)),
    to: Schema.optionalKey(Schema.NullOr(Schema.String))
  }))))
})

/** The field names to request, matching what {@link toIssue} reads. */
export const FIELDS: ReadonlyArray<string> = ["summary", "assignee", "comment"]

const decodeFields = Schema.decodeUnknownEffect(RawFields)
const decodeHistories = Schema.decodeUnknownEffect(Schema.Array(RawHistory))
const decodeComments = Schema.decodeUnknownEffect(Schema.Array(RawComment))

const orUndefined = <A>(value: A | null | undefined): A | undefined => value ?? undefined

const changesOf = (histories: ReadonlyArray<typeof RawHistory.Type>): ReadonlyArray<Change> =>
  histories.map((history) => ({
    id: history.id,
    createdAt: history.created,
    authorId: orUndefined(history.author?.accountId),
    authorName: history.author?.displayName ?? "Someone",
    items: (history.items ?? []).map((item) => ({
      field: item.field,
      from: orUndefined(item.fromString),
      to: orUndefined(item.toString),
      toId: orUndefined(item.to)
    }))
  }))

/**
 * What decides whether a searched issue needs more reads: whether the search left comments out (it embeds
 * at most 20 per issue), and who the issue is assigned to.
 */
export const peek = Effect.fn("notify.jira.peek")(function*(fields: Readonly<Record<string, Schema.Json>>) {
  const raw = yield* decodeFields(fields)
  const total = raw.comment?.total ?? 0
  return {
    commentsCut: total > (raw.comment?.comments.length ?? 0),
    assigneeId: orUndefined(raw.assignee?.accountId)
  }
})

/** The complete activity of an issue, when the search's embedded copy was cut. */
export interface FullActivity {
  readonly comments?: ReadonlyArray<Schema.Json> | undefined
  readonly histories?: ReadonlyArray<Schema.Json> | undefined
}

/**
 * Decodes one searched issue's fields and changelog, with `full` in place of the embedded comments or
 * changelog where the search cut them. A field or entry that does not decode fails it.
 */
export const toIssue = Effect.fn("notify.jira.toIssue")(function*(
  key: string,
  fields: Readonly<Record<string, Schema.Json>>,
  histories: ReadonlyArray<Schema.Json>,
  full: FullActivity = {}
) {
  const raw = yield* decodeFields(fields)
  const changes = yield* decodeHistories(full.histories ?? histories)
  const comments = full.comments === undefined ? (raw.comment?.comments ?? []) : yield* decodeComments(full.comments)
  return {
    key,
    summary: raw.summary ?? "",
    assigneeId: orUndefined(raw.assignee?.accountId),
    comments: comments.map((comment) => ({
      id: comment.id,
      authorId: orUndefined(comment.author?.accountId),
      authorName: comment.author?.displayName ?? "Someone",
      createdAt: comment.created,
      updatedAt: comment.updated ?? comment.created,
      updatedById: orUndefined(comment.updateAuthor?.accountId ?? comment.author?.accountId),
      text: comment.body === undefined || comment.body === null ? "" : plainText(comment.body),
      mentions: comment.body === undefined || comment.body === null ? [] : mentionedIds(comment.body)
    })),
    changes: changesOf(changes)
  } satisfies Issue
})
