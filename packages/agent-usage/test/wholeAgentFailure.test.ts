import { describe, expect, it } from "@effect/vitest"
import { isWholeAgentFailure, WHOLE_AGENT_LABEL } from "../src/core/Model.js"
import { isWholeAgentFailure as fromLimitsEntry } from "../src/limits/index.js"

describe("isWholeAgentFailure", () => {
  it("stores a source-wide failure under the label *", () => {
    expect(WHOLE_AGENT_LABEL).toBe("*")
  })

  it("recognises a source-wide failure", () => {
    expect(isWholeAgentFailure({ label: "*" })).toBe(true)
  })

  it.each(["five_hour", "seven_day", "spend", "primary", ""])("does not treat window %j as source-wide", (label) => {
    expect(isWholeAgentFailure({ label })).toBe(false)
  })
})

// Browser bundles such as herdr-usage read limits through `@knpkv/agent-usage/limits`, not the package root.
describe("the limits entry", () => {
  it("exports the same source-wide failure rule", () => {
    expect(fromLimitsEntry).toBe(isWholeAgentFailure)
  })
})
