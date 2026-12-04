import { ReconcileService, Time } from "@knpkv/jira-clockify"
import { Effect } from "effect"

const providers: ReadonlyArray<"clockify" | "jira"> = ["clockify", "jira"]

/**
 * A person ran `jcf sync review` over the week holding `day`: its seeded provider entries are what
 * they cleared. The default fake ledger only says earlier history was reviewed, so an entry it never
 * saw holds session writes; tests about something other than that hold run this first.
 */
export const reviewSeededWeek = Effect.fn("Test.reviewSeededWeek")(function*(day: Date) {
  const reconcile = yield* ReconcileService.ReconcileService
  const period = Time.isoWeekPeriod(day)
  for (const provider of providers) {
    const review = yield* reconcile.reviewEntries(period, provider)
    if (review.entries.some((entry) => entry.status === "ordinary")) yield* reconcile.markReviewed(review)
  }
})
