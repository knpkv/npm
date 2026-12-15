import { afterEach, describe, expect, it } from "@effect/vitest"
import { vi } from "vitest"
import { deltaToApply, resolveAgentMode, resolvePeriod } from "../src/cli/reconcile.js"
import {
  buildReconcileRows,
  combineDescriptions,
  isInReadScope,
  localDay,
  parseTicketKey,
  providerAccountChanged,
  stripTicketPrefix
} from "../src/services/ReconcileService.js"

describe("parseTicketKey", () => {
  it("parses the bracket form `[KEY] summary`", () => {
    expect(parseTicketKey("[PROJ-12] Fix the widget")).toBe("PROJ-12")
  })

  it("parses the colon form `KEY: summary`", () => {
    expect(parseTicketKey("PROJ-12: Fix the widget")).toBe("PROJ-12")
  })

  // A bare colon prefix that isn't a ticket key must not be mistaken for one.
  it("does not treat arbitrary `word:` prefixes as a key", () => {
    expect(parseTicketKey("Meeting: standup")).toBeNull()
    expect(parseTicketKey("[Meeting] standup")).toBeNull()
    expect(parseTicketKey("[ PROJ-12 ] widget")).toBe("PROJ-12")
  })

  it("returns null for empty / missing descriptions", () => {
    expect(parseTicketKey("")).toBeNull()
    expect(parseTicketKey(null)).toBeNull()
    expect(parseTicketKey(undefined)).toBeNull()
  })
})

describe("localDay", () => {
  it("formats a date as local YYYY-MM-DD", () => {
    // Construct from local components to stay timezone-independent.
    expect(localDay(new Date(2026, 5, 23, 9, 30))).toBe("2026-06-23")
    expect(localDay(new Date(2026, 0, 1, 0, 0))).toBe("2026-01-01")
  })
})

describe("buildReconcileRows", () => {
  // Multiple entries on the same (ticket, day) on one side must sum, not duplicate.
  it("sums per (ticket, day) bucket across both sides", () => {
    const rows = buildReconcileRows(
      [
        { ticketKey: "PROJ-1", day: "2026-06-23", seconds: 3600 },
        { ticketKey: "PROJ-1", day: "2026-06-23", seconds: 1800 }
      ],
      [{ ticketKey: "PROJ-1", day: "2026-06-23", seconds: 3600 }]
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ ticketKey: "PROJ-1", day: "2026-06-23", clockifySeconds: 5400, jiraSeconds: 3600 })
  })

  // A bucket present on only one side still appears, with 0 on the other.
  it("includes one-sided buckets with zero on the missing side", () => {
    const rows = buildReconcileRows(
      [{ ticketKey: "PROJ-1", day: "2026-06-23", seconds: 3600 }],
      [{ ticketKey: "PROJ-2", day: "2026-06-24", seconds: 1800 }]
    )
    expect(rows).toEqual([
      {
        ticketKey: "PROJ-1",
        day: "2026-06-23",
        clockifySeconds: 3600,
        jiraSeconds: 0,
        clockifyDescription: null,
        intervals: []
      },
      {
        ticketKey: "PROJ-2",
        day: "2026-06-24",
        clockifySeconds: 0,
        jiraSeconds: 1800,
        clockifyDescription: null,
        intervals: []
      }
    ])
  })

  // The intervals behind the totals, which is what lets a week be drawn as a calendar rather than a
  // table of day sums. An entry with no usable interval contributes none rather than a fabricated one.
  it("carries each side's intervals, ascending and labelled with their source", () => {
    const rows = buildReconcileRows(
      [
        { ticketKey: "PROJ-1", day: "2026-06-23", seconds: 1800, endMs: 400, startMs: 300 },
        { ticketKey: "PROJ-1", day: "2026-06-23", seconds: 1800, endMs: 200, startMs: 100 },
        { ticketKey: "PROJ-1", day: "2026-06-23", seconds: 0 }
      ],
      [{ ticketKey: "PROJ-1", day: "2026-06-23", seconds: 3600, endMs: 600, startMs: 500 }]
    )
    expect(rows[0]!.intervals).toEqual([
      { endMs: 200, source: "clockify", startMs: 100 },
      { endMs: 400, source: "clockify", startMs: 300 },
      { endMs: 600, source: "jira", startMs: 500 }
    ])
  })

  it("sorts by day then ticket for stable output", () => {
    const rows = buildReconcileRows(
      [
        { ticketKey: "PROJ-9", day: "2026-06-24", seconds: 60 },
        { ticketKey: "PROJ-2", day: "2026-06-23", seconds: 60 },
        { ticketKey: "PROJ-1", day: "2026-06-23", seconds: 60 }
      ],
      []
    )
    expect(rows.map((r) => `${r.day} ${r.ticketKey}`)).toEqual([
      "2026-06-23 PROJ-1",
      "2026-06-23 PROJ-2",
      "2026-06-24 PROJ-9"
    ])
  })

  it("returns an empty list when both sides are empty", () => {
    expect(buildReconcileRows([], [])).toEqual([])
  })

  // The Clockify description becomes the worklog comment, prefix stripped and deduped.
  it("combines Clockify descriptions per bucket into clockifyDescription", () => {
    const rows = buildReconcileRows(
      [
        { ticketKey: "PROJ-1", day: "2026-06-23", seconds: 3600, description: "[PROJ-1] Fix the widget" },
        { ticketKey: "PROJ-1", day: "2026-06-23", seconds: 1800, description: "[PROJ-1] Write tests" },
        { ticketKey: "PROJ-1", day: "2026-06-23", seconds: 600, description: "[PROJ-1] Fix the widget" }
      ],
      []
    )
    expect(rows[0]?.clockifyDescription).toBe("Fix the widget; Write tests")
  })

  it("yields a null clockifyDescription when descriptions are only the ticket prefix", () => {
    const rows = buildReconcileRows(
      [{ ticketKey: "PROJ-1", day: "2026-06-23", seconds: 3600, description: "[PROJ-1]" }],
      []
    )
    expect(rows[0]?.clockifyDescription).toBeNull()
  })
})

