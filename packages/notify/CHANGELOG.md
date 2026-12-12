# @knpkv/notify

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
