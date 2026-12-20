# @knpkv/notify-core

## 0.1.2

### Patch Changes

- [#1235](https://github.com/knpkv/npm/pull/1235) [`a509b2c`](https://github.com/knpkv/npm/commit/a509b2c07dd58241231846c62f5210dd8fd08ec9) Thanks [@konopkov](https://github.com/konopkov)! - Write `flatMap` callbacks that only drop elements as `filter`, or `map` then `filter`. Behaviour is unchanged.

- [#1239](https://github.com/knpkv/npm/pull/1239) [`f396c3d`](https://github.com/knpkv/npm/commit/f396c3d95068f09b83b924b5870af7609341c170) Thanks [@konopkov](https://github.com/konopkov)! - Bind each `yield*` result to a const before passing it to a call. Behaviour is unchanged.

## 0.1.1

### Patch Changes

- [#1177](https://github.com/knpkv/npm/pull/1177) [`71b63e6`](https://github.com/knpkv/npm/commit/71b63e6dc5e865ee8f6042bbd66b45549fc05347) Thanks [@konopkov](https://github.com/konopkov)! - Replace hand-rolled `Option.match` and `Object.fromEntries(Object.entries(...))` helpers with Effect `Option` and `Record` combinators.

## 0.1.0

### Minor Changes

- [#1169](https://github.com/knpkv/npm/pull/1169) [`ae17e1d`](https://github.com/knpkv/npm/commit/ae17e1d9df71dc964857a8687b8893e9668b1036) Thanks [@konopkov](https://github.com/konopkov)! - Add a pluggable notifier: `@knpkv/notify-core` (sources, sinks, each event told once and never your own), a Jira Cloud source, a macOS banner sink, and the `knpkv-notify` CLI that wires them from a config file.
