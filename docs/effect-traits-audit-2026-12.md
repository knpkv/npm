# Effect traits audit, 2026-12

An audit of every package that uses Effect against the 30 traits adopted in `.agents/traits/` (#1177). It covers
`packages/*/src` in 45 packages (44 have findings; `storybook-config` has none), and `test/` for `fake-effect-boundary-services`. `packages/docs` and `generated/`
code are out of scope. Where a repository rule in `AGENTS.md` differs from a trait, the repository rule wins: see
`tools/oxlint/effect-traits/UPSTREAM.md`.

This document only records findings. Each fix lands in its own PR, in the order of the ranking below.

## How the findings were made

- **Lint rules (4 traits).** The vendored Oxlint rules were forced on repo-wide in report mode:
  `avoid-nested-ternaries`, `dispatch-unions-exhaustively`, `separate-yields-from-the-return` and the emptiness
  part of `prefer-effect-array-helpers`.
- **Syntax detectors (15 traits).** [`scan.md`](effect-traits-audit-2026-12/scan.md) holds them; they read the syntax tree without a type
  checker, so each count is a count of candidates. `prefer-union-variant-guards` counts only checks whose tag name is
  declared by a union that exposes a guard (`Schema.TaggedUnion`, `Schema.toTaggedUnion` or `Data.taggedEnum`) in
  the same package. It matches tag names, not the compared value's union, so a check on a plain union that shares a
  tag name with a guarded one is kept; the precision sample measures that. The other 1,715 `_tag ===` checks, on
  plain TypeScript unions, are not counted under any trait. `derive-tagged-constructors` counts tagged values built
  as object literals, not checks.
- **Judgment sweeps (14 traits).** Five reviewers read the central modules of each package group and recorded
  findings with file:line. These counts are lower bounds: the reviewers covered the largest modules, not every file.
- **Cold verification.** A fresh Sonnet 5.5 reviewer, given only the trait text and the code location, re-checked
  every judgment finding: 202 of 296 were confirmed, and the other 94 are dropped from this document. A second cold
  reviewer checked up to 15 random hits per detector to measure its precision, shown in the table below. The detector
  counts are not checked line by line.
- **Reproduce.** Follow [`scan.md`](effect-traits-audit-2026-12/scan.md) from the repository root after
  `pnpm install`. It prints the lint and detector counts in this document and writes every hit with file:line. It
  does not produce the judgment counts: those are the verified findings listed in the per-package tables below.

Two caveats from verification:

- **`represent-missing-lookups-explicitly` is mostly exempt.** Only 5 of 15 sampled hits were real: most
  `Schema.NullOr` and `| null` types describe a wire or persisted format, which the trait exempts. Treat its count
  as an upper bound.
- **`sequence-effects-with-gen` ternary yields are disputed.** The trait's requirement forbids
  `const x = cond ? yield* a : b`, but its own "Prefer" example does exactly that. The verifier followed the
  example. Those 285 hits are counted separately and not ranked.

## Latent bugs found on the way

The reviewers read these; nothing was run. The cold reviewer confirmed each trait violation, and each bug claim
was checked against the code. Each fix PR starts with a failing test that proves its bug.

| Package         | Where                                           | Bug                                                                                                                                                                           | Trait broken                         |
| --------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| codecommit-core | `CacheService/diff.ts:124`                      | The AWS client maps merged PRs to `MERGED` (`AwsClient/getPullRequests.ts:89`), but the diff only checks `CLOSED`. A merged PR announces neither `pr_merged` nor `pr_closed`. | `name-domain-decisions`              |
| jira-clockify   | `tui/App.tsx:240`                               | The key guard lists the popups by hand and leaves out `isDiscarding`, which `hasPopup` (line 96) includes. Global keys fire while the discard popup is open.                  | `model-exclusive-phases-as-variants` |
| jira-clockify   | `cli/config.ts:362`                             | `config reset` lists the defaults by hand instead of using `defaultJcfConfig`, and keeps `workspaceId`.                                                                       | `declare-each-list-once`             |
| jira-clockify   | `cli/watch.ts:322`                              | The owner label tests the display name, which is null on sites that hide profiles. Another person's ticket prints as "unassigned" (also lines 396–398).                       | `name-domain-decisions`              |
| control-center  | `domain/governedAction/model.ts:327`            | `GovernedActionEnvelopeV1` copies three of the four material checks and drops the `releasePublication` supported-action check. The persistence codec decodes with it.         | `declare-each-list-once`             |
| control-center  | `server/application/awsRegionDiscovery.ts:108`  | Region discovery keeps its own throttling list, so `SlowDown` and `RequestLimitExceeded` read as "unavailable". The other two AWS adapters treat them as throttling.          | `declare-each-list-once`             |
| control-center  | `client/releases/presentReleaseWorkset.ts:101`  | Tone comes from substring lists over the display label. "Review not requested" matches "requested" and shows as in progress, and the copy in Items has drifted.               | `declare-each-list-once`             |
| control-center  | `client/settings/WorkspaceSettingsPage.tsx:143` | `null` means both loading and failed, so the editor says "Pipeline catalogue unavailable" while the catalogue is still loading.                                               | `model-exclusive-phases-as-variants` |
| codecommit      | `tui/atoms/actions.ts:90`                       | The clipboard command list exists again in codecommit-web with fewer entries. Link copy there fails on Wayland-only and Windows hosts.                                        | `declare-each-list-once`             |

One more claim was downgraded to a drift risk: in codecommit-core `SandboxService/SandboxService.ts:339`, stopping
containers is written about seven times, and the regionless legacy retirement in `create` skips the
`retiredLegacyIds` update that `retireLegacySandbox` makes. Restart also checks `legacyRetiredAt`, which that path
writes, so no failing sequence is known. It stays under pattern 6.

## Ranked fix plan

One plan per repeated pattern, ranked by impact. Bug risk ranks first, then type safety, then reader cost, then
layout. Sizes: S is a local edit, M is one module or a few files, L is cross-module work. "Count" is verified
judgment findings, or detector hits with the precision estimate in brackets.

|   # | Pattern                                                                                                       | Trait                                                                                                                                  |                     Count | Size | Lint                                                            |
| --: | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------: | :--: | --------------------------------------------------------------- |
|   1 | A second hand-kept list restates a union, schema, key set or wire format                                      | `declare-each-list-once`                                                                                                               |                        62 |  M   | No: test the derived list                                       |
|   2 | A domain decision is written inline at every use                                                              | `name-domain-decisions`                                                                                                                |                        14 |  S   | No                                                              |
|   3 | Exclusive phases are kept as booleans or nullable fields                                                      | `model-exclusive-phases-as-variants`                                                                                                   |                        22 | M–L  | No                                                              |
|   4 | `switch` dispatch on a union                                                                                  | `dispatch-unions-exhaustively`                                                                                                         |                       408 |  M   | Yes, exists: lock per package                                   |
|   5 | A raw `_tag === "X"` check on a union that exposes a guard                                                    | `prefer-union-variant-guards`                                                                                                          |            1,230 (~1,066) |  M   | Partly: ast-grep candidate                                      |
|   6 | One module or function does several jobs                                                                      | `give-each-job-its-own-module`                                                                                                         |                        27 |  L   | No                                                              |
|   7 | A `flatMap` returns `[]`/`[x]` to filter, or a combinator is hand-rolled                                      | `give-each-step-one-job`, `use-named-combinators`                                                                                      |           251 (~218) + 16 |  S   | Yes: ast-grep                                                   |
|   8 | A test stubs a project service instead of the Effect boundary service                                         | `fake-effect-boundary-services`                                                                                                        |                        20 |  L   | No                                                              |
|   9 | `yield*` inside an argument, object or template, or a chain of `flatMap` callbacks                            | `sequence-effects-with-gen`                                                                                                            |                       627 | S–M  | Yes, exists: `effecttsgo/yield-in-call-argument`                |
|  10 | A tagged value is built as an object literal `{ _tag: "X", … }`                                               | `derive-tagged-constructors`                                                                                                           |                     2,203 |  L   | Partly: ast-grep candidate                                      |
|  11 | One screen component renders every region inline                                                              | `compose-views-by-visible-role`                                                                                                        |                        21 |  M   | No                                                              |
|  12 | Nested ternaries                                                                                              | `avoid-nested-ternaries`                                                                                                               |                     1,044 |  M   | Yes, exists: lock per package                                   |
|  13 | Several positional parameters, some of the same type                                                          | `name-parameters-with-an-object`                                                                                                       |                398 (~318) |  M   | Partly: ast-grep candidate                                      |
|  14 | `.length` emptiness tests, and `for` loops that push into an accumulator                                      | `prefer-effect-array-helpers`                                                                                                          |            1,577 (~1,156) |  M   | Yes, exists: review-only now                                    |
|  15 | Layout: no blank line before `return`, unbraced early returns, no phase spacing, packed top-level definitions | `separate-yields-from-the-return`, `reserve-early-returns-for-guards`, `space-control-flow-by-phase`, `separate-top-level-definitions` | 1,421 + 4,240 + 900 + 959 |  S   | Yes: existing rule, ESLint `curly`; the rest are detectors only |
|  16 | One-step pipes and nested steps                                                                               | `choose-pipes-by-step-count`                                                                                                           |            2,954 (~2,757) |  S   | Partly: ast-grep for `pipe(x, f)`                               |
|  17 | Computed types where a named type exists                                                                      | `prefer-direct-types`                                                                                                                  |            1,640 (~1,203) |  S   | No                                                              |
|  18 | Nullable application models                                                                                   | `represent-missing-lookups-explicitly`                                                                                                 |            3,260 (~1,087) |  M   | No: wire formats keep `null`                                    |
|  19 | Section banners and comments that narrate the code                                                            | `explain-surprises-not-statements`                                                                                                     |                   157 + 9 |  S   | Partly: ast-grep for banners                                    |

### 1. Second hand-kept lists (`declare-each-list-once`)

Literal arrays, `Set`s, key lists and SSE/wire schemas restate something already declared: a `Schema.Literals`, a
tagged union, a config default or the writer's format. Six have already drifted into bugs (see above). Examples:
`codecommit-core/src/PRService/refreshFetch.ts:125`, `codecommit/src/tui/details-model.ts:774`,
`herdr-hub/src/internal/route-families.ts:41` (route paths kept beside the dispatcher in `http.ts`; the access gate
404s any path the table misses), `codecommit-web/src/client/hooks/useSSE.ts:48` (the client restates the server's
SSE payload, and unknown fields drop silently), and
`control-center/src/server/plugins/internal/FirstPartyPluginRuntimeRegistry.ts:1168`.

**Fix.** Export the list once beside its contract: `Schema.Literals([...]).literals`, the union's `.cases` or
`.guards`, `Object.keys(defaults)` typed by the schema, and a shared wire schema imported by both writer and reader.
For lists that must stay separate, add a test that the two agree. One PR per package, bug-carrying lists first.

### 2. Inline domain decisions (`name-domain-decisions`)

A rule such as "this PR is merged", "this owner is me" or "this status is retryable" is written out at each use,
so the copies disagree. Examples: `codecommit-core/src/CacheService/diff.ts:124`, `jira-clockify/src/cli/watch.ts:322`,
`control-center/src/server/plugins/codepipeline/CodePipelinePluginDefinition.ts:1601`, and
`control-center/src/domain/readiness/policy.ts:192`.

**Fix.** Name the decision once in the domain module (`isMerged(pr)`, `ownerLabel(issue, me)`), test it, and call
it everywhere. S per decision.

### 3. Exclusive phases as flags (`model-exclusive-phases-as-variants`)

Separate booleans and nullable fields describe states that exclude each other: popups, load/failed/ready, and
checkpoint phases. Readers then must remember every flag, and the key guard above forgot one. Examples:
`jira-clockify/src/tui/App.tsx:67`, `jira-clockify/src/services/TimerService.ts:49`, `jcf-web/src/client/weekReview.ts:75`,
`control-center/src/server/plugins/confluence/ConfluencePageAdapter.ts:243`,
`codecommit/src/tui/components/DetailsView.tsx:490` (parallel maps keyed by one id).

**Fix.** Use one `Schema.TaggedUnion` or `Data.taggedEnum` per workflow, with each phase's data on its variant, and
a single `AsyncResult`-style state for loads. Persisted shapes keep their format and convert at decode. M per
workflow.

### 4. `switch` dispatch (`dispatch-unions-exhaustively`)

408 `switch` statements. The rule exists and is already locked at `error` in 13 clean packages. Fix: use the union's
`$match`, `Match.tagsExhaustive` or a typed handler record, with a named fallback for open sets. One PR per
package, then add that package to the `oxlint.config.ts` lock list.

### 5. Raw tag checks on guarded unions (`prefer-union-variant-guards`)

1,230 `x._tag === "Lit"` checks whose tag name belongs to a union that has `.guards` or `$is` (matched by name per
package, so some are on a plain union that shares the name). Only one call site in the repo uses
`.guards.` today. Fix: use `Union.guards.Variant(x)` or `Union.$is("Variant")(x)`. The guards narrow the type and
name the owning union. An ast-grep rule could flag `$X._tag === "$T"` in packages whose unions are all guarded.

### 6. One module, several jobs (`give-each-job-its-own-module`)

Examples: `herdr-hub/src/http.ts:1966` (`startHttpServer` runs about 3,000 lines of gate, sessions, terminal relay,
routing and pairing in one closure), `codecommit-web/src/server/review/PullRequestReview.ts`,
`codecommit/src/tui/components/DetailsView.tsx:452`, `jira-clockify/src/services/ReconcileService.ts:194`,
`herdr-work/src/store.ts:330` (migrations in the store), and `codecommit-core/src/SandboxService/SandboxService.ts:339`.
Fix: move each job to a module named for it, behind a function, service or Layer. L, so one module per PR.

### 7. Steps with two jobs and hand-rolled combinators

`flatMap((x) => cond ? [f(x)] : [])` filters and transforms at once. Fix: `pipe(xs, Array.filter(guard), Array.map(f))`,
or `Array.map` then `Array.getSomes`. Alongside that, `Option.isSome(o) ? f(o.value) : null` ternaries and matches
reproduce `Option.map` + `getOrNull`, `Option.exists` and `getOrElse` (`herdr-hub/src/session-csrf.ts:71`,
`control-center/src/server/application/connectionOwnership.ts:107`). The vendored `use-named-combinators` rule
misses the ternary form, and an ast-grep rule can catch it and the empty-array `flatMap`.

### 8. Fakes above the boundary (`fake-effect-boundary-services`)

Tests replace the project's own AWS, Confluence and Clockify clients, which skips their codecs and error mapping.
Examples: `confluence-to-markdown/test/SyncEnginePush.test.ts:149`, `codecommit-core/test/PRService.refreshFetch.test.ts:89`,
`jira-clockify/src/testing/fakeHeadless.ts:1433`, `control-center/test/fixtures/readinessProviders.ts:180`. Fix:
give the client a layer that requires `HttpClient`, and script the responses in the test. L. Start where the
client has its own decode logic.

### 9. Effects run inside expressions (`sequence-effects-with-gen`)

`yield*` inside call arguments (321), object literals (263) and templates (11), and 30 pipes that chain two or more
`flatMap`/`andThen`/`tap` callbacks. Fix: bind each `yield*` to a name first, and turn chains into `Effect.gen`.
`effecttsgo/yield-in-call-argument` already exists in review-only mode and can be locked per package.

### 10. Hand-built tagged values (`derive-tagged-constructors`)

2,203 `{ _tag: "X", … }` literals, mostly on plain TypeScript unions. Fix: define the union once with
`Data.taggedEnum` or `Schema.TaggedUnion`, and construct through its cases. That also unlocks pattern 5. L. Do it
union by union, together with pattern 5.

### 11–19. Lower impact

- **Screen components (11).** `control-center/src/client/AgentPage.tsx:771`, `ServicesPage.tsx:1458`,
  `herdr-connect/src/client.tsx:776`, `jcf-web/src/client/App.tsx:336`. Extract each region into a named view.
- **Nested ternaries (12).** The rule exists and 11 packages are locked. Fix package by package, then lock.
- **Positional parameters (13).** Use an object for parameters past the subject, starting with same-typed pairs.
- **Array helpers (14).** Use `Array.isReadonlyArrayNonEmpty` / `Array.match` and folds. Precision is 11/15, since
  counts and hot paths are exempt.
- **Layout (15).** Mechanical work. `curly` and `separate-yields-from-the-return` have autofixes, and one PR per
  package keeps diffs reviewable.
- **Pipes (16), direct types (17), nullable models (18), comments (19).** Fix these when a module is touched for
  another reason. Pattern 18 needs judgment per module, because wire and persisted formats keep `null`.

### Traits with few findings

- **`keep-predicates-pure`.** Only 2 real cases: `jcf-web/src/client/calendarProjection.ts:302` and
  `control-center/src/client/services/connectionDetailReads.ts:25`.
- **`name-option-bindings-maybe`.** 15 cases. The detector only sees Options built inline, so this undercounts
  Options returned from services.
- **`qualify-variant-constructors` and `name-options-by-purpose`.** None and 2 respectively.
- **`make-data-types-pipeable`.** 1 case, `capability/src/Contract.ts:202`. Library types are mostly Schema classes.
- **`constrain-match-results-once`.** 5 cases, all S.

## Detector precision (cold Sonnet check, up to 15 random hits per trait)

| Trait                                                 | Hits | Confirmed / sampled | Estimated real |
| ----------------------------------------------------- | ---: | ------------------: | -------------: |
| `reserve-early-returns-for-guards`                    | 4240 |               15/15 |          ~4240 |
| `represent-missing-lookups-explicitly`                | 3260 |                5/15 |          ~1087 |
| `choose-pipes-by-step-count`                          | 2954 |               14/15 |          ~2757 |
| `derive-tagged-constructors`                          | 2203 |               15/15 |          ~2203 |
| `prefer-direct-types`                                 | 1640 |               11/15 |          ~1203 |
| `prefer-effect-array-helpers`                         | 1577 |               11/15 |          ~1156 |
| `separate-yields-from-the-return`                     | 1421 |               15/15 |          ~1421 |
| `prefer-union-variant-guards`                         | 1230 |               13/15 |          ~1066 |
| `avoid-nested-ternaries`                              | 1044 |               15/15 |          ~1044 |
| `separate-top-level-definitions`                      |  959 |               14/15 |           ~895 |
| `space-control-flow-by-phase`                         |  900 |               13/15 |           ~780 |
| `sequence-effects-with-gen`                           |  627 |                 8/8 |           ~627 |
| `dispatch-unions-exhaustively`                        |  408 |               15/15 |           ~408 |
| `name-parameters-with-an-object`                      |  398 |               12/15 |           ~318 |
| `sequence-effects-with-gen (ternary yield, disputed)` |  285 |                 0/7 |             ~0 |
| `give-each-step-one-job`                              |  251 |               13/15 |           ~218 |
| `explain-surprises-not-statements`                    |  157 |               14/15 |           ~147 |
| `name-option-bindings-maybe`                          |   15 |               14/15 |            ~14 |
| `keep-predicates-pure`                                |    3 |                 2/3 |             ~2 |

## Count table: package × trait

Raw detector hits plus verified judgment findings. Column key below the table. Packages with no Effect code are left out.

| Package                |   T1 |   T2 |  T3 |  T4 |  T5 |   T6 |  T7 |  T8 |  T9 | T10 | T11 | T12 | T13 | T14 | T15 | T16 | T17 | T18 | T19 |  T20 |  T21 |  T22 |  T23 |  T24 | T25 |  T26 | T27 | T28 | T29 | T30 | Total |
| ---------------------- | ---: | ---: | --: | --: | --: | ---: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | ---: | ---: | ---: | ---: | ---: | --: | ---: | --: | --: | --: | --: | ----: |
| control-center         |  322 | 1021 |   6 |   1 |  10 | 1027 | 180 |   2 |   4 |   8 |  89 |   1 |   · |   3 |   · |   5 |   5 |   · | 102 |  873 |  475 | 1017 | 1355 | 1392 | 250 |  655 | 391 | 126 | 298 |   2 |  9620 |
| herdr-hub              |  189 |  385 |   3 |   3 |   3 |  199 |  65 |   · |   3 |   3 |  31 |   · |   · |   3 |   · |   · |   4 |   1 |  39 |  160 |  111 |   91 |  368 |  578 | 162 |  162 |  53 |  32 | 149 |   6 |  2803 |
| codecommit-web         |   81 |  135 |   1 |   · |   8 |  102 |  27 |   3 |   · |   2 |   9 |   · |   · |   1 |   · |   1 |   · |   · |  26 |  123 |  188 |   13 |  202 |  306 |  55 |   70 |   4 |   9 |  51 |   · |  1417 |
| jira-clockify          |   31 |  217 |   1 |   1 |   5 |  118 |   6 |  70 |   3 |   2 |  25 |   · |   · |   3 |   · |   2 |   · |   · |  24 |   59 |  106 |    6 |  177 |  242 |  28 |   65 |  27 |  24 |  40 |   2 |  1284 |
| codecommit-core        |   22 |  296 |   · |   · |   5 |   31 |  10 |  66 |   2 |   2 |   2 |   · |   · |   · |   · |   1 |   1 |   · |  18 |   59 |   65 |   13 |  121 |  117 |  17 |   42 |  12 |   6 |  15 |   2 |   925 |
| herdr-connect          |   66 |   73 |   1 |   · |   · |   97 |  13 |   · |   · |   1 |  13 |   · |   · |   · |   · |   · |   · |   · |  27 |   45 |   66 |    · |  126 |  193 |  48 |   26 |   7 |   2 |  61 |   · |   865 |
| codecommit             |   53 |  107 |   1 |   · |   4 |  101 |  14 |   5 |   1 |   2 |   5 |   · |   · |   2 |   3 |   · |   1 |   · |  25 |   29 |   86 |    · |  110 |  225 |  17 |   29 |  12 |   1 |  27 |   · |   860 |
| herdr-work             |   32 |   51 |   1 |   · |   · |  153 |   5 |   · |   · |   1 |   9 |   · |   · |   · |   2 |   · |   · |   · |  17 |   32 |   65 |   26 |   81 |  144 |  74 |   36 |   4 |  21 |  44 |   · |   798 |
| confluence-to-markdown |    7 |  110 |   · |   · |   2 |   17 |   8 |   8 |   1 |   2 |   1 |   · |   · |   2 |   1 |   · |   · |   · |  24 |    7 |   97 |    · |   56 |  168 |  23 |   32 |   8 |  16 |  12 |   1 |   603 |
| alchemy-console        |   21 |   59 |   1 |   · |   2 |   74 |   1 |   · |   3 |   · |   · |   · |   · |   · |   · |   1 |   · |   · |   4 |    9 |   28 |   29 |   62 |  118 |  44 |   52 |  17 |   3 |  23 |   · |   551 |
| agent-usage            |   27 |   75 |   1 |   · |   3 |   40 |  12 |   · |   1 |   · |   9 |   · |   · |   1 |   · |   1 |   4 |   · |  18 |   16 |   30 |    · |  110 |  116 |   7 |   35 |   7 |   1 |  25 |   · |   539 |
| rly                    |   47 |    · |   · |   · |   · |    8 |   7 |   · |   · |   · |   2 |   1 |   · |   · |   · |   · |   · |   · |  16 |   43 |   58 |    · |   62 |  192 |  59 |    · |   · |   · |  18 |   · |   513 |
| jcf-web                |   42 |   26 |   4 |   · |   2 |   42 |   4 |   1 |   · |   · |   8 |   1 |   · |   2 |   · |   2 |   · |   · |  11 |   41 |   25 |    · |   60 |   74 |   6 |   31 |  10 |   7 |  23 |   · |   422 |
| review                 |   28 |    · |   · |   · |   2 |   50 |  10 |   · |   · |   1 |  18 |   · |   · |   · |   · |   · |   · |   · |   8 |    8 |   36 |    · |   62 |   67 |  18 |    1 |   · |   1 |  23 |   · |   333 |
| jira-cli               |    4 |   27 |   · |   · |   2 |    7 |   · |   6 |   1 |   1 |   3 |   · |   · |   1 |   · |   · |   · |   · |   1 |   14 |   37 |    · |   46 |   43 |  20 |    8 |   1 |   2 |   3 |   · |   227 |
| sandbox-pool           |    5 |   24 |   · |   · |   · |   21 |   4 |   · |   · |   · |   2 |   · |   · |   · |   · |   · |   · |   · |   3 |    9 |    6 |   20 |   40 |   26 |   · |   19 |  10 |   3 |   9 |   · |   201 |
| relay-product          |   11 |   14 |   · |   · |   2 |   36 |  12 |   · |   · |   · |   2 |   · |   · |   2 |   · |   · |   · |   · |   2 |   13 |   11 |    1 |   33 |   28 |   2 |    5 |   · |   · |   4 |   · |   178 |
| atlassian-common       |    4 |   67 |   · |   · |   2 |    · |   3 |   1 |   · |   · |   · |   · |   · |   · |   · |   1 |   · |   · |   3 |    4 |   13 |    · |   25 |   19 |   1 |   24 |   3 |   2 |   4 |   · |   176 |
| herdr-fleet            |    9 |   23 |   · |   · |   1 |    9 |   4 |   · |   · |   · |   · |   · |   · |   · |   1 |   · |   · |   1 |   2 |    8 |    9 |    1 |   36 |   18 |  15 |   16 |  11 |   1 |   9 |   · |   174 |
| herdr-usage            |   14 |    8 |   1 |   · |   · |    2 |   1 |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   3 |   15 |   18 |    · |   17 |   19 |   6 |   10 |   4 |   · |  10 |   · |   128 |
| herdr-monitor          |    1 |   17 |   · |   · |   · |    5 |   4 |   · |   · |   · |   2 |   · |   · |   · |   · |   · |   · |   · |   1 |    3 |    3 |    · |   12 |   25 |  21 |    4 |  18 |   1 |   9 |   1 |   127 |
| herdr-coordinator      |    1 |   17 |   · |   · |   · |    · |   1 |   · |   · |   1 |   · |   · |   · |   · |   · |   · |   · |   · |   1 |    6 |    5 |    · |   38 |    6 |  18 |   17 |   2 |   6 |   8 |   · |   127 |
| design-conformance     |    8 |    6 |   · |   · |   1 |    · |   · |   · |   · |   · |   1 |   · |   · |   · |   · |   · |   · |   · |   5 |    9 |    6 |    8 |    1 |   20 |  35 |    6 |   3 |   3 |   9 |   · |   121 |
| relay                  |    5 |   19 |   · |   · |   · |   25 |   5 |   · |   · |   1 |  10 |   · |   · |   1 |   · |   · |   · |   · |   6 |    2 |    4 |    2 |    · |   11 |   · |    6 |   1 |   · |   3 |   1 |   102 |
| hub-app                |    · |   25 |   · |   · |   1 |    2 |   2 |   · |   1 |   · |   · |   · |   · |   · |   · |   · |   · |   · |   4 |   12 |    · |    · |   12 |   10 |   1 |    9 |   2 |   6 |   5 |   · |    92 |
| ai-runtime             |    · |   14 |   · |   · |   · |   17 |   1 |   · |   · |   · |   · |   · |   · |   1 |   · |   · |   · |   · |   · |   13 |    6 |    3 |   10 |    2 |   5 |    6 |   4 |   3 |   2 |   · |    87 |
| browser-pairing        |    4 |   23 |   · |   · |   1 |    7 |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   1 |    3 |    1 |    · |    2 |   21 |   5 |   11 |   5 |   · |   3 |   · |    87 |
| codecommit-mock        |    1 |    6 |   · |   · |   1 |    8 |   1 |   · |   · |   · |   1 |   · |   · |   · |   · |   · |   · |   · |   · |    3 |    · |    · |    5 |   17 |  16 |    7 |   1 |   · |   3 |   · |    70 |
| control-center-sql     |    2 |   42 |   · |   · |   · |    · |   1 |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |    · |    1 |    · |    5 |    2 |   2 |    · |   · |   · |   6 |   · |    61 |
| ai-codex               |    1 |   17 |   · |   · |   1 |    · |   2 |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   1 |    7 |    8 |    · |    · |    3 |   · |    9 |   · |   4 |   1 |   · |    54 |
| ai-claude              |    3 |    8 |   · |   · |   2 |    · |   1 |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   1 |    9 |    8 |    · |    · |   10 |   1 |    6 |   1 |   · |   2 |   · |    52 |
| notify-core            |    · |   17 |   · |   · |   · |    2 |   · |   · |   · |   · |   5 |   · |   · |   · |   · |   · |   · |   · |   2 |    1 |    3 |    · |    · |    8 |   · |    4 |   4 |   · |   1 |   · |    47 |
| notify-jira            |    · |    · |   · |   · |   · |    · |   · |   · |   · |   · |   2 |   · |   · |   · |   · |   · |   · |   · |   1 |    · |    1 |    · |   20 |   10 |   · |    3 |   2 |   3 |   · |   · |    42 |
| notify-codecommit      |    2 |    · |   · |   · |   · |    · |   2 |   · |   · |   · |   2 |   · |   · |   · |   · |   · |   · |   · |   2 |    1 |    · |    · |    1 |    5 |   · |    2 |   · |   · |   · |   · |    17 |
| notify                 |    · |    8 |   · |   · |   · |    · |   2 |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |    · |    · |    · |    · |    2 |   · |    1 |   · |   2 |   · |   · |    15 |
| herdr-tailscale        |    · |    4 |   · |   · |   · |    · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |    · |    · |    · |    3 |    · |   2 |    3 |   1 |   · |   · |   · |    13 |
| agent-skills           |    1 |    1 |   · |   · |   2 |    · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |    · |    · |    · |    · |    2 |   · |    3 |   · |   · |   · |   1 |    10 |
| capability             |    · |    2 |   · |   · |   · |    3 |   · |   · |   · |   · |   · |   · |   1 |   · |   · |   · |   · |   · |   · |    · |    1 |    · |    · |    · |   · |    1 |   2 |   · |   · |   · |    10 |
| clockify-api-client    |    · |    4 |   · |   · |   · |    · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |    2 |    · |    · |    2 |    · |   · |    1 |   · |   · |   · |   · |     9 |
| bounded-io             |    · |    3 |   · |   · |   · |    · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |    · |    · |    · |    · |    1 |   · |    · |   · |   · |   · |   · |     4 |
| jira-api-client        |    · |    1 |   · |   · |   · |    · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |    1 |    · |    · |    · |    · |   · |    1 |   · |   · |   · |   · |     3 |
| hub-app-fixture        |    · |    1 |   · |   · |   · |    · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |    · |    · |    · |    · |    · |   1 |    1 |   · |   · |   · |   · |     3 |
| confluence-api-client  |    · |    1 |   · |   · |   · |    · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |    1 |    · |    · |    · |    · |   · |    1 |   · |   · |   · |   · |     3 |
| notify-macos           |    · |    · |   · |   · |   · |    · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |   · |    · |    · |    · |    · |    · |   · |    1 |   · |   · |   · |   · |     1 |
| **Total**              | 1044 | 2954 |  21 |   5 |  62 | 2203 | 408 | 162 |  20 |  27 | 251 |   3 |   1 |  22 |   7 |  14 |  15 |   2 | 398 | 1640 | 1577 | 1230 | 3260 | 4240 | 959 | 1421 | 627 | 285 | 900 |  16 | 23774 |

Key: T1 = `avoid-nested-ternaries`, T2 = `choose-pipes-by-step-count`, T3 = `compose-views-by-visible-role`, T4 = `constrain-match-results-once`, T5 = `declare-each-list-once`, T6 = `derive-tagged-constructors`, T7 = `dispatch-unions-exhaustively`, T8 = `explain-surprises-not-statements`, T9 = `fake-effect-boundary-services`, T10 = `give-each-job-its-own-module`, T11 = `give-each-step-one-job`, T12 = `keep-predicates-pure`, T13 = `make-data-types-pipeable`, T14 = `model-exclusive-phases-as-variants`, T15 = `name-composed-definitions`, T16 = `name-domain-decisions`, T17 = `name-option-bindings-maybe`, T18 = `name-options-by-purpose`, T19 = `name-parameters-with-an-object`, T20 = `prefer-direct-types`, T21 = `prefer-effect-array-helpers`, T22 = `prefer-union-variant-guards`, T23 = `represent-missing-lookups-explicitly`, T24 = `reserve-early-returns-for-guards`, T25 = `separate-top-level-definitions`, T26 = `separate-yields-from-the-return`, T27 = `sequence-effects-with-gen`, T28 = `sequence-effects-with-gen (ternary yield, disputed)`, T29 = `space-control-flow-by-phase`, T30 = `use-named-combinators`.

## Per package

Per trait: count, then up to three representative lines. `scan.mjs` lists every detector hit. Verified judgment findings are listed in full.

### control-center

- `reserve-early-returns-for-guards` 1392: `api/plugins.ts:44`, `domain/prReview.ts:49`, `server/auth/AuthRepository.ts:276`
- `represent-missing-lookups-explicitly` 1355: `api/agent.ts:207`, `domain/normalizedIssue.ts:78`, `server/persistence/repositories/governed-action/read.ts:316`
- `derive-tagged-constructors` 1027: `client/AgentPage.tsx:579`, `domain/prReviewReconciliation.ts:173`, `server/governance/internal/execution-store/reconciliation-outcome.ts:77`
- `choose-pipes-by-step-count` 1021: `api/agent.ts:894`, `server/auth/Auth.ts:326`, `server/persistence/repositories/governed-action/transaction.ts:91`
- `prefer-union-variant-guards` 1017: `client/AgentPage.tsx:526`, `domain/deliveryGraph.ts:575`, `server/application/relationshipInference.ts:302`
- `prefer-direct-types` 873: `client/AgentPage.tsx:406`, `server/api/ApplicationServices.ts:595`, `server/persistence/Persistence.ts:511`
- `separate-yields-from-the-return` 655: `client/portfolio/usePortfolioSnapshot.ts:122`, `server/application/releaseAgent.ts:178`, `server/persistence/repositories/governed-action/read.ts:173`
- `prefer-effect-array-helpers` 475: `api/plugins.ts:48`, `client/services/ConnectionAdministration.tsx:154`, `server/http/security/UrlPolicy.ts:43`
- `sequence-effects-with-gen` 391: `client/items/authorizedShareTransport.ts:69`, `server/application/releaseSynchronization.ts:248`, `server/persistence/repositories/pluginRuntimeRepository.ts:153`
- `avoid-nested-ternaries` 322: `client/AgentPage.tsx:672`, `client/services/ProviderAccountCard.tsx:265`, `server/application/pullRequestReviews.ts:130`
- `space-control-flow-by-phase` 298: `client/AgentPage.tsx:140`, `server/application/normalizedPluginPageMaterialization.ts:1308`, `server/persistence/repositories/governed-action/write.ts:129`
- `separate-top-level-definitions` 250: `api/codepipeline.ts:52`, `server/application/pluginAdministration.ts:111`, `server/plugins/codecommit/CodeCommitPluginDefinition.ts:367`
- `dispatch-unions-exhaustively` 180: `client/AgentPage.tsx:254`, `client/releases/presentReleaseWorkset.ts:198`, `server/application/releaseAgentJobs.ts:66`
- `sequence-effects-with-gen (ternary yield, disputed)` 126: `client/timeline/useTimeline.ts:47`, `server/application/portfolioSnapshots.ts:316`, `server/persistence/repositories/pluginRuntimeRepository.ts:747`
- `name-parameters-with-an-object` 102: `client/entities/presentWorkspaceEntity.ts:349`, `domain/workspaceSettings.ts:215`, `server/persistence/repositories/delivery-graph/rows.ts:170`
- `give-each-step-one-job` 89: `client/command/CommandSearch.tsx:73`, `client/services/AwsAccountSetupForm.tsx:538`, `server/application/readinessFacts.ts:300`
- `name-option-bindings-maybe` 5: `server/cli.ts:488`, `server/cli.ts:506`, `server/dataRootDefault.ts:46`
- `keep-predicates-pure` 1: `client/services/connectionDetailReads.ts:25`

| Trait                                | Where                                                                                | Finding                                                                                                                                                                                                                            | Fix                                                                                                                                          | Size |
| ------------------------------------ | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| `compose-views-by-visible-role`      | `client/AgentPage.tsx:771`                                                           | One return renders every region of the agent page, so no region can be read or changed alone.                                                                                                                                      | Split into named region components for header, conversation, composer and publication.                                                       | M    |
| `compose-views-by-visible-role`      | `client/entities/PullRequestReviewPanel.tsx:419`                                     | One component renders status, findings, suggestions and actions in a single tree.                                                                                                                                                  | Extract one component per visible region.                                                                                                    | M    |
| `compose-views-by-visible-role`      | `client/items/ItemsPage.tsx:152`                                                     | Filters, list, empty and error regions share one component body.                                                                                                                                                                   | Extract the filter bar and the result list.                                                                                                  | M    |
| `compose-views-by-visible-role`      | `client/services/AwsAccountSetupForm.tsx:585`                                        | Every setup step renders from one tree.                                                                                                                                                                                            | Extract a component per step.                                                                                                                | M    |
| `compose-views-by-visible-role`      | `client/services/ServicesPage.tsx:1458`                                              | The whole provider card list is built inline inside a very large page component.                                                                                                                                                   | Extract a ProviderCard component and a list component.                                                                                       | M    |
| `compose-views-by-visible-role`      | `client/settings/ReleaseTargetsEditor.tsx:108`                                       | A whole editable mapping row is written inline in the list map.                                                                                                                                                                    | Extract a ReleaseTargetRow component.                                                                                                        | M    |
| `constrain-match-results-once`       | `server/runtime/ServerLifecycle.ts:235`                                              | Both Option.match branches annotate ServerDrainResult separately.                                                                                                                                                                  | Annotate drainWithin return type (or Option.match type parameter) once.                                                                      | S    |
| `declare-each-list-once`             | `client/releases/presentReleaseWorkset.ts:101`                                       | "Review not requested" matches "requested" and shows as in progress; a drifted copy lives in presentWorkspaceItems.ts. **Bug:** "passed" is positive in release work but in-progress in Items; the lists drifted.                  | Carry the tone with the typed status and map it once exhaustively.                                                                           | M    |
| `declare-each-list-once`             | `domain/deliveryGraph.ts:341`                                                        | A new entity kind can be missing from relationship endpoints without a type error.                                                                                                                                                 | Derive the list from the DeliveryEntityKind schema literals.                                                                                 | S    |
| `declare-each-list-once`             | `domain/governedAction/model.ts:327`                                                 | GovernedActionEnvelopeV1 repeats three of the four material checks and drops the releasePublication supported-action filter, and the persistence codec decodes with V1.                                                            | Declare the checks once and apply the same list to both structs.                                                                             | S    |
| `declare-each-list-once`             | `domain/readiness/policy.ts:34`                                                      | The same kind list is typed again in policy.ts and readiness/model.ts.                                                                                                                                                             | Export one literals schema and use its members.                                                                                              | S    |
| `declare-each-list-once`             | `server/application/awsRegionDiscovery.ts:108`                                       | Already drifted: awsResourceDiscovery.ts:86 and CodePipelineReadProvider also treat SlowDown and RequestLimitExceeded as throttling, so region discovery reports those as unavailable.                                             | Move the denied/throttled/timeout/credential tag sets and classifiers into one AWS error module used by all three adapters.                  | M    |
| `declare-each-list-once`             | `server/application/manualPluginSynchronization.ts:111`                              | The 11 tags are hand-listed here and in releaseSynchronization.ts:37; a new PluginFailure member compiles but is silently not treated as a plugin failure in either.                                                               | Export one isPluginFailure from plugins/failures.ts derived from the class union (Schema.Union of the failure classes) and delete both sets. | S    |
| `declare-each-list-once`             | `server/persistence/repositories/readiness/rows.ts:140`                              | The readiness invalidation reason lists (rows.ts:140 and :153) repeat contract.ts:362 and :374, so a new reason added to the contract fails row decoding at read time.                                                             | Export the two reason schemas from contract.ts and use them in rows.ts.                                                                      | S    |
| `declare-each-list-once`             | `server/persistence/repositories/timelineRepository.ts:95`                           | The row schema repeats domain TimelineService (domain/timeline.ts:18) and can fall out of step when a provider is added.                                                                                                           | Use Schema.NullOr(TimelineService).                                                                                                          | S    |
| `declare-each-list-once`             | `server/plugins/codepipeline/CodePipelinePluginDefinition.ts:226`                    | ACTION_KINDS repeats the CodePipelineActionKind union directly above it, so a new action kind can type-check yet be rejected at runtime.                                                                                           | Declare Schema.Literals once and derive both the type and the membership guard from it.                                                      | S    |
| `declare-each-list-once`             | `server/plugins/internal/FirstPartyPluginRuntimeRegistry.ts:1168`                    | Each provider layer (codecommit, codepipeline, jira, confluence, clockify) hand-lists expectedKeys that must match the field lists in plugins/catalog/firstPartyServiceCatalog.ts, or requireExactKeys rejects stored connections. | Derive expected keys from the catalog field list per provider, with explicit per-auth-mode and legacy-generation exceptions.                 | M    |
| `explain-surprises-not-statements`   | `client/portfolio/presentPortfolio.ts:581`                                           | The comment does not describe the declaration under it.                                                                                                                                                                            | Move it back to its declaration or delete it.                                                                                                | S    |
| `explain-surprises-not-statements`   | `client/services/ServicesPage.tsx:619`                                               | The comment above NO_AWS_PROFILES describes a different declaration.                                                                                                                                                               | Move it back to its declaration or delete it.                                                                                                | S    |
| `fake-effect-boundary-services`      | `packages/control-center/test/application/manual-plugin-synchronization.test.ts:559` | An integration test of manual sync hand-implements every JiraReadProvider method, skipping request building, response decoding and error mapping in makeJiraReadProvider.                                                          | Provide a scripted HttpClient to the real Jira client and provider, as jira-read-provider.test.ts does.                                      | M    |
| `fake-effect-boundary-services`      | `packages/control-center/test/application/manual-plugin-synchronization.test.ts:204` | The Confluence sync path runs against a stubbed ConfluencePageClient, so wire schemas and failure mapping are not exercised with the sync.                                                                                         | Build the real ConfluencePageClient over a scripted HttpClient.                                                                              | M    |
| `fake-effect-boundary-services`      | `packages/control-center/test/fixtures/readinessProviders.ts:180`                    | ReadClient.live runs on HttpClient via distilled, so mocking CodeCommitReadClient skips its decoding and pagination that readiness depends on.                                                                                     | Provide ReadClient.live with fake credentials and a scripted HttpClient, as aws-region-discovery.test.ts does.                               | M    |
| `fake-effect-boundary-services`      | `packages/control-center/test/plugins/first-party-runtime.test.ts:1058`              | Hand-written CodePipelineReadClient services bypass the live client decoding, budgets and error classification inside runtime composition tests.                                                                                   | Use CodePipelineReadClient.live over a scripted HttpClient, matching the Clockify cases in the same file.                                    | L    |
| `give-each-job-its-own-module`       | `client/AgentPage.tsx:140`                                                           | Path-to-context rules live inside the page component module.                                                                                                                                                                       | Move them to an agentPageContext module.                                                                                                     | M    |
| `give-each-job-its-own-module`       | `client/entities/useOpenConfluenceSynchronization.ts:58`                             | The hook module also owns the cross-tab coordination schema and storage.                                                                                                                                                           | Move cross-tab coordination into its own module.                                                                                             | M    |
| `give-each-job-its-own-module`       | `client/services/ServicesPage.tsx:130`                                               | Provider-family rules live in the view module.                                                                                                                                                                                     | Move them to a pure providerFamilies module.                                                                                                 | M    |
| `give-each-job-its-own-module`       | `server/agent/internal/PrReviewTaskExecutor.ts:478`                                  | The 1451-line executor also owns diff intervals, anchor resolution and evidence checking (about lines 380-720), rules that cannot be read or tested on their own.                                                                  | Move revision-evidence validation into PrReviewEvidence.ts, leaving the executor to run providers and wire results.                          | M    |
| `give-each-job-its-own-module`       | `server/agent/internal/PrReviewTaskExecutor.ts:142`                                  | Provider output-schema flattening is a format concern mixed into execution code.                                                                                                                                                   | Move flattenJsonSchemaAllOf, nativeOutputSchema and nativeTargetedOutputSchema into a NativeReviewOutputSchema module.                       | S    |
| `give-each-job-its-own-module`       | `server/application/pluginAdministration.ts:249`                                     | Which credentials each Atlassian auth mode needs and when an OAuth profile is valid are decided here (lines 155-300) and again in FirstPartyPluginRuntimeRegistry, so accept-at-setup and load-at-runtime can disagree.            | Put one AtlassianAuthentication decoder and profile check in plugins/atlassian and use it from both.                                         | M    |
| `give-each-job-its-own-module`       | `server/application/releaseSynchronization.ts:78`                                    | isPluginFailure, safeFailureMessage and failureHealth are copied between releaseSynchronization and manualPluginSynchronization, so user-visible failure wording and health shape can diverge.                                     | Move them into one pluginSyncFailure module (or plugins/failures.ts) and import from both.                                                   | M    |
| `give-each-job-its-own-module`       | `server/plugins/jira/JiraReadPlugin.ts:423`                                          | withTimeout is byte-identical in four Jira/Clockify modules, so a change to timeout failure mapping needs four edits.                                                                                                              | Export it once beside retryPolicy.ts and import it.                                                                                          | S    |
| `model-exclusive-phases-as-variants` | `client/AgentPage.tsx:1451`                                                          | A failed catalog load renders as still pending forever.                                                                                                                                                                            | Pass the catalog tag through and render the failed case.                                                                                     | S    |
| `model-exclusive-phases-as-variants` | `client/settings/WorkspaceSettingsPage.tsx:143`                                      | null means both loading and failed, so a failed load has no state of its own. **Bug:** While the catalogue is still loading, the editor says "Pipeline catalogue unavailable".                                                     | Hold a Loading \| Failed \| Ready union.                                                                                                     | S    |
| `model-exclusive-phases-as-variants` | `server/plugins/confluence/ConfluencePageAdapter.ts:243`                             | Initial, resuming, bounded-resume and completed-with-expected-prefix checkpoints are six independent nullable/boolean fields, so impossible mixes type-check and every reader re-derives the phase.                                | Decode the persisted string into a tagged union (Initial, Resume, BoundedResume, Completed) with per-variant data; keep the stored format.   | M    |
| `name-domain-decisions`              | `client/entities/useOpenConfluenceSynchronization.ts:178`                            | A multi-clause freshness decision is inline in an effect.                                                                                                                                                                          | Name the predicate as a pure function.                                                                                                       | S    |
| `name-domain-decisions`              | `domain/prReviewReconciliation.ts:145`                                               | Both branches of the ternary yield the same value, so the intended rule is unreadable.                                                                                                                                             | Collapse it into one named predicate with the intended outcomes.                                                                             | S    |
| `name-domain-decisions`              | `domain/readiness/policy.ts:192`                                                     | Which definitions are mandatory is decided by the same inline expression in more than one place.                                                                                                                                   | Name it isMandatoryDefinition and reuse it.                                                                                                  | S    |
| `name-domain-decisions`              | `server/application/pluginAdministration.ts:637`                                     | Whether a discovered identity is a workspace, user or account is a per-provider rule buried in the connection-test handler, and a new provider silently becomes "account".                                                         | Name it identityKind(providerId, discovery) with an exhaustive per-provider mapping next to identityLabel.                                   | S    |
| `name-domain-decisions`              | `server/plugins/codepipeline/CodePipelinePluginDefinition.ts:1601`                   | The rule "which executions may be retried" is inlined at propose time and again at execute time (line 1842).                                                                                                                       | Declare isRetryableExecutionStatus once and call it from both.                                                                               | S    |
| `use-named-combinators`              | `server/application/connectionOwnership.ts:107`                                      | Same hand-rolled unwrap appears in pluginSynchronizationAuthority.ts:38 and pluginConfigurationRepository.ts:217.                                                                                                                  | pipe(configuration, Option.map((c) => c.revision), Option.getOrNull).                                                                        | S    |
| `use-named-combinators`              | `server/application/pluginAdministration.ts:1414`                                    | The current-revision default is hand-rolled three times here (1414, 1569, 1841) and a fourth time as Option.match at 1763.                                                                                                         | Name a revisionOf(current) using Option.map plus Option.getOrElse(() => 0).                                                                  | S    |

### herdr-hub

- `reserve-early-returns-for-guards` 578: `activity-history.tsx:289`, `code-review-workspace.tsx:282`, `internal/hub-module-links.ts:31`
- `choose-pipes-by-step-count` 385: `app-module-view.tsx:105`, `code-reference-store.ts:74`, `internal/relay-cli.ts:134`
- `represent-missing-lookups-explicitly` 368: `activity-history.tsx:12`, `fleetctl-submission.ts:10`, `operations.ts:38`
- `derive-tagged-constructors` 199: `approval-client.tsx:502`, `fleet-failure-routes.ts:118`, `sandbox-store.ts:137`
- `avoid-nested-ternaries` 189: `approval-app-view.tsx:44`, `countdown-view.tsx:130`, `sandboxes-module-view.tsx:190`
- `separate-top-level-definitions` 162: `approval-client.tsx:162`, `blocked-push-model.ts:102`, `internal/host-resources/parsers.ts:20`
- `separate-yields-from-the-return` 162: `approval-client.tsx:249`, `host-resources.ts:240`, `internal/host-resources/previews.ts:64`
- `prefer-direct-types` 160: `activity-history.tsx:13`, `http.ts:396`, `sandboxes-module-view.tsx:49`
- `space-control-flow-by-phase` 149: `activity-history.tsx:176`, `connect-module-view.tsx:36`, `internal/fleetctl-cli.ts:151`
- `prefer-effect-array-helpers` 111: `activity-history.tsx:465`, `countdown-view.tsx:844`, `internal/fleetctl-cli.ts:202`
- `prefer-union-variant-guards` 91: `app-module-view.tsx:294`, `connect-module-view.tsx:78`, `sandboxes-module-view.tsx:409`
- `dispatch-unions-exhaustively` 65: `activity-history.tsx:46`, `fleetctl.ts:243`, `sandbox-jobs.ts:302`
- `sequence-effects-with-gen` 53: `apps/cli-token.ts:33`, `host-resources.ts:455`, `internal/session-routes.ts:186`
- `name-parameters-with-an-object` 39: `app-module-view.tsx:86`, `http.ts:469`, `operations.ts:120`
- `sequence-effects-with-gen (ternary yield, disputed)` 32: `approval-client.tsx:280`, `fleetctl.ts:138`, `http.ts:4543`
- `give-each-step-one-job` 31: `app-module-view.tsx:291`, `fleet-failures.ts:76`, `internal/host-resources/parsers.ts:276`
- `name-option-bindings-maybe` 4: `apps/cli.ts:177`, `apps/cli.ts:317`, `apps/npm.ts:455`

| Trait                                | Where                                            | Finding                                                                                                                                                                                | Fix                                                                                                                                    | Size |
| ------------------------------------ | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| `compose-views-by-visible-role`      | `approval-client.tsx:450`                        | DashboardApp is about 390 lines mixing pull-to-refresh gesture handling, decisions and layout.                                                                                         | Extract the pull-to-refresh hook and the workspace region view.                                                                        | M    |
| `compose-views-by-visible-role`      | `countdown-view.tsx:525`                         | ApprovalsCountdown is about 500 lines mixing header, pending rows and decided rows.                                                                                                    | Extract `PendingRow`, `PendingList` and `DecidedList` views.                                                                           | M    |
| `compose-views-by-visible-role`      | `resources-module-view.tsx:127`                  | HostResourcesView is about 470 lines of heading, states and tables in one tree.                                                                                                        | Extract heading, alternative states and each table into named views.                                                                   | M    |
| `constrain-match-results-once`       | `apps/npm.ts:328`                                | The Effect type is annotated on the enclosing callback and again on a branch.                                                                                                          | Keep one annotation on the function contract and drop the branch one.                                                                  | S    |
| `constrain-match-results-once`       | `relay/mount.ts:147`                             | Both match branches repeat the same tuple annotation to force agreement, which hides a wrong branch behind its own claim.                                                              | Type the `modifyEffect`/match result once and let the branches infer.                                                                  | S    |
| `constrain-match-results-once`       | `sandbox-jobs.ts:386`                            | Both branches are annotated `SweepOutcome` to force a common type.                                                                                                                     | State the result type once on the combinator or binding.                                                                               | S    |
| `declare-each-list-once`             | `activity-history.tsx:181`                       | A new work.* job kind would silently drop out of the Work activity filter.                                                                                                             | Use `isWorkJobKind(record.payload.kind)` from herdr-fleet.                                                                             | S    |
| `declare-each-list-once`             | `internal/fleetctl-cli.ts:183`                   | `jobKinds` is typed `ReadonlyArray<string>`, so it can drift from the JobPayload union in usage text and unknown-kind errors without a compile error.                                  | Derive it from the JobPayload schema members (or a `satisfies Record<JobPayload['kind'], …>` table).                                   | S    |
| `declare-each-list-once`             | `internal/route-families.ts:41`                  | http.ts dispatches on its own literal paths while the access gate 404s any path this table does not name, so adding or renaming a route needs two hand-synced edits.                   | Declare one route table (path, method, family) and have both the gate and the http.ts dispatcher read it.                              | L    |
| `fake-effect-boundary-services`      | `packages/herdr-hub/test/apps-cli.test.ts:52`    | `HubClient` is stubbed whole and no test calls `makeHubClient`, so its token reading, URLs and decoding never run in the CLI tests.                                                    | Build the real `makeHubClient` over a scripted `HttpClient`/`FileSystem` and assert the requests.                                      | M    |
| `fake-effect-boundary-services`      | `packages/herdr-hub/test/http.test.ts:1968`      | A hand-written TailscaleClient skips the CLI invocation and decoding that sit on `ChildProcessSpawner`.                                                                                | Use the real `Tailscale.layer` with a scripted spawner.                                                                                | S    |
| `fake-effect-boundary-services`      | `packages/herdr-hub/test/relay-open.test.ts:105` | `RelayProbe` is stubbed although the same layer already fakes the spawner it is built on, so launch tests skip the probe's wiring.                                                     | Provide `RelayProbe.layer` over a scripted `HttpClient` and spawner.                                                                   | M    |
| `give-each-job-its-own-module`       | `code-module-view.tsx:49`                        | The same visibilitychange subscribe/refresh effect is hand-written in four views (also resources, today, usage page).                                                                  | Extract one `useDocumentVisible`/`useRefreshWhenVisible` hook.                                                                         | M    |
| `give-each-job-its-own-module`       | `http.ts:1966`                                   | startHttpServer runs about 3000 lines holding gate, approval-proof sessions, terminal websocket relay, routing and LAN pairing in one closure, so no part can be read or tested alone. | Move approval-proof sessions, terminal relay, pairing handlers and route families into their own modules taking explicit dependencies. | L    |
| `give-each-job-its-own-module`       | `sandboxes-module-view.tsx:212`                  | The view copies the pool's extend clamp ('The same clamp as `extend`'), so the shown end time drifts if the pool rule changes.                                                         | Export the clamp from sandbox-pool's lease module and call it from both.                                                               | S    |
| `model-exclusive-phases-as-variants` | `approval-client.tsx:484`                        | `busyJobId` always equals `sendingDecision?.jobId`, yet both are set and cleared by hand and can disagree.                                                                             | Keep only the in-flight decision and derive `busyJobId` from it.                                                                       | S    |
| `model-exclusive-phases-as-variants` | `http.ts:449`                                    | PeerTarget's nine URLs are null exactly when the peer has no address, so every consumer must re-check each one and a half-populated peer type-checks.                                  | Make it `address: null \| { approvalUrl, pendingUrl, … }` (or a Reachable/Unaddressed union) built once from the address.              | M    |
| `model-exclusive-phases-as-variants` | `resources-view-model.ts:14`                     | `loading`, `reachable` and a nullable snapshot allow combinations the view never intends and must order its checks around.                                                             | Model as `Loading \| Loaded{snapshot} \| Unreachable{last: snapshot\|null}`.                                                           | M    |
| `name-options-by-purpose`            | `apps/supervisor.ts:67`                          | Supervisor timing uses `*Millis` numbers named for mechanism while sibling apps modules take `Duration` `*Timeout` options, so one concept has two shapes.                             | Use `Duration.Duration` fields named `listenTimeout`, `stopTimeout`, `probeInterval`, `probeTimeout`.                                  | M    |
| `use-named-combinators`              | `apps/main.ts:29`                                | `onNone: false` plus a predicate on the value is `Option.exists`.                                                                                                                      | Use `Option.exists`.                                                                                                                   | S    |
| `use-named-combinators`              | `internal/agent-task-work.ts:76`                 | Hand-written success check duplicates a library combinator.                                                                                                                            | Use `Result.getOrUndefined`.                                                                                                           | S    |
| `use-named-combinators`              | `sandbox-jobs.ts:386`                            | An annotated `Option.match` with an identity `onSome` reads as a decision where there is only a default.                                                                               | Use `Option.getOrElse((): SweepOutcome => 'idle')`.                                                                                    | S    |
| `use-named-combinators`              | `sandboxes-module-view.tsx:1800`                 | Reading `_tag` by hand hides that this is just a null conversion.                                                                                                                      | Use `Option.getOrNull`.                                                                                                                | S    |
| `use-named-combinators`              | `session-csrf.ts:71`                             | `onNone: false` plus a predicate on the value is `Option.exists`, spelled out in a security check.                                                                                     | Use `Option.exists(predicate)`.                                                                                                        | S    |
| `use-named-combinators`              | `stacks-module-view.tsx:537`                     | Reading `_tag` by hand hides that this is just a null conversion.                                                                                                                      | Use `Option.getOrNull`.                                                                                                                | S    |

### codecommit-web

- `reserve-early-returns-for-guards` 306: `client/atoms/runtime.ts:30`, `client/components/review-queue-state.ts:17`, `client/ownerSession.ts:44`
- `represent-missing-lookups-explicitly` 202: `client/atoms/app.ts:42`, `client/components/pr-review-workspace.tsx:807`, `client/hooks/useSSE.ts:115`
- `prefer-effect-array-helpers` 188: `client/codecommit-route.ts:20`, `client/components/pr-detail.tsx:556`, `client/components/search-bar-view.tsx:36`
- `choose-pipes-by-step-count` 135: `client/atoms/app.ts:288`, `server/handlers/notifications-live.ts:200`, `server/internal/PermissionedReadClient.ts:219`
- `prefer-direct-types` 123: `client/atoms/app.ts:236`, `client/components/pr-review-workspace.tsx:511`, `client/hooks/useSSE.ts:161`
- `derive-tagged-constructors` 102: `client/codecommitRelayDock.tsx:67`, `client/connection-presentation.ts:101`, `server/host-read.ts:219`
- `avoid-nested-ternaries` 81: `client/commit-summaries.tsx:45`, `client/components/pr-detail-presentation.ts:17`, `client/components/settings-notifications.tsx:120`
- `separate-yields-from-the-return` 70: `server/Server.ts:245`, `server/host-read.ts:143`, `server/review/PullRequestReview.ts:200`
- `separate-top-level-definitions` 55: `client/atoms/app.ts:194`, `client/components/pr-files-diff-view.tsx:35`, `server/internal/PermissionedReadClient.ts:27`
- `space-control-flow-by-phase` 51: `client/codecommit-route.ts:15`, `client/components/workbench-queue.ts:309`, `server/review/CanvasGraphBuilder.ts:116`
- `dispatch-unions-exhaustively` 27: `client/components/audit-log-page.tsx:57`, `client/components/recent-activity-view.tsx:47`, `client/connection-presentation.ts:86`
- `name-parameters-with-an-object` 26: `client/codecommit-route.ts:31`, `client/review-session-storage.ts:399`, `server/review/PullRequestReview.ts:441`
- `prefer-union-variant-guards` 13: `client/components/pr-approvals-view.tsx:328`, `client/components/pr-revision-view.tsx:100`, `client/components/workbench-queue.ts:277`
- `give-each-step-one-job` 9: `client/components/host-code-view.tsx:96`, `client/components/pr-review-workspace.tsx:1860`, `server/review/CanvasGraphBuilder.ts:252`
- `sequence-effects-with-gen (ternary yield, disputed)` 9: `server/handlers/config-live.ts:99`, `server/handlers/events-live.ts:118`, `server/handlers/events-live.ts:136`
- `sequence-effects-with-gen` 4: `server/Server.ts:245`, `server/handlers/config-live.ts:109`, `server/handlers/notifications-live.ts:68`
- `explain-surprises-not-statements` 2: `client/components/rolling-status.tsx:9`, `client/components/rolling-status.tsx:63`

| Trait                                | Where                                            | Finding                                                                                                                                 | Fix                                                                        | Size |
| ------------------------------------ | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---- |
| `compose-views-by-visible-role`      | `client/components/pr-review-workspace.tsx:1535` | The whole Relay pane is built inline inside a component of over a thousand lines.                                                       | Extract a RelayPane component.                                             | M    |
| `declare-each-list-once`             | `client/components/sandboxes-page-view.tsx:10`   | statusTone and the provisioning status set are copied in sandbox-view-content.tsx, over status typed as plain string.                   | Declare one exhaustive map over the SandboxStatus type and share it.       | S    |
| `declare-each-list-once`             | `client/components/settings-sandbox-view.tsx:22` | The pinned image digest and sandbox defaults are copied from core and will drift on the next pin bump.                                  | Import the core default sandbox config or serve it over the API.           | S    |
| `declare-each-list-once`             | `client/hooks/useSSE.ts:48`                      | The wire schema restates the domain PullRequest, and a field missing here is silently dropped.                                          | Derive it from the core schema fields, overriding only the defaulted ones. | M    |
| `declare-each-list-once`             | `server/Api.ts:96`                               | Restates core CachedPullRequest field by field (status as bare String), so new cache fields are dropped from the API silently.          | Derive the response from the core schema's fields.                         | M    |
| `declare-each-list-once`             | `server/Api.ts:917`                              | Restates core PermissionState.                                                                                                          | Import and reuse the core schema.                                          | S    |
| `declare-each-list-once`             | `server/handlers/config-live.ts:64`              | Fallback config literal restates ConfigService's defaults and can drift from them.                                                      | Use the core default-config constructor.                                   | S    |
| `declare-each-list-once`             | `server/handlers/events-live.ts:31`              | The client's useSSE declares its own schema of this payload; a field missing there is silently dropped (AGENTS.md records this hazard). | Move SsePayload to a shared wire module imported by server and client.     | M    |
| `declare-each-list-once`             | `server/review/PullRequestReview.ts:647`         | Hand-written JSON shape in the prompt restates the RelayReviewFinding schema used to decode the reply.                                  | Generate the prompt shape from the schema (JSON Schema).                   | M    |
| `explain-surprises-not-statements`   | `server/review/PullRequestReview.ts:546`         | Orphan doc comment describes a function that is not below it.                                                                           | Delete or move it to the function it describes.                            | S    |
| `give-each-job-its-own-module`       | `client/hooks/useSSE.ts:280`                     | Which notifications count as new is decided inside the connection hook's message handler.                                               | Move the selection into a pure function.                                   | M    |
| `give-each-job-its-own-module`       | `server/review/PullRequestReview.ts:1`           | 1300 lines mixing diff reading, patch building, prompts, provider execution, stream events and comment posting.                         | Split into patch/anchoring, prompt, execution and publication modules.     | L    |
| `model-exclusive-phases-as-variants` | `client/components/settings-sandbox-view.tsx:45` | saving, succeeded and error are separate, admitting saving-and-failed.                                                                  | Use one Idle \| Saving \| Saved \| Failed union.                           | S    |
| `name-domain-decisions`              | `client/hooks/useSSE.ts:280`                     | Whether a notification can link to its PR is an unnamed four-clause test.                                                               | Name it hasPullRequestCoordinates.                                         | S    |

### jira-clockify

- `reserve-early-returns-for-guards` 242: `agent/schedule.ts:58`, `services/AgentSessionReader.ts:256`, `services/SavedEntries.ts:582`
- `choose-pipes-by-step-count` 217: `bin.ts:31`, `cli/timer/status.ts:96`, `services/ReconcileService.ts:1655`
- `represent-missing-lookups-explicitly` 177: `agent/agentSettings.ts:6`, `services/AgentSessionReader.ts:267`, `services/StateWriter.ts:24`
- `derive-tagged-constructors` 118: `agent/watch.ts:90`, `cli/watch.ts:197`, `services/ReconcileService.ts:1583`
- `prefer-effect-array-helpers` 106: `agent/schedule.ts:194`, `cli/reconcile.ts:623`, `services/ReconcileService.ts:284`
- `explain-surprises-not-statements` 70: `agent/sessions.ts:38`, `cli/config.ts:355`, `services/AgentSessionReader.ts:429`
- `separate-yields-from-the-return` 65: `bin.ts:21`, `services/JiraAccess.ts:174`, `services/SavedEntries.ts:568`
- `prefer-direct-types` 59: `agent/agentSettings.ts:32`, `cli/writerGuard.ts:66`, `services/SourceLedger.ts:508`
- `space-control-flow-by-phase` 40: `agent/schedule.ts:27`, `services/AgentSessionReader.ts:232`, `services/SavedEntries.ts:205`
- `avoid-nested-ternaries` 31: `agent/sessions.ts:1060`, `cli/reconcile.ts:85`, `testing/fakeHeadless.ts:579`
- `separate-top-level-definitions` 28: `agent/agentSettings.ts:6`, `services/CodexTranscript.ts:39`, `services/SourceLedger.ts:182`
- `sequence-effects-with-gen` 27: `cli/auth.ts:274`, `services/JiraAccess.ts:272`, `services/SavedEntries.ts:537`
- `give-each-step-one-job` 25: `agent/sessions.ts:129`, `services/AgentSessionReader.ts:187`, `services/ReconcileService.ts:1896`
- `name-parameters-with-an-object` 24: `agent/schedule.ts:27`, `cli/agentWrite.ts:266`, `services/ReconcileService.ts:1680`
- `sequence-effects-with-gen (ternary yield, disputed)` 24: `cli/auth.ts:105`, `cli/setup.ts:64`, `services/ReconcileService.ts:1643`
- `dispatch-unions-exhaustively` 6: `cli/reconcile.ts:413`, `cli/timer/stop.ts:20`, `tui/App.tsx:276`
- `prefer-union-variant-guards` 6: `services/SavedEntries.ts:162`, `services/SourceLedger.ts:513`, `services/SourceLedger.ts:589`

| Trait                                | Where                                                  | Finding                                                                                                                                                                                                     | Fix                                                                                                         | Size |
| ------------------------------------ | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ---- |
| `compose-views-by-visible-role`      | `tui/App.tsx:325`                                      | AppContent inlines discard, end-confirm, end input, stop input and result popups in one render body.                                                                                                        | Make one component per popup, selected by the Popup variant.                                                | M    |
| `constrain-match-results-once`       | `services/ReconcileService.ts:1272`                    | Match branches each restate the result type instead of constraining the match once.                                                                                                                         | Constrain once with Match.withReturnType or an annotated result.                                            | S    |
| `declare-each-list-once`             | `agent/sessions.ts:46`                                 | The signal union and ATTRIBUTION_PRECEDENCE are maintained separately; a new signal can miss precedence.                                                                                                    | Declare the precedence tuple and derive the type from it.                                                   | S    |
| `declare-each-list-once`             | `cli/config.ts:367`                                    | config reset hand-lists the keys of defaultJcfConfig and omits workspaceId, so reset silently keeps it.                                                                                                     | cfg.set(defaultJcfConfig).                                                                                  | S    |
| `declare-each-list-once`             | `cli/config.ts:392`                                    | Help text hand-lists the subcommands given to withSubcommands.                                                                                                                                              | Derive the names from the subcommand array.                                                                 | S    |
| `declare-each-list-once`             | `cli/reconcile.ts:92`                                  | SUPPORTED_AGENTS is hand-kept here and again in watch.ts:54.                                                                                                                                                | Export one SUPPORTED_AGENTS from the agent module.                                                          | S    |
| `declare-each-list-once`             | `services/ConfigService.ts:190`                        | Patch parsing hand-lists every JcfConfig field, so a new field is silently dropped.                                                                                                                         | Decode a partial of the config Schema instead.                                                              | M    |
| `fake-effect-boundary-services`      | `testing/fakeHeadless.ts:1433`                         | Headless fake replaces the project's SessionAttributor instead of the transcript FileSystem it reads.                                                                                                       | Fake FileSystem/HttpClient and run the real service.                                                        | L    |
| `fake-effect-boundary-services`      | `testing/fakeHeadless.ts:1603`                         | The fake replaces the API client, skipping request encoding and response decoding.                                                                                                                          | Script an HttpClient and use the real client layer.                                                         | L    |
| `fake-effect-boundary-services`      | `packages/jira-clockify/test/TimerService.test.ts:120` | TimerService tests stub the Clockify client and ConfigService, so wrappers and codecs are never exercised.                                                                                                  | Provide the real layers over fake HttpClient and FileSystem.                                                | M    |
| `give-each-job-its-own-module`       | `cli/reconcile.ts:470`                                 | A 1044-line command module mixes option parsing, apply orchestration and report formatting.                                                                                                                 | Move report rendering and apply flow into separate modules.                                                 | M    |
| `give-each-job-its-own-module`       | `services/ReconcileService.ts:194`                     | 2469-line service mixes interval math, description parsing, attribution, binding checks, reporting and provider writes, so any change means reading all of it.                                              | Extract intervals, ticket-description codec, attribution and write execution into their own modules.        | L    |
| `model-exclusive-phases-as-variants` | `agent/sessions.ts:81`                                 | SessionAttribution carries fields that are only meaningful for some signals.                                                                                                                                | Make it a union tagged by signal outcome.                                                                   | M    |
| `model-exclusive-phases-as-variants` | `services/TimerService.ts:49`                          | active:boolean next to nullable ticketKey/startedAt allows an active timer with no ticket and forces null checks on every reader.                                                                           | Model as Idle \| Running{ticketKey, startedAt, ...}.                                                        | M    |
| `model-exclusive-phases-as-variants` | `tui/App.tsx:67`                                       | Bug: independent popup flags let the key guard at line 240 forget isDiscarding (hasPopup at line 96 includes it), so global keys still fire while the discard popup is open.                                | Replace with one Popup union (None \| Stopping \| Discarding \| EndConfirm \| EndEditing \| Result \| ...). | M    |
| `name-domain-decisions`              | `cli/watch.ts:322`                                     | Bug: assignee is the display name, which is null on sites that hide profiles, so another person's ticket prints as 'unassigned' (also lines 396-398), while reconcile.ts correctly keys on fact.assignment. | Add one ownerLabel(fact) switching on fact.assignment and use it in both commands.                          | S    |
| `name-domain-decisions`              | `services/ReconcileService.ts:2088`                    | The provider-to-scope rule is re-derived inline (also line 2250), so the copies can drift and widen what gets written.                                                                                      | Add isInReadScope(binding, { clockifyScope, jiraScope }).                                                   | S    |
| `use-named-combinators`              | `cli/reconcile.ts:832`                                 | Repeated isSome ternaries re-implement Option.getOrUndefined (also lines 833, 850, 851).                                                                                                                    | Use Option.getOrUndefined.                                                                                  | S    |
| `use-named-combinators`              | `cli/timer/stop.ts:165`                                | Same hand-rolled combinator (also timer/log.ts:92, timer/start.ts:164,198).                                                                                                                                 | Use Option.getOrUndefined.                                                                                  | S    |

### codecommit-core

- `choose-pipes-by-step-count` 296: `AwsClient/AwsClientGated.ts:84`, `CacheService/repos/StatsRepo/index.ts:49`, `PermissionService/AuditLog.ts:139`
- `represent-missing-lookups-explicitly` 121: `AwsClient/AwsClientGated.ts:79`, `CacheService/repos/SandboxRepo.ts:22`, `ReadClient/internal.ts:128`
- `reserve-early-returns-for-guards` 117: `AwsClient/getPullRequests.ts:89`, `PRService/refreshEnrich.ts:34`, `ReviewClient/ReviewClient.ts:129`
- `explain-surprises-not-statements` 66: `AwsClient/AwsClientGated.ts:72`, `CacheService/repos/StatsRepo/index.ts:17`, `Domain.ts:98`
- `prefer-effect-array-helpers` 65: `CacheService/HostReads.ts:98`, `ConfigService/internal.ts:134`, `MockTransport.ts:42`
- `prefer-direct-types` 59: `AwsClient/AwsClientGated.ts:44`, `CacheService/repos/PullRequestRepo/mutations.ts:155`, `ReviewClient/ReviewClient.ts:115`
- `separate-yields-from-the-return` 42: `AwsClient/AwsClientGated.ts:132`, `PRService/refreshFetch.ts:438`, `RelayCapabilities/index.ts:364`
- `derive-tagged-constructors` 31: `ConfigService/index.ts:137`, `PRService/refreshResolve.ts:79`, `ReadClient/ActivityClient.ts:177`
- `avoid-nested-ternaries` 22: `AwsClient/AwsClientGated.ts:118`, `ConfigService/SandboxPolicy.ts:15`, `HealthScore.ts:145`
- `name-parameters-with-an-object` 18: `AwsClient/AwsClientGated.ts:153`, `CacheService/diff.ts:208`, `HealthScore.ts:61`
- `separate-top-level-definitions` 17: `AwsClient/AwsClientGated.ts:43`, `CacheService/internal/HostComments.ts:12`, `Domain.ts:441`
- `space-control-flow-by-phase` 15: `CacheService/HostReads.ts:95`, `Domain.ts:353`, `ReadClient/identity.ts:45`
- `prefer-union-variant-guards` 13: `HealthScore.ts:95`, `IdentityLifecycle.ts:108`, `ReviewClient/ReviewClient.ts:359`
- `sequence-effects-with-gen` 12: `CacheService/repos/NotificationRepo.ts:159`, `PermissionService/index.ts:156`, `SandboxService/SandboxService.ts:778`
- `dispatch-unions-exhaustively` 10: `Errors.ts:229`, `RelayCapabilities/index.ts:121`, `ReviewClient/ReviewClient.ts:384`
- `sequence-effects-with-gen (ternary yield, disputed)` 6: `PRService/refreshSinglePR.ts:225`, `PRService/refreshSinglePR.ts:242`, `PRService/refreshSinglePR.ts:372`
- `give-each-step-one-job` 2: `PRService/refreshFetch.ts:74`, `PRService/refreshFetch.ts:439`
- `name-option-bindings-maybe` 1: `PRService/refreshSinglePR.ts:224`

| Trait                           | Where                                                             | Finding                                                                                                                                                                                                                                                                                                    | Fix                                                                                                                      | Size |
| ------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---- |
| `declare-each-list-once`        | `AwsClient/AwsClientGated.ts:225`                                 | Operation names are free strings and OperationName admits any string with fallback category read, so a typo silently gates a write as a read.                                                                                                                                                              | Type gated() over the builtin operation union derived from the operations table.                                         | S    |
| `declare-each-list-once`        | `CacheService/repos/NotificationRepo.ts:29`                       | The filter union is retyped in three more signatures and in codecommit-web's Api schema.                                                                                                                                                                                                                   | Export one Schema.Literals NotificationFilter and use it everywhere.                                                     | S    |
| `declare-each-list-once`        | `Domain.ts:204`                                                   | Tags of ApprovalUnknownReason are typed out again, so a new case compiles while this schema rejects it.                                                                                                                                                                                                    | Derive the literals from ApprovalUnknownReason's cases.                                                                  | S    |
| `declare-each-list-once`        | `PRService/refreshFetch.ts:125`                                   | A second credential-error list, by regex on the cause string, beside AwsCredentialErrors' tag set; the two classify different errors as credential failures.                                                                                                                                               | Classify with the AwsCredentialErrors predicate on the typed error.                                                      | S    |
| `declare-each-list-once`        | `SandboxService/SandboxService.ts:84`                             | Status groups are restated on bare string here and again in SandboxRepo SQL filters, apart from SandboxStatus.                                                                                                                                                                                             | Declare the status groups next to SandboxStatus, typed on it, and build the SQL IN lists from them.                      | M    |
| `fake-effect-boundary-services` | `packages/codecommit-core/test/PRService.refreshFetch.test.ts:89` | PRService tests replace AwsClient, so provider decoding and error tagging are never exercised with the refresh logic.                                                                                                                                                                                      | Provide the live AwsClient over a fake HttpClient.                                                                       | L    |
| `fake-effect-boundary-services` | `packages/codecommit-core/test/PRService.refreshFetch.test.ts:95` | Repo stubs bypass the SQL layer, so reconcile/upsert interplay is untested.                                                                                                                                                                                                                                | Run the real repos over an in-memory SqlClient.                                                                          | L    |
| `give-each-job-its-own-module`  | `PRService/refreshFetch.ts:297`                                   | fetchAndUpsertPRs also reconciles stale rows, repairs approvers and sends notifications in one body.                                                                                                                                                                                                       | Split reconcile, approver repair and notify into their own functions/modules.                                            | M    |
| `give-each-job-its-own-module`  | `SandboxService/SandboxService.ts:339`                            | Discover-containers-then-stop is written about seven times, and create's regionless legacy retirement skips the retiredLegacyIds update retireLegacySandbox makes (a drift risk: restart also checks legacyRetiredAt).                                                                                     | Move container discovery/stop/legacy retirement into one internal module and call it from every path.                    | L    |
| `name-domain-decisions`         | `CacheService/diff.ts:124`                                        | PullRequestStatus also has MERGED (decoded by the AWS client), so an OPEN->MERGED refresh matches no branch and emits no pr_merged notification; DiffablePR.status is a bare string so nothing catches it. **Bug:** Merged PRs arrive with status MERGED, so neither pr_merged nor pr_closed is announced. | Type DiffablePR.status as PullRequestStatus and name the decision isMergedTransition, covering MERGED (add a diff test). | S    |
| `use-named-combinators`         | `SandboxService/SandboxService.ts:450`                            | Dedupe is hand-written with findIndex.                                                                                                                                                                                                                                                                     | Use Array.dedupeWith.                                                                                                    | S    |
| `use-named-combinators`         | `SandboxService/SandboxService.ts:399`                            | Ternary over Option.isSome re-implements filter plus getOrUndefined.                                                                                                                                                                                                                                       | Option.filter(existing, sameRegion).pipe(Option.getOrUndefined).                                                         | S    |

### herdr-connect

- `reserve-early-returns-for-guards` 193: `agent-state-core.ts:81`, `creature-state.ts:191`, `terminal-gesture.ts:98`
- `represent-missing-lookups-explicitly` 126: `agent-state-core.ts:34`, `client.tsx:911`, `stage.tsx:531`
- `derive-tagged-constructors` 97: `archive-view.tsx:67`, `limits.ts:107`, `terminal-interaction.ts:349`
- `choose-pipes-by-step-count` 73: `activity-store.ts:100`, `directory.ts:397`, `internal/sqlite-write.ts:24`
- `avoid-nested-ternaries` 66: `archive-home.tsx:91`, `creature-playback.ts:92`, `internal/hue-database.ts:165`
- `prefer-effect-array-helpers` 66: `agent-state-core.ts:28`, `internal/hue-database.ts:124`, `target.ts:31`
- `space-control-flow-by-phase` 61: `archive-home.tsx:39`, `creature-task.ts:46`, `limits-directory.ts:41`
- `separate-top-level-definitions` 48: `archive-store.ts:49`, `creature-task.ts:32`, `post-store.ts:43`
- `prefer-direct-types` 45: `activity-store.ts:27`, `limits-model.ts:89`, `terminal-interaction.ts:158`
- `name-parameters-with-an-object` 27: `character.ts:57`, `creature-task.ts:47`, `pins.ts:121`
- `separate-yields-from-the-return` 26: `activity-store.ts:62`, `fleet-reads-client.ts:45`, `internal/pane-scroll.ts:211`
- `dispatch-unions-exhaustively` 13: `agent-state-core.ts:35`, `creature-state.ts:221`, `terminal-keyboard.ts:63`
- `give-each-step-one-job` 13: `archive-store.ts:365`, `directory.ts:423`, `post-store.ts:214`
- `sequence-effects-with-gen` 7: `fleet-reads-client.ts:45`, `hue-enrichment.ts:72`, `internal/pane-scroll.ts:79`
- `sequence-effects-with-gen (ternary yield, disputed)` 2: `directory.ts:112`, `terminal.ts:127`

| Trait                           | Where            | Finding                                                                                                                                            | Fix                                                                                                           | Size |
| ------------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ---- |
| `compose-views-by-visible-role` | `client.tsx:776` | ActiveConnectSurface is about 1200 lines of state, terminal control and several screen alternatives built into variables.                          | Split the home and stage alternatives into named view components and move terminal-session state into a hook. | L    |
| `give-each-job-its-own-module`  | `client.tsx:166` | localStorage keys, codecs and pin migration live in the 2000-line component file, so storage rules cannot be tested or reused apart from the view. | Move agent/pin/terminal-key preferences into a `preferences.ts` module.                                       | M    |

### codecommit

- `reserve-early-returns-for-guards` 225: `CodeCommitRemote.ts:88`, `tui/components/DetailsView.tsx:1378`, `tui/details-model.ts:890`
- `represent-missing-lookups-explicitly` 110: `CodeCommitRemote.ts:31`, `tui/components/DetailsView.tsx:517`, `tui/details-model.ts:548`
- `choose-pipes-by-step-count` 107: `CliFailure.ts:27`, `WorktreeService.ts:491`, `tui/atoms/details.ts:527`
- `derive-tagged-constructors` 101: `managed-review.ts:124`, `tui/components/DetailsView.tsx:1007`, `tui/components/DetailsView.tsx:1724`
- `prefer-effect-array-helpers` 86: `OpenPullRequest.ts:76`, `tui/ListBuilder.ts:145`, `tui/details-model.ts:1463`
- `avoid-nested-ternaries` 53: `PrOpen.ts:327`, `tui/components/DetailsView.tsx:2396`, `tui/console-launch.ts:156`
- `prefer-direct-types` 29: `FilterService.ts:173`, `PrList.ts:127`, `tui/components/DetailsView.tsx:425`
- `separate-yields-from-the-return` 29: `FilterService.ts:127`, `WorktreeService.ts:548`, `tui/atoms/details.ts:443`
- `space-control-flow-by-phase` 27: `RelayReview.ts:483`, `tui/components/DetailsView.tsx:640`, `tui/components/DetailsView.tsx:1447`
- `name-parameters-with-an-object` 25: `WorktreeService.ts:131`, `tui/components/QuickFilters.tsx:23`, `tui/details-model.ts:1015`
- `separate-top-level-definitions` 17: `CodeCommitRemote.ts:64`, `RelayReview.ts:179`, `bin.ts:144`
- `dispatch-unions-exhaustively` 14: `RelayReview.ts:91`, `tui/ListBuilder.ts:33`, `tui/atoms/details.ts:353`
- `sequence-effects-with-gen` 12: `RelayReview.ts:545`, `Web.ts:63`, `managed-review.ts:30`
- `explain-surprises-not-statements` 5: `tui/atoms/actions.ts:25`, `tui/atoms/actions.ts:27`, `tui/atoms/actions.ts:108`
- `give-each-step-one-job` 5: `FilterService.ts:170`, `OpenPullRequest.ts:84`, `tui/components/mainlist-utils.ts:34`
- `name-option-bindings-maybe` 1: `tui/utils/prTemplates.ts:42`
- `sequence-effects-with-gen (ternary yield, disputed)` 1: `PrList.ts:261`

| Trait                                | Where                                        | Finding                                                                                                                                                                                                                       | Fix                                                                                       | Size |
| ------------------------------------ | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---- |
| `compose-views-by-visible-role`      | `tui/components/DetailsView.tsx:2055`        | Console status, editor status, merge status and action cards are inline JSX with no named regions.                                                                                                                            | Extract components named by what is visible.                                              | M    |
| `declare-each-list-once`             | `RelayReview.ts:375`                         | Prompt spells the finding shape and priorities (P1..P4, web uses P0..P4) separately from the decoding schema.                                                                                                                 | Derive the shape from one shared finding schema.                                          | M    |
| `declare-each-list-once`             | `tui/atoms/actions.ts:90`                    | Clipboard/browser fallback command lists are declared here and again (with fewer entries) in codecommit-web prs-live. **Bug:** Web copy list lacks wl-copy and clip.exe, so link copy fails on Wayland-only or Windows hosts. | Share one platform command list.                                                          | S    |
| `declare-each-list-once`             | `tui/details-model.ts:774`                   | Blocked-key lists are hand-kept apart from the key-to-intent bindings, so a new binding slips past the block.                                                                                                                 | Declare bindings once as a table and derive blocked keys from it.                         | M    |
| `declare-each-list-once`             | `tui/hooks/useKeyboardNav.tsx:384`           | Status and date filter values are declared twice here and again as cases in ListBuilder and types in atoms/ui.                                                                                                                | Export one const tuple per filter and derive types and cycling from it.                   | S    |
| `fake-effect-boundary-services`      | `packages/codecommit/test/PrList.test.ts:18` | Stubs the whole AwsClient (a dozen unused stubs, repeated in other CLI tests), skipping its codecs and error mapping.                                                                                                         | Run the real AwsClient layer over a scripted HttpClient, as sandbox-pool's fake-aws does. | M    |
| `give-each-job-its-own-module`       | `tui/atoms/details.ts:379`                   | Merge and comment-posting business logic sits inside UI atoms.                                                                                                                                                                | Move to merge/publication services; atoms only invoke them.                               | M    |
| `give-each-job-its-own-module`       | `tui/components/DetailsView.tsx:452`         | About 2000 lines and 25 useState in one component covering review, conversation, merge, editor and console flows.                                                                                                             | Split per flow into hooks plus view components.                                           | L    |
| `model-exclusive-phases-as-variants` | `tui/components/DetailsView.tsx:490`         | Disposition and post diagnostics for one finding live in parallel maps reset at different sites, so they can disagree.                                                                                                        | One map findingId -> FindingState tagged union.                                           | M    |
| `model-exclusive-phases-as-variants` | `tui/ui/DialogCreatePR.tsx:60`               | Loading is tracked by separate booleans beside the data they describe.                                                                                                                                                        | Use a NotAsked/Loading/Loaded variant per resource.                                       | S    |
| `name-composed-definitions`          | `RelayReview.ts:547`                         | The read-only agent turn (streamEvents options plus decode) is written three times with the same timeout and access.                                                                                                          | Extract runRelayTurn(prompt).                                                             | M    |
| `name-composed-definitions`          | `RelayReview.ts:189`                         | Strip-fence-then-decode is written three times.                                                                                                                                                                               | Extract decodeFencedJson(schema).                                                         | S    |
| `name-composed-definitions`          | `WorktreeService.ts:715`                     | worktree-add args, cat-file check and result literal are each repeated 2-5 times.                                                                                                                                             | Name addWorktree, requireCommit and prepared(plan, reused).                               | S    |

### herdr-work

- `derive-tagged-constructors` 153: `internal/agent-binding-readback.ts:52`, `store.ts:2585`, `store.ts:4649`
- `reserve-early-returns-for-guards` 144: `internal/agent-binding-admission.ts:23`, `sql.ts:1723`, `store.ts:4045`
- `represent-missing-lookups-explicitly` 81: `display-state.ts:8`, `model.ts:1080`, `store.ts:253`
- `separate-top-level-definitions` 74: `internal/coordinator-authority.ts:11`, `sql.ts:128`, `store.ts:223`
- `prefer-effect-array-helpers` 65: `internal/legacy-lane-claim.ts:43`, `sql.ts:1478`, `store.ts:4502`
- `choose-pipes-by-step-count` 51: `sql.ts:420`, `sql.ts:825`, `sql.ts:1353`
- `space-control-flow-by-phase` 44: `internal/terminal-reconcile.ts:46`, `sql.ts:923`, `store.ts:2557`
- `separate-yields-from-the-return` 36: `projection.ts:60`, `sql.ts:2105`, `store.ts:4234`
- `avoid-nested-ternaries` 32: `navigation.ts:76`, `view.tsx:536`, `view.tsx:940`
- `prefer-direct-types` 32: `internal/history-validation.ts:6`, `store.ts:1376`, `view.tsx:89`
- `prefer-union-variant-guards` 26: `internal/terminal-reconcile.ts:50`, `store.ts:2233`, `store.ts:3330`
- `sequence-effects-with-gen (ternary yield, disputed)` 21: `sql.ts:529`, `sql.ts:863`, `sql.ts:2024`
- `name-parameters-with-an-object` 17: `agent-binding.ts:11`, `internal/coordinator-authority.ts:291`, `observed.ts:178`
- `give-each-step-one-job` 9: `internal/terminal-reconcile.ts:46`, `observed.ts:267`, `store.ts:818`
- `dispatch-unions-exhaustively` 5: `observed.ts:59`, `store.ts:918`, `store.ts:1378`
- `sequence-effects-with-gen` 4: `service.ts:281`, `service.ts:369`, `service.ts:375`

| Trait                           | Where          | Finding                                                                                                                       | Fix                                                                                                               | Size |
| ------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---- |
| `compose-views-by-visible-role` | `view.tsx:967` | WorkBoard is about 585 lines ending in 200 lines of nested JSX, so finding the region to change means tracing the whole tree. | Extract the intro header, group sections and rows into named view components.                                     | M    |
| `give-each-job-its-own-module`  | `store.ts:330` | About 950 lines of one-off legacy authority migration sit in the 5.7k-line store next to the live read and write paths.       | Move the legacy migration (then observation persistence and admission/recovery inspection) into separate modules. | L    |
| `name-composed-definitions`     | `model.ts:430` | The sha-256 hex token refinement is re-written about a dozen times in this file, so its rule has no single name or place.     | Declare `const Sha256Hex` (herdr-fleet already has this shape as JobHash) and reference it.                       | S    |
| `name-composed-definitions`     | `model.ts:382` | `RepositoryName` is declared at line 518 yet the same regex is written inline here and in herdr-fleet.                        | Move `RepositoryName` above its first use and reference it (export from herdr-fleet for both).                    | S    |

### confluence-to-markdown

- `reserve-early-returns-for-guards` 168: `AdfPlaceholders.ts:128`, `AdfPlaceholders.ts:1025`, `ConfluenceClient.ts:246`
- `choose-pipes-by-step-count` 110: `ConfluenceAuth.ts:88`, `LocalFileSystem.ts:251`, `commands/adfPage.ts:154`
- `prefer-effect-array-helpers` 97: `AdfPlaceholders.ts:96`, `AdfPlaceholders.ts:1324`, `SyncEngine.ts:314`
- `represent-missing-lookups-explicitly` 56: `AdfPlaceholders.ts:127`, `AdfPlaceholders.ts:1021`, `ConfluenceClient.ts:1045`
- `separate-yields-from-the-return` 32: `ConfluenceAuth.ts:75`, `GitService.ts:757`, `SyncEngine.ts:1193`
- `name-parameters-with-an-object` 24: `AdfPlaceholders.ts:140`, `ConfluenceClient.ts:539`, `SyncEngine.ts:258`
- `separate-top-level-definitions` 23: `AdfPlaceholders.ts:59`, `AdfPlaceholders.ts:844`, `AdfWalker.ts:103`
- `derive-tagged-constructors` 17: `AdfWalker.ts:192`, `AdfWalker.ts:337`, `AdfWalker.ts:618`
- `sequence-effects-with-gen (ternary yield, disputed)` 16: `SyncEngine.ts:513`, `SyncEngine.ts:753`, `commands/adfPage.ts:518`
- `space-control-flow-by-phase` 12: `AdfPlaceholders.ts:275`, `AdfWalker.ts:425`, `ConfluenceClient.ts:458`
- `dispatch-unions-exhaustively` 8: `AdfPlaceholders.ts:610`, `AdfWalker.ts:160`, `AdfWalker.ts:363`
- `sequence-effects-with-gen` 8: `ConfluenceClient.ts:776`, `commands/adfPage.ts:296`, `commands/attachment.ts:84`
- `avoid-nested-ternaries` 7: `AdfPlaceholders.ts:991`, `ConfluenceClient.ts:303`, `commands/pageInput.ts:73`
- `explain-surprises-not-statements` 7: `bin.ts:15`, `commands/git.ts:36`, `commands/sync.ts:13`
- `prefer-direct-types` 7: `ConfluenceAuth.ts:133`, `LocalFileSystem.ts:22`, `SyncEngine.ts:500`
- `give-each-step-one-job` 1: `internal/gitCommands.ts:182`

| Trait                                | Where                                                             | Finding                                                                                                            | Fix                                                                         | Size |
| ------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- | ---- |
| `declare-each-list-once`             | `SyncEngine.ts:515`                                               | The optional PageFrontMatter field list is built twice (also line 706), so a new field can be dropped on one path. | One toPageFrontMatter(page, extras) function.                               | S    |
| `declare-each-list-once`             | `commands/layers.ts:265`                                          | A comment asks authors to keep a command-leaf union in step with getLayerType by hand.                             | Declare each leaf with its layer requirement in one table and derive both.  | M    |
| `explain-surprises-not-statements`   | `SyncEngine.ts:512`                                               | Comments like this restate the next line (also '// Write file', '// Pull children').                               | Delete them.                                                                | S    |
| `fake-effect-boundary-services`      | `packages/confluence-to-markdown/test/SyncEnginePush.test.ts:149` | Push tests stub ConfluenceClient, LocalFileSystem and GitService, so the engine's real I/O wrappers are skipped.   | Run real services over fake HttpClient, FileSystem and ChildProcessSpawner. | L    |
| `give-each-job-its-own-module`       | `AdfPlaceholders.ts:1081`                                         | Table merge logic is buried in a 1372-line placeholder module.                                                     | Move table merging to its own module.                                       | M    |
| `give-each-job-its-own-module`       | `SyncEngine.ts:224`                                               | 1431-line engine holds pull, push, status, git history and front-matter building in one layer closure.             | Split pull, push and status into modules over shared page-mapping helpers.  | L    |
| `model-exclusive-phases-as-variants` | `SyncEngine.ts:943`                                               | Two booleans plus optionals allow pushed-and-failed or created-without-id.                                         | Return Unchanged \| Updated \| Created{pageId} \| Failed{error}.            | S    |
| `model-exclusive-phases-as-variants` | `SyncEngine.ts:889`                                               | isNew and frontMatter:null encode one state twice and every caller checks both (also 950, 1371).                   | LocalFile = NewFile \| TrackedFile{frontMatter}.                            | M    |
| `name-composed-definitions`          | `ConfluenceClient.ts:605`                                         | The mapError, retry, mapError, decode chain is repeated per endpoint, so retry or error policy can differ by copy. | Name one request(effect, schema, context) combinator.                       | M    |
| `use-named-combinators`              | `commands/folder.ts:26`                                           | getOrUndefined is redefined in folder.ts, fetch.ts:78 and adfPage.ts:102.                                          | Use Option.getOrUndefined.                                                  | S    |

### alchemy-console

- `reserve-early-returns-for-guards` 118: `client/api-client.ts:11`, `presentation/StackDetailView.tsx:187`, `server/ControlSocket.ts:159`
- `derive-tagged-constructors` 74: `client/app.tsx:30`, `client/plan.ts:19`, `client/stack-list.ts:22`
- `represent-missing-lookups-explicitly` 62: `api.ts:44`, `presentation/ResourceTree.tsx:7`, `s3-state.ts:51`
- `choose-pipes-by-step-count` 59: `client/api-client.ts:10`, `main.ts:42`, `server/ControlSocket.ts:114`
- `separate-yields-from-the-return` 52: `client/bootstrap.ts:24`, `s3-state.ts:68`, `server/HttpApplication.ts:25`
- `separate-top-level-definitions` 44: `client/app.tsx:26`, `outputs.ts:8`, `server/PlanReader.ts:47`
- `prefer-union-variant-guards` 29: `client/app.tsx:59`, `presentation/PlanView.tsx:229`, `presentation/StackListView.tsx:202`
- `prefer-effect-array-helpers` 28: `discovery.ts:54`, `presentation/StackDetailView.tsx:135`, `s3-live.ts:100`
- `space-control-flow-by-phase` 23: `client/app.tsx:33`, `s3-live.ts:106`, `server/ControlSocket.ts:156`
- `avoid-nested-ternaries` 21: `client/app.tsx:59`, `presentation/StackListView.tsx:151`, `presentation/detail-parts.tsx:36`
- `sequence-effects-with-gen` 17: `client/plan.ts:15`, `local-state.ts:60`, `server/Bootstrap.ts:10`
- `prefer-direct-types` 9: `presentation/PlanIdCopy.tsx:33`, `presentation/StackDetailView.tsx:35`, `presentation/detail-model.ts:6`
- `name-parameters-with-an-object` 4: `server/PlanReader.ts:39`, `server/PlanReader.ts:65`, `server/PlanReader.ts:75`
- `sequence-effects-with-gen (ternary yield, disputed)` 3: `s3-state.ts:151`, `server/PlanReader.ts:125`, `server/PlanReader.ts:131`
- `dispatch-unions-exhaustively` 1: `presentation/PlanIdCopy.tsx:13`

| Trait                           | Where                                                  | Finding                                                                                     | Fix                                                               | Size |
| ------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ---- |
| `compose-views-by-visible-role` | `client/app.tsx:157`                                   | App renders header, breadcrumbs and the route switch in one tree.                           | Extract the header and the route view.                            | M    |
| `declare-each-list-once`        | `presentation/StackDetailView.tsx:232`                 | The tab list is also typed in client/route.ts and detail-model.ts.                          | Declare one StackTab literals schema and guard with it.           | S    |
| `declare-each-list-once`        | `s3-state.ts:133`                                      | The supported alchemy versions are listed again in local-state.ts, so one backend can lag.  | Export one supported-version list.                                | S    |
| `fake-effect-boundary-services` | `packages/alchemy-console/test/http.test.ts:23`        | The HTTP test stubs PlanReader instead of its HttpClient boundary.                          | Run the real PlanReader over a test HttpClient.                   | M    |
| `fake-effect-boundary-services` | `packages/alchemy-console/test/plan-reader.test.ts:51` | The test replaces the project's PlanGithub, which sits on HttpClient.                       | Serve recorded responses through a test HttpClient.               | M    |
| `fake-effect-boundary-services` | `packages/alchemy-console/test/s3-state.test.ts:25`    | The test replaces the project's S3Reader, so its real request and decoding code is not run. | Replace the HttpClient layer and run the real S3Reader.           | M    |
| `name-domain-decisions`         | `server/PlanReader.ts:206`                             | Receipt provenance is one long unnamed disjunction of identity, hash and shape checks.      | Split into named receiptMatchesPublisher and receiptShape checks. | M    |

### agent-usage

- `reserve-early-returns-for-guards` 116: `client/App.tsx:142`, `core/Report.ts:106`, `server/ControlSocket.ts:251`
- `represent-missing-lookups-explicitly` 110: `client/atoms.ts:22`, `core/CodexReader.ts:133`, `limits/model.ts:104`
- `choose-pipes-by-step-count` 75: `client/App.tsx:288`, `core/Store.ts:423`, `server/ControlSocket.ts:384`
- `derive-tagged-constructors` 40: `client/App.tsx:285`, `core/Balances.ts:28`, `core/ClaudeLimits.ts:153`
- `separate-yields-from-the-return` 35: `core/ClaudeLimits.ts:75`, `core/Tickets.ts:141`, `server/Handlers.ts:62`
- `prefer-effect-array-helpers` 30: `client/App.tsx:198`, `limits/LimitsSummary.tsx:134`, `ui/BookingTable.tsx:146`
- `avoid-nested-ternaries` 27: `client/App.tsx:196`, `core/Tickets.ts:79`, `ui/LiveIndicator.tsx:32`
- `space-control-flow-by-phase` 25: `core/Balances.ts:20`, `core/Report.ts:70`, `server/ControlSocket.ts:323`
- `name-parameters-with-an-object` 18: `core/ClaudeLimits.ts:95`, `core/Ingest.ts:220`, `usage/LimitChart.tsx:57`
- `prefer-direct-types` 16: `core/ClaudeLimits.ts:128`, `core/Report.ts:287`, `ui/StatusStrip.tsx:9`
- `dispatch-unions-exhaustively` 12: `client/result.ts:17`, `limits/model.ts:194`, `server/Usage.ts:44`
- `give-each-step-one-job` 9: `core/Attribution.ts:125`, `core/Ingest.ts:142`, `limits/model.ts:315`
- `separate-top-level-definitions` 7: `core/ClaudeLimitSamples.ts:39`, `core/ClaudeLimits.ts:82`, `limits/format.ts:35`
- `sequence-effects-with-gen` 7: `main.ts:159`, `main.ts:161`, `server/HttpApplication.ts:21`
- `name-option-bindings-maybe` 4: `core/Balances.ts:49`, `core/Balances.ts:50`, `core/Ingest.ts:238`
- `sequence-effects-with-gen (ternary yield, disputed)` 1: `main.ts:56`

| Trait                                | Where                                           | Finding                                                                                                             | Fix                                                                       | Size |
| ------------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---- |
| `compose-views-by-visible-role`      | `client/App.tsx:59`                             | One component renders header, filters, usage panel and legend, limits panel and table.                              | Split by visible region.                                                  | M    |
| `declare-each-list-once`             | `core/Store.ts:151`                             | GroupRow and SessionRow repeat about 14 token fields.                                                               | Spread one shared usage-fields object into both.                          | S    |
| `declare-each-list-once`             | `limits/model.ts:223`                           | The agent list is retyped although core/Model.ts declares Schema.Literals for it.                                   | Use Agent.literals.                                                       | S    |
| `declare-each-list-once`             | `shared/contracts.ts:206`                       | SourceStatus/IngestStatus schemas duplicate interfaces in core/Ingest.ts.                                           | Derive the core types from the schemas.                                   | S    |
| `fake-effect-boundary-services`      | `packages/agent-usage/test/handlers.test.ts:30` | Handler test replaces UsageStore, so query SQL and row decoding are not run.                                        | Run the real store on in-memory SQLite and seed rows.                     | M    |
| `model-exclusive-phases-as-variants` | `limits/model.ts:98`                            | Nullable usedPercent/reset/problem flatten a known and an unknown reading into one shape.                           | Make the reading Known{usedPercent, reset} \| Unknown{problem}.           | M    |
| `name-domain-decisions`              | `limits/model.ts:71`                            | The whole-agent failure sentinel label==='*' is compared in Report, chartModel, LimitChart and several places here. | Add isWholeAgentFailure(snapshot) next to failureCovers in core/Model.ts. | S    |

### rly

- `reserve-early-returns-for-guards` 192: `diff/DiffCodeView.tsx:98`, `diff/patch/parse.ts:470`, `patterns/RelayDock.tsx:138`
- `represent-missing-lookups-explicitly` 62: `diff/types.ts:96`, `patterns/RelayDock.tsx:179`, `patterns/RelayLauncher.tsx:212`
- `separate-top-level-definitions` 59: `diff/worker-pool.tsx:64`, `primitives/Divider.tsx:16`, `primitives/Tabs.tsx:44`
- `prefer-effect-array-helpers` 58: `diff/DiffCodeView.tsx:216`, `internal/chart.ts:48`, `patterns/RelayDock.tsx:507`
- `avoid-nested-ternaries` 47: `diff/DiffHeader.tsx:73`, `patterns/EntityTable.tsx:241`, `patterns/RelayTranscript.tsx:152`
- `prefer-direct-types` 43: `diff/DiffFileTree.tsx:144`, `patterns/RelayFindings.tsx:312`, `primitives/Select.tsx:77`
- `space-control-flow-by-phase` 18: `diff/DiffFinding.tsx:76`, `patterns/RelayDecision.tsx:125`, `patterns/RelayLauncher.tsx:130`
- `name-parameters-with-an-object` 16: `diff/DiffCodeView.tsx:92`, `diff/bounded/BoundedDiffCodeView.tsx:252`, `internal/chart.ts:76`
- `derive-tagged-constructors` 8: `diff/patch/parse.ts:18`, `diff/patch/parse.ts:103`, `diff/patch/parse.ts:378`
- `dispatch-unions-exhaustively` 7: `internal/chart.ts:175`, `patterns/RelayDecision.tsx:216`, `patterns/RelaySetup.tsx:65`
- `give-each-step-one-job` 2: `patterns/RelayLauncher.tsx:128`, `primitives/StackedBars.tsx:250`
- `keep-predicates-pure` 1: `patterns/RelayDock.tsx:260`

### jcf-web

- `reserve-early-returns-for-guards` 74: `client/AgentSettingsPanel.tsx:48`, `client/panels.tsx:459`, `client/weekReview.ts:456`
- `represent-missing-lookups-explicitly` 60: `client/AgentSettingsPanel.tsx:19`, `client/layout.ts:47`, `server/RowDescriptions.ts:38`
- `avoid-nested-ternaries` 42: `client/App.tsx:64`, `client/ReadStatus.tsx:55`, `client/panels.tsx:167`
- `derive-tagged-constructors` 42: `client/SavedEntryPanel.tsx:51`, `server/Confirm.ts:177`, `server/Handlers.ts:71`
- `prefer-direct-types` 41: `client/ReadStatus.tsx:5`, `client/weekReview.ts:570`, `server/Confirm.ts:86`
- `separate-yields-from-the-return` 31: `client/weekAtoms.ts:196`, `server/Handlers.ts:229`, `server/WeekPlans.ts:173`
- `choose-pipes-by-step-count` 26: `Command.ts:22`, `server/Handlers.ts:250`, `server/Server.ts:68`
- `prefer-effect-array-helpers` 25: `client/App.tsx:206`, `client/App.tsx:902`, `client/weekReview.ts:169`
- `space-control-flow-by-phase` 23: `client/SavedEntryPanel.tsx:72`, `client/weekReview.ts:171`, `server/SavedEntryOperations.ts:220`
- `name-parameters-with-an-object` 11: `client/api.ts:114`, `client/api.ts:295`, `client/weekReview.ts:103`
- `sequence-effects-with-gen` 10: `Command.ts:80`, `server/HttpApplication.ts:24`, `server/WeekRead.ts:129`
- `give-each-step-one-job` 8: `client/calendarProjection.ts:137`, `client/weekAtoms.ts:57`, `client/weekAtoms.ts:222`
- `sequence-effects-with-gen (ternary yield, disputed)` 7: `client/weekAtoms.ts:208`, `main.ts:28`, `server/Confirm.ts:408`
- `separate-top-level-definitions` 6: `client/decoding.ts:34`, `client/weekPreferences.ts:16`, `client/weekReview.ts:31`
- `dispatch-unions-exhaustively` 4: `server/Handlers.ts:68`, `server/SavedEntryOperations.ts:200`, `server/WeekPlans.ts:88`
- `keep-predicates-pure` 1: `client/calendarProjection.ts:302`

| Trait                                | Where                             | Finding                                                                                          | Fix                                                   | Size |
| ------------------------------------ | --------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------- | ---- |
| `compose-views-by-visible-role`      | `client/App.tsx:336`              | Header, status, grid, dialogs and panels all render from one component.                          | Extract one component per visible region.             | L    |
| `compose-views-by-visible-role`      | `client/WeekGrid.tsx:98`          | One block component holds the unrelated markup of several block kinds.                           | Give each block kind its own component.               | M    |
| `compose-views-by-visible-role`      | `client/WeekGrid.tsx:453`         | The agenda view is written inline inside the grid component.                                     | Extract a WeekAgenda component.                       | M    |
| `compose-views-by-visible-role`      | `client/panels.tsx:201`           | One panel renders several separate regions.                                                      | Extract the regions as named components.              | M    |
| `declare-each-list-once`             | `client/WeekGrid.tsx:540`         | The source-to-label mapping is re-spelled at each use.                                           | Declare one exhaustive source label record.           | S    |
| `declare-each-list-once`             | `client/api.ts:328`               | The client restates the ConfirmPayload schema from shared/contracts.                             | Use the schema's type.                                | M    |
| `explain-surprises-not-statements`   | `shared/contracts.ts:125`         | The comment does not describe the declaration under it.                                          | Move it back to its declaration or delete it.         | S    |
| `model-exclusive-phases-as-variants` | `client/calendarProjection.ts:19` | The two booleans admit a fourth meaningless combination.                                         | Use one literal union for the layer state.            | S    |
| `model-exclusive-phases-as-variants` | `client/weekReview.ts:75`         | loading and failure admit loading-and-failed, and App picks between them with nested ternaries.  | Make ReviewStatus a Loading \| Failed \| Ready union. | M    |
| `name-domain-decisions`              | `server/WeekPlans.ts:139`         | The plan slot identity (week, scope, day) is re-compared by hand in several lookups and filters. | Add a sameSlot predicate and use it everywhere.       | S    |
| `name-domain-decisions`              | `server/WeekPlans.ts:153`         | The provider-account-changed rule is spelled per provider and repeated in Confirm.ts.            | Name boundScopesConflict and mergeBoundScopes once.   | S    |

### review

- `reserve-early-returns-for-guards` 67: `canvas/copy.ts:68`, `canvas/layout.ts:608`, `canvas/view.tsx:1066`
- `represent-missing-lookups-explicitly` 62: `canvas/copy.ts:67`, `canvas/model.ts:35`, `commit-label.tsx:186`
- `derive-tagged-constructors` 50: `canvas/copy.ts:245`, `canvas/view-state.ts:224`, `canvas/view.tsx:1391`
- `prefer-effect-array-helpers` 36: `canvas/copy.ts:61`, `canvas/layout.ts:309`, `guide/view.tsx:134`
- `avoid-nested-ternaries` 28: `canvas/copy.ts:91`, `canvas/layout.ts:605`, `canvas/view.tsx:1097`
- `space-control-flow-by-phase` 23: `canvas/copy.ts:242`, `canvas/layout.ts:722`, `canvas/view.tsx:1415`
- `give-each-step-one-job` 18: `canvas/copy.ts:46`, `canvas/layout.ts:267`, `canvas/view-state.ts:141`
- `separate-top-level-definitions` 18: `canvas/derive.ts:160`, `canvas/model.ts:19`, `canvas/view.tsx:143`
- `dispatch-unions-exhaustively` 10: `canvas/copy.ts:106`, `canvas/view-state.ts:173`, `canvas/view.tsx:370`
- `name-parameters-with-an-object` 8: `canvas/copy.ts:19`, `canvas/copy.ts:217`, `canvas/layout.ts:595`
- `prefer-direct-types` 8: `canvas/derive.ts:41`, `guide/diagram-mount.ts:13`, `guide/view.tsx:205`
- `separate-yields-from-the-return` 1: `guide/export.tsx:69`
- `sequence-effects-with-gen (ternary yield, disputed)` 1: `guide/export.tsx:45`

| Trait                          | Where                     | Finding                                                                  | Fix                                             | Size |
| ------------------------------ | ------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------- | ---- |
| `declare-each-list-once`       | `canvas/view-state.ts:22` | Level union and canvasLevels array are typed separately.                 | Declare the array as const and derive the type. | S    |
| `declare-each-list-once`       | `guide/plan.ts:90`        | Restates reviewSeverityOrder from model.ts.                              | Re-export reviewSeverityOrder.                  | S    |
| `give-each-job-its-own-module` | `canvas/view.tsx:2`       | 1660 lines holding desktop, phone, linear list, scene parts and minimap. | Split per visible region/layout.                | M    |

### jira-cli

- `represent-missing-lookups-explicitly` 46: `AttachmentService.ts:39`, `VersionService.ts:85`, `VersionService.ts:458`
- `reserve-early-returns-for-guards` 43: `IssueService.ts:354`, `VersionService.ts:269`, `internal/sync/document.ts:168`
- `prefer-effect-array-helpers` 37: `AttachmentService.ts:48`, `VersionService.ts:288`, `commands/version.ts:368`
- `choose-pipes-by-step-count` 27: `AttachmentService.ts:83`, `SyncWorkspace.ts:101`, `commands/issueAttachment.ts:20`
- `separate-top-level-definitions` 20: `VersionService.ts:230`, `commands/edit.ts:37`, `commands/version.ts:67`
- `prefer-direct-types` 14: `AttachmentService.ts:81`, `SyncWorkspace.ts:84`, `SyncWorkspace.ts:134`
- `separate-yields-from-the-return` 8: `SyncWorkspace.ts:94`, `VersionService.ts:349`, `VersionService.ts:663`
- `derive-tagged-constructors` 7: `IssueService.ts:261`, `IssueService.ts:280`, `internal/sync/changes.ts:85`
- `explain-surprises-not-statements` 6: `bin.ts:38`, `commands/search.ts:14`, `commands/version.ts:175`
- `avoid-nested-ternaries` 4: `VersionService.ts:634`, `bin.ts:59`, `internal/sync/document.ts:248`
- `give-each-step-one-job` 3: `VersionService.ts:764`, `VersionService.ts:777`, `internal/sync/document.ts:185`
- `space-control-flow-by-phase` 3: `SyncWorkspace.ts:85`, `commands/version.ts:136`, `commands/version.ts:288`
- `sequence-effects-with-gen (ternary yield, disputed)` 2: `VersionService.ts:518`, `VersionService.ts:525`
- `name-parameters-with-an-object` 1: `internal/sync/changes.ts:71`
- `sequence-effects-with-gen` 1: `commands/issueAttachment.ts:88`

| Trait                                | Where                                            | Finding                                                                                                           | Fix                                                                 | Size |
| ------------------------------------ | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ---- |
| `declare-each-list-once`             | `VersionService.ts:558`                          | mapVersion and mapVersionScalar list the same scalar fields twice.                                                | Build mapVersion as { ...mapVersionScalar(raw), ...enrichment }.    | S    |
| `declare-each-list-once`             | `internal/sync/types.ts:7`                       | The FieldContract union and FIELD_CONTRACTS repeat nine values.                                                   | Derive the type from FIELD_CONTRACTS.                               | S    |
| `fake-effect-boundary-services`      | `packages/jira-cli/test/commandTree.test.ts:108` | Command tests stub AttachmentService, IssueService and VersionService, skipping the services that build requests. | Run real services over a fake JiraApiClient boundary or HttpClient. | M    |
| `give-each-job-its-own-module`       | `VersionService.ts:247`                          | 804-line service mixes custom-field rendering, user cache, ticket search, mapping, CRUD and related-work sync.    | Extract rendering, user cache and related-work sync.                | M    |
| `model-exclusive-phases-as-variants` | `VersionService.ts:164`                          | released and unreleased booleans allow a contradictory request that the command has to reject at runtime.         | status?: 'released' \| 'unreleased'.                                | S    |

### sandbox-pool

- `represent-missing-lookups-explicitly` 40: `guard.ts:80`, `host.ts:201`, `run-log.ts:44`
- `reserve-early-returns-for-guards` 26: `aws-access.ts:91`, `guard.ts:172`, `lease.ts:111`
- `choose-pipes-by-step-count` 24: `aws-access.ts:107`, `aws-organizations.ts:40`, `lease.ts:165`
- `derive-tagged-constructors` 21: `aws-access.ts:90`, `host-server.ts:120`, `host.ts:109`
- `prefer-union-variant-guards` 20: `host-server.ts:156`, `lease.ts:126`, `lease.ts:187`
- `separate-yields-from-the-return` 19: `aws-access.ts:95`, `aws-nuke.ts:58`, `host-server.ts:152`
- `sequence-effects-with-gen` 10: `aws-access.ts:135`, `host-server.ts:123`, `host-server.ts:147`
- `prefer-direct-types` 9: `host-server.ts:74`, `host-server.ts:143`, `run-log.ts:175`
- `space-control-flow-by-phase` 9: `aws-access.ts:80`, `aws.ts:65`, `host.ts:96`
- `prefer-effect-array-helpers` 6: `aws-access.ts:82`, `guard.ts:49`, `reset.ts:253`
- `avoid-nested-ternaries` 5: `aws-access.ts:54`, `aws-access.ts:59`, `host-server.ts:149`
- `dispatch-unions-exhaustively` 4: `aws-access.ts:164`, `aws.ts:37`, `host-server.ts:85`
- `name-parameters-with-an-object` 3: `aws-access.ts:75`, `lease.ts:119`, `lease.ts:169`
- `sequence-effects-with-gen (ternary yield, disputed)` 3: `host-server.ts:190`, `reset.ts:369`, `reset.ts:370`
- `give-each-step-one-job` 2: `guard.ts:197`, `lease.ts:80`

### relay-product

- `derive-tagged-constructors` 36: `panel.tsx:104`, `relay-conversation-panel.tsx:131`, `relay-conversations.ts:180`
- `represent-missing-lookups-explicitly` 33: `dock.tsx:134`, `registry.tsx:206`, `relay-fold.ts:81`
- `reserve-early-returns-for-guards` 28: `conversation.ts:345`, `relay-conversation-panel.tsx:167`, `relay-conversations.ts:99`
- `choose-pipes-by-step-count` 14: `answering.ts:7`, `relay-client.ts:107`, `relay-client.ts:146`
- `prefer-direct-types` 13: `conversation.ts:11`, `panel.tsx:351`, `relay-fold.ts:65`
- `dispatch-unions-exhaustively` 12: `conversation.ts:117`, `dock.tsx:366`, `relay-fold.ts:173`
- `avoid-nested-ternaries` 11: `dock.tsx:110`, `panel.tsx:250`, `relay-conversation-panel.tsx:294`
- `prefer-effect-array-helpers` 11: `dock.tsx:186`, `relay-conversation-panel.tsx:183`, `relay-status.ts:56`
- `separate-yields-from-the-return` 5: `conversation.ts:377`, `conversation.ts:395`, `model.ts:88`
- `space-control-flow-by-phase` 4: `conversation.ts:380`, `panel.tsx:167`, `registry.tsx:155`
- `give-each-step-one-job` 2: `relay-fold.ts:198`, `relay-transcript.ts:68`
- `name-parameters-with-an-object` 2: `relay-client.ts:134`, `relay-conversation-panel.tsx:173`
- `separate-top-level-definitions` 2: `conversation.ts:36`, `relay-status.ts:47`
- `prefer-union-variant-guards` 1: `conversation.ts:349`

| Trait                                | Where                              | Finding                                                                                       | Fix                                                                                      | Size |
| ------------------------------------ | ---------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---- |
| `declare-each-list-once`             | `conversation.ts:341`              | A field added to a thread identity schema is silently ignored by receipt matching.            | Use Schema.toEquivalence(PullRequestThreadIdentity).                                     | S    |
| `declare-each-list-once`             | `model.ts:76`                      | The four selector rules are declared as schema filters and then retyped as imperative checks. | Declare each rule once as (predicate, reason) and build both filters and errors from it. | S    |
| `model-exclusive-phases-as-variants` | `relay-conversation-panel.tsx:222` | attempts, decisionNotes and found are three maps keyed by call id.                            | One map callId -> card answer state.                                                     | S    |
| `model-exclusive-phases-as-variants` | `relay-conversation-panel.tsx:204` | sending, refusal and retryable describe one send's phase.                                     | SendState = Idle \| Sending \| Refused{text,retryable}.                                  | S    |

### atlassian-common

- `choose-pipes-by-step-count` 67: `auth/OAuthOperations.ts:192`, `cli-auth/AtlassianCliAuth.ts:311`, `cli/index.ts:137`
- `represent-missing-lookups-explicitly` 25: `attachments.ts:12`, `attachments.ts:56`, `config/AuthProfiles.ts:134`
- `separate-yields-from-the-return` 24: `Hash.ts:32`, `cli-auth/internal/oauthServer.ts:154`, `config/ConfigPaths.ts:136`
- `reserve-early-returns-for-guards` 19: `cli-auth/AtlassianCliAuth.ts:240`, `config/AuthProfiles.ts:162`, `config/ProfileManager.ts:145`
- `prefer-effect-array-helpers` 13: `Brand.ts:81`, `cli-auth/AtlassianCliAuth.ts:362`, `cli/index.ts:61`
- `avoid-nested-ternaries` 4: `cli/index.ts:38`, `cli/index.ts:38`, `config/ProfileManager.ts:205`
- `prefer-direct-types` 4: `Brand.ts:46`, `Brand.ts:46`, `Brand.ts:78`
- `space-control-flow-by-phase` 4: `cli/index.ts:52`, `config/ProfileManager.ts:144`, `config/ProfileManager.ts:266`
- `dispatch-unions-exhaustively` 3: `serializers/MarkdownSerializer.ts:93`, `serializers/MarkdownSerializer.ts:290`, `serializers/MarkdownSerializer.ts:428`
- `name-parameters-with-an-object` 3: `attachments.ts:66`, `auth/OAuthOperations.ts:280`, `config/TokenStorage.ts:228`
- `sequence-effects-with-gen` 3: `serializers/MarkdownSerializer.ts:229`, `serializers/MarkdownSerializer.ts:239`, `serializers/MarkdownSerializer.ts:418`
- `sequence-effects-with-gen (ternary yield, disputed)` 2: `cli-auth/authCommand.ts:136`, `cli-auth/authCommand.ts:139`
- `explain-surprises-not-statements` 1: `config/ProfileManager.ts:321`
- `separate-top-level-definitions` 1: `bin.ts:99`

| Trait                    | Where                                   | Finding                                                                                                                                      | Fix                                           | Size |
| ------------------------ | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ---- |
| `declare-each-list-once` | `serializers/MarkdownSerializer.ts:285` | serializeDocumentNode and serializeSimpleBlock keep separate block-case lists, both ending in default '' so a missed node vanishes silently. | One exhaustive block serializer used by both. | M    |
| `declare-each-list-once` | `serializers/MarkdownSerializer.ts:391` | serializeTaskList redeclares the TaskItem shape inline.                                                                                      | Use the TaskItem type from the AST module.    | S    |
| `name-domain-decisions`  | `config/ProfileManager.ts:197`          | Active-profile fallback is re-implemented (also line 307) beside AuthProfiles.activeProfileFromStore.                                        | Export activeProfileFromStore and use it.     | S    |

### herdr-fleet

- `represent-missing-lookups-explicitly` 36: `job-outcome.ts:84`, `model.ts:573`, `paths.ts:67`
- `choose-pipes-by-step-count` 23: `config.ts:9`, `service.ts:705`, `sqlite.ts:122`
- `reserve-early-returns-for-guards` 18: `hash.ts:10`, `service.ts:314`, `store.ts:132`
- `separate-yields-from-the-return` 16: `config.ts:123`, `service.ts:415`, `service.ts:968`
- `separate-top-level-definitions` 15: `job-outcome.ts:62`, `model.ts:133`, `model.ts:533`
- `sequence-effects-with-gen` 11: `config.ts:114`, `service.ts:374`, `service.ts:518`
- `avoid-nested-ternaries` 9: `paths.ts:83`, `paths.ts:102`, `permissions.ts:102`
- `derive-tagged-constructors` 9: `config.ts:114`, `job-outcome.ts:101`, `job-outcome.ts:107`
- `prefer-effect-array-helpers` 9: `config.ts:42`, `model.ts:638`, `service.ts:868`
- `space-control-flow-by-phase` 9: `config.ts:96`, `service.ts:340`, `service.ts:582`
- `prefer-direct-types` 8: `model.ts:310`, `model.ts:357`, `model.ts:898`
- `dispatch-unions-exhaustively` 4: `hash.ts:23`, `job-outcome.ts:96`, `permissions.ts:109`
- `name-parameters-with-an-object` 2: `sqlite.ts:53`, `sqlite.ts:61`
- `prefer-union-variant-guards` 1: `hash.ts:151`
- `sequence-effects-with-gen (ternary yield, disputed)` 1: `service.ts:381`

| Trait                       | Where            | Finding                                                                                                                                   | Fix                                                                                                  | Size |
| --------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---- |
| `declare-each-list-once`    | `service.ts:263` | StandaloneRefusedKind is spelled three times (type, Set, guard chain), so a new refused kind can miss the guard and still run.            | Declare `StandaloneRefusedKind = Schema.Literals([...])` once and derive the guard with `Schema.is`. | S    |
| `name-composed-definitions` | `model.ts:161`   | The git branch ref rule is written out both here and as `Branch` in herdr-work/src/model.ts:334, and the copies already differ textually. | Export one `GitBranchName` schema from herdr-fleet and use it in herdr-work.                         | S    |
| `name-options-by-purpose`   | `service.ts:213` | A public service option is a bare millisecond number (`approvalTtlMs`, elsewhere `…Millis`).                                              | Accept `approvalTtl?: Duration.Input`.                                                               | S    |

### herdr-usage

- `reserve-early-returns-for-guards` 19: `host/limits.ts:74`, `views/usage-limits-chart.ts:48`, `views/usage-page.tsx:85`
- `prefer-effect-array-helpers` 18: `views/usage-limits-chart.ts:56`, `views/usage-limits-page.ts:313`, `views/usage-page.tsx:126`
- `represent-missing-lookups-explicitly` 17: `host/limits.ts:121`, `views/usage-limits-page.ts:32`, `views/usage-limits-page.ts:155`
- `prefer-direct-types` 15: `host/limits.ts:63`, `views/usage-limits-chart.ts:20`, `views/usage-page.tsx:136`
- `avoid-nested-ternaries` 14: `views/usage-limits-chart.ts:34`, `views/usage-limits-page.ts:179`, `views/usage-limits-page.ts:205`
- `separate-yields-from-the-return` 10: `app.ts:91`, `host/limits.ts:101`, `host/limits.ts:139`
- `space-control-flow-by-phase` 10: `host/limits.ts:115`, `views/usage-limits-page.ts:93`, `views/usage-limits-page.ts:304`
- `choose-pipes-by-step-count` 8: `app.ts:81`, `client.tsx:39`, `host/failure.ts:47`
- `separate-top-level-definitions` 6: `views/usage-limits-chart.ts:26`, `views/usage-page.tsx:143`, `views/usage-selection.ts:6`
- `sequence-effects-with-gen` 4: `client.tsx:51`, `host/limits.ts:101`, `host/limits.ts:125`
- `name-parameters-with-an-object` 3: `views/usage-limits-page.ts:284`, `views/usage-limits-page.ts:304`, `views/usage-page.tsx:77`
- `derive-tagged-constructors` 2: `views/usage-limits-page.ts:295`, `views/usage-limits-page.ts:296`
- `dispatch-unions-exhaustively` 1: `host/failure.ts:35`

| Trait                           | Where                      | Finding                                                                                                         | Fix                                                                                    | Size |
| ------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ---- |
| `compose-views-by-visible-role` | `views/usage-page.tsx:553` | By host, by provider and by agent sections are inline near-identical lists at the end of a ~490-line UsagePage. | Extract a `BreakdownSection` view (plus `ByToolTable`) and compose the page from them. | M    |

### herdr-monitor

- `reserve-early-returns-for-guards` 25: `cli.ts:126`, `publisher.ts:72`, `server.ts:105`
- `separate-top-level-definitions` 21: `cli.ts:38`, `failure.ts:45`, `publisher.ts:28`
- `sequence-effects-with-gen` 18: `cli.ts:84`, `cli.ts:88`, `cli.ts:223`
- `choose-pipes-by-step-count` 17: `cli.ts:29`, `cli.ts:93`, `cli.ts:221`
- `represent-missing-lookups-explicitly` 12: `client/board-copy.ts:70`, `model.ts:20`, `model.ts:26`
- `space-control-flow-by-phase` 9: `cli.ts:74`, `client/board-copy.ts:31`, `publisher.ts:48`
- `derive-tagged-constructors` 5: `client/main.ts:116`, `client/main.ts:134`, `client/main.ts:140`
- `dispatch-unions-exhaustively` 4: `cli.ts:50`, `client/board-copy.ts:116`, `failure.ts:87`
- `separate-yields-from-the-return` 4: `cli.ts:198`, `client/read-board.ts:12`, `server.ts:140`
- `prefer-direct-types` 3: `client/board-copy.ts:18`, `client/board-copy.ts:57`, `client/main.ts:53`
- `prefer-effect-array-helpers` 3: `client/board-copy.ts:43`, `client/main.ts:89`, `client/main.ts:96`
- `give-each-step-one-job` 2: `client/board-copy.ts:78`, `client/board-copy.ts:81`
- `avoid-nested-ternaries` 1: `server.ts:81`
- `name-parameters-with-an-object` 1: `client/main.ts:29`
- `sequence-effects-with-gen (ternary yield, disputed)` 1: `client/read-board.ts:11`

| Trait                   | Where       | Finding                                                    | Fix                                                                       | Size |
| ----------------------- | ----------- | ---------------------------------------------------------- | ------------------------------------------------------------------------- | ---- |
| `use-named-combinators` | `cli.ts:29` | Matching an Option only to fail or succeed hides the lift. | Use `Effect.fromOption` with the missing-setting error for the none case. | S    |

### herdr-coordinator

- `represent-missing-lookups-explicitly` 38: `model.ts:49`, `orchestrator.ts:80`, `orchestrator.ts:197`
- `separate-top-level-definitions` 18: `model.ts:6`, `orchestrator-model.ts:28`, `orchestrator.ts:106`
- `choose-pipes-by-step-count` 17: `chat.ts:75`, `orchestrator.ts:793`, `orchestrator.ts:1236`
- `separate-yields-from-the-return` 17: `chat.ts:63`, `orchestrator.ts:523`, `orchestrator.ts:1042`
- `space-control-flow-by-phase` 8: `orchestrator.ts:374`, `orchestrator.ts:651`, `orchestrator.ts:890`
- `prefer-direct-types` 6: `chat.ts:18`, `orchestrator.ts:743`, `orchestrator.ts:1067`
- `reserve-early-returns-for-guards` 6: `chat.ts:55`, `orchestrator-model.ts:293`, `orchestrator.ts:529`
- `sequence-effects-with-gen (ternary yield, disputed)` 6: `chat.ts:42`, `orchestrator.ts:155`, `orchestrator.ts:574`
- `prefer-effect-array-helpers` 5: `orchestrator.ts:703`, `orchestrator.ts:927`, `orchestrator.ts:1191`
- `sequence-effects-with-gen` 2: `chat.ts:124`, `orchestrator.ts:628`
- `avoid-nested-ternaries` 1: `orchestrator.ts:688`
- `dispatch-unions-exhaustively` 1: `chat.ts:19`
- `name-parameters-with-an-object` 1: `orchestrator.ts:114`

| Trait                          | Where                 | Finding                                                                                      | Fix                                                                 | Size |
| ------------------------------ | --------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ---- |
| `give-each-job-its-own-module` | `orchestrator.ts:310` | DDL and migrations are inline in makeOrchestrator, mixing storage setup with dispatch rules. | Move table creation and migration to an orchestrator-schema module. | M    |

### design-conformance

- `separate-top-level-definitions` 35: `capture.ts:5`, `schema.ts:6`, `schema.ts:72`
- `reserve-early-returns-for-guards` 20: `browser.ts:99`, `compare.ts:149`, `references.ts:92`
- `prefer-direct-types` 9: `browser.ts:113`, `capture.ts:10`, `compare.ts:198`
- `space-control-flow-by-phase` 9: `browser.ts:97`, `compare.ts:156`, `references.ts:43`
- `avoid-nested-ternaries` 8: `schema.ts:28`, `server.ts:27`, `server.ts:31`
- `prefer-union-variant-guards` 8: `compare.ts:181`, `compare.ts:185`, `runner.ts:201`
- `choose-pipes-by-step-count` 6: `references.ts:49`, `runner.ts:75`, `server.ts:24`
- `prefer-effect-array-helpers` 6: `capture.ts:51`, `references.ts:63`, `runner.ts:236`
- `separate-yields-from-the-return` 6: `network.ts:143`, `references.ts:98`, `runner.ts:269`
- `name-parameters-with-an-object` 5: `compare.ts:129`, `compare.ts:135`, `compare.ts:191`
- `sequence-effects-with-gen` 3: `runner.ts:134`, `runner.ts:138`, `runner.ts:241`
- `sequence-effects-with-gen (ternary yield, disputed)` 3: `runner.ts:106`, `runner.ts:109`, `runner.ts:155`
- `give-each-step-one-job` 1: `report.ts:32`
- `represent-missing-lookups-explicitly` 1: `schema.ts:171`

| Trait                    | Where           | Finding                               | Fix                                                | Size |
| ------------------------ | --------------- | ------------------------------------- | -------------------------------------------------- | ---- |
| `declare-each-list-once` | `schema.ts:153` | Waiver.rule retypes a subset of Rule. | Derive waivable rules from one tuple used by both. | S    |

### relay

- `derive-tagged-constructors` 25: `harness.ts:433`, `harness.ts:644`, `harness.ts:889`
- `choose-pipes-by-step-count` 19: `backends.ts:63`, `harness.ts:377`, `harness.ts:530`
- `reserve-early-returns-for-guards` 11: `harness.ts:574`, `messages.ts:66`, `messages.ts:87`
- `give-each-step-one-job` 10: `harness.ts:510`, `harness.ts:777`, `harness.ts:813`
- `name-parameters-with-an-object` 6: `harness.ts:697`, `piProvider.ts:100`, `piProvider.ts:157`
- `separate-yields-from-the-return` 6: `backends.ts:60`, `harness.ts:397`, `harness.ts:675`
- `avoid-nested-ternaries` 5: `harness.ts:538`, `harness.ts:780`, `harness.ts:904`
- `dispatch-unions-exhaustively` 5: `harness.ts:122`, `harness.ts:769`, `piProvider.ts:51`
- `prefer-effect-array-helpers` 4: `harness.ts:868`, `harness.ts:878`, `piProvider.ts:115`
- `space-control-flow-by-phase` 3: `harness.ts:335`, `harness.ts:697`, `piTools.ts:126`
- `prefer-direct-types` 2: `harness.ts:735`, `piProvider.ts:202`
- `prefer-union-variant-guards` 2: `harness.ts:467`, `harness.ts:538`
- `sequence-effects-with-gen` 1: `harness.ts:449`

| Trait                                | Where            | Finding                                                                                                  | Fix                                                            | Size |
| ------------------------------------ | ---------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ---- |
| `give-each-job-its-own-module`       | `harness.ts:2`   | 900 lines: store open/lock, backend status, confirmation broker, session index and pi event translation. | Split store, confirmations and event translation into modules. | M    |
| `model-exclusive-phases-as-variants` | `harness.ts:506` | A confirmation's lifecycle is split between pending and outcomes maps updated in separate places.        | One map callId -> Pending \| Decided.                          | S    |
| `use-named-combinators`              | `harness.ts:675` | Reads Option tag to default a value.                                                                     | Option.getOrElse(backend, () => defaultBackend).               | S    |

### hub-app

- `choose-pipes-by-step-count` 25: `handshake.ts:54`, `node.ts:232`, `node.ts:336`
- `prefer-direct-types` 12: `client.ts:94`, `route.ts:80`, `route.ts:141`
- `represent-missing-lookups-explicitly` 12: `client.ts:46`, `handshake.ts:40`, `route.ts:53`
- `reserve-early-returns-for-guards` 10: `handshake.ts:41`, `node.ts:157`, `route.ts:191`
- `separate-yields-from-the-return` 9: `handshake.ts:65`, `node.ts:145`, `node.ts:280`
- `sequence-effects-with-gen (ternary yield, disputed)` 6: `hub-client.ts:129`, `node.ts:236`, `node.ts:282`
- `space-control-flow-by-phase` 5: `node.ts:260`, `node.ts:307`, `route.ts:177`
- `name-parameters-with-an-object` 4: `node.ts:188`, `route.ts:94`, `route.ts:122`
- `derive-tagged-constructors` 2: `node.ts:97`, `node.ts:98`
- `dispatch-unions-exhaustively` 2: `hub-client.ts:105`, `node.ts:447`
- `sequence-effects-with-gen` 2: `route.ts:130`, `route.ts:150`
- `separate-top-level-definitions` 1: `route.ts:76`

| Trait                           | Where                                      | Finding                                                        | Fix                                                  | Size |
| ------------------------------- | ------------------------------------------ | -------------------------------------------------------------- | ---------------------------------------------------- | ---- |
| `declare-each-list-once`        | `hub-client.ts:40`                         | The kind union repeats the literals in wire.ts.                | Use the wire schema's type.                          | S    |
| `fake-effect-boundary-services` | `packages/hub-app/test/runner.test.ts:229` | The opener is stubbed instead of the process spawner under it. | Replace ChildProcessSpawner and run the real opener. | S    |

### ai-runtime

- `derive-tagged-constructors` 17: `cliMetadata.ts:184`, `toolAgent.ts:561`, `toolAgent.ts:645`
- `choose-pipes-by-step-count` 14: `cliMetadata.ts:98`, `runtime.ts:79`, `toolAgent.ts:394`
- `prefer-direct-types` 13: `model.ts:10`, `toolAgent.ts:441`, `toolAgent.ts:665`
- `represent-missing-lookups-explicitly` 10: `cliMetadata.ts:71`, `model.ts:72`, `toolAgent.ts:48`
- `prefer-effect-array-helpers` 6: `toolAgent.ts:516`, `toolAgent.ts:572`, `toolAgent.ts:596`
- `separate-yields-from-the-return` 6: `cliMetadata.ts:161`, `toolAgent.ts:246`, `toolAgent.ts:482`
- `separate-top-level-definitions` 5: `cliMetadata.ts:40`, `cliMetadata.ts:48`, `cliMetadata.ts:54`
- `sequence-effects-with-gen` 4: `toolAgent.ts:577`, `toolAgent.ts:599`, `toolAgent.ts:617`
- `prefer-union-variant-guards` 3: `model.ts:117`, `runtime.ts:92`, `runtime.ts:100`
- `sequence-effects-with-gen (ternary yield, disputed)` 3: `cliMetadata.ts:129`, `toolAgent.ts:394`, `toolAgent.ts:466`
- `reserve-early-returns-for-guards` 2: `runtime.ts:73`, `toolAgentAdapter.ts:110`
- `space-control-flow-by-phase` 2: `cliMetadata.ts:108`, `toolAgent.ts:266`
- `dispatch-unions-exhaustively` 1: `toolAgentAdapter.ts:195`

| Trait                                | Where             | Finding                                             | Fix                                              | Size |
| ------------------------------------ | ----------------- | --------------------------------------------------- | ------------------------------------------------ | ---- |
| `model-exclusive-phases-as-variants` | `toolAgent.ts:48` | artifactId:null and truncated:boolean can disagree. | Union Inline{...} \| Truncated{artifactId, ...}. | S    |

### browser-pairing

- `choose-pipes-by-step-count` 23: `control.ts:87`, `control.ts:189`, `crypto.ts:53`
- `reserve-early-returns-for-guards` 21: `control.ts:187`, `launch.ts:86`, `owner-session.ts:287`
- `separate-yields-from-the-return` 11: `control.ts:121`, `crypto.ts:23`, `launch.ts:90`
- `derive-tagged-constructors` 7: `launch.ts:30`, `owner-session.ts:374`, `schema.ts:217`
- `separate-top-level-definitions` 5: `control.ts:31`, `control.ts:35`, `control.ts:49`
- `sequence-effects-with-gen` 5: `control.ts:87`, `control.ts:167`, `owner-session.ts:374`
- `avoid-nested-ternaries` 4: `owner-session.ts:299`, `owner-session.ts:327`, `schema.ts:189`
- `prefer-direct-types` 3: `control.ts:287`, `control.ts:287`, `launch.ts:135`
- `space-control-flow-by-phase` 3: `control.ts:194`, `owner-session.ts:250`, `schema.ts:139`
- `represent-missing-lookups-explicitly` 2: `schema.ts:43`, `schema.ts:44`
- `name-parameters-with-an-object` 1: `owner-session.ts:237`
- `prefer-effect-array-helpers` 1: `schema.ts:147`

| Trait                    | Where                 | Finding                                                                                              | Fix                                                            | Size |
| ------------------------ | --------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ---- |
| `declare-each-list-once` | `owner-session.ts:77` | Retypes the LoopbackHostname literals declared just above; the two can drift on a security boundary. | Test with Schema.is(LoopbackHostname) plus the bracketed form. | S    |

### codecommit-mock

- `reserve-early-returns-for-guards` 17: `GitFixture.ts:108`, `Server.ts:276`, `Server.ts:392`
- `separate-top-level-definitions` 16: `GitFixture.ts:18`, `Server.ts:59`, `Server.ts:87`
- `derive-tagged-constructors` 8: `ReviewModelFixture.ts:104`, `Server.ts:409`, `Server.ts:471`
- `separate-yields-from-the-return` 7: `GitFixture.ts:109`, `Server.ts:181`, `Server.ts:707`
- `choose-pipes-by-step-count` 6: `GitFixture.ts:183`, `Server.ts:763`, `cli.ts:15`
- `represent-missing-lookups-explicitly` 5: `Server.ts:685`, `State.ts:15`, `State.ts:16`
- `prefer-direct-types` 3: `Server.ts:195`, `Server.ts:195`, `Server.ts:252`
- `space-control-flow-by-phase` 3: `Server.ts:636`, `Server.ts:745`, `cli.ts:18`
- `avoid-nested-ternaries` 1: `Server.ts:335`
- `dispatch-unions-exhaustively` 1: `Server.ts:263`
- `give-each-step-one-job` 1: `ReviewModelFixture.ts:34`
- `sequence-effects-with-gen` 1: `GitFixture.ts:116`

| Trait                    | Where          | Finding                            | Fix                                  | Size |
| ------------------------ | -------------- | ---------------------------------- | ------------------------------------ | ---- |
| `declare-each-list-once` | `Server.ts:44` | Status literals repeat Scenario's. | Reuse MockPullRequest.fields.status. | S    |

### control-center-sql

- `choose-pipes-by-step-count` 42: `agentJobs.ts:92`, `deliveryGraph.ts:48`, `timeline.ts:34`
- `space-control-flow-by-phase` 6: `agentJobs.ts:252`, `timeline.ts:134`, `timeline.ts:292`
- `represent-missing-lookups-explicitly` 5: `timeline.ts:14`, `timeline.ts:15`, `timeline.ts:16`
- `avoid-nested-ternaries` 2: `agentJobs.ts:219`, `agentJobs.ts:477`
- `reserve-early-returns-for-guards` 2: `timeline.ts:464`, `timeline.ts:466`
- `separate-top-level-definitions` 2: `agentJobs.ts:151`, `timeline.ts:36`
- `dispatch-unions-exhaustively` 1: `timeline.ts:468`
- `prefer-effect-array-helpers` 1: `timeline.ts:466`

### ai-codex

- `choose-pipes-by-step-count` 17: `events.ts:35`, `internal/outputSchema.ts:60`, `internal/process.ts:110`
- `separate-yields-from-the-return` 9: `events.ts:44`, `internal/languageModel.ts:128`, `internal/process.ts:147`
- `prefer-effect-array-helpers` 8: `events.ts:87`, `internal/languageModel.ts:69`, `internal/process.ts:140`
- `prefer-direct-types` 7: `internal/configuration.ts:208`, `internal/configuration.ts:218`, `internal/prompt.ts:40`
- `sequence-effects-with-gen (ternary yield, disputed)` 4: `events.ts:95`, `events.ts:98`, `events.ts:105`
- `reserve-early-returns-for-guards` 3: `events.ts:99`, `internal/languageModel.ts:109`, `internal/process.ts:107`
- `dispatch-unions-exhaustively` 2: `internal/prompt.ts:12`, `internal/prompt.ts:44`
- `avoid-nested-ternaries` 1: `internal/languageModel.ts:132`
- `name-parameters-with-an-object` 1: `internal/errors.ts:28`
- `space-control-flow-by-phase` 1: `internal/configuration.ts:225`

| Trait                    | Where                           | Finding                                                           | Fix                       | Size |
| ------------------------ | ------------------------------- | ----------------------------------------------------------------- | ------------------------- | ---- |
| `declare-each-list-once` | `internal/configuration.ts:172` | Fourteen environment variables are listed twice (key and spread). | Build from one name list. | S    |

### ai-claude

- `reserve-early-returns-for-guards` 10: `activity.ts:59`, `model.ts:129`, `model.ts:187`
- `prefer-direct-types` 9: `errors.ts:58`, `model.ts:212`, `protocol.ts:29`
- `choose-pipes-by-step-count` 8: `activity.ts:36`, `model.ts:232`, `runner.ts:33`
- `prefer-effect-array-helpers` 8: `activity.ts:49`, `activity.ts:83`, `prompt.ts:34`
- `separate-yields-from-the-return` 6: `activity.ts:84`, `model.ts:274`, `prompt.ts:26`
- `avoid-nested-ternaries` 3: `activity.ts:74`, `runner.ts:62`, `runner.ts:67`
- `space-control-flow-by-phase` 2: `activity.ts:51`, `runner.ts:59`
- `dispatch-unions-exhaustively` 1: `prompt.ts:12`
- `name-parameters-with-an-object` 1: `runner.ts:26`
- `separate-top-level-definitions` 1: `activity.ts:24`
- `sequence-effects-with-gen` 1: `model.ts:232`

| Trait                    | Where          | Finding                                                                           | Fix                                                           | Size |
| ------------------------ | -------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------- | ---- |
| `declare-each-list-once` | `model.ts:36`  | Each environment variable name appears twice.                                     | Build the Config from one name list.                          | S    |
| `declare-each-list-once` | `runner.ts:14` | The access union is declared three times and mapped by parallel nested ternaries. | One Access type plus Record<Access, {tools, permissionMode}>. | S    |

### notify-core

- `choose-pipes-by-step-count` 17: `Runner.ts:81`, `State.ts:118`, `State.ts:151`
- `reserve-early-returns-for-guards` 8: `Engine.ts:45`, `Runner.ts:62`, `State.ts:116`
- `give-each-step-one-job` 5: `Engine.ts:112`, `Runner.ts:68`, `Runner.ts:107`
- `separate-yields-from-the-return` 4: `Runner.ts:110`, `Runner.ts:133`, `State.ts:151`
- `sequence-effects-with-gen` 4: `State.ts:126`, `State.ts:168`, `State.ts:174`
- `prefer-effect-array-helpers` 3: `Engine.ts:102`, `Runner.ts:112`, `Runner.ts:112`
- `derive-tagged-constructors` 2: `Runner.ts:83`, `Runner.ts:84`
- `name-parameters-with-an-object` 2: `Engine.ts:59`, `Engine.ts:96`
- `prefer-direct-types` 1: `Engine.ts:129`
- `space-control-flow-by-phase` 1: `Runner.ts:119`

### notify-jira

- `represent-missing-lookups-explicitly` 20: `Adf.ts:14`, `Decode.ts:31`, `Decode.ts:41`
- `reserve-early-returns-for-guards` 10: `Adf.ts:38`, `Issue.ts:72`, `index.ts:78`
- `separate-yields-from-the-return` 3: `Decode.ts:89`, `Decode.ts:114`, `index.ts:223`
- `sequence-effects-with-gen (ternary yield, disputed)` 3: `Decode.ts:113`, `index.ts:195`, `index.ts:197`
- `give-each-step-one-job` 2: `Issue.ts:70`, `Issue.ts:84`
- `sequence-effects-with-gen` 2: `index.ts:128`, `index.ts:199`
- `name-parameters-with-an-object` 1: `Issue.ts:101`
- `prefer-effect-array-helpers` 1: `index.ts:76`

### notify-codecommit

- `reserve-early-returns-for-guards` 5: `PullRequest.ts:77`, `PullRequest.ts:90`, `PullRequest.ts:129`
- `avoid-nested-ternaries` 2: `PullRequest.ts:61`, `PullRequest.ts:92`
- `dispatch-unions-exhaustively` 2: `PullRequest.ts:106`, `index.ts:50`
- `give-each-step-one-job` 2: `index.ts:128`, `index.ts:157`
- `name-parameters-with-an-object` 2: `PullRequest.ts:68`, `index.ts:126`
- `separate-yields-from-the-return` 2: `index.ts:157`, `index.ts:170`
- `prefer-direct-types` 1: `index.ts:105`
- `represent-missing-lookups-explicitly` 1: `PullRequest.ts:76`

### notify

- `choose-pipes-by-step-count` 8: `Config.ts:115`, `Config.ts:127`, `Config.ts:191`
- `dispatch-unions-exhaustively` 2: `Config.ts:168`, `Config.ts:196`
- `reserve-early-returns-for-guards` 2: `Config.ts:134`, `main.ts:99`
- `sequence-effects-with-gen (ternary yield, disputed)` 2: `Config.ts:127`, `Config.ts:128`
- `separate-yields-from-the-return` 1: `Config.ts:135`

### herdr-tailscale

- `choose-pipes-by-step-count` 4: `index.ts:120`, `index.ts:135`, `index.ts:169`
- `represent-missing-lookups-explicitly` 3: `index.ts:31`, `index.ts:56`, `index.ts:256`
- `separate-yields-from-the-return` 3: `index.ts:229`, `index.ts:248`, `index.ts:265`
- `separate-top-level-definitions` 2: `index.ts:7`, `index.ts:13`
- `sequence-effects-with-gen` 1: `index.ts:131`

### agent-skills

- `separate-yields-from-the-return` 3: `index.ts:47`, `index.ts:55`, `index.ts:119`
- `reserve-early-returns-for-guards` 2: `index.ts:45`, `index.ts:53`
- `avoid-nested-ternaries` 1: `index.ts:146`
- `choose-pipes-by-step-count` 1: `index.ts:36`

| Trait                    | Where          | Finding                                                                                                             | Fix                                               | Size |
| ------------------------ | -------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ---- |
| `declare-each-list-once` | `index.ts:14`  | allSkillNames repeats the SkillName union, so a new skill can be typed but never installed by 'all'.                | Declare the tuple and derive SkillName from it.   | S    |
| `declare-each-list-once` | `index.ts:63`  | Agent members are repeated in the type, selectedAgents, Options.Literals, two includes blocks and twin dir helpers. | One Record<Agent, {env, dir}> drives all of them. | S    |
| `use-named-combinators`  | `index.ts:180` | optionValue re-implements Option.getOrUndefined.                                                                    | Use Option.getOrUndefined.                        | S    |

### capability

- `derive-tagged-constructors` 3: `Contract.ts:181`, `Contract.ts:182`, `Contract.ts:211`
- `choose-pipes-by-step-count` 2: `Invocation.ts:79`, `Invocation.ts:111`
- `sequence-effects-with-gen` 2: `Invocation.ts:130`, `Invocation.ts:131`
- `prefer-effect-array-helpers` 1: `Invocation.ts:64`
- `separate-yields-from-the-return` 1: `Invocation.ts:129`

| Trait                      | Where             | Finding                                                                                      | Fix                                                      | Size |
| -------------------------- | ----------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ---- |
| `make-data-types-pipeable` | `Contract.ts:202` | implement turns a contract into a capability but only data-first, so callers cannot pipe it. | Add Function.dual and make Contract/Capability Pipeable. | S    |

### clockify-api-client

- `choose-pipes-by-step-count` 4: `ClockifyApiClient.ts:109`, `ClockifyApiClient.ts:121`, `ClockifyApiClient.ts:180`
- `prefer-direct-types` 2: `ClockifyApiClient.ts:31`, `ClockifyApiClient.ts:31`
- `represent-missing-lookups-explicitly` 2: `ClockifyApiClient.ts:64`, `ClockifyApiClient.ts:82`
- `separate-yields-from-the-return` 1: `ClockifyApiClient.ts:170`

### bounded-io

- `choose-pipes-by-step-count` 3: `index.ts:54`, `index.ts:105`, `index.ts:168`
- `reserve-early-returns-for-guards` 1: `index.ts:59`

### jira-api-client

- `choose-pipes-by-step-count` 1: `OwnOptionalKey.ts:32`
- `prefer-direct-types` 1: `JiraApiClient.ts:82`
- `separate-yields-from-the-return` 1: `JiraApiClient.ts:115`

### hub-app-fixture

- `choose-pipes-by-step-count` 1: `index.ts:65`
- `separate-top-level-definitions` 1: `index.ts:56`
- `separate-yields-from-the-return` 1: `index.ts:72`

### confluence-api-client

- `choose-pipes-by-step-count` 1: `ConfluenceApiClient.ts:60`
- `prefer-direct-types` 1: `ConfluenceApiClient.ts:84`
- `separate-yields-from-the-return` 1: `ConfluenceApiClient.ts:122`

### notify-macos

- `separate-yields-from-the-return` 1: `index.ts:69`
