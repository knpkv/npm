# @knpkv/notify-jira

## 0.1.1

### Patch Changes

- [#1239](https://github.com/knpkv/npm/pull/1239) [`f396c3d`](https://github.com/knpkv/npm/commit/f396c3d95068f09b83b924b5870af7609341c170) Thanks [@konopkov](https://github.com/konopkov)! - Bind each `yield*` result to a const before passing it to a call. Behaviour is unchanged.
- Updated dependencies [[`a509b2c`](https://github.com/knpkv/npm/commit/a509b2c07dd58241231846c62f5210dd8fd08ec9), [`f396c3d`](https://github.com/knpkv/npm/commit/f396c3d95068f09b83b924b5870af7609341c170)]:
  - @knpkv/notify-core@0.1.2

## 0.1.0

### Minor Changes

- [#1169](https://github.com/knpkv/npm/pull/1169) [`ae17e1d`](https://github.com/knpkv/npm/commit/ae17e1d9df71dc964857a8687b8893e9668b1036) Thanks [@konopkov](https://github.com/konopkov)! - Add a pluggable notifier: `@knpkv/notify-core` (sources, sinks, each event told once and never your own), a Jira Cloud source, a macOS banner sink, and the `knpkv-notify` CLI that wires them from a config file.

### Patch Changes

- Updated dependencies [[`46bde0b`](https://github.com/knpkv/npm/commit/46bde0bd67c06d5763f9098744de63984b304839), [`ae17e1d`](https://github.com/knpkv/npm/commit/ae17e1d9df71dc964857a8687b8893e9668b1036)]:
  - @knpkv/jira-api-client@4.0.0
  - @knpkv/notify-core@0.1.0
