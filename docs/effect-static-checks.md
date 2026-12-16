# Effect Static Checks

This repo uses static checks as agent guardrails for Effect code. The goal is to
catch high-confidence mistakes that agents commonly introduce without turning
style preferences into noisy CI failures.

## Commands

- `pnpm lint` runs every required static-analysis gate, including ESLint,
  Oxlint, and ast-grep.
- `pnpm check` runs the patched TypeScript compiler with the official Effect
  language-service diagnostics. Effect errors and warnings fail the check;
  message-level suggestions remain visible without changing the exit status.
- `pnpm lint:ast` first runs the rule cases in `ast-grep/tests`, then scans with
  the rules from `sgconfig.yml`, including the Effect-specific rules in
  `ast-grep/rules/effect` and TypeScript-wide rules in
  `ast-grep/rules/typescript`.
- `scripts/check-ast-grep-rule-languages.mjs` (in `pnpm lint:config:static`)
  requires every rule to have an invalid fixture in `ast-grep/tests`. It also
  checks that every `files` glob selects files `sgconfig.yml` parses as the rule's
  `language`: `languageGlobs` maps `.ts` to `tsx`, so a rule that names the
  wrong language never runs. It then writes each rule's first invalid fixture to
  a path every one of its globs selects and requires a finding there under the
  real config. `ast-grep test` alone parses fixtures in the rule's own language
  and cannot see this.
- `pnpm lint:eslint` runs the shared ESLint config and local ESLint rules.
- `pnpm lint:oxlint` runs Oxlint through `effect-tsgo --tsrs-lint`, so its
  type-aware rules run on tsrs without `oxlint-tsgolint`. It runs every vendored
  anti-slop rule, the enabled vendored `effect-traits` rules (see
  `tools/oxlint/effect-traits/UPSTREAM.md`), and the Effect `strict` preset,
  which makes every Effect rule an error. Any error fails the same root `pnpm lint` gate as the other required
  checks, with no debt baseline or update command. `oxlint.config.ts` keeps the
  Effect rules that still have findings at `warn`: fix a rule's last finding and
  delete its line, and never add one. Workspace packages must be built first, or
  their imports resolve to `any`. Call Oxlint through this wrapper: the stock
  binary does not know the `effecttsgo` plugin.
- `pnpm skills:check` verifies product-local agent skills are synced from
  `packages/agent-skills/skills`.

Every Effect-using package TypeScript configuration must inherit
`tsconfig.base.jsonc` so the diagnostics run consistently. A green package
`tsc` invocation that does not load the Effect language-service plugin is not a
valid Effect check.

## Hard Effect Guardrails

Use ast-grep for syntactic patterns that are precise without type information:

- Keep failures in the Effect error channel: no `throw` or `try/catch` inside
  `Effect.gen`.
- Use typed domain errors: no native `Error` subclasses and no bare
  `new Error(...)` inside Effect generators.
- Keep Effect composition inside Effect code: no `Effect.runPromise`,
  `Effect.runSync`, or `Effect.runFork` inside `Effect.gen`.
- Do not silently discard `Effect.runPromise` rejections. The import-aware local
  ESLint rule recognizes namespace aliases, named imports, empty handlers,
  `void` returns, and rejection callbacks passed to either `catch` or `then`.
- Preserve every defect and interruption reason across `Effect.catchCause`,
  `Layer.catchCause`, and `Stream.catchCause` in package source. The
  binding-aware local ESLint rule recognizes namespace aliases, named imports,
  piped and data-first calls, and named handlers. It validates return paths
  instead of accepting a merely nested or unreachable `failCause`. Typed-only
  recovery must first rethrow the original Cause, or a `Cause.fromReasons`
  projection that retains both `Cause.isDieReason` and
  `Cause.isInterruptReason`, with the matching `failCause` constructor.
  Boundaries that deliberately classify or redact defects use a single
  line-level suppression with a rationale and a named focused test. Current
  exceptions are adapter normalization, HTTP schema translation, database and
  backup redaction, lifecycle supervision, and terminal live-event logging.
