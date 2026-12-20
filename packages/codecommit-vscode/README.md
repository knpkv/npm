# @knpkv/codecommit-vscode

Review AWS CodeCommit pull requests in VS Code or code-server, signed in with your AWS SSO profile.
Private package, shipped as a `.vsix`.

## What it does

- **Open a PR from its console URL.** Run `CodeCommit: Open PR from URL`, or open
  `codecommit-pr:/open?url=<console PR url>` (code-server:
  `?folder=<empty workspace>&payload=[["openFile","codecommit-pr:/open?url=…"]]`). The extension
  finds which enabled account in `~/.codecommit/config.json` holds the PR. When more than one does,
  it asks you to pick.
- **Ask before any AWS call.** A link can come from anywhere, so every open first shows the
  repository, PR and region the link names, and nothing reads AWS until you confirm. The button says
  _Open_ when a clone of that PR is already on disk, _Clone and open_ otherwise. If the clone on disk
  turns out to belong to another account than the one holding the PR, you are asked again before
  cloning.
- **Clone the PR at its head.** One checkout per PR under
  `~/.codecommit/review/<account>/<region>/<repository>/pr-<id>`. The window then reopens on that
  folder. A checkout with local changes is left alone, and you are told why.
  While a window clones, it holds a `pr-<id>.lock` directory next to the checkout, so a second window
  opening the same PR waits for it (up to two minutes). If a crash leaves the lock behind, the error
  names it: remove it and open again.
- **Diffs read only from the open checkout.** The base side of a diff is read from the folder the
  window has open, at the merge base recorded when it was cloned. A diff link cannot point at another
  folder or commit.
- **Show what changed.** The _Changed files_ view in Source Control lists the PR's files, sorted
  by path, and comes up by itself when the window opens on a checkout. Clicking a file opens a diff
  of the merge base against the PR head.
- **The diff's right side is the checkout's own file.** In a trusted window that keeps
  go-to-definition and the language server working in the diff, but it is editable: _Revert Block_ or typing changes the checkout.
  A checkout with local changes is left alone on the next open, so run `git checkout -- .` in it,
  or delete the folder, to get back to the PR head. A symlink or submodule is the exception: its
  right side is the read-only blob git stores, so the diff never follows a link out of the checkout.

- **Approve or revoke at the reviewed head.** The ✓ and ✕ buttons on the _Changed files_ view
  (or `CodeCommit: Approve PR` / `CodeCommit: Revoke PR approval`) ask first, then approve the PR
  revision at the commit the checkout was cloned at. If the author pushed since, CodeCommit is not
  asked and you are told to open the PR again. A destination branch that moved does not block it.
  Before asking, git must report the checkout at that commit with no tracked file changed: you
  approve what you read, not an edited or moved working tree. If another open moves the checkout
  to a newer head while the window is open, the list shows it with a warning, but approve stays
  pinned to the head you reviewed: the next approve is refused, and the one after it approves the
  new head.

Comments come in a later phase.

## Requirements

- `git` and the AWS CLI v2 on `PATH`. Git fetches with `aws codecommit credential-helper`
  under your profile, so no keys are stored.
- A signed-in SSO session for every enabled profile you want searched. A profile that needs a
  sign-in is named in the error, with the `aws sso login --profile …` command to run.

IAM actions used:

| Action                                      | Why                                          |
| ------------------------------------------- | -------------------------------------------- |
| `sts:GetCallerIdentity`                     | Read each profile's account id               |
| `codecommit:GetPullRequest`                 | Find the PR and read its merge base and head |
| `codecommit:GetDifferences`                 | List the changed files                       |
| `codecommit:GitPull`                        | Clone and fetch the PR checkout              |
| `codecommit:UpdatePullRequestApprovalState` | Approve or revoke                            |

## Build

```bash
pnpm --filter "@knpkv/codecommit-vscode^..." build
pnpm --filter @knpkv/codecommit-vscode package   # dist/codecommit-vscode.vsix
code-server --install-extension packages/codecommit-vscode/dist/codecommit-vscode.vsix
```

## Run code-server

The Firefox extension (`@knpkv/codecommit-firefox`) expects code-server on `127.0.0.1:7431`:

```bash
code-server --bind-addr 127.0.0.1:7431
```

Keep workspace trust on: never start code-server with it turned off. Trust only the review root,
once per browser profile:

1. Run _Workspaces: Manage Workspace Trust_ from the command palette.
2. Under _Trusted Folders & Workspaces_, choose _Add Folder_ and pick `~/.codecommit/review`.

