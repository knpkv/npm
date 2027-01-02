# @knpkv/control-center

## 0.25.0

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

- [#1231](https://github.com/knpkv/npm/pull/1231) [`2063a93`](https://github.com/knpkv/npm/commit/2063a937df3265a95acc3270f2869fba6d5a2bbf) Thanks [@konopkov](https://github.com/konopkov)! - Read and write the Confluence sync checkpoint as one value per stored form. The stored strings are unchanged.

- [#1235](https://github.com/knpkv/npm/pull/1235) [`a509b2c`](https://github.com/knpkv/npm/commit/a509b2c07dd58241231846c62f5210dd8fd08ec9) Thanks [@konopkov](https://github.com/konopkov)! - Write `flatMap` callbacks that only drop elements as `filter`, or `map` then `filter`. Behaviour is unchanged.

- [#1234](https://github.com/knpkv/npm/pull/1234) [`7b8df23`](https://github.com/knpkv/npm/commit/7b8df236558690c5d98c371a6533c1b9ffc12005) Thanks [@konopkov](https://github.com/konopkov)! - Name every case of a closed union in each switch instead of absorbing the rest in a default. Behaviour is unchanged.

- [#1241](https://github.com/knpkv/npm/pull/1241) [`78e2644`](https://github.com/knpkv/npm/commit/78e2644f02c7059c0386799d900b3c9230f52c76) Thanks [@konopkov](https://github.com/konopkov)! - Bind each `yield*` result to a const, or map the effect, before passing it to a call in the server application services. Behaviour is unchanged.

- [#1242](https://github.com/knpkv/npm/pull/1242) [`8621d9d`](https://github.com/knpkv/npm/commit/8621d9d1b033052dcbc4124f93742b3cab0c1b7a) Thanks [@konopkov](https://github.com/konopkov)! - Bind each `yield*` result to a const, or map the effect, before passing it to a call in the server persistence and governance modules. Behaviour is unchanged.

- [#1243](https://github.com/knpkv/npm/pull/1243) [`372c715`](https://github.com/knpkv/npm/commit/372c715bd6eaad958802fffcbffaa10f8e1c0c46) Thanks [@konopkov](https://github.com/konopkov)! - Bind each `yield*` result to a const, or map the effect, before passing it to a call in the remaining server, client and script modules. Behaviour is unchanged.
- Updated dependencies [[`3a89986`](https://github.com/knpkv/npm/commit/3a8998642675771b7e4887e85a633d9d206309c3), [`33e4a97`](https://github.com/knpkv/npm/commit/33e4a979e6daedbfb814356ee995d1d6758b67c4), [`e84210b`](https://github.com/knpkv/npm/commit/e84210b073419d9485be3ef5622ab76a4f4e8cdb), [`d04642b`](https://github.com/knpkv/npm/commit/d04642bc6974946f834ab5cea45e9bb69fa38315), [`dbe1bb6`](https://github.com/knpkv/npm/commit/dbe1bb6fdbc094668157b466edc32d95ca88e425), [`8b2755c`](https://github.com/knpkv/npm/commit/8b2755ca96d18c9ca1775818b66fe5ca4a678f2e), [`5d69ec2`](https://github.com/knpkv/npm/commit/5d69ec2e320dda72047edfa69d600a5fbdd1b1c7), [`f396c3d`](https://github.com/knpkv/npm/commit/f396c3d95068f09b83b924b5870af7609341c170)]:
  - @knpkv/codecommit-core@0.32.0
  - @knpkv/confluence-to-markdown@2.6.0
  - @knpkv/ai-claude@0.5.0
  - @knpkv/ai-codex@0.6.0
  - @knpkv/ai-runtime@0.6.0
  - @knpkv/atlassian-common@1.10.0
  - @knpkv/bounded-io@0.4.0
  - @knpkv/browser-pairing@0.9.0
  - @knpkv/clockify-api-client@5.2.0
  - @knpkv/confluence-api-client@2.2.0
  - @knpkv/control-center-sql@0.6.0
  - @knpkv/jira-api-client@4.1.0
  - @knpkv/relay-product@0.7.0
  - @knpkv/review@0.8.0
  - @knpkv/rly@0.26.0

## 0.24.0

### Minor Changes

- [#1188](https://github.com/knpkv/npm/pull/1188) [`2834459`](https://github.com/knpkv/npm/commit/2834459e21c1d0f0e16306d8053ea16fff47a2ae) Thanks [@konopkov](https://github.com/konopkov)! - `GovernedActionEnvelopeV1` now refuses release publication metadata on an action that is not a supported release publication, as `GovernedActionEnvelopeMaterialV1` already did. The repository already refused such rows at digest verification; they are now reported as schema-invalid.

- [#1193](https://github.com/knpkv/npm/pull/1193) [`e64f101`](https://github.com/knpkv/npm/commit/e64f101f44042df7f2d007bbddb35b39f1f54b97) Thanks [@konopkov](https://github.com/konopkov)! - Workspace settings no longer warn that the pipeline catalogue, or a saved target's pipeline, is unavailable while the catalogue is still loading, and no longer report changed targets as invalid while a refresh is in flight; saving waits for the catalogue instead. `ReleaseTargetsEditor` takes an optional `catalogueLoading` prop and `SettingsForm` an optional `targetCatalogueLoading` prop; when set, a null catalogue shows "Loading pipeline catalogue" in an always-mounted status region, and saved mappings show "Loading". Both default to false, so existing callers keep the unavailable state.

- [#1210](https://github.com/knpkv/npm/pull/1210) [`7422a20`](https://github.com/knpkv/npm/commit/7422a209c0f3dcce14ecab5eea1079b6fd9be670) Thanks [@konopkov](https://github.com/konopkov)! - Declare each list once. Relationship endpoint kinds derive from the entity-kind schema; readiness staging reads one `readinessStageOfFactKind` map keyed by every fact kind; `isPluginFailure` is exported from the plugin failures module and keyed by every failure tag; readiness invalidation reasons, Timeline row kinds and CodePipeline action kinds decode with their one schema.

### Patch Changes

- [#1177](https://github.com/knpkv/npm/pull/1177) [`71b63e6`](https://github.com/knpkv/npm/commit/71b63e6dc5e865ee8f6042bbd66b45549fc05347) Thanks [@konopkov](https://github.com/konopkov)! - Replace hand-rolled `Option.match` and `Object.fromEntries(Object.entries(...))` helpers with Effect `Option` and `Record` combinators.

- [#1189](https://github.com/knpkv/npm/pull/1189) [`c3dc447`](https://github.com/knpkv/npm/commit/c3dc4479793c75b80fa61841f0014feee5c2bdda) Thanks [@konopkov](https://github.com/konopkov)! - AWS throttles are classified from one list. `@knpkv/codecommit-core/AwsThrottleErrors.js` exports `throttleTags` and `isThrottleCause`, covering `Throttling`, `ThrottlingException`, `TooManyRequestsException`, `SlowDown` and `RequestLimitExceeded`. Control Center's region discovery no longer reports a `SlowDown` or `RequestLimitExceeded` throttle as an outage, and its CodeCommit plugin now treats `Throttling`, `SlowDown` and `RequestLimitExceeded` as rate limits too. Its CodePipeline plugin now also treats `Throttling` and an unknown provider error whose wire tag is a throttle as a rate limit rather than an outage. Resource discovery also matches a throttle by its `name` and by an unknown provider error's wire tag.

- [#1192](https://github.com/knpkv/npm/pull/1192) [`9110daf`](https://github.com/knpkv/npm/commit/9110daf096d0ba4b67f72122d70004ea190a1fed) Thanks [@konopkov](https://github.com/konopkov)! - Release work no longer colours a status by substring. Jira statuses match whole words and skip a phrase right after "not", "non", "never", "not yet" or a "n't" contraction, so "Unresolved", "Unblocked", "Not Done" and "Not yet ready" are neutral rather than green or red. Pull requests, pipelines, pages, deployments and time entries take their tone from their typed state, so a pull request whose review was never requested is neutral rather than in progress.

- [#1212](https://github.com/knpkv/npm/pull/1212) [`9e499dd`](https://github.com/knpkv/npm/commit/9e499ddea462311c83d6e11e060cec02299940f2) Thanks [@konopkov](https://github.com/konopkov)! - Name six domain decisions once, with no change in behaviour: which CodePipeline executions may be retried, what kind of identity a connection test proved, how a re-review classifies each earlier suggestion, when a readiness check or execution is in flight, when a failed readiness fact blocks, and when another tab's Confluence synchronization covers a request.
- Updated dependencies [[`71b63e6`](https://github.com/knpkv/npm/commit/71b63e6dc5e865ee8f6042bbd66b45549fc05347), [`96b1bfb`](https://github.com/knpkv/npm/commit/96b1bfbf7ded9c89605a8c78564349493ada0920), [`c3dc447`](https://github.com/knpkv/npm/commit/c3dc4479793c75b80fa61841f0014feee5c2bdda), [`f7c4b72`](https://github.com/knpkv/npm/commit/f7c4b72a3b2ef3f43d9b4554cad13af42d5230a9), [`4008c6d`](https://github.com/knpkv/npm/commit/4008c6db339c467c6ef43a286bbd5489b366c649), [`5b19715`](https://github.com/knpkv/npm/commit/5b19715ffaf5df861facc237705a7a41a82c7dbc), [`7130d1f`](https://github.com/knpkv/npm/commit/7130d1fccd6de3c1ee0db6b6dc2b5622d58c72d7), [`b5f2b53`](https://github.com/knpkv/npm/commit/b5f2b53a7ca5bf86f68038a228543059f7f2d0d2), [`3bfa3ec`](https://github.com/knpkv/npm/commit/3bfa3ec9900af8987cfc81cc29036baea2bbde95)]:
  - @knpkv/ai-codex@0.5.5
  - @knpkv/codecommit-core@0.31.0
  - @knpkv/confluence-to-markdown@2.5.6
  - @knpkv/atlassian-common@1.9.5

## 0.23.2

### Patch Changes

- [#1164](https://github.com/knpkv/npm/pull/1164) [`224d82b`](https://github.com/knpkv/npm/commit/224d82b604b72c008d331098eaabadc1075695e4) Thanks [@konopkov](https://github.com/konopkov)! - Patch the react-router and ws advisories: react-router 8.5.1 and ws 8.23.0. typescript-eslint 8.74 now flags a schema used only as a type, so those schemas are exported.

- [#1151](https://github.com/knpkv/npm/pull/1151) [`c3c1278`](https://github.com/knpkv/npm/commit/c3c1278aeaebc6bff7fcb44dc2863eadb7fb619e) Thanks [@konopkov](https://github.com/konopkov)! - Build permission prompts and published review results as real Schema class instances instead of plain objects, and drop Effect suppressions the language service no longer needs.
- Updated dependencies [[`c1052a2`](https://github.com/knpkv/npm/commit/c1052a200bd9b772e454ed5944ef4b7cdfcdb575), [`50425b5`](https://github.com/knpkv/npm/commit/50425b54c8e16a3765b5388c6da7d1ee4747c09c), [`c3c1278`](https://github.com/knpkv/npm/commit/c3c1278aeaebc6bff7fcb44dc2863eadb7fb619e), [`46bde0b`](https://github.com/knpkv/npm/commit/46bde0bd67c06d5763f9098744de63984b304839)]:
  - @knpkv/clockify-api-client@5.1.2
  - @knpkv/codecommit-core@0.30.0
  - @knpkv/jira-api-client@4.0.0

## 0.23.1

### Patch Changes

- Updated dependencies [[`7ecb2d6`](https://github.com/knpkv/npm/commit/7ecb2d6f3a19d582d286768973a57dbab5786738)]:
  - @knpkv/rly@0.25.0
  - @knpkv/relay-product@0.6.4
  - @knpkv/review@0.7.2

## 0.23.0

### Minor Changes

- [#1040](https://github.com/knpkv/npm/pull/1040) [`902312c`](https://github.com/knpkv/npm/commit/902312c8f520e0e032ac675468918af35672724a) Thanks [@konopkov](https://github.com/konopkov)! - The default data root moved: it is now `$XDG_DATA_HOME/control-center`, or `~/.local/share/control-center`, instead of `.control-center` in the current directory, so `npx @knpkv/control-center` finds the same data from anywhere. Existing data roots are not migrated. `CONTROL_CENTER_DATA_ROOT` still overrides the default. If a `.control-center` is left in the current directory, Control Center names it and says how to keep it (`CONTROL_CENTER_DATA_ROOT=<path>`) or move it (`backup`, then `restore`). Until the new default exists it refuses to start, rather than opening an empty app; `restore` still runs.

### Patch Changes

- [#1041](https://github.com/knpkv/npm/pull/1041) [`6e6d029`](https://github.com/knpkv/npm/commit/6e6d029fd0979aca90815ab4a0a6d8bed5967887) Thanks [@konopkov](https://github.com/konopkov)! - READMEs open with "Run it on its own": the `npx` command, its port, and what it runs without. Packages with no executable say where they run instead. CodeCommit web no longer claims it needs Bun; only the terminal UI does.
- Updated dependencies [[`6e6d029`](https://github.com/knpkv/npm/commit/6e6d029fd0979aca90815ab4a0a6d8bed5967887)]:
  - @knpkv/review@0.7.1

## 0.22.0

### Minor Changes

- [#1037](https://github.com/knpkv/npm/pull/1037) [`c2fdb19`](https://github.com/knpkv/npm/commit/c2fdb1980aa21778918ef054cefbc1103c8fbcc0) Thanks [@konopkov](https://github.com/konopkov)! - `control-center --help` and `-h` print the usage line on stdout and exit 0, so `npx @knpkv/control-center --help` shows the commands instead of failing.

## 0.21.0

### Minor Changes

- [#1005](https://github.com/knpkv/npm/pull/1005) [`3aaf395`](https://github.com/knpkv/npm/commit/3aaf39582fc38ce15bef2c22e24dc3387c01b797) Thanks [@konopkov](https://github.com/konopkov)! - Rebuild the AWS account setup form to its design. The open form is one panel across CodeCommit and CodePipeline that spans the card row. Opening it scrolls it into view and moves focus to its heading.

  - **Profile and region:** the profile is a select of the profiles detected on this machine, and the region is a select of the account's enabled regions, starting on the profile's own. A profile that can't list regions types one instead.
  - **Errors:** a missing value is marked on its own field, with no banner. When an organization policy blocks CodeCommit and CodePipeline is denied too, the region field says the region may not be allowed. Per-service discovery failures are listed with a short label each.
  - **Discovered resources:** they appear as checkbox grids with their counts, and a service that fails on refresh still lists the names already selected.
  - **Following:** manual name entry starts closed, and the submit button counts the resources it will follow.

### Patch Changes

- Updated dependencies [[`f0f1efb`](https://github.com/knpkv/npm/commit/f0f1efb45da5eb4636b38e8cc00b7849b3c5b4b0), [`7015e2c`](https://github.com/knpkv/npm/commit/7015e2cd1315f80a6198e62c0344bb41cb3d68dd), [`c3c109c`](https://github.com/knpkv/npm/commit/c3c109ca2888b63a04b14135169f8479c5c05bfc), [`aa4b0e4`](https://github.com/knpkv/npm/commit/aa4b0e44163bea9f5416be905653e88bbc50006f), [`bf62e19`](https://github.com/knpkv/npm/commit/bf62e19a1db55acd14169dbd315e694cc9e15e8a)]:
  - @knpkv/clockify-api-client@5.1.0
  - @knpkv/codecommit-core@0.29.0
  - @knpkv/review@0.7.0
  - @knpkv/rly@0.24.0
  - @knpkv/confluence-api-client@2.1.0
  - @knpkv/confluence-to-markdown@2.5.5
  - @knpkv/jira-api-client@3.3.0
  - @knpkv/relay-product@0.6.3

## 0.20.0

### Minor Changes

- [#999](https://github.com/knpkv/npm/pull/999) [`09576ea`](https://github.com/knpkv/npm/commit/09576ea791d11b44cb5d760be7300162f2955dce) Thanks [@konopkov](https://github.com/konopkov)! - Add owner-only AWS region discovery: `POST /api/v1/plugins/discovery/aws-regions` lists the enabled regions of a local AWS profile's account through one read-only `account:ListRegions` call, so the setup form can offer them; a profile without that action gets `{ _tag: "denied" }` rather than an outage. Resource discovery also reports `organizationPolicyDenied: true` when CodeCommit's denial names a service control policy and CodePipeline is denied too, so the form can say an organization policy blocks CodeCommit in the chosen region (CodePipeline is denied too) instead of showing two permission failures.

### Patch Changes

- [#1006](https://github.com/knpkv/npm/pull/1006) [`6720eb1`](https://github.com/knpkv/npm/commit/6720eb18d882e54a5ceec490a22023d83f633b66) Thanks [@konopkov](https://github.com/konopkov)! - The connection card's Permissions section names the operations Control Center uses with the connection in plain words ("Read items, read file changes, read pipeline logs") instead of capability ids such as `entity.read v1`, and says when they are paused because the connection is turned off.
- Updated dependencies [[`f878a60`](https://github.com/knpkv/npm/commit/f878a60b1c00f5eda9db72488f749b5b322a6b03)]:
  - @knpkv/review@0.6.0

## 0.19.3

### Patch Changes

- [#997](https://github.com/knpkv/npm/pull/997) [`4f84e0a`](https://github.com/knpkv/npm/commit/4f84e0a2f45cffb7b2ecf273a9af23545403671f) Thanks [@konopkov](https://github.com/konopkov)! - The Overview's first-service cards lose their 3px service-coloured top bar and keep an even 1px border, as the design draws them. rly's stripe lint now treats a card's block-start (top) edge like an inline side: a coloured or thick top bar, as a border or as an inset shadow, is a stripe; block-end underlines (tabs) stay allowed. Existing top bars elsewhere are baselined with their reason.
- Updated dependencies [[`4f84e0a`](https://github.com/knpkv/npm/commit/4f84e0a2f45cffb7b2ecf273a9af23545403671f)]:
  - @knpkv/rly@0.23.1

## 0.19.2

### Patch Changes

- [#991](https://github.com/knpkv/npm/pull/991) [`5b98d96`](https://github.com/knpkv/npm/commit/5b98d968b38fa2335794ca3c8b74fede890a78b6) Thanks [@konopkov](https://github.com/konopkov)! - Browser sessions ("Revoked", "last used", the pairing code's expiry), a stale release target ("Stale since"), and authorized shares (the link's expiry, and the shared item's observed and expiry times) now read as "14 Jul 2026, 10:00 UTC" instead of raw ISO text, each inside a `<time datetime>` with the exact instant.

## 0.19.1

### Patch Changes

- [#985](https://github.com/knpkv/npm/pull/985) [`eb14276`](https://github.com/knpkv/npm/commit/eb1427678f568c86ac94e0e48fc61716b2bd59fd) Thanks [@konopkov](https://github.com/konopkov)! - The connection card shows its test and last-sync times as readable UTC times ("14 Jul 2026, 10:00 UTC"), like the Overview's Sources panel. Before, it showed raw ISO text, and the last successful sync rendered as an internal `DateTime.Utc(…)` string. Both now sit in a `<time datetime>` element carrying the exact instant.

## 0.19.0

### Minor Changes

- [#973](https://github.com/knpkv/npm/pull/973) [`4d52f15`](https://github.com/knpkv/npm/commit/4d52f15a716010ed25841fd830b284a9f4e63a9d) Thanks [@konopkov](https://github.com/konopkov)! - AWS setup and source health say what went wrong and how to fix it:

  - **Expired AWS sign-in:** discovery returns `AwsSignInRequiredApiError`. For an IAM Identity Center profile the form names the exact `aws sso login --profile` command to run; for other profiles it asks to renew the credentials in the AWS config.
  - **Profile detection:** marks Identity Center profiles (`sso_session` or `sso_start_url`), and no longer lists `[sso-session …]` or `[services …]` sections as profiles.
  - **Unknown profile:** a profile this machine doesn't have is refused before AWS is asked, with the detected profiles named.
  - **Empty region:** a verified account with nothing in the region points at another region.
  - **Configuration failures:** a missing repository is a new `configuration` failure class. It reads "Needs correction" with a sentence pointing at the connection, never "Sync again".
  - **Overview Sources panel:** each source connection shows its own health (Healthy, Degraded, Unavailable, Disabled, Not checked) with its reason or check time. This replaces the sentence that called every enabled source connected. `PortfolioPresentation` gains `sources`.

### Patch Changes

- Updated dependencies [[`4d52f15`](https://github.com/knpkv/npm/commit/4d52f15a716010ed25841fd830b284a9f4e63a9d)]:
  - @knpkv/codecommit-core@0.28.0

## 0.18.5

### Patch Changes

- Updated dependencies [[`0954249`](https://github.com/knpkv/npm/commit/0954249550a49dfb924294e9f368f9a43721b1a8), [`8d9ebb3`](https://github.com/knpkv/npm/commit/8d9ebb30835a3ec808a9e8689f1fac81980d4489)]:
  - @knpkv/clockify-api-client@5.0.0
  - @knpkv/jira-api-client@3.2.0

## 0.18.4

### Patch Changes

- Updated dependencies [[`a4d13af`](https://github.com/knpkv/npm/commit/a4d13af29b77e1b6b6752715799c219fd91070b2), [`a4d13af`](https://github.com/knpkv/npm/commit/a4d13af29b77e1b6b6752715799c219fd91070b2)]:
  - @knpkv/codecommit-core@0.27.0
  - @knpkv/review@0.5.0

## 0.18.3

### Patch Changes

- [#958](https://github.com/knpkv/npm/pull/958) [`fb09f42`](https://github.com/knpkv/npm/commit/fb09f424ddd8b8b7b65fc71d6361dd7e2caca418) Thanks [@konopkov](https://github.com/konopkov)! - Pin `@effect/platform-node-shared` to the same release as `effect`. `@effect/platform-node` declares it with a caret range, so a fresh install picked up a newer release that imports `Path.make`, which `effect` 4.0.0 lacks. The CLI then failed at startup with npm or pnpm.
- Updated dependencies [[`fb09f42`](https://github.com/knpkv/npm/commit/fb09f424ddd8b8b7b65fc71d6361dd7e2caca418)]:
  - @knpkv/atlassian-common@1.9.4
  - @knpkv/confluence-to-markdown@2.5.4

## 0.18.2

### Patch Changes

- Updated dependencies [[`40877b7`](https://github.com/knpkv/npm/commit/40877b7ab5a8395e4c0a69099699a58154728f54), [`381ea6b`](https://github.com/knpkv/npm/commit/381ea6bba0c487987c3a2599c9e692ae3cd89009)]:
  - @knpkv/clockify-api-client@4.0.0
  - @knpkv/jira-api-client@3.0.0

## 0.18.1

### Patch Changes

- [#879](https://github.com/knpkv/npm/pull/879) [`dc8e9fa`](https://github.com/knpkv/npm/commit/dc8e9faabf684a0bcc946fed6ed1295381530e7a) Thanks [@konopkov](https://github.com/konopkov)! - Workspaces with more than 50 releases keep their verified delivery links and readiness assessments when unchanged provider data synchronizes.

## 0.18.0

### Minor Changes

- [#874](https://github.com/knpkv/npm/pull/874) [`efb12b9`](https://github.com/knpkv/npm/commit/efb12b9729b1b9637b7df6b36fba008cf530e2f0) Thanks [@konopkov](https://github.com/konopkov)! - Overview's live updates no longer disconnect after a keepalive, so changes appear immediately instead of after a growing reconnect delay. Connection summaries now expose an optional runtime revision so live refreshes reload only the connection details that changed.

  An update already being read finishes before a normally closed live stream reconnects. Services retries unavailable connection details on the next refresh and shows completed syncs in other open clients.

## 0.17.1

### Patch Changes

- Updated dependencies [[`1ffd400`](https://github.com/knpkv/npm/commit/1ffd4002d82cb981cb203b77c67844002179bcf9)]:
  - @knpkv/rly@0.23.0
  - @knpkv/relay-product@0.6.2
  - @knpkv/review@0.4.13

## 0.17.0

### Minor Changes

- [#850](https://github.com/knpkv/npm/pull/850) [`5db8146`](https://github.com/knpkv/npm/commit/5db8146fa812d17d2c2c630cde641be5d654bdac) Thanks [@konopkov](https://github.com/konopkov)! - Add non-destructive terminal sign-in that reuses or starts the local server, with a 60-second fragment handoff and an explicit foreground serve command. Allow the shared owner control route to use an application-owned pairing issuer.

- [#849](https://github.com/knpkv/npm/pull/849) [`7f91b6f`](https://github.com/knpkv/npm/commit/7f91b6f948f0da53941f9ab4d9d735a8ffc2530f) Thanks [@konopkov](https://github.com/konopkov)! - Export controlled browser views with their props and stylesheet.

### Patch Changes

- Updated dependencies [[`5db8146`](https://github.com/knpkv/npm/commit/5db8146fa812d17d2c2c630cde641be5d654bdac)]:
  - @knpkv/browser-pairing@0.8.0

## 0.16.4

### Patch Changes

- Updated dependencies [[`929ef05`](https://github.com/knpkv/npm/commit/929ef055945cffcdb9d78fc2708ee1871c1126e3)]:
  - @knpkv/browser-pairing@0.7.0

## 0.16.3

### Patch Changes

- Updated dependencies [[`d9b889e`](https://github.com/knpkv/npm/commit/d9b889e13690c701f94448d831efbc0ae875624f)]:
  - @knpkv/browser-pairing@0.6.0

## 0.16.2

### Patch Changes

- Updated dependencies [[`a530ddf`](https://github.com/knpkv/npm/commit/a530ddffe40953328aa6e216d42e66a836ffd681)]:
  - @knpkv/codecommit-core@0.26.0

## 0.16.1

### Patch Changes

- [#815](https://github.com/knpkv/npm/pull/815) [`3288f50`](https://github.com/knpkv/npm/commit/3288f503bab899a7a5199f2742b4e56494b96883) Thanks [@konopkov](https://github.com/konopkov)! - Join queued or running synchronization on the same workspace connection without spending another manual request budget. Keep server-owned sync progress visible and disable duplicate Sync actions.

- [#823](https://github.com/knpkv/npm/pull/823) [`58a1d0d`](https://github.com/knpkv/npm/commit/58a1d0d50a97c0bc7db060dffd7ab4d2b9550965) Thanks [@konopkov](https://github.com/konopkov)! - Keep connected service cards and focus visible during refreshes, and reconcile concurrent creation and overview responses without duplicate or older connection data. Explain held releases using their actual readiness findings and target configuration.
- Updated dependencies [[`c7fa96b`](https://github.com/knpkv/npm/commit/c7fa96be781457406e8de323bffdd9e137e66127), [`2dc1b33`](https://github.com/knpkv/npm/commit/2dc1b33cf3c27ee2cc61e5476a6665e574a46792), [`0fa3c3a`](https://github.com/knpkv/npm/commit/0fa3c3a81a4f1b30c43091f82a8ecdd68ddbfcd0)]:
  - @knpkv/bounded-io@0.3.0
  - @knpkv/browser-pairing@0.5.1
  - @knpkv/rly@0.22.1
  - @knpkv/ai-claude@0.4.4
  - @knpkv/ai-codex@0.5.4
  - @knpkv/ai-runtime@0.5.3

## 0.16.0

### Minor Changes

- [#811](https://github.com/knpkv/npm/pull/811) [`9b94021`](https://github.com/knpkv/npm/commit/9b9402149415f3c6d1fa3f394820056d4438442c) Thanks [@konopkov](https://github.com/konopkov)! - Scope manual sync budgets to authenticated connections with a separate peer cap, queue server-owned onboarding independently, and show named retry guidance. Add a queued synchronization result and optional typed request-budget fields. Refresh Services from durable completion events and tolerate future live invalidation reasons.

## 0.15.1

### Patch Changes

- Updated dependencies [[`3c5bfb7`](https://github.com/knpkv/npm/commit/3c5bfb7fee6e8fb14fe64a28688be752a5cb60b9)]:
  - @knpkv/rly@0.22.0
  - @knpkv/relay-product@0.6.1
  - @knpkv/review@0.4.12

## 0.15.0

### Minor Changes

- [#799](https://github.com/knpkv/npm/pull/799) [`593f7fe`](https://github.com/knpkv/npm/commit/593f7feb254a5206716bc8e418d91065d0b5859b) Thanks [@konopkov](https://github.com/konopkov)! - Evaluate configured release readiness after provider synchronization, with exact relationship evidence, audited gate waivers, durable failure recovery, and live portfolio updates.

### Patch Changes

- Updated dependencies [[`5373375`](https://github.com/knpkv/npm/commit/53733753079c8b439f1574ceb23cafc9718aba57)]:
  - @knpkv/browser-pairing@0.5.0

## 0.14.1

### Patch Changes

- [#796](https://github.com/knpkv/npm/pull/796) [`140a9e6`](https://github.com/knpkv/npm/commit/140a9e67a56273e3411cd80256ab4ee79578f7df) Thanks [@konopkov](https://github.com/konopkov)! - Keep missing delivery links isolated across provider accounts whose repositories share pull-request numbers. No migration is required; existing placeholders are kept as-is.

## 0.14.0

### Minor Changes

- [#794](https://github.com/knpkv/npm/pull/794) [`dba7d9c`](https://github.com/knpkv/npm/commit/dba7d9cae83b8bdf6ad2dea3437921600b164169) Thanks [@konopkov](https://github.com/konopkov)! - Configure named release environments with ordered pipeline stage ranges in governed workspace settings. Show held releases with a configuration link when delivery targets are missing or stale.

- [#795](https://github.com/knpkv/npm/pull/795) [`38c0caa`](https://github.com/knpkv/npm/commit/38c0caa1ee9f3c9a2cf4a8876aa115554754dbe2) Thanks [@konopkov](https://github.com/konopkov)! - Project release source availability from the latest connection health while preserving the last successful read. Add typed source-unavailable freshness and optional health outcomes to portfolio invalidation events, including stable failure-start and legacy-history fallback presentation.

### Patch Changes

- Updated dependencies [[`70f28c7`](https://github.com/knpkv/npm/commit/70f28c782bc8621513b9255e245533a7baa5d710)]:
  - @knpkv/rly@0.21.0
  - @knpkv/relay-product@0.6.0
  - @knpkv/review@0.4.11

## 0.13.0

### Minor Changes

- [#756](https://github.com/knpkv/npm/pull/756) [`fed0841`](https://github.com/knpkv/npm/commit/fed084126ca45b2d553d7c8e7813445edff04c56) Thanks [@konopkov](https://github.com/konopkov)! - PR-review evidence validation now reads the exact base and head from the host's own source checkout instead of the agent-writable sandbox copy. Refs, replacement refs, or object files rewritten inside the sandbox can no longer change what validation sees. The host reads run `git` as argv without a shell, with replacement objects disabled and no global or system configuration. Sandbox commands now run in a non-login shell. Review sandbox sessions expose these reads as `revisions`, and the sessions layer now requires `FileSystem` and `Path`.

- [#760](https://github.com/knpkv/npm/pull/760) [`82073e5`](https://github.com/knpkv/npm/commit/82073e5e01563e943a7c4d55b6041d2551278b4b) Thanks [@konopkov](https://github.com/konopkov)! - Live event streams now re-check their session with a validation-only lookup (token, revocation, idle and absolute expiry) that records no activity. A browser tab left open no longer keeps an idle session alive past its 12-hour idle limit. Adds `Auth.validateSession` and the `validate-session` persistence operation.

- [#761](https://github.com/knpkv/npm/pull/761) [`1142447`](https://github.com/knpkv/npm/commit/1142447e58fe4359d5cdb584029f189ef7e9715f) Thanks [@konopkov](https://github.com/konopkov)! - Timeline CSV and JSON exports are now `POST` requests that require an allowed `Origin` and the session's CSRF token. Each download records an export audit row, so it can no longer be triggered by a cross-site `GET`. API clients must switch `exportCsv` and `exportJson` calls to the mutation client.

### Patch Changes

- [#763](https://github.com/knpkv/npm/pull/763) [`bc2d9ad`](https://github.com/knpkv/npm/commit/bc2d9adcdeef47937a76748ae4e1c60ba2866fd4) Thanks [@konopkov](https://github.com/konopkov)! - AWS credential resolution now passes every profile name, `default` included, explicitly to the SDK. When a profile has no SSO configuration, resolution reads only that profile from shared configuration (`fromIni`). Ambient environment, web-identity, and instance credentials can no longer stand in for a named profile, so the identity used always matches the profile shown in the UI and audit records.

- [`4ebe301`](https://github.com/knpkv/npm/commit/4ebe30154220bff53ec507a0d70c5f8f4a543c5a) Thanks [@konopkov](https://github.com/konopkov)! - Docs and comments state each rule and its reason directly instead of pointing at internal decision records.

- [#778](https://github.com/knpkv/npm/pull/778) [`8b38b38`](https://github.com/knpkv/npm/commit/8b38b38f654f1a0842f49794ad8bbff6023ae718) Thanks [@konopkov](https://github.com/konopkov)! - Each plugin connection now uses only its own credentials. Connection tests check credential isolation and authentication failures so a connection cannot report healthy using another connection's credentials.
- Updated dependencies [[`bc2d9ad`](https://github.com/knpkv/npm/commit/bc2d9adcdeef47937a76748ae4e1c60ba2866fd4), [`6644cb7`](https://github.com/knpkv/npm/commit/6644cb74218d7daf7f618f1da69dc30e4aa3d93a), [`4ebe301`](https://github.com/knpkv/npm/commit/4ebe30154220bff53ec507a0d70c5f8f4a543c5a)]:
  - @knpkv/codecommit-core@0.25.1
  - @knpkv/rly@0.20.0
  - @knpkv/browser-pairing@0.4.1
  - @knpkv/relay-product@0.5.2
  - @knpkv/review@0.4.10

## 0.12.4

### Patch Changes

- [#721](https://github.com/knpkv/npm/pull/721) [`8ec9f2a`](https://github.com/knpkv/npm/commit/8ec9f2adc73078131f322272bd484f6c53d115d0) Thanks [@konopkov](https://github.com/konopkov)! - Offline backups no longer publish a snapshot older than its WAL. A SQLite connection closing after the database was copied checkpoints the WAL into the database and deletes it, so the copy missed what the WAL held while every sidecar check passed. The capture now compares the database and its sidecars before the copy and after the sidecar copies, and starts the attempt again when anything changed.
- Updated dependencies [[`e6fd46d`](https://github.com/knpkv/npm/commit/e6fd46d85a2f109da9b80ff4aa96cee4ae4f5bf5), [`94d8fdd`](https://github.com/knpkv/npm/commit/94d8fdd38022e2aa68f8bf4dd87924a542e9a7ea), [`116c0c2`](https://github.com/knpkv/npm/commit/116c0c2d47b6f739f33b47473b03b4874d961e31), [`5f0ec77`](https://github.com/knpkv/npm/commit/5f0ec779cffd2bbb3a9b8b2ce4bb00cbfc814db6), [`ea0c0ed`](https://github.com/knpkv/npm/commit/ea0c0ed700cb69dd86e56fba425dd16d9869a577)]:
  - @knpkv/relay-product@0.5.0
  - @knpkv/rly@0.19.0
  - @knpkv/review@0.4.9

## 0.12.3

### Patch Changes

- Updated dependencies [[`7267362`](https://github.com/knpkv/npm/commit/72673622a770d5b40c695fe13b36a82f80e78cf4), [`8af4c75`](https://github.com/knpkv/npm/commit/8af4c7569dc195201e29dbf902b6bb221ec78f84), [`eb2ddfd`](https://github.com/knpkv/npm/commit/eb2ddfd124b3e8805d886fa26c178aa59231f1b4)]:
  - @knpkv/relay-product@0.4.0
  - @knpkv/rly@0.18.0
  - @knpkv/review@0.4.8

## 0.12.2

### Patch Changes

- Updated dependencies [[`c09fc0f`](https://github.com/knpkv/npm/commit/c09fc0f2e807546f5910a4e9240a7ce848d3e442)]:
  - @knpkv/codecommit-core@0.25.0

## 0.12.1

### Patch Changes

- [#692](https://github.com/knpkv/npm/pull/692) [`db715d9`](https://github.com/knpkv/npm/commit/db715d9213828858d72ea7f961dc87dca155b423) Thanks [@konopkov](https://github.com/konopkov)! - On Active work, the release mark and the service title share a row only while both fit; on a phone the title wraps below the mark instead of being crushed beside it.

- [#695](https://github.com/knpkv/npm/pull/695) [`07c9818`](https://github.com/knpkv/npm/commit/07c9818ab4580360c0346155ebf1e56e0efd3fa8) Thanks [@konopkov](https://github.com/konopkov)! - On phones the page is drawn edge to edge and keeps the header, page and bottom navigation clear of the notch and home indicator; on touch screens the navigation and Confluence toolbar targets are 44px tall, the Back link has a 44px target, and the browser permission select, the Items, Timeline and Open PR fields and the code editors read at 16px, so focusing them no longer zooms the page.

- [#693](https://github.com/knpkv/npm/pull/693) [`9381eb4`](https://github.com/knpkv/npm/commit/9381eb4838102c535179fb2c7023ae3405f2afd5) Thanks [@konopkov](https://github.com/konopkov)! - On a phone, the header keeps Open PR, Search and Relay together: beside the brand when they fit, otherwise on their own row below it, never split across two. The header clears the top edge and the notch.

- [#683](https://github.com/knpkv/npm/pull/683) [`12fe95c`](https://github.com/knpkv/npm/commit/12fe95cc590c1487685589feab0364847f7b585e) Thanks [@konopkov](https://github.com/konopkov)! - Workspace settings fit a 320px phone: page and card padding shrink with the viewport instead of stacking fixed 32px and 48px gutters, the Browsers card wraps its action below its text instead of squeezing the words, and long section titles hyphenate where the browser can.

- [#687](https://github.com/knpkv/npm/pull/687) [`ab6b732`](https://github.com/knpkv/npm/commit/ab6b7329bcc49337a658abaaf708fba2ce9ced44) Thanks [@konopkov](https://github.com/konopkov)! - Browser builds now target Chrome 123, Edge 123, Firefox 120 and Safari 17.6, the floor the CSS already relies on for `light-dark()` and `safe` alignment. Before, they targeted Vite's default (Chrome 111, Safari 16.4), so Lightning CSS rewrote `light-dark()` into its custom-property polyfill. Built CSS now keeps `light-dark()` native. For `@knpkv/rly` consumers, the published stylesheet assumes those browsers.
- Updated dependencies [[`faddacc`](https://github.com/knpkv/npm/commit/faddacc829272ec3b580af00ee6e581294be76e7), [`8f49d5b`](https://github.com/knpkv/npm/commit/8f49d5bafad19c7e3163538f7acb2f0f7de4d2d1), [`0848452`](https://github.com/knpkv/npm/commit/0848452bb7faecbf71c207648b430b895429da32), [`1cecd7c`](https://github.com/knpkv/npm/commit/1cecd7c454fdbdf042f7a3fd25a200805500881f), [`48830f8`](https://github.com/knpkv/npm/commit/48830f89057919d23ca408192cb68ac1893c8e96), [`799414f`](https://github.com/knpkv/npm/commit/799414f37422e7aeaf0a36bb80d8d878d75f5a10), [`2540508`](https://github.com/knpkv/npm/commit/2540508d00dc60c3842817df8ca37ce6c6a6179b), [`0848452`](https://github.com/knpkv/npm/commit/0848452bb7faecbf71c207648b430b895429da32), [`1902d84`](https://github.com/knpkv/npm/commit/1902d84417dc050cd7fe7a2472071275424f1e4f), [`ab6b732`](https://github.com/knpkv/npm/commit/ab6b7329bcc49337a658abaaf708fba2ce9ced44)]:
  - @knpkv/codecommit-core@0.24.0
  - @knpkv/rly@0.17.0
  - @knpkv/review@0.4.7
  - @knpkv/relay-product@0.3.1

## 0.12.0

### Minor Changes

- [#663](https://github.com/knpkv/npm/pull/663) [`69b015c`](https://github.com/knpkv/npm/commit/69b015cb21c15723688acff8a22515fdc4cd09d6) Thanks [@konopkov](https://github.com/konopkov)! - Relay opens from one header launcher into one panel, replacing the "Ask Relay" link and the fixed chip. A PR page opens straight into its thread and notes the review panel on the page; elsewhere the panel offers the release conversation (or Relay's full page), which keeps its route and calling page, then the PR locator.

### Patch Changes

- [#672](https://github.com/knpkv/npm/pull/672) [`1ad3453`](https://github.com/knpkv/npm/commit/1ad345324b80b58c00cb7827aaab9f74634ef9e7) Thanks [@konopkov](https://github.com/konopkov)! - Hover styles apply only to a fine pointer, motion runs only when reduced motion is not requested, keyboard focus on page headings and the command search shows the focus ring, and overflow clipping and sizing use clip and logical properties.
- Updated dependencies [[`1ea00b5`](https://github.com/knpkv/npm/commit/1ea00b527ca09262c38856da6cc143e86c0af6d1), [`000d102`](https://github.com/knpkv/npm/commit/000d1022ea889bed988ec5c93754c2606c501e26), [`26d9de9`](https://github.com/knpkv/npm/commit/26d9de9c64b78da62ab462856cbd09e9137eb40f), [`69b015c`](https://github.com/knpkv/npm/commit/69b015cb21c15723688acff8a22515fdc4cd09d6), [`4ed3921`](https://github.com/knpkv/npm/commit/4ed39215d9d61071d6ce040b5a5cac77db963327), [`8e2091a`](https://github.com/knpkv/npm/commit/8e2091af22179180f401b7eeb42b578ea785a492), [`aa274d2`](https://github.com/knpkv/npm/commit/aa274d2ef7b40c194acd57d204c158e46992386c), [`69b015c`](https://github.com/knpkv/npm/commit/69b015cb21c15723688acff8a22515fdc4cd09d6), [`67f7ea1`](https://github.com/knpkv/npm/commit/67f7ea1a5e3c0281da1d627fce940975e2db0cf4), [`f5f5fd9`](https://github.com/knpkv/npm/commit/f5f5fd98dcea7b7df1b226043e89ffb6decaffad), [`ce3234a`](https://github.com/knpkv/npm/commit/ce3234a201e3336b17f22219c8215d11eecc3408), [`4a41bf8`](https://github.com/knpkv/npm/commit/4a41bf82e327ec66a5df1202920f08e8e51554a4), [`e584518`](https://github.com/knpkv/npm/commit/e584518c9c98186e331a9962c4c6347c470cb3c5), [`d476bb0`](https://github.com/knpkv/npm/commit/d476bb0b2e2399c72eb2cd7b8c6005d833464598), [`4ed3921`](https://github.com/knpkv/npm/commit/4ed39215d9d61071d6ce040b5a5cac77db963327), [`765e850`](https://github.com/knpkv/npm/commit/765e850895d4edc16a75b3af072f71d527ad0b8c), [`a5a7fcf`](https://github.com/knpkv/npm/commit/a5a7fcf055bfa7d0f6a1c1a0ae2cf4bc2eb8ab81)]:
  - @knpkv/confluence-to-markdown@2.5.3
  - @knpkv/codecommit-core@0.23.1
  - @knpkv/relay-product@0.3.0
  - @knpkv/review@0.4.6
  - @knpkv/rly@0.16.0
  - @knpkv/atlassian-common@1.9.3

## 0.11.0

### Minor Changes

- [#637](https://github.com/knpkv/npm/pull/637) [`2743acd`](https://github.com/knpkv/npm/commit/2743acd2a373b18b744503c63780230429a12583) Thanks [@konopkov](https://github.com/konopkov)! - Connecting a resource now syncs it. Before, nothing synced until someone found **Sync now** behind a resource's collapsed controls, so a first run showed "Healthy" next to empty Items.

  - Connecting a resource whose connection test passes starts its first sync. Opening Services never starts one.
  - Until it first syncs, a resource reads "Not synced yet", "Syncing…" or "Sync failed", never "Healthy". Inside an account it opens so **Sync now** is visible.
  - A failed sync says why, as a sentence with its fix. `PluginSynchronizationState` gains `failure` (failure class and safe message, from the failure recorded on the connection's health); an absent field decodes as null, and code that builds the type sets `failure` (null when the sync didn't fail).
  - Credential failures are stated once on the account card, with **Check again**, not on each resource.
  - Sync copy uses "sync": "Synced 2 min ago, 19:33" replaces ISO timestamps.

### Patch Changes

- Updated dependencies [[`1118080`](https://github.com/knpkv/npm/commit/1118080aad8616fa9f19c15cbcf5b3f4df0160a1), [`dfa2d94`](https://github.com/knpkv/npm/commit/dfa2d94ea207baeb281ef222c7d28cf98e4962bb), [`5d21796`](https://github.com/knpkv/npm/commit/5d21796fb856fba44a32395e316a6bd95ecdbdd6), [`aa41111`](https://github.com/knpkv/npm/commit/aa411113b76d81637f7af356bf04054246aa30ab), [`3ddf05b`](https://github.com/knpkv/npm/commit/3ddf05baa285beebba1ebe99bd2458434a613015)]:
  - @knpkv/ai-claude@0.4.3
  - @knpkv/ai-codex@0.5.3
  - @knpkv/rly@0.15.0
  - @knpkv/relay-product@0.2.9
  - @knpkv/review@0.4.5

## 0.10.5

### Patch Changes

- [#616](https://github.com/knpkv/npm/pull/616) [`02c28c0`](https://github.com/knpkv/npm/commit/02c28c03617bdd3bdb8ead6468eac9a7d7c2ad4b) Thanks [@konopkov](https://github.com/konopkov)! - The AWS account form's manual-name placeholders show two example names on separate lines instead of a literal `\n`.

- [#615](https://github.com/knpkv/npm/pull/615) [`35d159e`](https://github.com/knpkv/npm/commit/35d159e1fbff3220963977119dd2562a4c4a4e7a) Thanks [@konopkov](https://github.com/konopkov)! - Failed cleanup, cache writes, lease reads and rollbacks are now logged instead of silently dropped, and an Atlassian sign-in no longer saves when the pre-save snapshot cannot tell whether an auth file exists.

- [#593](https://github.com/knpkv/npm/pull/593) [`dd7a33a`](https://github.com/knpkv/npm/commit/dd7a33a7377370f381ba67d4eb4f9e2bb4961597) Thanks [@konopkov](https://github.com/konopkov)! - Text no longer jumps when Geist loads. rly's font stacks fall back to metric-matched Arial, Liberation Sans or Arimo faces (and Courier New, Liberation Mono or Cousine for mono), sized per weight, so lines break and rows stand the same height before and after the swap wherever glyphs are placed at subpixels (desktop Chrome on Linux as measured, and the usual macOS and Windows defaults); a Linux desktop set to full hinting can still move text slightly. Reading measures and title widths are set in `em` (at the weight each is drawn in) rather than `ch`, whose size follows the font's "0" and changed by 16% on the swap. Product shells preload the Geist file their stylesheet loads, and review's offline guide no longer hides the page until its fonts are ready.

- [#639](https://github.com/knpkv/npm/pull/639) [`c33ead7`](https://github.com/knpkv/npm/commit/c33ead79cfcbcdb16bbb468229e5a35454e05998) Thanks [@konopkov](https://github.com/konopkov)! - The web app preloads Geist Mono as well as Geist, so ids and code text paint in the right face sooner and don't re-wrap a line when the font arrives.
- Updated dependencies [[`2bc7cfa`](https://github.com/knpkv/npm/commit/2bc7cfa8678e43920eda987d2049d97f7a4ba58f), [`2f2925b`](https://github.com/knpkv/npm/commit/2f2925b42d04686ca9da52c056f6d9a177548e05), [`4ff1f03`](https://github.com/knpkv/npm/commit/4ff1f0386648e41cfee2d0198c7c30c312c60539), [`dd7a33a`](https://github.com/knpkv/npm/commit/dd7a33a7377370f381ba67d4eb4f9e2bb4961597), [`ae23e4d`](https://github.com/knpkv/npm/commit/ae23e4d56302af2916e5655e27736bb954e525ae), [`c15ee76`](https://github.com/knpkv/npm/commit/c15ee763636ef1d8f006ddd31c71df771748f9db)]:
  - @knpkv/codecommit-core@0.23.0
  - @knpkv/relay-product@0.2.8
  - @knpkv/rly@0.14.0
  - @knpkv/review@0.4.4

## 0.10.4

### Patch Changes

- Updated dependencies [[`26bc385`](https://github.com/knpkv/npm/commit/26bc385b4fafdffaf246cbdfa06995b3ecf66047)]:
  - @knpkv/rly@0.13.0
  - @knpkv/relay-product@0.2.7
  - @knpkv/review@0.4.3

## 0.10.3

### Patch Changes

- [#581](https://github.com/knpkv/npm/pull/581) [`c22e8ae`](https://github.com/knpkv/npm/commit/c22e8ae0c55a50e9c1edbd46a1cd18108f62e4fa) Thanks [@konopkov](https://github.com/konopkov)! - Mark existing silent fallbacks (failures turned into success without a log) with a follow-up lint suppression. No behaviour change.
- Updated dependencies [[`0938903`](https://github.com/knpkv/npm/commit/0938903a17b6d2bdf13b96947471a1d49f10b42f), [`c22e8ae`](https://github.com/knpkv/npm/commit/c22e8ae0c55a50e9c1edbd46a1cd18108f62e4fa)]:
  - @knpkv/codecommit-core@0.22.0
  - @knpkv/ai-claude@0.4.2
  - @knpkv/ai-codex@0.5.2
  - @knpkv/atlassian-common@1.9.2
  - @knpkv/clockify-api-client@3.0.1
  - @knpkv/confluence-api-client@2.0.1
  - @knpkv/confluence-to-markdown@2.5.2
  - @knpkv/jira-api-client@2.1.1
  - @knpkv/rly@0.12.1

## 0.10.2

### Patch Changes

- [#575](https://github.com/knpkv/npm/pull/575) [`655f010`](https://github.com/knpkv/npm/commit/655f010c2bb14b4118d81c60025ac64006b73f1c) Thanks [@konopkov](https://github.com/konopkov)! - Focus rings match rly's: a solid 2px outline in the focus colour, 2px outside the control, from `--rly-focus-ring-width` and `--rly-focus-ring-offset`. Hand-rolled 1px to 3px rings, rings in agent, service or text colours, tinted halos and box-shadow rings are gone. Rings inside clipped containers pull the ring width inside.

- [#570](https://github.com/knpkv/npm/pull/570) [`c45b069`](https://github.com/knpkv/npm/commit/c45b069af37c78464332907fcb5cbe5903abf8a9) Thanks [@konopkov](https://github.com/konopkov)! - Executables linked from the repository (`pnpm link --global`, or `node dist/...`) run under plain Node: workspace packages resolve to their build output instead of TypeScript sources. Published `@knpkv/codecommit-core` now serves its `Domain.js`, `CacheService.js` and `SandboxService.js` subpaths; the last two resolved to files that do not exist before.
- Updated dependencies [[`5509cb8`](https://github.com/knpkv/npm/commit/5509cb87f90641d14211e2d993443e3cfcf40784), [`0a0182c`](https://github.com/knpkv/npm/commit/0a0182c18f237ab420d17d0339f0969d9356c63a), [`655f010`](https://github.com/knpkv/npm/commit/655f010c2bb14b4118d81c60025ac64006b73f1c), [`4965043`](https://github.com/knpkv/npm/commit/4965043541a324f630b847ed4d852b6722f6efe6), [`9c09dd9`](https://github.com/knpkv/npm/commit/9c09dd97535117fc7c698361ddf66ae9d6bc4a0d), [`61c930e`](https://github.com/knpkv/npm/commit/61c930e88f4a9d735522d6c7b052b72d13450a6f), [`442b11d`](https://github.com/knpkv/npm/commit/442b11db369a5af5e85d4d91d00c334d46f8103d), [`c45b069`](https://github.com/knpkv/npm/commit/c45b069af37c78464332907fcb5cbe5903abf8a9)]:
  - @knpkv/codecommit-core@0.21.0
  - @knpkv/review@0.4.2
  - @knpkv/rly@0.12.0
  - @knpkv/ai-runtime@0.5.2
  - @knpkv/confluence-to-markdown@2.5.1
  - @knpkv/atlassian-common@1.9.1
  - @knpkv/relay-product@0.2.6

## 0.10.1

### Patch Changes

- [#519](https://github.com/knpkv/npm/pull/519) [`6d215b2`](https://github.com/knpkv/npm/commit/6d215b2fa9bb3e98f447efbbddcb299c41a4efc5) Thanks [@konopkov](https://github.com/konopkov)! - `ServiceMark` takes a `name` variant: `visible` (default) prints the provider name, and `hidden` prints the glyph only, where an adjacent title already names the provider. The accessible name is present either way. The mark no longer draws a provider-coloured rail.

  Control Center's Services cards use the hidden name, so the provider is no longer printed twice.

- Updated dependencies [[`fd9d510`](https://github.com/knpkv/npm/commit/fd9d5103e3558561274b16c258023bee73b4b233), [`3a59848`](https://github.com/knpkv/npm/commit/3a598483979960e71bfc880f182c73d499001091), [`0573403`](https://github.com/knpkv/npm/commit/057340343fcc727fd0c56329d840a668170376ad), [`286f23e`](https://github.com/knpkv/npm/commit/286f23ece7fc85b9a7a754b7b5f96b5e65868244), [`6d215b2`](https://github.com/knpkv/npm/commit/6d215b2fa9bb3e98f447efbbddcb299c41a4efc5), [`8f64bdf`](https://github.com/knpkv/npm/commit/8f64bdfee2ab758c53d0555850be42cfe9f3626e)]:
  - @knpkv/codecommit-core@0.20.0
  - @knpkv/jira-api-client@2.1.0
  - @knpkv/rly@0.11.0
  - @knpkv/relay-product@0.2.5
  - @knpkv/review@0.4.1

## 0.10.0

### Minor Changes

- [#531](https://github.com/knpkv/npm/pull/531) [`c01672d`](https://github.com/knpkv/npm/commit/c01672d8d55cd93580c06958e8cc202f5cde90c6) Thanks [@konopkov](https://github.com/konopkov)! - AWS adapters resolve local profiles SSO-first, so old keys in `~/.aws/credentials` no longer shadow `aws sso login`. `@knpkv/codecommit-core/AwsProfileCredentials.js` exports the shared resolver. Control Center's CodePipeline adapter uses the shared resolver; AWS discovery reports sign-in failures as `authentication`, and the setup form asks users to check their profile's credentials or sign-in session instead of showing "unavailable (unavailable)". Failed connection tests and discovery failures are logged with their failure tag and available diagnostic code.

### Patch Changes

- [#550](https://github.com/knpkv/npm/pull/550) [`44b633d`](https://github.com/knpkv/npm/commit/44b633d87c8b98ddb3fd03225124fa996e563473) Thanks [@konopkov](https://github.com/konopkov)! - `@knpkv/codecommit-core/AwsCredentialErrors.js` exports the credential-failure classifier that CodeCommit refresh already used. Control Center's CodeCommit and CodePipeline plugins and AWS discovery now use it too, so every adapter treats the same expired, unsigned or rejected sessions as a sign-in problem, including unknown provider errors carrying such a wire tag.

- [#547](https://github.com/knpkv/npm/pull/547) [`22eea67`](https://github.com/knpkv/npm/commit/22eea678f8576ee80dcd62c389fa8ec4dd6fe5f8) Thanks [@konopkov](https://github.com/konopkov)! - Overview no longer says "Choose your first service" once a source is connected. With sources connected and no releases it says what is connected and that releases come from Jira release versions, and offers only the services not yet enabled.

- [#509](https://github.com/knpkv/npm/pull/509) [`c93baf2`](https://github.com/knpkv/npm/commit/c93baf29bba9d67ffc4938ce0b0ada533260fddc) Thanks [@konopkov](https://github.com/konopkov)! - Controls default to tool density: `Button`, `IconButton`, `Select`, and the `Field` control gain a `dense` size (32px, small radius, sized to text) and use it when no size is given (`ThemeSelect` and the `AgentJob` cancel action too), through new shared `--rly-control-height-*` tokens (`RLY_CONTROL_HEIGHT_TOKEN_NAMES`). Compact `IconButton` is 40px like the other compact controls (it was 44). `ToggleGroup` gains the same dense default, drawn as an outlined row with 1px dividers instead of a tinted track, and its `compact` and `default` sizes now follow the 40px and 48px control heights; the registry lists `dense` as the default size. Coarse pointers keep a 44px target. One-sided accent stripes are gone from rly: diff annotations, the file-tree error, stale findings, agent outcomes, thread evidence, verdict reasons, workset gaps, and the `StatePanel` rail now use an even border or a flat tint, and `lint:stripes`, now part of the repository lint gate, keeps them from coming back. The diff file tree marks the open file with an even ring and draws its guide lines in the neutral divider colour. A neutral `StatePanel` shows no icon unless `icon` names one. Control Center's header actions, Settings inputs and selects, and service setup fields move to the same dense height, so they line up with rly buttons.

  `StateLabel` renders a state as its word and icon in the tone's ink, with no border, tint or padding, so it never reads as a status chip. rly text no longer uses `overflow-wrap: anywhere`: words wrap only between words, and only an unbreakable token breaks (`break-word`), so a squeezed row never splits a word. Control Center Services: the card header keeps the title whole beside its state, and resource rows and test evidence lose their one-sided stripes. Codecommit-web's pull-request state links keep the 32px control target now that the state is a plain word.

- Updated dependencies [[`44b633d`](https://github.com/knpkv/npm/commit/44b633d87c8b98ddb3fd03225124fa996e563473), [`c01672d`](https://github.com/knpkv/npm/commit/c01672d8d55cd93580c06958e8cc202f5cde90c6), [`da4b5eb`](https://github.com/knpkv/npm/commit/da4b5eb15e627c0dae13aa92a3ec0c848ab6225b), [`6940d1b`](https://github.com/knpkv/npm/commit/6940d1b6c88c3b95a3d70ad84a13f011c6fa4017), [`702d855`](https://github.com/knpkv/npm/commit/702d8559efbd781f4f89131ddbe462137a85ba4d), [`c93baf2`](https://github.com/knpkv/npm/commit/c93baf29bba9d67ffc4938ce0b0ada533260fddc)]:
  - @knpkv/codecommit-core@0.19.0
  - @knpkv/review@0.4.0
  - @knpkv/rly@0.10.0
  - @knpkv/relay-product@0.2.4

## 0.9.5

### Patch Changes

- Updated dependencies [[`43ab828`](https://github.com/knpkv/npm/commit/43ab8288a02a03924c66b5488d20ac7576e348e1), [`28c22ae`](https://github.com/knpkv/npm/commit/28c22ae49825b06472c0d35aa9d7ef92ed5748ff), [`da0e5ff`](https://github.com/knpkv/npm/commit/da0e5ff70ec5926beaeceff060a37b2b0f27b6f9), [`934843b`](https://github.com/knpkv/npm/commit/934843bbcea57cbf3266fce950c020733046cac1), [`148daa6`](https://github.com/knpkv/npm/commit/148daa6be147dca74bc642bd552b603deb760eae), [`4e8f346`](https://github.com/knpkv/npm/commit/4e8f346b926b859ea2b3be07ec7dc6cb77ca8e76), [`e57bb6d`](https://github.com/knpkv/npm/commit/e57bb6db1b393dbff8e116573cf2db23992c1cf4), [`7df3dbb`](https://github.com/knpkv/npm/commit/7df3dbb9875ab31f369351df2de898b36d40e613), [`8924289`](https://github.com/knpkv/npm/commit/89242895271072b83185d6cc02376b2c56830f6a), [`f8d2612`](https://github.com/knpkv/npm/commit/f8d2612e09b20974dd8eccc8ff197bb072c40cbf), [`e45eba3`](https://github.com/knpkv/npm/commit/e45eba30991dc662b7a8b09506d2d85b878fec97)]:
  - @knpkv/codecommit-core@0.18.0
  - @knpkv/clockify-api-client@3.0.0
  - @knpkv/rly@0.9.0
  - @knpkv/browser-pairing@0.4.0
  - @knpkv/relay-product@0.2.3
  - @knpkv/review@0.3.3

## 0.9.4

### Patch Changes

- Updated dependencies [[`1ef1847`](https://github.com/knpkv/npm/commit/1ef1847c867f83de237dec1c454b6bb5e40183ef), [`3048770`](https://github.com/knpkv/npm/commit/30487706842612a798a17ce7d0d8e71973442fa2), [`487f2ba`](https://github.com/knpkv/npm/commit/487f2ba4fdb585f0cd0b2ab96fd4eeedce9da10d), [`139ec4f`](https://github.com/knpkv/npm/commit/139ec4f66f1b790cb1364d1171a49f48496a60b8)]:
  - @knpkv/atlassian-common@1.9.0
  - @knpkv/confluence-to-markdown@2.5.0
  - @knpkv/rly@0.8.0
  - @knpkv/codecommit-core@0.17.1
  - @knpkv/relay-product@0.2.2
  - @knpkv/review@0.3.2

## 0.9.3

### Patch Changes

- Updated dependencies [[`d5ee299`](https://github.com/knpkv/npm/commit/d5ee299ce3fa5584f2f54051009828af4a26fe4b)]:
  - @knpkv/rly@0.7.0
  - @knpkv/relay-product@0.2.1
  - @knpkv/review@0.3.1

## 0.9.2

### Patch Changes

- [#471](https://github.com/knpkv/npm/pull/471) [`b71c28e`](https://github.com/knpkv/npm/commit/b71c28ed11ecd61a9670fc7c9e5121b5fbda0ecf) Thanks [@konopkov](https://github.com/konopkov)! - The remaining byte-capped readers (request bodies, CodePipeline artifacts, PR review source and sandbox output, local Git blobs and Relay patches) now use `@knpkv/bounded-io`. Limits and errors are unchanged; collection is linear instead of quadratic where it was not already.
- Updated dependencies [[`d12c336`](https://github.com/knpkv/npm/commit/d12c3364e56abb7cfd32aa693c5406788a67e3f5), [`0fd9544`](https://github.com/knpkv/npm/commit/0fd95449194e83de61109d432224acc043f57964)]:
  - @knpkv/atlassian-common@1.7.0
  - @knpkv/confluence-to-markdown@2.4.0
  - @knpkv/bounded-io@0.2.0
  - @knpkv/ai-claude@0.4.1
  - @knpkv/ai-codex@0.5.1
  - @knpkv/ai-runtime@0.5.1

## 0.9.1

### Patch Changes

- Updated dependencies [[`f93ed3f`](https://github.com/knpkv/npm/commit/f93ed3f800ff7633c58389b27d3d6e99ff553fd0)]:
  - @knpkv/browser-pairing@0.3.0

## 0.9.0

### Minor Changes

- [#452](https://github.com/knpkv/npm/pull/452) [`755eafa`](https://github.com/knpkv/npm/commit/755eafab8c0bc3e82b00e2dd27c68d669a1de87e) Thanks [@konopkov](https://github.com/konopkov)! - Upgrade to Effect 4.0.0 stable. `effect` and every `@effect/*` dependency or peer dependency now require `4.0.0`; imports move from the removed `effect/unstable/*` paths to `effect/*`.

- [#408](https://github.com/knpkv/npm/pull/408) [`08a1c42`](https://github.com/knpkv/npm/commit/08a1c42ba3e9c4505919477f8b601262fb07952e) Thanks [@konopkov](https://github.com/konopkov)! - Share typed, redacted browser-pairing credentials and transport primitives between Control Center and CodeCommit.

### Patch Changes

- [#452](https://github.com/knpkv/npm/pull/452) [`448d81d`](https://github.com/knpkv/npm/commit/448d81d7cf9ee019c2a032e0be97c9d45cdaf1cc) Thanks [@konopkov](https://github.com/konopkov)! - Keep a freshly paired browser session when the startup session check finishes after pairing. With React 19.3 the lazily loaded check can start late, and its stale result no longer signs the tab out.

- [#452](https://github.com/knpkv/npm/pull/452) [`755eafa`](https://github.com/knpkv/npm/commit/755eafab8c0bc3e82b00e2dd27c68d669a1de87e) Thanks [@konopkov](https://github.com/konopkov)! - Decode Jira change items that omit `toString`. Effect 4.0.0 reads declared struct keys through the prototype, so an omitted `toString` resolved to `Object.prototype.toString` and failed decoding. The new `ownOptionalKey` schema treats that inherited member as an absent key.
- Updated dependencies [[`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`adfad78`](https://github.com/knpkv/npm/commit/adfad78662f20b698a2c6d76a70e824c52e22029), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`755eafa`](https://github.com/knpkv/npm/commit/755eafab8c0bc3e82b00e2dd27c68d669a1de87e), [`e17fbbb`](https://github.com/knpkv/npm/commit/e17fbbb8760f5f8bcf9a73b7d2d11a526c37fadd), [`bd45f8c`](https://github.com/knpkv/npm/commit/bd45f8cdeb1e8301bfcde42254792a488734d7e5), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`ce35f96`](https://github.com/knpkv/npm/commit/ce35f96b35ac0c8e8098da815770a0d46e6ddbad), [`8e1ab9c`](https://github.com/knpkv/npm/commit/8e1ab9ca35c8d87d6d361f6cf3472ada3f9f5c93), [`755eafa`](https://github.com/knpkv/npm/commit/755eafab8c0bc3e82b00e2dd27c68d669a1de87e), [`b2d229d`](https://github.com/knpkv/npm/commit/b2d229d2208fb9e7f2d9dc174ff12d769c5b8225), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`8022091`](https://github.com/knpkv/npm/commit/802209142207593461eaef384d31757f746a2452), [`fa377ce`](https://github.com/knpkv/npm/commit/fa377ce975cccd594da8f7a370eb14f7f48d0039), [`fa695f0`](https://github.com/knpkv/npm/commit/fa695f0179c67701e468fcedcd07c4b738c9734a), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`acb8b25`](https://github.com/knpkv/npm/commit/acb8b25772cc188a0cc1299a1b591903240cfc7c), [`755eafa`](https://github.com/knpkv/npm/commit/755eafab8c0bc3e82b00e2dd27c68d669a1de87e), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`08a1c42`](https://github.com/knpkv/npm/commit/08a1c42ba3e9c4505919477f8b601262fb07952e), [`af0c0e0`](https://github.com/knpkv/npm/commit/af0c0e09ef9ceabda7fd819bced7eb6d1b33e3c3), [`6ce5d6a`](https://github.com/knpkv/npm/commit/6ce5d6a1919515b9701ba0f0ec78c01cb408b623), [`fecd5b0`](https://github.com/knpkv/npm/commit/fecd5b05e26df62f87ea0f66f226cefdb685cc59)]:
  - @knpkv/ai-claude@0.4.0
  - @knpkv/rly@0.6.0
  - @knpkv/confluence-to-markdown@2.3.0
  - @knpkv/clockify-api-client@2.0.0
  - @knpkv/ai-codex@0.5.0
  - @knpkv/confluence-api-client@2.0.0
  - @knpkv/control-center-sql@0.5.0
  - @knpkv/ai-runtime@0.5.0
  - @knpkv/atlassian-common@1.5.0
  - @knpkv/browser-pairing@0.2.0
  - @knpkv/codecommit-core@0.17.0
  - @knpkv/jira-api-client@2.0.0
  - @knpkv/relay-product@0.2.0
  - @knpkv/review@0.3.0

## 0.8.1

### Patch Changes

- Updated dependencies [[`161566b`](https://github.com/knpkv/npm/commit/161566bccefc349e99d39734c910605d85cf1866), [`1dcc473`](https://github.com/knpkv/npm/commit/1dcc473ebd14c2a4ac00d7fd67bf9a8d80201f66), [`316eff1`](https://github.com/knpkv/npm/commit/316eff159bc44fa46d5d1ec68d4515990fb3d9a1)]:
  - @knpkv/ai-claude@0.3.0
  - @knpkv/codecommit-core@0.16.0
  - @knpkv/rly@0.5.1

## 0.8.0

### Minor Changes

- [#390](https://github.com/knpkv/npm/pull/390) [`75ece0a`](https://github.com/knpkv/npm/commit/75ece0ab3d666488bc32820aeef56adb0873cead) Thanks [@konopkov](https://github.com/konopkov)! - Add one shared, collapsed Relay dock with durable pull-request threads, visible
  model and profile selection, and host-to-pull-request continuation.

### Patch Changes

- Updated dependencies [[`dc18f2c`](https://github.com/knpkv/npm/commit/dc18f2c7149cdf6a0b4eee1461d41170311dd5fc), [`75ece0a`](https://github.com/knpkv/npm/commit/75ece0ab3d666488bc32820aeef56adb0873cead), [`75ece0a`](https://github.com/knpkv/npm/commit/75ece0ab3d666488bc32820aeef56adb0873cead)]:
  - @knpkv/codecommit-core@0.15.0
  - @knpkv/relay-product@0.1.0
  - @knpkv/rly@0.5.0
  - @knpkv/review@0.2.1

## 0.7.0

### Minor Changes

- [#380](https://github.com/knpkv/npm/pull/380) [`8caea60`](https://github.com/knpkv/npm/commit/8caea601c147b8a1dd0ea9f20155f4e76ff6351e) Thanks [@konopkov](https://github.com/konopkov)! - Open shared CodeCommit pull-request links as durable, release-independent Control Center reviews, show stale-head and per-run usage state, explain validated changes as ordered cohorts and layers, and route both applications through a loopback-only deterministic CodeCommit mock for local review-cycle testing.

- [#382](https://github.com/knpkv/npm/pull/382) [`94ee004`](https://github.com/knpkv/npm/commit/94ee00487f0595cdc16fd8f1332689eb39ecfaf2) Thanks [@konopkov](https://github.com/konopkov)! - Run release-independent CodeCommit reviews through authenticated native Codex sandboxes, resolve AWS SSO profiles safely, preserve redacted review failure stages and causes, and make review setup, settings, service health, and narrow-screen navigation clearer.
  Review activity now scrolls independently, follows new output without stealing a reader's position, and keeps a multiline draft composer available while a run is active.

### Patch Changes

- [#387](https://github.com/knpkv/npm/pull/387) [`4ad196f`](https://github.com/knpkv/npm/commit/4ad196f7fe5e6ed68b6646681123bc1f603979fa) Thanks [@konopkov](https://github.com/konopkov)! - Share review profile selection and exact-thread identity while keeping Control Center authority local.
- Updated dependencies [[`4ad196f`](https://github.com/knpkv/npm/commit/4ad196f7fe5e6ed68b6646681123bc1f603979fa), [`6d42c7c`](https://github.com/knpkv/npm/commit/6d42c7ce69e8b9116df409ec79579bf45d380fad), [`8caea60`](https://github.com/knpkv/npm/commit/8caea601c147b8a1dd0ea9f20155f4e76ff6351e), [`7c982c9`](https://github.com/knpkv/npm/commit/7c982c9f0ec56a65adff1275182a30f43f0eb0ee), [`94ee004`](https://github.com/knpkv/npm/commit/94ee00487f0595cdc16fd8f1332689eb39ecfaf2), [`4ad196f`](https://github.com/knpkv/npm/commit/4ad196f7fe5e6ed68b6646681123bc1f603979fa), [`4ad196f`](https://github.com/knpkv/npm/commit/4ad196f7fe5e6ed68b6646681123bc1f603979fa)]:
  - @knpkv/ai-codex@0.4.0
  - @knpkv/codecommit-core@0.14.0
  - @knpkv/control-center-sql@0.4.0
  - @knpkv/ai-runtime@0.4.0
  - @knpkv/rly@0.4.1
  - @knpkv/review@0.2.0

## 0.6.1

### Patch Changes

- [#361](https://github.com/knpkv/npm/pull/361) [`676419e`](https://github.com/knpkv/npm/commit/676419e39c395dd4cfea6d9ffaee7d002a3f75e2) Thanks [@konopkov](https://github.com/konopkov)! - Upgrade the workspace to Effect 4.0.0-rc.109, pin the vendored Effect reference to that exact upstream release, guard source/package alignment, and bound Control Center test concurrency for reliable CI execution.

- [#373](https://github.com/knpkv/npm/pull/373) [`9364cc5`](https://github.com/knpkv/npm/commit/9364cc5834eda7f57c7724b9cd7052b6c9f6f15d) Thanks [@konopkov](https://github.com/konopkov)! - Add streamed web Relay progress, configurable prompt-only review profiles and environment skills, reload-safe finding conversations and exact-head re-review, independently scrolling findings and replies, a collapsible changed-file hierarchy, local acknowledge/reject decisions, bidirectional comment-to-diff navigation, and permission-gated publication of accepted findings as native line comments or file-anchored PR comments.
- Updated dependencies [[`812468f`](https://github.com/knpkv/npm/commit/812468f8e98326f854b36df1bbc08095bd0c08b3), [`676419e`](https://github.com/knpkv/npm/commit/676419e39c395dd4cfea6d9ffaee7d002a3f75e2), [`9364cc5`](https://github.com/knpkv/npm/commit/9364cc5834eda7f57c7724b9cd7052b6c9f6f15d)]:
  - @knpkv/rly@0.4.0
  - @knpkv/ai-claude@0.2.1
  - @knpkv/ai-codex@0.3.1
  - @knpkv/ai-runtime@0.3.1
  - @knpkv/atlassian-common@1.4.1
  - @knpkv/clockify-api-client@1.1.1
  - @knpkv/codecommit-core@0.13.0
  - @knpkv/confluence-api-client@1.1.1
  - @knpkv/confluence-to-markdown@2.2.1
  - @knpkv/control-center-sql@0.3.1
  - @knpkv/jira-api-client@1.1.1

## 0.6.0

### Minor Changes

- [#361](https://github.com/knpkv/npm/pull/361) [`676419e`](https://github.com/knpkv/npm/commit/676419e39c395dd4cfea6d9ffaee7d002a3f75e2) Thanks [@konopkov](https://github.com/konopkov)! - Update Effect and effect-qb, migrate schema-tagged errors to the current Effect API, and adopt the dialect-scoped SQLite function and type APIs introduced by effect-qb 0.22.

- [#363](https://github.com/knpkv/npm/pull/363) [`316c383`](https://github.com/knpkv/npm/commit/316c3832c64ce159b7b18d9be3d58bf355c20b8a) Thanks [@konopkov](https://github.com/konopkov)! - Require Node.js 26 or newer and align the reproducible development, CI, release,
  benchmark, and package-validation toolchains with Node.js 26.

  Keep the CodeCommit CLI on the current Bun runtime, document that executable
  prerequisite, and require its Bun-hosted process boundaries in CI.

- [#370](https://github.com/knpkv/npm/pull/370) [`27d2ca1`](https://github.com/knpkv/npm/commit/27d2ca18b0c0b0f8a252d461c0aaf10eb92e9ffc) Thanks [@konopkov](https://github.com/konopkov)! - Enforce the complete anti-slop rule set with zero accepted diagnostics and update affected APIs and implementations to satisfy the required contracts.

### Patch Changes

- [#353](https://github.com/knpkv/npm/pull/353) [`d73b113`](https://github.com/knpkv/npm/commit/d73b113d6d49a9ffa9e553312c98d00e793af325) Thanks [@konopkov](https://github.com/konopkov)! - Add exact-head CodeCommit pull-request merging from the TUI with selectable squash, fast-forward, and three-way strategies.

- [#364](https://github.com/knpkv/npm/pull/364) [`2012a4b`](https://github.com/knpkv/npm/commit/2012a4b1c6f0120d50343279f0f7c770df81dac5) Thanks [@konopkov](https://github.com/konopkov)! - Retry offline database snapshot capture when a closing SQLite sidecar disappears, while failing closed if sidecar churn continues.
- Updated dependencies [[`503d345`](https://github.com/knpkv/npm/commit/503d3459b419a3c9fd366715d5916e41086f493d), [`503d345`](https://github.com/knpkv/npm/commit/503d3459b419a3c9fd366715d5916e41086f493d), [`b0ceb6e`](https://github.com/knpkv/npm/commit/b0ceb6ec9957c1be3de8700168e7767a3eb68203), [`d73b113`](https://github.com/knpkv/npm/commit/d73b113d6d49a9ffa9e553312c98d00e793af325), [`756ba26`](https://github.com/knpkv/npm/commit/756ba26b10c663b6768016c92ef7eab3da4f99d4), [`b08ca20`](https://github.com/knpkv/npm/commit/b08ca2004b3efcd72a695b44c72b56dae20afdfd), [`676419e`](https://github.com/knpkv/npm/commit/676419e39c395dd4cfea6d9ffaee7d002a3f75e2), [`316c383`](https://github.com/knpkv/npm/commit/316c3832c64ce159b7b18d9be3d58bf355c20b8a), [`77e3257`](https://github.com/knpkv/npm/commit/77e3257743aacfaf9e11e016a60206f416c5fe79), [`27d2ca1`](https://github.com/knpkv/npm/commit/27d2ca18b0c0b0f8a252d461c0aaf10eb92e9ffc), [`2e26e30`](https://github.com/knpkv/npm/commit/2e26e3032ce527260a4e4d9fca8af43039f762d6)]:
  - @knpkv/confluence-to-markdown@2.2.0
  - @knpkv/atlassian-common@1.4.0
  - @knpkv/codecommit-core@0.12.0
  - @knpkv/confluence-api-client@1.1.0
  - @knpkv/ai-claude@0.2.0
  - @knpkv/ai-codex@0.3.0
  - @knpkv/ai-runtime@0.3.0
  - @knpkv/clockify-api-client@1.1.0
  - @knpkv/control-center-sql@0.3.0
  - @knpkv/jira-api-client@1.1.0
  - @knpkv/rly@0.3.0

## 0.5.0

### Minor Changes

- [#349](https://github.com/knpkv/npm/pull/349) [`cf99456`](https://github.com/knpkv/npm/commit/cf994562351cc7bc04eab790cb158cefed7a4966) Thanks [@konopkov](https://github.com/konopkov)! - Keep open Confluence pages synchronized while visible, hydrate exact release runbooks before evaluating publication readiness, recognize tasks in safe escaped Markdown, and distinguish unchanged provider drafts from conflicting edits.

- [#346](https://github.com/knpkv/npm/pull/346) [`da5585b`](https://github.com/knpkv/npm/commit/da5585b0b5fc710d2e7b32b3b687c954bbb9f509) Thanks [@konopkov](https://github.com/konopkov)! - Add reliable Confluence links, an in-page visual editor with read-mode task completion and release checklist gates, Relay-assisted exact-page drafting, governed release-page copies from synchronized Confluence templates, provider-observed pipeline approval stages in release worksets, and owner-managed pairing for multiple independent browser sessions.

### Patch Changes

- Updated dependencies [[`b4e09d6`](https://github.com/knpkv/npm/commit/b4e09d659a56b8213767ffda06dffb75fa74d489), [`471974f`](https://github.com/knpkv/npm/commit/471974f89a86d01594cb9ac08d784ec1f4770541)]:
  - @knpkv/ai-codex@0.2.0
  - @knpkv/codecommit-core@0.11.0

## 0.4.0

### Minor Changes

- [#326](https://github.com/knpkv/npm/pull/326) [`e49d026`](https://github.com/knpkv/npm/commit/e49d026281403d329e4a35a909e9f4910c382b22) Thanks [@konopkov](https://github.com/konopkov)! - Expose host-derived immutable-head Review Suggestion transitions on completed reports and fence prior-head lookup from the current review job.

- [#321](https://github.com/knpkv/npm/pull/321) [`ec8a0a1`](https://github.com/knpkv/npm/commit/ec8a0a1f17fbac03500ff1486da5290f784d4ac0) Thanks [@konopkov](https://github.com/konopkov)! - Persist pull-request review budgets, one operator extension, and validated partial reports across cancellation and budget expiry.

- [#316](https://github.com/knpkv/npm/pull/316) [`345b6f5`](https://github.com/knpkv/npm/commit/345b6f5ff5187097f7d0a7d8f7f9caeee75d261f) Thanks [@konopkov](https://github.com/konopkov)! - Add an opt-in Playwright journey for the real shared Jira and Confluence Atlassian OAuth flow.

- [#325](https://github.com/knpkv/npm/pull/325) [`0c1ca75`](https://github.com/knpkv/npm/commit/0c1ca757c061efc99f11ed7291bb83ff1b872e13) Thanks [@konopkov](https://github.com/konopkov)! - Add schema-validated immutable-head suggestion transition classification for review reconciliation.

- [#322](https://github.com/knpkv/npm/pull/322) [`d1cfe0d`](https://github.com/knpkv/npm/commit/d1cfe0df2a6e5961331ba479b9f278a54f0e9fb2) Thanks [@konopkov](https://github.com/konopkov)! - Keep pull-request review suggestion identities stable across changed heads, add an atomic reconciliation classifier for re-review lifecycle transitions, and retain explicit dismissal reasons.

- Persist interrupted local review runs with partial evidence during startup recovery and retain live workspace-scoped review sandboxes for inspection.

- [#323](https://github.com/knpkv/npm/pull/323) [`f59bc8a`](https://github.com/knpkv/npm/commit/f59bc8ace6396511667482ff05a4fb1099f2f058) Thanks [@konopkov](https://github.com/konopkov)! - Record metadata-only telemetry for local pull-request review commands without exporting prompts, source content, model output, or patches.

- [#319](https://github.com/knpkv/npm/pull/319) [`4d06229`](https://github.com/knpkv/npm/commit/4d062295393add7a6f34059041aec01403f92d4d) Thanks [@konopkov](https://github.com/konopkov)! - Add durable agent edit and targeted revalidation jobs for immutable pull-request review suggestions.

### Patch Changes

- [#328](https://github.com/knpkv/npm/pull/328) [`f35e10d`](https://github.com/knpkv/npm/commit/f35e10dcf2dc7ac50538621904f7acd4420956e6) Thanks [@konopkov](https://github.com/konopkov)! - Extend human-confirmed CodeCommit review publication with exact comment updates and replies, marker-based reconciliation, and preview-bound operation targets.

- [#343](https://github.com/knpkv/npm/pull/343) [`4def7db`](https://github.com/knpkv/npm/commit/4def7db2f400cf68218262994d67ed90a7154bf1) Thanks [@konopkov](https://github.com/konopkov)! - Align runtime ownership, cancellation, caching, time, failure handling, polling,
  decoding, and executable entrypoints with Effect v4 idioms. Expose clock-injected
  Atlassian token construction and expiry helpers, and enable workspace-wide
  Effect diagnostics and prevention checks.

- [#327](https://github.com/knpkv/npm/pull/327) [`73e4888`](https://github.com/knpkv/npm/commit/73e488857e6b90d89768207b04a85546b04db003) Thanks [@konopkov](https://github.com/konopkov)! - Persist stale lifecycle revisions for suggestions from older pull-request heads and block their publication.

- [#339](https://github.com/knpkv/npm/pull/339) [`a9d5408`](https://github.com/knpkv/npm/commit/a9d54085f6fc25cde1d5b298f50cb6e06e2bc93f) Thanks [@konopkov](https://github.com/konopkov)! - Reconcile Control Center's Jira capability boundary with provider-enforced revision guarantees, expose the proposal-only Jira OAuth scope contract, and document the M5.6 release-gate evidence workflow.

- [#335](https://github.com/knpkv/npm/pull/335) [`09ba57b`](https://github.com/knpkv/npm/commit/09ba57b6178c84b16b8a5fa35a9485f5c43d33de) Thanks [@konopkov](https://github.com/konopkov)! - Cover the browser review journey from exact-head launch through revision editing, targeted revalidation, publication preview, dismissal, and changed-head recovery.

- [#336](https://github.com/knpkv/npm/pull/336) [`39bc4b3`](https://github.com/knpkv/npm/commit/39bc4b33695cb3f2cf7ab8f29b2b4131e6a5dc0d) Thanks [@konopkov](https://github.com/konopkov)! - Document and test the shared native review contract for Codex and Claude, including a credential-free full-project sandbox fixture with structured command results.

- [#333](https://github.com/knpkv/npm/pull/333) [`157b9bd`](https://github.com/knpkv/npm/commit/157b9bd0e34fb1bc68809c5b997afd3512c0253b) Thanks [@konopkov](https://github.com/konopkov)! - Add lifecycle coverage proving repeated Review Sandbox recovery preserves the newest immutable attempt.

- [#331](https://github.com/knpkv/npm/pull/331) [`f284ed0`](https://github.com/knpkv/npm/commit/f284ed020fb4c91b69386a5a8091b429f62dda6c) Thanks [@konopkov](https://github.com/konopkov)! - Keep durable review thread history and suggestion revisions out of automatic agent-content cleanup; only terminal jobs with no semantic review records are eligible for operational cleanup.

- [#330](https://github.com/knpkv/npm/pull/330) [`89fa375`](https://github.com/knpkv/npm/commit/89fa375d2a22a28ba431c3cc753a6a08cd567d35) Thanks [@konopkov](https://github.com/konopkov)! - Remove unmatched stale Review Sandbox containers during startup recovery while retaining containers attributed to active review attempts.

- [#329](https://github.com/knpkv/npm/pull/329) [`523c4b1`](https://github.com/knpkv/npm/commit/523c4b1a50b42df50f892c16879bf3bb0b62c00c) Thanks [@konopkov](https://github.com/konopkov)! - Attribute live Review Sandbox containers to durable PR-review attempts during startup recovery and interrupt only unmatched attempts.

- [#332](https://github.com/knpkv/npm/pull/332) [`9ef21fd`](https://github.com/knpkv/npm/commit/9ef21fd0494c2fa957427426e1cfe7e08b7bf06c) Thanks [@konopkov](https://github.com/konopkov)! - Resume an attributed live Review Sandbox on the next immutable review attempt after a process restart without restoring provider-native hidden session state.

- [#334](https://github.com/knpkv/npm/pull/334) [`b01af09`](https://github.com/knpkv/npm/commit/b01af09b2d8c08ab05d5873b5617b4d71d933c58) Thanks [@konopkov](https://github.com/konopkov)! - Expose durable targeted review-suggestion edit and revalidation actions in the browser review surface.

- Updated dependencies [[`f35e10d`](https://github.com/knpkv/npm/commit/f35e10dcf2dc7ac50538621904f7acd4420956e6), [`4def7db`](https://github.com/knpkv/npm/commit/4def7db2f400cf68218262994d67ed90a7154bf1), [`a9d5408`](https://github.com/knpkv/npm/commit/a9d54085f6fc25cde1d5b298f50cb6e06e2bc93f), [`4d06229`](https://github.com/knpkv/npm/commit/4d062295393add7a6f34059041aec01403f92d4d)]:
  - @knpkv/codecommit-core@0.10.1
  - @knpkv/atlassian-common@1.3.0
  - @knpkv/ai-runtime@0.2.1
  - @knpkv/confluence-to-markdown@2.1.3
  - @knpkv/control-center-sql@0.2.1

## 0.3.0

### Minor Changes

- [#256](https://github.com/knpkv/npm/pull/256) [`00ede59`](https://github.com/knpkv/npm/commit/00ede595e7521d334cdeb3101b2e30bdf2486cd7) Thanks [@konopkov](https://github.com/konopkov)! - Add the canonical read-first CodePipeline execution page with bounded stage and action detail, human attribution, delivery evidence, and proxy-only artifact metadata.

- [#270](https://github.com/knpkv/npm/pull/270) [`f7ffb0f`](https://github.com/knpkv/npm/commit/f7ffb0f834bf368598019fe7b3c1e05029c8a88e) Thanks [@konopkov](https://github.com/konopkov)! - Add host-side pull-request review orchestration that routes an explicitly selected Effect AI model through typed sbx tools, validates structured suggestions against exact added-line evidence, derives stable identities before durable persistence, and keeps release-chat workers independent from opt-in sandbox configuration. Add task-scoped agent-job dispatch query inputs to the SQL package.

- [#260](https://github.com/knpkv/npm/pull/260) [`38848a2`](https://github.com/knpkv/npm/commit/38848a2660aa98295f96d54d232e4cec15ea95a5) Thanks [@konopkov](https://github.com/konopkov)! - Add a read-first Clockify time-entry page with deterministic totals, source facts, people roles, and explicit Jira attribution states.

- [#264](https://github.com/knpkv/npm/pull/264) [`1873b71`](https://github.com/knpkv/npm/commit/1873b71e9223db481531cbf549accbf73f1dfbe4) Thanks [@konopkov](https://github.com/konopkov)! - Add revision-inspected Jira proposals for reply fallbacks, fix-version assignments, and issue-link associations. Provider writes remain unnegotiated until atomic revision guards or explicit append-only authorization semantics are available.

- [#294](https://github.com/knpkv/npm/pull/294) [`0868397`](https://github.com/knpkv/npm/commit/08683978ea4805f5768e8c5b7e09b6e1e6d3db60) Thanks [@konopkov](https://github.com/konopkov)! - Capture bounded, credential-free local CLI implementation and version metadata
  through Effect Process, persist it with durable agent run starts, and show it
  in pull-request Review Thread activity.

- [#258](https://github.com/knpkv/npm/pull/258) [`864d595`](https://github.com/knpkv/npm/commit/864d595f66135c47ca2d4b125137b6bee4cecfc2) Thanks [@konopkov](https://github.com/konopkov)! - Add the canonical read-first Confluence page with safely rendered content, revision history, human attribution, bounded attachment metadata, and explicit lazy and partial states.

- [#262](https://github.com/knpkv/npm/pull/262) [`dd0163e`](https://github.com/knpkv/npm/commit/dd0163ec002ae8abbce0b19df61431b3a4701314) Thanks [@konopkov](https://github.com/konopkov)! - Add immutable CodeCommit pull-request review actions with governed proposals, durable provider receipts, and non-replaying reconciliation.

- [#291](https://github.com/knpkv/npm/pull/291) [`d19c65b`](https://github.com/knpkv/npm/commit/d19c65bf12c3d6dce7737fcc4af9042598ef2227) Thanks [@konopkov](https://github.com/konopkov)! - Present line, file, and whole-change agent review suggestions with grouped
  related locations, exact-head unified replacement previews, constrained
  prevention proposals, non-publishable Review Notes, and severity/state filters
  that preserve the complete diff inventory.

- [#271](https://github.com/knpkv/npm/pull/271) [`30eda5a`](https://github.com/knpkv/npm/commit/30eda5a171909a1c3339a8d5307771a1f14401c7) Thanks [@konopkov](https://github.com/konopkov)! - Add authenticated exact-head pull-request review state and enqueue APIs, durable latest-review lookup, provider capability discovery, and a compact PR-page review surface for pending, failed, and completed findings. Split the agent API contract into its own lazy browser chunk so the generated client remains within its enforced artifact budget.

- [#266](https://github.com/knpkv/npm/pull/266) [`d973d9a`](https://github.com/knpkv/npm/commit/d973d9a4bb9753f9a907f182c6b14a4528266765) Thanks [@konopkov](https://github.com/konopkov)! - Connect complete, immutable CodeCommit pull-request inventories and lazy bounded content reads to the authenticated rly diff workbench.

- [#304](https://github.com/knpkv/npm/pull/304) [`2e7d563`](https://github.com/knpkv/npm/commit/2e7d563cf3a388ad291d570edb78ce726611ccf8) Thanks [@konopkov](https://github.com/konopkov)! - Cache immutable CodeCommit diff content and render complete pull-request changes through the worker-backed rly workbench with synchronous failure fallback. Expose canonical exact-line focus across split and stacked rly diff presentations.

- [#307](https://github.com/knpkv/npm/pull/307) [`2a1b6cb`](https://github.com/knpkv/npm/commit/2a1b6cbbcaeb4bb4e355aee69f97a20befd04b12) Thanks [@konopkov](https://github.com/konopkov)! - Complete Control Center lifecycle and recovery ownership with supervised
  release-chat work, drain-aware OAuth timers, SQLite startup integrity checks,
  audited bounded retention, and stale-sandbox reconciliation attribution.

- [#292](https://github.com/knpkv/npm/pull/292) [`33c07d3`](https://github.com/knpkv/npm/commit/33c07d35c98464ba2ec3af925057b6e660851786) Thanks [@konopkov](https://github.com/konopkov)! - Give each CodeCommit pull request one durable review thread across changing
  heads. Persist bounded prior-run context into immutable review jobs, expose
  cursor-paged browser-safe activity, and let the Local Operator launch targeted
  follow-up reviews from the pull-request UI.

- [#315](https://github.com/knpkv/npm/pull/315) [`b5d0a96`](https://github.com/knpkv/npm/commit/b5d0a9678ba616223fe6d55d7ffe8579bc651c45) Thanks [@konopkov](https://github.com/konopkov)! - Persist bounded Review Sandbox command output as immutable, expiring artifacts
  with exact review-attempt ownership and scoped page/search access. Retention now
  removes expired raw artifacts through attributed cleanup claims without
  cascading into semantic review history. Sensitive sandbox, tool, artifact, and
  report construction boundaries suppress generic span-value capture so raw
  review content remains outside telemetry.

- [#298](https://github.com/knpkv/npm/pull/298) [`3102ff4`](https://github.com/knpkv/npm/commit/3102ff4e4a096fa7aa57cea76870061865edfb28) Thanks [@konopkov](https://github.com/konopkov)! - Add immutable review-suggestion revisions with inline editing, bounded history, validation invalidation, and exact-revision CodeCommit publication.

- [#263](https://github.com/knpkv/npm/pull/263) [`87e2666`](https://github.com/knpkv/npm/commit/87e266624c2d82abe2757669726e55bcf04b4728) Thanks [@konopkov](https://github.com/konopkov)! - Add revision-inspected Jira comment proposals while keeping Jira provider writes unnegotiated. Comment execution, description replacement, and workflow transitions remain disabled until Jira exposes an atomic provider revision guard or the product adopts an explicit append-only authorization contract.

- [#301](https://github.com/knpkv/npm/pull/301) [`2fe9a5e`](https://github.com/knpkv/npm/commit/2fe9a5efc9255f876cb4cd665f3930f696690e12) Thanks [@konopkov](https://github.com/konopkov)! - Add governed Confluence page publication with strict Markdown-to-ADF conversion, atomic version preconditions, durable receipts, and marker-based ambiguous-outcome reconciliation.

- [#287](https://github.com/knpkv/npm/pull/287) [`27a255b`](https://github.com/knpkv/npm/commit/27a255b5216c2ed724b2d2cc129308be7b3ee7f2) Thanks [@konopkov](https://github.com/konopkov)! - Add credential-free full-project review sandbox sessions with immutable source handoff, writable isolated sbx filesystems, typed exploration and temporary-edit tools, bounded pageable command artifacts, lifecycle reconciliation, and cleanup across cancellation, timeout, and failure paths.

- [#305](https://github.com/knpkv/npm/pull/305) [`4ac9b9b`](https://github.com/knpkv/npm/commit/4ac9b9b4efc6f797796f1fa1d23a241ba3ec2c7a) Thanks [@konopkov](https://github.com/konopkov)! - Add provider account editing, secret-safe credential reauthorization and revocation, per-connection permissions, synchronization schedules, freshness, and diagnostics to service administration.

- [#295](https://github.com/knpkv/npm/pull/295) [`6b46053`](https://github.com/knpkv/npm/commit/6b460535e9bc7f4df6704dc053411f9a3aa5aa70) Thanks [@konopkov](https://github.com/konopkov)! - Let operators page backward through durable pull-request review activity while
  live updates continue from an independent tail cursor.

- [#303](https://github.com/knpkv/npm/pull/303) [`ad10dc7`](https://github.com/knpkv/npm/commit/ad10dc767d4c512186e47eeea5237a1e4c84e798) Thanks [@konopkov](https://github.com/konopkov)! - Add governed Clockify association correction and revision-scoped Control Center approval, with hydrated
  time-entry reads for canonical revisions and safe replacement updates.

- [#261](https://github.com/knpkv/npm/pull/261) [`1d28dff`](https://github.com/knpkv/npm/commit/1d28dffd133b81d0b4ffc69ff0aba55995dfe02d) Thanks [@konopkov](https://github.com/konopkov)! - Preserve exact workspace route context and restore the prior scroll position after canonical entity round trips.

- [#293](https://github.com/knpkv/npm/pull/293) [`5528922`](https://github.com/knpkv/npm/commit/5528922b052bece4fe782b170cc80dd7bd6230d9) Thanks [@konopkov](https://github.com/konopkov)! - Let pull-request review agents page bounded projections of prior durable thread
  events through a cursor API fenced before the current immutable run.

- [#265](https://github.com/knpkv/npm/pull/265) [`a974cdf`](https://github.com/knpkv/npm/commit/a974cdff01a50f75da1b9e33f1ddef0c97bb9b37) Thanks [@konopkov](https://github.com/konopkov)! - Add server-only Codex, Claude, and OpenAI-compatible agent provider administration with explicit durable model and read-only profile selection, bounded contextual prompts and remote deadlines, redacted health, fail-closed runtime routing, and intentional legacy-model reconciliation.

- [#268](https://github.com/knpkv/npm/pull/268) [`b546479`](https://github.com/knpkv/npm/commit/b546479b794753ebb20a1b57af18916af13cc55e) Thanks [@konopkov](https://github.com/konopkov)! - Add an internal immutable pull-request review sandbox with an explicit local sbx runtime, blocked network, bounded evidence, exact-head verification, and cancellation-safe sandbox cleanup.

- [#272](https://github.com/knpkv/npm/pull/272) [`da998ad`](https://github.com/knpkv/npm/commit/da998ad902c13a309aed084f7b7451664e42c9f9) Thanks [@konopkov](https://github.com/konopkov)! - Run immutable CodeCommit PR reviews through an opt-in durable worker with scoped exact-head checkout, hardened analyzer sandboxing, graceful drain, and capability-accurate provider discovery.

- [#306](https://github.com/knpkv/npm/pull/306) [`92967e4`](https://github.com/knpkv/npm/commit/92967e43710726d0e027fbf3680965b214d88ee4) Thanks [@konopkov](https://github.com/konopkov)! - Add concurrency-safe workspace settings with immutable audit history, revision-aware conflict recovery, governed policy binding, owner-only mutation controls, and responsive browser-backed administration.

- [#267](https://github.com/knpkv/npm/pull/267) [`e0d7e9a`](https://github.com/knpkv/npm/commit/e0d7e9a4153a97f3cedaac3b41e7e2790170317c) Thanks [@konopkov](https://github.com/konopkov)! - Add bounded, durable pull-request review task results with structured prevention proposals.

- [#289](https://github.com/knpkv/npm/pull/289) [`1bb31f5`](https://github.com/knpkv/npm/commit/1bb31f51e4df1aa12e760aa8db99cf459e680dac) Thanks [@konopkov](https://github.com/konopkov)! - Replace the capped analyzer report with an sbx-only full-project Review Agent
  flow. Launches now disclose the exact head, Review Agent Profile, budget,
  blocked network, and sandbox; Effect AI models explore through typed sandbox
  tools; only schema-valid suggestions anchored to exact added-line evidence are
  persisted and rendered inline. Control Center derives the review outcome and
  retains bounded live exploration activity. Include the durable thread identity
  in latest-review SQL projections.

- [#290](https://github.com/knpkv/npm/pull/290) [`b97fd1b`](https://github.com/knpkv/npm/commit/b97fd1b2433bcaef600e5470e2ce92d7edc71f94) Thanks [@konopkov](https://github.com/konopkov)! - Add human-confirmed publication of agent review suggestions as exact-line CodeCommit comments, including AWS identity and immutable revision previews, editable content, durable governed-action receipts, retry-safe idempotency recovery, and the corresponding operator UI. Preserve inline review locations in the CodeCommit action contract and add a typed effect-qb lookup for governed action recovery.

- [#269](https://github.com/knpkv/npm/pull/269) [`2112142`](https://github.com/knpkv/npm/commit/21121422eb3a4f2be9d975ebb6015bc7381dd305) Thanks [@konopkov](https://github.com/konopkov)! - Render complete CodeCommit file changes as an on-demand split or unified line diff, and add a strict-budget rly diff entry backed by the Diffs parser.

### Patch Changes

- [#296](https://github.com/knpkv/npm/pull/296) [`d60165e`](https://github.com/knpkv/npm/commit/d60165e4630dc77b7a46ca05c2a2d206b040da14) Thanks [@konopkov](https://github.com/konopkov)! - Improve first-party Jira and Confluence synchronization compatibility, make connected service controls compact and status-first, and refine pull-request review feedback, keyboard flow, and confirmation.

- [#308](https://github.com/knpkv/npm/pull/308) [`f037a90`](https://github.com/knpkv/npm/commit/f037a901c780e1bea1ad650e8b1a68d1d491eb60) Thanks [@konopkov](https://github.com/konopkov)! - Complete the production security, accessibility, bounded-resource, and
  machine-qualified performance gates, including the trusted HTTPS
  second-machine journey and all-route browser presentation audits.

- [#302](https://github.com/knpkv/npm/pull/302) [`8e49ee6`](https://github.com/knpkv/npm/commit/8e49ee6570abd8dca98523079820ea0f4ec5e9f4) Thanks [@konopkov](https://github.com/konopkov)! - Add governed CodePipeline start, stop, approval, and distinct retry actions plus authenticated bounded log and artifact proxies.

- [#259](https://github.com/knpkv/npm/pull/259) [`7da266b`](https://github.com/knpkv/npm/commit/7da266bbb8cbf47f0f826274cc890384011e08e0) Thanks [@konopkov](https://github.com/konopkov)! - Make CodeCommit manual synchronization resilient to real provider responses.
  Pull-request decoding now normalizes untrimmed titles and tolerates omitted
  author identities instead of failing the whole stream, and schema-decode
  failures are surfaced in logs with the offending field. Reduce the
  GetPullRequest hydration fan-out to stay under CodeCommit's throttle ceiling,
  and honor a bounded provider Retry-After when retrying rate-limited syncs.
  Correct the manual-sync timestamp rendering and show an explicit in-progress
  state in the services UI.

- [#300](https://github.com/knpkv/npm/pull/300) [`196eacc`](https://github.com/knpkv/npm/commit/196eacc8c645fa28cb5e48dac468701088dd5569) Thanks [@konopkov](https://github.com/konopkov)! - Render pull-request review presets from provider catalog metadata so future providers require no client-specific labels.

- [#311](https://github.com/knpkv/npm/pull/311) [`7755907`](https://github.com/knpkv/npm/commit/775590725abf00b936b880e02deacae237be5d5e) Thanks [@konopkov](https://github.com/konopkov)! - Add an opt-in four-provider live connection acceptance suite with protected OIDC workflow,
  secret-safe fixture configuration, bounded production synchronization, and deterministic cleanup.

- [#299](https://github.com/knpkv/npm/pull/299) [`7451692`](https://github.com/knpkv/npm/commit/7451692e6948bb6daac75cba8b8ff7f3bf96dc83) Thanks [@konopkov](https://github.com/konopkov)! - Document the end-to-end Jira, pull-request, Changesets, and Control Center release verification path.

- [#314](https://github.com/knpkv/npm/pull/314) [`b3b816b`](https://github.com/knpkv/npm/commit/b3b816bae848a297b549ecd6a4366e64a190f98c) Thanks [@konopkov](https://github.com/konopkov)! - Route CodePipeline state reads through a shipped AWS adapter that accepts action revisions whose optional change identifier and creation time are omitted, and expose fixed, secret-free live probe failure stages for post-deployment diagnosis.

- Updated dependencies [[`f7ffb0f`](https://github.com/knpkv/npm/commit/f7ffb0f834bf368598019fe7b3c1e05029c8a88e), [`38848a2`](https://github.com/knpkv/npm/commit/38848a2660aa98295f96d54d232e4cec15ea95a5), [`d60165e`](https://github.com/knpkv/npm/commit/d60165e4630dc77b7a46ca05c2a2d206b040da14), [`0868397`](https://github.com/knpkv/npm/commit/08683978ea4805f5768e8c5b7e09b6e1e6d3db60), [`dd0163e`](https://github.com/knpkv/npm/commit/dd0163ec002ae8abbce0b19df61431b3a4701314), [`30eda5a`](https://github.com/knpkv/npm/commit/30eda5a171909a1c3339a8d5307771a1f14401c7), [`7da266b`](https://github.com/knpkv/npm/commit/7da266bbb8cbf47f0f826274cc890384011e08e0), [`2e7d563`](https://github.com/knpkv/npm/commit/2e7d563cf3a388ad291d570edb78ce726611ccf8), [`33c07d3`](https://github.com/knpkv/npm/commit/33c07d35c98464ba2ec3af925057b6e660851786), [`6b46053`](https://github.com/knpkv/npm/commit/6b460535e9bc7f4df6704dc053411f9a3aa5aa70), [`f804a71`](https://github.com/knpkv/npm/commit/f804a7102bdd7bb8b9732e5e5d9cb9bf66e6c00f), [`ad10dc7`](https://github.com/knpkv/npm/commit/ad10dc767d4c512186e47eeea5237a1e4c84e798), [`5528922`](https://github.com/knpkv/npm/commit/5528922b052bece4fe782b170cc80dd7bd6230d9), [`145032b`](https://github.com/knpkv/npm/commit/145032bf3332a6a115d52ea5ed3a998455de87bf), [`d973d9a`](https://github.com/knpkv/npm/commit/d973d9a4bb9753f9a907f182c6b14a4528266765), [`e0d7e9a`](https://github.com/knpkv/npm/commit/e0d7e9a4153a97f3cedaac3b41e7e2790170317c), [`1bb31f5`](https://github.com/knpkv/npm/commit/1bb31f51e4df1aa12e760aa8db99cf459e680dac), [`b97fd1b`](https://github.com/knpkv/npm/commit/b97fd1b2433bcaef600e5470e2ce92d7edc71f94), [`f804a4f`](https://github.com/knpkv/npm/commit/f804a4f3f9424218363ce88b0354c06cbb3c811f), [`2112142`](https://github.com/knpkv/npm/commit/21121422eb3a4f2be9d975ebb6015bc7381dd305)]:
  - @knpkv/control-center-sql@0.2.0
  - @knpkv/clockify-api-client@1.0.3
  - @knpkv/rly@0.2.0
  - @knpkv/ai-runtime@0.2.0
  - @knpkv/codecommit-core@0.10.0

## 0.2.0

### Minor Changes

- [#254](https://github.com/knpkv/npm/pull/254) [`7e99738`](https://github.com/knpkv/npm/commit/7e99738a71036b2f313f8b0260df00ceb8d10efb) Thanks [@konopkov](https://github.com/konopkov)! - Add a canonical CodeCommit pull-request page with immutable head/base revision details, synchronized author and lifecycle metadata, human review state, delivery evidence counts, a files entry point, and a release-aware agent review action.

### Patch Changes

- Updated dependencies [[`521c44e`](https://github.com/knpkv/npm/commit/521c44e9b9d6f4adc3e5ba44f1d9f117698d4442), [`6d510c9`](https://github.com/knpkv/npm/commit/6d510c9d3dab3e459db7fa1d25cd12f0e122699e)]:
  - @knpkv/clockify-api-client@1.0.2
  - @knpkv/jira-api-client@1.0.1

## 0.1.1

### Patch Changes

- [#251](https://github.com/knpkv/npm/pull/251) [`bf74411`](https://github.com/knpkv/npm/commit/bf744117e07b84b28e139ee131687fd36d080e3e) Thanks [@konopkov](https://github.com/konopkov)! - Patch two high-severity transitive dependency advisories via `pnpm-workspace.yaml`
  overrides:

  - **fast-uri** — bump `<=3.1.3` to `^3.1.4` (GHSA-v2hh-gcrm-f6hx: host confusion
    via literal backslash authority delimiter). Pulled in through `ajv`; affects
    `@knpkv/confluence-to-markdown` and `@knpkv/rly`.
  - **fast-xml-parser** — bump the `@distilled.cloud/aws` override from `^5.3.4` to
    `^5.10.1` (GHSA-8r6m-32jq-jx6q: repeated DOCTYPE declarations reset entity
    expansion limits). Affects `@knpkv/codecommit-core` and `@knpkv/control-center`.

  No source changes; `pnpm audit --prod && pnpm audit --dev` now reports no known
  vulnerabilities.

- Updated dependencies [[`5a61061`](https://github.com/knpkv/npm/commit/5a610619cef7609148b396d9248924422138221b), [`bf74411`](https://github.com/knpkv/npm/commit/bf744117e07b84b28e139ee131687fd36d080e3e)]:
  - @knpkv/clockify-api-client@1.0.1
  - @knpkv/confluence-to-markdown@2.1.2
  - @knpkv/codecommit-core@0.9.1
  - @knpkv/rly@0.1.1

## 0.1.0

### Minor Changes

- [#243](https://github.com/knpkv/npm/pull/243) [`5bb6920`](https://github.com/knpkv/npm/commit/5bb69209b12233cfb3601c4365eabb4e5b27206c) Thanks [@konopkov](https://github.com/konopkov)! - Add bounded manual Jira project synchronization with canonical issue, collaborator, evidence, and fix-version release materialization.

- [#244](https://github.com/knpkv/npm/pull/244) [`459962f`](https://github.com/knpkv/npm/commit/459962f2d71a8d36ffdb5fd4cf1b70d413973445) Thanks [@konopkov](https://github.com/konopkov)! - Add bounded AWS CodeCommit and CodePipeline resource discovery to Control Center onboarding, including verified account identity, partial-permission handling, searchable selection with manual fallback, and the manual synchronization controls for supported service connections.

- [#162](https://github.com/knpkv/npm/pull/162) [`6bcc6ef`](https://github.com/knpkv/npm/commit/6bcc6ef636df11a7cb54b6eee4322c79ac07fa05) Thanks [@konopkov](https://github.com/konopkov)! - Add an owner-only Timeline event detail sheet with durable provenance and a contextual Relay entry.

- [#160](https://github.com/knpkv/npm/pull/160) [`eeb0473`](https://github.com/knpkv/npm/commit/eeb0473ce623b9e325a0c50afc15be39360965bb) Thanks [@konopkov](https://github.com/konopkov)! - Record immutable, session-attributed audit metadata for successful Timeline CSV
  and JSON downloads before response streaming begins.

- [#235](https://github.com/knpkv/npm/pull/235) [`5a177cd`](https://github.com/knpkv/npm/commit/5a177cd61745795ef7974f50570297af8f6a5597) Thanks [@konopkov](https://github.com/konopkov)! - Add authenticated durable release-agent job enqueue and bounded ordered thread replay endpoints with server-derived workspace and context ownership.

- [#231](https://github.com/knpkv/npm/pull/231) [`c8df50c`](https://github.com/knpkv/npm/commit/c8df50cf35a05e66b8621a4faacfca53426eb8f1) Thanks [@konopkov](https://github.com/konopkov)! - Add a provider-neutral durable agent worker that claims one release job, persists validated runtime events and terminal failures, and completes recovered cancellations without relaunching a provider. Make the first validated terminal runtime event authoritative so never-ending provider transports are interrupted promptly.

- [#151](https://github.com/knpkv/npm/pull/151) [`9993948`](https://github.com/knpkv/npm/commit/99939484f3d29e63bfcc76d4df68d33e57a6277a) Thanks [@konopkov](https://github.com/konopkov)! - Add exact-item authenticated share grants with expiry, revocation, and direct-load recovery.

- [#247](https://github.com/knpkv/npm/pull/247) [`4e03e7a`](https://github.com/knpkv/npm/commit/4e03e7ad7302a0fa4993f528fdc07cf7072ef71d) Thanks [@konopkov](https://github.com/konopkov)! - Add a canonical full-page route for normalized workspace entities with exact
  origin restoration, provenance, freshness, collaborators, bounded delivery
  relationships, attributable activity, and contextual agent entry. Back the
  page with an authorized typed entity read model and effect-qb query plans.

- [#158](https://github.com/knpkv/npm/pull/158) [`a5f5e6c`](https://github.com/knpkv/npm/commit/a5f5e6c0651428b37ae14c385c087922cc6be5cb) Thanks [@konopkov](https://github.com/konopkov)! - Add a production AWS CodePipeline read adapter with direct Schema-wrapped
  `distilled-aws` operations, bounded execution and action pagination, stable
  pipeline/execution/stage/action normalization, typed failures, and
  credential-free artifact proxy metadata.

- [#149](https://github.com/knpkv/npm/pull/149) [`a8782ae`](https://github.com/knpkv/npm/commit/a8782aea401aa5861206cc764740630a3e0f4367) Thanks [@konopkov](https://github.com/konopkov)! - Add an authenticated release-and-item command search with exact navigation, keyboard control, and contextual Relay access.

- [#152](https://github.com/knpkv/npm/pull/152) [`79410da`](https://github.com/knpkv/npm/commit/79410daec02e4923accf842eb55bac325d76d781) Thanks [@konopkov](https://github.com/konopkov)! - Add a bounded production Confluence Cloud adapter for current page, version history, contributor, and safe content reads.

- [#163](https://github.com/knpkv/npm/pull/163) [`0773fde`](https://github.com/knpkv/npm/commit/0773fdea4c6b85138852b35d8e5aab9b31428db2) Thanks [@konopkov](https://github.com/konopkov)! - Add owner-only live connection tests with retryable UI states, provider latency,
  and normalized secret-free account identity evidence.

- [#234](https://github.com/knpkv/npm/pull/234) [`7904c3e`](https://github.com/knpkv/npm/commit/7904c3e49e1500f6f42a2c3786d3ff9c76b5fcc4) Thanks [@konopkov](https://github.com/konopkov)! - Add durable release-scoped agent threads, transactional job attempts and leases, bounded event replay, and effect-qb claim and recovery plans.

- [#155](https://github.com/knpkv/npm/pull/155) [`58bb138`](https://github.com/knpkv/npm/commit/58bb138045504ef5e354f873e56ddaee87cfa144) Thanks [@konopkov](https://github.com/konopkov)! - Replace portfolio readiness N+1 reads with one bounded, parameterized
  `effect-qb` query plan while retaining Schema decoding, materialization
  verification, and malformed-row quarantine.

  Reset prototype persistence to one exact unstable schema snapshot. Historical
  migrations and the migration ledger are intentionally removed until the data
  model is stable and released databases require forward upgrades.

- [#166](https://github.com/knpkv/npm/pull/166) [`94831b5`](https://github.com/knpkv/npm/commit/94831b5d1458e1d20aaa6290250497f3c84d5075) Thanks [@konopkov](https://github.com/konopkov)! - Wire the production Control Center CLI to a workspace-scoped first-party plugin
  runtime backed by persisted configuration, owner-only secret references, real
  provider clients, and a shared invalidatable cache.

- [#126](https://github.com/knpkv/npm/pull/126) [`c770262`](https://github.com/knpkv/npm/commit/c7702624d7e388f6e9e3cd0dc93845e195737406) Thanks [@konopkov](https://github.com/konopkov)! - Scaffold the Control Center application with explicit browser, API, domain, and server boundaries.

  Add Schema-backed canonical identities, UTC timestamps, explicit source provenance and freshness, human and agent actors, scoped collaborator roles, foundational release records, and the deterministic persisted `relay/v1` release-identity projection.

  Add ordered libSQL migrations, workspace-scoped optimistic repositories, malformed-record quarantine, and an owner-only content-addressed blob boundary for durable application state.

  Add the immutable normalized delivery graph and evidence ledger with exact entity revisions, explicit missing nodes, directional many-to-many relationships, lifecycle, confidence, provenance, release/environment scope, independent evidence validity and retention, and a bounded atomic read/write persistence interface.

  Add hash-only local pairing and session authentication, owner-controlled device and session revocation, audited terminal-only owner recovery, strict loopback/LAN request policy with explicit TLS secret references, and an owner-only scoped secret store for provider credentials.

  Add the versioned vendor-neutral plugin contract, capability negotiation, scoped connection registry, deterministic fake adapter, typed partial-failure and retry policy, atomic checkpoint/cache persistence, and a sealed governed-action execution boundary.

  Add canonical workspace release routes with compact row-to-preview activation,
  an explicit full-view transition, truthful unavailable-data states, complete
  collaborator context, refresh-safe origin handling, and a release-aware agent
  entry. Preserve focus, inert isolation, scroll locking, browser history, direct
  loads, compact sheets, unknown-resource behavior, and reduced-motion-safe
  shared geometry across the transition. Validate every consumed rly CSS token
  against the generated design-system contract during static checks.

- [#126](https://github.com/knpkv/npm/pull/126) [`c770262`](https://github.com/knpkv/npm/commit/c7702624d7e388f6e9e3cd0dc93845e195737406) Thanks [@konopkov](https://github.com/konopkov)! - Add the durable governed-action ledger and sealed execution engine with persisted runtime-authority generations, canonical authority proofs, fresh server-owned policy evaluation, copy-on-write credential rotation, exact command replay, atomic transition and audit commits, verified lifecycle reads, non-replaying recovery, and corruption quarantine.

- [#169](https://github.com/knpkv/npm/pull/169) [`4ca6c3c`](https://github.com/knpkv/npm/commit/4ca6c3c063388357d4e2db0078109510ab6b2b96) Thanks [@konopkov](https://github.com/konopkov)! - Add the first shared graceful-drain lifecycle for the runnable server. Signal
  shutdown now rejects new mutations and live streams, closes existing event
  streams, waits within a hard deadline for admitted mutations, and then releases
  scoped runtime resources.

- [#126](https://github.com/knpkv/npm/pull/126) [`c770262`](https://github.com/knpkv/npm/commit/c7702624d7e388f6e9e3cd0dc93845e195737406) Thanks [@konopkov](https://github.com/konopkov)! - Add the versioned typed HTTP API, authenticated Node runtime, immutable static application, first-run browser pairing, plugin configuration persistence, atomic fake-release synchronization, and a server-authoritative dark Overview with release identity, collaborators, readiness placeholders, provenance, freshness, health, and resilient loading, empty, stale, and error states.

- [#147](https://github.com/knpkv/npm/pull/147) [`4ce1bb5`](https://github.com/knpkv/npm/commit/4ce1bb55d328f730bff174c6fe07f23f54d606f0) Thanks [@konopkov](https://github.com/konopkov)! - Show a compact item-centered delivery trace with connected objects,
  relationship lifecycle, confidence, and evidence counts in each exact release
  context.

- [#146](https://github.com/knpkv/npm/pull/146) [`0410326`](https://github.com/knpkv/npm/commit/04103269b96b635bdb153065717c47941351927f) Thanks [@konopkov](https://github.com/konopkov)! - Retain every bounded current release membership in workspace item results and
  require an explicit release choice when an item belongs to multiple releases.

- [#248](https://github.com/knpkv/npm/pull/248) [`ca0ddf3`](https://github.com/knpkv/npm/commit/ca0ddf337b949c4d417cc2b0004c3a2ffe2ba49a) Thanks [@konopkov](https://github.com/konopkov)! - Preserve complete bounded Jira issue detail in canonical projections and render
  description, acceptance criteria, people, fields, hierarchy, comments, history,
  and explicit truncation state in the read-only full-page entity view.

- [#237](https://github.com/knpkv/npm/pull/237) [`0bca514`](https://github.com/knpkv/npm/commit/0bca51411408c30041d966812e75eb7c64d61c2b) Thanks [@konopkov](https://github.com/konopkov)! - Add owner-triggered bounded synchronization for CodeCommit, CodePipeline, and Clockify connections, with durable attempt state and canonical Items and Timeline materialization. State reads remain observational, crash-left attempts reconcile when an owner starts the next synchronization, and a full 100-page invocation records successful checkpoint progress for the next run.

- [#236](https://github.com/knpkv/npm/pull/236) [`742072a`](https://github.com/knpkv/npm/commit/742072a2d4359eee512d6e4d525adc51564a1e64) Thanks [@konopkov](https://github.com/konopkov)! - Add an atomic, replay-safe application seam that commits normalized plugin pages
  and materializes their accepted people, entities, tombstones, evidence, and
  relationships into the canonical delivery graph used by Items.

- [#126](https://github.com/knpkv/npm/pull/126) [`c770262`](https://github.com/knpkv/npm/commit/c7702624d7e388f6e9e3cd0dc93845e195737406) Thanks [@konopkov](https://github.com/konopkov)! - Add offline `backup`, `verify-backup`, and `restore` commands with verified archives, non-mutating private SQLite snapshots, atomic no-clobber restore, stable terminal output, cause-preserving failures, and static boundary checks for the public backup API.

- [#228](https://github.com/knpkv/npm/pull/228) [`48116fb`](https://github.com/knpkv/npm/commit/48116fbdefa0574f070df6e024766f131672048d) Thanks [@konopkov](https://github.com/konopkov)! - Configure the shared Atlassian OAuth app directly in Control Center without requiring Jira or Confluence CLIs.

- [#150](https://github.com/knpkv/npm/pull/150) [`136796d`](https://github.com/knpkv/npm/commit/136796da9095866d9b713179b9bae6e2416b9321) Thanks [@konopkov](https://github.com/konopkov)! - Add server-authoritative owner identities, URL filtering, and compact human attribution to workspace items.

- [#148](https://github.com/knpkv/npm/pull/148) [`9c2037a`](https://github.com/knpkv/npm/commit/9c2037a51a43ee64244a7250f88cc7b06b72e94c) Thanks [@konopkov](https://github.com/konopkov)! - Add URL-addressable relationship detail sheets with immutable revision history
  and exact evidence provenance from the authenticated delivery graph.

- [#137](https://github.com/knpkv/npm/pull/137) [`0898b2c`](https://github.com/knpkv/npm/commit/0898b2c677e609735933263a8dd0ab97aecc347f) Thanks [@konopkov](https://github.com/konopkov)! - Apply approved relationship-repair proposals as immutable compare-and-swap ledger revisions.

- [#138](https://github.com/knpkv/npm/pull/138) [`4c607e9`](https://github.com/knpkv/npm/commit/4c607e99b00bce2e467a32049038b8aba2374302) Thanks [@konopkov](https://github.com/konopkov)! - Add the release repair decision ledger with human-attributed proposal review and application actions.

- [#135](https://github.com/knpkv/npm/pull/135) [`4587021`](https://github.com/knpkv/npm/commit/45870215fc2d161678d7c51ee51d6c5b0c9c355e) Thanks [@konopkov](https://github.com/konopkov)! - Add owner-authorized, CSRF-protected relationship-repair proposal creation with durable session provenance, exact release/environment scope, revision compare-and-swap guards, idempotent proposal identities, and competing-proposal prevention.

- [#136](https://github.com/knpkv/npm/pull/136) [`18965f3`](https://github.com/knpkv/npm/commit/18965f387e293e32fb92c4cfe4cd7b63d58b2c15) Thanks [@konopkov](https://github.com/konopkov)! - Add bounded relationship-repair proposal reads and immutable, independently authorized proposal reviews.

- [#126](https://github.com/knpkv/npm/pull/126) [`c770262`](https://github.com/knpkv/npm/commit/c7702624d7e388f6e9e3cd0dc93845e195737406) Thanks [@konopkov](https://github.com/konopkov)! - Add canonical per-release Relay threads backed by bounded, authenticated local Codex or Claude turns, and preserve multiline agent answers in rly threads.

- [#142](https://github.com/knpkv/npm/pull/142) [`2575510`](https://github.com/knpkv/npm/commit/25755106ed25b1cdb5304089bc7c71c041cf1177) Thanks [@konopkov](https://github.com/konopkov)! - Add compact release work views that connect Jira items, CodeCommit pull requests, CodePipeline
  delivery, Confluence runbooks, relationship gaps, and durable human review decisions.

- [#140](https://github.com/knpkv/npm/pull/140) [`6041fc2`](https://github.com/knpkv/npm/commit/6041fc2ca2c18ba98441ff93ff5da9bb693f71db) Thanks [@konopkov](https://github.com/konopkov)! - Hydrate durable relationship repair application evidence with release proposal pages so applied decisions survive reloads.

- [#139](https://github.com/knpkv/npm/pull/139) [`7b06b20`](https://github.com/knpkv/npm/commit/7b06b20fed4cb376e9f7a1e2af2c4c209e0c1aca) Thanks [@konopkov](https://github.com/konopkov)! - Add owner-only relationship repair candidate discovery, exact proposal previews, and idempotent proposal creation to full release views.

- [#145](https://github.com/knpkv/npm/pull/145) [`de85cfc`](https://github.com/knpkv/npm/commit/de85cfce571b6a81ec3ae8705f724d6130ec12d3) Thanks [@konopkov](https://github.com/konopkov)! - Filter workspace items on the server before applying the bounded response
  limit, and return authoritative matched and total item counts.

- [#168](https://github.com/knpkv/npm/pull/168) [`e888f42`](https://github.com/knpkv/npm/commit/e888f4231f529d163a8219b84e1fe8377a9404b7) Thanks [@konopkov](https://github.com/konopkov)! - Let workspace owners enable or disable configured services in place, verify a re-enabled identity immediately, and enter first-service setup directly from an empty Overview.

- [#167](https://github.com/knpkv/npm/pull/167) [`ebb65c3`](https://github.com/knpkv/npm/commit/ebb65c3f9f2c51235421da774a211954206532ab) Thanks [@konopkov](https://github.com/konopkov)! - Show the five first-party services on fresh workspaces and let workspace owners create, configure, enable, and immediately test a connection without exposing credential values.

- [#141](https://github.com/knpkv/npm/pull/141) [`e966c29`](https://github.com/knpkv/npm/commit/e966c29526522e1eac112533e70e3e39041e3ced) Thanks [@konopkov](https://github.com/konopkov)! - Add the six-state Control Center portfolio with authoritative readiness and
  delivery-stage projections, compact Jira/PR/pipeline relationship totals, and
  large URL-backed All, Need attention, Deploying, and Shipped filters. Include
  the six-release browser reference fixture, recoverable empty views, live count
  coherence, stable focus, and keyboard/back/refresh acceptance coverage.

  Expose stable release-fact identifiers from rly so applications can apply
  service-specific accents without coupling to generated CSS module names.

- [#159](https://github.com/knpkv/npm/pull/159) [`ab1da55`](https://github.com/knpkv/npm/commit/ab1da556cee4521c61bdda1307c50db64bc1286b) Thanks [@konopkov](https://github.com/konopkov)! - Add authenticated, default-redacted CSV and JSON Timeline downloads with actor
  and UTC date filters, stable bounded pagination, and explicit truncation metadata.

- [#157](https://github.com/knpkv/npm/pull/157) [`933c53b`](https://github.com/knpkv/npm/commit/933c53b22999c5a0c5d4ee91653b76b81e2a6824) Thanks [@konopkov](https://github.com/konopkov)! - Add a default-redacted, stable-paginated workspace Timeline across governed
  actions, plugin syncs, delivery relationships, and durable system events. Render
  its bounded persistence reads with private `effect-qb` plans and expose a compact
  agent-aware workspace view with actor and UTC date filters.

- [#126](https://github.com/knpkv/npm/pull/126) [`c770262`](https://github.com/knpkv/npm/commit/c7702624d7e388f6e9e3cd0dc93845e195737406) Thanks [@konopkov](https://github.com/konopkov)! - Add verified backup restoration into a fresh, atomically published data root.

  Preserve durable evidence, expose restart-visible refetch states for missing or
  corrupt reproducible cache content, authorize repairs through persisted content
  metadata, and enforce restore safety through declaration, source-boundary,
  static-analysis, migration, interruption, and restart regression checks.

- [#144](https://github.com/knpkv/npm/pull/144) [`d9d9847`](https://github.com/knpkv/npm/commit/d9d9847c49cb1cf047125637d883d37ebb7fac18) Thanks [@konopkov](https://github.com/konopkov)! - Load the Items view from one bounded authenticated workspace entity index.
  Include unlinked current projections, exclude deleted or stale heads, preserve
  canonical release links where available, and report server-side truncation.

- [#246](https://github.com/knpkv/npm/pull/246) [`2ce3dff`](https://github.com/knpkv/npm/commit/2ce3dffc5f2fa1aad5ee803a569d728fac4c3a22) Thanks [@konopkov](https://github.com/konopkov)! - Infer evidence-backed Jira, CodeCommit, CodePipeline, Confluence, and Clockify relationships in release worksets while keeping inferred and missing links visibly distinct and available to governed repair.

- [#185](https://github.com/knpkv/npm/pull/185) [`e9c2515`](https://github.com/knpkv/npm/commit/e9c2515677ff3bce13c8791481307c0982b60f6f) Thanks [@konopkov](https://github.com/konopkov)! - Materialize discovered AWS accounts and followed CodeCommit or CodePipeline resources during successful connection setup.

- [#184](https://github.com/knpkv/npm/pull/184) [`88bc8c8`](https://github.com/knpkv/npm/commit/88bc8c81c9909f26b3e35328559761c98db7f84d) Thanks [@konopkov](https://github.com/konopkov)! - Bind executable plugin connections to followed resources under a shared provider account, with database-enforced service and ownership invariants.

- [#183](https://github.com/knpkv/npm/pull/183) [`c5f2d10`](https://github.com/knpkv/npm/commit/c5f2d103dfa6983c2b28ee6da57151d80d1d503e) Thanks [@konopkov](https://github.com/konopkov)! - Add first-class provider accounts and independently followed resources, including an AWS account shared by multiple CodeCommit repositories and CodePipeline pipelines.

- [#187](https://github.com/knpkv/npm/pull/187) [`1bba5c2`](https://github.com/knpkv/npm/commit/1bba5c282684553fbc670e6dcf2960e8a4e200ed) Thanks [@konopkov](https://github.com/konopkov)! - Add reusable application callback URLs to Atlassian OAuth helpers and an OAuth-first Control Center connection flow with PKCE, session-bound single-use grants, explicit site selection, and shared Jira/Confluence local profiles.

- [#190](https://github.com/knpkv/npm/pull/190) [`e4df49e`](https://github.com/knpkv/npm/commit/e4df49e2fc619daee01c54005f2a8dc9fb8dee25) Thanks [@konopkov](https://github.com/konopkov)! - Materialize one provider-verified Atlassian site shared by Jira and Confluence, bind immutable Jira projects and Confluence spaces after healthy setup, and present multiple followed resources on one account-level Services card. OAuth is the preferred shareable Jira identity; API-token Jira remains a standalone fallback when Jira cannot prove the cloud ID.

- [#245](https://github.com/knpkv/npm/pull/245) [`a700e03`](https://github.com/knpkv/npm/commit/a700e036552fb23adf87b9b0325cde0354d97c9c) Thanks [@konopkov](https://github.com/konopkov)! - Add bounded Confluence space synchronization with lazy page content, collaborators, attachment metadata, and runbook evidence.

- [#154](https://github.com/knpkv/npm/pull/154) [`fe27e3c`](https://github.com/knpkv/npm/commit/fe27e3c74630d52b25d840e10fe8ea58b38b6b65) Thanks [@konopkov](https://github.com/konopkov)! - Add the Schema-decoded CodeCommit pull-request and changed-file read boundary and a read-only Control Center adapter with cursor pagination.

- [#161](https://github.com/knpkv/npm/pull/161) [`e8a055b`](https://github.com/knpkv/npm/commit/e8a055b0190e4ac4d75716e6e1cbedb6253861a7) Thanks [@konopkov](https://github.com/konopkov)! - Add an owner-only exact Timeline event detail endpoint that exposes durable
  identifiers and agent-job attribution without weakening default page redaction.

### Patch Changes

- [#179](https://github.com/knpkv/npm/pull/179) [`41565ba`](https://github.com/knpkv/npm/commit/41565ba9d1adf50abf36620dec1e9dee516f5133) Thanks [@konopkov](https://github.com/konopkov)! - Expose credential-free AWS CLI profile discovery from CodeCommit Core and use
  the shared profile catalogue when configuring CodeCommit and CodePipeline in
  Control Center.

- [#189](https://github.com/knpkv/npm/pull/189) [`1a1cd08`](https://github.com/knpkv/npm/commit/1a1cd08370aab1b73e4fcfe1ece70b758a9b250d) Thanks [@konopkov](https://github.com/konopkov)! - Move multi-resource connection setup behind one bounded server batch with ordered, redacted per-resource results.

- [#172](https://github.com/knpkv/npm/pull/172) [`371bc0e`](https://github.com/knpkv/npm/commit/371bc0eda38efca829e61fc1e6bb7493319bfc28) Thanks [@konopkov](https://github.com/konopkov)! - Run stable, named subsystem flush hooks after admitted server work drains and checkpoint the local SQLite WAL before shutdown completes.

- [#171](https://github.com/knpkv/npm/pull/171) [`1c142fb`](https://github.com/knpkv/npm/commit/1c142fb898954970c7b1855c70d019d97bcd76c7) Thanks [@konopkov](https://github.com/konopkov)! - Recover a bounded stable batch of eligible governed actions during startup and include startup synchronization work in graceful-drain accounting.

- [#176](https://github.com/knpkv/npm/pull/176) [`f2c7c3f`](https://github.com/knpkv/npm/commit/f2c7c3fb1acff1907c7c9fbeb613775eab5c5c2b) Thanks [@konopkov](https://github.com/konopkov)! - Add Schema-decoded, size-bounded CodeCommit blob reads with typed provider-limit metadata.

- [#181](https://github.com/knpkv/npm/pull/181) [`665cecb`](https://github.com/knpkv/npm/commit/665cecbc3d5f79f9083acb1b393ace9a8ec0b1b8) Thanks [@konopkov](https://github.com/konopkov)! - Prefer one shared local Atlassian OAuth profile when connecting Jira and Confluence, while retaining API tokens as an explicit fallback.

- [#238](https://github.com/knpkv/npm/pull/238) [`1955699`](https://github.com/knpkv/npm/commit/195569947c4f5c7d7ddb2ad4a8df386b00ca4e85) Thanks [@konopkov](https://github.com/konopkov)! - Complete combined Jira and Confluence OAuth sign-in when Atlassian returns product-specific accessible-resource rows for the same cloud site.

- [#233](https://github.com/knpkv/npm/pull/233) [`c147fea`](https://github.com/knpkv/npm/commit/c147fea8717a16ec5cb8cfce68e8790299c1c58b) Thanks [@konopkov](https://github.com/konopkov)! - Report timed Control Center build phases, avoid forced declaration rebuilds, and scope pre-commit verification to staged Control Center or documentation changes when safe.

- [#156](https://github.com/knpkv/npm/pull/156) [`467fa0c`](https://github.com/knpkv/npm/commit/467fa0c9ce6de4db56080849e334cf7a50cec439) Thanks [@konopkov](https://github.com/konopkov)! - Add a production Clockify time-entry reader backed by the shared Schema-validated client, with stable normalized revisions, bounded paginated user sync, bounded concurrency, typed failures, and explicit read-only scope.

- [#173](https://github.com/knpkv/npm/pull/173) [`e0404e1`](https://github.com/knpkv/npm/commit/e0404e1ced75b22e800c3a7485895d1c724bb6f0) Thanks [@konopkov](https://github.com/konopkov)! - Expire governed-action recovery claims durably during graceful shutdown and let startup recovery reclaim explicitly expired work without waiting for the original lease deadline.

- [#175](https://github.com/knpkv/npm/pull/175) [`3be5925`](https://github.com/knpkv/npm/commit/3be59251f4a3b16996d45464fb8e81f84cdaf2f5) Thanks [@konopkov](https://github.com/konopkov)! - Persist fake synchronization attempts and reconcile crash-left work as interrupted on startup.

- [#174](https://github.com/knpkv/npm/pull/174) [`2342d78`](https://github.com/knpkv/npm/commit/2342d78105d319c43e6210aba5e9b39dc0a6ca04) Thanks [@konopkov](https://github.com/konopkov)! - Show every available first-party service in an empty workspace and open the selected service setup directly.

- [#232](https://github.com/knpkv/npm/pull/232) [`4542a96`](https://github.com/knpkv/npm/commit/4542a961b10fae5aa476693d471ce18f27721c4e) Thanks [@konopkov](https://github.com/konopkov)! - Externalize server runtime dependencies and enforce deterministic raw and gzip budgets for every emitted Control Center JavaScript artifact.

- [#153](https://github.com/knpkv/npm/pull/153) [`79ffdf6`](https://github.com/knpkv/npm/commit/79ffdf63477813ce96eb6fbdc61afdfa139d7af8) Thanks [@konopkov](https://github.com/konopkov)! - Add a production Jira issue-read plugin backed by the shared Schema-validated Jira client, with typed provider failures, bounded interruptible comment and changelog pagination, and normalized issue, activity, and collaborator context.

- [#239](https://github.com/knpkv/npm/pull/239) [`e662b65`](https://github.com/knpkv/npm/commit/e662b657147de56d56e74cacdbceeb5d63cc34e6) Thanks [@konopkov](https://github.com/konopkov)! - Export environment-configured OpenTelemetry traces and logs over OTLP/HTTP so local Control Center runs can be inspected with Motel and other compatible collectors.

- [#165](https://github.com/knpkv/npm/pull/165) [`f67ccd3`](https://github.com/knpkv/npm/commit/f67ccd35147174c3fd2ce299b65c7fa1e3474b89) Thanks [@konopkov](https://github.com/konopkov)! - Make fresh data-root publication and secret-store startup portable to macOS by
  verifying canonical filesystem paths against pinned directory identities instead
  of relying on Linux descriptor path aliases.

- [#178](https://github.com/knpkv/npm/pull/178) [`1545c97`](https://github.com/knpkv/npm/commit/1545c973de314e210030e4d78e94c7caf56a83b9) Thanks [@konopkov](https://github.com/konopkov)! - Keep all installed first-party services visible while authenticated connection details are loading or temporarily unavailable.

- [#226](https://github.com/knpkv/npm/pull/226) [`0df499b`](https://github.com/knpkv/npm/commit/0df499bb3241a4efa9a4179f649233943310f47d) Thanks [@konopkov](https://github.com/konopkov)! - Move live AWS reads to the maintained Effect 4-compatible Distilled AWS package.

- [#170](https://github.com/knpkv/npm/pull/170) [`d4be1a4`](https://github.com/knpkv/npm/commit/d4be1a4bda2dd820aad86673c30aa3344db4920e) Thanks [@konopkov](https://github.com/konopkov)! - Show all first-party services before browser pairing and carry the selected service directly into its setup flow after pairing.

- [#180](https://github.com/knpkv/npm/pull/180) [`63607d5`](https://github.com/knpkv/npm/commit/63607d58e7694b401a1b695a4179e5f1777b260c) Thanks [@konopkov](https://github.com/konopkov)! - Configure one discovered AWS profile and follow multiple CodeCommit repositories and CodePipeline pipelines from the same account-oriented setup form.

- [#186](https://github.com/knpkv/npm/pull/186) [`dd750fa`](https://github.com/knpkv/npm/commit/dd750fa8d0a67020cf5fa38f071fd0bf8c928f33) Thanks [@konopkov](https://github.com/konopkov)! - Group followed repositories and pipelines under their verified provider account in the Services overview.

- Updated dependencies [[`f820c19`](https://github.com/knpkv/npm/commit/f820c1906e00f2f2d17c2e7cc3921ba26522db43), [`41565ba`](https://github.com/knpkv/npm/commit/41565ba9d1adf50abf36620dec1e9dee516f5133), [`459962f`](https://github.com/knpkv/npm/commit/459962f2d71a8d36ffdb5fd4cf1b70d413973445), [`1c142fb`](https://github.com/knpkv/npm/commit/1c142fb898954970c7b1855c70d019d97bcd76c7), [`f820c19`](https://github.com/knpkv/npm/commit/f820c1906e00f2f2d17c2e7cc3921ba26522db43), [`f2c7c3f`](https://github.com/knpkv/npm/commit/f2c7c3fb1acff1907c7c9fbeb613775eab5c5c2b), [`e1d121d`](https://github.com/knpkv/npm/commit/e1d121d5782f756d0a8f271d59a39a3b98f42c38), [`c8df50c`](https://github.com/knpkv/npm/commit/c8df50cf35a05e66b8621a4faacfca53426eb8f1), [`665cecb`](https://github.com/knpkv/npm/commit/665cecbc3d5f79f9083acb1b393ace9a8ec0b1b8), [`4e03e7a`](https://github.com/knpkv/npm/commit/4e03e7ad7302a0fa4993f528fdc07cf7072ef71d), [`7904c3e`](https://github.com/knpkv/npm/commit/7904c3e49e1500f6f42a2c3786d3ff9c76b5fcc4), [`e0404e1`](https://github.com/knpkv/npm/commit/e0404e1ced75b22e800c3a7485895d1c724bb6f0), [`58bb138`](https://github.com/knpkv/npm/commit/58bb138045504ef5e354f873e56ddaee87cfa144), [`3be5925`](https://github.com/knpkv/npm/commit/3be59251f4a3b16996d45464fb8e81f84cdaf2f5), [`0bca514`](https://github.com/knpkv/npm/commit/0bca51411408c30041d966812e75eb7c64d61c2b), [`742072a`](https://github.com/knpkv/npm/commit/742072a2d4359eee512d6e4d525adc51564a1e64), [`c770262`](https://github.com/knpkv/npm/commit/c7702624d7e388f6e9e3cd0dc93845e195737406), [`e966c29`](https://github.com/knpkv/npm/commit/e966c29526522e1eac112533e70e3e39041e3ced), [`933c53b`](https://github.com/knpkv/npm/commit/933c53b22999c5a0c5d4ee91653b76b81e2a6824), [`b350caf`](https://github.com/knpkv/npm/commit/b350caf2ac0328fccc304b1e8211f41475d4339c), [`0df499b`](https://github.com/knpkv/npm/commit/0df499bb3241a4efa9a4179f649233943310f47d), [`c770262`](https://github.com/knpkv/npm/commit/c7702624d7e388f6e9e3cd0dc93845e195737406), [`f820c19`](https://github.com/knpkv/npm/commit/f820c1906e00f2f2d17c2e7cc3921ba26522db43), [`88bc8c8`](https://github.com/knpkv/npm/commit/88bc8c81c9909f26b3e35328559761c98db7f84d), [`c5f2d10`](https://github.com/knpkv/npm/commit/c5f2d103dfa6983c2b28ee6da57151d80d1d503e), [`1bba5c2`](https://github.com/knpkv/npm/commit/1bba5c282684553fbc670e6dcf2960e8a4e200ed), [`c770262`](https://github.com/knpkv/npm/commit/c7702624d7e388f6e9e3cd0dc93845e195737406), [`331e503`](https://github.com/knpkv/npm/commit/331e503f66c249276967a78040fa504d708e0244), [`fe27e3c`](https://github.com/knpkv/npm/commit/fe27e3c74630d52b25d840e10fe8ea58b38b6b65), [`e8a055b`](https://github.com/knpkv/npm/commit/e8a055b0190e4ac4d75716e6e1cbedb6253861a7)]:
  - @knpkv/jira-api-client@1.0.0
  - @knpkv/confluence-api-client@1.0.0
  - @knpkv/confluence-to-markdown@2.1.1
  - @knpkv/codecommit-core@0.9.0
  - @knpkv/control-center-sql@0.1.0
  - @knpkv/clockify-api-client@1.0.0
  - @knpkv/ai-runtime@0.1.0
  - @knpkv/atlassian-common@1.2.0
  - @knpkv/rly@0.1.0
  - @knpkv/ai-claude@0.1.0
  - @knpkv/ai-codex@0.1.0
