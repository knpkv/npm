/**
 * The add-on's background script. Firefox shows the page action only on console pull-request pages
 * (`page_action.show_matches` in the manifest); a click opens that PR in code-server in a new tab next to it.
 *
 * `activeTab` is the only permission: the click grants it, which is what lets the listener read `tab.url`.
 */
import { CODE_SERVER_ORIGIN, codeServerEntryUrl } from "./EntryUrl.js"

/** The part of Firefox's `tabs.Tab` this script reads. */
interface Tab {
  readonly index: number
  readonly url?: string
}

/** The part of Firefox's `browser` namespace this script uses. */
interface Browser {
  readonly pageAction: {
    readonly onClicked: { readonly addListener: (listener: (tab: Tab) => void) => void }
  }
  readonly tabs: {
    readonly create: (properties: { readonly url: string; readonly index: number }) => Promise<Tab>
  }
}

declare const browser: Browser

browser.pageAction.onClicked.addListener((tab) => {
  if (tab.url === undefined) return
  void browser.tabs.create({
    url: codeServerEntryUrl({ origin: CODE_SERVER_ORIGIN, consoleUrl: tab.url }),
    index: tab.index + 1
  })
})
