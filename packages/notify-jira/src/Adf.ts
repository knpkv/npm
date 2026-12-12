/**
 * Internal. Just enough of Atlassian Document Format to put a comment in a banner and to see who it mentions.
 * A comment body is decoded into {@link AdfNode} at the boundary; node types this module does not
 * know contribute only their children's text.
 *
 * @module
 */
import * as Predicate from "effect/Predicate"
import * as Schema from "effect/Schema"

/** One ADF node: a type, inline text or attributes, and children. Jira sends `null` for some of them. */
export interface AdfNode {
  readonly type: string
  readonly text?: string | null
  readonly attrs?: { readonly [key: string]: Schema.Json } | null
  readonly content?: ReadonlyArray<AdfNode> | null
}

/**
 * The decoder for {@link AdfNode}. Attributes are kept as JSON and narrowed where read, so a node whose
 * attributes this module does not know (a macro, a table, media) never fails a whole poll.
 */
export const AdfNode: Schema.Codec<AdfNode> = Schema.Struct({
  type: Schema.String,
  text: Schema.optionalKey(Schema.NullOr(Schema.String)),
  attrs: Schema.optionalKey(Schema.NullOr(Schema.Record(Schema.String, Schema.Json))),
  content: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.suspend((): Schema.Codec<AdfNode> => AdfNode))))
})

const attr = (node: AdfNode, key: string): string | undefined => {
  const value = node.attrs?.[key]
  return Predicate.isString(value) ? value : undefined
}

const BLOCKS = new Set(["paragraph", "heading", "blockquote", "listItem", "codeBlock", "rule", "panel"])

const textOf = (node: AdfNode): string => {
  if (node.type === "text") return node.text ?? ""
  if (node.type === "hardBreak") return " "
  if (node.type === "mention" || node.type === "emoji") return attr(node, "text") ?? ""
  const inner = (node.content ?? []).map(textOf).join("")
  return BLOCKS.has(node.type) ? `${inner} ` : inner
}

/** A comment as one line of plain text, whitespace collapsed. */
export const plainText = (doc: AdfNode): string => textOf(doc).replace(/\s+/gu, " ").trim()

/** The account ids the document mentions, in order, without repeats. */
export const mentionedIds = (doc: AdfNode): ReadonlyArray<string> => [...new Set(idsIn(doc))]

const idsIn = (node: AdfNode): ReadonlyArray<string> => {
  const id = node.type === "mention" ? attr(node, "id") : undefined
  return [...(id === undefined ? [] : [id]), ...(node.content ?? []).flatMap(idsIn)]
}
