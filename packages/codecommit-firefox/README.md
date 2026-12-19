# @knpkv/codecommit-firefox

A Firefox button that opens the CodeCommit pull request on the current console page in code-server,
where the `@knpkv/codecommit-vscode` extension clones it and shows its changed files and diffs.
Private package.

## What it does

- The button sits in the address bar, and only on console pull-request pages
  (`https://*.console.aws.amazon.com/codesuite/codecommit/repositories/*/pull-requests/*`, plus the
  China and GovCloud consoles).
- A click opens `http://127.0.0.1:7431/?ew=true&payload=[["openFile","codecommit-pr:/open?url=<page url>"]]`
  in a new tab: an empty code-server window that hands the page URL to the extension. The extension
  asks before it clones.
- Its one permission is `activeTab`: the click lets it read the page's URL. No content script, and it
  reads nothing from the page.

## Requirements

- code-server listening on `127.0.0.1:7431`, with the `codecommit-vscode` extension installed (see
  that package's README).

## Why a new tab, not a frame in the console page

Firefox offers no narrow way to frame code-server inside the console page:

- Set by the page (`wrappedJSObject`), the frame obeys the console's CSP, whose `frame-src` does not
  list `127.0.0.1`.
- Set by the add-on (Xray), the load's triggering principal is an expanded principal. It has no host,
  so `network.lna.skip-domains` never matches it, and site permissions cannot be stored on it. Local
  Network Access then blocks the load.
- The only skip left matches the target host, `127.0.0.1`, for every site and port. That is too wide.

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
3. Open a pull request in the CodeCommit console and click the button in the address bar.

A signed build that stays installed needs AMO unlisted signing (`web-ext sign --channel=unlisted`).