- Keep production background fibers owned by an application, layer, or service
  scope. The canonical `Effect.forkDetach` spelling has an ast-grep check, and
  the binding-aware ESLint companion covers namespace aliases, root `Effect`
  exports, named import aliases, ObjectPattern aliases (including nested and
  chained root-namespace destructuring), and both direct and piped use in
  TypeScript and `.mjs` package source and scripts. Prefer `Effect.forkScoped`
  or `Effect.forkIn`. ServerLifecycle's terminal drain continuation is the
  single audited line-level exception; the scope check requires exactly one
  ast-grep suppression and one ESLint suppression at that boundary, then strips
  both tokens and proves that the actual line contains exactly one canonical
  detached call.
- Keep CodeCommit refresh lifecycle defects and interruption observable. A
  scoped binding-aware rule rejects imported `Effect.ignoreCause`; recover
  typed failures with `Effect.catch`, or use an explicit supervisor whose
  non-interrupt policy is covered by a natural lifecycle test.
- No silent fallbacks. `no-silent-catch-all` rejects `Effect.catch`,
  `Effect.catchCause` and `Effect.orElseSucceed` handlers that ignore the
  error (no parameter, or one named `_…`), and `catchIf(() => true, …)`, when
  they return success without logging. Recovering from a named failure with
  `catchTag`, or a `catchIf` with a real predicate, stays allowed.
  `no-silent-ignore` rejects bare `Effect.ignore`/`Effect.ignoreCause`: use
  `Effect.ignore({ log: true })`, or put a `// best-effort: <why>` comment
  directly above the statement. Sites that existed when these rules landed carry
  a reasoned `ast-grep-ignore` line counted by the escape ledger. Fixing a site
  deletes its line and lowers the package's count.
- Do not call global `JSON.parse` directly inside CodeCommit `Effect.map`
  callbacks. The binding-aware rule also follows an aliased `JSON.parse`.
  Decode JSON with `Schema.fromJsonString` and an Effect-returning decoder, or
  isolate an unavoidable parser behind `Effect.try`.
- Use Effect platform services at runtime boundaries: no raw `fs`, raw process
  access, raw `fetch`, raw crypto, or raw timer APIs in package/source Effect
  code.
- Keep local agent subprocesses isolated: `ai-claude` and `ai-codex` must pass
  an explicit reviewed `env` record with `extendEnv: false`; provider-specific
  credentials are opt-in rather than inherited from the parent process. The
  binding-aware local ESLint rule permits process construction only in the two
  audited command-factory files, each with one top-level constant factory and
  an unmodified options parameter. It rejects constructor aliases, indirect
  calls, value re-exports, computed module loading, CommonJS loader-capable
  bindings, and raw Node process access. It also rejects shadowed environment
  projections, dynamic or computed option keys, duplicate keys, and option
  spreads. Type-only exports and safe non-loader Node module metadata remain
  valid.
- Use Schema JSON codecs at API spec generation boundaries: no raw
  `JSON.parse`/`JSON.stringify` in API-client regeneration scripts.
- Keep API-client regeneration failures typed: no native `Error` construction or
  constructor-based narrowing inside those Effect flows; use tagged errors and
  preserve original failures in `cause`.
- Inspect unknown errors and defects with Effect-native predicates: no direct
  `instanceof`, `"message" in value`, or `"_tag" in value` checks in
  TypeScript.
- Avoid `globalThis` in TypeScript; use explicit runtime globals only
  at boundary code or Effect services where available.
- Keep service access readable: bind `const service = yield* Service` before
  calling service methods.
- Give named Effect operations a stable trace identity with `Effect.fn`. The
  Control Center ast-grep rule covers arrow functions, function expressions,
  and function declarations that directly return `Effect.gen`, a piped
  `Effect.gen`, or `Effect.suspend`.
- Keep indefinite retry controllers iterative inside one `Effect.fn`. Direct
  self-recursion keeps each parent tracing span open until the recursive tail
  exits and can grow an unbounded active-span chain; a dedicated rule rejects
  that shape, including explicitly typed declarations.
