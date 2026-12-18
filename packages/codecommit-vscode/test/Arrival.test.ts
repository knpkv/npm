import { assert, describe, it } from "@effect/vitest"

import { clearsArrival, startsReview } from "../src/Arrival.js"

const checkoutPath = "/review/111111111111/eu-west-1/payments-api/pr-42"

describe("startsReview", () => {
  /** A PR opened from a link reopens the window, which may restore an older tab: the compare must still open. */
  it("starts when the open flow recorded this checkout, even with restored tabs", () => {
    assert.isTrue(startsReview({ checkoutPath, pendingArrival: checkoutPath, hasRestoredTabs: true }))
  })

  it("starts on an empty window", () => {
    assert.isTrue(startsReview({ checkoutPath, pendingArrival: undefined, hasRestoredTabs: false }))
  })

  /** A reload keeps the reviewer's editors; it does not reopen the first diff over them. */
  it("does not start on a reload with tabs open", () => {
    assert.isFalse(startsReview({ checkoutPath, pendingArrival: undefined, hasRestoredTabs: true }))
  })

  it("does not start when the recorded arrival is another checkout", () => {
    assert.isFalse(
      startsReview({
        checkoutPath,
        pendingArrival: "/review/111111111111/eu-west-1/payments-api/pr-43",
        hasRestoredTabs: true
      })
    )
  })
})

describe("clearsArrival", () => {
  it("clears the arrival recorded for this checkout", () => {
    assert.isTrue(clearsArrival({ checkoutPath, pendingArrival: checkoutPath }))
  })

  /** Another review window activating first must not take the arrival meant for the reopened one. */
  it("leaves an arrival recorded for another checkout", () => {
    assert.isFalse(
      clearsArrival({ checkoutPath, pendingArrival: "/review/111111111111/eu-west-1/payments-api/pr-43" })
    )
  })
})
