# CodeCommit PR review in code-server — plan

Status: approved by Andrey 2026-12-17 (GO with answers, see Decisions). Branch `feat/codecommit-vscode-review`.

## Problem

CodeCommit's console PR review is awful. Wanted: open a PR from the console page straight into
VS Code (code-server), with a real checkout, read the diff there, post inline comments and
approve/revoke on CodeCommit with the AWS SSO profile. No stored keys.

## Decisions (2026-12-17)

1. code-server on a fixed loopback port, one fixed empty workspace; each PR's clone opens as its folder.
2. Firefox add-on is AMO-unlisted signed, so it runs in normal Firefox. AMO API keys come via chef
   (Andrey puts them in Bruno secrets). Never printed.
3. Local checkout from day one: clone per PR at the PR head so go-to-definition works. Git auth via
   the SSO profile (`aws codecommit credential-helper`), no stored keys. Diff and comments still anchor
   to the PR's merge base and source tip.
4. Approve / revoke in v1, same exact-revision preflight as comments. Tests use codecommit-mock; a live
   approval only on a PR Andrey names, after asking chef.
5. Profile probe candidates: enabled accounts in `~/.codecommit/config.json`.

## Shape

```
Firefox console PR page ──(page-action click)──▶ code-server 127.0.0.1:<port>/?folder=<empty ws>
                                                   &payload=[["openFile","codecommit-pr:/open?url=…"]]
                                                     └─ extension "CodeCommit Review"
                                                          ├─ resolve profile (account probe)
                                                          ├─ clone / update PR checkout → open as folder
                                                          ├─ diff: merge base ↔ source tip (local git)
                                                          ├─ comments: CommentController ⇄ CodeCommit
                                                          └─ approve / revoke
                                                               (codecommit-core ReadClient / ReviewClient,
                                                                SDK creds from ~/.aws SSO cache)
```

code-server runs natively on the host, so the extension host reads `~/.aws` like the TUI does.
No codecommit-web server, no Docker, no bridge.

## Packages

| Package                                      | Kind                                                                          | What                                                                                      |
| -------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `packages/codecommit-vscode` (new, private)  | VS Code extension, esbuild bundle → `.vsix`                                   | open-from-URL, clone, file tree, diff, comments, approve/revoke, sign-in prompt           |
| `packages/codecommit-firefox` (new, private) | Firefox MV3 WebExtension, `web-ext build` / `web-ext sign --channel=unlisted` | page action on console PR URLs, opens code-server                                         |
| `packages/codecommit-core` (edit, minor)     | reuse + additions                                                             | `resolvePullRequestAccount`; `ProfileGitCheckout` extracted from `SandboxService`'s clone |

### Reused from codecommit-core (no copies)

- `CodeCommitPullRequestUrl` / locator in `Domain.ts`: parses region, repo, PR id from a console URL.
- `ConfigService` accounts (`profile`, `regions`, enabled) — the probe candidate set.
- `CodeCommitReadClient`: `getPullRequest`, `streamChangedFiles`, `getRepositoryIdentity`.
- `CodeCommitReviewClient`: `comment` (optional `CodeCommitReviewLocation`), `reply-comment`,
  `update-comment`, `approve`, `revoke-approval`, all with its exact-head preflight (`revisionId`,
  source/destination commit) and idempotent `clientRequestToken`.
- `AwsClient.getCommentsForPullRequest` → `PRCommentLocation` threads.
- `SandboxService`'s profile-scoped `git clone` (credential helper + `ChildEnv.profileScopedEnv`):
  extracted into `ProfileGitCheckout`, `SandboxService` then calls it (behaviour unchanged, its tests
  stay green).
- AWS credential + throttle error types (`AwsCredentialError` drives the "sign in" prompt).

Phase 0 result: bundling `ReadClient`, `ReviewClient`, `ConfigService`, `Domain` with esbuild
(node, cjs) gives a 2.5 MB file with no libsql/native binding and loads under Node.

## code-server (Andrey's ~/nix, not written here)

Needs:

- `pkgs.code-server`, launchd agent, `--bind-addr 127.0.0.1:<port>` (loopback only, fixed port).
- `--auth password` with the hashed password in its `config.yaml` (0600). No `--auth none`:
  any local page could then drive a shell.
- `--user-data-dir` / `--extensions-dir` under `~/.local/share/code-server`.
- One fixed empty workspace folder (e.g. `~/.local/share/codecommit-review/empty`).
- Runs as Andrey with real `HOME` (reads `~/.aws`, `~/.codecommit/config.json`) and a `PATH`
  holding `aws` (SSO login + git credential helper) and `git`.
- Extension installed with `code-server --install-extension <path>.vsix` on activation.

## Firefox button → PR

