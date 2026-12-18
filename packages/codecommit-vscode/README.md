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
  or delete the folder, to get back to the PR head.

- **Approve or revoke at the reviewed head.** The ✓ and ✕ buttons on the _Changed files_ view
  (or `CodeCommit: Approve PR` / `CodeCommit: Revoke PR approval`) ask first, then approve the PR
  revision at the commit the checkout was cloned at. If the author pushed since, CodeCommit is not
  asked and you are told to open the PR again. A destination branch that moved does not block it.
  Before asking, git must report the checkout at that commit with no tracked file changed: you
  approve what you read, not an edited or moved working tree.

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

Keep workspace trust on. The checkout is the PR author's code: when code-server asks whether you
trust its authors, answer no. Restricted Mode then ignores the PR's `.vscode` tasks, settings and
workspace extensions. Trusting the checkout lets anyone who can push to the PR branch run code as
you, with your AWS session.

Restricted Mode also turns off:

- go-to-definition and the TypeScript language server, whose extension does not run in untrusted
  workspaces;
- the built-in Git extension, so Source Control shows no repository;
- GitLens blame and history, which read the repository through that Git extension.

The _Changed files_ view, the diffs and approve/revoke still work.

Keep code-server's password login (`auth: password` in `~/.config/code-server/config.yaml`, the
default). Never `--auth none`: any page that reaches `127.0.0.1:7431` would get a shell.

## GitLens (optional)

Install it from Open VSX, publisher `eamodio`, at the version the VS Code Marketplace lists as
latest stable. Open VSX's own "latest" can be a pre-release:

```bash
code-server --install-extension eamodio.gitlens@19.8.0
```

Turn its telemetry off in code-server's user `settings.json`:

```json
{
  "gitlens.telemetry.enabled": false,
  "telemetry.telemetryLevel": "off"
}
```

GitLens declares `untrustedWorkspaces: limited`. In a review checkout left in Restricted Mode, blame
and history are off (see above).

The bundle step fails if any libsql code gets into `dist/extension.cjs`. The extension imports
`@knpkv/codecommit-core` only by subpath, never through its index.
