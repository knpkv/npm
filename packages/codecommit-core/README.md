# @knpkv/codecommit-core

Shared core library for CodeCommit tooling. Built with Effect-TS.

## Modules

### Domain

Schema.Class models with branded IDs (`PullRequestId`, `AwsProfileName`, `AwsRegion`, `RepositoryName`). Runtime validation at boundaries, serialization for SSE/persistence.

### AwsClient

AWS CodeCommit API wrapper. Each method uses `withAwsContext` — a combinator that handles credential acquisition, region injection, throttle retry, and timeout in one place:

```typescript
export const getPullRequest = (params: GetPullRequestParams) =>
  withAwsContext("getPullRequest", params.account, callGetPullRequest(params))
```

Methods: `getPullRequests`, `getPullRequest`, `createPullRequest`, `updatePullRequestTitle`, `updatePullRequestDescription`, `getCommentsForPullRequest`, `listBranches`, `getCallerIdentity`.

### ReadClient

The supported `@knpkv/codecommit-core/ReadClient.js` entry exposes a production read boundary for integrations. `CodeCommitReadProviderLive` performs real `@distilled.cloud/aws` calls, while `CodeCommitReadClient.layer` Schema-decodes the unknown responses into immutable pull request revisions, bounded changed-file pages, and repository-discovery pages. Repository discovery returns names and an opaque continuation token only; account identity and credential material remain behind the read boundary.

```typescript
import { ReadClient } from "@knpkv/codecommit-core"
import { Effect, Stream } from "effect"

declare const account: ReadClient.CodeCommitReadAccount
declare const baseCommit: string
declare const headCommit: string

const program = Effect.gen(function* () {
  const client = yield* ReadClient.CodeCommitReadClient
  return yield* client
    .streamChangedFiles({
      account,
      repositoryName: "payments-api",
      beforeCommitSpecifier: baseCommit,
      afterCommitSpecifier: headCommit
    })
    .pipe(Stream.runCollect)
})
```

The models preserve the exact pull request revision, base/head commits, merge base, old/new paths, blob IDs, modes, provider cursor, and requested provider page limit. `getRepositoryIdentity` decodes the repository name and owning AWS account used for authority revalidation. `getBlob` reads one immutable blob through the same injectable provider and Schema boundary, retains at most 1 MiB, and distinguishes the provider's file limit from the read client's exact observed byte limit. `getCommit` reads one commit's title (the first non-blank line of its message, or null) and commit time, for naming commits to people; its decode failures never log the committer's name or address. Streams and blob reads inherit Effect interruption, so cancellation stops an in-flight provider call. Provider authentication/API failures, missing objects, malformed responses, and blob size limits remain typed.

`classifyCodeCommitFile` derives conservative binary/generated facts from bounded bytes and stable path signals. Binary detection requires a NUL byte; generated detection recognizes an explicit `generated` path segment, `.generated.`, minified/source-map suffixes, and common lockfiles. It deliberately avoids broad directory guesses such as `dist` or `vendor`. General ReadClient commit-history queries remain a later I01 slice; the ReviewClient uses a bounded internal comment read only for reconciliation. Callers must not infer classification merely from a successful inventory read without content.

Pull request revisions carry `approvalRules`: each rule's name, the number of approvals it requires, its approval pool member ARNs (decoded from the rule's JSON content, with `"*"` kept as written), and the template it came from, if any. A rule whose content does not decode fails the read as malformed rather than reporting zero required approvals. Revisions encoded before this field existed decode with an empty list.

`CodeCommitActivityClient` reads what happened on a pull request, for notifiers and timelines. It is a separate service so the `ReadClient` interface and its fakes stay unchanged; `CodeCommitActivityClient.live` needs `AwsClientConfig` and an `HttpClient`, plus `CodeCommitReadClient`.