- In Control Center HTTP groups, acquire stable application services once in
  the `HttpApiBuilder.group` callback. The binding-aware local ESLint rule
  rejects those services inside `.handle(...)` callbacks while allowing the
  request-scoped `CurrentSession` service there.
- Stay on Effect v4 APIs: use `Context.Service`, `Effect.catch`, and
  `Effect.gen({ self: this }, ...)` instead of stale v3 forms.
- Preserve CLI failure semantics: when a CLI entrypoint formats command failures
  and then re-fails, call `NodeRuntime.runMain` with
  `{ disableErrorReporting: true }` to avoid duplicate runtime reports.
- Keep attachment command validation precise: local placeholder/file validation
  is not a remote API error, and optional document content should be modeled
  without non-null assertions.
- Keep CLI error formatters total: unknown-object formatting must not be able to
  throw while reporting the original failure.

## Hard TypeScript Guardrails

Type assertions are banned. Do not use `value as Type`, `value as const`, double
assertions such as `value as unknown as Type`, or any variant of `as` to
override the checker. Model the value, narrow it, decode it, or use
`satisfies`.

A `switch` over a closed union names every case. oxlint's type-aware
`typescript/switch-exhaustiveness-check` runs at `error` with its default
options, so a `default` does not count as covering a closed union: it would hide
every variant added later. Keep a `default` only for open subjects such as
`string`. A value read from another process without a runtime decode is open
too: name its known cases and keep a `default` after them, which the rule still
accepts while it flags a missing named case. An open subject that can be `null`
or `undefined` names that case before its `default`. Where a whole sub-union goes to one
typed mapper, narrow it off with a guard and let the type checker prove the rest
is covered. The rule has no package waiver: fix a new hit, do not switch it off.

A `flatMap` whose callback returns either its own element or `[]` only drops
elements. The `no-flatmap-to-filter` ast-grep rule rejects that shape, and
`x === null ? [] : [x]` with its `undefined` and `||` forms: write `filter`, or
`map` then `filter(Predicate.isNotNull)` and its siblings. It skips a guard
joined with `&&`, which infers no type predicate, so `filter` would keep the
wider element type. A callback that narrows and projects in one step, such as
`kind === "a" ? [value.a] : []`, stays a `flatMap`: `filter` then `map` would
need a hand-written type predicate, and Effect's `Array.filterMap` takes a
`Result`, which reads worse.

Control Center public HTTP contracts must use purpose-built canonical wire
schemas instead of `Schema.NumberFromString`, whose JavaScript coercion accepts
ambiguous forms such as whitespace, signs, exponents, and hexadecimal. An
import-aware local ESLint rule follows namespace and named imports from Effect,
including computed access, destructuring, and re-exports, while allowing local
schema modules that happen to use the same member name.

Awaited cleanup immediately before rethrowing a caught failure must preserve
both causes when cleanup can fail. The ast-grep rule rejects the unsafe direct
`await cleanup(); throw originalFailure` shape; aggregate the setup and cleanup
failures instead.

Control Center path-containment checks must compare complete parent segments.
The scoped ast-grep rule rejects `relative.startsWith("..")`, which incorrectly
classifies a child named `..archive` as parent traversal. Match the exact `..`
segment or `` `..${path.sep}` `` prefix and retain the absolute-path check.

Control Center E2E tests that use Playwright's controllable clock must install
it before the test's first navigation. Bare-block string expressions passed to
`page.evaluate` are rejected; use a typed callback, while simple expressions
and explicit IIFEs remain valid. Browser callbacks must narrow DOM capabilities
instead of escaping through reflective method calls.

Control Center Effect tests must convert file URLs with `Path.fromFileUrl`;
reading `URL.pathname` is neither decoded nor platform-native. The scoped
ast-grep rule leaves HTTP URL inspection and synchronous framework configuration
outside its matcher.

