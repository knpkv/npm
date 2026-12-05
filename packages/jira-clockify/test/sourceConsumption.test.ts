import { describe, expect, it } from "@effect/vitest"
import { boundElsewhereIntervals, overlapExcessSeconds } from "../src/agent/sourceConsumption.js"

const minute = 60000
const span = (source: "clockify" | "jira", startMs: number, endMs: number) => ({ source, startMs, endMs })

describe("overlapExcessSeconds", () => {
  // Sum minus union, per provider: what a plain total counts more than once.
  it("counts only the time several entries of one provider cover together", () => {
    expect(overlapExcessSeconds([
      span("jira", 0, 30 * minute),
      span("jira", 0, 30 * minute),
      span("jira", 20 * minute, 40 * minute),
      span("jira", 40 * minute, 50 * minute),
      span("clockify", 0, 30 * minute)
    ], "jira")).toBe(40 * 60)
  })

  it("is zero for adjacent entries", () => {
    expect(overlapExcessSeconds([span("jira", 0, 30 * minute), span("jira", 30 * minute, 60 * minute)], "jira"))
      .toBe(0)
  })
})

describe("boundElsewhereIntervals", () => {
  const rowId = "2026-07-01:PROJ-1"
  const entry = (source: "clockify" | "jira", id: string, startMs: number, endMs: number) => ({
    entry: { source, id, startMs, endMs, description: "corrected" }
  })
  const binding = (source: "clockify" | "jira", id: string, boundRowId: string) => ({
    source,
    id,
    rowId: boundRowId,
    sourceStartMs: 0,
    startMs: 0,
    endMs: 1
  })

  // A source's entry someone moved to another ticket still covers its time for that source: the
  // placement steps around its current provider span, read from the row, not the ledger's copy.
  it("returns the current span of entries bound to this source under another ticket, once each", () => {
    const moved = entry("jira", "j-1", 20 * minute, 40 * minute)
    expect(boundElsewhereIntervals(
      [
        { ticketKey: "PROJ-2", day: "2026-07-01", intervals: [moved, entry("jira", "j-2", 0, 10 * minute)] },
        { ticketKey: "PROJ-3", day: "2026-07-01", intervals: [moved] },
        { ticketKey: "PROJ-1", day: "2026-07-01", intervals: [entry("clockify", "c-1", 0, 60 * minute)] }
      ],
      rowId,
      [binding("jira", "j-1", rowId), binding("jira", "j-2", "2026-07-01:PROJ-2"), binding("clockify", "c-1", rowId)]
    )).toEqual([span("jira", 20 * minute, 40 * minute)])
  })
})
