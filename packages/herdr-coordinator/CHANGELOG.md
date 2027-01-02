# @knpkv/herdr-coordinator

## 0.5.0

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
- Updated dependencies [[`dbe1bb6`](https://github.com/knpkv/npm/commit/dbe1bb6fdbc094668157b466edc32d95ca88e425), [`5d69ec2`](https://github.com/knpkv/npm/commit/5d69ec2e320dda72047edfa69d600a5fbdd1b1c7), [`f396c3d`](https://github.com/knpkv/npm/commit/f396c3d95068f09b83b924b5870af7609341c170)]:
  - @knpkv/herdr-fleet@0.25.0
  - @knpkv/herdr-work@0.14.0

## 0.4.17

### Patch Changes

- [#1177](https://github.com/knpkv/npm/pull/1177) [`71b63e6`](https://github.com/knpkv/npm/commit/71b63e6dc5e865ee8f6042bbd66b45549fc05347) Thanks [@konopkov](https://github.com/konopkov)! - Replace hand-rolled `Option.match` and `Object.fromEntries(Object.entries(...))` helpers with Effect `Option` and `Record` combinators.

## 0.4.16

### Patch Changes

- Updated dependencies [[`f6b820d`](https://github.com/knpkv/npm/commit/f6b820d78609a228a61021e587def9476c9bf77b)]:
  - @knpkv/herdr-fleet@0.24.0
  - @knpkv/herdr-work@0.13.1

## 0.4.15

### Patch Changes

- Updated dependencies [[`8553d5a`](https://github.com/knpkv/npm/commit/8553d5a55e06eb733135f5347b4535036a9f7653), [`38c3bc2`](https://github.com/knpkv/npm/commit/38c3bc2e4c91bc411bab592f73066ddf142b9e86)]:
  - @knpkv/herdr-work@0.13.0
  - @knpkv/herdr-fleet@0.23.0

## 0.4.14

### Patch Changes

- Updated dependencies [[`9bad0f1`](https://github.com/knpkv/npm/commit/9bad0f1312266acc6f166d91a8b756199f7610ad)]:
  - @knpkv/herdr-fleet@0.22.0
  - @knpkv/herdr-work@0.12.16

## 0.4.13

### Patch Changes

- Updated dependencies [[`36501ee`](https://github.com/knpkv/npm/commit/36501ee2b18aaf1cdd2d45789b649ce15881287c)]:
  - @knpkv/herdr-fleet@0.21.0
  - @knpkv/herdr-work@0.12.15

## 0.4.12

### Patch Changes

- Updated dependencies [[`dae5d9d`](https://github.com/knpkv/npm/commit/dae5d9dc2cda82f5d54ba9ccb2d38d099b6ebfba)]:
  - @knpkv/herdr-fleet@0.20.0
  - @knpkv/herdr-work@0.12.13

## 0.4.11

### Patch Changes

- Updated dependencies [[`9182b48`](https://github.com/knpkv/npm/commit/9182b480640c95dae7d97faa4b1b8b62583dc938)]:
  - @knpkv/herdr-fleet@0.19.0
  - @knpkv/herdr-work@0.12.12

## 0.4.10

### Patch Changes

- Updated dependencies [[`82ed117`](https://github.com/knpkv/npm/commit/82ed117458771d21b61c4c5a4b66b2a9df44a64a)]:
  - @knpkv/herdr-fleet@0.18.0
  - @knpkv/herdr-work@0.12.11

## 0.4.9

### Patch Changes

- Updated dependencies [[`4c214b7`](https://github.com/knpkv/npm/commit/4c214b749c52cf37087a5b68e8e7269192def46c)]:
  - @knpkv/herdr-fleet@0.17.0
  - @knpkv/herdr-work@0.12.10

## 0.4.8

### Patch Changes

- Updated dependencies [[`3404bcf`](https://github.com/knpkv/npm/commit/3404bcfcd50821a3bf3a30f99ca4b3fb2dd11ac2), [`3404bcf`](https://github.com/knpkv/npm/commit/3404bcfcd50821a3bf3a30f99ca4b3fb2dd11ac2)]:
  - @knpkv/herdr-fleet@0.16.0
  - @knpkv/herdr-work@0.12.9

## 0.4.7

### Patch Changes

- Updated dependencies [[`4a47179`](https://github.com/knpkv/npm/commit/4a47179344419423632e32045c9e53d4dafa3bee)]:
  - @knpkv/herdr-fleet@0.15.0
  - @knpkv/herdr-work@0.12.8

## 0.4.6

### Patch Changes

- Updated dependencies [[`7603f36`](https://github.com/knpkv/npm/commit/7603f3641fb7d2658f93d4ce45d8949aeb9ecc35)]:
  - @knpkv/herdr-fleet@0.14.0
  - @knpkv/herdr-work@0.12.7

## 0.4.5

### Patch Changes

- Updated dependencies [[`311bf0f`](https://github.com/knpkv/npm/commit/311bf0fd1c5a62de3fdb9a0142debbee2098eda0)]:
  - @knpkv/herdr-fleet@0.13.0
  - @knpkv/herdr-work@0.12.6

## 0.4.4

### Patch Changes

- [#958](https://github.com/knpkv/npm/pull/958) [`fb09f42`](https://github.com/knpkv/npm/commit/fb09f424ddd8b8b7b65fc71d6361dd7e2caca418) Thanks [@konopkov](https://github.com/konopkov)! - Pin `@effect/platform-node-shared` to the same release as `effect`. `@effect/platform-node` declares it with a caret range, so a fresh install picked up a newer release that imports `Path.make`, which `effect` 4.0.0 lacks. The CLI then failed at startup with npm or pnpm.

## 0.4.3

### Patch Changes

- Updated dependencies [[`48a942e`](https://github.com/knpkv/npm/commit/48a942e637e0fd0417027b3f1fae5400df5ce50b)]:
  - @knpkv/herdr-fleet@0.12.0
  - @knpkv/herdr-work@0.12.4

## 0.4.2

### Patch Changes

- Updated dependencies [[`485fe8f`](https://github.com/knpkv/npm/commit/485fe8f4db2c273ca85181d3712609ed1661bbce)]:
  - @knpkv/herdr-fleet@0.11.0
  - @knpkv/herdr-work@0.12.3

## 0.4.1

### Patch Changes

- Updated dependencies [[`57880bb`](https://github.com/knpkv/npm/commit/57880bbfb042d60bfed8a4465260e8b47c7e25c4), [`70f28c7`](https://github.com/knpkv/npm/commit/70f28c782bc8621513b9255e245533a7baa5d710)]:
  - @knpkv/herdr-work@0.12.0

## 0.4.0

### Minor Changes

- [#788](https://github.com/knpkv/npm/pull/788) [`138d1e6`](https://github.com/knpkv/npm/commit/138d1e6b9aaab4f4e50965a113f87c202c113d1a) Thanks [@konopkov](https://github.com/konopkov)! - Carry the delegate `newWork` goal through linked Sol escalation commands, so an escalated new-work job keeps the goal its approval covered.

### Patch Changes

- Updated dependencies [[`3ba4e78`](https://github.com/knpkv/npm/commit/3ba4e78663b026f101f929ef41294a48b6bafc5a), [`bd86c66`](https://github.com/knpkv/npm/commit/bd86c6696678b8c5469727d646096381406f1179), [`5013de5`](https://github.com/knpkv/npm/commit/5013de5bee7f341bc11d86ef3194eb8a37912777), [`8017b49`](https://github.com/knpkv/npm/commit/8017b490395ea15e3949b946ebe8f5313b5d165b)]:
  - @knpkv/herdr-fleet@0.10.0
  - @knpkv/herdr-work@0.11.0

## 0.3.9

### Patch Changes

- Updated dependencies [[`e7b8f1a`](https://github.com/knpkv/npm/commit/e7b8f1ab3d85fa47821246c4d034247150ab43ce), [`c951532`](https://github.com/knpkv/npm/commit/c951532eef3faa2d756339060be2ce774f904c03), [`6fddeab`](https://github.com/knpkv/npm/commit/6fddeab63340c81223691a3a1e96f53e2dbabcd1)]:
  - @knpkv/herdr-work@0.10.0

## 0.3.8

### Patch Changes

- Updated dependencies [[`586f75d`](https://github.com/knpkv/npm/commit/586f75d4b65e6d3c3b3f41f35d1b1a34facdb133)]:
  - @knpkv/herdr-fleet@0.9.0
  - @knpkv/herdr-work@0.9.4

## 0.3.7

### Patch Changes

- [#619](https://github.com/knpkv/npm/pull/619) [`addf81d`](https://github.com/knpkv/npm/commit/addf81ddd5956692b571b5ecfc8ec2f3b3413aa2) Thanks [@konopkov](https://github.com/konopkov)! - `pullRequestEvidenceLayer` no longer lists `Clock` among its requirements. Effect's clock is a default reference, so the declared requirement could never be satisfied at the type level, and callers had to silence the diagnostic.
- Updated dependencies [[`da04e85`](https://github.com/knpkv/npm/commit/da04e85df105627acbfcc017ee0f15e6f4d6f20d)]:
  - @knpkv/herdr-fleet@0.8.0
  - @knpkv/herdr-work@0.9.1

## 0.3.6

### Patch Changes

- Updated dependencies [[`0d6cc4d`](https://github.com/knpkv/npm/commit/0d6cc4df23eca64c5d29725bf50899776cc52435)]:
  - @knpkv/herdr-work@0.9.0

## 0.3.5

### Patch Changes

- Updated dependencies [[`69eb086`](https://github.com/knpkv/npm/commit/69eb08644a3b9e39ba97fd0205a985e5e7208a26), [`bfba87c`](https://github.com/knpkv/npm/commit/bfba87c566ca21d267c0626da60b431757dc5e32)]:
  - @knpkv/herdr-fleet@0.7.0
  - @knpkv/herdr-work@0.8.1

## 0.3.4

### Patch Changes

- Updated dependencies [[`f8e842e`](https://github.com/knpkv/npm/commit/f8e842e901986b50edf55f98fa3591b742a7904e), [`30849c5`](https://github.com/knpkv/npm/commit/30849c598fdf6776a3a4a2c4061d276e843eaa8e)]:
  - @knpkv/herdr-work@0.8.0

## 0.3.3

### Patch Changes

- Updated dependencies [[`b791563`](https://github.com/knpkv/npm/commit/b791563a328c0118c2716bda59294f7c606225c8), [`d266e4c`](https://github.com/knpkv/npm/commit/d266e4cccb601e0d8006ce50e48743b8f347f21e)]:
  - @knpkv/herdr-fleet@0.6.1
  - @knpkv/herdr-work@0.7.0

## 0.3.2

### Patch Changes

- Updated dependencies [[`38c8af6`](https://github.com/knpkv/npm/commit/38c8af6a0094a1ebb5c6e673c74dc40c5733283f), [`18d5c8b`](https://github.com/knpkv/npm/commit/18d5c8b1bead309094021b0b54fb9d49b83fc50a), [`c037ee6`](https://github.com/knpkv/npm/commit/c037ee6bffca3178d82c5d29a3f203de26db146e), [`b0b385c`](https://github.com/knpkv/npm/commit/b0b385cbfa570e19dd4fa81cd553d3aaf957361f), [`8d051cb`](https://github.com/knpkv/npm/commit/8d051cb05a9b22d59d348346e1f45897fec187b3), [`bf3eb59`](https://github.com/knpkv/npm/commit/bf3eb599a06c5e6c2e7228ce4aaebd9d27f50ee9), [`aac9574`](https://github.com/knpkv/npm/commit/aac9574b6614cdf1f2be74d641c9a191b7e8c903)]:
  - @knpkv/herdr-fleet@0.6.0
  - @knpkv/herdr-work@0.6.0

## 0.3.1

### Patch Changes

- [#463](https://github.com/knpkv/npm/pull/463) [`2df424b`](https://github.com/knpkv/npm/commit/2df424b8e9c2b33dbb59a34954d84b2ff8903b1e) Thanks [@konopkov](https://github.com/konopkov)! - Every `node:sqlite` Herdr store now opens its database through the new `@knpkv/herdr-fleet/sqlite` opener. An existing group/other-writable state directory or database is now refused at startup and left unchanged; previously the approval store quietly restricted it before Work could refuse it, and `jobs.sqlite` was never checked. `WorkStore.open` now restricts an existing state directory to `0700`, as the other stores already did. The coordinator's orchestrator database reuses the shared path checks with no behaviour change.
- Updated dependencies [[`2df424b`](https://github.com/knpkv/npm/commit/2df424b8e9c2b33dbb59a34954d84b2ff8903b1e)]:
  - @knpkv/herdr-fleet@0.5.0
  - @knpkv/herdr-work@0.5.1

## 0.3.0

### Minor Changes

- [#417](https://github.com/knpkv/npm/pull/417) [`d436f2a`](https://github.com/knpkv/npm/commit/d436f2a58430254a8f37b271b25de1830ea15e5b) Thanks [@konopkov](https://github.com/konopkov)! - Add live durable orchestration events, exact-head PR evidence, executable route lookup, atomic Sol-to-Work lineage binding, and an atomic replay-safe worker-start binding that persists the worker identity and Connect target under lane revision authority. Keep completed goals out of Connect association and keep a LAN Work pairing code usable when session-token issuance fails before its atomic consume.

- [#452](https://github.com/knpkv/npm/pull/452) [`755eafa`](https://github.com/knpkv/npm/commit/755eafab8c0bc3e82b00e2dd27c68d669a1de87e) Thanks [@konopkov](https://github.com/konopkov)! - Upgrade to Effect 4.0.0 stable. `effect` and every `@effect/*` dependency or peer dependency now require `4.0.0`; imports move from the removed `effect/unstable/*` paths to `effect/*`.

- [#446](https://github.com/knpkv/npm/pull/446) [`9f0be07`](https://github.com/knpkv/npm/commit/9f0be0719005ffd72466345bb8db27a98197451e) Thanks [@konopkov](https://github.com/konopkov)! - Recover an existing unlinked canonical Work goal through a read-only recovery context and preflight, then an approved, history-guarded recovery that links it to an exact worker without rewriting its original checkpoint. Accept the exact legacy worktree repository representation, add prospective PR admission preflight, and expose the recovery and admission routes through fleetctl and the approvals HTTP API. Add typed work.admit, work.recover and work.reconcile Fleet operations, which a host accepts at submission only when its composed Work adapter declares them in `HostOperations.workJobKinds`, and bot-review and formal-review evidence in pull-request evidence.

- [#420](https://github.com/knpkv/npm/pull/420) [`3af6bb0`](https://github.com/knpkv/npm/commit/3af6bb0f49806fa651d27aa33db0377fd82f46bb) Thanks [@konopkov](https://github.com/konopkov)! - Harden every durable execution read against command, route, activity-key, linked-parent, orphan-replica, and running-worker binding mismatches before restoring Work authority.

  Add exact-worker recovery replay, queued delivery failure, accepted Work revision and bounded context handoffs, a required `transition_summary` delegate mode, and a typed failed-Luna Sol escalation reference for durable hostd adapters. Preserve valid subset lineages during v1 migration, reject duplicate dispatch replicas and unsupported or malformed persisted handoff versions, validate the complete persisted worker binding, its immutable lane/checkpoint companions, matching handoff goal, exact routed-metadata discriminator, linked terminally failed Luna parent, complete coordinator lifecycle, and a lane head at least as new as the activated binding before restoring revision authority, and validate current v2 dispatch and metadata replicas against the same handoff before readback. Current lane readback also preserves the binding goal, requires an exact immutable operation-ledger replica, and requires the complete claim to remain exact at the binding revision. Reject partial coordinator schemas before either v1 or v2 handoff readback, keep SQL Work DDL inside the fail-closed migration transaction, scope legacy companion reads to the migrated dispatch closure, require every routed Sol dispatch to retain a Work link, validate every modern metadata row against its exact dispatch command, activity key, route discriminator, and Work-link form, reject routed metadata without its dispatch, and require every modern routed dispatch to retain exactly one metadata row. Reject malformed or non-null Luna Work links without charging valid Luna-only history to the Work ledger bound, enforce migrated decision capacity after every legacy upgrade path, and expose stale Sol acceptance as `OrchestratorWorkRevisionConflictError` without a partial dispatch. Routed submissions and durable readback bind `consult` to Luna medium, `transition_summary` to Luna low, and `review` or `work` to Sol high, rejecting persisted command/route mismatches before restoring Work authority. Sol escalation accepts only explicit channel-free `review` and `work` agent-delegate commands. Fleet requires exact persisted-worker replay before recovery can report a terminal result and accepts relationship-free coordinator roots only for consultation and transition summaries.

### Patch Changes

- Updated dependencies [[`c2da700`](https://github.com/knpkv/npm/commit/c2da70083bc4f8e82f9c6bd3dc2541e131585a5c), [`c85331a`](https://github.com/knpkv/npm/commit/c85331a01e77941fc0ac3fd952ddf2e471e38277), [`d436f2a`](https://github.com/knpkv/npm/commit/d436f2a58430254a8f37b271b25de1830ea15e5b), [`755eafa`](https://github.com/knpkv/npm/commit/755eafab8c0bc3e82b00e2dd27c68d669a1de87e), [`9f0be07`](https://github.com/knpkv/npm/commit/9f0be0719005ffd72466345bb8db27a98197451e), [`7b8fddb`](https://github.com/knpkv/npm/commit/7b8fddbabe360b01b2f09d1cc223f04463053949), [`9895206`](https://github.com/knpkv/npm/commit/9895206c410f78370a5bd939a33a5fbb9d0b4b65), [`3af6bb0`](https://github.com/knpkv/npm/commit/3af6bb0f49806fa651d27aa33db0377fd82f46bb), [`2cb8964`](https://github.com/knpkv/npm/commit/2cb8964f9427e938c9aa75a3d401908884482d38), [`bd51a53`](https://github.com/knpkv/npm/commit/bd51a5316452fd24dd6352399bf11a764c3ca401), [`742e9b5`](https://github.com/knpkv/npm/commit/742e9b51e9b7d7d32639744cfd433de164135069)]:
  - @knpkv/herdr-work@0.5.0
  - @knpkv/herdr-fleet@0.4.0

## 0.2.1

### Patch Changes

- Updated dependencies [[`beed20b`](https://github.com/knpkv/npm/commit/beed20b1255616223d74e244065b560c7407eec2), [`43f1174`](https://github.com/knpkv/npm/commit/43f1174633ebba9d6244156fffa23514c89b4c74), [`be9feff`](https://github.com/knpkv/npm/commit/be9feff762ab43b39c887b39815a2959714d7364)]:
  - @knpkv/herdr-fleet@0.3.0

## 0.2.0

### Minor Changes

- [#384](https://github.com/knpkv/npm/pull/384) [`ac866e9`](https://github.com/knpkv/npm/commit/ac866e98e1b69f22f63618f9189482a34171edd0) Thanks [@konopkov](https://github.com/konopkov)! - Publish the Herdr fleet protocol, Tailscale adapter, Connect terminal, coordinator chat, durable Work board, and shared approval host runtime as reusable packages.

### Patch Changes

- Updated dependencies [[`ac866e9`](https://github.com/knpkv/npm/commit/ac866e98e1b69f22f63618f9189482a34171edd0)]:
  - @knpkv/herdr-fleet@0.2.0
