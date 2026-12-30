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

## Sign

Release Firefox installs only add-ons Mozilla has signed. The add-on is signed on AMO's unlisted
channel: Mozilla signs it, but it gets no public listing page, and only the AMO account that signed
it can download the file.

1. Bump `version` in `manifest.json`. AMO signs a version number once, so every new build needs a
   new one.
2. Build and lint (see [Build](#build)).
3. Create an API key on AMO (Developer Hub → Manage API Keys). `web-ext` reads it from the
   environment, which keeps it out of the process list:

   ```bash
   export WEB_EXT_API_KEY=… WEB_EXT_API_SECRET=…
   pnpm dlx web-ext@8 sign --channel=unlisted \
     --source-dir packages/codecommit-firefox/dist/ext --artifacts-dir <out>
   ```

   It uploads the build, waits for Mozilla's automatic review, and writes `<out>/…-<version>.xpi`.
   The add-on id stays `codecommit-review@knpkv.dev`, so Firefox treats the new file as an update.

Check the result before installing it: `unzip -l` lists `META-INF/mozilla.rsa`, and its certificate
(`openssl pkcs7 -inform DER -in META-INF/mozilla.rsa -print_certs -noout`) names the add-on id and
Mozilla's AMO signing service.

## Install

Either install the signed `.xpi` by hand:

1. Open `about:addons`, then the gear menu → **Install Add-on From File…**, and pick the `.xpi`.
2. Firefox keeps it across restarts and updates it when you install a newer signed file the same way.

Or let Firefox's enterprise policy install it, which keeps it in every profile and hides **Remove**.
Add this to the `ExtensionSettings` policy (`policies.json`, or `/Library/Preferences/org.mozilla.firefox`
on macOS) and restart Firefox:

```json
{
  "ExtensionSettings": {
    "codecommit-review@knpkv.dev": {
      "installation_mode": "force_installed",
      "install_url": "file:///<absolute path>/codecommit-review-<version>.xpi"
    }
  }
}
```

A local file needs a `file:///` URL. Firefox reads the policy at start, and re-installs when the file
at that path changes. A new version: put the new `.xpi` in place, point `install_url` at it, restart
Firefox. `about:policies` shows what Firefox read.

For development, an unsigned build loads until Firefox restarts: `about:debugging#/runtime/this-firefox`
→ **Load Temporary Add-on…** → `packages/codecommit-firefox/dist/ext/manifest.json`.

## Use

Open a pull request in the CodeCommit console and click the button in the address bar. A new tab
opens code-server, and the `codecommit-vscode` extension asks before it clones.

## Remove

- Installed by hand: `about:addons` → the add-on's menu → **Remove**.
- Installed by policy: set its `installation_mode` to `"blocked"` and restart Firefox, which removes
  it (Mozilla's ExtensionSettings docs: `blocked` "removes it from the device if already installed").
  Then delete the entry.
