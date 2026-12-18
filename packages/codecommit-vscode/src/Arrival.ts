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
export const PENDING_ARRIVAL_KEY = "codecommit.pendingArrival"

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
