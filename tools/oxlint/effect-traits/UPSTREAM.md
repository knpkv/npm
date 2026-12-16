# Upstream

The trait files in `.agents/traits/` and the Oxlint plugin files in this
directory are vendored byte-identical from
[`devinjameson/effect-traits`](https://github.com/devinjameson/effect-traits) at
commit `b85cebcae094f12fb21252d480bb024a2ad29349`.

Keep vendored files intact. Updating is explicit: pick a newer upstream commit,
review the diff, and copy the updated bytes.

## Adopted traits (30)

- `avoid-nested-ternaries`
- `choose-pipes-by-step-count`
- `compose-views-by-visible-role`
- `constrain-match-results-once`
- `declare-each-list-once`
- `derive-tagged-constructors`
- `dispatch-unions-exhaustively`
- `explain-surprises-not-statements`
- `fake-effect-boundary-services`
- `give-each-job-its-own-module`
- `give-each-step-one-job`
- `keep-predicates-pure`
- `make-data-types-pipeable`
- `model-exclusive-phases-as-variants`
- `name-composed-definitions`
- `name-domain-decisions`
- `name-option-bindings-maybe`
- `name-options-by-purpose`
- `name-parameters-with-an-object`
- `prefer-direct-types`
- `prefer-effect-array-helpers`
- `prefer-union-variant-guards`
- `qualify-variant-constructors`
- `represent-missing-lookups-explicitly`
- `reserve-early-returns-for-guards`
- `separate-top-level-definitions`
- `separate-yields-from-the-return`
- `sequence-effects-with-gen`
- `space-control-flow-by-phase`
- `use-named-combinators`

## Skipped traits (16)

### Documented repository conflicts (5)

- `keep-effect-import-names`: requires qualifying native globals with
  `globalThis`, which conflicts with `ast-grep/rules/effect/no-global-this.yml`
  (`severity: error`) and `docs/effect-static-checks.md`.
- `import-folders-through-barrels`: requires `#` subpath `imports` and folder
  barrels; this monorepo uses relative NodeNext imports and explicit package
  `exports` (`AGENTS.md`, `docs/effect-static-checks.md`).
- `import-modules-as-namespaces`: coupled to `#` folder barrels and conflicts
  with `docs/effect-idiom-refactor.md` import guidance.
- `read-time-and-randomness-through-effect`: prescribes `SecureRandom` from
  `effect/crypto`, which does not exist in pinned `effect@4.0.0` (this
  repository uses `Crypto.Crypto` per `docs/effect-static-checks.md` and keeps
  non-wall-clock `new Date(arg)` parsing/formatting as a documented non-goal).
- `tag-each-failure-reason`: allows `Data.TaggedError` for new errors, whereas
  `AGENTS.md` and `docs/effect-idiom-refactor.md` classify `Data.TaggedError` as
  legacy and require `Schema.TaggedError` for new error declarations.

### Repository convention / churn (1)

- `test-effects-with-effect-vitest`: `@effect/vitest` is already mandated by
  `AGENTS.md`, and the trait's prohibition on `expect` inside `it.effect` would
  churn ~30k existing `expect(...)` assertions across the workspace.

### Effect UI only (10, not applicable)

This repository has no Effect UI packages (UI packages use React with Rly, Ink,
or Tailwind). `oxlint/effect-ui.ts` is not vendored or loaded.

- `build-view-pieces-as-fragments`
- `evolve-model-fields`
- `name-derived-model-values-next`
- `name-test-harnesses-by-kind`
- `name-ui-messages-as-facts`
- `render-optional-children-with-and`
- `reserve-pascal-case-for-components`
- `separate-update-handlers`
- `split-large-components-by-role`
- `use-null-for-a-model-without-state`

## Oxlint rule status

- **Enabled at `error` repo-wide:** `effecttsgo/crypto-random-uuid-in-effect`,
  `effecttsgo/global-random-in-effect`, `effecttsgo/global-random` (`**/e2e/**`
  exempt per `rules.json`), `eslint/no-restricted-properties` for `Math.random`,
  `crypto.randomUUID`, `crypto.getRandomValues`, and `crypto.randomBytes`
  (`**/e2e/**` exempt per `rules.json`), and `effect/use-named-combinators`.
- **Locked at `error` per clean package (`oxlint.config.ts` overrides):**
  `effect/dispatch-unions-exhaustively` and `eslint/no-nested-ternary`.
- **Locked at `error` in package source (`oxlint.config.ts` overrides):**
  `effecttsgo/yield-in-call-argument`. Tests stay at `warn`, and so do
  packages whose source cleanup is still pending.
- **Review-only / deferred cleanup waves:** `effect/separate-yields-from-the-return`,
  `effect/prefer-effect-array-helpers`,
  `effecttsgo/prefer-effect-array`, `effecttsgo/crypto-random-uuid` (browser
  React `window.crypto.randomUUID()` boundaries).
- **Off (conflicts / upstream `off`):** `effect/keep-effect-import-names`,
  `effecttsgo/global-date`, `effecttsgo/global-date-in-effect`,
  `effecttsgo/missed-pipeable-opportunity`, and `Date.now` in
  `eslint/no-restricted-properties` (wall-clock `Date.now()` inside `Effect.gen`
  is enforced by `ast-grep/rules/effect/no-direct-timer-api.yml`).
