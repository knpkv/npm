import type * as JsonSchema from "effect/JsonSchema"
import * as Predicate from "effect/Predicate"

/**
 * The generator's `onEnter` hook: OpenAPI 3.0 `nullable` becomes a JSON Schema
 * null branch, and unreliable `default`/`examples` metadata is dropped.
 */
export const normalizeSchema = (schema: JsonSchema.JsonSchema): JsonSchema.JsonSchema => {
  const { default: _default, examples: _examples, ...withoutMetadata } = schema
  if (!Predicate.hasProperty(withoutMetadata, "nullable")) return withoutMetadata
  const { nullable, ...normalized } = withoutMetadata
  return nullable === true ? { anyOf: [normalized, { type: "null" }] } : normalized
}