- `streamRepositories(account)` streams every repository name of an account across pages.
- `streamPullRequestEvents({ account, pullRequestId })` streams every event as a `CodeCommitPullRequestEvent` tagged union: `Created`, `StatusChanged`, `SourceReferenceUpdated`, `MergeStateChanged`, `ApprovalRuleCreated`, `ApprovalRuleUpdated`, `ApprovalRuleDeleted`, `ApprovalRuleOverridden` and `ApprovalStateChanged`, each with `eventDate` and `actorArn`. An event type CodeCommit adds later arrives as `Unknown` with its `eventType`, so it neither breaks the stream nor disappears; a known type missing its metadata fails as malformed.
- `streamPullRequestComments({ account, pullRequestId })` streams every comment, general and file-anchored, with `commentId`, `inReplyTo`, `authorArn`, `content`, `deleted`, `creationDate`, `lastModifiedDate` and `location`. A deleted comment keeps its id and has empty content.

Page variants (`listPullRequestEventsPage`, `listPullRequestCommentsPage`) return one provider page and its continuation token. A provider that repeats a token fails the stream as malformed instead of looping; `ReadClient`'s `streamPullRequests` and `streamChangedFiles` follow the same rule. The client needs `codecommit:DescribePullRequestEvents` and `codecommit:GetCommentsForPullRequest`, plus `codecommit:ListRepositories` for repository streaming.

Both clients classify provider failures the same way: expired or invalid credentials, such as an expired SSO session, fail with `AwsCredentialError`; throttling fails with `AwsThrottleError` only after the provider's own retries (up to 8, with backoff) are spent; a missing pull request fails with `CodeCommitReadNotFoundError`; anything else is an `AwsApiError`.

`isCaller(callerArn, arn)` tells whether an ARN names the caller as an author: same account and same session or user name, compared case-insensitively, so the same person under another role still matches. A wildcard name (`.../*`) never matches. `isInApprovalPool(callerArn, member)` follows CodeCommit's approval pool syntax instead: a fully qualified ARN, with `*` wildcards, must match the whole caller ARN, so `assumed-role/Dev/*` counts every session of `Dev` and `assumed-role/Dev/alice` does not count `assumed-role/Admin/alice`; `CodeCommitApprovers:<account>:<resource>` matches the IAM or federated user name, or `<role>/<session>` for an assumed role, so a bare name needs `*alice` or `Dev/alice` to count an assumed-role session. A bare `*` counts everyone; an ARN entry must name the caller's account, since approval rules don't count other accounts. `relationOf(callerArn, pullRequest)` returns `"author"`, `"reviewer"` (a pool counts the caller's approval, wildcard pools included) or `"none"`; author wins when both hold. `callerArn` is the `arn` that `discoverAccount` returns.

### ReviewClient

The supported `@knpkv/codecommit-core/ReviewClient.js` entry exposes immutable pull-request review actions plus an explicitly confirmed native CodeCommit merge action. Every action carries the exact repository, pull request revision, base commit, and head commit that a caller authorized. `preflight` rejects a changed or closed target before a write, `execute` returns a secret-free provider receipt, and `reconcile` inspects provider state without replaying an ambiguous mutation.

```typescript
import { ReviewClient } from "@knpkv/codecommit-core"
import { Effect } from "effect"

declare const action: ReviewClient.CodeCommitReviewAction

const program = Effect.gen(function* () {
  const client = yield* ReviewClient.CodeCommitReviewClient
  yield* client.preflight(action)
  return yield* client.execute(action)
})
```

`CodeCommitReviewClient.live` supplies the raw mutation provider and still requires a `CodeCommitReadClient`, `AwsClientConfig`, and `HttpClient` when layers are composed. CodeCommit natively supports approve and revoke approval. It has no request-review or request-changes state mutation, so those actions are target-bound idempotent comments attached to the authorized base/head commits. Comment reconciliation searches by AWS client request token; approval reconciliation reads the signed-in identity’s state and treats an absent caller as a completed revoke.

