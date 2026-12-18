import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"

import { CODE_SERVER_ORIGIN, codeServerEntryUrl, entryFile } from "../src/EntryUrl.js"

const consoleUrl =
  "https://eu-central-1.console.aws.amazon.com/codesuite/codecommit/repositories/example-repo/pull-requests/42/details?region=eu-central-1"

/** code-server's `payload` parameter as this add-on writes it: one openFile action. */
const Payload = Schema.fromJsonString(Schema.Tuple([Schema.Tuple([Schema.Literal("openFile"), Schema.String])]))

/** What the extension reads back: the `url` query of the openFile entry inside the `payload` parameter. */
const consoleUrlIn = (address: string) => {
  const [[, file]] = Schema.decodeUnknownSync(Payload)(new URL(address).searchParams.get("payload"))
  const entry = new URL(file)
  return { protocol: entry.protocol, url: new URLSearchParams(entry.search).get("url") }
}

describe("codeServerEntryUrl", () => {
  /** The address the live proof opened code-server with: empty window plus one openFile payload. */
  it("opens an empty code-server window with the PR's openFile entry", () => {
    assert.strictEqual(
      codeServerEntryUrl({ origin: CODE_SERVER_ORIGIN, consoleUrl }),
      "http://127.0.0.1:8080/?ew=true&payload=%5B%5B%22openFile%22%2C%22codecommit-pr%3A%2Fopen%3Furl%3D" +
        "https%253A%252F%252Feu-central-1.console.aws.amazon.com%252Fcodesuite%252Fcodecommit%252Frepositories" +
        "%252Fexample-repo%252Fpull-requests%252F42%252Fdetails%253Fregion%253Deu-central-1%22%5D%5D"
    )
  })

  /** A console URL with its own `&` must reach the extension whole, not split into entry parameters. */
  it("round-trips a console URL with its own query parameters", () => {
    const withTab = `${consoleUrl}&tab=changes`
    assert.deepStrictEqual(consoleUrlIn(codeServerEntryUrl({ origin: CODE_SERVER_ORIGIN, consoleUrl: withTab })), {
      protocol: "codecommit-pr:",
      url: withTab
    })
  })

  it("names the entry file the extension's file system answers", () => {
    assert.isTrue(entryFile(consoleUrl).startsWith("codecommit-pr:/open?url="))
  })
})
