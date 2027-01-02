import { describe, expect, expectTypeOf, it } from "@effect/vitest"

import * as AiRuntime from "../src/index.js"

describe("public exports", () => {
  it("keeps every runtime export, wherever its file lives", () => {
    expect(Object.keys(AiRuntime).sort()).toEqual([
      "AgentContextFingerprint",
      "AgentContextMismatchError",
      "AgentContextSnapshot",
      "AgentContinuation",
      "AgentProviderError",
      "AgentProviderId",
      "AgentReviewFailureCause",
      "AgentRunId",
      "AgentRunRequest",
      "AgentRuntime",
      "AgentRuntimeEvent",
      "AgentRuntimeMetadata",
      "AgentRuntimeMetadataError",
      "AgentRuntimeProtocolError",
      "AgentSessionRef",
      "MAXIMUM_AGENT_OUTPUT_TEXT_LENGTH",
      "MAXIMUM_AGENT_RUNTIME_EVENT_BYTES",
      "MAXIMUM_MODEL_VISIBLE_TOOL_RESULT_BYTES",
      "ToolAgentArtifactId",
      "ToolAgentArtifactRequiredError",
      "ToolAgentConfigurationError",
      "ToolAgentInvalidResponseError",
      "ToolAgentTimeoutError",
      "ToolAgentToolProtocolError",
      "attachAgentRuntimeMetadata",
      "layerAgentRuntime",
      "makeAgentRuntime",
      "makeDeterministicAgent",
      "makeDeterministicLanguageModel",
      "makeToolAgentAdapter",
      "readLocalCliRuntimeMetadata",
      "runToolAgent"
    ])
  })

  it("keeps the metadata types next to their schema and reader", () => {
    expectTypeOf<AiRuntime.AgentRuntimeMetadata>().toEqualTypeOf<
      | { readonly _tag: "local-cli"; readonly implementation: string; readonly version: string }
      | { readonly _tag: "remote-api"; readonly implementation: string; readonly version: string | null }
    >()
    expectTypeOf(AiRuntime.readLocalCliRuntimeMetadata).parameter(0)
      .toEqualTypeOf<AiRuntime.LocalCliRuntimeMetadataOptions>()
  })
})
