/**
 * Which remembered refreshes `boundRotations` drops once the table is full. A saved rotation's token is in
 * the store, so it goes first. A rejected one still stops a dead refresh token being sent again, so it goes
 * next. A rotation neither saved nor rejected holds its login's only live refresh token, so it goes last.
 */
import { describe, expect, it } from "@effect/vitest"
import { OAuthError } from "../src/auth/OAuthErrors.js"
import { boundRotations, type Rotation, ROTATIONS_KEPT } from "../src/cli-auth/internal/rotations.js"

const rotation = (name: string, state: "unsaved" | "saved" | "rejected"): readonly [string, Rotation] => [
  `${name}-spent`,
  {
    successor: {
      access_token: `${name}-access`,
      refresh_token: `${name}-refresh`,
      expires_at: 0,
      scope: "offline_access",
      cloud_id: "cloud-1",
      site_url: "https://example.atlassian.net"
    },
    saved: state === "saved",
    rejected: state === "rejected" ? new OAuthError({ step: "refresh", cause: "invalid_grant" }) : null
  }
]

const add = (known: ReadonlyMap<string, Rotation>, entry: readonly [string, Rotation]) =>
  boundRotations(new Map([...known, entry]))

describe("boundRotations", () => {
  it("drops the oldest saved rotation, then the oldest rejected one, then the oldest", () => {
    const full = new Map([
      rotation("unsaved-0", "unsaved"),
      rotation("rejected-1", "rejected"),
      rotation("saved-2", "saved"),
      ...Array.from({ length: ROTATIONS_KEPT - 3 }, (_, index) => rotation(`unsaved-${index + 3}`, "unsaved"))
    ])

    const first = add(full, rotation("new-1", "unsaved"))
    const second = add(first, rotation("new-2", "unsaved"))
    const third = add(second, rotation("new-3", "unsaved"))

    expect([first.size, second.size, third.size]).toEqual([ROTATIONS_KEPT, ROTATIONS_KEPT, ROTATIONS_KEPT])
    expect([...full.keys()].filter((spent) => !first.has(spent))).toEqual(["saved-2-spent"])
    expect([...full.keys()].filter((spent) => !second.has(spent))).toEqual(["rejected-1-spent", "saved-2-spent"])
    expect([...full.keys()].filter((spent) => !third.has(spent))).toEqual([
      "unsaved-0-spent",
      "rejected-1-spent",
      "saved-2-spent"
    ])
    expect(third.has("new-3-spent")).toBe(true)
  })

  it("keeps a table that is not full as it is", () => {
    const known = new Map([rotation("saved", "saved"), rotation("rejected", "rejected")])

    expect(boundRotations(known)).toBe(known)
  })
})