describe("stripTicketPrefix", () => {
  it("strips the bracket and colon ticket markers", () => {
    expect(stripTicketPrefix("[PROJ-12] Fix the widget")).toBe("Fix the widget")
    expect(stripTicketPrefix("PROJ-12: Fix the widget")).toBe("Fix the widget")
  })

  it("keeps the prefix appended after a Clockify stop comment", () => {
    expect(stripTicketPrefix("[PROJ-12] Fix the widget | extra note")).toBe("Fix the widget | extra note")
  })

  it("returns empty when only the marker is present", () => {
    expect(stripTicketPrefix("[PROJ-12]")).toBe("")
  })
})

describe("combineDescriptions", () => {
  it("strips prefixes, dedupes, and joins with '; '", () => {
    expect(combineDescriptions(["[A-1] one", "[A-1] two", "[A-1] one"])).toBe("one; two")
  })

  it("returns null when nothing meaningful remains", () => {
    expect(combineDescriptions([null, undefined, "[A-1]", "  "])).toBeNull()
  })
})

describe("deltaToApply", () => {
  const row = (clockifySeconds: number, jiraSeconds: number) => ({
    ticketKey: "PROJ-1",
    day: "2026-06-23",
    clockifySeconds,
    jiraSeconds,
    clockifyDescription: null,
    intervals: []
  })

  it("returns the gap the target is short in the chosen direction", () => {
    expect(deltaToApply(row(7200, 3600), "clockify-to-jira")).toBe(3600)
    expect(deltaToApply(row(3600, 7200), "jira-to-clockify")).toBe(3600)
  })

  // Reconciling clockify->jira never proposes shrinking Jira when Jira already has more.
  it("returns 0 when the target already has at least as much", () => {
    expect(deltaToApply(row(3600, 7200), "clockify-to-jira")).toBe(0)
    expect(deltaToApply(row(7200, 3600), "jira-to-clockify")).toBe(0)
  })

  // Sub-minute differences are noise (Jira floors to 60s) and must not be flagged.
  it("ignores differences under the 60s tolerance", () => {
    expect(deltaToApply(row(3630, 3600), "clockify-to-jira")).toBe(0)
    expect(deltaToApply(row(3660, 3600), "clockify-to-jira")).toBe(60)
  })
})

