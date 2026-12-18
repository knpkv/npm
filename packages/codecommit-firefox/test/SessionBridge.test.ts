import { assert, describe, it } from "@effect/vitest"
import { bridgeSteps, CONSOLE_SITES, type Cookie, SESSION_COOKIE, SIGN_IN_QUERY } from "../src/SessionBridge.js"

const signIn: Cookie = {
  name: SESSION_COOKIE,
  value: "synthetic-session-value",
  domain: "127.0.0.1",
  path: "/",
  expirationDate: 1_900_000_000,
  storeId: "firefox-default"
}

describe("SessionBridge", () => {
  /** The commercial console's site only: China and GovCloud get no copy. */
  it("targets only the commercial console's site", () => {
    assert.deepStrictEqual(CONSOLE_SITES, ["https://amazon.com"])
  })

  /** `http://127.0.0.1/*` covers every local port, so the start-up read names code-server's cookie. */
  it("reads only code-server's sign-in cookie at start", () => {
    assert.deepStrictEqual(SIGN_IN_QUERY, { url: "http://127.0.0.1:7431/", name: "code-server-session" })
  })

  /** A sign-in in a normal tab is copied into each console jar as httpOnly, Secure, SameSite=None. */
  it("copies a sign-in into every console site's jar", () => {
    assert.deepStrictEqual(
      bridgeSteps({ removed: false, cause: "explicit", cookie: signIn }),
      CONSOLE_SITES.map((topLevelSite) => ({
        _tag: "Set",
        details: {
          storeId: "firefox-default",
          url: "http://127.0.0.1/",
          name: "code-server-session",
          value: "synthetic-session-value",
          path: "/",
          httpOnly: true,
          secure: true,
          sameSite: "no_restriction",
          expirationDate: 1_900_000_000,
          partitionKey: { topLevelSite }
        }
      }))
    )
  })

  /** A container or private-window sign-in is copied, and removed, in its own store only. */
  it("keeps the copies in the store the sign-in happened in", () => {
    const container = { ...signIn, storeId: "firefox-container-1" }
    for (const removed of [false, true]) {
      const steps = bridgeSteps({ removed, cause: "explicit", cookie: container })
      assert.isTrue(steps.length > 0)
      assert.isTrue(steps.every((step) => step.details.storeId === "firefox-container-1"))
    }
  })

  /** A session cookie (no expiry) stays a session cookie in the copies. */
  it("leaves out the expiry when the sign-in has none", () => {
    const { expirationDate: _, ...session } = signIn
    const steps = bridgeSteps({ removed: false, cause: "explicit", cookie: session })
    assert.isFalse(steps.some((step) => step._tag === "Set" && "expirationDate" in step.details))
  })

  /** Signing out removes every copy. */
  it("removes the copies on sign-out", () => {
    assert.deepStrictEqual(
      bridgeSteps({ removed: true, cause: "explicit", cookie: signIn }),
      CONSOLE_SITES.map((topLevelSite) => ({
        _tag: "Remove",
        details: {
          storeId: "firefox-default",
          url: "http://127.0.0.1/",
          name: "code-server-session",
          partitionKey: { topLevelSite }
        }
      }))
    )
  })

  /** A refreshed sign-in fires a removal with cause `overwrite` first; run unordered it could delete the new copy. */
  it("skips the removal half of an overwrite", () => {
    assert.deepStrictEqual(bridgeSteps({ removed: true, cause: "overwrite", cookie: signIn }), [])
  })

  /** The bridge's own writes fire onChanged too; they, other cookies and other hosts are ignored. */
  it("ignores its own copies, other cookie names and other hosts", () => {
    const ignored: ReadonlyArray<Cookie> = [
      { ...signIn, partitionKey: { topLevelSite: "https://amazon.com" } },
      { ...signIn, name: "other" },
      { ...signIn, domain: "localhost" }
    ]
    for (const cookie of ignored) {
      assert.deepStrictEqual(bridgeSteps({ removed: false, cause: "explicit", cookie }), [])
      assert.deepStrictEqual(bridgeSteps({ removed: true, cause: "explicit", cookie }), [])
    }
  })
})
