import { ReconcileService, Time } from "@knpkv/jira-clockify"
import { Effect } from "effect"

const providers: ReadonlyArray<"clockify" | "jira"> = ["clockify", "jira"]

/**
 * A person ran `jcf sync review` over the week holding `day`: its seeded provider entries are what
 * they cleared. The default fake ledger only says earlier history was reviewed, so an entry it never
 * saw holds session writes; tests about something other than that hold run this first. Seeded entries
 * with session markers pass `scanFirst`: review refuses them until the scope's first scan has run.
 */
export const reviewSeededWeek = Effect.fn("Test.reviewSeededWeek")(function*(
  day: Date,
  options?: { readonly scanFirst?: boolean | undefined }
) {
  const reconcile = yield* ReconcileService.ReconcileService
  const period = Time.isoWeekPeriod(day)
  if (options?.scanFirst === true) yield* reconcile.proposeFromSessions(period)
  for (const provider of providers) {
    const review = yield* reconcile.reviewEntries(period, provider)
    if (review.entries.some((entry) => entry.status === "ordinary")) yield* reconcile.markReviewed(review)
  }
})