The exported `merge` action is an authority-bearing, non-idempotent direct provider mutation for an interactive client that pins `sourceCommitId`, prevents cancellation after submission, and waits for the provider receipt without interrupting the submitted call at the generic operation timeout. Its decoded target carries the captured STS caller account ID and repository-owner account ID. Immediately before dispatch, the provider resolves both identities and authorizes them inside the same credential snapshot that performs the merge; either mismatch fails before the destructive provider call. It is not a governed server-review action: Control Center deliberately excludes `merge` from its accepted action union and reconciliation locators. Other server integrations must exclude it unless they explicitly own the same non-idempotent execution and receipt-settlement lifecycle.

Governed merge remains deliberately unavailable. CodeCommit’s pull-request merge operation honors the provider’s current approval or approval-rule override state and can pin the authorized source commit. Destination commit validation is preflight-only: the operation cannot compare-and-set the authorized destination commit, so CodeCommit may merge against a destination that advances after preflight. Callers must not describe the exported direct merge action as an atomic governed PR merge or promise that a three-way merge uses the reviewed base.

### CacheService (SQLite)

Local SQLite cache via `@effect/sql-libsql`. Stores PRs, comments, notifications, and subscriptions for instant search and offline access.

`CacheService/HostReads.js` attaches an existing owner cache without migration or permission repair.
Its `comments` method reads a persisted `pr_comments` snapshot by the exact server-private account,
region, repository and PR coordinates. Legacy coordinate-free rows are accepted only when the unique
cached PR has those exact coordinates; an exact comment row wins. It makes no provider call and exposes
no comment writer. Missing snapshots return `null`; cached empty conversations return an empty locations
array with their cached capture timestamp. Corrupt snapshots fail with `HostCommentsReadError`
reason `corrupt`; valid snapshots larger than the host view can show fail with reason `over_limit`.
SQL or cache attachment failures remain `CacheError`. The owner writes all provider pages; this reader
accepts at most 500 locations, 64 reply levels and 20,000 JSON nodes. JSON is capped at 1 MiB in SQLite
before transfer. A 256-level structural bound precedes strict recursive decoding.
The result remains server-private: provider author identifiers and commit locators require normalization
before authenticated HTTP and must not appear in public or unauthenticated output. The capture timestamp
does not assert that comments are current at the provider.

**Repos** — Each uses `Effect.Service` with `dependencies: [DatabaseLive]`:

- `PullRequestRepo` — CRUD + full-text search via FTS5
- `CommentRepo` — PR comment snapshots for diff detection
- `NotificationRepo` — Unified notifications (system + PR change)
- `SubscriptionRepo` — Per-PR watch subscriptions
- `SyncMetadataRepo` — Last-sync timestamps per account/region

**EventsHub** — `PubSub`-based cache invalidation. Repos publish `RepoChange` events (`Data.TaggedEnum`); consumers (SSE, TUI atoms) subscribe via `Stream.fromPubSub`. `EventsHub.batch` accumulates events during multi-step operations (e.g., full refresh) and publishes once at the end.

**Database** — Auto-migrates on startup. Migrations in `CacheService/migrations/`.

### PRService

Orchestrates the refresh pipeline: resolve accounts → stream PRs from AWS → diff against cache → enrich comments → calculate health scores → update state.

Key patterns:

- `Effect.fn("span")(function*(...) { ... })` — automatic tracing spans
- `SubscriptionRef` — reactive state shared with UI (TUI atoms, SSE)
- `Stream.mergeAll` with bounded concurrency for multi-account fetching
- `Clock.currentTimeMillis` for testable timestamps

### ConfigService

Loads/saves `~/.codecommit/config.json`. Auto-detects AWS profiles. Publishes config changes to EventsHub.

Consumers that only need the shared AWS profile catalogue can use
`discoverAwsProfiles(homeDirectory)` from `@knpkv/codecommit-core/ConfigService.js`.
It reads the standard AWS config and credentials files, deduplicates profile
names, and returns safe profile/region metadata only; credential values are
never returned.

