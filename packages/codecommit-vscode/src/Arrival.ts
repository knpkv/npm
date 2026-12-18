/**
 * Whether a window opening on a review checkout starts the review: opens the first diff and the
 * GitLens compare.
 *
 * The open flow records the checkout it is about to reopen the window on under
 * `PENDING_ARRIVAL_KEY` in global state; the reopened window reads that key, clears it and calls
 * `startsReview`. A window with no restored tabs also starts the review. A plain reload of a
 * checkout window with tabs open does not, so it keeps the reviewer's editors as they were.
 */
export const PENDING_ARRIVAL_KEY = "codecommit.pendingArrival"

export const startsReview = (window: {
  readonly checkoutPath: string
  readonly pendingArrival: unknown
  readonly hasRestoredTabs: boolean
}): boolean => window.pendingArrival === window.checkoutPath || !window.hasRestoredTabs
