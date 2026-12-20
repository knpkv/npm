/**
 * Whether a window opening on a review checkout starts the review: opens the first diff and the
 * GitLens compare.
 *
 * The open flow records the checkout it is about to reopen the window on under
 * `PENDING_ARRIVAL_KEY` in global state; the reopened window reads that key, clears it (see
 * `clearsArrival`) and calls
 * `startsReview`. A window with no restored tabs also starts the review. A plain reload of a
 * checkout window with tabs open does not, so it keeps the reviewer's editors as they were.
 */
import { Effect } from "effect"

export const PENDING_ARRIVAL_KEY = "codecommit.pendingArrival"

/** The steps of a starting review; each reports its own failure, so one failing does not skip the rest. */
export interface ReviewStart<RCompare, RDiff, RFocus> {
  readonly compare: Effect.Effect<void, never, RCompare>
  /** Runs instead of the rest of the compare when it has not finished within `COMPARE_TIMEOUT`. */
  readonly compareTimedOut: Effect.Effect<void, never, RCompare>
  readonly showFirstDiff: Effect.Effect<void, never, RDiff>
  readonly focusChangedFiles: Effect.Effect<void, never, RFocus>
}

/** How long the review waits for GitLens's compare before it opens the diff and focuses anyway. */
export const COMPARE_TIMEOUT = "5 seconds"

/**
 * Starts the review so the Changed files view ends up focused: the GitLens compare and the first
 * diff each take focus when they open, so the compare is awaited and the focus goes last. A compare
 * that hangs, such as GitLens still activating, is cut off so the diff and the focus still come.
 */
export const startReview = <RCompare, RDiff, RFocus>(
  steps: ReviewStart<RCompare, RDiff, RFocus>
): Effect.Effect<void, never, RCompare | RDiff | RFocus> =>
  steps.compare.pipe(
    Effect.timeoutOrElse({ duration: COMPARE_TIMEOUT, orElse: () => steps.compareTimedOut }),
    Effect.andThen(steps.showFirstDiff),
    Effect.andThen(steps.focusChangedFiles)
  )

export const startsReview = (window: {
  readonly checkoutPath: string
  readonly pendingArrival: unknown
  readonly hasRestoredTabs: boolean
}): boolean => window.pendingArrival === window.checkoutPath || !window.hasRestoredTabs

/**
 * Whether this window takes the recorded arrival out of global state: only the window opened on that
 * checkout does. Another review window activating first leaves it for the window it was meant for.
 */
export const clearsArrival = (window: {
  readonly checkoutPath: string
  readonly pendingArrival: unknown
}): boolean => window.pendingArrival === window.checkoutPath