Raw object-store byte removal is private to `ContentStore`, which verifies the
persisted reproducible storage class before delegating. Other production modules
must use the authorized content boundary.

Reviewed Control Center server entrypoints require explicit exported return
types. This check is deliberately scoped to `Auth.ts`, `TerminalRecovery.ts`,
and `ControlCenterServer.ts`; expand the file list only after annotating and
reviewing another boundary.

Built package validation compiles negative consumers for internal
auth/persistence layer factories, compiles a positive offline-backup consumer,
and scans the emitted public declaration chain. This protects the package
boundary against a source barrel accidentally exposing database implementation
details or dropping the supported backup API.

The `rly` registry check rejects project-owned `.d.ts` shims; framework and
test globals belong in the relevant `tsconfig` `types` list. Its packed-package
test walks the declaration symbols reachable from each public diff export and
rejects types originating in `@pierre/diffs`, including package subpaths,
without treating private renderer/worker declarations as public API.

## Agent Guidance

When writing or refactoring Effect code:

- Inspect `repos/effect` before changing Effect-heavy code or adopting an API
  tagged `@stability unstable`.
- Prefer `Context.Service` class syntax plus explicit `Layer.effect` or
  `Layer.succeed` layers.
- Declare new errors with `Schema.TaggedError`. Existing `Data.TaggedError`
  classes are legacy and stay until their code is touched for another reason.
- Preserve unknown failure details in tagged error `cause` fields. When code
  must inspect an unknown failure, use `Predicate.isError`,
  `Predicate.hasProperty`, or `Predicate.isTagged`.
- Decode untrusted data with `Schema.decodeUnknownEffect` or related Schema
  helpers before assigning it to a domain type. Use `Schema.fromJsonString` and
  `Schema.Json` for JSON text boundaries instead of raw `JSON.parse` or
  `JSON.stringify`.
- Use `Clock`, `DateTime`, platform `FileSystem`, `HttpClient`, `Stdio`, and
  `effect/process` in Effect code. Use `Crypto.Crypto` for secure
  random bytes, UUIDs, and digests; use `Random` only for non-security
  randomness. Keep direct host APIs at framework or UI boundaries only when the
  framework requires them.
- Apply `prefer-union-variant-guards` and `derive-tagged-constructors` from
  `.agents/traits` to code you are already changing. They are not repo-wide
  sweeps: a commit that only rewrites guards or constructors elsewhere adds
  churn without a checker to keep it.
- Apply `fake-effect-boundary-services` to tests you are already changing, too.
  A test that stubs a project service is fine when that service has its own
  test running it over the boundary it wraps (`HttpClient`, `FileSystem`,
  `ChildProcessSpawner`, `SqlClient`). When it has none, add that boundary
  test rather than rewriting every caller's test.
- Bind `const x = yield* eff` before passing `x` to a call. Oxlint's
  `effecttsgo/yield-in-call-argument` is an error in package source
  (`oxlint.config.ts`), except control-center and herdr-hub until their
  cleanup lands. Tests keep it as a warning, because `expect(yield* x)` reads
  as one assertion and binding it first only adds a line. Tests means files
  under `test/`, `e2e/` or `dtslint/`, or named `*.test.*` or `*.spec.*`;
  helpers elsewhere, such as `src/testing/`, are source. When the call sat
  behind `&&`, `||`, `??` or `?:`, keep the bound `yield*` behind the same
  condition, unless the effect is a pure read such as `Ref.get`.

## Non-Goals

Some Effect preferences remain documentation instead of hard checks because they
are easy to overfit:

- Broad `from "effect"` import migration. Upstream Effect checks this, but this
  repo currently has many valid existing imports and should migrate deliberately.
- JavaScript `Date` values as domain data. The hard check targets raw
  wall-clock reads (`Date.now()` and zero-argument `new Date()`) inside Effect
  generators, not parsing or formatting an already-known instant.
- `Effect.tryPromise` object-shape policy. Prefer a `catch` mapper to a typed
  error, but ast-grep object-property matching is not robust enough here for a
  hard rule.
