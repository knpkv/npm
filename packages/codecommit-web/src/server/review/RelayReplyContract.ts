/**
 * The JSON shapes Relay prompts ask the model to return, built from the schemas that decode its reply.
 *
 * Each guide names every field of its schema, location variants included, so a field added to or removed
 * from those schemas fails to compile here. Every choice the prompt lists (priority, publication target,
 * location scope, side) is read from the schema's own literals. The prompts embed these strings after
 * "Shape: ".
 * @module
 */
import { Schema } from "effect"
import { RelayExplainResult, RelayNativeReviewResult, RelayReviewFinding, RelayReviewMessage } from "../Api.js"

/** A non-Explain conversation turn's reply: the answer, then the reconciled review. */
export const RelayReviewConversationResult = Schema.Struct({
  reply: RelayReviewMessage,
  review: RelayNativeReviewResult
})

/** An Explain conversation turn's reply: the answer, then the updated explanation. */
export const RelayExplainConversationResult = Schema.Struct({
  reply: RelayReviewMessage,
  review: RelayExplainResult
})

/** One JSON object written from already-rendered values, keeping the guide's key order. */
const object = (entries: Readonly<Record<string, string>>): string =>
  `{${Object.entries(entries).map(([key, value]) => `${JSON.stringify(key)}:${value}`).join(",")}}`

/** A JSON string literal, as it appears in the prompt. */
const text = (value: string): string => JSON.stringify(value)

/** A schema's literals offered as one `a|b|c` string, in the schema's order. */
const choices = (literals: ReadonlyArray<string>): string => text(literals.join("|"))

const locations = RelayReviewFinding.fields.location.members

type LocationMember = (typeof locations)[number]

/**
 * What the prompt writes for each location variant, keyed by its scope, with one entry per field of that
 * variant. `scope` must be the variant's own literal, which also keeps each entry's type non-empty so an
 * extra field is rejected.
 */
const locationGuides = {
  general: { scope: "general" },
  file: { scope: "file", filePath: text("path") },
  line: {
    scope: "line",
    filePath: text("path"),
    line: "1",
    side: choices(locations[2].fields.side.literals)
  }
} satisfies {
  readonly [Member in LocationMember as Member["fields"]["scope"]["literal"]]: {
    readonly [Key in keyof Member["fields"]]: Key extends "scope" ? Member["fields"]["scope"]["literal"] : string
  }
}

/** Every location variant in the schema's order, written with its scope first. */
const locationChoices = locations
  .map(({ fields }) => {
    const guide = locationGuides[fields.scope.literal]
    return object({ ...guide, scope: text(guide.scope) })
  })
  .join("|")

const findingGuide = {
  id: text("F1"),
  priority: choices(RelayReviewFinding.fields.priority.literals),
  title: text("short issue title"),
  summary: text("one-line impact summary"),
  details: text("evidence and failure mode"),
  recommendation: text("specific fix"),
  verification: text("evidence checked; say Static patch review only when no check ran"),
  publicationTarget: choices(RelayReviewFinding.fields.publicationTarget.literals),
  location: locationChoices
} satisfies { readonly [Key in keyof typeof RelayReviewFinding.fields]: string }

/** The non-Explain review reply: one finding written out in full, then the verdict. */
export const relayReviewReply = object(
  {
    findings: `[${object(findingGuide)}]`,
    verdict: text("short verdict")
  } satisfies { readonly [Key in keyof typeof RelayNativeReviewResult.fields]: string }
)

/** The Explain reply: no findings, an orientation verdict and the explanation. */
export const relayExplainReply = (verdict: string, explanation: string): string =>
  object(
    {
      findings: "[]",
      verdict: text(verdict),
      explanation: text(explanation)
    } satisfies { readonly [Key in keyof typeof RelayExplainResult.fields]: string }
  )

/** A conversation reply: the direct answer, then the review it leaves behind. */
export const relayConversationReply = (review: string): string =>
  object(
    { reply: text("direct answer"), review } satisfies {
      readonly [Key in keyof typeof RelayReviewConversationResult.fields]: string
    } satisfies { readonly [Key in keyof typeof RelayExplainConversationResult.fields]: string }
  )

/** The non-Explain review left by a conversation turn, which refers back to the initial finding shape. */
export const relayConversationReviewReply = object(
  {
    findings: "[the complete reconciled finding set using the initial finding shape]",
    verdict: text("updated short verdict")
  } satisfies { readonly [Key in keyof typeof RelayNativeReviewResult.fields]: string }
)
