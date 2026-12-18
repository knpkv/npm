import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
import { readFileSync } from "node:fs"

/** The manifest fields these tests check. */
const Manifest = Schema.fromJsonString(
  Schema.Struct({
    permissions: Schema.Array(Schema.String),
    host_permissions: Schema.Array(Schema.String),
    content_scripts: Schema.Array(
      Schema.Struct({
        matches: Schema.Array(Schema.String),
        js: Schema.Array(Schema.String),
        css: Schema.Array(Schema.String)
      })
    ),
    page_action: Schema.Struct({ show_matches: Schema.Array(Schema.String) })
  })
)

const manifest = Schema.decodeSync(Manifest)(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"))

describe("manifest", () => {
  /**
   * The commercial console's CodeCommit pages only: the sign-in copy goes to `amazon.com` alone, so a
   * frame on the China or GovCloud console would only show code-server's login. Those keep the button.
   */
  it("injects the content script on commercial CodeCommit console pages only", () => {
    assert.deepStrictEqual(manifest.content_scripts, [
      {
        matches: [
          "https://*.console.aws.amazon.com/codesuite/codecommit/*"
        ],
        js: ["content.js"],
        css: ["content.css"]
      }
    ])
    assert.deepStrictEqual(manifest.host_permissions, [
      ...(manifest.content_scripts[0]?.matches ?? []),
      "http://127.0.0.1/*"
    ])
  })

  /** Firefox silently never matches a pattern with a port. */
  it("has no port in any match pattern", () => {
    const patterns = [...manifest.host_permissions, ...manifest.page_action.show_matches]
    assert.deepStrictEqual(
      patterns.filter((pattern) => /^[a-z]+:\/\/[^/]*:\d+/.test(pattern)),
      []
    )
  })

  /**
   * The address-bar button stays as the fallback when the in-page frame cannot load; `cookies` (with the
   * `127.0.0.1` host permission) lets the background script copy code-server's login into the console sites.
   */
  it("keeps the page action and asks only for activeTab and cookies", () => {
    assert.deepStrictEqual(manifest.permissions, ["activeTab", "cookies"])
    assert.isAbove(manifest.page_action.show_matches.length, 0)
  })
})
