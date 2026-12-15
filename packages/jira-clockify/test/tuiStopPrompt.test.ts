/**
 * The TUI's stop popups: which popup an end-time entry leads to, and what it carries.
 * The comment popup's `correctedEnd` is what the stop request ends the timer at.
 */
import { describe, expect, it } from "@effect/vitest"
import { editEndPrompt, StopPrompt, submitEndPrompt } from "../src/tui/stopPrompt.js"

const startedAt = new Date(2026, 8, 7, 9, 0)
const now = new Date(2026, 8, 7, 13, 0)

describe("editEndPrompt", () => {
  it("prefills the input with the current clock time and no error", () => {
    expect(editEndPrompt(new Date(2026, 8, 7, 17, 5))).toEqual(
      StopPrompt.EditEnd({ defaultValue: "17:05", error: null })
    )
  })
})

describe("submitEndPrompt", () => {
  it("moves to the comment carrying the corrected end", () => {
    expect(submitEndPrompt({ defaultValue: "13:00", startedAt, input: "12:00", now })).toEqual(
      StopPrompt.Comment({ correctedEnd: new Date(2026, 8, 7, 12, 0) })
    )
  })

  it("keeps the input open with its prefill and the reason when the entry is rejected", () => {
    expect(submitEndPrompt({ defaultValue: "13:00", startedAt, input: "", now })).toEqual(
      StopPrompt.EditEnd({
        defaultValue: "13:00",
        error: "Enter an end time as HH:MM (today) or a full ISO timestamp."
      })
    )
  })

  it("moves to the comment ending now when the timer's start is unknown", () => {
    expect(submitEndPrompt({ defaultValue: "13:00", startedAt: null, input: "nonsense", now })).toEqual(
      StopPrompt.Comment({ correctedEnd: null })
    )
  })
})
