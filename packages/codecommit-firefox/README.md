# @knpkv/codecommit-firefox

Opens a CodeCommit pull request in code-server right inside the AWS console page, where the
`@knpkv/codecommit-vscode` extension clones it and shows its changed files and diffs. Private package.

## What it does

- On a commercial console pull-request page
  (`https://*.console.aws.amazon.com/codesuite/codecommit/repositories/*/pull-requests/*`), when the
  **Changes** tab is open, a content script puts code-server in an iframe in place of the console's
  diff.
- The frame loads `http://127.0.0.1:7431/?ew=true&payload=[["openFile","codecommit-pr:/open?url=<page url>"]]`:
  an empty code-server window that hands the page URL to the extension. The extension asks before it
  clones.
- A **Show console viewer** / **Show VS Code** button above the frame switches between the two. The
  console is a single-page app, so the script watches the page and follows tab and PR changes.
- The address-bar button opens the same URL in a new tab. It is the fallback when the frame cannot
  load, and the only way in on the China and GovCloud consoles.
- The content script reads only the page URL and the DOM. It never touches the console's cookies,
  storage or endpoints, and sends nothing anywhere. A test checks its source for those APIs.

Permissions: `activeTab` for the button, host permissions plus the content script for the commercial
console's CodeCommit pages only, and `cookies` plus `http://127.0.0.1/*` for the sign-in below.
Firefox host permissions take no port, so that one covers every local port; the code reads only
`code-server-session` on `127.0.0.1` and ignores every other cookie. Firefox asks for
host permissions on install: allow them, or the frame stays on the login page.

## Signing in

Run code-server with its password login (`auth: password`, the default), not `--auth none`. Then:

1. Open `http://127.0.0.1:7431` in a normal tab and sign in once.
2. The add-on copies that login cookie into the `amazon.com` cookie jar (Firefox gives a framed site
   a separate jar per top-level site, and code-server's cookie is `SameSite=Lax`, so the frame cannot use
   or set it itself). Signing out removes the copies.

The copy is `httpOnly` on `127.0.0.1`: the console page cannot read it, and the frame's address holds no
secret. Firefox keys the jar by site, not host, so any `amazon.com` page that frames code-server sends
it too; the same limits as the console page apply.

| Setup                                       | Stops                                                            | Still open                                                                                                                                   |
| ------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `--auth none`                               | nothing; Local Network Access is the only gate                   | DNS rebinding, other browsers and local apps get a full shell                                                                                |
| Token in the frame URL                      | parties without the token                                        | the console page reads the frame's `src`; code-server has no URL token, so it needs a proxy                                                  |
| Password login + this cookie copy (shipped) | DNS rebinding, other browsers and apps, pages without the cookie | an `amazon.com` page can send blind credentialed requests; CORS blocks reading replies and code-server's origin check rejects its websockets |

## One-time Firefox setting

Firefox's Local Network Access blocks a public https page from framing `127.0.0.1`. Without this
setting the frame stays blank:

1. Open `about:config`.
2. Add a String pref `network.lna.skip-domains` with the value `*.console.aws.amazon.com`
   (comma-separate more hosts if needed).

It waives the check only for frames those console pages load. `network.lna.blocking` stays on. The
same pref can be set for every profile through Firefox's `Preferences` enterprise policy.

## Requirements

- code-server listening on `127.0.0.1:7431`, with the `codecommit-vscode` extension installed (see
  that package's README).
- Firefox 128 or newer.

## Build

```bash
pnpm --filter @knpkv/codecommit-firefox build   # dist/ext
pnpm --filter @knpkv/codecommit-firefox test
pnpm dlx web-ext@8 lint --source-dir packages/codecommit-firefox/dist/ext
```

## Install

Unsigned, for now: Firefox keeps it until it restarts.

1. Open `about:debugging#/runtime/this-firefox`.
2. **Load Temporary Add-on…** and pick `packages/codecommit-firefox/dist/ext/manifest.json`.
3. Open a pull request in the CodeCommit console and pick the **Changes** tab.

A signed build that stays installed needs AMO unlisted signing (`web-ext sign --channel=unlisted`).
