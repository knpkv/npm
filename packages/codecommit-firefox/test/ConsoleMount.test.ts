// @vitest-environment happy-dom
import { assert, describe, it } from "@effect/vitest"
import { readFileSync } from "node:fs"

import {
  activeChangesPanel,
  HOST_CLASS,
  pullRequestKey,
  SHOWING_VSCODE_CLASS,
  syncMount,
  type ViewState
} from "../src/ConsoleMount.js"
import { CODE_SERVER_ORIGIN, codeServerEntryUrl } from "../src/EntryUrl.js"

const base = "https://eu-central-1.console.aws.amazon.com/codesuite/codecommit/repositories/example-repo/pull-requests"
const details = `${base}/42/details?region=eu-central-1`
const changes = `${base}/42/changes?region=eu-central-1`
const otherPullRequest = `${base}/43/changes?region=eu-central-1`

/** A console page shaped like the real one: a tab list and one rendered panel holding the console's diff. */
const consolePage = (selected: "Details" | "Changes", link: "controls" | "labelledby" = "controls"): Document => {
  document.body.innerHTML = ""
  const tabs = ["Details", "Activity", "Changes"].map((name) => {
    const tab = document.createElement("button")
    tab.setAttribute("role", "tab")
    tab.id = `tab-${name}`
    tab.textContent = ` ${name} `
    tab.setAttribute("aria-selected", String(name === selected))
    if (link === "controls") tab.setAttribute("aria-controls", `panel-${name}`)
    return tab
  })
  const panel = document.createElement("div")
  panel.setAttribute("role", "tabpanel")
  panel.id = `panel-${selected}`
  if (link === "labelledby") panel.setAttribute("aria-labelledby", `tab-${selected}`)
  const consoleDiff = document.createElement("div")
  consoleDiff.className = "console-diff"
  panel.append(consoleDiff)
  document.body.append(...tabs, panel)
  return document
}

/** Records every address the frame is pointed at, as the content script's Xray setter would set it. */
const recorder = () => {
  const sources: Array<string> = []
  return {
    sources,
    setFrameSource: (frame: HTMLIFrameElement, url: string) => {
      sources.push(url)
      frame.setAttribute("src", url)
    }
  }
}

const hostIn = (doc: Document) => doc.querySelector<HTMLElement>(`.${HOST_CLASS}`)

describe("pullRequestKey", () => {
  /** Switching console tabs changes the path but must not reload the frame. */
  it("gives one key for the same pull request on any tab", () => {
    assert.strictEqual(pullRequestKey(details), "example-repo/42?region=eu-central-1")
    assert.strictEqual(pullRequestKey(changes), pullRequestKey(details))
  })

  it("has no key off a pull-request page", () => {
    assert.isUndefined(
      pullRequestKey("https://eu-central-1.console.aws.amazon.com/codesuite/codecommit/repositories/example-repo")
    )
    assert.isUndefined(pullRequestKey("not a url"))
  })
})

describe("activeChangesPanel", () => {
  /** Cloudscape-style tabs can name their panel either way round. */
  it("finds the panel by aria-labelledby when the tab has no aria-controls", () => {
    const doc = consolePage("Changes", "labelledby")
    assert.strictEqual(activeChangesPanel(doc)?.id, "panel-Changes")
  })
})

describe("syncMount", () => {
  /** The first proof row: the console's diff is replaced by code-server on the PR's entry address. */
  it("puts code-server in place of the selected Changes panel", () => {
    const doc = consolePage("Changes")
    const frames = recorder()
    const result = syncMount({ doc, href: changes, state: { showVsCode: true }, ...frames })

    assert.deepStrictEqual(result, { _tag: "Mounted", pullRequest: "example-repo/42?region=eu-central-1" })
    assert.deepStrictEqual(frames.sources, [codeServerEntryUrl({ origin: CODE_SERVER_ORIGIN, consoleUrl: changes })])
    const panel = doc.getElementById("panel-Changes")
    assert.isTrue(panel?.classList.contains(SHOWING_VSCODE_CLASS))
    assert.strictEqual(panel?.firstElementChild?.className, HOST_CLASS)
    assert.strictEqual(hostIn(doc)?.querySelector("iframe")?.getAttribute("allow"), "clipboard-read; clipboard-write")
    assert.strictEqual(hostIn(doc)?.querySelector("button")?.textContent, "Show console viewer")
  })

  it("leaves other tabs alone", () => {
    const doc = consolePage("Details")
    const frames = recorder()
    assert.deepStrictEqual(syncMount({ doc, href: details, state: { showVsCode: true }, ...frames }), {
      _tag: "ChangesNotShown"
    })
    assert.isNull(hostIn(doc))
    assert.deepStrictEqual(frames.sources, [])
  })

  /** The observer calls it on every DOM change; the frame must not reload each time. */
  it("does nothing on a repeat call for the same pull request", () => {
    const doc = consolePage("Changes")
    const frames = recorder()
    const state: ViewState = { showVsCode: true }
    syncMount({ doc, href: changes, state, ...frames })
    assert.strictEqual(syncMount({ doc, href: changes, state, ...frames })._tag, "Unchanged")
    assert.strictEqual(frames.sources.length, 1)
    assert.strictEqual(doc.querySelectorAll(`.${HOST_CLASS}`).length, 1)
  })

  /** The console moves between pull requests without a reload. */
  it("repoints the frame when the page moves to another pull request", () => {
    const doc = consolePage("Changes")
    const frames = recorder()
    const state: ViewState = { showVsCode: true }
    syncMount({ doc, href: changes, state, ...frames })
    assert.deepStrictEqual(syncMount({ doc, href: otherPullRequest, state, ...frames }), {
      _tag: "Repointed",
      pullRequest: "example-repo/43?region=eu-central-1"
    })
    assert.strictEqual(
      frames.sources[1],
      codeServerEntryUrl({ origin: CODE_SERVER_ORIGIN, consoleUrl: otherPullRequest })
    )
  })

  /** The toggle brings the console's own viewer back, and the choice survives the panel re-rendering. */
  it("toggles between VS Code and the console viewer and keeps the choice", () => {
    const doc = consolePage("Changes")
    const frames = recorder()
    const state: ViewState = { showVsCode: true }
    syncMount({ doc, href: changes, state, ...frames })
    hostIn(doc)?.querySelector("button")?.click()

    assert.isFalse(state.showVsCode)
    assert.isFalse(doc.getElementById("panel-Changes")?.classList.contains(SHOWING_VSCODE_CLASS))
    assert.strictEqual(hostIn(doc)?.querySelector("button")?.textContent, "Show VS Code")

    const rerendered = consolePage("Changes")
    assert.strictEqual(syncMount({ doc: rerendered, href: changes, state, ...frames })._tag, "Mounted")
    assert.isFalse(rerendered.getElementById("panel-Changes")?.classList.contains(SHOWING_VSCODE_CLASS))
  })
})

describe("page access", () => {
  const source = ["src/ConsoleMount.ts", "src/content.ts"]
    .map((file) => readFileSync(`${import.meta.dirname}/../${file}`, "utf8"))
    .join("\n")

  /** The content script reads the page URL and the DOM only: never the console's session or endpoints. */
  it.each([
    "cookie",
    "localStorage",
    "sessionStorage",
    "fetch(",
    "XMLHttpRequest",
    "WebSocket",
    "sendMessage",
    "indexedDB"
  ])(
    "never touches %s",
    (api) => {
      assert.notInclude(source, api)
    }
  )
})
