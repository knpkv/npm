/**
 * Puts code-server in place of the CodeCommit console's "Changes" panel on a pull-request page.
 *
 * The console is a single-page app: it swaps tab panels and pull requests without reloading, so the content
 * script calls `syncMount` on every DOM change. Each call is idempotent: it finds the active "Changes" panel,
 * adds the code-server host to it once, and repoints the frame when the page moved to another pull request.
 *
 * Reads only `href` (the page URL) and the DOM: nothing of the console session, its storage or its endpoints.
 */
import { CODE_SERVER_ORIGIN, codeServerEntryUrl } from "./EntryUrl.js"

/** Class on the element this add-on adds to the panel. */
export const HOST_CLASS = "ccr-host"
/** Class on the panel while it shows VS Code; `content.css` then hides the console's own diff. */
export const SHOWING_VSCODE_CLASS = "ccr-showing-vscode"

const PULL_REQUEST_PATH = /^\/codesuite\/codecommit\/repositories\/([^/]+)\/pull-requests\/(\d+)(?:\/|$)/

/**
 * The pull request a console URL names, as `<repository>/<id>?region=<region>`, or `undefined` off a
 * pull-request page. Two URLs of the same PR on different tabs (`/details`, `/changes`) give the same key.
 */
export const pullRequestKey = (href: string): string | undefined => {
  const url = URL.parse(href)
  const match = url === null ? null : PULL_REQUEST_PATH.exec(url.pathname)
  if (url === null || match === null) return undefined
  return `${match[1]}/${match[2]}?region=${url.searchParams.get("region") ?? ""}`
}

/** The tab panel of the console's selected "Changes" tab, or `undefined` while another tab is shown. */
export const activeChangesPanel = (doc: Document): HTMLElement | undefined => {
  const tab = Array.from(doc.querySelectorAll<HTMLElement>("[role='tab']")).find(
    (candidate) => candidate.textContent.trim() === "Changes" && candidate.getAttribute("aria-selected") === "true"
  )
  if (tab === undefined) return undefined
  const controls = tab.getAttribute("aria-controls")
  const byControls = controls === null ? null : doc.getElementById(controls)
  if (byControls !== null) return byControls
  return (
    Array.from(doc.querySelectorAll<HTMLElement>("[role='tabpanel']")).find(
      (panel) => tab.id !== "" && panel.getAttribute("aria-labelledby") === tab.id
    ) ?? undefined
  )
}

/** How the frame gets its address: Firefox needs the page's own principal for the loopback grant. */
export type SetFrameSource = (frame: HTMLIFrameElement, url: string) => void

/**
 * The content script's one mutable cell: which view the panel shows. The toggle writes it, and every later
 * mount (another tab visit, another pull request) reads it, so the choice holds for the page's life.
 */
export interface ViewState {
  showVsCode: boolean
}

/** What `syncMount` did, for tests and the content script's log-free bookkeeping. */
export type MountResult =
  | { readonly _tag: "NotPullRequest" }
  | { readonly _tag: "ChangesNotShown" }
  | { readonly _tag: "Mounted"; readonly pullRequest: string }
  | { readonly _tag: "Repointed"; readonly pullRequest: string }
  | { readonly _tag: "Unchanged"; readonly pullRequest: string }

const toggleLabel = (showVsCode: boolean): string => (showVsCode ? "Show console viewer" : "Show VS Code")

const applyView = (panel: HTMLElement, host: HTMLElement, showVsCode: boolean): void => {
  panel.classList.toggle(SHOWING_VSCODE_CLASS, showVsCode)
  const button = host.querySelector("button")
  if (button !== null) button.textContent = toggleLabel(showVsCode)
}

const createHost = (input: {
  readonly doc: Document
  readonly panel: HTMLElement
  readonly state: ViewState
}): HTMLElement => {
  const { doc, panel, state } = input
  const host = doc.createElement("div")
  host.className = HOST_CLASS
  const button = doc.createElement("button")
  button.type = "button"
  button.className = "ccr-toggle"
  button.addEventListener("click", () => {
    state.showVsCode = !state.showVsCode
    applyView(panel, host, state.showVsCode)
  })
  const frame = doc.createElement("iframe")
  frame.className = "ccr-frame"
  frame.title = "Pull request in VS Code (code-server)"
  frame.setAttribute("allow", "clipboard-read; clipboard-write")
  host.append(button, frame)
  return host
}

/**
 * Make the page match the URL: VS Code in the active "Changes" panel of the pull request `href` names.
 * `state` is the content script's one mutable cell: the toggle writes it and every later mount reads it.
 */
export const syncMount = (input: {
  readonly doc: Document
  readonly href: string
  readonly state: ViewState
  readonly setFrameSource: SetFrameSource
}): MountResult => {
  const pullRequest = pullRequestKey(input.href)
  if (pullRequest === undefined) return { _tag: "NotPullRequest" }
  const panel = activeChangesPanel(input.doc)
  if (panel === undefined) return { _tag: "ChangesNotShown" }
  const existing = panel.querySelector<HTMLElement>(`:scope > .${HOST_CLASS}`)
  const host = existing ?? createHost({ doc: input.doc, panel, state: input.state })
  if (existing === null) panel.prepend(host)
  applyView(panel, host, input.state.showVsCode)
  if (host.dataset["pullRequest"] === pullRequest) return { _tag: "Unchanged", pullRequest }
  const frame = host.querySelector("iframe")
  if (frame !== null) {
    input.setFrameSource(frame, codeServerEntryUrl({ origin: CODE_SERVER_ORIGIN, consoleUrl: input.href }))
  }
  host.dataset["pullRequest"] = pullRequest
  return existing === null ? { _tag: "Mounted", pullRequest } : { _tag: "Repointed", pullRequest }
}
