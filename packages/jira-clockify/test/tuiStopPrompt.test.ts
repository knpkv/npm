/**
 * The TUI's stop popups: which popup an end-time entry leads to, and what it carries.
 * The comment popup's `correctedEnd` is what the stop request ends the timer at.
 */
import { describe, expect, it } from "@effect/vitest"
import { editEndPrompt, isCommenting, isPromptOpen, StopPrompt, submitEndPrompt } from "../src/tui/stopPrompt.js"

const startedAt = new Date(2026, 8, 7, 9, 0)
const now = new Date(2026, 8, 7, 13, 0)
const editing = StopPrompt.EditEnd({ defaultValue: "13:00", error: "an earlier rejection" })

describe("editEndPrompt", () => {
  it("prefills the input with the current clock time and no error", () => {
    expect(editEndPrompt(new Date(2026, 8, 7, 17, 5))).toEqual(
      StopPrompt.EditEnd({ defaultValue: "17:05", error: null })
    )
  })
})

describe("submitEndPrompt", () => {
  it("moves to the comment carrying the corrected end", () => {
    expect(submitEndPrompt({ prompt: editing, startedAt, input: "12:00", now })).toEqual(
      StopPrompt.Comment({ correctedEnd: new Date(2026, 8, 7, 12, 0) })
    )
  })

  it("keeps the input open with its prefill and the reason when the entry is rejected", () => {
    expect(submitEndPrompt({ prompt: editing, startedAt, input: "", now })).toEqual(
      StopPrompt.EditEnd({
        defaultValue: "13:00",
        error: "Enter an end time as HH:MM (today) or a full ISO timestamp."
      })
    )
  })

  it("moves to the comment ending now when the timer's start is unknown", () => {
    expect(submitEndPrompt({ prompt: editing, startedAt: null, input: "nonsense", now })).toEqual(
      StopPrompt.Comment({ correctedEnd: null })
    )
  })
})

describe("open popups", () => {
  const prompts = [
    StopPrompt.Closed(),
    StopPrompt.Discarding(),
    StopPrompt.ConfirmEnd(),
    StopPrompt.EditEnd({ defaultValue: "13:00", error: null }),
    StopPrompt.Comment({ correctedEnd: null })
  ]

  it("holds keys and polling for every popup but Closed", () => {
    expect(prompts.map(isPromptOpen)).toEqual([false, true, true, true, true])
  })

  it("holds the stop result only while the comment popup is open", () => {
    expect(prompts.map(isCommenting)).toEqual([false, false, false, false, true])
  })
})
