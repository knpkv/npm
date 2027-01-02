# @knpkv/sandbox-pool

## 0.12.0

### Minor Changes

- [#1253](https://github.com/knpkv/npm/pull/1253) [`dbe1bb6`](https://github.com/knpkv/npm/commit/dbe1bb6fdbc094668157b466edc32d95ca88e425) Thanks [@konopkov](https://github.com/konopkov)! - Upgrade to Effect 4.2.3. `effect` and every `@effect/*` dependency or peer dependency released with it now require `4.2.3`.

  Effect 4.1 removed the `effect/Crypto` service, so every public Effect or Layer that required `Crypto.Crypto` now requires `SecureRandom.SecureRandom`, `Digest.Digest`, or both, from `effect/crypto`. `NodeServices.layer` and `BunServices.layer` no longer include them: provide `NodeCrypto.layer` or `BunCrypto.layer` next to them. In a browser that only needs random ids, `SecureRandom.layerWebCrypto` is enough and much smaller than `BrowserCrypto.layer`. Stored hashes, tokens and ids keep the same format.

  `@knpkv/control-center-sql` now depends directly on `effect-qb` `0.26.1` instead of shipping a patched vendored copy of `effect-qb` `0.22.0`.

  `@knpkv/ai-runtime` separates `AgentRuntimeMetadata` into its own module so browser bundles importing the schema omit process code; public exports are unchanged.

  `@knpkv/codecommit-core`, `@knpkv/control-center`, `@knpkv/herdr-hub`, `@knpkv/alchemy-console` and `@knpkv/sandbox-pool` move to `@distilled.cloud/aws` `1.0.0-rc.24`, the first release that loads under Effect 4.2. CodeCommit reads still retry a transient failure up to 8 times; writes are sent at most 3 times instead of 9.

  SQL trace spans from `@knpkv/agent-usage`, `@knpkv/codecommit-core`, `@knpkv/control-center`, `@knpkv/herdr-coordinator` and `@knpkv/herdr-work` are now named after the database system, such as `sqlite`, instead of `sql.execute`.

  Behaviour that changes with Effect itself:

  - Command line tools refuse a single-value flag given twice, such as `--verbose --no-verbose`. The first one used to win.
  - An HTTP API whose own response cannot be encoded answers 500 instead of 400.
  - HTTP client trace spans carry no headers unless you set `HttpClient.TracerHeaderFilter`.
  - `@knpkv/bounded-io` turns a truncated UTF-8 sequence at the very end into U+FFFD, as `Stream.decodeText` now does. It used to drop it.

### Patch Changes

- [#1239](https://github.com/knpkv/npm/pull/1239) [`f396c3d`](https://github.com/knpkv/npm/commit/f396c3d95068f09b83b924b5870af7609341c170) Thanks [@konopkov](https://github.com/konopkov)! - Bind each `yield*` result to a const before passing it to a call. Behaviour is unchanged.

## 0.11.2

### Patch Changes

- [#1177](https://github.com/knpkv/npm/pull/1177) [`71b63e6`](https://github.com/knpkv/npm/commit/71b63e6dc5e865ee8f6042bbd66b45549fc05347) Thanks [@konopkov](https://github.com/konopkov)! - Replace hand-rolled `Option.match` and `Object.fromEntries(Object.entries(...))` helpers with Effect `Option` and `Record` combinators.

## 0.11.1

### Patch Changes

- [#1111](https://github.com/knpkv/npm/pull/1111) [`bde9e01`](https://github.com/knpkv/npm/commit/bde9e01719b1aae9220ac4b1b715e9a23d0124b3) Thanks [@konopkov](https://github.com/konopkov)! - An expected aws-nuke listing failure is judged only by its own top-level fields: a line that names `owner`, `resource_type` or `error` twice, or only inside unquoted brackets, still counts as an incomplete scan. hostd logs at start when it runs a sandbox pool but `RELAY_SANDBOXES_HOST` doesn't name its host, so the hub would serve no Sandboxes pages (`sandboxesHostWarning`).

## 0.11.0

### Minor Changes

- [#1097](https://github.com/knpkv/npm/pull/1097) [`3a38e16`](https://github.com/knpkv/npm/commit/3a38e16cc5d8d9792aeacb01d5161fd582b79e0f) Thanks [@konopkov](https://github.com/konopkov)! - A host's sandbox pool now runs from its fleet configuration: `makeSandboxPoolFromConfig` reads `sandboxPool.mode` (off when absent; observe reads spend and refuses every write with no job kinds; live wires every AWS adapter) and signs in through the hub's own AWS sign-in as `sandboxPool.operator`. `sandbox-reset-check <account-id>` and `inspectReset` read what a reset would do, changing nothing in AWS.

## 0.10.1

### Patch Changes

- [#1102](https://github.com/knpkv/npm/pull/1102) [`4914da5`](https://github.com/knpkv/npm/commit/4914da56c3e97101a3cbf9ad1cc649cfa5a526e6) Thanks [@konopkov](https://github.com/konopkov)! - A reset's scan no longer quarantines on resource types a pool account cannot hold: aws-nuke now skips retired, subscription-only, admin-only and SCP-denied types, and a type whose service has no endpoint in one region is not an incomplete scan there.

## 0.10.0

### Minor Changes

- [#1089](https://github.com/knpkv/npm/pull/1089) [`8077a87`](https://github.com/knpkv/npm/commit/8077a87bffe9ac852f622ff6db5662970900ee66) Thanks [@konopkov](https://github.com/konopkov)! - Live AWS adapters for the sandbox pool: `makeStsPoolAccess`, `makeAwsNuke` and `makeOrganizationsBudgetLift` in `@knpkv/sandbox-pool/aws`, with `observeBaseline` and `planBaseline` for a read-only check. The `BudgetControl` port and `BudgetLiftFailed` move to `@knpkv/sandbox-pool`; `@knpkv/herdr-hub/hostd-runtime` still exports both.

## 0.9.0

### Minor Changes

- [#1083](https://github.com/knpkv/npm/pull/1083) [`7cdf497`](https://github.com/knpkv/npm/commit/7cdf497c1c9efd089f1451f62c82b48e87238071) Thanks [@konopkov](https://github.com/konopkov)! - Sandboxes run details show each step's own status with its second line ("signed in", "41 to remove, scan complete", "3 still removable", "not run"), the failure in plain words, and the step times on the account page. Runs now record the dry run and verify counts, and `SandboxRunView` carries `steps`.

## 0.8.0

### Minor Changes

- [#1081](https://github.com/knpkv/npm/pull/1081) [`0a4778e`](https://github.com/knpkv/npm/commit/0a4778e54f8a93bbbbe4b3c982459ff3a7bcec4d) Thanks [@konopkov](https://github.com/konopkov)! - `@knpkv/sandbox-pool/aws` adds `makeBudgetsSpendReader`, a read-only `SpendReader` over AWS Budgets `DescribeBudget`. It runs in the management account, for the budget named after each pool account.

- [#1074](https://github.com/knpkv/npm/pull/1074) [`dae568e`](https://github.com/knpkv/npm/commit/dae568ebc64e075fdca77fa0cfb886078ad34038) Thanks [@konopkov](https://github.com/konopkov)! - Sandboxes cards show this month's spend against the pool budget's alarm and hard stop. The sweep reads it through a new host-supplied `SpendReader` and keeps each account's latest reading. There is no bar without a reader or without `spend` limits in the pool contract.

## 0.7.0

### Minor Changes

- [#1072](https://github.com/knpkv/npm/pull/1072) [`e4d6b79`](https://github.com/knpkv/npm/commit/e4d6b7959853f944345941b1e66f5bb4992dd7d5) Thanks [@konopkov](https://github.com/konopkov)! - A pool contract can name how people sign in (`access`: portal URL, SSO session, role). With it, the pool owner gets Open console and Copy CLI profile on the Sandboxes cards and account page.

  `PoolContract.regions` now accepts only AWS region codes such as `eu-central-1`.

## 0.6.0

### Minor Changes

- [#1068](https://github.com/knpkv/npm/pull/1068) [`e084f5b`](https://github.com/knpkv/npm/commit/e084f5b9f57a35f35fb8ce2cd5383e633f063ab3) Thanks [@konopkov](https://github.com/konopkov)! - The pool owner's run detail shows the run's stored failure line and its last 30 log lines, read from a new owner-only `GET /v1/modules/sandboxes/run-log`.

## 0.5.0

### Minor Changes

- [#1061](https://github.com/knpkv/npm/pull/1061) [`74a7da5`](https://github.com/knpkv/npm/commit/74a7da57157079ce4b2810b3c1a8e4083c829d7b) Thanks [@konopkov](https://github.com/konopkov)! - A served run now carries its cleaning `reason`, `startedAt`, `endedAt` (null while it runs) and `failedStep` (the step that reported failed, null for a run with none), so a runs page can show reason, duration and start, and a quarantine can name the step that failed. `RunSummary` gains the same `failedStep`.

## 0.4.0

### Minor Changes

- [#1036](https://github.com/knpkv/npm/pull/1036) [`f81d38a`](https://github.com/knpkv/npm/commit/f81d38a491b72e33878d454e0b33baa258bc2eb0) Thanks [@konopkov](https://github.com/konopkov)! - A leased card now carries `startedAt`, and an available card carries `lastResetAt` (null when the account was never reset), so a view can show the 24-hour cap and the longest-idle account. `leaseDuration` and `leaseCap` are exported from `@knpkv/sandbox-pool/host`.

## 0.3.1

### Patch Changes

- [#1041](https://github.com/knpkv/npm/pull/1041) [`6e6d029`](https://github.com/knpkv/npm/commit/6e6d029fd0979aca90815ab4a0a6d8bed5967887) Thanks [@konopkov](https://github.com/konopkov)! - READMEs open with "Run it on its own": the `npx` command, its port, and what it runs without. Packages with no executable say where they run instead. CodeCommit web no longer claims it needs Bun; only the terminal UI does.

## 0.3.0

### Minor Changes

- [#1026](https://github.com/knpkv/npm/pull/1026) [`3404bcf`](https://github.com/knpkv/npm/commit/3404bcfcd50821a3bf3a30f99ca4b3fb2dd11ac2) Thanks [@konopkov](https://github.com/konopkov)! - Add the sandbox read model (`@knpkv/sandbox-pool/host` and `./host/server`) and the hub's Sandboxes module. A quarantine or run blocker is a closed tag (`ResourcesRemain`, `NukeFailed`, `BudgetHold`, `ScanIncomplete`, or `Unknown`) with fixed copy; the stored reset line is not served. `RELAY_SANDBOXES_HOST` plus an optional `sandboxPool` configuration select the hub that opens the pool database and serves overview and paged runs. Needs-you gains an `asOf` per provider, module-page destinations, and quarantined and budget-hold items. A host that does not own the pool contributes nothing. A reader that cannot start contributes a failed unavailable issue. This does not start pool jobs or the sweep, and it does not add the Sandboxes page.

- [#1026](https://github.com/knpkv/npm/pull/1026) [`3404bcf`](https://github.com/knpkv/npm/commit/3404bcfcd50821a3bf3a30f99ca4b3fb2dd11ac2) Thanks [@konopkov](https://github.com/konopkov)! - Rename a stored sandbox when its contract keeps the account id and changes the name. The version and state stay, and an account that left the contract keeps its row. A rename whose stored version moved writes nothing.

## 0.2.0

### Minor Changes

- [#1007](https://github.com/knpkv/npm/pull/1007) [`f981895`](https://github.com/knpkv/npm/commit/f98189507ed95617a57d51b812d8ddc76c6de6c8) Thanks [@konopkov](https://github.com/konopkov)! - A reset that verifies clean now quarantines the account when the budget action's deny-all SCP is still attached, with the blocker from `budgetHoldBlocker(contract)`. `PoolAccess` gains `budgetHold`, and `isBudgetHoldFor(contract, blocker)` (exact, for approvals) and `isBudgetHold(blocker)` (for display) tell a hold from a failed step. The reset never detaches the policy.

- [#1009](https://github.com/knpkv/npm/pull/1009) [`98af69f`](https://github.com/knpkv/npm/commit/98af69f536d7ff4d4b04d9906d523e8dcb1a2900) Thanks [@konopkov](https://github.com/konopkov)! - `resetAccount` records each run in a new `RunLog` service: a start, each step's start and end (with the blocker and the aws-nuke output tail), and the outcome. `summarizeRuns` folds the entries into one summary per run, and `makeMemoryRunLog` is an in-memory log. `SandboxStore` operations may now fail with `SandboxStoreUnavailable`, for durable stores; the memory store never does. `resetAccount` now requires `RunLog`.

## 0.1.0

### Minor Changes

- [#996](https://github.com/knpkv/npm/pull/996) [`1621b7e`](https://github.com/knpkv/npm/commit/1621b7ed1661ebe0538c33814bf1650fc5a45d9a) Thanks [@konopkov](https://github.com/konopkov)! - Add the sandbox pool's lease model, reset job and compare-and-set store contract.