1. Page action (address-bar icon), `page_action.show_matches` on
   `https://*.console.aws.amazon.com/codesuite/codecommit/repositories/*/pull-requests/*`
   (+ `.amazonaws.cn`, gov). No content script, no DOM injection, permissions: `activeTab` only.
2. Click → read `tab.url` → open
   `<origin>/?folder=<empty ws>&payload=[["openFile","codecommit-pr:/open?url=<console url>"]]`.
   Confirmed in VS Code source (`environmentService.filesToOpenOrCreate`): `openFile` accepts any
   non-http(s) scheme; the workbench activates the extension through `onFileSystem:codecommit-pr`.
   The extension's `FileSystemProvider` answers that URI with a small "Opening PR…" document and
   starts the open flow. Live check is the first proof row of phase 2.
   Code-server's `/callback` route only answers requests the workbench started, so it can't be used.
   Fallback either way: command "CodeCommit: Open PR from URL" (input box, prefilled from clipboard).
3. Options page: code-server origin and empty-workspace path.

### Console URL → profile

The console URL has region + repo + PR id, no account id (account lives in the console session).

`resolvePullRequestAccount(locator)` in codecommit-core:

1. Candidates = enabled accounts in `~/.codecommit/config.json` whose `regions` include the URL region.
2. For each, `getPullRequest(prId)` in parallel (bounded), keep those whose `repositoryName` matches.
3. Exactly one → use it. Several → quick pick (repo names can repeat across accounts).
   None → tagged `PullRequestAccountNotFound` listing probed profiles; credential failures
   reported separately (`ProfileSignInRequired`) so "not found" never hides "signed out".
4. Remember the last winner per `region/repo` in extension `globalState`; re-probe on 404.

## Checkout

- Path: `~/.codecommit/review/<accountId>/<region>/<repo>/pr-<id>` (owner-only `0700` parent).
- New: `ProfileGitCheckout.clone` — `git clone -b <sourceBranch>` over
  `https://git-codecommit.<region>.amazonaws.com/v1/repos/<repo>` with
  `credential.helper=!aws codecommit credential-helper $@`, `credential.UseHttpPath=true`, and the
  profile-scoped env. The helper is also written to the clone's local config pinned to the profile
  (`!aws --profile <p> codecommit credential-helper $@`; profile already a validated
  `AwsProfileName`), so later fetches from the code-server terminal use the same SSO profile.
- Existing clone: `git fetch origin <sourceBranch> <destinationBranch>`, then
  `git checkout --detach <sourceCommit>`. Dirty working tree → tagged `CheckoutDirty`, nothing touched;
  offer "open as is" or "discard" (discard only on explicit click).
- Head mismatch after fetch (local `HEAD` ≠ API `sourceCommit`) → tagged error, no silent fallback.
- PR metadata written to `<clone>/.git/codecommit-review.json`; then `vscode.openFolder(clone)`.
  In the reopened window the extension reads it and restores the PR view.

## Diff

- Changed files from `streamChangedFiles(mergeBase…sourceCommit)` (API, same anchors as comments).
- Content from the local clone: `git show <commit>:<path>` via a `TextDocumentContentProvider` on
  `codecommit-pr-blob:`; right side for the source tip uses the working-tree file when `HEAD` is
  `sourceCommit`, so go-to-definition and editing work in the diff.
- Tree view "Changed files"; click → `vscode.diff(before, after)`.
- Added: left empty. Deleted: right empty. Renames: both paths.

## Comments

| VS Code                                     | CodeCommit                                                                                          |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| comment on right (after) doc, line N        | `PostCommentForPullRequest` location `{filePath, filePosition: N, relativeFileVersion: AFTER}`      |
| comment on left (before) doc, line N        | same, `relativeFileVersion: BEFORE`                                                                 |
| file comment (no range)                     | CodeCommit has no native file target → file-anchored PR comment on line 1 of that side, labelled so |
| general PR comment (tree node "Discussion") | no `location`                                                                                       |
| reply in a thread                           | `PostCommentReply`, `inReplyTo` = thread root `commentId`                                           |
| edit own comment                            | `update-comment`                                                                                    |

- `beforeCommitId`/`afterCommitId` = merge base / source tip from the same `getPullRequest` read that
  built the diff; the `CodeCommitReviewTarget` carries `revisionId`, so a push after opening fails as
  `CodeCommitReviewConflictError` → "PR changed, reload" action, never a comment on a stale line.
- Load: `getCommentsForPullRequest` → threads on the matching side/line; comments whose
  `afterCommitId` ≠ current source tip are collapsed and marked "outdated".
- Every post sends a fresh `clientRequestToken`; retries reuse it.

## Approve / revoke

