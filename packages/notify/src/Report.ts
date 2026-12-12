/**
 * What a pass prints: one line per notice the pass meant to tell, then any failure and how many were
 * delivered, so a launchd or journal log reads as a record of what was told and what could not be.
 *
 * @module
 */
import type { Notice, PassReport } from "@knpkv/notify-core"

/** The lines a pass prints. */
export const describePass = (report: PassReport, dryRun: boolean): ReadonlyArray<string> => [
  ...report.notices.map((notice) =>
    `${dryRun ? "would tell" : "to tell"} ${notice.source} ${notice.title}: ${notice.lines.join(" | ")}`
  ),
  ...report.sourceFailures.map((failure) =>
    `source ${failure.source} unreadable: ${failure.detail}${failure.fix === undefined ? "" : ` (${failure.fix})`}`
  ),
  ...report.sinkFailures.map((failure) => `sink ${failure.sink} failed: ${failure.detail}`),
  ...(dryRun ? [] : [`${report.delivered}/${report.notices.length} delivered`])
]

/** The notice `knpkv-notify test` sends. */
export const sampleNotice: Notice = {
  source: "knpkv-notify",
  key: "test",
  title: "Notifications work",
  lines: ["This is a sample notice. A click opens the notifier's page."],
  url: "https://github.com/knpkv/npm/tree/main/packages/notify"
}
