/**
 * What `jcf sync review` shows and clears: only entries no session claims, inside the window and
 * without a session marker, are cleared by the person's review; the rest are listed with the reason.
 */
import { describe, expect, it } from "@effect/vitest"
import { printable, reviewLines } from "../src/cli/review.js"
import { classifyReviewEntries } from "../src/services/ReconcileService.js"
import type { RecordedEntry } from "../src/services/SavedEntries.js"
import type { SourceBinding, SourceWindow } from "../src/services/SourceLedger.js"

const window: SourceWindow = { provider: "jira", scope: "jira-scope", fromMs: 1_000_000, toMs: 2_000_000 }

const entry = (
  id: string,
  startMs: number,
  description: string | null = "manual time",
  source: RecordedEntry["source"] = "jira"
): RecordedEntry => ({
  id,
  source,
  ticketKey: "PROJ-1",
  startMs,
  endMs: startMs + 300_000,
  description
})

describe("classifyReviewEntries", () => {
  it("marks unclaimed entries inside the window as ordinary, old session markers included", () => {
    const linked: SourceBinding = {
      provider: "jira",
      scope: "jira-scope",
      entryId: "linked",
      rowId: "2026-07-01:PROJ-1",
      sourceStartMs: 1_100_000,
      startMs: 1_100_000,
      endMs: 1_400_000,
      seconds: 300,
      ticketKey: "PROJ-1"
    }
    const classified = classifyReviewEntries(
      [
        entry("ordinary", 1_500_000),
        entry("ordinary", 1_500_000),
        entry("old-marker", 1_200_000, "work [jcf-source:2026-07-01%3APROJ-1:1]"),
        entry("linked", 1_100_000),
        entry("outside", 999_999),
        entry("clockify-side", 1_300_000, "manual time", "clockify")
      ],
      window,
      [linked, { ...linked, scope: "other-account", entryId: "ordinary" }]
    )
    expect(classified.map((item) => [item.id, item.status])).toEqual([
      ["outside", "outside"],
      ["linked", "linked"],
      ["old-marker", "ordinary"],
      ["ordinary", "ordinary"]
    ])
  })
})

describe("reviewLines", () => {
  it("counts only the entries the review clears and lists the rest with why", () => {
    const lines = reviewLines({
      window,
      legacyScope: undefined,
      entries: classifyReviewEntries(
        [entry("ordinary", 1_500_000, "earlier\nmanual   time"), entry("outside", 999_999)],
        window,
        []
      )
    })
    expect(lines[0]).toMatch(/^Jira entries \S+\.\.\S+ not linked to a session: 1$/u)
    expect(lines[1]).toContain("earlier manual time")
    expect(lines[2]).toBe("Not cleared by this review:")
    expect(lines[3]).toContain("(starts outside the window; review the window it starts in)")
    expect(lines).toHaveLength(4)
  })

  // A provider description is anyone's text: it must not move the cursor, recolour or reorder the
  // lines the person reads before typing the count.
  it("prints terminal control and bidi characters as escapes in the ticket and description", () => {
    const shown = {
      ...entry("hostile", 1_500_000, "ok\u001b[2Jcleared\u009b31m \u202eevil\u2066x\u200f"),
      ticketKey: "PROJ-1\u0007"
    }
    const lines = reviewLines({ window, legacyScope: undefined, entries: classifyReviewEntries([shown], window, []) })
    expect(lines[1]).toContain("PROJ-1\\u{7}")
    expect(lines[1]).toContain("ok\\u{1b}[2Jcleared\\u{9b}31m \\u{202e}evil\\u{2066}x\\u{200f}")
    for (const line of lines) {
      expect(line).not.toMatch(/[\p{Cc}\p{Bidi_Control}]/u)
    }
    expect(printable("Zoë 東京 🚀 – ok")).toBe("Zoë 東京 🚀 – ok")
  })

  // Every Unicode bidi control, the Arabic letter mark included, is escaped; Arabic letters around
  // it stay readable.
  it.each([
    0x061c,
    0x200e,
    0x200f,
    0x202a,
    0x202b,
    0x202c,
    0x202d,
    0x202e,
    0x2066,
    0x2067,
    0x2068,
    0x2069
  ])("escapes bidi control code point %i next to Arabic text", (codePoint) => {
    expect(printable(`مرحبا${String.fromCodePoint(codePoint)}عالم`)).toBe(
      `مرحبا\\u{${codePoint.toString(16)}}عالم`
    )
  })
})
