/**
 * The add-on's background script.
 *
 * - Firefox shows the page action only on console pull-request pages (`page_action.show_matches` in the
 *   manifest); a click opens that PR in code-server in a new tab next to it. `activeTab` is what lets the
 *   listener read `tab.url`.
 * - It mirrors code-server's login cookie into the console sites' cookie jars (`SessionBridge`), at
 *   start and on every sign-in or sign-out, so the frame the content script adds is signed in.
 */
import { CODE_SERVER_ORIGIN, codeServerEntryUrl } from "./EntryUrl.js"
import {
  type BridgeStep,
  bridgeSteps,
  type Cookie,
  type CookieChange,
  type RemoveCookie,
  type SetCookie,
  SIGN_IN_QUERY
} from "./SessionBridge.js"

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
  readonly cookies: {
    readonly getAll: (
      details: { readonly url: string; readonly name: string; readonly storeId: string }
    ) => Promise<ReadonlyArray<Cookie>>
    readonly getAllCookieStores: () => Promise<ReadonlyArray<{ readonly id: string }>>
    readonly set: (details: SetCookie) => Promise<Cookie | null>
    readonly remove: (details: RemoveCookie) => Promise<Cookie | null>
    readonly onChanged: { readonly addListener: (listener: (change: CookieChange) => void) => void }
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

/** Applies one step. A refused write leaves the frame on code-server's login page, which says what to do. */
const apply = (step: BridgeStep): Promise<Cookie | null> =>
  step._tag === "Set" ? browser.cookies.set(step.details) : browser.cookies.remove(step.details)

const mirror = (change: CookieChange): void => {
  for (const step of bridgeSteps(change)) void apply(step).catch(() => null)
}

browser.cookies.onChanged.addListener(mirror)

// At start, mirror the sign-ins already in every store: the default one, containers, private windows.
void browser.cookies
  .getAllCookieStores()
  .then((stores) => Promise.all(stores.map((store) => browser.cookies.getAll({ ...SIGN_IN_QUERY, storeId: store.id }))))
  .then((perStore) => perStore.flat().forEach((cookie) => mirror({ removed: false, cause: "explicit", cookie })))
  .catch(() => null)
