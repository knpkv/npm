import { assert, describe, it } from "@effect/vitest"
import { Array, Effect, Fiber, Ref } from "effect"
import { TestClock } from "effect/testing"

import { clearsArrival, COMPARE_TIMEOUT, startReview, startsReview } from "../src/Arrival.js"

const checkoutPath = "/review/111111111111/eu-west-1/payments-api/pr-42"

describe("startReview", () => {
  /** The compare and the first diff each steal focus when they open; Changed files must win. */
  it.effect("focuses Changed files after the compare and the first diff have opened", () =>
    Effect.gen(function*() {
      const steps = yield* Ref.make<ReadonlyArray<string>>([])
      const record = (step: string) => Ref.update(steps, Array.append(step))
      yield* startReview({
        // A compare that yields before finishing: a fire-and-forget start would focus before it ends.
        compare: Effect.yieldNow.pipe(Effect.andThen(record("compare"))),
        compareTimedOut: record("compare timed out"),
        showFirstDiff: record("first diff"),
        focusChangedFiles: record("focus Changed files")
      })
      const order = yield* Ref.get(steps)
      assert.deepStrictEqual(order, ["compare", "first diff", "focus Changed files"])
    }))

  /** GitLens still activating can leave its command pending: the diff and the focus must not wait on it. */
  it.effect("opens the diff and focuses Changed files when the compare never finishes", () =>
    Effect.gen(function*() {
      const steps = yield* Ref.make<ReadonlyArray<string>>([])
      const record = (step: string) => Ref.update(steps, Array.append(step))
      const started = yield* Effect.forkChild(startReview({
        compare: Effect.never,
        compareTimedOut: record("compare timed out"),
        showFirstDiff: record("first diff"),
        focusChangedFiles: record("focus Changed files")
      }))
      yield* TestClock.adjust(COMPARE_TIMEOUT)
      yield* Fiber.join(started)
      const order = yield* Ref.get(steps)
      assert.deepStrictEqual(order, ["compare timed out", "first diff", "focus Changed files"])
    }))
})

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