- PR view title actions "Approve" / "Revoke approval", shown by current approval state
  (`GetPullRequestApprovalStates` for the caller).
- `ReviewClient` `approve` / `revoke-approval` with the same `CodeCommitReviewTarget`; conflict →
  reload, no approval on a revision Andrey hasn't seen.
- Confirmation dialog naming repo, PR id and short source commit before sending.

## Auth

- SDK credentials from the profile only (ini/SSO chain already in codecommit-core).
  No keys in settings, no secrets in `globalState`.
- `AwsCredentialError` (API or git helper exit) → "Sign in to <profile>" → runs
  `aws sso login --profile <p>` in a VS Code terminal; Andrey completes it in his browser. The extension
  never reads or logs the token or the device URL.
- Child processes (git, aws) use `ChildEnv.profileScopedEnv` so ambient `AWS_*` can't outrank the profile.

## Proof

| Criterion                    | Check                                                                                                                                                                              |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| URL → coordinates            | vitest: console URL variants (activity/changes/details, cn, gov, bad host)                                                                                                         |
| URL → profile                | vitest with `codecommit-mock`: one match, two matches, none, one signed-out                                                                                                        |
| clone at PR head             | vitest against a local bare repo: fresh clone lands detached at `sourceCommit`; second open fetches and moves; dirty tree → `CheckoutDirty`, file untouched; head mismatch → error |
| clone uses profile, no keys  | vitest: git args/env carry the helper + `AWS_PROFILE`, ambient `AWS_ACCESS_KEY_ID` tombstoned; clone's `.git/config` has the profile-pinned helper and no credential               |
| SandboxService unchanged     | its existing tests green after the extraction                                                                                                                                      |
| range/side → location        | vitest: left/right/line mapping, reply, general comment                                                                                                                            |
| comment threads placed right | vitest: provider comments fixture → threads per side, outdated flag                                                                                                                |
| stale head refused           | vitest: revision changed → conflict error, no provider post (comment and approve)                                                                                                  |
| approve / revoke             | vitest with `codecommit-mock`: approve and revoke send the exact target; state toggles the action                                                                                  |
| extension builds             | `pnpm --filter @knpkv/codecommit-vscode package` → `.vsix`                                                                                                                         |
| Firefox add-on valid         | `web-ext lint` clean, `web-ext sign --channel=unlisted` returns a signed `.xpi`                                                                                                    |
| repo gate                    | `pnpm check:changed` output with `[pre-commit]` lines                                                                                                                              |
| openFile entry works         | screenshot: code-server opened by the payload URL shows "Opening PR…" and the extension log line                                                                                   |
| button opens PR              | screenshot: real console PR page → code-server with that PR's clone as folder and its file tree                                                                                    |
| go-to-definition             | screenshot: F12 on a symbol in the diff's right side jumps into the clone                                                                                                          |
| diff shown                   | screenshot: one file's before/after in code-server                                                                                                                                 |
| comment round-trip           | one inline comment posted from code-server; `aws codecommit get-comments-for-pull-request` output shows it with the same path/line/side                                            |
| live approve                 | only on a PR Andrey names, after chef OK: `get-pull-request-approval-states` before/after                                                                                          |

## Boundaries

- No changes to codecommit-web or the TUI. `SandboxService` only gets the clone extraction.
- No nix/launchd files (named above only).
- No merge from the extension.
- No AMO listing (unlisted signing only).
- Nothing under `~/dev/ockto`.

## Phases

0. Spike (done): core bundle without libsql; code-server entry path chosen from VS Code source.
1. codecommit-core: `resolvePullRequestAccount`, `ProfileGitCheckout` (+ SandboxService uses it), tests, changeset (minor).
2. Extension: scaffold + `.vsix` build, openFile entry (live check), open-from-URL, clone, file tree, diff.
3. Extension: comments read/post/reply/edit, approve/revoke, sign-in prompt.
4. Firefox page action, `web-ext lint`, unlisted signing (AMO keys via chef).
5. Live proof on a real PR (approve only on a PR Andrey names), docs: package READMEs with IAM actions
   (`GetPullRequest`, `GetDifferences`, `GetBlob`, `GetCommentsForPullRequest`, `PostCommentForPullRequest`,
   `PostCommentReply`, `UpdateComment`, `GetPullRequestApprovalStates`, `UpdatePullRequestApprovalState`,
   `GitPull`), decision record.

## Alternatives considered

- Improve codecommit-web's diff/review page instead: no code-server, reuses its diff + comment
  routes; but it stays a custom diff viewer, which is what Andrey dislikes.
- Reuse the Docker `SandboxService` (it already runs code-server per PR): real checkout, but the
  container deliberately has no AWS credentials, so comments need a host bridge. More moving parts.
