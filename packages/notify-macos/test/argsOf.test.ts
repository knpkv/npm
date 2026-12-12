/** The banner a notice becomes: title, source, lines, one group per item, a click that opens the URL. */
import { describe, expect, it } from "@effect/vitest"
import type { Notice } from "@knpkv/notify-core"
import { argsOf } from "../src/index.js"

const notice: Notice = {
  source: "jira",
  key: "ABC-1",
  title: "ABC-1 Fix login",
  lines: ["Ann: In Progress → Review", "Bob: looks good"],
  url: "https://example.atlassian.net/browse/ABC-1"
}

describe("argsOf", () => {
  it("opens the item's URL on click and groups by item", () => {
    expect(argsOf(notice)).toEqual([
      "-title",
      "ABC-1 Fix login",
      "-subtitle",
      "jira",
      "-message",
      "Ann: In Progress → Review\nBob: looks good",
      "-group",
      "jira:ABC-1",
      "-open",
      "https://example.atlassian.net/browse/ABC-1"
    ])
  })

  it("an alert has no click target, and a sound only when asked", () => {
    const args = argsOf({ ...notice, url: undefined }, { sound: "Glass" })
    expect(args).not.toContain("-open")
    expect(args.slice(-2)).toEqual(["-sound", "Glass"])
  })

  it("a NUL byte from a source is dropped rather than crashing the spawn", () => {
    expect(argsOf({ ...notice, lines: ["a\u0000b"] })[5]).toBe("ab")
  })

  it("a message that starts with a dash stays text", () => {
    expect(argsOf({ ...notice, lines: ["- removed"] })[5]).toBe(" - removed")
  })

  it("a title or source that starts with a dash or bracket stays text", () => {
    const args = argsOf({ ...notice, title: "[WIP] Fix auth", source: "-odd" })
    expect([args[1], args[3]]).toEqual([" [WIP] Fix auth", " -odd"])
  })
})
