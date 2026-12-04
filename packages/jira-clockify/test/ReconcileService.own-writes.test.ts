/**
 * jcf's own by-hand writes (web manual entry, classic copy) have no session to bind to. After one,
 * the next session run must not hold it as an unreviewed later entry in reviewed history.
 */
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import * as TestClock from "effect/testing/TestClock"
import { ReconcileService } from "../src/services/ReconcileService.js"
import { SourceLedger } from "../src/services/SourceLedger.js"
import { FAKE_HOME, makeFakeHeadless } from "../src/testing/fakeHeadless.js"

const startMs = new Date("2026-06-23T10:00:00Z").getTime()
const period = { from: new Date("2026-06-22T00:00:00Z"), to: new Date("2026-06-26T00:00:00Z") }

// The default fake ledger has reviewed all history, so any entry it never saw holds.
const fixture = () => {
  const cwd = `${FAKE_HOME}/dev/work`
  return makeFakeHeadless({
    config: { sessionRoots: [cwd] },
    transcripts: {
      "work/session.jsonl": JSON.stringify({
        type: "user",
        sessionId: "worked",
        cwd,
        gitBranch: "feat/PROJ-1",
        timestamp: new Date(startMs).toISOString(),
        message: { role: "user", content: "Implemented validation" }
      })
    }
  })
}

const fake = fixture()

describe("jcf's own by-hand writes", () => {
  it.layer(fake.layer)("over reviewed history", (it) => {
    it.effect("are noted as known time, so the next session run is not held", () =>
      Effect.gen(function*() {
        const reconcile = yield* ReconcileService
        const ledger = yield* SourceLedger
        yield* reconcile.applyToClockify("PROJ-2", "2026-06-23", 1_800, "pairing", new Date(startMs))
        const posted = yield* reconcile.applyToJira(
          "PROJ-3",
          "2026-06-23",
          900,
          "review",
          new Date(startMs + 3_600_000)
        )
        expect(posted._tag).toBe("Posted")
        expect(fake.world.createdClockifyEntries).toHaveLength(1)
        expect(fake.world.jiraWorklogs).toHaveLength(1)
        expect((yield* ledger.read).observedUnbound.map((entry) => entry.provider).sort()).toEqual(["clockify", "jira"])
        yield* TestClock.setTime(period.to.getTime())
        const report = yield* reconcile.proposeFromSessions(period, { sides: { jira: true, clockify: true } })
        expect(report.recorded.map((row) => row.ticketKey).sort()).toEqual(["PROJ-2", "PROJ-3"])
        expect(report.writeBlocked ?? {}).toEqual({})
      }))
  })
})
