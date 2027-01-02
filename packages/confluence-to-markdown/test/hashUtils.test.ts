import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { computeHash, HashServiceLive } from "../src/internal/hashUtils.js"

describe("computeHash", () => {
  // Front matter keeps this hash between syncs, so a new value would mark every page as edited.
  it.layer(HashServiceLive)("with the live hash service", (it) => {
    it.effect("keeps the hash already written for known markdown", () =>
      Effect.gen(function*() {
        expect(yield* computeHash("# Überschrift\n\nbody")).toBe(
          "dcdf5ddc534f9b8e43984d77bdcf7322b8cb03122deb4b14a72620e672504a9d"
        )
      }))
  })
})
