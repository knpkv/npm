# @knpkv/notify

## 0.3.0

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

- Updated dependencies [[`3a89986`](https://github.com/knpkv/npm/commit/3a8998642675771b7e4887e85a633d9d206309c3), [`33e4a97`](https://github.com/knpkv/npm/commit/33e4a979e6daedbfb814356ee995d1d6758b67c4), [`e84210b`](https://github.com/knpkv/npm/commit/e84210b073419d9485be3ef5622ab76a4f4e8cdb), [`dbe1bb6`](https://github.com/knpkv/npm/commit/dbe1bb6fdbc094668157b466edc32d95ca88e425), [`a509b2c`](https://github.com/knpkv/npm/commit/a509b2c07dd58241231846c62f5210dd8fd08ec9), [`5d69ec2`](https://github.com/knpkv/npm/commit/5d69ec2e320dda72047edfa69d600a5fbdd1b1c7), [`f396c3d`](https://github.com/knpkv/npm/commit/f396c3d95068f09b83b924b5870af7609341c170)]:
  - @knpkv/codecommit-core@0.32.0
  - @knpkv/notify-codecommit@0.2.0
  - @knpkv/notify-core@0.2.0
  - @knpkv/notify-jira@0.2.0
  - @knpkv/notify-macos@0.2.0

## 0.2.2

### Patch Changes

- Updated dependencies [[`71b63e6`](https://github.com/knpkv/npm/commit/71b63e6dc5e865ee8f6042bbd66b45549fc05347), [`c3dc447`](https://github.com/knpkv/npm/commit/c3dc4479793c75b80fa61841f0014feee5c2bdda), [`f7c4b72`](https://github.com/knpkv/npm/commit/f7c4b72a3b2ef3f43d9b4554cad13af42d5230a9), [`4008c6d`](https://github.com/knpkv/npm/commit/4008c6db339c467c6ef43a286bbd5489b366c649), [`5b19715`](https://github.com/knpkv/npm/commit/5b19715ffaf5df861facc237705a7a41a82c7dbc), [`7130d1f`](https://github.com/knpkv/npm/commit/7130d1fccd6de3c1ee0db6b6dc2b5622d58c72d7), [`b5f2b53`](https://github.com/knpkv/npm/commit/b5f2b53a7ca5bf86f68038a228543059f7f2d0d2), [`3bfa3ec`](https://github.com/knpkv/npm/commit/3bfa3ec9900af8987cfc81cc29036baea2bbde95)]:
  - @knpkv/codecommit-core@0.31.0
  - @knpkv/notify-core@0.1.1
  - @knpkv/notify-codecommit@0.1.1

## 0.2.1

### Patch Changes

- [#1175](https://github.com/knpkv/npm/pull/1175) [`7f579ad`](https://github.com/knpkv/npm/commit/7f579ad7898b48603865bd348382c60115e5ba50) Thanks [@konopkov](https://github.com/konopkov)! - A missing or unreadable token no longer stops the run: its source fails with reason `secret`, told once like any broken source, while the other sources keep telling.

## 0.2.0

### Minor Changes

- [#1173](https://github.com/knpkv/npm/pull/1173) [`4b94b0f`](https://github.com/knpkv/npm/commit/4b94b0fb171f0cffc4e619bd53510d85069a5ab1) Thanks [@konopkov](https://github.com/konopkov)! - Add `@knpkv/notify-codecommit`, a CodeCommit pull request source, and a `codecommit` source type in the `knpkv-notify` config.

### Patch Changes

- Updated dependencies [[`4b94b0f`](https://github.com/knpkv/npm/commit/4b94b0fb171f0cffc4e619bd53510d85069a5ab1)]:
  - @knpkv/notify-codecommit@0.1.0

## 0.1.0

### Minor Changes

- [#1169](https://github.com/knpkv/npm/pull/1169) [`ae17e1d`](https://github.com/knpkv/npm/commit/ae17e1d9df71dc964857a8687b8893e9668b1036) Thanks [@konopkov](https://github.com/konopkov)! - Add a pluggable notifier: `@knpkv/notify-core` (sources, sinks, each event told once and never your own), a Jira Cloud source, a macOS banner sink, and the `knpkv-notify` CLI that wires them from a config file.

### Patch Changes

- Updated dependencies [[`ae17e1d`](https://github.com/knpkv/npm/commit/ae17e1d9df71dc964857a8687b8893e9668b1036)]:
  - @knpkv/notify-core@0.1.0
  - @knpkv/notify-jira@0.1.0
  - @knpkv/notify-macos@0.1.0
