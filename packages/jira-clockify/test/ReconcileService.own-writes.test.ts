/**
 * jcf's own by-hand writes (web manual entry, classic copy) have no session to bind to. After one,
 * the next session run must not hold it as an unreviewed later entry in reviewed history.
 */
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import * as TestClock from "effect/testing/TestClock"
import { ReconcileService } from "../src/services/ReconcileService.js"
import { SourceLedger } from "../src/services/SourceLedger.js"
import { FAKE_ACCOUNT_ID, FAKE_HOME, type FakeHeadlessOptions, makeFakeHeadless } from "../src/testing/fakeHeadless.js"

const startMs = new Date("2026-06-23T10:00:00Z").getTime()
const period = { from: new Date("2026-06-22T00:00:00Z"), to: new Date("2026-06-26T00:00:00Z") }

// The default fake ledger has reviewed all history, so any entry it never saw holds.
const fixture = (options: FakeHeadlessOptions = {}) => {
  const cwd = `${FAKE_HOME}/dev/work`
  return makeFakeHeadless({
    ...options,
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

  // The worklog as jcf posted it below, so a read-back of it from any site matches what was sent.
  const reviewWorklog = { id: "wl-created-0", comment: "review", started: new Date(startMs).toISOString() }
  const notedJira = Effect.gen(function*() {
    const reconcile = yield* ReconcileService
    const ledger = yield* SourceLedger
    const posted = yield* reconcile.applyToJira("PROJ-3", "2026-06-23", 900, "review", new Date(startMs))
    const noted = (yield* ledger.read).observedUnbound.filter((entry) => entry.provider === "jira")
    return { posted: posted._tag, noted: noted.map((entry) => entry.entryId) }
  })

  const switched = fixture({
    jiraWorklogsByCloudId: {
      "cloud-other": { "PROJ-3": [{ ...reviewWorklog, timeSpentSeconds: 900, author: { accountId: FAKE_ACCOUNT_ID } }] }
    },
    afterJiraWrite: (world) => {
      world.jiraAuth.cloudId = "cloud-other"
    }
  })
  it.layer(switched.layer)("when the Jira login moves to another site mid-write", (it) => {
    // The other site has a worklog under the same ID; reading it back would note a stranger's entry.
    it.effect("posts but notes nothing", () =>
      Effect.gen(function*() {
        expect(yield* notedJira).toEqual({ posted: "Posted", noted: [] })
        expect(switched.world.jiraWorklogs).toHaveLength(1)
      }))
  })

  // A→B→A: the login moves to B after jcf verified A and moves back before the read-back. The POST
  // must still go to A, the site jcf verified, so the read-back describes the worklog it wrote.
  const postedTo: Array<string | undefined> = []
  let identityReads = 0
  const bounced = fixture({
    jiraWorklogsByCloudId: { "cloud-other": {} },
    afterJiraCurrentUserRead: (world) => {
      identityReads++
      if (identityReads === 1) world.jiraAuth.cloudId = "cloud-other"
    },
    afterJiraWrite: (world, posted) => {
      postedTo.push(posted.cloudId)
      world.jiraAuth.cloudId = bouncedHome
    }
  })
  const bouncedHome = bounced.world.jiraAuth.cloudId
  it.layer(bounced.layer)("when the Jira login moves away and back during the write", (it) => {
    it.effect("posts to the verified site and notes that worklog", () =>
      Effect.gen(function*() {
        expect(yield* notedJira).toEqual({ posted: "Posted", noted: ["wl-created-0"] })
        expect(postedTo).toEqual([bouncedHome])
      }))
  })

  const edited = fixture({
    afterJiraWrite: (world, posted) => {
      world.setJiraWorklogs({
        [posted.issueKey]: [{ ...reviewWorklog, id: posted.id, comment: "someone else's note", timeSpentSeconds: 900 }]
      })
    }
  })
  it.layer(edited.layer)("when the worklog is edited before jcf reads it back", (it) => {
    it.effect("posts but notes nothing, so the edit holds for review", () =>
      Effect.gen(function*() {
        expect(yield* notedJira).toEqual({ posted: "Posted", noted: [] })
      }))
  })

  // Half a second later is a different start, even though both fall in the same second.
  const nudged = fixture({
    afterJiraWrite: (world, posted) => {
      world.setJiraWorklogs({
        [posted.issueKey]: [{
          ...reviewWorklog,
          id: posted.id,
          started: new Date(startMs + 500).toISOString(),
          timeSpentSeconds: 900
        }]
      })
    }
  })
  it.layer(nudged.layer)("when the worklog start moves by half a second before the read-back", (it) => {
    it.effect("notes nothing", () =>
      Effect.gen(function*() {
        expect(yield* notedJira).toEqual({ posted: "Posted", noted: [] })
      }))
  })

  // Jira answers in the site's offset; the same instant written another way is still the write.
  const offset = fixture({
    afterJiraWrite: (world, posted) => {
      world.setJiraWorklogs({
        [posted.issueKey]: [{
          ...reviewWorklog,
          id: posted.id,
          started: "2026-06-23T12:00:00.000+0200",
          timeSpentSeconds: 900
        }]
      })
    }
  })
  it.layer(offset.layer)("when Jira returns the posted start in another offset", (it) => {
    it.effect("notes it", () =>
      Effect.gen(function*() {
        expect(yield* notedJira).toEqual({ posted: "Posted", noted: ["wl-created-0"] })
      }))
  })

  const unchanged = fixture()
  it.layer(unchanged.layer)("when the worklog reads back as posted", (it) => {
    it.effect("notes it under the Jira account that wrote it", () =>
      Effect.gen(function*() {
        expect(yield* notedJira).toEqual({ posted: "Posted", noted: ["wl-created-0"] })
      }))
  })

  const noId = fixture({ jiraPostOmitsId: true })
  it.layer(noId.layer)("when Jira accepts the worklog without returning its ID", (it) => {
    it.effect("posts, notes nothing and says why", () =>
      Effect.gen(function*() {
        expect(yield* notedJira).toEqual({ posted: "Posted", noted: [] })
        expect(noId.world.stderr.join("\n")).toContain("Jira returned no worklog ID")
      }))
  })
})
