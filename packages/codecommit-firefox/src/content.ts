/**
 * Content script on console pull-request pages: keeps code-server in place of the "Changes" panel while the
 * single-page console swaps tabs and pull requests. All page logic is in `ConsoleMount`; this file only wires
 * it to the live page and a MutationObserver.
 *
 * The frame address is set through `wrappedJSObject`, so Firefox loads it as the console page's own request.
 * Firefox's local network access check lets a page reach code-server on 127.0.0.1 only when the page's host
 * is in `network.lna.skip-domains`; a request made with the add-on's principal is never matched and the frame
 * stays blank. See the README for the one-time pref.
 */
import { type SetFrameSource, syncMount, type ViewState } from "./ConsoleMount.js"

/** Firefox's Xray view of a page element: `wrappedJSObject` is the page's own object. */
interface XrayFrame {
  readonly wrappedJSObject: Pick<HTMLIFrameElement, "setAttribute">
}

const hasXray = (frame: HTMLIFrameElement): frame is HTMLIFrameElement & XrayFrame => "wrappedJSObject" in frame

const setFrameSource: SetFrameSource = (frame, url) => {
  if (hasXray(frame)) frame.wrappedJSObject.setAttribute("src", url)
  else frame.setAttribute("src", url)
}

const state: ViewState = { showVsCode: true }

let scheduled = false
const sync = () => {
  scheduled = false
  syncMount({ doc: document, href: location.href, state, setFrameSource })
}

new MutationObserver(() => {
  if (scheduled) return
  scheduled = true
  requestAnimationFrame(sync)
}).observe(document.documentElement, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ["aria-selected"]
})
sync()
