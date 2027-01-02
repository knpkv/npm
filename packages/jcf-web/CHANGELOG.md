# @knpkv/jcf-web

## 0.13.0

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

- [#1225](https://github.com/knpkv/npm/pull/1225) [`5db8a38`](https://github.com/knpkv/npm/commit/5db8a38018a8e005eccde317d8647fb9c6e32ce5) Thanks [@konopkov](https://github.com/konopkov)! - Keep the week page's suggestion filter and its read state as one value each, with no change to what the page shows. A read is now failed or cancelled, never both; the page offers cancel only while reading, so it never reached that state. The web client's state types changed; no export of `src/index.ts` moved.

### Patch Changes

- [#1239](https://github.com/knpkv/npm/pull/1239) [`f396c3d`](https://github.com/knpkv/npm/commit/f396c3d95068f09b83b924b5870af7609341c170) Thanks [@konopkov](https://github.com/konopkov)! - Bind each `yield*` result to a const before passing it to a call. Behaviour is unchanged.
- Updated dependencies [[`dbe1bb6`](https://github.com/knpkv/npm/commit/dbe1bb6fdbc094668157b466edc32d95ca88e425), [`a509b2c`](https://github.com/knpkv/npm/commit/a509b2c07dd58241231846c62f5210dd8fd08ec9), [`238cb88`](https://github.com/knpkv/npm/commit/238cb88a31ad0a08ab6084264491c272dbc9a6fd), [`aba3f6f`](https://github.com/knpkv/npm/commit/aba3f6f32523e710cb37f53bb1c7371a304511c5), [`5d69ec2`](https://github.com/knpkv/npm/commit/5d69ec2e320dda72047edfa69d600a5fbdd1b1c7), [`f396c3d`](https://github.com/knpkv/npm/commit/f396c3d95068f09b83b924b5870af7609341c170)]:
  - @knpkv/browser-pairing@0.9.0
  - @knpkv/jira-clockify@1.13.0
  - @knpkv/rly@0.26.0

## 0.12.0

### Minor Changes

- [#1217](https://github.com/knpkv/npm/pull/1217) [`0c5811d`](https://github.com/knpkv/npm/commit/0c5811d55a2a24479db90f58af67ef9d21d79333) Thanks [@konopkov](https://github.com/konopkov)! - `WeekPlan` exports `sameSlot`, `boundScopesConflict` and `mergeBoundScopes`. They name three things `WeekPlans` used to spell out by hand: which plan a read replaces, when a refresh was read under another provider account, and how bound provider scopes carry over. No behaviour change.

- [#1187](https://github.com/knpkv/npm/pull/1187) [`cb2afed`](https://github.com/knpkv/npm/commit/cb2afedc739dbb90f75a93019dbddeb6adc63990) Thanks [@konopkov](https://github.com/konopkov)! - The "Assigned to somebody else" list no longer calls a ticket unassigned when Jira omits its assignee's name. Each not-mine row now carries `assignment` (`other-assignee` or `unassigned`), decided from the account rather than from the display name.

### Patch Changes

- Updated dependencies [[`71b63e6`](https://github.com/knpkv/npm/commit/71b63e6dc5e865ee8f6042bbd66b45549fc05347), [`1bbe93c`](https://github.com/knpkv/npm/commit/1bbe93c83cb80d5d8cdd7e4becd200b358ddddd6), [`833a4b5`](https://github.com/knpkv/npm/commit/833a4b5f9326150634113b299fa64ec5b69d20bf), [`73431ca`](https://github.com/knpkv/npm/commit/73431ca9dd521968b4dee714384bbeed4b14e704), [`25a0c18`](https://github.com/knpkv/npm/commit/25a0c18d310552e87175f4e8beb2d2db8c849410), [`33fe075`](https://github.com/knpkv/npm/commit/33fe0752984d97999c42d72cf72ff3593e0a26bd)]:
  - @knpkv/jira-clockify@1.12.0

## 0.11.1

### Patch Changes

- [#1151](https://github.com/knpkv/npm/pull/1151) [`c3c1278`](https://github.com/knpkv/npm/commit/c3c1278aeaebc6bff7fcb44dc2863eadb7fb619e) Thanks [@konopkov](https://github.com/konopkov)! - Build permission prompts and published review results as real Schema class instances instead of plain objects, and drop Effect suppressions the language service no longer needs.
- Updated dependencies [[`46bde0b`](https://github.com/knpkv/npm/commit/46bde0bd67c06d5763f9098744de63984b304839)]:
  - @knpkv/jira-clockify@1.11.1

## 0.11.0

### Minor Changes

- [#1100](https://github.com/knpkv/npm/pull/1100) [`1aaf862`](https://github.com/knpkv/npm/commit/1aaf8623940a3e5c0c3db3595ec4e3c17b2eb478) Thanks [@konopkov](https://github.com/konopkov)! - Run a single day: each day header has a "Run day" action that reads, refreshes and confirms only that day, held beside its week so "Back to week" needs no rescan. The week also lists tickets Jira cannot see, and a batch that fails the same way for every row reports the failure once.

### Patch Changes

- Updated dependencies [[`1aaf862`](https://github.com/knpkv/npm/commit/1aaf8623940a3e5c0c3db3595ec4e3c17b2eb478)]:
  - @knpkv/jira-clockify@1.11.0

## 0.10.7

### Patch Changes

- Updated dependencies [[`7ecb2d6`](https://github.com/knpkv/npm/commit/7ecb2d6f3a19d582d286768973a57dbab5786738)]:
  - @knpkv/rly@0.25.0

## 0.10.6

### Patch Changes

- [#1041](https://github.com/knpkv/npm/pull/1041) [`6e6d029`](https://github.com/knpkv/npm/commit/6e6d029fd0979aca90815ab4a0a6d8bed5967887) Thanks [@konopkov](https://github.com/konopkov)! - READMEs open with "Run it on its own": the `npx` command, its port, and what it runs without. Packages with no executable say where they run instead. CodeCommit web no longer claims it needs Bun; only the terminal UI does.

## 0.10.5

### Patch Changes

- Updated dependencies [[`7015e2c`](https://github.com/knpkv/npm/commit/7015e2cd1315f80a6198e62c0344bb41cb3d68dd), [`aa4b0e4`](https://github.com/knpkv/npm/commit/aa4b0e44163bea9f5416be905653e88bbc50006f), [`bf62e19`](https://github.com/knpkv/npm/commit/bf62e19a1db55acd14169dbd315e694cc9e15e8a)]:
  - @knpkv/rly@0.24.0
  - @knpkv/jira-clockify@1.10.7

## 0.10.4

### Patch Changes

- [#958](https://github.com/knpkv/npm/pull/958) [`fb09f42`](https://github.com/knpkv/npm/commit/fb09f424ddd8b8b7b65fc71d6361dd7e2caca418) Thanks [@konopkov](https://github.com/konopkov)! - Pin `@effect/platform-node-shared` to the same release as `effect`. `@effect/platform-node` declares it with a caret range, so a fresh install picked up a newer release that imports `Path.make`, which `effect` 4.0.0 lacks. The CLI then failed at startup with npm or pnpm.
- Updated dependencies [[`fb09f42`](https://github.com/knpkv/npm/commit/fb09f424ddd8b8b7b65fc71d6361dd7e2caca418)]:
  - @knpkv/jira-clockify@1.10.5

## 0.10.3

### Patch Changes

- Updated dependencies [[`1ffd400`](https://github.com/knpkv/npm/commit/1ffd4002d82cb981cb203b77c67844002179bcf9)]:
  - @knpkv/rly@0.23.0

## 0.10.2

### Patch Changes

- Updated dependencies [[`5db8146`](https://github.com/knpkv/npm/commit/5db8146fa812d17d2c2c630cde641be5d654bdac)]:
  - @knpkv/browser-pairing@0.8.0
  - @knpkv/jira-clockify@1.10.2

## 0.10.1

### Patch Changes

- Updated dependencies [[`929ef05`](https://github.com/knpkv/npm/commit/929ef055945cffcdb9d78fc2708ee1871c1126e3)]:
  - @knpkv/browser-pairing@0.7.0
  - @knpkv/jira-clockify@1.10.1

## 0.10.0

### Minor Changes

- [#841](https://github.com/knpkv/npm/pull/841) [`d9b889e`](https://github.com/knpkv/npm/commit/d9b889e13690c701f94448d831efbc0ae875624f) Thanks [@konopkov](https://github.com/konopkov)! - Share the owner-only web control file and bearer login route through the browser-pairing control export. Keep existing sign-in commands and product messages.

  The week-view control file moves to `~/.jcf/web/control.json` in its own private leaf directory, so existing configuration directories keep their permissions. Legacy control files stay untouched and are no longer read.

  The week view now rejects linked or permissive control paths and malformed or foreign bootstrap URLs, matching the stricter shared checks.

  Breaking for direct importers: the inferred service requirements and error types of `jira-clockify`'s `WebControl.writeControlFile` / `removeControlFile` and `jcf-web`'s `makeCommand` change, and `jcf-web` no longer exports `loginControlRouter` (use the one from `@knpkv/browser-pairing/control`).

### Patch Changes

- Updated dependencies [[`d9b889e`](https://github.com/knpkv/npm/commit/d9b889e13690c701f94448d831efbc0ae875624f)]:
  - @knpkv/browser-pairing@0.6.0
  - @knpkv/jira-clockify@1.10.0

## 0.9.0

### Minor Changes

- [#829](https://github.com/knpkv/npm/pull/829) [`c2aac69`](https://github.com/knpkv/npm/commit/c2aac696f22073db888290e1106a92d66cfe7ed8) Thanks [@konopkov](https://github.com/konopkov)! - Running jcf-web with no arguments signs you in: reuses the running week view or starts one, opens the browser, and prints the link. `jcf-web serve` keeps the print-only start for services.

## 0.8.6

### Patch Changes

- Updated dependencies [[`3c5bfb7`](https://github.com/knpkv/npm/commit/3c5bfb7fee6e8fb14fe64a28688be752a5cb60b9)]:
  - @knpkv/rly@0.22.0

## 0.8.5

### Patch Changes

- Updated dependencies [[`5373375`](https://github.com/knpkv/npm/commit/53733753079c8b439f1574ceb23cafc9718aba57)]:
  - @knpkv/browser-pairing@0.5.0

## 0.8.4

### Patch Changes

- Updated dependencies [[`70f28c7`](https://github.com/knpkv/npm/commit/70f28c782bc8621513b9255e245533a7baa5d710)]:
  - @knpkv/rly@0.21.0

## 0.8.3

### Patch Changes

- Updated dependencies [[`6644cb7`](https://github.com/knpkv/npm/commit/6644cb74218d7daf7f618f1da69dc30e4aa3d93a), [`4ebe301`](https://github.com/knpkv/npm/commit/4ebe30154220bff53ec507a0d70c5f8f4a543c5a)]:
  - @knpkv/rly@0.20.0
  - @knpkv/jira-clockify@1.9.1
  - @knpkv/browser-pairing@0.4.1

## 0.8.2

### Patch Changes

- Updated dependencies [[`ea0c0ed`](https://github.com/knpkv/npm/commit/ea0c0ed700cb69dd86e56fba425dd16d9869a577)]:
  - @knpkv/rly@0.19.0

## 0.8.1

### Patch Changes

- Updated dependencies [[`7267362`](https://github.com/knpkv/npm/commit/72673622a770d5b40c695fe13b36a82f80e78cf4), [`8af4c75`](https://github.com/knpkv/npm/commit/8af4c7569dc195201e29dbf902b6bb221ec78f84), [`eb2ddfd`](https://github.com/knpkv/npm/commit/eb2ddfd124b3e8805d886fa26c178aa59231f1b4)]:
  - @knpkv/rly@0.18.0

## 0.8.0

### Minor Changes

- [#545](https://github.com/knpkv/npm/pull/545) [`391e9e3`](https://github.com/knpkv/npm/commit/391e9e3e5a66ebc770264222e51e10e1983bf2eb) Thanks [@konopkov](https://github.com/konopkov)! - The agent conversation no longer moves while the agent works. Below 1100px the sheet has a fixed height, and new output scrolls inside it. A read's progress sits below the conversation, so the conversation stays put when the progress goes. On a short window, such as a laptop at 200% zoom, the sheet uses the full height. The masthead status keeps room for its longest wording, so the page no longer re-wraps as the status changes. The editor picks layers with the same buttons as the calendar, instead of browser checkboxes, and its note grows with what you type, with no resize grip. A failed read is stated once, in the alert; the totals line just says how old the totals are. After a failed or cancelled read, the agent conversation stops saying it is waiting.

- [#542](https://github.com/knpkv/npm/pull/542) [`fc2ccc3`](https://github.com/knpkv/npm/commit/fc2ccc38179d3a0a0c89c55b7adf0d6ba6638ecc) Thanks [@konopkov](https://github.com/konopkov)! - The week view says what is missing instead of showing zeros, and a signed-out tab can get back in:

  - A tab without a valid session shows one screen naming `jcf web login`, instead of the whole app with zeros, enabled controls and three red panels. A link pasted into that tab signs it in. An expired link in the address bar no longer signs out a tab whose session is still valid.
  - `jcf web login` (or `jcf-web login`) asks the running jcf-web for a fresh one-time link, so a second browser or an expired tab no longer needs a restart. jcf-web leaves its address and a control token in `~/.jcf/web.json` (owner-only) while it runs, and removes it on exit.
  - A system that is not connected reads "— Not connected. Run jcf auth jira token" (or the Clockify command) in the week totals, never "nothing saved". Its saved layer is hidden, and it is never a write target. With nothing connected, the page shows one panel naming both commands.
  - With no session folder chosen, the empty state says so and names the setting, instead of offering a Scan sessions that cannot find anything. The empty-state copy names only the connected systems.
  - `pnpm --filter @knpkv/jcf-web start` works in the workspace (it runs the server with `tsx`), and `test:pack` checks it.

### Patch Changes

- [#699](https://github.com/knpkv/npm/pull/699) [`192e70e`](https://github.com/knpkv/npm/commit/192e70e46108974287865d3ec0c379aa4c418055) Thanks [@konopkov](https://github.com/konopkov)! - Ticket keys that are wider than their calendar block end in "…" again instead of being cut off mid-character, and a packed stretch's heading is a full-width target at least 24px tall.

- [#687](https://github.com/knpkv/npm/pull/687) [`ab6b732`](https://github.com/knpkv/npm/commit/ab6b7329bcc49337a658abaaf708fba2ce9ced44) Thanks [@konopkov](https://github.com/konopkov)! - Browser builds now target Chrome 123, Edge 123, Firefox 120 and Safari 17.6, the floor the CSS already relies on for `light-dark()` and `safe` alignment. Before, they targeted Vite's default (Chrome 111, Safari 16.4), so Lightning CSS rewrote `light-dark()` into its custom-property polyfill. Built CSS now keeps `light-dark()` native. For `@knpkv/rly` consumers, the published stylesheet assumes those browsers.
- Updated dependencies [[`fc2ccc3`](https://github.com/knpkv/npm/commit/fc2ccc38179d3a0a0c89c55b7adf0d6ba6638ecc), [`8f49d5b`](https://github.com/knpkv/npm/commit/8f49d5bafad19c7e3163538f7acb2f0f7de4d2d1), [`0848452`](https://github.com/knpkv/npm/commit/0848452bb7faecbf71c207648b430b895429da32), [`1cecd7c`](https://github.com/knpkv/npm/commit/1cecd7c454fdbdf042f7a3fd25a200805500881f), [`48830f8`](https://github.com/knpkv/npm/commit/48830f89057919d23ca408192cb68ac1893c8e96), [`799414f`](https://github.com/knpkv/npm/commit/799414f37422e7aeaf0a36bb80d8d878d75f5a10), [`2540508`](https://github.com/knpkv/npm/commit/2540508d00dc60c3842817df8ca37ce6c6a6179b), [`0848452`](https://github.com/knpkv/npm/commit/0848452bb7faecbf71c207648b430b895429da32), [`1902d84`](https://github.com/knpkv/npm/commit/1902d84417dc050cd7fe7a2472071275424f1e4f), [`ab6b732`](https://github.com/knpkv/npm/commit/ab6b7329bcc49337a658abaaf708fba2ce9ced44)]:
  - @knpkv/jira-clockify@1.8.0
  - @knpkv/rly@0.17.0

## 0.7.0

### Minor Changes

- [#598](https://github.com/knpkv/npm/pull/598) [`0360454`](https://github.com/knpkv/npm/commit/0360454dd4c280b982615173923bb42e93aa2569) Thanks [@konopkov](https://github.com/konopkov)! - jcf no longer reports success for writes that failed, and no longer falls back silently. `ConfigService.set` fails with `ConfigUnreadable` when `~/.jcf/config.json` cannot be read (instead of overwriting it with defaults) and with `ConfigNotSaved` when it cannot be written. `ClockifyAuth.save` fails with `ClockifyKeyNotSaved` when the key cannot be written or made owner-only. A Clockify project or tag that cannot be looked up while starting a timer, an unreadable state, cache or config file, and a Jira identity or search failure keep their fallback but log a warning naming what was dropped and why. Saving defaults during `timer start` or `timer stop` reports a failure without stopping the timer. In jcf-web, a settings save that fails now answers with the reason instead of a generic error.

### Patch Changes

- [#673](https://github.com/knpkv/npm/pull/673) [`a1085a1`](https://github.com/knpkv/npm/commit/a1085a1c000e326e1bb718179df4d590952360b0) Thanks [@konopkov](https://github.com/konopkov)! - The week view uses logical properties and rem sizes, so it mirrors under right-to-left text and follows the browser's font size; hover styles apply only to a fine pointer, a packed stretch opens from its head on touch, and keyboard focus on the entry editor shows the focus ring.
- Updated dependencies [[`0360454`](https://github.com/knpkv/npm/commit/0360454dd4c280b982615173923bb42e93aa2569), [`69b015c`](https://github.com/knpkv/npm/commit/69b015cb21c15723688acff8a22515fdc4cd09d6), [`67f7ea1`](https://github.com/knpkv/npm/commit/67f7ea1a5e3c0281da1d627fce940975e2db0cf4), [`f5f5fd9`](https://github.com/knpkv/npm/commit/f5f5fd98dcea7b7df1b226043e89ffb6decaffad), [`ce3234a`](https://github.com/knpkv/npm/commit/ce3234a201e3336b17f22219c8215d11eecc3408), [`4a41bf8`](https://github.com/knpkv/npm/commit/4a41bf82e327ec66a5df1202920f08e8e51554a4), [`e584518`](https://github.com/knpkv/npm/commit/e584518c9c98186e331a9962c4c6347c470cb3c5), [`d476bb0`](https://github.com/knpkv/npm/commit/d476bb0b2e2399c72eb2cd7b8c6005d833464598), [`4ed3921`](https://github.com/knpkv/npm/commit/4ed39215d9d61071d6ce040b5a5cac77db963327), [`765e850`](https://github.com/knpkv/npm/commit/765e850895d4edc16a75b3af072f71d527ad0b8c)]:
  - @knpkv/jira-clockify@1.7.0
  - @knpkv/rly@0.16.0

## 0.6.6

### Patch Changes

- Updated dependencies [[`dfa2d94`](https://github.com/knpkv/npm/commit/dfa2d94ea207baeb281ef222c7d28cf98e4962bb), [`5d21796`](https://github.com/knpkv/npm/commit/5d21796fb856fba44a32395e316a6bd95ecdbdd6), [`aa41111`](https://github.com/knpkv/npm/commit/aa411113b76d81637f7af356bf04054246aa30ab), [`3ddf05b`](https://github.com/knpkv/npm/commit/3ddf05baa285beebba1ebe99bd2458434a613015)]:
  - @knpkv/rly@0.15.0

## 0.6.5

### Patch Changes

- [#593](https://github.com/knpkv/npm/pull/593) [`dd7a33a`](https://github.com/knpkv/npm/commit/dd7a33a7377370f381ba67d4eb4f9e2bb4961597) Thanks [@konopkov](https://github.com/konopkov)! - Text no longer jumps when Geist loads. rly's font stacks fall back to metric-matched Arial, Liberation Sans or Arimo faces (and Courier New, Liberation Mono or Cousine for mono), sized per weight, so lines break and rows stand the same height before and after the swap wherever glyphs are placed at subpixels (desktop Chrome on Linux as measured, and the usual macOS and Windows defaults); a Linux desktop set to full hinting can still move text slightly. Reading measures and title widths are set in `em` (at the weight each is drawn in) rather than `ch`, whose size follows the font's "0" and changed by 16% on the swap. Product shells preload the Geist file their stylesheet loads, and review's offline guide no longer hides the page until its fonts are ready.

- [#639](https://github.com/knpkv/npm/pull/639) [`c33ead7`](https://github.com/knpkv/npm/commit/c33ead79cfcbcdb16bbb468229e5a35454e05998) Thanks [@konopkov](https://github.com/konopkov)! - The web app preloads Geist Mono as well as Geist, so ids and code text paint in the right face sooner and don't re-wrap a line when the font arrives.
- Updated dependencies [[`dd7a33a`](https://github.com/knpkv/npm/commit/dd7a33a7377370f381ba67d4eb4f9e2bb4961597), [`ae23e4d`](https://github.com/knpkv/npm/commit/ae23e4d56302af2916e5655e27736bb954e525ae), [`c15ee76`](https://github.com/knpkv/npm/commit/c15ee763636ef1d8f006ddd31c71df771748f9db)]:
  - @knpkv/rly@0.14.0

## 0.6.4

### Patch Changes

- Updated dependencies [[`26bc385`](https://github.com/knpkv/npm/commit/26bc385b4fafdffaf246cbdfa06995b3ecf66047)]:
  - @knpkv/rly@0.13.0

## 0.6.3

### Patch Changes

- [#581](https://github.com/knpkv/npm/pull/581) [`c22e8ae`](https://github.com/knpkv/npm/commit/c22e8ae0c55a50e9c1edbd46a1cd18108f62e4fa) Thanks [@konopkov](https://github.com/konopkov)! - Mark existing silent fallbacks (failures turned into success without a log) with a follow-up lint suppression. No behaviour change.
- Updated dependencies [[`c22e8ae`](https://github.com/knpkv/npm/commit/c22e8ae0c55a50e9c1edbd46a1cd18108f62e4fa)]:
  - @knpkv/jira-clockify@1.6.2
  - @knpkv/rly@0.12.1

## 0.6.2

### Patch Changes

- [#575](https://github.com/knpkv/npm/pull/575) [`655f010`](https://github.com/knpkv/npm/commit/655f010c2bb14b4118d81c60025ac64006b73f1c) Thanks [@konopkov](https://github.com/konopkov)! - Focus rings match rly's: a solid 2px outline in the focus colour, 2px outside the control, from `--rly-focus-ring-width` and `--rly-focus-ring-offset`. Hand-rolled 1px to 3px rings, rings in agent, service or text colours, tinted halos and box-shadow rings are gone. Rings inside clipped containers pull the ring width inside.

- [#570](https://github.com/knpkv/npm/pull/570) [`c45b069`](https://github.com/knpkv/npm/commit/c45b069af37c78464332907fcb5cbe5903abf8a9) Thanks [@konopkov](https://github.com/konopkov)! - Executables linked from the repository (`pnpm link --global`, or `node dist/...`) run under plain Node: workspace packages resolve to their build output instead of TypeScript sources. Published `@knpkv/codecommit-core` now serves its `Domain.js`, `CacheService.js` and `SandboxService.js` subpaths; the last two resolved to files that do not exist before.
- Updated dependencies [[`4965043`](https://github.com/knpkv/npm/commit/4965043541a324f630b847ed4d852b6722f6efe6), [`c45b069`](https://github.com/knpkv/npm/commit/c45b069af37c78464332907fcb5cbe5903abf8a9)]:
  - @knpkv/rly@0.12.0
  - @knpkv/jira-clockify@1.6.1

## 0.6.1

### Patch Changes

- Updated dependencies [[`0573403`](https://github.com/knpkv/npm/commit/057340343fcc727fd0c56329d840a668170376ad), [`d76d2d8`](https://github.com/knpkv/npm/commit/d76d2d8af1e266a88414a36e0d41ad27fa143b7d), [`6d215b2`](https://github.com/knpkv/npm/commit/6d215b2fa9bb3e98f447efbbddcb299c41a4efc5)]:
  - @knpkv/jira-clockify@1.6.0
  - @knpkv/rly@0.11.0

## 0.6.0

### Minor Changes

- [#526](https://github.com/knpkv/npm/pull/526) [`6f39f65`](https://github.com/knpkv/npm/commit/6f39f658230a1fa069ea763fb05780fdab530ed8) Thanks [@konopkov](https://github.com/konopkov)! - The week page reads as one tool. The header names the product, says when the week was last read and offers the rly theme menu. Toolbar controls stay in groups that wrap together, so no button sits alone on a row or breaks its label. The week, its totals and its layer toggles share one bordered region. Saved time is named in words, with no coloured side stripes. The side column says what to do when nothing is open. A failed read or write appears inside the open editor instead of covering the page header. Dates and hours meet 4.5:1 contrast. The quick-approve control is 32px. Labels use commas instead of middots.

### Patch Changes

- Updated dependencies [[`c93baf2`](https://github.com/knpkv/npm/commit/c93baf29bba9d67ffc4938ce0b0ada533260fddc)]:
  - @knpkv/rly@0.10.0

## 0.5.0

### Minor Changes

- [#483](https://github.com/knpkv/npm/pull/483) [`da0e5ff`](https://github.com/knpkv/npm/commit/da0e5ff70ec5926beaeceff060a37b2b0f27b6f9) Thanks [@konopkov](https://github.com/konopkov)! - Discover every worked ticket from Claude Code and Codex sessions.

  Presence is now a supervised turn: a typed prompt, including one queued while the agent was busy, opens a turn and the agent's work inside it counts until the turn ends, a task notification or auto-continuation takes over, or the idle cap passes. Task notifications, auto-continuations and `isMeta` lines no longer count as typed. Legacy Codex tool-call response items keep a turn alive. `decodeTranscript` now requires `idleCapMs`; `decodeSessionLines` and `SessionLine` are new.

  Parallel stretches no longer drop tickets: every attributed ticket keeps a share, overlapping short tickets stay co-owners, and the web calendar shows suggestions down to Jira's one-minute minimum. When minutes are scarce, open-sprint tickets assigned to you rank first, then tickets not yet logged that day; the same facts appear as tie-breakers in the attribution prompt. Inside one unbroken stretch each ticket now gets a single block, ordered by first activity and packed with no gaps; a ticket that cannot reach a minute folds into the one ranked above it.

  Ignore a ticket in every week with `jcf config set session-ignore <KEY>` or the web's Ignore button, and restore it from the Ignored tickets list. An ignored ticket is never suggested or offered to the attribution agent; a branch or path match to it falls through to the session's other candidates, and its parallel time goes to the tickets it ran alongside. Reports carry its raw time as `ignored`. In the web calendar, back-to-back short suggestions show as one card per stretch, and the page uses the full window width.

  An orchestrating session nothing else places is split across the open-sprint tickets it mentions, by mention count, per active stretch (new attribution signal `split`); deterministic reads such as `jcf watch` leave it unplaced. The web lists low-confidence matches with a "Log as" action, and saved entries can be deleted or moved to another ticket; a delete releases its session claim so the time is suggested again, and a move carries the claim to the replacement. `SavedEntries` gains `remove` and an optional `ticketKey` on update.

  Quick approvals are confirmed in batches of up to fifty under one provider re-read (new `/api/rows/confirm-batch`), Jira worklogs are read eight issues at a time, and idempotent Jira reads retry a dropped connection twice, so a long queue no longer waits on one full re-read per approval.

  A provider window that needs manual review no longer fails a read: proposals carry a per-provider `writeBlocked` hold, the web shows the hold and disables writes to held providers, and writes keep refusing.

  Ticket moves persist a replacement intent before creating provider time. Uncertain or partial moves stay held across restart and cannot create another replacement on retry; a verified pair can be resolved by explicitly deleting either entry. Ordinary replacements retain their verified ID and start so extending a reviewed window does not mistake the move for unknown earlier time. The private source ledger upgrades to version 5 while retaining existing claims and holds.

  Breaking (`@knpkv/clockify-api-client`): `TimeEntryWithRatesDtoV1.costRate` and `hourlyRate` are now `RateDtoV1 | null`, matching the live API, which returns `null` when no rate applies.

### Patch Changes

- [#511](https://github.com/knpkv/npm/pull/511) [`02308ab`](https://github.com/knpkv/npm/commit/02308ab1fba5cda21939057ccefdbdd6875031bc) Thanks [@konopkov](https://github.com/konopkov)! - A work-description suggestion that arrives while you are already in the note field now lands selected, so your first keystroke replaces it instead of being appended to it.

- [#493](https://github.com/knpkv/npm/pull/493) [`e45eba3`](https://github.com/knpkv/npm/commit/e45eba30991dc662b7a8b09506d2d85b878fec97) Thanks [@konopkov](https://github.com/konopkov)! - `@knpkv/browser-pairing/owner-session` adds `serveWithBootstrapUrl(server, onReady)`. It runs a server layer, waits until it is listening, hands its bootstrap URL to `onReady`, and keeps serving. A launch that fails before it is listening fails without announcing a URL, and a failing `onReady` stops the server. `agent-usage serve`, `jcf-web` and `codecommit-web` now start their servers through it instead of three copies of that code. `@knpkv/codecommit-web` also exports `serveCodeCommit(options)` (`hostname`, `port`, `onReady`), the start sequence its own entry uses.
- Updated dependencies [[`28c22ae`](https://github.com/knpkv/npm/commit/28c22ae49825b06472c0d35aa9d7ef92ed5748ff), [`da0e5ff`](https://github.com/knpkv/npm/commit/da0e5ff70ec5926beaeceff060a37b2b0f27b6f9), [`934843b`](https://github.com/knpkv/npm/commit/934843bbcea57cbf3266fce950c020733046cac1), [`148daa6`](https://github.com/knpkv/npm/commit/148daa6be147dca74bc642bd552b603deb760eae), [`4e8f346`](https://github.com/knpkv/npm/commit/4e8f346b926b859ea2b3be07ec7dc6cb77ca8e76), [`e57bb6d`](https://github.com/knpkv/npm/commit/e57bb6db1b393dbff8e116573cf2db23992c1cf4), [`7df3dbb`](https://github.com/knpkv/npm/commit/7df3dbb9875ab31f369351df2de898b36d40e613), [`8924289`](https://github.com/knpkv/npm/commit/89242895271072b83185d6cc02376b2c56830f6a), [`f8d2612`](https://github.com/knpkv/npm/commit/f8d2612e09b20974dd8eccc8ff197bb072c40cbf), [`e45eba3`](https://github.com/knpkv/npm/commit/e45eba30991dc662b7a8b09506d2d85b878fec97)]:
  - @knpkv/jira-clockify@1.5.0
  - @knpkv/rly@0.9.0
  - @knpkv/browser-pairing@0.4.0

## 0.4.2

### Patch Changes

- Updated dependencies [[`487f2ba`](https://github.com/knpkv/npm/commit/487f2ba4fdb585f0cd0b2ab96fd4eeedce9da10d)]:
  - @knpkv/rly@0.8.0

## 0.4.1

### Patch Changes

- Updated dependencies [[`d5ee299`](https://github.com/knpkv/npm/commit/d5ee299ce3fa5584f2f54051009828af4a26fe4b)]:
  - @knpkv/rly@0.7.0

## 0.4.0

### Minor Changes

- [#468](https://github.com/knpkv/npm/pull/468) [`0fef7fb`](https://github.com/knpkv/npm/commit/0fef7fb84162380cf1f713ed40e98a5ccbdde804) Thanks [@konopkov](https://github.com/konopkov)! - Serve the built client with Effect's `HttpStaticServer` instead of three hand-rolled routers. jcf-web and agent-usage export `staticClient(root)` from `server/HttpApplication.js` in place of `isWithinDirectory`; jcf-web also exports `apiApplication` and `StaticRouter`, the two halves `application` merges, so a host can give the static client its own FileSystem. Visible changes: responses carry `Cache-Control: no-cache` plus ETag/304 and byte-range support, content types include a charset, only extensionless HTML navigations fall back to `index.html` (a missing `*.js` or an index-less directory is now 404), and a malformed percent-encoded path is a 404 (previously 500 in jcf-web and codecommit-web, 400 in agent-usage). codecommit-web's traversal guard no longer accepts sibling directories that share the client directory's name prefix.

## 0.3.0

### Minor Changes

- [#466](https://github.com/knpkv/npm/pull/466) [`f93ed3f`](https://github.com/knpkv/npm/commit/f93ed3f800ff7633c58389b27d3d6e99ff553fd0) Thanks [@konopkov](https://github.com/konopkov)! - Use the shared `@knpkv/browser-pairing/owner-session`. The `OwnerSession` module now exports `makeOwnerSession` and `ownerSessionAuthLayer` (agent-usage also `mintBootstrapUrl`); the secrets contract, bootstrap router and loopback helpers come from the shared module, and `makeServer`'s `ready` resolves with the bootstrap URL.

  BEHAVIOUR: `JCF_WEB_PUBLIC_ORIGIN` / `AGENT_USAGE_PUBLIC_ORIGIN` with a path, query or fragment now fails at startup instead of being stripped.

### Patch Changes

- Updated dependencies [[`f93ed3f`](https://github.com/knpkv/npm/commit/f93ed3f800ff7633c58389b27d3d6e99ff553fd0)]:
  - @knpkv/browser-pairing@0.3.0

## 0.2.0

### Minor Changes

- [#452](https://github.com/knpkv/npm/pull/452) [`755eafa`](https://github.com/knpkv/npm/commit/755eafab8c0bc3e82b00e2dd27c68d669a1de87e) Thanks [@konopkov](https://github.com/konopkov)! - Upgrade to Effect 4.0.0 stable. `effect` and every `@effect/*` dependency or peer dependency now require `4.0.0`; imports move from the removed `effect/unstable/*` paths to `effect/*`.

- [#376](https://github.com/knpkv/npm/pull/376) [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183) Thanks [@konopkov](https://github.com/konopkov)! - Make the web week responsive with a mobile agenda, Rly fields and status panels,
  keyboard-accessible manual entries, and an editor beside the desktop calendar.

  Stream actual read stages, attribution counts and detailed status to the browser.
  Allow cancellation and replacement of reads without letting older results replace
  the selected week. Validate streamed responses before displaying their plans.

  Single-system weeks no longer show false disagreement warnings, and clicking logged
  time no longer opens a manual entry.

  Return the declared HTTP status for expired plans and rejected proposals instead
  of treating their union as a generic server error.

  After web writes, refresh only provider totals and running-timer exclusions using
  the retained session evidence. Release navigation after the write, preserve the
  remaining gap on partial writes, and retry totals without another attribution run.

  Stream visible agent activity and structured answer fragments during ticket
  matching, with bounded browser history and cancellation.

  Show each agent batch as a read-only conversation, with its supplied request above
  the streaming response. Keep both after loading and totals-only refreshes, including
  providers that return a final answer without partial text. Format complete JSON
  responses for reading and preserve partial text as it arrives.

  Show Jira and Clockify as independent calendar layers with separate saved and
  suggested totals. Keep both providers visible when they record the same interval;
  layer switches do not repeat week reads.

  Restore retained week/scope plans on reload and refresh provider totals. Only explicit
  Rescan sessions actions reread transcripts and run attribution. Keep six plans in
  server memory. When none is retained, show saved provider entries and allow manual
  logging without reading sessions; an explicit scan restores suggestions.
  Offer that scan directly from the missing-suggestions message.

  Preview writes immediately with Effect Atom and settle Jira and Clockify separately.
  Roll back failed entries and retain successful writes through a failed totals refresh.

  Retain unkeyed Clockify entries as calendar time and include them in totals.
  Separate suggestions into no-overlap and overlapping layers, checking time against
  only the selected provider layers. Preserve whole blocks when changing categories.

  Centralize review reads, optimistic settlement and freshness in an Effect
  Atom module with controlled transport tests. Project calendar layers and placements in
  one pure module, accounting for minimum drawn height and overnight weekend entries.

  Remove the unplaced-hours and weak-attribution sections from the web week view.
  Remove provider-behind labels from saved calendar and agenda entries.
  Align layer headings, buttons and captions even when labels wrap or a provider is hidden.
  Keep the editor scoped to the clicked block; remove the block checklist and whole-day selection.
  Hide suggestions below 15 minutes of credit, wall duration or selected-provider remaining
  time, including restored scans. Preserve short saved provider records and original block
  indexes. Prioritize ticket keys over source labels in narrow calendar cards.
  Suggest editable work descriptions when a block opens, using retained session evidence and
  the selected agent. Cache requests per row and settings, preserve edited or deliberately
  cleared drafts across block selection, and reject stale responses. Keep approval available
  while a description is pending; writes never trigger hidden description generation.

  Use selected provider layers as write targets too. Hidden Jira or Clockify layers
  cannot receive approval or manual writes, including from an already-open editor.

  Expose web controls for the session-agent provider, model and effort that save the
  choice without starting a scan, and stream visible activity from either provider.

  Add Quick approve mode with immediate queued slots and a five-second Undo window.
  Keep subsequent suggestions selectable while provider writes run serially, then
  refresh totals once the queue drains. Cancel unsent approvals on Undo or disposal;
  retain successful provider results and roll back failures. Recheck selected layers
  before dispatch so hiding a provider cannot send a queued write to it.

  Keep the visible calendar time fixed through optimistic saves, editor close and totals
  refresh. Reserve the desktop editor column, float compact save/refresh feedback, and
  keep the narrow-screen editor within 75% of the viewport. Restore keyboard focus without
  scrolling, including when a saved suggestion disappears.

  Add a separate + button to each calendar and agenda suggestion for immediate queued
  approval with the current provider layers, default note and five-second Undo. Keep
  ordinary card clicks unchanged and allow more + approvals during queued writes.
  Float the bounded queue without shifting the calendar; retain usable sibling action
  targets and collision spacing for short suggestions.

  Move scan progress, stage details and live and completed agent conversations into the calendar's right panel, with
  Close, Escape and a reopen action. Keep the narrow-screen conversation bounded and
  preserve the calendar position when opening or closing it.

  Show progress beside the work-description field while the agent prepares its text,
  keeping typing and approval available throughout.

  Use multiline work-description fields in both entry forms. Make No overlap, Overlap
  and All exclusive suggestion filters while keeping Jira and Clockify independently selectable.

  Open saved Jira and Clockify entries, including unkeyed Clockify time, in the editor.
  Update their exact whole-entry times and multiline descriptions with optimistic
  replacement and rollback. Retain successful changes and rebuild totals locally before
  refreshing provider data. Reject stale refreshes, scans, provider snapshots and browser
  drafts using opaque entry revisions; unchanged totals refreshes preserve valid drafts.
  Generate descriptions explicitly from individually overlapping retained session evidence,
  preserving ticket prefixes and edits made during generation.

  Keep empty-week scan actions beside the desktop calendar and below it on mobile.

- [#376](https://github.com/knpkv/npm/pull/376) [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183) Thanks [@konopkov](https://github.com/konopkov)! - Allocate overlapping ticket credit into sequential blocks with the configured dwell floor, selecting the strongest tickets when fewer blocks fit. Keep actual active duration, idle gaps and standalone short work without inventing time. Reserve unplaced shares before scheduling known tickets so changing shares cannot fragment the calendar into sub-minute blocks.

  Share proposed worklog selection, sizing and provider anchoring through one pure module so preview and confirmation cannot disagree.

  Return exact written segments for partial provider outcomes and retain a stable source-block identity
  when scheduling moves a block. JCF web uses those contracts to settle disjoint optimistic entries,
  prevent corrected-ticket blocks from reappearing after a restart, reopen time removed by a saved-entry
  duration edit or verified deletion, and share one machine writer guard with `jcf watch`. Corrected
  session writes now retain their private provider-entry-ID binding across description edits and source
  suffix removal; uncertain creates and unlinked earlier entries require manual recovery instead of an
  automatic repeat.

- [#376](https://github.com/knpkv/npm/pull/376) [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183) Thanks [@konopkov](https://github.com/konopkov)! - Three things a week view needed to be usable on a real week.

  **Write one block, not the whole day.** Clicking a proposable block on the calendar now offers that
  stretch — `20:52–21:32`, its own forty minutes — with the row's other blocks one tick away in the
  panel, and the amount following whatever is ticked. A confirmation names block _positions_ of a plan
  the server still holds, never times or durations, so nothing a browser sends can widen a write.

  The arithmetic that makes this safe is worth stating: a side is sized against the row's credit minus
  what it already holds, and the selection only says how much of that room to use now. Sizing against
  the selection instead would report "already logged" for the second block of any row whose first
  block is in — it would read the morning's entry as evidence that the afternoon had been written too.
  Written blocks are anchored to their own start, so accepting the evening stretch files it at 20:52
  rather than after everything else the day holds.

  **Issue titles, everywhere the key appears.** On the calendar block (last line, so a short block
  loses the title rather than the times), in the confirm panel, and in every lane. Null means Jira
  could not be asked, which is said out loud rather than shown as an untitled row.

  **Only your own tickets are offered.** Hours on a ticket Jira assigns to somebody else move to an
  _Assigned to somebody else_ lane: hours still visible, with the assignee, and an `It is mine` button
  that records the exception in `~/.jcf/config.json` so it holds next week too. Nothing is withheld
  when Jira could not answer, or on a Clockify-only week where Jira is out of scope entirely — the
  header says which of those happened.

- [#376](https://github.com/knpkv/npm/pull/376) [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183) Thanks [@konopkov](https://github.com/konopkov)! - The week is a calendar. Hours down, days across, every block at the time it happened: logged entries
  solid, proposable time dashed, overlapping work side by side the way a calendar shows it. Clicking a
  dashed block confirms it; clicking empty space offers a manual entry at the time clicked. A table of
  day totals could say how much, but only this can say when — and when is what a person checks a
  proposal against.

  That needed the engine to stop discarding what it already reads. `compare` walked each Clockify
  entry's real interval and summed it away into day totals; `ReconcileRow.intervals` now carries those
  intervals, labelled with the system that reported them, alongside the totals that remain
  authoritative on how much.

  Reconciliation can now be about one system. `compare` and `proposeFromSessions` take `sides`, and a
  system that is out is not read, not proposed for, and not written to. That is stronger than skipping
  its write: a side nobody read holds an unknown amount, and treating unknown as zero would propose the
  whole day for it. In the browser it is a header choice — both, Jira only, Clockify only — remembered
  per browser, and a Jira-only week makes no Clockify request at all.

  Writes take `targets` to match, and `SideOutcome` gains `Skipped` so a system nobody asked about is
  distinguishable from one that owed nothing. The gap on a skipped side is left exactly as it was, so
  asking for Jira today and both tomorrow writes the Clockify half tomorrow.

- [#376](https://github.com/knpkv/npm/pull/376) [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183) Thanks [@konopkov](https://github.com/konopkov)! - A week of Jira and Clockify time in a browser, with the gaps a Coding Agent's sessions evidence
  offered for confirmation one row at a time. Rows are Issue Keys, columns are the seven days of one
  ISO week, and each cell carries both what the two systems already hold and what is missing — a gap
  only means something next to the time logged around it, which is why `jcf sync reconcile --agent`
  grew a grid rather than a longer list.

  The engine is unchanged and unshared: `@knpkv/jira-clockify`'s own services, config, and write path,
  so a week read here and a reconcile in a terminal derive the same rows from the same evidence.

  A person may overrule the amount and the Issue Key, and nothing else. An amount above the credited
  evidence is refused with the ceiling named; time no session evidences is a manual entry that claims
  no evidence at all. An Issue Key override is re-tallied against the bucket it moves to before
  anything is written. Both overrides are named in the text that lands in both systems.

  Unplaced hours name the directories behind them, and one click turns a directory into a Standing
  Attribution — the repair that makes recurring ticket-less work an ordinary proposal from then on.

  Loopback only, with `@knpkv/codecommit-web`'s owner-session rules: a printed one-time URL, a session
  cookie, an origin check, and a CSRF token on every write.

### Patch Changes

- [#376](https://github.com/knpkv/npm/pull/376) [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183) Thanks [@konopkov](https://github.com/konopkov)! - Serialize every provider write behind one machine writer guard (`WriterGuard`), shared by `jcf watch`, the CLI and the browser, with a typed refusal reason. Hold, rather than recreate, a bound Jira or Clockify entry whose absence the provider cannot prove, and check source and target again after reserving and before the final write. Bind direction-created entries only when the ledger verifies a single target, record Jira's creation time on new bindings (source ledger v4, migrated in place), and render calendar rows by elapsed minutes so DST days line up.
- Updated dependencies [[`adfad78`](https://github.com/knpkv/npm/commit/adfad78662f20b698a2c6d76a70e824c52e22029), [`755eafa`](https://github.com/knpkv/npm/commit/755eafab8c0bc3e82b00e2dd27c68d669a1de87e), [`b2d229d`](https://github.com/knpkv/npm/commit/b2d229d2208fb9e7f2d9dc174ff12d769c5b8225), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`8022091`](https://github.com/knpkv/npm/commit/802209142207593461eaef384d31757f746a2452), [`fa695f0`](https://github.com/knpkv/npm/commit/fa695f0179c67701e468fcedcd07c4b738c9734a), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`acb8b25`](https://github.com/knpkv/npm/commit/acb8b25772cc188a0cc1299a1b591903240cfc7c), [`08a1c42`](https://github.com/knpkv/npm/commit/08a1c42ba3e9c4505919477f8b601262fb07952e), [`6ce5d6a`](https://github.com/knpkv/npm/commit/6ce5d6a1919515b9701ba0f0ec78c01cb408b623), [`fecd5b0`](https://github.com/knpkv/npm/commit/fecd5b05e26df62f87ea0f66f226cefdb685cc59)]:
  - @knpkv/rly@0.6.0
  - @knpkv/browser-pairing@0.2.0
  - @knpkv/jira-clockify@1.4.0
