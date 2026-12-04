import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as Console from "effect/Console"
import * as Effect from "effect/Effect"
import { resolvePeriod } from "../../src/cli/reconcile.js"

// Each window as the error it was refused with, or its bounds as UTC instants.
const shown = (since: string, until: string): string => {
  const period = resolvePeriod({ week: false, since, until })
  return "error" in period ? period.error : `${period.from.toISOString()}/${period.to.toISOString()}`
}

NodeRuntime.runMain(
  Console.log(JSON.stringify({
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    skippedSince: shown("2011-12-30", "2011-12-31"),
    skippedUntil: shown("2011-12-29", "2011-12-30"),
    around: shown("2011-12-29", "2011-12-31"),
    splitSince: shown("1988-10-30", "1988-10-31"),
    splitUntil: shown("1988-10-28", "1988-10-29"),
    acrossSplit: shown("1988-10-29", "1988-10-30"),
    fallBack: shown("2026-11-01", "2026-11-01")
  })).pipe(Effect.asVoid)
)
