import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"

import { pinAfterListing } from "../src/ShownHead.js"

const reviewed = "a".repeat(40)
const pushed = "b".repeat(40)

describe("pinAfterListing", () => {
  it("pins the head of the first listing", () => {
    assert.deepStrictEqual(
      pinAfterListing({ pinned: Option.none(), listed: reviewed, acknowledged: false }),
      { _tag: "Pinned", head: reviewed }
    )
  })

  /** Another open moved the checkout and the tree relisted on its own: approve must not follow silently. */
  it("holds the reviewed pin when a relist shows a new head nobody acknowledged", () => {
    assert.deepStrictEqual(
      pinAfterListing({ pinned: Option.some(reviewed), listed: pushed, acknowledged: false }),
      { _tag: "Held", pinned: reviewed, listed: pushed }
    )
  })

  it("moves the pin once the refusal relists with the new head acknowledged", () => {
    assert.deepStrictEqual(
      pinAfterListing({ pinned: Option.some(reviewed), listed: pushed, acknowledged: true }),
      { _tag: "Pinned", head: pushed }
    )
  })

  it("keeps the pin on a relist of the same head", () => {
    assert.deepStrictEqual(
      pinAfterListing({ pinned: Option.some(reviewed), listed: reviewed, acknowledged: false }),
      { _tag: "Pinned", head: reviewed }
    )
  })
})