describe("resolvePeriod", () => {
  afterEach(() => vi.useRealTimers())
  // A custom window is inclusive of both days → half-open [from 00:00, until+1 00:00).
  it("builds an inclusive custom window from --since/--until", () => {
    const period = resolvePeriod({ week: false, since: "2026-06-01", until: "2026-06-07" })
    expect("error" in period).toBe(false)
    if ("error" in period) return
    expect(localDay(period.from)).toBe("2026-06-01")
    // `to` is exclusive: the instant just before it is still 2026-06-07.
    expect(localDay(new Date(period.to.getTime() - 1))).toBe("2026-06-07")
  })

  it("spans 7 local days for --week (inclusive of today)", () => {
    const period = resolvePeriod({ week: true, since: undefined, until: undefined })
    expect("error" in period).toBe(false)
    if ("error" in period) return
    const days = Math.round((period.to.getTime() - period.from.getTime()) / (24 * 60 * 60 * 1000))
    expect(days).toBe(7)
  })

  it("rejects a reversed custom window", () => {
    const period = resolvePeriod({ week: false, since: "2026-06-07", until: "2026-06-01" })
    expect("error" in period).toBe(true)
  })

  it("rejects a malformed date", () => {
    const period = resolvePeriod({ week: false, since: "june 1", until: undefined })
    expect("error" in period).toBe(true)
  })

  // The suite runs in America/New_York (see vitest.config.ts), so these two really are transition
  // days. The endpoint used to be local midnight plus 24 elapsed hours, which is not the next
  // midnight on either of them: `--day` reached into the following day in spring and stopped an hour
  // short of its own in autumn.
  const endpoints = [
    { label: "spring forward", day: "2026-03-08" },
    { label: "fall back", day: "2026-11-01" }
  ]
  for (const { day, label } of endpoints) {
    it(`ends a ${label} day at the next local midnight`, () => {
      const period = resolvePeriod({ week: false, since: day, until: day })
      expect("error" in period).toBe(false)
      if ("error" in period) return
      // Both ends are a local midnight, and the span is the day the user asked for and no other.
      expect(localDay(period.from)).toBe(day)
      expect(period.from.getHours()).toBe(0)
      expect(period.to.getHours()).toBe(0)
      expect(localDay(new Date(period.to.getTime() - 1))).toBe(day)
    })
  }

  // Same defect at the other end of `--week`: six times 24 hours from a midnight is 23:00 or 01:00
  // across a transition, so the week began mid-day. `resolvePeriod` reads the wall clock itself, so
  // this asserts the invariant that always holds rather than pinning a transition week — it would
  // have caught the old arithmetic only during one, which is exactly when it mattered.
  it("starts a week at a local midnight", () => {
    const period = resolvePeriod({ week: true, since: undefined, until: undefined })
    expect("error" in period).toBe(false)
    if ("error" in period) return
    expect(period.from.getHours()).toBe(0)
    expect(period.from.getMinutes()).toBe(0)
  })

  it("starts seven calendar days across spring-forward", () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 2, 10, 12))
    const period = resolvePeriod({ week: true, since: undefined, until: undefined })
    expect("error" in period).toBe(false)
    if ("error" in period) return
    expect(localDay(period.from)).toBe("2026-03-04")
    expect(localDay(new Date(period.to.getTime() - 1))).toBe("2026-03-10")
  })
})

