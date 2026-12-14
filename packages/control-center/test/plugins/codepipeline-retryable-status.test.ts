import { assert, describe, it } from "@effect/vitest"

import { isRetryableExecutionStatus } from "../../src/server/plugins/codepipeline/CodePipelinePluginDefinition.js"

describe("CodePipeline retryable execution status", () => {
  // Propose and execute both ask this, so a retry offered at propose time is never refused at execute.
  it("allows a retry only after an execution ended without succeeding", () => {
    const statuses = [
      "Failed",
      "Stopped",
      "Cancelled",
      "Abandoned",
      "Superseded",
      "InProgress",
      "Stopping",
      "Succeeded"
    ]
    assert.deepStrictEqual(statuses.filter(isRetryableExecutionStatus), [
      "Failed",
      "Stopped",
      "Cancelled",
      "Abandoned",
      "Superseded"
    ])
  })
})
