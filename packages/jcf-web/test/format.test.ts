import { describe, expect, it } from "@effect/vitest"
import { ownerLabel } from "../src/client/format.js"

describe("ownerLabel", () => {
  it("names the assignee Jira reported", () => {
    expect(ownerLabel({ assignee: "Someone Else", assignment: "other-assignee" })).toBe("Someone Else")
  })

  // Jira may omit a colleague's display name; that ticket is still held, not unassigned.
  it("says somebody else when the assignee has no name", () => {
    expect(ownerLabel({ assignee: null, assignment: "other-assignee" })).toBe("somebody else")
  })

  it("says unassigned only when nobody holds the ticket", () => {
    expect(ownerLabel({ assignee: null, assignment: "unassigned" })).toBe("unassigned")
  })
})
