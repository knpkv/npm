# @knpkv/codecommit

## 0.19.0

### Minor Changes

- [#1228](https://github.com/knpkv/npm/pull/1228) [`e128512`](https://github.com/knpkv/npm/commit/e128512230ac44dfc029f1b065f9ea2bc8c69797) Thanks [@konopkov](https://github.com/konopkov)! - Keep the create-PR dialog's branch list and template scan as one value each, either loading or loaded, with no change to what the dialog shows. Adds the `tui/create-pr-loads` module the dialog uses for them.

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

- [#1229](https://github.com/knpkv/npm/pull/1229) [`4978ef6`](https://github.com/knpkv/npm/commit/4978ef6669003103e29b41f01b8ca4e6684eee91) Thanks [@konopkov](https://github.com/konopkov)! - Fix the create-PR dialog listing the previous repository's branches after another repository is picked. The dialog now shows its loading row until the new repository's branches arrive, and a failed read lists no branches, so a branch from the wrong repository can no longer be chosen.

- [#1235](https://github.com/knpkv/npm/pull/1235) [`a509b2c`](https://github.com/knpkv/npm/commit/a509b2c07dd58241231846c62f5210dd8fd08ec9) Thanks [@konopkov](https://github.com/konopkov)! - Write `flatMap` callbacks that only drop elements as `filter`, or `map` then `filter`. Behaviour is unchanged.

- [#1232](https://github.com/knpkv/npm/pull/1232) [`5d69ec2`](https://github.com/knpkv/npm/commit/5d69ec2e320dda72047edfa69d600a5fbdd1b1c7) Thanks [@konopkov](https://github.com/konopkov)! - Name every case of a closed union in each switch instead of absorbing the rest in a default. Behaviour is unchanged.

- [#1239](https://github.com/knpkv/npm/pull/1239) [`f396c3d`](https://github.com/knpkv/npm/commit/f396c3d95068f09b83b924b5870af7609341c170) Thanks [@konopkov](https://github.com/konopkov)! - Bind each `yield*` result to a const before passing it to a call. Behaviour is unchanged.
- Updated dependencies [[`3a89986`](https://github.com/knpkv/npm/commit/3a8998642675771b7e4887e85a633d9d206309c3), [`33e4a97`](https://github.com/knpkv/npm/commit/33e4a979e6daedbfb814356ee995d1d6758b67c4), [`e84210b`](https://github.com/knpkv/npm/commit/e84210b073419d9485be3ef5622ab76a4f4e8cdb), [`024d12a`](https://github.com/knpkv/npm/commit/024d12aa5a1982cc3476160e8f71e5ef6394882b), [`dbe1bb6`](https://github.com/knpkv/npm/commit/dbe1bb6fdbc094668157b466edc32d95ca88e425), [`5d69ec2`](https://github.com/knpkv/npm/commit/5d69ec2e320dda72047edfa69d600a5fbdd1b1c7), [`f396c3d`](https://github.com/knpkv/npm/commit/f396c3d95068f09b83b924b5870af7609341c170)]:
  - @knpkv/codecommit-core@0.32.0
  - @knpkv/codecommit-web@0.42.0
  - @knpkv/agent-skills@0.4.0
  - @knpkv/ai-codex@0.6.0
  - @knpkv/bounded-io@0.4.0
  - @knpkv/browser-pairing@0.9.0

## 0.18.13

### Patch Changes

- [#1194](https://github.com/knpkv/npm/pull/1194) [`b5f2b53`](https://github.com/knpkv/npm/commit/b5f2b53a7ca5bf86f68038a228543059f7f2d0d2) Thanks [@konopkov](https://github.com/konopkov)! - Copying a pull request link now works on Linux, on Wayland-only desktops and on Windows, from both the TUI and the web server. `wl-copy` and `xclip` exit at once and leave a background process serving the clipboard. Both apps reported a successful copy, then stopped that process along with the helper, so the clipboard stayed empty. The web server also knew only `pbcopy` and `xclip`, and treated a helper that started but failed as a successful copy. codecommit-core now exports `Clipboard.copyText` and `Clipboard.copyTextWith`, which the TUI and the web server both use. They try `pbcopy`, `wl-copy`, `xclip` and `clip.exe` in turn, keep the serving process of the helper that succeeds, and stop a helper that hangs after two seconds. They fail with `ClipboardUnavailableError` only when no helper copied the text, and the error gives each helper's cause.
- Updated dependencies [[`71b63e6`](https://github.com/knpkv/npm/commit/71b63e6dc5e865ee8f6042bbd66b45549fc05347), [`c3dc447`](https://github.com/knpkv/npm/commit/c3dc4479793c75b80fa61841f0014feee5c2bdda), [`f7c4b72`](https://github.com/knpkv/npm/commit/f7c4b72a3b2ef3f43d9b4554cad13af42d5230a9), [`4008c6d`](https://github.com/knpkv/npm/commit/4008c6db339c467c6ef43a286bbd5489b366c649), [`5b19715`](https://github.com/knpkv/npm/commit/5b19715ffaf5df861facc237705a7a41a82c7dbc), [`7130d1f`](https://github.com/knpkv/npm/commit/7130d1fccd6de3c1ee0db6b6dc2b5622d58c72d7), [`b5f2b53`](https://github.com/knpkv/npm/commit/b5f2b53a7ca5bf86f68038a228543059f7f2d0d2), [`5938fda`](https://github.com/knpkv/npm/commit/5938fda99c54d6abdaa406a96e77de49932ae615), [`5a8e11e`](https://github.com/knpkv/npm/commit/5a8e11eb5678fae545b66fe003f2e3fee4208ade), [`06c28ce`](https://github.com/knpkv/npm/commit/06c28ce365a79e164c88e5bec7f877a74a04cf97), [`3bfa3ec`](https://github.com/knpkv/npm/commit/3bfa3ec9900af8987cfc81cc29036baea2bbde95), [`a40a2cc`](https://github.com/knpkv/npm/commit/a40a2ccbce9edee92b9b938746e110c7c944a3e5), [`f16f8e6`](https://github.com/knpkv/npm/commit/f16f8e6adc37f61d2ee89b7eac7ce9b0b49c28b0), [`c02211f`](https://github.com/knpkv/npm/commit/c02211fd6ba55bfadd7bbbf821388e6770b74236), [`0775188`](https://github.com/knpkv/npm/commit/0775188ec8262cd92f8a755802d85cdcef732294), [`e8898bf`](https://github.com/knpkv/npm/commit/e8898bf27cd780af64124fe752106baaf4abe3bc), [`77932a2`](https://github.com/knpkv/npm/commit/77932a213ae3a62315d4939d6df88655047cc077)]:
  - @knpkv/ai-codex@0.5.5
  - @knpkv/codecommit-core@0.31.0
  - @knpkv/codecommit-web@0.41.0

## 0.18.12

### Patch Changes

- [#1164](https://github.com/knpkv/npm/pull/1164) [`224d82b`](https://github.com/knpkv/npm/commit/224d82b604b72c008d331098eaabadc1075695e4) Thanks [@konopkov](https://github.com/konopkov)! - Patch the react-router and ws advisories: react-router 8.5.1 and ws 8.23.0. typescript-eslint 8.74 now flags a schema used only as a type, so those schemas are exported.

- [#1151](https://github.com/knpkv/npm/pull/1151) [`c3c1278`](https://github.com/knpkv/npm/commit/c3c1278aeaebc6bff7fcb44dc2863eadb7fb619e) Thanks [@konopkov](https://github.com/konopkov)! - Build permission prompts and published review results as real Schema class instances instead of plain objects, and drop Effect suppressions the language service no longer needs.
- Updated dependencies [[`50425b5`](https://github.com/knpkv/npm/commit/50425b54c8e16a3765b5388c6da7d1ee4747c09c), [`224d82b`](https://github.com/knpkv/npm/commit/224d82b604b72c008d331098eaabadc1075695e4), [`c3c1278`](https://github.com/knpkv/npm/commit/c3c1278aeaebc6bff7fcb44dc2863eadb7fb619e)]:
  - @knpkv/codecommit-core@0.30.0
  - @knpkv/codecommit-web@0.40.2

## 0.18.11

### Patch Changes

- Updated dependencies [[`0d60032`](https://github.com/knpkv/npm/commit/0d60032bdda09409bf752f56184626a85ced7d7f)]:
  - @knpkv/codecommit-web@0.40.0

## 0.18.10

### Patch Changes

- [#1041](https://github.com/knpkv/npm/pull/1041) [`6e6d029`](https://github.com/knpkv/npm/commit/6e6d029fd0979aca90815ab4a0a6d8bed5967887) Thanks [@konopkov](https://github.com/konopkov)! - READMEs open with "Run it on its own": the `npx` command, its port, and what it runs without. Packages with no executable say where they run instead. CodeCommit web no longer claims it needs Bun; only the terminal UI does.
- Updated dependencies [[`6e6d029`](https://github.com/knpkv/npm/commit/6e6d029fd0979aca90815ab4a0a6d8bed5967887)]:
  - @knpkv/codecommit-web@0.39.2

## 0.18.9

### Patch Changes

- Updated dependencies [[`7015e2c`](https://github.com/knpkv/npm/commit/7015e2cd1315f80a6198e62c0344bb41cb3d68dd)]:
  - @knpkv/codecommit-core@0.29.0
  - @knpkv/codecommit-web@0.39.0

## 0.18.8

### Patch Changes

- Updated dependencies [[`f878a60`](https://github.com/knpkv/npm/commit/f878a60b1c00f5eda9db72488f749b5b322a6b03)]:
  - @knpkv/codecommit-web@0.38.0

## 0.18.7

### Patch Changes

- Updated dependencies [[`4d52f15`](https://github.com/knpkv/npm/commit/4d52f15a716010ed25841fd830b284a9f4e63a9d)]:
  - @knpkv/codecommit-core@0.28.0
  - @knpkv/codecommit-web@0.37.1

## 0.18.6

### Patch Changes

- Updated dependencies [[`d43f9c6`](https://github.com/knpkv/npm/commit/d43f9c6e3fb37b8569e73827f9d370a6d3368e12)]:
  - @knpkv/codecommit-web@0.37.0

## 0.18.5

### Patch Changes

- Updated dependencies [[`a4d13af`](https://github.com/knpkv/npm/commit/a4d13af29b77e1b6b6752715799c219fd91070b2), [`a4d13af`](https://github.com/knpkv/npm/commit/a4d13af29b77e1b6b6752715799c219fd91070b2)]:
  - @knpkv/codecommit-core@0.27.0
  - @knpkv/codecommit-web@0.36.0

## 0.18.4

### Patch Changes

- [#958](https://github.com/knpkv/npm/pull/958) [`fb09f42`](https://github.com/knpkv/npm/commit/fb09f424ddd8b8b7b65fc71d6361dd7e2caca418) Thanks [@konopkov](https://github.com/konopkov)! - Pin `@effect/platform-node-shared` to the same release as `effect`. `@effect/platform-node` declares it with a caret range, so a fresh install picked up a newer release that imports `Path.make`, which `effect` 4.0.0 lacks. The CLI then failed at startup with npm or pnpm.
- Updated dependencies [[`fb09f42`](https://github.com/knpkv/npm/commit/fb09f424ddd8b8b7b65fc71d6361dd7e2caca418)]:
  - @knpkv/agent-skills@0.3.6
  - @knpkv/codecommit-web@0.35.3

## 0.18.3

### Patch Changes

- Updated dependencies [[`5db8146`](https://github.com/knpkv/npm/commit/5db8146fa812d17d2c2c630cde641be5d654bdac)]:
  - @knpkv/browser-pairing@0.8.0
  - @knpkv/codecommit-web@0.35.1

## 0.18.2

### Patch Changes

- Updated dependencies [[`929ef05`](https://github.com/knpkv/npm/commit/929ef055945cffcdb9d78fc2708ee1871c1126e3), [`929ef05`](https://github.com/knpkv/npm/commit/929ef055945cffcdb9d78fc2708ee1871c1126e3)]:
  - @knpkv/codecommit-web@0.35.0
  - @knpkv/browser-pairing@0.7.0

## 0.18.1

### Patch Changes

- Updated dependencies [[`d9b889e`](https://github.com/knpkv/npm/commit/d9b889e13690c701f94448d831efbc0ae875624f)]:
  - @knpkv/browser-pairing@0.6.0
  - @knpkv/codecommit-web@0.34.1

## 0.18.0

### Minor Changes

- [#837](https://github.com/knpkv/npm/pull/837) [`a8e6ea2`](https://github.com/knpkv/npm/commit/a8e6ea23653950ac8d1c9b6e6bca337506f4972f) Thanks [@konopkov](https://github.com/konopkov)! - A running server hands out fresh sign-in links to its owner. `codecommit web` reuses it: it opens a fresh sign-in link instead of starting a second server, and `codecommit web login` prints one. When the port is taken and nothing answers through the control file, `codecommit web` says so and exits instead of moving to the next port. If the server cannot write its control file it warns at startup and keeps running.

### Patch Changes

- Updated dependencies [[`a8e6ea2`](https://github.com/knpkv/npm/commit/a8e6ea23653950ac8d1c9b6e6bca337506f4972f)]:
  - @knpkv/codecommit-web@0.34.0

## 0.17.7

### Patch Changes

- Updated dependencies [[`a530ddf`](https://github.com/knpkv/npm/commit/a530ddffe40953328aa6e216d42e66a836ffd681)]:
  - @knpkv/codecommit-core@0.26.0
  - @knpkv/codecommit-web@0.33.0

## 0.17.6

### Patch Changes

- Updated dependencies [[`c7fa96b`](https://github.com/knpkv/npm/commit/c7fa96be781457406e8de323bffdd9e137e66127), [`2dc1b33`](https://github.com/knpkv/npm/commit/2dc1b33cf3c27ee2cc61e5476a6665e574a46792), [`6e6cc5a`](https://github.com/knpkv/npm/commit/6e6cc5a4802807054bed4a82cf16755053bad7fb), [`9b7fd55`](https://github.com/knpkv/npm/commit/9b7fd55a4bdbd0d986836798c885521a83c72bee)]:
  - @knpkv/bounded-io@0.3.0
  - @knpkv/browser-pairing@0.5.1
  - @knpkv/codecommit-web@0.32.0
  - @knpkv/ai-codex@0.5.4

## 0.17.5

### Patch Changes

- Updated dependencies [[`622666e`](https://github.com/knpkv/npm/commit/622666e01015ce49eb960f3f761ab1653614c74a)]:
  - @knpkv/codecommit-web@0.31.0

## 0.17.4

### Patch Changes

- [#801](https://github.com/knpkv/npm/pull/801) [`5373375`](https://github.com/knpkv/npm/commit/53733753079c8b439f1574ceb23cafc9718aba57) Thanks [@konopkov](https://github.com/konopkov)! - Add shared browser-launch policy, an injectable opener, and scoped open-or-serve orchestration. Reuse the shared opener for the web command without exposing sign-in URLs in launch warnings.
- Updated dependencies [[`5373375`](https://github.com/knpkv/npm/commit/53733753079c8b439f1574ceb23cafc9718aba57)]:
  - @knpkv/browser-pairing@0.5.0
  - @knpkv/codecommit-web@0.30.3

## 0.17.3

### Patch Changes

- Updated dependencies [[`7267362`](https://github.com/knpkv/npm/commit/72673622a770d5b40c695fe13b36a82f80e78cf4)]:
  - @knpkv/codecommit-web@0.30.0

## 0.17.2

### Patch Changes

- [#640](https://github.com/knpkv/npm/pull/640) [`c09fc0f`](https://github.com/knpkv/npm/commit/c09fc0f2e807546f5910a4e9240a7ce848d3e442) Thanks [@konopkov](https://github.com/konopkov)! - Relay in CodeCommit web can read a pull request's changed files at its current revision (`get_pull_request_diff`) and post a comment on one line (`post_line_comment`). A line comment is pinned to the revision it was written against: it is refused if the pull request has moved on, or if the line is outside the changes. The person confirms the exact file, side, line, revision and text first.
- Updated dependencies [[`c09fc0f`](https://github.com/knpkv/npm/commit/c09fc0f2e807546f5910a4e9240a7ce848d3e442), [`c09fc0f`](https://github.com/knpkv/npm/commit/c09fc0f2e807546f5910a4e9240a7ce848d3e442), [`c09fc0f`](https://github.com/knpkv/npm/commit/c09fc0f2e807546f5910a4e9240a7ce848d3e442), [`c09fc0f`](https://github.com/knpkv/npm/commit/c09fc0f2e807546f5910a4e9240a7ce848d3e442), [`c09fc0f`](https://github.com/knpkv/npm/commit/c09fc0f2e807546f5910a4e9240a7ce848d3e442), [`c09fc0f`](https://github.com/knpkv/npm/commit/c09fc0f2e807546f5910a4e9240a7ce848d3e442), [`d8fcb1a`](https://github.com/knpkv/npm/commit/d8fcb1a3ab52db1e93464fda034737dca1272fa2)]:
  - @knpkv/codecommit-core@0.25.0
  - @knpkv/codecommit-web@0.29.0

## 0.17.1

### Patch Changes

- Updated dependencies [[`faddacc`](https://github.com/knpkv/npm/commit/faddacc829272ec3b580af00ee6e581294be76e7), [`e2f406b`](https://github.com/knpkv/npm/commit/e2f406bc0e3941cc4d349aba844ec04822e82585), [`fcbd310`](https://github.com/knpkv/npm/commit/fcbd310bc0de959847246d1d7b3b93fa944c6cd3), [`28e5c8c`](https://github.com/knpkv/npm/commit/28e5c8ca02373f7b6cdcc9af4a25380e97ddb8fe), [`3be1bf6`](https://github.com/knpkv/npm/commit/3be1bf63e9b6e933ba38063ebd23e6e84e0c4d22), [`6016906`](https://github.com/knpkv/npm/commit/60169060a04688084c7e47ebec4b28d538be9811), [`ab6b732`](https://github.com/knpkv/npm/commit/ab6b7329bcc49337a658abaaf708fba2ce9ced44)]:
  - @knpkv/codecommit-core@0.24.0
  - @knpkv/codecommit-web@0.28.0

## 0.17.0

### Minor Changes

- [#610](https://github.com/knpkv/npm/pull/610) [`bbdbb13`](https://github.com/knpkv/npm/commit/bbdbb130868ddd3593e7bc5d547b470baa21ae3c) Thanks [@konopkov](https://github.com/konopkov)! - `codecommit web --no-open` prints the sign-in link without opening a browser. It also skips the browser when `BROWSER=none`, when `CI` is set, or when stdout is not a terminal, and says why. Test harnesses and scripts no longer open tabs in the user's browser.

### Patch Changes

- Updated dependencies [[`000d102`](https://github.com/knpkv/npm/commit/000d1022ea889bed988ec5c93754c2606c501e26), [`26d9de9`](https://github.com/knpkv/npm/commit/26d9de9c64b78da62ab462856cbd09e9137eb40f)]:
  - @knpkv/codecommit-core@0.23.1
  - @knpkv/codecommit-web@0.27.0

## 0.16.3

### Patch Changes

- Updated dependencies [[`2bc7cfa`](https://github.com/knpkv/npm/commit/2bc7cfa8678e43920eda987d2049d97f7a4ba58f), [`2f2925b`](https://github.com/knpkv/npm/commit/2f2925b42d04686ca9da52c056f6d9a177548e05), [`87c1f1b`](https://github.com/knpkv/npm/commit/87c1f1baae40c0e4351de976a6446c8c194e72df), [`4ff1f03`](https://github.com/knpkv/npm/commit/4ff1f0386648e41cfee2d0198c7c30c312c60539), [`0f93f9a`](https://github.com/knpkv/npm/commit/0f93f9a6310af21bade9563dcf45f8961436f0c0), [`dd7a33a`](https://github.com/knpkv/npm/commit/dd7a33a7377370f381ba67d4eb4f9e2bb4961597), [`c33ead7`](https://github.com/knpkv/npm/commit/c33ead79cfcbcdb16bbb468229e5a35454e05998)]:
  - @knpkv/codecommit-core@0.23.0
  - @knpkv/codecommit-web@0.26.2

## 0.16.2

### Patch Changes

- Updated dependencies [[`4ecc3c2`](https://github.com/knpkv/npm/commit/4ecc3c249223f4999e6c7aa868cfa044267412f7), [`d73f798`](https://github.com/knpkv/npm/commit/d73f7988432fbecedde47885f610908d4c405a35)]:
  - @knpkv/codecommit-web@0.26.0

## 0.16.1

### Patch Changes

- [#587](https://github.com/knpkv/npm/pull/587) [`d6fb196`](https://github.com/knpkv/npm/commit/d6fb196aaaac44e83450474b345038879f88185a) Thanks [@konopkov](https://github.com/konopkov)! - Installing codecommit no longer downloads the web client's build tooling and browser libraries: the client ships prebuilt, so vite, tailwind, react-dom and the rest are devDependencies of codecommit-web, and codecommit drops an unused tslib.

- [#581](https://github.com/knpkv/npm/pull/581) [`c22e8ae`](https://github.com/knpkv/npm/commit/c22e8ae0c55a50e9c1edbd46a1cd18108f62e4fa) Thanks [@konopkov](https://github.com/konopkov)! - Mark existing silent fallbacks (failures turned into success without a log) with a follow-up lint suppression. No behaviour change.
- Updated dependencies [[`0938903`](https://github.com/knpkv/npm/commit/0938903a17b6d2bdf13b96947471a1d49f10b42f), [`d6fb196`](https://github.com/knpkv/npm/commit/d6fb196aaaac44e83450474b345038879f88185a), [`c22e8ae`](https://github.com/knpkv/npm/commit/c22e8ae0c55a50e9c1edbd46a1cd18108f62e4fa)]:
  - @knpkv/codecommit-core@0.22.0
  - @knpkv/codecommit-web@0.25.0
  - @knpkv/ai-codex@0.5.2

## 0.16.0

### Minor Changes

- [#569](https://github.com/knpkv/npm/pull/569) [`5509cb8`](https://github.com/knpkv/npm/commit/5509cb87f90641d14211e2d993443e3cfcf40784) Thanks [@konopkov](https://github.com/konopkov)! - Approval and health now read honestly on real queues.

  - `approvalOf` gains `NotRequired`, labelled "No approval required" (`approvalNotRequiredLabel`): CodeCommit evaluates a pull request with no approval rules as approved, though nobody signed off. "Approved" now appears only when rules exist and are satisfied. The CLI flags, TUI badge, web row, detail page and health score all show it. Status filters and counts treat it as neither approved nor pending.
  - No "Approval granted" or "revoked" notification is sent for a pull request without rules. An identical pull-request notification that is still unread is not added again, so a restart no longer re-announces it.
  - The cache records whether a pull request's approval baseline is known (migration 0024). A sign-off or withdrawal made while approval evaluation was failing is announced once evaluation recovers. A pull request first seen while evaluation fails holds only a placeholder, so its recovery is not announced.
  - The health score uses a saturating curve: a base of 8, minus up to 6 for idleness and up to 2 for age, plus up to 1.5 for comments (3 counted), 2 for an approval and 1 for "No approval required". Long-idle pull requests are now ranked instead of all reading 0.0, and fresh ones stay green. A pull request CodeCommit gave no dates for scores Unknown ("Health —") and sorts last; comments that haven't loaded make the score a lower bound.

### Patch Changes

- [#570](https://github.com/knpkv/npm/pull/570) [`c45b069`](https://github.com/knpkv/npm/commit/c45b069af37c78464332907fcb5cbe5903abf8a9) Thanks [@konopkov](https://github.com/konopkov)! - Executables linked from the repository (`pnpm link --global`, or `node dist/...`) run under plain Node: workspace packages resolve to their build output instead of TypeScript sources. Published `@knpkv/codecommit-core` now serves its `Domain.js`, `CacheService.js` and `SandboxService.js` subpaths; the last two resolved to files that do not exist before.
- Updated dependencies [[`5509cb8`](https://github.com/knpkv/npm/commit/5509cb87f90641d14211e2d993443e3cfcf40784), [`0a0182c`](https://github.com/knpkv/npm/commit/0a0182c18f237ab420d17d0339f0969d9356c63a), [`655f010`](https://github.com/knpkv/npm/commit/655f010c2bb14b4118d81c60025ac64006b73f1c), [`442b11d`](https://github.com/knpkv/npm/commit/442b11db369a5af5e85d4d91d00c334d46f8103d), [`281ce63`](https://github.com/knpkv/npm/commit/281ce63fec174b26c0c306b58ca4c473e83f9cc8), [`c45b069`](https://github.com/knpkv/npm/commit/c45b069af37c78464332907fcb5cbe5903abf8a9)]:
  - @knpkv/codecommit-core@0.21.0
  - @knpkv/codecommit-web@0.24.0

## 0.15.0

### Minor Changes

- [#525](https://github.com/knpkv/npm/pull/525) [`fd9d510`](https://github.com/knpkv/npm/commit/fd9d5103e3558561274b16c258023bee73b4b233) Thanks [@konopkov](https://github.com/konopkov)! - A pull request whose approval rules fail to evaluate is now listed with its approval unknown, instead of being dropped (never cached before) or shown with a stale cached approval.

  - `Domain` adds `ApprovalUnknownReason` (`NotPermitted`, `Throttled`, `ProviderFailed`), `PullRequest.approvalUnknown`, `approvalOf(pr)` (Approved, Pending or Unknown; Unknown wins), and the shared copy `approvalUnknownLabel` and `approvalUnknownReasonText`.
  - The cache persists the reason and keeps the last known approval and rules until an evaluation succeeds. Health stats no longer count an unknown approval as approved.
  - `AwsClient.getPullRequestRefresh` and `PullRequestRefreshItem` are removed: `getPullRequests` lists every pull request, with `approvalUnknown` set where evaluation failed. A single-PR refresh now also writes the evaluated approval.
  - The CLI list, TUI badges and health score show "Approval unknown"; an unknown approval is neither approved nor pending. The TUI status filter gains `unknown`.
  - codecommit-web's event stream and cached-row API carry the field. The web queue, workbench and detail page show "Approval unknown", and the reason on the detail page; an unknown approval is never shown or counted as approved, pending or ready. The status filter gains `unknown`, and "All open" includes those pull requests.
  - An expired or rejected session found while evaluating approval rules fails the read instead of reading as an unknown approval, so the refresh marks the account signed out. A `GetPullRequest` answer without a pull request fails as `MissingPullRequestResponse`.
  - No approval notification is sent when evaluation recovers from unknown: a pull request first seen while evaluation fails has no real last known value.
  - Every write to a cached pull-request row goes through `PullRequestRepo/rowWrites`, under three rules that keep an older read from overwriting a newer one:
    1. **Provider reads write whole column groups.** `upsert` (a listing) and the new `writeRead` (a re-read) take a complete `RowGroup` and `ApprovalGroup`, each written unless that group's version is newer. A version is the provider's last activity plus an observation number, which `PullRequestRepo.observe()` takes from the database before each read; compared in that order, it orders two reads of the same revision.
    2. **Recomputed values never move a version.** The new `writeDerived` (diff stats, comment count, health score, commenters) applies only while the row still holds both versions it was read at. The comment cache and its notifications follow only when it applied.
    3. **A tombstone keeps the later of both versions.** Only a provider "pull request does not exist" deletes a row, ordered by its observation, and the tombstone (migration 0023) stops a read that began earlier from bringing it back. Other read failures keep the row.

    `upsert` reports which groups it wrote (`GroupsWritten`), and notifications, unknown-approval reporting and auto-subscription follow only those. `recordApprovalEvaluation`, `updateStatusAndClosedAt`, `updateDiffStats`, `updateCommentCount` and `updateHealthScore` are removed. `deleteOne` takes the not-found read's observation. `AwsClient`'s `PullRequestDetail` gains `isMergeable`, so a re-read carries a whole row. The ast-grep rules `no-direct-pull-request-row-write` and `no-pull-request-free-form-row-write` keep other code from writing the table directly or in part.

### Patch Changes

- Updated dependencies [[`fd9d510`](https://github.com/knpkv/npm/commit/fd9d5103e3558561274b16c258023bee73b4b233), [`6d215b2`](https://github.com/knpkv/npm/commit/6d215b2fa9bb3e98f447efbbddcb299c41a4efc5), [`3a59848`](https://github.com/knpkv/npm/commit/3a598483979960e71bfc880f182c73d499001091), [`0573403`](https://github.com/knpkv/npm/commit/057340343fcc727fd0c56329d840a668170376ad), [`d76d2d8`](https://github.com/knpkv/npm/commit/d76d2d8af1e266a88414a36e0d41ad27fa143b7d), [`286f23e`](https://github.com/knpkv/npm/commit/286f23ece7fc85b9a7a754b7b5f96b5e65868244), [`8f64bdf`](https://github.com/knpkv/npm/commit/8f64bdfee2ab758c53d0555850be42cfe9f3626e)]:
  - @knpkv/codecommit-core@0.20.0
  - @knpkv/codecommit-web@0.23.0
  - @knpkv/agent-skills@0.3.4

## 0.14.1

### Patch Changes

- [#535](https://github.com/knpkv/npm/pull/535) [`dd6fdb4`](https://github.com/knpkv/npm/commit/dd6fdb4c6c24f3cf6364f68a2d4351cd7a3e3a3e) Thanks [@konopkov](https://github.com/konopkov)! - The CLI's first run says what to do next:

  - `codecommit pr list` without AWS credentials names the profile and region, and suggests `aws sso login --profile …` or `--profile` with a listed profile, instead of logging a stack trace.
  - `--filter` presets with no enabled accounts exit 1 and point to `codecommit web` (Settings, Accounts) or `codecommit tui`.
  - `pr list --all` with nothing to show says "No pull requests found."
  - Bare `codecommit` without an interactive terminal exits 1 with one line instead of drawing the terminal UI into a pipe.
  - `tui`, `web` and the web flags have help descriptions, and the terminal UI's header names the product "CodeCommit".
  - `pr list` without `--region` reads the profile's region from `~/.aws/config` instead of us-east-1, and says which profile and region it read; warnings logged while listing go to stderr, so stdout and `--json` stay clean.

- [#533](https://github.com/knpkv/npm/pull/533) [`df61da3`](https://github.com/knpkv/npm/commit/df61da3e1caf872125306e7912b5cb0cfc7d8de6) Thanks [@konopkov](https://github.com/konopkov)! - The `codecommit` executable starts with Node: `--help`, the `pr` commands and `codecommit web` no longer need Bun. Before, the executable's shebang was `#!/usr/bin/env bun`, so a Node-only install failed with `exec: bun: not found`. The terminal UI still runs on Bun, because OpenTUI does. With Bun on `PATH`, `codecommit` under Node hands the terminal UI to it. Without Bun, it exits with one line saying so and suggesting `codecommit web`. The web server now uses Node's HTTP server, which also runs under Bun.
- Updated dependencies [[`44b633d`](https://github.com/knpkv/npm/commit/44b633d87c8b98ddb3fd03225124fa996e563473), [`c01672d`](https://github.com/knpkv/npm/commit/c01672d8d55cd93580c06958e8cc202f5cde90c6), [`da4b5eb`](https://github.com/knpkv/npm/commit/da4b5eb15e627c0dae13aa92a3ec0c848ab6225b), [`df61da3`](https://github.com/knpkv/npm/commit/df61da3e1caf872125306e7912b5cb0cfc7d8de6), [`c93baf2`](https://github.com/knpkv/npm/commit/c93baf29bba9d67ffc4938ce0b0ada533260fddc)]:
  - @knpkv/codecommit-core@0.19.0
  - @knpkv/codecommit-web@0.22.0

## 0.14.0

### Minor Changes

- [#493](https://github.com/knpkv/npm/pull/493) [`e45eba3`](https://github.com/knpkv/npm/commit/e45eba30991dc662b7a8b09506d2d85b878fec97) Thanks [@konopkov](https://github.com/konopkov)! - `codecommit web` now starts through the same `serveCodeCommit` as `@knpkv/codecommit-web`:

  - `--port` is the starting port. When it is taken, the server moves to the next free one (up to ten tries) instead of failing, and prints the URL it actually bound.
  - `CODECOMMIT_WEB_PUBLIC_ORIGIN` is honoured as it is by the web package's own entry.
  - The printed line is `Authenticated bootstrap URL: …`, the same as the web package's entry.

  `--hostname` and opening the browser are unchanged.

### Patch Changes

- [#496](https://github.com/knpkv/npm/pull/496) [`43ab828`](https://github.com/knpkv/npm/commit/43ab8288a02a03924c66b5488d20ac7576e348e1) Thanks [@konopkov](https://github.com/konopkov)! - A failed `EvaluatePullRequestApprovalRules` call no longer shows a pull request as "pending approval" with every rule unsatisfied.

  - `AwsClient.getPullRequestRefresh` streams each pull request as `Fetched` or `EvaluationFailed` with a typed `ApprovalEvaluationError`. The refresh keeps a failed pull request's cached row, carries on with the account's other pull requests, and records the failure in `AppState.unevaluatedPullRequests`. The account's refresh then counts as partial rather than successful, and a notification says how many pull requests couldn't be re-evaluated.
  - `getPullRequests` and the pull-request detail still fail with the typed error, because they can't report one pull request as unknown.
  - The codecommit README now lists `codecommit:EvaluatePullRequestApprovalRules` and `codecommit:GetPullRequestApprovalStates` among the required IAM actions.

- Updated dependencies [[`43ab828`](https://github.com/knpkv/npm/commit/43ab8288a02a03924c66b5488d20ac7576e348e1), [`34cfd71`](https://github.com/knpkv/npm/commit/34cfd71a66f76a25313637036e5d5324982ee236), [`e45eba3`](https://github.com/knpkv/npm/commit/e45eba30991dc662b7a8b09506d2d85b878fec97), [`ceb59a9`](https://github.com/knpkv/npm/commit/ceb59a90f535a15c164c7e4e373366ab45acd699)]:
  - @knpkv/codecommit-core@0.18.0
  - @knpkv/codecommit-web@0.21.0

## 0.13.3

### Patch Changes

- Updated dependencies [[`a96616b`](https://github.com/knpkv/npm/commit/a96616bbea8a407f073563b8c6a8916c278e7e50), [`300c6fe`](https://github.com/knpkv/npm/commit/300c6fedd3e10c652a67a5e0b18e456b6b706353), [`139ec4f`](https://github.com/knpkv/npm/commit/139ec4f66f1b790cb1364d1171a49f48496a60b8)]:
  - @knpkv/codecommit-web@0.20.0
  - @knpkv/codecommit-core@0.17.1

## 0.13.2

### Patch Changes

- [#471](https://github.com/knpkv/npm/pull/471) [`b71c28e`](https://github.com/knpkv/npm/commit/b71c28ed11ecd61a9670fc7c9e5121b5fbda0ecf) Thanks [@konopkov](https://github.com/konopkov)! - The remaining byte-capped readers (request bodies, CodePipeline artifacts, PR review source and sandbox output, local Git blobs and Relay patches) now use `@knpkv/bounded-io`. Limits and errors are unchanged; collection is linear instead of quadratic where it was not already.
- Updated dependencies [[`d12c336`](https://github.com/knpkv/npm/commit/d12c3364e56abb7cfd32aa693c5406788a67e3f5), [`0fd9544`](https://github.com/knpkv/npm/commit/0fd95449194e83de61109d432224acc043f57964), [`0fef7fb`](https://github.com/knpkv/npm/commit/0fef7fb84162380cf1f713ed40e98a5ccbdde804)]:
  - @knpkv/agent-skills@0.3.3
  - @knpkv/bounded-io@0.2.0
  - @knpkv/ai-codex@0.5.1
  - @knpkv/codecommit-web@0.19.0

## 0.13.1

### Patch Changes

- [#466](https://github.com/knpkv/npm/pull/466) [`f93ed3f`](https://github.com/knpkv/npm/commit/f93ed3f800ff7633c58389b27d3d6e99ff553fd0) Thanks [@konopkov](https://github.com/konopkov)! - Use the shared `@knpkv/browser-pairing/owner-session`. `makeOwnerSessionSecrets`, `ownerSessionOrigin`, `ownerSessionUrl`, `ownerSessionUrlForOrigin`, `requireLoopbackOrigin` and the secrets contract are replaced by `makeOwnerSession`, `loopbackOrigin` and `requireLoopbackHostname`; `makeServer` takes an optional `publicOrigin` and its `ready` resolves with the bootstrap URL.

  BEHAVIOUR: API reads now apply Fetch Metadata, as jcf-web and agent-usage already did — a browser read marked cross-site, or same-site/`none` without the bound Origin, gets 403. Same-origin page requests and explicit clients without Fetch Metadata are unaffected.

- Updated dependencies [[`f93ed3f`](https://github.com/knpkv/npm/commit/f93ed3f800ff7633c58389b27d3d6e99ff553fd0)]:
  - @knpkv/codecommit-web@0.18.0

## 0.13.0

### Minor Changes

- [#434](https://github.com/knpkv/npm/pull/434) [`fa377ce`](https://github.com/knpkv/npm/commit/fa377ce975cccd594da8f7a370eb14f7f48d0039) Thanks [@konopkov](https://github.com/konopkov)! - Hide pull requests of accounts you switched off. Their rows stay cached, so re-enabling an account brings its pull requests back without a provider round trip, and a URL naming one still resolves — the TUI list, the web queue, and its filter sidebar simply stop listing them, and the review badge stops counting them.

### Patch Changes

- [#452](https://github.com/knpkv/npm/pull/452) [`755eafa`](https://github.com/knpkv/npm/commit/755eafab8c0bc3e82b00e2dd27c68d669a1de87e) Thanks [@konopkov](https://github.com/konopkov)! - Upgrade to Effect 4.0.0 stable. `effect` and every `@effect/*` dependency or peer dependency now require `4.0.0`; imports move from the removed `effect/unstable/*` paths to `effect/*`.

- [#432](https://github.com/knpkv/npm/pull/432) [`b2d229d`](https://github.com/knpkv/npm/commit/b2d229d2208fb9e7f2d9dc174ff12d769c5b8225) Thanks [@konopkov](https://github.com/konopkov)! - Replace employer-specific names in fixtures, comments and prototype storage keys with neutral placeholders.

  The Control Center prototype uses a new demo storage namespace. Saved prototype state and theme preferences from the previous namespace are not loaded.

- [#376](https://github.com/knpkv/npm/pull/376) [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183) Thanks [@konopkov](https://github.com/konopkov)! - Replace internal project names, keys and work descriptions in fixtures, examples and documentation
  with neutral placeholders. Nothing about behaviour changes; these are the strings a reader of a
  public package would otherwise see.

  `ClockifyApiClient`'s tests now compose their client once through `it.layer`, with each case
  declaring the response it wants, instead of providing a layer inside every test body.

- [#408](https://github.com/knpkv/npm/pull/408) [`08a1c42`](https://github.com/knpkv/npm/commit/08a1c42ba3e9c4505919477f8b601262fb07952e) Thanks [@konopkov](https://github.com/konopkov)! - Share typed, redacted browser-pairing credentials and transport primitives between Control Center and CodeCommit.
- Updated dependencies [[`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`755eafa`](https://github.com/knpkv/npm/commit/755eafab8c0bc3e82b00e2dd27c68d669a1de87e), [`b2d229d`](https://github.com/knpkv/npm/commit/b2d229d2208fb9e7f2d9dc174ff12d769c5b8225), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`fa377ce`](https://github.com/knpkv/npm/commit/fa377ce975cccd594da8f7a370eb14f7f48d0039), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`08a1c42`](https://github.com/knpkv/npm/commit/08a1c42ba3e9c4505919477f8b601262fb07952e)]:
  - @knpkv/ai-codex@0.5.0
  - @knpkv/codecommit-core@0.17.0
  - @knpkv/codecommit-web@0.17.0
  - @knpkv/agent-skills@0.3.2

## 0.12.0

### Minor Changes

- [#410](https://github.com/knpkv/npm/pull/410) [`161566b`](https://github.com/knpkv/npm/commit/161566bccefc349e99d39734c910605d85cf1866) Thanks [@konopkov](https://github.com/konopkov)! - Add Claude-native Relay review profiles and persist Relay settings immediately after save.

### Patch Changes

- Updated dependencies [[`161566b`](https://github.com/knpkv/npm/commit/161566bccefc349e99d39734c910605d85cf1866), [`316eff1`](https://github.com/knpkv/npm/commit/316eff159bc44fa46d5d1ec68d4515990fb3d9a1)]:
  - @knpkv/codecommit-core@0.16.0
  - @knpkv/codecommit-web@0.16.0

## 0.11.1

### Patch Changes

- Updated dependencies [[`dc18f2c`](https://github.com/knpkv/npm/commit/dc18f2c7149cdf6a0b4eee1461d41170311dd5fc), [`75ece0a`](https://github.com/knpkv/npm/commit/75ece0ab3d666488bc32820aeef56adb0873cead)]:
  - @knpkv/codecommit-core@0.15.0
  - @knpkv/codecommit-web@0.15.0

## 0.11.0

### Minor Changes

- [#380](https://github.com/knpkv/npm/pull/380) [`8caea60`](https://github.com/knpkv/npm/commit/8caea601c147b8a1dd0ea9f20155f4e76ff6351e) Thanks [@konopkov](https://github.com/konopkov)! - Open shared CodeCommit pull-request links as durable, release-independent Control Center reviews, show stale-head and per-run usage state, explain validated changes as ordered cohorts and layers, and route both applications through a loopback-only deterministic CodeCommit mock for local review-cycle testing.

- [#383](https://github.com/knpkv/npm/pull/383) [`7c982c9`](https://github.com/knpkv/npm/commit/7c982c9f0ec56a65adff1275182a30f43f0eb0ee) Thanks [@konopkov](https://github.com/konopkov)! - Add `codecommit pr open`, which resolves the open PR for the branch checked out
  in a working directory and opens its console page.

  The remote names the repository and usually the region. An embedded
  git-remote-codecommit profile narrows the scan; otherwise ambiguous matches
  across accounts and incomplete scans are rejected. Regionless helper remotes
  must resolve to one configured region. Exact-repository fetching avoids losing
  the result to an unrelated repository failure, and repository absence is
  treated as a conclusive empty result. `--json` and `--url` print the
  resolution instead of opening it.

  Adds `collectOpen` to the exported `FilterServiceContract` — the preset-free
  counterpart to `collect`, narrowed only by repo/author — and exports
  `codecommitPullRequestConsoleUrl`, a partition-aware PR console link builder.
  `AwsClient.getPullRequests` now accepts an optional exact repository name.

- [#387](https://github.com/knpkv/npm/pull/387) [`4ad196f`](https://github.com/knpkv/npm/commit/4ad196f7fe5e6ed68b6646681123bc1f603979fa) Thanks [@konopkov](https://github.com/konopkov)! - Make Relay profiles own the review kind, skills, provider harness, and model across settings, execution, and restored sessions.

### Patch Changes

- Updated dependencies [[`4ad196f`](https://github.com/knpkv/npm/commit/4ad196f7fe5e6ed68b6646681123bc1f603979fa), [`6d42c7c`](https://github.com/knpkv/npm/commit/6d42c7ce69e8b9116df409ec79579bf45d380fad), [`8caea60`](https://github.com/knpkv/npm/commit/8caea601c147b8a1dd0ea9f20155f4e76ff6351e), [`7c982c9`](https://github.com/knpkv/npm/commit/7c982c9f0ec56a65adff1275182a30f43f0eb0ee), [`94ee004`](https://github.com/knpkv/npm/commit/94ee00487f0595cdc16fd8f1332689eb39ecfaf2), [`4ad196f`](https://github.com/knpkv/npm/commit/4ad196f7fe5e6ed68b6646681123bc1f603979fa)]:
  - @knpkv/ai-codex@0.4.0
  - @knpkv/codecommit-core@0.14.0
  - @knpkv/codecommit-web@0.14.0

## 0.10.0

### Minor Changes

- [#373](https://github.com/knpkv/npm/pull/373) [`9364cc5`](https://github.com/knpkv/npm/commit/9364cc5834eda7f57c7724b9cd7052b6c9f6f15d) Thanks [@konopkov](https://github.com/konopkov)! - Add streamed web Relay progress, configurable prompt-only review profiles and environment skills, reload-safe finding conversations and exact-head re-review, independently scrolling findings and replies, a collapsible changed-file hierarchy, local acknowledge/reject decisions, bidirectional comment-to-diff navigation, and permission-gated publication of accepted findings as native line comments or file-anchored PR comments.

### Patch Changes

- [#361](https://github.com/knpkv/npm/pull/361) [`676419e`](https://github.com/knpkv/npm/commit/676419e39c395dd4cfea6d9ffaee7d002a3f75e2) Thanks [@konopkov](https://github.com/konopkov)! - Upgrade the workspace to Effect 4.0.0-rc.109, pin the vendored Effect reference to that exact upstream release, guard source/package alignment, and bound Control Center test concurrency for reliable CI execution.
- Updated dependencies [[`676419e`](https://github.com/knpkv/npm/commit/676419e39c395dd4cfea6d9ffaee7d002a3f75e2), [`9364cc5`](https://github.com/knpkv/npm/commit/9364cc5834eda7f57c7724b9cd7052b6c9f6f15d)]:
  - @knpkv/agent-skills@0.3.1
  - @knpkv/ai-codex@0.3.1
  - @knpkv/codecommit-core@0.13.0
  - @knpkv/codecommit-web@0.13.0

## 0.9.0

### Minor Changes

- [#367](https://github.com/knpkv/npm/pull/367) [`b0ceb6e`](https://github.com/knpkv/npm/commit/b0ceb6ec9957c1be3de8700168e7767a3eb68203) Thanks [@konopkov](https://github.com/konopkov)! - Add an exact-revision CodeCommit diff workbench backed by the diffs.com renderer, including bounded text rendering and file-mode changes, plus permission-gated ephemeral prompt-only Relay reviews with full, security, tests, and explanation focuses.

- [#353](https://github.com/knpkv/npm/pull/353) [`d73b113`](https://github.com/knpkv/npm/commit/d73b113d6d49a9ffa9e553312c98d00e793af325) Thanks [@konopkov](https://github.com/konopkov)! - Add exact-head CodeCommit pull-request merging from the TUI with selectable squash, fast-forward, and three-way strategies.

- [#359](https://github.com/knpkv/npm/pull/359) [`756ba26`](https://github.com/knpkv/npm/commit/756ba26b10c663b6768016c92ef7eab3da4f99d4) Thanks [@konopkov](https://github.com/konopkov)! - Add an "Open in CodeCommit" action to the TUI Changes tab, next to the Neovim
  and VS Code shortcuts. Uppercase `C` opens the selected file in the AWS
  CodeCommit console.

  The link always names an exact commit, so the opened page cannot drift to a
  newer head: a surviving file resolves to the reviewed source commit, and a
  deleted file resolves to the destination commit, the only revision in the review
  where the console can still render it. Unlike the editor shortcuts the action
  reads the provider directly, so it needs no local checkout. The console hostname
  comes from the region's AWS partition, so China and GovCloud accounts reach their
  own console domain, and an isolated-partition region is reported as unsupported
  instead of being sent to a commercial URL that cannot resolve.

  The link is copied to the clipboard when a clipboard tool exists and is then
  handed to Granted's `assume`, which
  is what turns the profile into a federated console session; the TUI yields the
  terminal for the run so an expired SSO prompt stays visible and answerable. A
  missing `assume` executable is reported as its own case — a dialog naming the
  install and showing the link — rather than as one more failed
  attempt, because there is nothing to retry until it is installed and an
  unauthenticated console link only reaches a sign-in page.

  Ctrl-C during a terminal handover now ends the child instead of the session. A
  suspended renderer leaves the tty in cooked mode with `ISIG` enabled, so the
  keystroke raised `SIGINT` on this process, where `runMain` interrupted the main
  fiber and exited — discarding findings, dispositions and conversations, which are
  component state. The session's interrupt teardown is now bracketed across
  suspend/resume and `assume` runs in the terminal's foreground process group, so the
  signal reaches the child. `SIGTERM` is deliberately left unbracketed so another
  shell can still end the process, and Neovim is unaffected because raw mode makes
  Ctrl-C a keypress rather than a signal.

  `ChildEnv.profileScopedEnv` now takes the environment the child will inherit and
  tombstones the spellings actually present, not only the canonical names. Windows
  environment names are case-insensitive, so an ambient `Aws_Access_Key_Id` used to
  survive beside the `AWS_ACCESS_KEY_ID` tombstone and outrank the requested profile.
  The spawn stays `extendEnv: true`, so `PATH` and every other inherited variable are
  untouched. `ChildEnv.HostEnvironment` is the service that supplies the inherited
  environment at a runtime call site.

  `@knpkv/codecommit-web` takes a minor bump rather than a patch: it re-exports
  `makeServer`, `makeCodeCommitServer` and `CodeCommitServerLive`, and their emitted
  declarations now carry the `ChildEnv.HostEnvironment` requirement, so a downstream
  layer composition that satisfied them before will no longer compile without it.

  All five profile-scoped spawns now supply it — both `assume` paths, the sandbox
  clone, and the exact-head Git commands — with the layer bound at each executable
  boundary (the CLI, the TUI program, and the web server), since that is the only place
  permitted to read the host process.

- [#357](https://github.com/knpkv/npm/pull/357) [`77e3257`](https://github.com/knpkv/npm/commit/77e3257743aacfaf9e11e016a60206f416c5fe79) Thanks [@konopkov](https://github.com/konopkov)! - Secure local control planes and CI credential boundaries. CodeCommit web now
  uses a process-scoped owner session with CSRF protection and loopback-only
  listeners; review sandboxes use authenticated loopback code-server instances,
  digest-pinned images, constrained mounts, non-root execution, and dropped
  capabilities. OAuth callback listeners validate state before accepting terminal
  outcomes and bind explicitly to loopback. GitHub workflows pin external actions
  to immutable commits and keep long-lived Atlassian credentials out of pull
  request execution.

- [#370](https://github.com/knpkv/npm/pull/370) [`27d2ca1`](https://github.com/knpkv/npm/commit/27d2ca18b0c0b0f8a252d461c0aaf10eb92e9ffc) Thanks [@konopkov](https://github.com/konopkov)! - Enforce the complete anti-slop rule set with zero accepted diagnostics and update affected APIs and implementations to satisfy the required contracts.

### Patch Changes

- [#361](https://github.com/knpkv/npm/pull/361) [`676419e`](https://github.com/knpkv/npm/commit/676419e39c395dd4cfea6d9ffaee7d002a3f75e2) Thanks [@konopkov](https://github.com/konopkov)! - Update Effect and effect-qb, migrate schema-tagged errors to the current Effect API, and adopt the dialect-scoped SQLite function and type APIs introduced by effect-qb 0.22.

- [#363](https://github.com/knpkv/npm/pull/363) [`316c383`](https://github.com/knpkv/npm/commit/316c3832c64ce159b7b18d9be3d58bf355c20b8a) Thanks [@konopkov](https://github.com/konopkov)! - Require Node.js 26 or newer and align the reproducible development, CI, release,
  benchmark, and package-validation toolchains with Node.js 26.

  Keep the CodeCommit CLI on the current Bun runtime, document that executable
  prerequisite, and require its Bun-hosted process boundaries in CI.

- Updated dependencies [[`b0ceb6e`](https://github.com/knpkv/npm/commit/b0ceb6ec9957c1be3de8700168e7767a3eb68203), [`d73b113`](https://github.com/knpkv/npm/commit/d73b113d6d49a9ffa9e553312c98d00e793af325), [`756ba26`](https://github.com/knpkv/npm/commit/756ba26b10c663b6768016c92ef7eab3da4f99d4), [`b08ca20`](https://github.com/knpkv/npm/commit/b08ca2004b3efcd72a695b44c72b56dae20afdfd), [`676419e`](https://github.com/knpkv/npm/commit/676419e39c395dd4cfea6d9ffaee7d002a3f75e2), [`316c383`](https://github.com/knpkv/npm/commit/316c3832c64ce159b7b18d9be3d58bf355c20b8a), [`b08ca20`](https://github.com/knpkv/npm/commit/b08ca2004b3efcd72a695b44c72b56dae20afdfd), [`4dd1a0a`](https://github.com/knpkv/npm/commit/4dd1a0a5151b26fd13de29b8297c788bb0302e94), [`77e3257`](https://github.com/knpkv/npm/commit/77e3257743aacfaf9e11e016a60206f416c5fe79), [`27d2ca1`](https://github.com/knpkv/npm/commit/27d2ca18b0c0b0f8a252d461c0aaf10eb92e9ffc)]:
  - @knpkv/codecommit-web@0.12.0
  - @knpkv/codecommit-core@0.12.0
  - @knpkv/agent-skills@0.3.0
  - @knpkv/ai-codex@0.3.0

## 0.8.0

### Minor Changes

- [#351](https://github.com/knpkv/npm/pull/351) [`6d7947d`](https://github.com/knpkv/npm/commit/6d7947dd0ee0a84283d5f6162c5cfee62e6b775a) Thanks [@konopkov](https://github.com/konopkov)! - Open CodeCommit pull requests with API-backed diffs before any source checkout, switch to local Git only after an explicit worktree action, and prompt to update retained worktrees when the provider revision changes.

- [#350](https://github.com/knpkv/npm/pull/350) [`b4e09d6`](https://github.com/knpkv/npm/commit/b4e09d659a56b8213767ffda06dffb75fa74d489) Thanks [@konopkov](https://github.com/konopkov)! - Fix real-account CodeCommit TUI authentication actions, terminal text input,
  quick-filter commands, settings key ownership, branch pagination, and Granted
  console destinations, and support the Codex CLI 0.147 feature inventory for
  prompt-only Relay runs. Align the TUI shell, pull-request list, exact-revision
  workspace, settings, and dialogs with the Control Center visual language. Add a
  hierarchical changed-file rail and human disposition of structured Relay
  findings, including revision-preflighted CodeCommit comment posting. Prepare an
  exact-head checkout when opening a PR, render diffs from immutable local Git
  objects, and cache successful previews across file navigation. Preserve complete
  bounded file-tree names at every hierarchy depth and make long rows horizontally
  inspectable. Render every fetched review thread with explicit general, file, or
  line coordinates and identify coordinates from older revisions instead of
  hiding their comments. Open the selected verified exact-head file in
  same-terminal Neovim or external VS Code, preserving a selected finding's line
  anchor when available. Render textual changes as a synchronized, line-numbered
  base/head split diff by default. Add a multi-select review-skill picker and
  snapshot the selected PR Review / PR Diff Review playbooks into each prompt-only
  Relay run. Present and post findings as evidence-led P1–P4 issue cards with
  separate Summary, Details, Recommendation, Verification, and Location fields.
  Route each finding to the PR description, PR comments, file-anchored PR comments,
  or exact line comments; add a wraparound finding deck, unresolved jump, publication
  target picker, and finding-specific follow-up conversations that reconcile the
  complete finding set and reopen affected local decisions. Verify an individual
  finding against CodeCommit's latest exact revision, report whether it was
  resolved, remains actionable, was superseded, or could not be established, and
  reconcile every dependent finding and human decision from the refreshed patch.
  Keep cached open pull requests when an account refresh fails, and publish newly
  fetched and enriched pull requests to the live TUI state before that same
  refresh completes. Preload a bounded prefix of immutable local file previews
  before exposing an exact-head workspace, then load larger-review overflow from
  the same local checkout, and make the second Ctrl+C consume the armed exit confirmation
  synchronously.
  Reject malformed or duplicate-id Relay output, isolate prior agent review text as
  untrusted prompt evidence, validate exact changed-side line anchors before
  posting, and keep edited or stale-posted findings attached to explicit human
  resolution and content-bound provider receipts. Preserve finding-post and
  conversation state across same-batch terminal input, and promote a successful
  manual exact-head checkout into local preview and editor readiness.
  Keep active provider-post receipts owned across workspace refreshes, base
  comment idempotency on the resolved repository account rather than a local AWS
  profile alias, and apply publication-target navigation synchronously.

- [#352](https://github.com/knpkv/npm/pull/352) [`b9d4a96`](https://github.com/knpkv/npm/commit/b9d4a96855ab42d2c26ad514669d82e36f0e3b0a) Thanks [@konopkov](https://github.com/konopkov)! - Keep local pull-request worktrees scoped to the exact repository account and clear stale drift when the provider returns to the checked-out revision.

- [#345](https://github.com/knpkv/npm/pull/345) [`471974f`](https://github.com/knpkv/npm/commit/471974f89a86d01594cb9ac08d784ec1f4770541) Thanks [@konopkov](https://github.com/konopkov)! - Move both terminal applications from an OpenTUI preview build to the stable 0.5.1 release. Replace CodeCommit's flat pull-request detail page with an exact-head review workspace: complete changed-file inventory, lazy native diff previews, human decision state, preflighted prompt-only local Codex review actions, and deterministic detached worktree checkout. Add a prompt-only Codex transport mode for reviewing supplied untrusted text without host-capable tools or inherited instructions. Clear inherited repository-local Git variables, suppress configured hooks, and disable interactive authentication before Relay and worktree Git commands.

### Patch Changes

- Updated dependencies [[`b4e09d6`](https://github.com/knpkv/npm/commit/b4e09d659a56b8213767ffda06dffb75fa74d489), [`471974f`](https://github.com/knpkv/npm/commit/471974f89a86d01594cb9ac08d784ec1f4770541)]:
  - @knpkv/ai-codex@0.2.0
  - @knpkv/codecommit-core@0.11.0
  - @knpkv/codecommit-web@0.11.4

## 0.7.3

### Patch Changes

- [#343](https://github.com/knpkv/npm/pull/343) [`4def7db`](https://github.com/knpkv/npm/commit/4def7db2f400cf68218262994d67ed90a7154bf1) Thanks [@konopkov](https://github.com/konopkov)! - Align runtime ownership, cancellation, caching, time, failure handling, polling,
  decoding, and executable entrypoints with Effect v4 idioms. Expose clock-injected
  Atlassian token construction and expiry helpers, and enable workspace-wide
  Effect diagnostics and prevention checks.
- Updated dependencies [[`f35e10d`](https://github.com/knpkv/npm/commit/f35e10dcf2dc7ac50538621904f7acd4420956e6), [`4def7db`](https://github.com/knpkv/npm/commit/4def7db2f400cf68218262994d67ed90a7154bf1)]:
  - @knpkv/codecommit-core@0.10.1
  - @knpkv/codecommit-web@0.11.3

## 0.7.2

### Patch Changes

- [#309](https://github.com/knpkv/npm/pull/309) [`f804a71`](https://github.com/knpkv/npm/commit/f804a7102bdd7bb8b9732e5e5d9cb9bf66e6c00f) Thanks [@konopkov](https://github.com/konopkov)! - Fix `NotFound: ChildProcess.spawn` when opening a PR in the AWS console or cloning into a review sandbox. `ChildProcess.make` replaces the child environment unless `extendEnv` is set, so passing only `GRANTED_ALIAS_CONFIGURED` or the `AWS_PROFILE` overrides dropped `PATH` and the `assume`, `git`, and `aws` executables could no longer be resolved.

  Inheriting the caller's environment also means inheriting its AWS credentials, which the credential chain resolves above profile configuration. Profile-scoped spawns now go through `ChildEnv.profileScopedEnv` so the requested profile and region stay authoritative instead of a sandbox clone silently authenticating as the host's identity.

  **Behaviour change.** These ambient variables are now removed from the child environment of the `assume` and sandbox-clone spawns:

  - static credentials — `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN`, `AWS_SECURITY_TOKEN`, `AWS_CREDENTIAL_EXPIRATION`
  - web identity — `AWS_ROLE_ARN`, `AWS_WEB_IDENTITY_TOKEN_FILE`, `AWS_ROLE_SESSION_NAME`
  - region — `AWS_REGION`, `AWS_DEFAULT_REGION`

  If you relied on any of these to steer these commands, pass the value explicitly instead; the named profile now decides. `AWS_CONFIG_FILE` and `AWS_SHARED_CREDENTIALS_FILE` are deliberately preserved. `ChildEnv.ts` carries the authoritative list and the reasoning, including a documented Windows case-insensitivity limitation.

- Updated dependencies [[`dd0163e`](https://github.com/knpkv/npm/commit/dd0163ec002ae8abbce0b19df61431b3a4701314), [`7da266b`](https://github.com/knpkv/npm/commit/7da266bbb8cbf47f0f826274cc890384011e08e0), [`f804a71`](https://github.com/knpkv/npm/commit/f804a7102bdd7bb8b9732e5e5d9cb9bf66e6c00f), [`b97fd1b`](https://github.com/knpkv/npm/commit/b97fd1b2433bcaef600e5470e2ce92d7edc71f94)]:
  - @knpkv/codecommit-core@0.10.0
  - @knpkv/codecommit-web@0.11.2

## 0.7.1

### Patch Changes

- [#125](https://github.com/knpkv/npm/pull/125) [`f820c19`](https://github.com/knpkv/npm/commit/f820c1906e00f2f2d17c2e7cc3921ba26522db43) Thanks [@konopkov](https://github.com/konopkov)! - Upgrade the workspace to Effect 4.0.0-beta.98 and current compatible dependencies. Replace ad hoc object guards with Effect Predicate helpers and migrate retry schedules to the current Schedule API.

- Updated dependencies [[`41565ba`](https://github.com/knpkv/npm/commit/41565ba9d1adf50abf36620dec1e9dee516f5133), [`459962f`](https://github.com/knpkv/npm/commit/459962f2d71a8d36ffdb5fd4cf1b70d413973445), [`f2c7c3f`](https://github.com/knpkv/npm/commit/f2c7c3fb1acff1907c7c9fbeb613775eab5c5c2b), [`e1d121d`](https://github.com/knpkv/npm/commit/e1d121d5782f756d0a8f271d59a39a3b98f42c38), [`0df499b`](https://github.com/knpkv/npm/commit/0df499bb3241a4efa9a4179f649233943310f47d), [`f820c19`](https://github.com/knpkv/npm/commit/f820c1906e00f2f2d17c2e7cc3921ba26522db43), [`fe27e3c`](https://github.com/knpkv/npm/commit/fe27e3c74630d52b25d840e10fe8ea58b38b6b65)]:
  - @knpkv/codecommit-core@0.9.0
  - @knpkv/agent-skills@0.2.3
  - @knpkv/codecommit-web@0.11.1

## 0.7.0

### Minor Changes

- [#81](https://github.com/knpkv/npm/pull/81) [`19c1538`](https://github.com/knpkv/npm/commit/19c153835bc198b9e407a013c16775c3fb7eb357) Thanks [@konopkov](https://github.com/konopkov)! - Ship agent skills alongside each CLI package and add an installer package plus per-CLI `skills install` commands for Codex and Claude.

- [#71](https://github.com/knpkv/npm/pull/71) [`e3c3805`](https://github.com/knpkv/npm/commit/e3c3805ee527a6edb69ed91977c95c586b563ff9) Thanks [@konopkov](https://github.com/konopkov)! - Migrate the package workspace to Effect v4 beta.

  This updates runtime and peer dependencies to the Effect v4 beta module layout,
  adopts Effect platform/runtime services for Node process, HTTP, filesystem, and
  clock access, and refreshes package export metadata to point published type
  entries at emitted `dist/*.d.ts` declarations.

  CodeCommit packages now use Effect v4-compatible AWS and cache layers, including
  typed `distilled-aws` context services, shared cached-comment decoding, and
  schema-derived config defaults. Jira and Confluence OAuth callback servers bind
  the expected local callback port range again under the Effect v4 Node HTTP
  server layer.

  The retired Claude AI packages have been removed from the workspace.

### Patch Changes

- [#87](https://github.com/knpkv/npm/pull/87) [`67978dc`](https://github.com/knpkv/npm/commit/67978dcd59eaae0f9eced9c5072c6486428806c8) Thanks [@konopkov](https://github.com/konopkov)! - Avoid the Effect/Undici teardown crash in the CodeCommit CLI by using the
  fetch-backed HTTP client layer.

- [#88](https://github.com/knpkv/npm/pull/88) [`a245d53`](https://github.com/knpkv/npm/commit/a245d534f3946c0b3d8b0a0380dbd702d9f2982d) Thanks [@konopkov](https://github.com/konopkov)! - Fix the TUIs hanging after quit. On a clean in-app quit the main fiber exits with code 0, and because OpenTUI keeps stdin in raw mode (so Ctrl-C arrives as a keypress, not a SIGINT) `runMain`'s default teardown never called `process.exit`. The atom runtime kept the event loop alive (SQLite repos, HTTP client, EventsHub PubSub), so the process hung after the UI had already torn down. Both bins now pass a teardown that always terminates the host process.

- Updated dependencies [[`c697d3c`](https://github.com/knpkv/npm/commit/c697d3c4ab779f14f017d3ec8fc8d1bffa1493b5), [`19c1538`](https://github.com/knpkv/npm/commit/19c153835bc198b9e407a013c16775c3fb7eb357), [`e3c3805`](https://github.com/knpkv/npm/commit/e3c3805ee527a6edb69ed91977c95c586b563ff9)]:
  - @knpkv/agent-skills@0.2.0
  - @knpkv/codecommit-core@0.8.0
  - @knpkv/codecommit-web@0.11.0

## 0.6.0

### Minor Changes

- [#69](https://github.com/knpkv/npm/pull/69) [`ebe2800`](https://github.com/knpkv/npm/commit/ebe280079863e7236de20bf06c0db6446215dab1) Thanks @konopkov! - Add `--filter` preset option to `codecommit pr list` that fans out across all
  enabled accounts in `~/.codecommit/config.json`. Presets: `mine` (PRs you
  authored), `needs-my-review` (PRs awaiting your approval), `stale` (no activity
  for >7d), `conflicting` (merge conflicts). Caller identity is resolved per
  profile via `getCallerIdentity`. `--profile`/`--region` are ignored when
  `--filter` is set; `--repo`/`--author`/`--json` still compose normally.

## 0.5.5

### Patch Changes

- Updated dependencies [[`0f58736`](https://github.com/knpkv/npm/commit/0f587363a1a7acb203f41a24b0cfe4861a2998c0)]:
  - @knpkv/codecommit-web@0.10.0

## 0.5.4

### Patch Changes

- Updated dependencies [[`3ce2182`](https://github.com/knpkv/npm/commit/3ce21821504c75b294555163a660bf02010a4bde)]:
  - @knpkv/codecommit-core@0.7.0
  - @knpkv/codecommit-web@0.9.0

## 0.5.3

### Patch Changes

- Updated dependencies [[`ed64b64`](https://github.com/knpkv/npm/commit/ed64b64ae5e8e27a6629a72807e35299826a1372)]:
  - @knpkv/codecommit-core@0.6.0
  - @knpkv/codecommit-web@0.8.0

## 0.5.2

### Patch Changes

- Updated dependencies [[`ada91ba`](https://github.com/knpkv/npm/commit/ada91bab4fe275cefe6aac1c061a0f7f16b1e000)]:
  - @knpkv/codecommit-web@0.7.0

## 0.5.1

### Patch Changes

- Updated dependencies [[`3932903`](https://github.com/knpkv/npm/commit/3932903aefc932fc74fcd599e7cd7850a0a3f57c)]:
  - @knpkv/codecommit-web@0.6.0
  - @knpkv/codecommit-core@0.5.1

## 0.5.0

### Minor Changes

- [#44](https://github.com/knpkv/npm/pull/44) [`e9c349f`](https://github.com/knpkv/npm/commit/e9c349fac3d2214a94aedaa3aaac40d0ea23d081) Thanks @konopkov! - Add code sandbox feature with Docker-based environments, plugin system, and web UI

### Patch Changes

- Updated dependencies [[`e9c349f`](https://github.com/knpkv/npm/commit/e9c349fac3d2214a94aedaa3aaac40d0ea23d081)]:
  - @knpkv/codecommit-core@0.5.0
  - @knpkv/codecommit-web@0.5.0

## 0.4.0

### Minor Changes

- [#41](https://github.com/knpkv/npm/pull/41) [`c94efb9`](https://github.com/knpkv/npm/commit/c94efb90455b6e0049f80bd0d43b2bfc4f61de7b) Thanks @konopkov! - Add local SQLite cache layer with persistent notifications, PR subscriptions, per-PR refresh, and enriched notification messages

### Patch Changes

- Updated dependencies [[`c94efb9`](https://github.com/knpkv/npm/commit/c94efb90455b6e0049f80bd0d43b2bfc4f61de7b)]:
  - @knpkv/codecommit-core@0.4.0
  - @knpkv/codecommit-web@0.4.0

## 0.3.0

### Minor Changes

- [#39](https://github.com/knpkv/npm/pull/39) [`70bc0e8`](https://github.com/knpkv/npm/commit/70bc0e8deda4e2bc97c6eb7afcabb7274608c629) Thanks @konopkov! - feat: settings page with notifications and config management
  - Add settings page (accounts, theme, config, about) to web and TUI
  - Add notification profile field to NotificationItem domain model
  - Add config backup/reset/validate with atomic backup (tmp+rename)
  - Add SSO login/logout endpoints with semaphore and timeout
  - Add notifications page with auth-error detection and inline SSO actions
  - Persist theme to localStorage, debounce account toggle saves
  - Add ARIA roles to web settings tabs
  - Fix useMemo side-effect, exit timeout cleanup, CORS credentials

### Patch Changes

- Updated dependencies [[`70bc0e8`](https://github.com/knpkv/npm/commit/70bc0e8deda4e2bc97c6eb7afcabb7274608c629)]:
  - @knpkv/codecommit-core@0.3.0
  - @knpkv/codecommit-web@0.3.0

## 0.2.0

### Minor Changes

- [`f3cd927`](https://github.com/knpkv/npm/commit/f3cd9274fb70f9428e2bc27d4c3d601a985a7adf) Thanks @konopkov! - feat: PR health score with comments and hot filter

### Patch Changes

- Updated dependencies [[`f3cd927`](https://github.com/knpkv/npm/commit/f3cd9274fb70f9428e2bc27d4c3d601a985a7adf)]:
  - @knpkv/codecommit-core@0.2.0
  - @knpkv/codecommit-web@0.2.0

## 0.1.2

### Patch Changes

- [#35](https://github.com/knpkv/npm/pull/35) [`c0ba0c5`](https://github.com/knpkv/npm/commit/c0ba0c51c49cc30ab6a5a9d7633c0f5cfa036d9c) Thanks @konopkov! - fix: use workspace:^ for proper version resolution on publish

- Updated dependencies [[`c0ba0c5`](https://github.com/knpkv/npm/commit/c0ba0c51c49cc30ab6a5a9d7633c0f5cfa036d9c)]:
  - @knpkv/codecommit-core@0.1.2
  - @knpkv/codecommit-web@0.1.2

## 0.1.1

### Patch Changes

- [#33](https://github.com/knpkv/npm/pull/33) [`5da23ba`](https://github.com/knpkv/npm/commit/5da23ba57f670de8c0c5aa308992450072be3ede) Thanks @konopkov! - fix: packaging fixes for npm publish
  - Set publishConfig.access to public
  - Add publishConfig.exports to codecommit-core
  - Add prepack scripts
  - Pin distilled-aws to 0.0.21

- Updated dependencies [[`5da23ba`](https://github.com/knpkv/npm/commit/5da23ba57f670de8c0c5aa308992450072be3ede)]:
  - @knpkv/codecommit-core@0.1.1
  - @knpkv/codecommit-web@0.1.1

## 0.1.0

### Minor Changes

- [#27](https://github.com/knpkv/npm/pull/27) [`d27338d`](https://github.com/knpkv/npm/commit/d27338d54098a07edc7eb17b33f1fe77cfa2cd35) Thanks @konopkov! - feat: add codecommit packages for browsing AWS CodeCommit PRs
  - `codecommit-core`: domain model, PRService, ConfigService, AwsClient, branded types
  - `codecommit`: TUI with OpenTUI components, atom state, 30+ themes, tests
  - `codecommit-web`: web UI with Effect HttpApi, SSE, shadcn/Tailwind

### Patch Changes

- Updated dependencies [[`d27338d`](https://github.com/knpkv/npm/commit/d27338d54098a07edc7eb17b33f1fe77cfa2cd35)]:
  - @knpkv/codecommit-core@0.1.0
  - @knpkv/codecommit-web@0.1.0
