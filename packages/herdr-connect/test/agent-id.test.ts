import { NodeCrypto } from "@effect/platform-node"
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { connectAgentId } from "../src/id.js"

describe("connectAgentId", () => {
  // Archives, pins and links hold this id, so the same pane must keep it across releases.
  it.layer(NodeCrypto.layer)("with Node crypto", (it) => {
    it.effect("keeps the id already stored for a known pane", () =>
      Effect.gen(function*() {
        expect(yield* connectAgentId("Host-A", "pane-7")).toBe("agent-ZEmv-E_8DAkNUra5PQrNLjWXSJG2Yp2j9KnVr9e84A8")
      }))
  })
})