_Add Folder_ fails with "Opening Local Folders is Unsupported" in a window with no folder open, such
as the one the Firefox button lands on. Run these steps from inside an opened checkout instead, or
double-click the path of a row already in the list and type `~/.codecommit/review` over it.

Every PR checkout lives below that folder, so it opens trusted: go-to-definition, the TypeScript
language server, Source Control and GitLens blame work. Any other folder still asks. code-server
keeps the list in the browser's storage, not on the server, so a new browser profile starts with
none.

To undo it, open _Manage Workspace Trust_ again and choose _Remove_ on that row. Checkouts then open
in Restricted Mode: the _Changed files_ view, the diffs and approve/revoke still work, but
go-to-definition, Source Control and GitLens blame are off.

A trusted checkout is still the PR author's code. The settings below close the ways VS Code itself
and GitLens run it on their own. Put them in code-server's user `settings.json`
(`<user-data-dir>/User/settings.json`).

They do not cover other extensions. A linter, formatter, test explorer or language server that trusts
the workspace can load the PR's own config, plugins or binaries (an ESLint config, a Prettier plugin,
a Python interpreter path), and a PR's `.vscode/settings.json` can point those extensions at its own
files. Run code-server for reviews with its own `--extensions-dir` and `--user-data-dir`, holding
only this extension and GitLens, so no such extension is installed there.

| Setting                            | Value   | What it closes                                                              |
| ---------------------------------- | ------- | --------------------------------------------------------------------------- |
| `task.allowAutomaticTasks`         | `"off"` | `.vscode/tasks.json` tasks with `runOn: folderOpen` running on open         |
| `typescript.tsserver.pluginPaths`  | `[]`    | tsserver plugins loaded from paths the workspace names                      |
| `json.schemaDownload.enable`       | `false` | `$schema` URLs in the PR's JSON files fetched from the network              |
| `extensions.ignoreRecommendations` | `true`  | prompts to install the extensions in `.vscode/extensions.json`              |
| `npm.autoDetect`                   | `"off"` | `package.json` scripts offered as tasks                                     |
| `git.autofetch`                    | `false` | background fetches that run the repository's git config and credential help |
| `gitlens.telemetry.enabled`        | `false` | GitLens usage data                                                          |
| `telemetry.telemetryLevel`         | `"off"` | VS Code usage data                                                          |

```json
{
  "task.allowAutomaticTasks": "off",
  "typescript.tsserver.pluginPaths": [],
  "json.schemaDownload.enable": false,
  "extensions.ignoreRecommendations": true,
  "npm.autoDetect": "off",
  "git.autofetch": false,
  "gitlens.telemetry.enabled": false,
  "telemetry.telemetryLevel": "off"
}
```

Never accept a prompt to use the workspace's TypeScript version or a workspace node path. Either one
runs a binary from the PR's own `node_modules` or paths it names, as you, with your AWS session.

Keep code-server's password login (`auth: password` in `~/.config/code-server/config.yaml`, the
default). Never `--auth none`: any page that reaches `127.0.0.1:7431` would get a shell.

## GitLens (optional)

Install it from Open VSX, publisher `eamodio`, at the version the VS Code Marketplace lists as
latest stable. Open VSX's own "latest" can be a pre-release:

```bash
code-server --install-extension eamodio.gitlens@19.8.0
```

Its telemetry setting is in the table above.

When a PR opens, the extension also opens GitLens's _Search & Compare_ view on the merge base
against the PR head, through `gitlens.compareWith` with `{ repoPath, ref1: <head>, ref2: <merge base> }`.
GitLens lists the files of `ref2..ref1`, so the view shows the PR's own changes. Both commits are
checked in the clone first. Without GitLens, or with a commit missing, the compare is skipped and
logged in the _CodeCommit_ output; the PR still opens.

The compare and the first file's diff open when the open flow reopened the window on that checkout,
even if editors from an earlier visit come back with it, and on any checkout window that opens with
no editors. The compare opens first, then the diff, and _Changed files_ ends up focused. A compare
that takes longer than 5 seconds is logged and left behind, so the diff and the focus still come. A
reload with editors open leaves them as they were, and only focuses _Changed files_.

Each open points the clone's `origin/HEAD` at the PR's destination branch with
`git remote set-head origin <branch>`, so GitLens and a plain `git log origin/HEAD` compare against
the destination rather than the remote's default branch. If git refuses, `origin/HEAD` stays as it
was and the PR still opens; the _CodeCommit_ output says which.

GitLens declares `untrustedWorkspaces: limited`. In a checkout outside the trusted review root,
blame and history are off.

The bundle step fails if any libsql code gets into `dist/extension.cjs`. The extension imports
`@knpkv/codecommit-core` only by subpath, never through its index.
