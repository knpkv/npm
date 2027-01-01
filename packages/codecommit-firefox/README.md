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
channel: Mozilla signs it, but it gets no public listing page, and only the add-on's AMO authors can
download the file.

1. Bump `version` in `manifest.json`. AMO signs a version number once, so every new build needs a
   new one.
2. Build and lint (see [Build](#build)).
3. Archive the sources. `background.js` is an esbuild bundle, so
   [AMO requires the sources](https://extensionworkshop.com/documentation/publish/source-code-submission/)
   that rebuild it. From the repository root, at the commit you built:

   ```bash
   OUT="$HOME/codecommit-review-signed"
   mkdir -p "$OUT"
   git archive --format=zip -o "$OUT/source.zip" HEAD packages/codecommit-firefox browser-target.ts \
     tsconfig.base.jsonc package.json pnpm-lock.yaml pnpm-workspace.yaml patches
   ```

   A reviewer unzips it and runs
   `pnpm install --frozen-lockfile --ignore-scripts --filter @knpkv/codecommit-firefox` and then
   `pnpm --filter @knpkv/codecommit-firefox build`, which writes the same
   `packages/codecommit-firefox/dist/ext/background.js`.

4. Create an API key at <https://addons.mozilla.org/developers/addon/api/key/>. Sign in a subshell:
   it reads both values without echoing them, so they stay out of your shell history and the command
   line, and they are gone when it exits:

   ```bash
   (
     read -rs WEB_EXT_API_KEY && read -rs WEB_EXT_API_SECRET && export WEB_EXT_API_KEY WEB_EXT_API_SECRET
     pnpm dlx web-ext@8 sign --channel=unlisted --source-dir packages/codecommit-firefox/dist/ext \
       --upload-source-code "$OUT/source.zip" --artifacts-dir "$OUT"
   )
   ```

   It uploads the build and its sources, waits for Mozilla's automatic review, and writes the signed
   `.xpi` to `$OUT`.
   If it times out while waiting, download the signed file from the add-on's page in the Developer
   Hub. The add-on id stays `codecommit-review@knpkv.dev`, so Firefox treats the new file as an update.

5. Copy the file to a folder you keep, as `codecommit-review-VERSION.xpi`.

Check the result before installing it. Its certificate names the add-on id and Mozilla's AMO
signing service:

```bash
VERSION=0.1.0
unzip -p "codecommit-review-$VERSION.xpi" META-INF/mozilla.rsa | openssl pkcs7 -inform DER -print_certs -noout
```

## Install

Either install the signed `.xpi` by hand:

1. Open `about:addons`, then the gear menu → **Install Add-on From File…**, and pick the `.xpi`.
2. Firefox keeps it across restarts. It never updates on its own: the manifest has no `update_url`,
   and AMO serves no updates for unlisted add-ons. Install a newer signed file the same way.

Or let Firefox's enterprise policy install it, which keeps it in every profile and hides **Remove**.
The policy is `ExtensionSettings`
([Mozilla's reference](https://firefox-admin-docs.mozilla.org/reference/policies/extensionsettings/)).
Where it goes depends on the platform:

- Linux and Windows: a `policies.json` file, in `/etc/firefox/policies/` on Linux or in a
  `distribution` folder next to the Firefox executable on Windows. A Flatpak build of Firefox
  doesn't read the host's `/etc/firefox/policies/`; Mozilla's policy docs give its path. The file:

  ```json
  {
    "policies": {
      "ExtensionSettings": {
        "codecommit-review@knpkv.dev": {
          "installation_mode": "force_installed",
          "install_url": "file:///path/to/codecommit-review-VERSION.xpi"
        }
      }
    }
  }
  ```

- macOS: the `org.mozilla.firefox` preference domain, through a configuration profile or, on an
  unmanaged Mac, `/Library/Preferences/org.mozilla.firefox`. Do not put `policies.json` inside
  Firefox.app: that breaks the app's code signature. Set `EnterprisePoliciesEnabled` to true and
  `ExtensionSettings` to the same keys as a dictionary:

  ```bash
  sudo defaults write /Library/Preferences/org.mozilla.firefox EnterprisePoliciesEnabled -bool true
  sudo defaults write /Library/Preferences/org.mozilla.firefox ExtensionSettings \
    '<dict><key>codecommit-review@knpkv.dev</key><dict>
       <key>installation_mode</key><string>force_installed</string>
       <key>install_url</key><string>file:///path/to/codecommit-review-VERSION.xpi</string>
     </dict></dict>'
  ```

  This replaces the whole `ExtensionSettings` value. If it already holds other add-ons
  (`defaults read /Library/Preferences/org.mozilla.firefox ExtensionSettings`), write them back in
  the same dictionary.

Restart Firefox. It reads the policy only at start; `about:policies` shows what it read. A local file
needs a `file:///` URL, and Firefox re-installs whenever the file at that path changes. A new version:
copy the new `.xpi` next to the old one, point `install_url` at it, restart Firefox.

For development, an unsigned build loads until Firefox restarts: `about:debugging#/runtime/this-firefox`
→ **Load Temporary Add-on…** → `packages/codecommit-firefox/dist/ext/manifest.json`.

## Use

Open a pull request in the CodeCommit console and click the button in the address bar. A new tab
opens code-server, and the `codecommit-vscode` extension asks before it clones.

## Remove

- Installed by hand: `about:addons` → the add-on's menu → **Remove**.
- Installed by policy, in this order:
  1. Set its `installation_mode` to `"blocked"` and restart Firefox. Mozilla's docs: `blocked`
     "removes it from the device if already installed". Firefox removes it from a profile when that
     profile starts, so keep the block until every profile that had the add-on has started once.
  2. Check that `about:addons` no longer lists it, in each of those profiles.
  3. Then delete the entry and restart Firefox again.
