import { describe, expect, it } from "@effect/vitest"
import { boundScopesConflict, mergeBoundScopes, sameSlot } from "../src/server/WeekPlan.js"

describe("sameSlot", () => {
  const week = { monday: "2026-10-05", scope: "both", day: undefined } satisfies Parameters<typeof sameSlot>[0]

  it("matches the same week, scope and day", () => {
    expect(sameSlot(week, { ...week })).toBe(true)
    expect(sameSlot({ ...week, day: "2026-10-06" }, { ...week, day: "2026-10-06" })).toBe(true)
  })

  it("treats a whole week with no day key like one whose day is undefined", () => {
    expect(sameSlot({ monday: week.monday, scope: week.scope }, week)).toBe(true)
  })

  it.each(
    [
      ["another week", { ...week, monday: "2026-10-12" }],
      ["another scope", { ...week, scope: "clockify" }],
      ["a day run of the same week", { ...week, day: "2026-10-06" }]
    ] satisfies ReadonlyArray<readonly [string, Parameters<typeof sameSlot>[1]]>
  )("does not match %s", (_, other) => {
    expect(sameSlot(week, other)).toBe(false)
  })
})

describe("boundScopesConflict", () => {
  const bound = { clockify: "workspace-a", jira: "site-a" }
  const unbound = { clockify: null, jira: null }

  it("allows the same accounts, and any side that is not bound yet", () => {
    expect(boundScopesConflict(bound, { ...bound })).toBe(false)
    expect(boundScopesConflict(bound, unbound)).toBe(false)
    expect(boundScopesConflict(unbound, bound)).toBe(false)
  })

  it.each([
    ["the Clockify workspace changed", { ...bound, clockify: "workspace-b" }],
    ["the Jira site changed", { ...bound, jira: "site-b" }]
  ])("conflicts when %s", (_, replacement) => {
    expect(boundScopesConflict(bound, replacement)).toBe(true)
  })
})

describe("mergeBoundScopes", () => {
  it("keeps each bound side and fills an unbound side from the fallback", () => {
    expect(mergeBoundScopes({ clockify: "workspace-a", jira: null }, { clockify: "workspace-b", jira: "site-b" }))
      .toStrictEqual({ clockify: "workspace-a", jira: "site-b" })
    expect(mergeBoundScopes({ clockify: null, jira: "site-a" }, { clockify: "workspace-b", jira: "site-b" }))
      .toStrictEqual({ clockify: "workspace-b", jira: "site-a" })
  })
})