describe("resolveAgentMode", () => {
  it("stays in direction mode when --agent is absent", () => {
    expect(resolveAgentMode({ agent: undefined, direction: undefined, json: false, calendar: false })).toEqual({
      _tag: "Directions"
    })
    expect(resolveAgentMode({ agent: undefined, direction: "jira-to-clockify", json: false, calendar: false })).toEqual(
      {
        _tag: "Directions"
      }
    )
  })

  it("switches to agent mode for a supported agent", () => {
    expect(resolveAgentMode({ agent: "claude", direction: undefined, json: false, calendar: false })).toEqual({
      _tag: "Agent",
      agent: "claude"
    })
  })

  // --agent is a mode switch, not a direction. Honouring one of two contradictory arguments
  // silently would leave the user unable to tell which took effect.
  it("rejects --agent combined with a direction", () => {
    const result = resolveAgentMode({ agent: "claude", direction: "clockify-to-jira", json: false, calendar: false })
    expect(result._tag).toBe("UsageError")
    if (result._tag === "UsageError") expect(result.message).toContain("clockify-to-jira")
  })

  it("rejects an unsupported agent and names the supported ones", () => {
    const result = resolveAgentMode({ agent: "codex", direction: undefined, json: false, calendar: false })
    expect(result._tag).toBe("UsageError")
    if (result._tag === "UsageError") expect(result.message).toContain("claude")
  })

  it("rejects agent-only flags outside agent mode instead of silently ignoring them", () => {
    expect(resolveAgentMode({ agent: undefined, direction: undefined, json: true, calendar: false })._tag)
      .toBe("UsageError")
    expect(resolveAgentMode({ agent: undefined, direction: undefined, json: false, calendar: true })._tag)
      .toBe("UsageError")
    const both = resolveAgentMode({ agent: undefined, direction: undefined, json: true, calendar: true })
    expect(both._tag).toBe("UsageError")
    if (both._tag === "UsageError") expect(both.message).toContain("--json and --calendar")
  })
})

describe("isInReadScope", () => {
  const scopes = { clockify: "clockify-workspace", jira: "jira-site" }

  it("keeps a record from the provider account this read was made under", () => {
    expect(isInReadScope({ provider: "clockify", scope: "clockify-workspace" }, scopes)).toBe(true)
    expect(isInReadScope({ provider: "jira", scope: "jira-site" }, scopes)).toBe(true)
  })

  it("drops a record from another account of the same provider", () => {
    expect(isInReadScope({ provider: "clockify", scope: "other-workspace" }, scopes)).toBe(false)
  })

  it("compares each provider against its own scope, not the other provider's", () => {
    expect(isInReadScope({ provider: "jira", scope: "clockify-workspace" }, scopes)).toBe(false)
  })

  it("drops every record of a provider that was not read", () => {
    expect(isInReadScope({ provider: "jira", scope: "jira-site" }, { ...scopes, jira: null })).toBe(false)
  })
})

describe("providerAccountChanged", () => {
  const planned = { clockify: "clockify-workspace", jira: "jira-site" }
  const both = { clockify: true, jira: true }

  it("is a change when a written side now reads under another known account", () => {
    expect(providerAccountChanged(both, planned, { ...planned, clockify: "other-workspace" })).toBe(true)
    expect(providerAccountChanged(both, planned, { ...planned, jira: "other-site" })).toBe(true)
  })

  it("is no change when every written side reads under the same account", () => {
    expect(providerAccountChanged(both, planned, planned)).toBe(false)
  })

  // A plan from before scopes were recorded has nothing to compare against.
  it("is no change when the plan recorded no scopes", () => {
    expect(providerAccountChanged(both, undefined, { clockify: "other-workspace", jira: "other-site" })).toBe(false)
  })

  it("ignores a side this write does not touch", () => {
    const changed = { clockify: "other-workspace", jira: "other-site" }
    expect(providerAccountChanged({ clockify: false, jira: true }, planned, { ...changed, jira: "jira-site" }))
      .toBe(false)
    expect(
      providerAccountChanged({ clockify: true, jira: false }, planned, { ...changed, clockify: "clockify-workspace" })
    )
      .toBe(false)
  })

  // An account either read could not establish is unknown, not different.
  it("is no change when either read has no account for a side", () => {
    expect(providerAccountChanged(both, { ...planned, clockify: null }, { ...planned, clockify: "other-workspace" }))
      .toBe(false)
    expect(providerAccountChanged(both, planned, { ...planned, clockify: null })).toBe(false)
    expect(providerAccountChanged(both, { ...planned, jira: null }, { ...planned, jira: "other-site" })).toBe(false)
    expect(providerAccountChanged(both, planned, { ...planned, jira: null })).toBe(false)
  })
})
