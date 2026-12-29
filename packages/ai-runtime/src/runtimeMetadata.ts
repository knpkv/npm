/** Schema of agent runtime metadata. Free of process APIs, so browser code can bundle it. @module */
import * as Schema from "effect/Schema"

/** Name of the runtime, such as `codex`. */
export const RuntimeImplementation = Schema.String.check(
  Schema.isTrimmed(),
  Schema.isNonEmpty(),
  Schema.isMaxLength(100),
  Schema.isPattern(/^[a-z0-9][a-z0-9-]*$/u)
)

/** One printable line, as the runtime reports it. */
export const RuntimeVersion = Schema.String.check(
  Schema.isTrimmed(),
  Schema.isNonEmpty(),
  Schema.isMaxLength(200),
  Schema.makeFilter(
    (value) =>
      Array.from(value).every((character) => {
        const codePoint = character.codePointAt(0)
        return codePoint !== undefined &&
          codePoint >= 0x20 &&
          !(codePoint >= 0x7f && codePoint <= 0x9f) &&
          codePoint !== 0x061c &&
          codePoint !== 0x200e &&
          codePoint !== 0x200f &&
          !(codePoint >= 0x2028 && codePoint <= 0x202e) &&
          !(codePoint >= 0x2066 && codePoint <= 0x2069)
      }),
    { expected: "a printable one-line CLI version" }
  )
)

/** Safe implementation metadata persisted with an agent run. */
export const AgentRuntimeMetadata = Schema.Union([
  Schema.TaggedStruct("local-cli", {
    implementation: RuntimeImplementation,
    version: RuntimeVersion
  }),
  Schema.TaggedStruct("remote-api", {
    implementation: RuntimeImplementation,
    version: Schema.NullOr(RuntimeVersion)
  })
]).pipe(Schema.toTaggedUnion("_tag"))
export type AgentRuntimeMetadata = typeof AgentRuntimeMetadata.Type
