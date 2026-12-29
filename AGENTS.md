# Gemini Code Understanding

This document provides a comprehensive overview of the `@knpkv` package collection, a monorepo for npm packages. It's designed to be a quick-start guide for developers and a context file for AI assistants.

## Project Overview

This is a `pnpm` workspace-based monorepo containing `npm` packages published under the `@knpkv` scope. The project is built with TypeScript and leverages [Effect-TS](https://effect.website) for robust, type-safe functional programming.

### Key Technologies

- **pnpm Workspaces**: Manages the monorepo structure.
- **TypeScript**: The primary programming language.
- **Effect-TS**: Used for functional programming patterns and error handling.
- **Vitest**: The testing framework.
- **ESLint and Prettier**: For code linting and formatting.
- **Changesets**: For versioning and changelog generation.
- **Nix and direnv**: For reproducible development environments.

### Repository Structure

The repository is organized as follows:

```
npm/
├── packages/          # Published npm packages
├── .github/          # CI/CD workflows for automated checks
└── scripts/          # Build and maintenance scripts
```

## Building and Running

The following commands are essential for working with this project.

### Installation

Install all dependencies using `pnpm`:

```bash
pnpm install
```

#### New worktree

Every new checkout or worktree needs its hooks before its first commit. `pnpm install --ignore-scripts`
skips the `prepare` script, which leaves git running no pre-commit hook at all. Commits then look gated
but are not. Run the `prepare` steps explicitly, then fail closed if the hooks are still missing:

```bash
pnpm install
pnpm exec effect-tsgo patch --typescript && pnpm exec husky
test -x .husky/_/pre-commit && test "$(git config core.hooksPath)" = .husky/_ || { echo "hooks not installed" >&2; exit 1; }
```

A package's `check` typechecks against its workspace dependencies' built `dist`. Before checking a package in a
fresh worktree, build those dependencies with `pnpm --filter "<package>^..." build`.

`pnpm check:changed` makes the same check and refuses to run without the hooks. A commit has
passed the gate only if its output shows `[pre-commit]` lines. Write the commit output to a log rather
than passing `-q`, and quote those lines when you report a pass. A commit made with `--no-verify` is
reported as such, never as gated.

A commit that runs the full gate (any `ast-grep/`, root config or `scripts/` change) in a fresh worktree needs
`pnpm build` first. Type-aware oxlint resolves most workspace packages' types through their built `dist`, and
reports errors in untouched packages when that `dist` is missing.

### Core Commands

- **Build all packages**:

  ```bash
  pnpm build
  ```

- **Run all tests**: vitest resolves workspace packages to source and needs no build; `pnpm test` then
  runs `test:pack`, which checks the built packages and executables, so run `pnpm build` first.

  ```bash
  pnpm test
  ```

- **Type-check all packages**:

  ```bash
  pnpm check
  ```

- **Lint all packages**:

  ```bash
  pnpm lint
  ```

- **Format all packages**:

  ```bash
  pnpm format
  ```

- **Check only what this branch changed** (run it before committing):
  ```bash
  pnpm check:changed            # against the fork point with origin/main, or the pending merge head
  pnpm check:changed --dry-run  # print the plan
  ```

### Before Committing

The hook (`pnpm precommit`) defaults to staged `changed` mode. It checks formatting and lint without
rewriting files, builds affected packages and workspace dependencies, and typechecks and tests affected
packages plus transitive workspace dependents. Deleted paths and both sides of renames stay in scope.
Both modes reject every unstaged tracked edit and untracked check inputs before running checks:
stage or stash; the gate checks staged content only. Inputs include configured workspaces from
`pnpm-workspace.yaml`, shared tooling, root configs, `.changeset/**` and `docs/debt*`.
Recreated staged deletions are rejected in every directory, even when Git ignores the path.
Other ignored build outputs and unrelated scratch files stay out. Branch-wide changeset coverage still runs.
Every focused scope runs changed Effect diagnostics, including Control Center test edits. The hook selects
staged TS files and checks their changed lines against the branch or pending-merge base.
Unit-test membership comes from root Vitest registration, regardless of package test scripts. Affected
workspace executable smoke cases also run. Changed mode always runs focus-ring, test-typecheck coverage,
script portability, workspace-export and security-documentation checks repo-wide. Package manifest
edits also run Effect tsconfig coverage.

Root configs, lockfiles, workspace definitions, `scripts/`, `ast-grep/`, `.github/`, `.husky/`, vendored
references, patches and package Vitest/tsconfig files run the full gate. Files reached by cross-package
relative JS/TS imports, including their same-package relative-import and re-export closure, also run full.
Other files in those packages stay incremental. Standard source extensions and directory indexes are resolved.
TypeScript parses literal specifiers, including comments; generated/vendor importers are excluded.
Computed/dynamic paths, custom loaders, arbitrary file reads and non-JS/TS importers are not followed.
`PRECOMMIT_MODE=full` forces it; `PRECOMMIT_MODE=changed` cannot
bypass shared inputs. Local Vitest workers default to half the available cores, rounded down with a
minimum of one. `PRECOMMIT_MAX_WORKERS` overrides the cap with a positive integer. CI is unchanged.

Main requires Check's Format, Lint, Audit, Types, Test, Edge runtimes and Browser status checks through
its active ruleset, with strict up-to-date checking disabled. These enforce the full repository gate.

`pnpm check:changed` (`scripts/precheck.mjs`) is the focused gate. It runs these steps one at a time and stops at the
first failure:

1. On the explicit list of changed files: `eslint --fix` → `prettier --write` → `eslint` → `oxlint` → `ast-grep scan`.
   ESLint gets only the files the root `lint:eslint:*` scripts lint.
2. `ast-grep test` when `ast-grep/` changed, and `node --test scripts/<name>.test.mjs` when `scripts/<name>.mjs`
   changed.
3. Each touched package's own `check`, which includes its test tsconfig.
4. The debt ledger, changed Effect diagnostics, changeset coverage and `lint:stripes`.

Untracked files are left out and named in the output, so a stray scratch file is never reformatted. To check a new
file, run `git add -N <file>` first.

`check:changed` is a heavy job, not a quick lint:

- Changeset coverage always runs, with a 1.5 GB heap.
- Every touched package runs its full `check`, and Control Center's is the heaviest.

On a shared machine, run it wherever heavy jobs are queued. Use `--dry-run` to see the steps first.

It is not named `precheck` because pnpm runs a `precheck` script before every `pnpm check`. When you run checks
by hand instead:

- Run `set -o pipefail` first.
- Run oxlint through the Effect wrapper, as the gate does:
  `pnpm exec effect-tsgo --tsrs-lint oxlint --config oxlint.config.ts --type-aware <files>`. Plain `oxlint`
  fails with `Unknown plugin: 'effecttsgo'`.
- Never pipe a checker into `tail` or `head` before `&&`.
- Chain check → commit → push with `&&` only, never `;`.
- Pass file lists as arrays (zsh: `F=(${(f)"$(git diff --name-only …)"})`) and echo their count before acting.
- If prettier rewrites lines outside your hunks, revert that file and format only your hunks.

## Development Conventions

Design conformance: read `packages/design-conformance/README.md` before adding a
product's refs, adapter or waivers. It defines independent live coverage, hashes,
region checks and enforcement deadlines, including required PNG metadata.
Keep each product's live adapter and inventory inputs under its own `packages/<package>/`
directory. Review adapter imports and file reads for this ownership boundary: the manifest
validates the adapter path, but cannot discover arbitrary inventory dependencies. Reference
files under `design-refs/**` must describe designs, independently of live route/state inventory.

This project adheres to a strict set of development standards to ensure code quality and consistency.

### Coding Style

- **Functional Programming**: Code is written using functional programming principles, with a strong emphasis on the Effect-TS library.
- **Type Safety**: TypeScript's `strict` mode is enabled, and the `any` type is disallowed.
- **Modularity**: The monorepo is divided into individual packages, each with a specific purpose.

### Testing

Use synthetic role-based identities in tests, e2e, stories, and mock scenarios; never a real person's name or address.

- **Comprehensive Tests**: All packages are expected to have comprehensive tests written with `@effect/vitest`.
- **Test-Driven Development**: While not explicitly stated, the emphasis on testing suggests that TDD is a recommended practice.

- **Typechecked Tests**: Every test file (`test/`, `e2e/`, `dtslint/`, `*.test.*`, `*.spec.*`) must be in a TypeScript project the package's `check` script typechecks, usually `test/tsconfig.json` run as `tsc -p test/tsconfig.json --noEmit`. `scripts/check-test-typecheck-coverage.mjs` (part of `pnpm lint`) enforces it; `scripts/test-typecheck-allowlist.json` names the packages still catching up and their owners, and only shrinks.

- **Git in Tests**: Tests that spawn git use `env: ChildEnv.gitChildEnv(...)` with `extendEnv: true`. A pre-commit hook exports `GIT_DIR` and `GIT_INDEX_FILE`; inherited, they make a scratch repo's setup commit and move refs in the repository running the hook. `ast-grep/rules/effect/require-git-child-env-in-tests.yml` flags `ChildProcess.make("git", …)` whose options object has no `env`, in `packages/*/test/**/*.ts` and `packages/*/src/**/*.test.ts`; `e2e/` and root `scripts/` are not covered.

### Review Findings Become Guardrails

Treat every confirmed review finding as both a defect to fix and a prevention opportunity. Before closing the finding, classify the most durable guardrail that would catch the same defect class earlier:

1. Prefer an `ast-grep` rule for mechanically recognizable source patterns.
2. Prefer an ESLint rule or configuration when scope-, binding-, control-flow-, or type-aware JavaScript/TypeScript semantics are required.
3. Add a focused automated test when the invariant is behavioral or integration-level.
4. Add a concise instruction to this file only when the invariant requires human or agent judgment.

Ship the applicable guardrail with the fix and prove it catches the original failure shape. If no stable automated guardrail is possible, record why in the review resolution instead of adding a brittle one-off rule.

Review agents must include a **Prevention** note with every finding. It should propose the concrete static-analysis matcher or lint rule when the defect is mechanically recognizable, otherwise name the behavioral test or repository instruction that should protect the invariant. A reviewer may recommend no new rule only with a short explanation of why the pattern cannot be detected reliably without excessive false positives.

Make every **Prevention** note implementation-ready:

- classify it as `ast-grep`, `ESLint`, `type-check`, `test`, `instruction`, or `none`;
- name the existing rule or configuration to extend before proposing a new one;
- identify the intended rule/configuration file and the source paths it should cover;
- sketch the matcher or invariant precisely enough for the remediation agent to implement it;
- name one invalid fixture that must fail and one nearby valid fixture that must continue to pass;
- call out likely false positives, generated/vendor exclusions, and any cases that still require judgment.

### Escape Ledger

Every lint, type and Effect-diagnostics escape (`@effect-diagnostics*`, `@ts-expect-error`/`@ts-ignore`/`@ts-nocheck`, `eslint-disable*`, `oxlint-disable*`, `ast-grep-ignore`) in tracked source and tests is counted in the generated `docs/debt.md`, against `docs/debt.baseline.json`. `pnpm debt:check` (part of `pnpm lint`) fails when any package's count for a kind rises, when it falls without the baseline being tightened, or when a new directive has no reason. A reason is ` -- <reason>` on the directive, free text after `@ts-expect-error`, or a comment line directly above it. Directives that already lacked a reason when the ledger was introduced are grandfathered by exact file and text. Debt only shrinks: fix the cause rather than adding an escape. A deliberate raise is a separate, reviewed `pnpm debt:update` named in the PR body; never fold it into an unrelated change.

Manual acceptance checklists must contain one explicit item for every manually named SC flow; a grouped
row may cover several flows only when each is named, and a checklist cannot pass while any item is
`PENDING`, failed, or unresolved. Capability-boundary decisions must stay synchronized across the
owning plugin/barrels, runtime documentation, package README, source requirements, and governing decision record;
an alternate authorization path must not contradict a provider-enforced prerequisite.
For rly viewer-preference persistence, keep `packages/rly/README.md`,
`packages/rly/src/foundations/ThemeProvider.tsx` and its `index.ts` barrel,
`.specs/control-center/{requirements,design}.md`, and any governing decision record aligned on
the opt-in, application-supplied storage boundary. Generated/vendor files are excluded.

Keep Herdr worker-relationship behavior synchronized across
`packages/herdr-fleet/README.md`, `packages/herdr-coordinator/README.md`, and
`packages/herdr-fleet/src/service.ts`: `consult` and `transition_summary` accept
relationship-free coordinator roots; `review` and `work` require the exact child
relationship.

The remediation pass must implement the proposed guardrail with the defect fix whenever the proposal is stable. It must run the narrow rule fixtures first and then the complete lint/test gate. If implementation reveals that the proposal is brittle, record that evidence and replace it with the next most durable enforcement layer instead of silently dropping prevention work.

GitHub workflow guards must compare external action owner/repository names
case-insensitively, normalize action input names before inspecting them, and
reject duplicate inputs that collide after case normalization. In
`pull_request_target`, treat every pull-request-derived
revision, including `head.sha`, `head.ref`, `github.head_ref`, and
`merge_commit_sha`, plus `head.repo.full_name` checkout repositories, in dot or
static indexed syntax, as attacker-controlled when the job can access repository
credentials. Match the `head.repo` expression prefix so composed owner/name
repository inputs cannot bypass the guard. Treat effective workflow/job
`id-token: write`, any token permission with `write` access, and `write-all` as
credential authority too. On `pull_request_target`, omitted effective
permissions conservatively imply privileged token authority; an explicit
read-only permission map remains non-authoritative;
OIDC-bearing jobs must not checkout or build pull-request revisions. After an
attacker-controlled checkout, conservatively treat every later `run`, local
action, or external action step as capable of executing the workspace; a
metadata-only external action needs explicit human judgment before any narrow
allowlist exception is added.
Credential authority must follow static local reusable-workflow calls
transitively, including `secrets: inherit`; reject cycles and missing local
callees. Credential- or OIDC-bearing remote and dynamically constructed
reusable-workflow references must emit an explicit-review diagnostic unless a
repository-maintained reviewed allowlist proves them metadata-only. Parse `${{ ... }}` delimiters without treating
`}}` inside quoted GitHub expression strings as the end of the expression.
Treat mechanically recognizable `git checkout`, `git switch`, and
`git reset --hard` commands that reference pull-request head/ref or merge
expressions in their parsed revision operand as attacker-controlled worktree
transitions. Account for value-taking global Git options such as `-C` and `-c`;
only parse `git` in a simple shell executable position, and keep metadata-only
logging of expressions or complete Git command text allowed.
Manual local reusable-workflow calls using `secrets: inherit` require the same
main-ref condition and protected environment as direct long-lived secret use.
Workflow action-pin validation must distinguish job-level reusable workflows
from step-level local actions using YAML context rather than path suffix, and
traverse every reachable repository-local action manifest, regardless of its directory, reject missing or cyclic local
action references, and apply immutable external-reference rules transitively;
Docker action `runs.image` references must use a digest, while a local
`Dockerfile` remains subject to explicit base-image review.

External-resource tests must register scope cleanup immediately after successful creation, before validating or transforming the returned resource identity.

Runtime startup tests must observe the natural supervised lifecycle path with synchronization primitives; do not add production control-flow options solely to make tests deterministic.
Lifecycle polling, admission, and drain sequencing shared by multiple workers must live in one private runtime helper.
Sandbox startup must not report readiness while legacy unauthenticated
containers may remain active; transient Docker unavailability and reconciliation
failures must retry under the supervised startup lifecycle until shutdown is
confirmed. When the database proves there are no legacy unauthenticated rows,
Docker may remain unavailable without blocking web readiness and ordinary
maintenance must retry in a supervised background loop. Query terminal as well
as active legacy rows; every legacy row must discover every container bearing
its `codecommit.sandbox.id` label and block readiness until all discovered and
persisted containers are stopped. Activate the owner bootstrap token's expiry and advertise or open its
URL only after the authenticated listener layer has built successfully.

Public component documentation that describes announcement timing must distinguish
updates inside an already-mounted status/live region from dynamically inserted
alerts, which may announce immediately; never claim every live region is silent on
insertion.

Decorative `LimitTrack` examples in `packages/rly/README.md` and `packages/rly/stories/**` must
show adjacent text carrying everything the track draws: the value, that the reading is old when it
is stale (the hatch, for example "61%, old reading"), and any projection. Every mark they draw must
have a matching `TrackKey` item; otherwise use a labelled `decorative={false}` track. A fresh reading
needs no freshness wording.

Public motion-ownership props must document their default, affected surfaces and presentations, sampling or update lifetime, exit behavior, and reduced-motion interaction. Cover both intrinsic and externally owned entry with browser-backed component examples.

Security-sensitive canonical-payload documentation and code examples must name the persisted representation and every identity input. Raw provider secrets must not be described as durable payload fields, and idempotency examples must include every identity component used by production.
When receipt fields, canonical hashing or provenance checks change in
`packages/alchemy-console/src/server/plan/receipt.ts`,
`packages/alchemy-console/src/server/plan/provenance.ts` or
`packages/alchemy-console/src/server/PlanReader.ts`, update the canonical receipt
table in `packages/alchemy-console/README.md` in the same change. Name the persisted
`plan.json` ZIP member in its Actions artifact, recursive sorted-key JSON / UTF-8 /
SHA-256 representation, every identity input and its server-private or authenticated-client
boundary. Distinguish semantic-hash inputs, transport provenance and fields checked
only for shape; relevance requires judgment. Generic "exact receipt fields" wording
does not meet this requirement. Generated/vendor files are excluded.

Security documentation in `.specs/**` and package READMEs must distinguish server-private provider locators from normalized or client-visible representations. Name a bucket, key, ARN, token, or similar coordinate only with its private boundary, and list the safe fields that may cross normalization or HTTP boundaries.
For `packages/browser-pairing/src/**`, structs containing `PairingCode`, `SessionToken`, or `CsrfToken` must be documented as credential-bearing; do not describe those payloads as secret-free. Credential-free summaries may retain a secret-free description.
Every provider fixture-locator list must classify each coordinate as server-private or name its safe normalized/authenticated boundary, persisted representation, and prohibited emission surfaces.
For `packages/control-center/README.md`, `packages/control-center/src/api/**`, and `packages/control-center/src/client/**`, an identifier that crosses an authenticated HTTP route or browser storage boundary is client-visible and must not be described as server-private. In particular, document `pluginConnectionId` as a normalized authenticated client-visible identifier when it appears in typed routes or cross-tab storage, including that persisted representation and its unauthenticated/public emission prohibition; keep raw provider site locators and credentials server-private. Generated and vendor documentation are excluded, while identifiers that never cross a transport boundary still require judgment.

### Versioning and Publishing

- **Semantic Versioning**: The project uses [Changesets](https://github.com/changesets/changesets) to manage versioning and generate changelogs.
- **Feature Classification**: In `.changeset/*.md`, exported or user-visible functionality added under publishable `packages/*/src` or `packages/*/package.json` requires a `minor` bump. This includes additive fields in exported interfaces and schemas, even when their producer or decoder is implemented privately. A new public option or application workspace is not a patch; dependency-only stabilization may remain a patch. Private, generated, and vendor packages are excluded, while internal-only features still require judgment.
- **Breaking Classification**: An incompatible exported type or schema change requires at least a `minor` bump, with `major` retained for packages whose stability contract requires it. A `Stream<Uint8Array>` to `Uint8Array` change in an exported service result paired with `patch` is invalid; the same change in an unexported internal result may remain a patch. Private, generated, and vendor packages are excluded, while structurally exposed types still require judgment.
- **Dependency Pins**: `effect` and the `@effect/*` runtime packages released with it are exact pins on the version vendored in `repos/effect`. Effect tooling (`@effect/language-service`, `@effect/tsgo`, `@effect/eslint-plugin`, `@effect/build-utils`) and other development tooling use caret ranges, and published packages may use caret ranges for their other runtime dependencies so consumers can dedupe.
- **Automated Releases**: The CI/CD pipeline automates the release process. When a version PR is merged, the packages are automatically published to `npm`.

Generated source exposed through a publishable package's `exports` remains a
public contract. Before merging a spec update, compare those exports and their
types against the base. Removing a public generated model or changing
`Schema.Never` to `Schema.Struct` cannot ship as patch; description-only changes
with unchanged contracts may. The changeset checker's generated-source exclusion
does not prove compatibility. Review release classification explicitly and use
major for incompatible changes to stable packages.

### Merging Main Into a PR

Update a pushed branch by merging main in. Never rebase or force-push.

1. Confirm that `gh pr view <n> --json state` is `OPEN` and that the local branch is at its `headRefOid`.
2. Run `git fetch origin && git merge --no-commit --no-ff origin/main`. A plain `git merge` commits a clean merge
   without running the pre-commit hook.
3. Resolve conflicts, and only conflicts.
   - Take main's `docs/debt.baseline.json` and `docs/debt.md` (`git checkout --theirs -- <file>`), then run
     `pnpm debt:update`.
   - Run `git diff origin/main -- docs/debt.baseline.json | grep '^+ '` and read every line it prints. Never `tail`
     that output.
     - A new entry means the branch adds debt, so fix the code.
     - A changed `file` or `text` on an existing entry is a moved escape. It is fine only when that package's count
       is unchanged, which `pnpm debt:check` confirms.
   - Stage only the conflicted paths. A fix the merge needs, such as a lint rule main added or an API change, goes
     in its own commit after the merge commit.
4. Run `pnpm install`, then build the touched packages' workspace dependencies before typechecking
   (`pnpm --filter "<package>^..." build`). Never symlink another checkout's `dist`.
5. Run `pnpm check:changed`.
   - During a merge it compares against `MERGE_HEAD` and pins `CHANGESET_COVERAGE_BASE` to it.
   - Never export `EFFECT_DIAGNOSTICS_BASE` during a merge: that script reads `MERGE_HEAD` itself. A pinned base
     makes it diff from `merge-base(HEAD, base)`, the old fork point, so it checks every file main changed since
     then. `check:changed` removes an inherited value from its steps and refuses `--base` while a merge is pending.
   - A commit made by hand needs `CHANGESET_COVERAGE_BASE=$(cat "$(git rev-parse --git-dir)/MERGE_HEAD")`.
   - Rules main added since the branch forked run against the branch's own files here, not first in CI.
6. Make the merge commit through the hook, push, and wait for CI. CI is green when the `Check` workflow run for the
   exact head SHA (`gh run list --commit <sha> --workflow Check`) has completed with success. Never decide from a
   check list read before the matrix jobs exist.

Stacked PRs get no CI until their base is main.

- Fix problems in the lowest PR, then merge each parent into its child, bottom up.
- When a parent merges, retarget the child with `gh pr edit <child> --base main`, then merge main into it.
- Report a stacked PR as "stacked, no CI", never as merge-ready.

If the parent was squash-merged, branch fresh from `origin/main` and apply only the child's own diff:
`git diff <parent-head> <child-head> | git apply -3`.

### Package Exports

A new `exports` entry is proven only from a real build.

1. Delete the package's `dist` and run its own `build` script.
2. From a consumer, import or bundle the entry by package name, not by path.
3. Never place an exported module under a directory that a bundler empties on build. For example, Vite's
   `emptyOutDir` clears its `outDir` and drops a module that `tsc` emitted there.

### Agent Management

- **Sync Agent Commands**:
  ```bash
  npx @iannuttall/dotagents
  ```

### Contribution Guidelines

1.  Create changes with proper documentation and tests.
2.  Add a changeset by running `pnpm changeset`.
3.  Commit your changes.
4.  The CI will create a version PR automatically.
5.  Merge the version PR to publish the changes.

## Cursor Cloud specific instructions

The Cloud Agent image also has Node.js 22 earlier on `PATH` than `/usr/local/bin`. The environment install links Node.js 26.7.0, pnpm 11.21.0, and Bun 1.3.14 from `/usr/local/cargo/bin`, which login shells and agent commands search first. `node --version` must print `v26.7.0`, `pnpm --version` must print `11.21.0`, and `bun --version` must print `1.3.14`. Node.js 26 does not ship Corepack, so pnpm is installed with `npm install --global pnpm@11.21.0` into that Node prefix. Nix and direnv are optional and are not part of this environment.

`pnpm install --frozen-lockfile` is the dependency install and is safe to repeat. Workspace bin links that point at `dist/` warn until that package is built. A package `check` typechecks against its workspace dependencies' built `dist`. Before `pnpm --filter @knpkv/control-center dev` or `check` on a fresh tree, build those dependencies:

```bash
pnpm --filter "@knpkv/control-center^..." build
```

Run the authenticated Control Center server with:

```bash
pnpm --filter @knpkv/control-center build
CONTROL_CENTER_DATA_ROOT=/tmp/control-center-data pnpm --filter @knpkv/control-center start serve
```

It listens at `http://127.0.0.1:4173` and prints a ten-minute single-use pairing code. Pair the browser at `/pair`. `pnpm --filter @knpkv/control-center dev` serves only the Vite frontend on `127.0.0.1:5173`. Several other package `dev` scripts bind that same port, so run one of them at a time.

`pnpm test:unit` runs Vitest from source. `pnpm test` also runs packed-executable checks, so run `pnpm build` first. Bun 1.3.14 is the CodeCommit runtime used by those packed and child-process tests.

<!-- effect-reference:start -->

## Effect Source Reference

The Effect source for the workspace's pinned release (`effect@4.2.2`) is available under `repos/effect`. Treat `repos/effect` as vendored reference material: read it for current APIs, tests, module structure, and local idioms, but do not import from it or edit it unless the task explicitly asks to update the subtree.

Before writing Effect code, read `repos/effect/LLMS.md` and use `rg` in `repos/effect/packages` to verify current APIs. Import Effect modules from stable paths such as `effect/http`, `effect/sql`, and `effect/process`; the former `effect/unstable/*` paths no longer exist.

Recommended checks:

- `rg "Context.Service" repos/effect/packages`
- `rg "NodeHttpServer" repos/effect/packages`
- `rg "Clock.currentTimeMillis" repos/effect/packages`

The subtree is maintained from the canonical `effect-upstream` remote and must be pinned to the exact npm release tag used by the workspace. Before fetching, fail closed unless `effect-upstream` resolves to the exact canonical HTTPS URL. Preserve subtree update merge commits: PRs that update `repos/effect` must use GitHub's merge-commit method because squash or rebase merging discards the provenance checked by CI. See `docs/dependency-maintenance.md` for the tag-pinned subtree workflow and version-alignment checks.

Use Effect Platform modules and `effect/process` for runtime access. Do not read `process` through `globalThis.process` or bare `process.*`.

<!-- effect-reference:end -->

## Effect Static Checks

Effect-specific agent guardrails span the syntactic rules in
`ast-grep/rules/effect` and the scope- or binding-aware local rules in
`eslint-local-rules.cjs`. Run `pnpm lint` as the complete gate; `pnpm lint:ast`
covers only the ast-grep subset. See `docs/effect-static-checks.md` before
adding, weakening, or working around these rules.

### Effect Traits

Approved Effect and TypeScript coding traits live in `.agents/traits/*.md`,
vendored verbatim from `devinjameson/effect-traits` (see
`tools/oxlint/effect-traits/UPSTREAM.md` for the pinned commit, skipped traits,
and enforced Oxlint rules). Follow them when writing or reviewing code; where a
repository-specific rule in `AGENTS.md`, `docs/effect-static-checks.md`, or
`docs/effect-idiom-refactor.md` is stricter or differs (such as
`Schema.TaggedError` for new errors, `SecureRandom` and `Digest` from `effect/crypto`, and
`no-global-this`), the repository rule takes precedence.

When writing Effect code:

- Prefer `Context.Service` class syntax and explicit `Layer.effect` /
  `Layer.succeed` layers.
- Bind services before calling methods inside generators:
  `const service = yield* SomeService`.
- In `HttpApiBuilder.group`, acquire stable application services in the group callback before registering handlers so the resulting layer closes its requirements. Resolve only genuinely request-scoped services, such as `CurrentSession`, inside the per-request handler.
- Use tagged domain errors and keep failures in the typed error channel. New
  errors are `Schema.TaggedError`; `Data.TaggedError` is legacy and stays until
  its code is touched for another reason.
- In `packages/control-center/src/server/governance/internal/execution-store`, durable provider
  outcome decoding, canonical verification, replay-integrity checking, transition construction,
  transaction ownership, and fold insertion must live in one shared private fold module. Dispatch
  and reconciliation modules may supply source-specific outcome material, but must not duplicate
  the fold state machine or persistence boundary.
- In `packages/control-center/src/server/persistence/repositories/delivery-graph/read.ts`, keep
  relationship bounding and node, projection, claim, and evidence closure hydration in the private
  `hydrateRelationshipClosure` helper; slice branches may supply only identities, bounds, and their
  projection-selection policy.
- Decode untrusted JSON/body data with Schema helpers before assigning it to a
  domain type.
- Model provider revision and reconciliation-locator parsing as Schema
  transformations (including template-literal parsers for structured locators);
  reserve manual URL/cursor extraction for opaque transport pagination.
- When advertised plugin capabilities change, update current module and service
  documentation in the same change while keeping historical-descriptor comments
  explicit about their older capability surface. Check the plugin's `index.ts`,
  every ancestor barrel that exports it, public runtime JSDoc, and package README
  section; retained public identifiers and historical documentation still require
  compatibility judgment. Generated and vendor barrels are excluded.
- When PR-review sandbox naming or reconciliation ownership changes in
  `packages/control-center/src/server/agent/internal/PrReviewSandboxSession.ts`,
  update `packages/control-center/README.md` and
  `packages/control-center/docs/agentic-pr-review.md` in the same change, and
  append an amendment to the governing decision record when earlier rationale changes.
  Current docs must describe the server-private compact workspace-scoped prefix,
  its 63-character sbx limit, and state that foreign-workspace and legacy names
  are not automatically removed; a claim that startup removes all
  `cc-pr-review-*` names is invalid. Keep the focused sandbox-session test
  proving that the invalid full-UUID shape exceeds the limit while the bounded
  compact name and foreign-workspace fixture pass. Generated and vendor docs are
  excluded. Clearly historical implementation plans may remain unchanged, but
  decision-record history requires an amendment rather than a silent rewrite.
- When PR-review execution placement, provider-network authority, or retained
  provider user configuration changes in
  `packages/control-center/src/server/agent/internal/PrReviewSandboxSession.ts`,
  update `packages/control-center/CONTEXT.md`,
  `packages/control-center/README.md`, and
  `packages/control-center/docs/agentic-pr-review.md`, and append an amendment
  to Control Center's provider-neutral agent tool loop decision record (number 0009).
  Typed-tool review keeps its provider on the host and denies sandbox network
  access. Native Codex and Claude execute inside sbx with only the selected
  provider connection; authentication remains behind sbx-owned configuration
  and its credential proxy, and raw provider credentials never enter Control
  Center or the reviewed checkout. Output-label and error-copy changes alone do
  not alter this boundary. Generated and vendor docs are excluded; whether a
  configuration flag changes authority still requires review judgment.
- Do not use raw host APIs in Effect code: no bare `process`, `fs`, `fetch`,
  `Date.now()`, zero-argument `new Date()`, `setTimeout`, or `setInterval`.
  Use `Stdio`, `FileSystem`, `HttpClient`, `Clock`, `Effect.sleep`,
  `Schedule`, and `effect/process` instead. Framework/UI boundaries
  may use host APIs only where the framework requires them.
- In `packages/*/src/client/**/*.css`, use Rly service-color tokens only for
  provider-owned provenance (such as a provider mark or a revision label),
  never for arbitrary user-authored links or content. Use generic
  action/text tokens for those links. A `.prRow:hover .prTitle` rule using a
  service token is invalid because the title is user-authored; a provider mark
  using that provider's service token remains valid. Generated and vendor
  styles are excluded, and ambiguous selector provenance requires judgment.
- No one-sided accent stripes on cards, rows, notices, or panels (a thick or
  coloured `border-left`/`border-inline-start`, or an inset `box-shadow` bar).
  State and severity go in words, an even 1px border, or a flat tint.
  `pnpm --filter @knpkv/rly lint:stripes` (in the root `lint:static`) enforces
  this for rly and every `packages/*/src` stylesheet; 1px neutral column
  dividers stay allowed. Stripes product packages already had are listed in
  `packages/rly/scripts/tokens/stripe-baseline.json`: a new stripe fails, and
  removing a listed one means deleting its baseline line in the same change.
- The sole raw Node filesystem exception is
  `packages/codecommit-core/src/CacheService/internal/PrivateDatabasePathNode.ts`:
  it is an audited descriptor boundary. Create/repair retains `O_NOFOLLOW` directory
  and database handles through `fchmod` and verifies path identity before return.
  Existing-only attachment keeps both descriptors in the caller scope, verifies owner
  and `0700`/`0600` modes with `fstat`, and compares pathname `lstat` device/inode
  against the held descriptors. It must not create paths, chmod files, or run migrations.
  Do not broaden its ast-grep exclusion or move ordinary filesystem work into it.
- `ChildProcess.make` options that set `env` must also state `extendEnv`; it
  defaults to falsy, so `env` alone replaces the child environment and drops
  `PATH`. `local-rules/require-explicit-child-process-env-inheritance` is the
  single enforcement layer, deliberately: deciding whether a receiver named
  `ChildProcess` is really Effect's module needs binding resolution, so a
  syntactic ast-grep companion reported foreign APIs of the same shape and was
  removed rather than narrowed. The rule enforces that the choice is stated, not
  that it is correct — two things still need judgment. With `extendEnv: false`, `env` must
  itself carry everything the child needs, including `PATH`. With
  `extendEnv: true`, inherited variables that outrank the ones you pass must be
  cleared: a spawn scoped to an explicit AWS profile has to drop every ambient
  environment credential provider, which means the static keys _and_ the
  web-identity variables, plus both `AWS_REGION` and `AWS_DEFAULT_REGION`, since
  the AWS credential chain resolves environment variables above profile
  configuration. Clear each family completely — clearing one variable of a pair
  is worse than clearing neither, because which one leaks then depends on the
  caller's shell. Use `ChildEnv.profileScopedEnv` in the `codecommit` packages
  rather than rebuilding the exclusion list; it documents which variables are
  deliberately left alone and why. It takes the environment the child will inherit
  as its first argument and tombstones the spellings actually present as well as
  the canonical names, because environment names are case-insensitive on Windows
  and an exact-case tombstone alone leaves `Aws_Access_Key_Id` alive to outrank the
  requested profile. Obtain that environment from `ChildEnv.HostEnvironment`, whose
  layer is bound at each executable boundary — the only place permitted to read the
  host process. Passing an empty map is never correct at a runtime call site: it
  silently degrades to exact-case clearing. The folding is unconditional on every
  platform, which is broader than POSIX strictly needs; that is deliberate and
  documented in the module rather than gated on a platform read.
- CodeCommit pull-request queues must hide accounts the user switched off. The
  cache deliberately keeps their rows so re-enabling needs no provider round
  trip, so hiding happens on read, per surface, never by pruning the cache.
  In the TUI that is `AppState.pullRequests`, filtered by `PRService` at every
  publication; in the browser it is `queuePullRequests`, used by the PR queue
  and its filter sidebar. URL-addressable surfaces resolve against the whole
  cached list and stay unfiltered — the PR detail route, the Relay dock's
  locator lookup, the stats lists, and the cache text search — because a URL may
  name a pull request the queue hides; do not filter the SSE payload or its
  failure path, or those views dead-end. Enablement is always the persisted
  config, never `AppState.accounts`, which is a profile-detection snapshot and
  is empty without a readable `~/.aws/config`; the browser gets it as the SSE
  payload's `enabledProfiles`. Server and browser share one payload schema in
  `codecommit-web/src/server/sse-payload.ts`; `useSSE.ts` still copies each
  optional field into app state by hand, and `test/useSSE.test.ts` checks that
  none is left behind. Distinguish "not known" from "none enabled":
  absent or `undefined` lists everything rather than blanking the queue, an
  empty set hides everything. At publication time the config is re-read after
  the cache read, so long-running work does not filter with the set it opened
  with, and an unreadable config skips the publish and records a stale-list
  error rather than reporting a clean refresh. The two reads that precede their
  cache read are deliberate: `resolveAccounts` opens the refresh, where an
  unreadable config is fatal, and the `PRService` seed publishes nothing until
  the first refresh. Enforced by
  `packages/codecommit-core/test/PRService.visibility.test.ts` and
  `packages/codecommit-web/test/queue-pull-requests.test.ts` rather than
  statically: `PullRequestRepo.findAll` and `AppState.pullRequests` have many
  legitimate callers, and what distinguishes a violation is whether the rows
  reach a queue, which no syntactic matcher can decide without flagging all of
  them.
- When CodeCommit TUI changes add an AWS operation, Git transport behavior, or a
  required local executable, update `packages/codecommit/README.md` in the same
  change with the corresponding IAM action and runtime prerequisite. Pure
  presentation changes do not require a capability update.
- Keep Jira Clockify Neovim polling path claims synchronized across
  `.changeset/*.md`, `packages/jira-clockify/**`, and the owning Lua fixtures.
  Poll coordination follows jcf's fixed `~/.jcf/state.json` authority, not the
  plugin's configurable display-only `state_path`.
- Keep sandbox capability boundaries synchronized across
  `packages/codecommit-core/README.md`, `packages/codecommit/README.md`, and the
  owning policy, service, projection, and security tests. The invariant is:
  validate before persistence and Docker execution; require immutable image
  digests, migrating only the former built-in `codercom/code-server:latest`
  default to the current pinned digest during load; reserve code-server
  credential variables; accept only existing
  canonical children of the physical `~/.codecommit/sandbox-volumes` directory
  mounted below `/home/coder` or the exact `/tmp/.local/share/code-server`
  runtime data subtree; keep built-in setup presets unprivileged; persist the
  generated access password only in an owner-only `0700` cache directory and
  `0600` database after rejecting symbolic-link paths, and expose it only
  through the authenticated, non-cacheable
  single-sandbox route; map the
  non-root container identity to the workspace owner (repair root-owned clones
  to a fixed non-root identity); drop all capabilities and publish only on
  loopback; keep sandbox browser origins on the alternate loopback hostname so
  the host-only owner cookie cannot reach sandbox ports; advertise the Vite
  origin during development while proxying bootstrap/API requests through the
  exact backend origin; redact
  credentials and workspace paths from list/event projections; and recreate
  legacy passwordless containers. Pass container environment, including the
  generated password, through a protected pipe-backed Docker env file rather
  than process arguments; environment names must be portable identifiers and
  values must be single-line so env-file parsing cannot inject variables.
- Keep CodeCommit merge capability copy synchronized across
  `packages/codecommit/src/tui/ui/**`, `packages/codecommit/README.md`, and
  `packages/codecommit-core/README.md`. The provider request pins the reviewed
  source commit, while destination validation is preflight-only because
  CodeCommit exposes no destination compare-and-set. Copy must not promise that
  a three-way merge uses the reviewed base if the destination advances after
  preflight. Generated and vendor documentation are excluded; providers with a
  real destination compare-and-set still require capability-specific judgment.
- Keep CodeCommit review-publication terminology synchronized across
  `.changeset/*.md`, `packages/codecommit/README.md`, and the publication schema.
  CodeCommit has no native file-comment target: describe file-scoped findings as
  file-anchored PR comments unless the schema and provider operation actually add
  a distinct capability. Generated and vendor changelogs are excluded; provider
  terminology still requires judgment.
- Keep CodeCommit editor documentation synchronized with exact-head behavior in
  `packages/codecommit/README.md` and `packages/codecommit/src/tui/review-session.ts`:
  after-side findings may open at their line, before-side findings must not apply
  a base line to the head file, and deleted files are not launchable unless a
  separate verified base artifact is explicitly materialized. Also document
  `codecommit:GetBlob` as mandatory whenever exact-line publication validation
  reads provider blobs, even when local checkout powers the displayed diff.

Before enabling a production lazy authority-bearing runtime registry, a missing-record assertion is
not provider coverage. The composition suite must also seed an authorized action, cross the runtime
registry and executor projection, and assert the exact provider-call count and durable result.