`review` stores the default web Relay profile and the server-issued prompt-only
skill IDs selected for each built-in review focus. Profiles own their review
kind, local provider/harness, and model: Codex uses `native-codex` with its
configured default or supported GPT models, while Claude uses `native-claude`
with the CLI-configured default or `default`. Older config files decode to the
built-in Thorough, Security, Tests, and Explain profiles. Skill contents and
filesystem paths are not persisted in this shared config schema; the host must
have the selected CLI installed and authenticated before a review can run.

Sandbox settings are validated before persistence. Images must use an immutable
`sha256` digest; the former built-in `codercom/code-server:latest` default is
migrated to the current pinned digest during load, while other mutable tags
remain invalid. Reserved code-server credential variables cannot be overridden,
environment names must be portable identifiers, and values must be single-line
so Docker env-file parsing cannot introduce extra variables. Container
environment values, including the generated password, travel through Docker's
pipe-backed env-file input and never appear in child-process arguments.
Existing host mounts must canonically resolve to children of
`~/.codecommit/sandbox-volumes` while targeting children of `/home/coder` or
the exact `/tmp/.local/share/code-server` runtime data subtree.

### SandboxService

Sandbox creation validates the loaded policy before inserting its database row
and revalidates it immediately before Docker execution. Each sandbox receives a
cryptographically random persisted access
password, runs code-server as the non-root owner of its bind-mounted workspace
(repairing root-owned clones to `1000:1000`) with all Linux capabilities
dropped, and publishes its IDE only on `127.0.0.1`. List and event projections
exclude both the access password and workspace path; the authenticated web
owner retrieves the password through the single-sandbox credential route.
That response is non-cacheable, and sandbox browser pages use the alternate
loopback hostname so the host-only owner cookie is not sent to sandbox ports.
The local cache directory and database are created or repaired as owner-only
`0700` and `0600` paths before that password is persisted; symbolic-link paths
are rejected before either target is mutated.
Legacy containers without a password are stopped during reconciliation and must
be recreated. Active and terminal legacy rows are both checked; reconciliation
finds every container by its `codecommit.sandbox.id` label, includes any
persisted container ID, and remains unready until every shutdown succeeds.
Custom runtime composition must provide Effect `SecureRandom`, `Path`,
filesystem, process, and configuration services required by the sandbox layer.

### RelayCapabilities

`@knpkv/codecommit-core/RelayCapabilities.js` declares what the Relay assistant may do with CodeCommit, as `@knpkv/capability` contracts bound to handlers (`capabilities.getPullRequest`, `.listPullRequests`, `.postComment`).

- `get_pull_request` and `list_pull_requests` read the local cache, so Relay answers from the rows the queue and detail page show. Listing is a queue surface: it hides accounts switched off in `~/.codecommit/config.json` and fails, rather than listing everything, when that config can't be read. Approval state is not reported until it can distinguish "not approved" from "unknown".
- `post_comment` is the one write. Relay asks the person to confirm the exact text first, and the action can't be undone. It re-reads the pull request from CodeCommit and posts through a `PullRequestCommentPoster`, pinned to that revision. A host with its own permission prompt and audit log provides the poster from them; `PullRequestCommentPoster.fromReviewClient` posts straight through `ReviewClient`'s `comment` action. the client request token is a digest of the revision and the text, so a retried post lands once. It needs `codecommit:GetPullRequest` and `codecommit:PostCommentForPullRequest`.
- A pull request is addressed by `{ accountId, region, repositoryName, pullRequestId }`; its Relay object id is those four joined with `/`. Failures are `PullRequestNotCached` or `CodeCommitUnavailable`, each with a `fix` naming the next step (refresh, or `aws sso login --profile <profile>`).

## Deep Imports

Client-side code must use deep imports to avoid pulling in server-only deps:

```typescript
import { PullRequest } from "@knpkv/codecommit-core/Domain.js"
import { AppStatus } from "@knpkv/codecommit-core/Domain.js"
import { CodeCommitReadClient } from "@knpkv/codecommit-core/ReadClient.js"
import { CodeCommitReviewClient } from "@knpkv/codecommit-core/ReviewClient.js"
```

The `.js` suffix is required — see package.json exports field.

## License

MIT
