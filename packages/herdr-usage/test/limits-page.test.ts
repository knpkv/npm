import { describe, expect, it } from "@effect/vitest"
import type { LimitSnapshot } from "@knpkv/agent-usage/limits"
import type { FleetLimits } from "@knpkv/herdr-connect/usage"
import { limitsPage } from "../src/views/usage-limits-page.js"

const observedAt = 1_791_481_802_332

/** The hub `SER8` read these snapshots, and nothing else. */
const fleet = (latest: ReadonlyArray<LimitSnapshot>): FleetLimits => ({
  hosts: [{
    host: "SER8",
    readAt: observedAt,
    reading: { _tag: "Read", limits: { v: 1, machine: "SER8", observedAt, latest }, skipped: 0 }
  }],
  failures: [],
  peersListed: true
})

/** Claude's 5-hour window, read. */
const claudeRead: LimitSnapshot = {
  agent: "claude",
  machine: "SER8",
  source: "claude-oauth-usage",
  label: "five_hour",
  windowMinutes: 300,
  observedAt,
  reading: { _tag: "Known", usedPercent: 19, resetsAt: observedAt + 3_600_000 }
}

/** Codex could not be polled at all: a source-wide failure, stored under the label `*`. */
const codexWhole = (reason: "NoAuth" | "NoData"): LimitSnapshot => ({
  agent: "codex",
  machine: "SER8",
  source: "codex-rollout",
  label: "*",
  windowMinutes: null,
  observedAt,
  reading: { _tag: "Unknown", reason }
})

/** Codex's weekly window, unreadable for `reason`. */
const codexWeekly = (reason: "AuthExpired" | "NoData"): LimitSnapshot => ({
  agent: "codex",
  machine: "SER8",
  source: "codex-rollout",
  label: "primary",
  windowMinutes: 10_080,
  observedAt,
  reading: { _tag: "Unknown", reason }
})

const codexNotice = (latest: ReadonlyArray<LimitSnapshot>) =>
  limitsPage(fleet(latest), "SER8", 0, "UTC")?.notices.find((notice) => notice.title.startsWith("Codex"))?.title

describe("limitsPage: why a tool cannot be read", () => {
  it("asks for a sign-in when the whole tool failed for lack of one", () => {
    expect(codexNotice([claudeRead, codexWhole("NoAuth")])).toBe("Codex needs a fresh sign-in on SER8.")
  })

  it("names another cause when the whole tool failed for another reason", () => {
    expect(codexNotice([claudeRead, codexWhole("NoData")])).toBe("Codex limits can’t be read on SER8.")
  })

  // The primary window's own reading comes first; the source-wide failure only fills in when it has none.
  it("prefers the primary window's own reading over the source-wide failure", () => {
    expect(codexNotice([claudeRead, codexWhole("NoData"), codexWeekly("AuthExpired")])).toBe(
      "Codex needs a fresh sign-in on SER8."
    )
    expect(codexNotice([claudeRead, codexWhole("NoAuth"), codexWeekly("NoData")])).toBe(
      "Codex limits can’t be read on SER8."
    )
  })
})
