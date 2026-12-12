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
    expect(argsOf({ ...notice, lines: ["- removed"] })[5]).toBe("\u200B- removed")
  })

  it("a title, source or group that starts with a dash or bracket stays text", () => {
    const args = argsOf({ ...notice, title: "[WIP] Fix auth", source: "-odd" })
    expect([args[1], args[3], args[7]]).toEqual(["\u200B[WIP] Fix auth", "\u200B-odd", `\u200B-odd:${notice.key}`])
  })

  it("a lead the property-list parser would read is kept as text", () => {
    for (const lead of ["(Ann)", "{x}", "\"q\"", "<p>"]) {
      expect(argsOf({ ...notice, lines: [lead] })[5]).toBe(`\u200B${lead}`)
    }
  })

  it("a NUL in front cannot expose a dash once removed", () => {
    expect(argsOf({ ...notice, lines: ["\u0000-help"] })[5]).toBe("\u200B-help")
  })

  it("an ordinary group is unchanged", () => {
    expect(argsOf(notice)[7]).toBe(`${notice.source}:${notice.key}`)
  })
})
