/**
 * Internal. Just enough of Atlassian Document Format to put a comment in a banner and to see who it mentions.
 * A comment body is decoded into {@link AdfNode} at the boundary; node types this module does not
 * know contribute only their children's text.
 *
 * @module
 */
import * as Schema from "effect/Schema"

/** One ADF node: a type, inline text or attributes, and children. */
export interface AdfNode {
  readonly type: string
  readonly text?: string
  readonly attrs?: { readonly id?: string; readonly text?: string }
  readonly content?: ReadonlyArray<AdfNode>
}

/** The decoder for {@link AdfNode}. Unknown attributes are dropped; unknown node types are kept. */
export const AdfNode: Schema.Codec<AdfNode> = Schema.Struct({
  type: Schema.String,
  text: Schema.optionalKey(Schema.String),
  attrs: Schema.optionalKey(Schema.Struct({
    id: Schema.optionalKey(Schema.String),
    text: Schema.optionalKey(Schema.String)
  })),
  content: Schema.optionalKey(Schema.Array(Schema.suspend((): Schema.Codec<AdfNode> => AdfNode)))
})

const BLOCKS = new Set(["paragraph", "heading", "blockquote", "listItem", "codeBlock", "rule", "panel"])

const textOf = (node: AdfNode): string => {
  if (node.type === "text") return node.text ?? ""
  if (node.type === "hardBreak") return " "
  if (node.type === "mention" || node.type === "emoji") return node.attrs?.text ?? ""
  const inner = (node.content ?? []).map(textOf).join("")
  return BLOCKS.has(node.type) ? `${inner} ` : inner
}

/** A comment as one line of plain text, whitespace collapsed. */
export const plainText = (doc: AdfNode): string => textOf(doc).replace(/\s+/gu, " ").trim()

/** The account ids the document mentions, in order, without repeats. */
export const mentionedIds = (doc: AdfNode): ReadonlyArray<string> => [...new Set(idsIn(doc))]

const idsIn = (node: AdfNode): ReadonlyArray<string> => [
  ...(node.type === "mention" && node.attrs?.id !== undefined ? [node.attrs.id] : []),
  ...(node.content ?? []).flatMap(idsIn)
]
