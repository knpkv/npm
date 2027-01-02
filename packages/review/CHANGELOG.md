# @knpkv/review

## 0.8.0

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

- Updated dependencies [[`dbe1bb6`](https://github.com/knpkv/npm/commit/dbe1bb6fdbc094668157b466edc32d95ca88e425), [`5d69ec2`](https://github.com/knpkv/npm/commit/5d69ec2e320dda72047edfa69d600a5fbdd1b1c7)]:
  - @knpkv/rly@0.26.0

## 0.7.2

### Patch Changes

- Updated dependencies [[`7ecb2d6`](https://github.com/knpkv/npm/commit/7ecb2d6f3a19d582d286768973a57dbab5786738)]:
  - @knpkv/rly@0.25.0

## 0.7.1

### Patch Changes

- [#1041](https://github.com/knpkv/npm/pull/1041) [`6e6d029`](https://github.com/knpkv/npm/commit/6e6d029fd0979aca90815ab4a0a6d8bed5967887) Thanks [@konopkov](https://github.com/konopkov)! - READMEs open with "Run it on its own": the `npx` command, its port, and what it runs without. Packages with no executable say where they run instead. CodeCommit web no longer claims it needs Bun; only the terminal UI does.

## 0.7.0

### Minor Changes

- [#1020](https://github.com/knpkv/npm/pull/1020) [`7015e2c`](https://github.com/knpkv/npm/commit/7015e2cd1315f80a6198e62c0344bb41cb3d68dd) Thanks [@konopkov](https://github.com/konopkov)! - Review pages name commits by title and time instead of their ids. A commit reads as “Restore the draft on reconnect, 14:18” (with the date when it was not made the day of the reading); the full id is in the tooltip and behind a Copy commit id button.

  - `@knpkv/codecommit-core`: `CodeCommitReadClient.getCommit` reads a commit's title and commit time (`CodeCommitCommitSummary`), gated as the new `getCommit` read operation. It needs `codecommit:GetCommit`. Implementations of `CodeCommitReadClientService` must add the method.
  - `@knpkv/codecommit-web`: the owner API serves `GET /prs/:awsAccountId/:prId/commits/:commitId`, the host contract adds `CodeCommitSummary`, `CodeCommitQuery` and `CodeCommitSummaryResult`, and `CodeHostReads.commit` reads one commit per caller. The Relay findings label no longer prints a short head id; the exact head stays in the context body.
  - `@knpkv/review`: `CommitLabel`, `CommitSummaryProvider`, `useCommitSummaries` and `useCommitWords` from `@knpkv/review/react`, with styles at `@knpkv/review/commit-label.css`. The canvas uses them for its head and still-open lines, without the copy button inside the shrunk drawing.
  - `@knpkv/rly`: a `copy` icon.
  - `@knpkv/herdr-hub`: Code pages read commit titles through `/v1/modules/code/commit`.

### Patch Changes

- [#1029](https://github.com/knpkv/npm/pull/1029) [`bf62e19`](https://github.com/knpkv/npm/commit/bf62e19a1db55acd14169dbd315e694cc9e15e8a) Thanks [@konopkov](https://github.com/konopkov)! - IconButton has an inline size: a 28px box, a 16px icon, and the shared 44px hit area. It stays 28px on a coarse pointer. CommitLabel and the plan id buttons use that size and no longer set their own box. A successful copy says Copied in a polite live region for about 2 seconds, and the button shows a check in the same box. The id stays out of that text.
- Updated dependencies [[`7015e2c`](https://github.com/knpkv/npm/commit/7015e2cd1315f80a6198e62c0344bb41cb3d68dd), [`bf62e19`](https://github.com/knpkv/npm/commit/bf62e19a1db55acd14169dbd315e694cc9e15e8a)]:
  - @knpkv/rly@0.24.0

## 0.6.0

### Minor Changes

- [#984](https://github.com/knpkv/npm/pull/984) [`f878a60`](https://github.com/knpkv/npm/commit/f878a60b1c00f5eda9db72488f749b5b322a6b03) Thanks [@konopkov](https://github.com/konopkov)! - Review canvas, phase 1: `@knpkv/review/canvas` and `@knpkv/review/canvas/react` add the canvas contracts, layout, zoom state and Rly view; the Code host reads a file-level TypeScript import graph and changed parts per revision; the Hub opens it with `view=canvas`.

## 0.5.0

### Minor Changes

- [#935](https://github.com/knpkv/npm/pull/935) [`a4d13af`](https://github.com/knpkv/npm/commit/a4d13af29b77e1b6b6752715799c219fd91070b2) Thanks [@konopkov](https://github.com/konopkov)! - Show recorded reviews and cached discussions on a full Code page with the PR header, checks and stacked pull-request diffs in the hub. Add read-only Review and Conversation views with severity groups, counted lower-priority disclosure, All/Findings/Comments index filters, stable thread links, retained-reading warnings and host-owned retries. Guide selections return to Review until a guide reader is available.

  Persist completed owner reviews with their original revisions. Keep the completed result visible when history cannot be saved, distinguish absent and unreadable history, and preserve Explain output and P0–P4 findings. Add bounded workspace contracts and exported read-only views that preserve recorded provenance, disposition, requirements and deleted comments without inventing missing data.

  Place findings only on matching revisions and verified diff lines; retain separate cards when placement is unavailable. Keep retry and rerun focus inside the workspace, preserve browser history and file selection, and announce accepted read completions without stealing focus.

  Make Rly an optional peer of `@knpkv/review` instead of a runtime dependency, keeping headless contract installs free of the UI dependency tree. Consumers of the React controls, guide placement or guide exports must install `@knpkv/rly` explicitly alongside the React peers.

## 0.4.13

### Patch Changes

- Updated dependencies [[`1ffd400`](https://github.com/knpkv/npm/commit/1ffd4002d82cb981cb203b77c67844002179bcf9)]:
  - @knpkv/rly@0.23.0

## 0.4.12

### Patch Changes

- Updated dependencies [[`3c5bfb7`](https://github.com/knpkv/npm/commit/3c5bfb7fee6e8fb14fe64a28688be752a5cb60b9)]:
  - @knpkv/rly@0.22.0

## 0.4.11

### Patch Changes

- Updated dependencies [[`70f28c7`](https://github.com/knpkv/npm/commit/70f28c782bc8621513b9255e245533a7baa5d710)]:
  - @knpkv/rly@0.21.0

## 0.4.10

### Patch Changes

- Updated dependencies [[`6644cb7`](https://github.com/knpkv/npm/commit/6644cb74218d7daf7f618f1da69dc30e4aa3d93a)]:
  - @knpkv/rly@0.20.0

## 0.4.9

### Patch Changes

- Updated dependencies [[`ea0c0ed`](https://github.com/knpkv/npm/commit/ea0c0ed700cb69dd86e56fba425dd16d9869a577)]:
  - @knpkv/rly@0.19.0

## 0.4.8

### Patch Changes

- Updated dependencies [[`7267362`](https://github.com/knpkv/npm/commit/72673622a770d5b40c695fe13b36a82f80e78cf4), [`8af4c75`](https://github.com/knpkv/npm/commit/8af4c7569dc195201e29dbf902b6bb221ec78f84), [`eb2ddfd`](https://github.com/knpkv/npm/commit/eb2ddfd124b3e8805d886fa26c178aa59231f1b4)]:
  - @knpkv/rly@0.18.0

## 0.4.7

### Patch Changes

- [#687](https://github.com/knpkv/npm/pull/687) [`ab6b732`](https://github.com/knpkv/npm/commit/ab6b7329bcc49337a658abaaf708fba2ce9ced44) Thanks [@konopkov](https://github.com/konopkov)! - Browser builds now target Chrome 123, Edge 123, Firefox 120 and Safari 17.6, the floor the CSS already relies on for `light-dark()` and `safe` alignment. Before, they targeted Vite's default (Chrome 111, Safari 16.4), so Lightning CSS rewrote `light-dark()` into its custom-property polyfill. Built CSS now keeps `light-dark()` native. For `@knpkv/rly` consumers, the published stylesheet assumes those browsers.
- Updated dependencies [[`8f49d5b`](https://github.com/knpkv/npm/commit/8f49d5bafad19c7e3163538f7acb2f0f7de4d2d1), [`0848452`](https://github.com/knpkv/npm/commit/0848452bb7faecbf71c207648b430b895429da32), [`1cecd7c`](https://github.com/knpkv/npm/commit/1cecd7c454fdbdf042f7a3fd25a200805500881f), [`48830f8`](https://github.com/knpkv/npm/commit/48830f89057919d23ca408192cb68ac1893c8e96), [`799414f`](https://github.com/knpkv/npm/commit/799414f37422e7aeaf0a36bb80d8d878d75f5a10), [`2540508`](https://github.com/knpkv/npm/commit/2540508d00dc60c3842817df8ca37ce6c6a6179b), [`0848452`](https://github.com/knpkv/npm/commit/0848452bb7faecbf71c207648b430b895429da32), [`1902d84`](https://github.com/knpkv/npm/commit/1902d84417dc050cd7fe7a2472071275424f1e4f), [`ab6b732`](https://github.com/knpkv/npm/commit/ab6b7329bcc49337a658abaaf708fba2ce9ced44)]:
  - @knpkv/rly@0.17.0

## 0.4.6

### Patch Changes

- [#667](https://github.com/knpkv/npm/pull/667) [`8e2091a`](https://github.com/knpkv/npm/commit/8e2091af22179180f401b7eeb42b578ea785a492) Thanks [@konopkov](https://github.com/konopkov)! - The guide's hover styles no longer stick after a tap, the reading-control checkbox and the usage disclosure take a 44px target, chapter links grow to 44px on touch screens, and the page sizes to the small viewport so a phone's URL bar can't hide its end.

- [#573](https://github.com/knpkv/npm/pull/573) [`aa274d2`](https://github.com/knpkv/npm/commit/aa274d2ef7b40c194acd57d204c158e46992386c) Thanks [@konopkov](https://github.com/konopkov)! - On a phone the guide's "Change guide" and "Review" tabs share one row with the selected tab underlined, instead of stacking as two full-width rows.
- Updated dependencies [[`69b015c`](https://github.com/knpkv/npm/commit/69b015cb21c15723688acff8a22515fdc4cd09d6), [`67f7ea1`](https://github.com/knpkv/npm/commit/67f7ea1a5e3c0281da1d627fce940975e2db0cf4), [`f5f5fd9`](https://github.com/knpkv/npm/commit/f5f5fd98dcea7b7df1b226043e89ffb6decaffad), [`ce3234a`](https://github.com/knpkv/npm/commit/ce3234a201e3336b17f22219c8215d11eecc3408), [`4a41bf8`](https://github.com/knpkv/npm/commit/4a41bf82e327ec66a5df1202920f08e8e51554a4), [`e584518`](https://github.com/knpkv/npm/commit/e584518c9c98186e331a9962c4c6347c470cb3c5), [`d476bb0`](https://github.com/knpkv/npm/commit/d476bb0b2e2399c72eb2cd7b8c6005d833464598), [`4ed3921`](https://github.com/knpkv/npm/commit/4ed39215d9d61071d6ce040b5a5cac77db963327), [`765e850`](https://github.com/knpkv/npm/commit/765e850895d4edc16a75b3af072f71d527ad0b8c)]:
  - @knpkv/rly@0.16.0

## 0.4.5

### Patch Changes

- Updated dependencies [[`dfa2d94`](https://github.com/knpkv/npm/commit/dfa2d94ea207baeb281ef222c7d28cf98e4962bb), [`5d21796`](https://github.com/knpkv/npm/commit/5d21796fb856fba44a32395e316a6bd95ecdbdd6), [`aa41111`](https://github.com/knpkv/npm/commit/aa411113b76d81637f7af356bf04054246aa30ab), [`3ddf05b`](https://github.com/knpkv/npm/commit/3ddf05baa285beebba1ebe99bd2458434a613015)]:
  - @knpkv/rly@0.15.0

## 0.4.4

### Patch Changes

- [#593](https://github.com/knpkv/npm/pull/593) [`dd7a33a`](https://github.com/knpkv/npm/commit/dd7a33a7377370f381ba67d4eb4f9e2bb4961597) Thanks [@konopkov](https://github.com/konopkov)! - Text no longer jumps when Geist loads. rly's font stacks fall back to metric-matched Arial, Liberation Sans or Arimo faces (and Courier New, Liberation Mono or Cousine for mono), sized per weight, so lines break and rows stand the same height before and after the swap wherever glyphs are placed at subpixels (desktop Chrome on Linux as measured, and the usual macOS and Windows defaults); a Linux desktop set to full hinting can still move text slightly. Reading measures and title widths are set in `em` (at the weight each is drawn in) rather than `ch`, whose size follows the font's "0" and changed by 16% on the swap. Product shells preload the Geist file their stylesheet loads, and review's offline guide no longer hides the page until its fonts are ready.
- Updated dependencies [[`dd7a33a`](https://github.com/knpkv/npm/commit/dd7a33a7377370f381ba67d4eb4f9e2bb4961597), [`ae23e4d`](https://github.com/knpkv/npm/commit/ae23e4d56302af2916e5655e27736bb954e525ae), [`c15ee76`](https://github.com/knpkv/npm/commit/c15ee763636ef1d8f006ddd31c71df771748f9db)]:
  - @knpkv/rly@0.14.0

## 0.4.3

### Patch Changes

- Updated dependencies [[`26bc385`](https://github.com/knpkv/npm/commit/26bc385b4fafdffaf246cbdfa06995b3ecf66047)]:
  - @knpkv/rly@0.13.0

## 0.4.2

### Patch Changes

- [#575](https://github.com/knpkv/npm/pull/575) [`655f010`](https://github.com/knpkv/npm/commit/655f010c2bb14b4118d81c60025ac64006b73f1c) Thanks [@konopkov](https://github.com/konopkov)! - Focus rings match rly's: a solid 2px outline in the focus colour, 2px outside the control, from `--rly-focus-ring-width` and `--rly-focus-ring-offset`. Hand-rolled 1px to 3px rings, rings in agent, service or text colours, tinted halos and box-shadow rings are gone. Rings inside clipped containers pull the ring width inside.
- Updated dependencies [[`4965043`](https://github.com/knpkv/npm/commit/4965043541a324f630b847ed4d852b6722f6efe6)]:
  - @knpkv/rly@0.12.0

## 0.4.1

### Patch Changes

- Updated dependencies [[`6d215b2`](https://github.com/knpkv/npm/commit/6d215b2fa9bb3e98f447efbbddcb299c41a4efc5)]:
  - @knpkv/rly@0.11.0

## 0.4.0

### Minor Changes

- [#538](https://github.com/knpkv/npm/pull/538) [`702d855`](https://github.com/knpkv/npm/commit/702d8559efbd781f4f89131ddbe462137a85ba4d) Thanks [@konopkov](https://github.com/konopkov)! - The exported change guide stays inside a phone screen. Long identifiers in the title and chapter names now wrap, and on a phone the reading controls come first, then the guide, then the chapter list. Callouts are flat notes with an even border, named in sentence case. Diagrams sit in a framed, fixed-height panel with a caption bar, so drawing them no longer shifts the page. Their edge labels are readable in the dark theme. Scrolling code blocks can be reached from the keyboard. The Execution disclosure has its own control. Labels use commas and words instead of middots, and sizes come from rly type tokens.

### Patch Changes

- [#546](https://github.com/knpkv/npm/pull/546) [`6940d1b`](https://github.com/knpkv/npm/commit/6940d1b6c88c3b95a3d70ad84a13f011c6fa4017) Thanks [@konopkov](https://github.com/konopkov)! - On a phone, keyboard focus follows the page again: the guide comes first in the markup, then the chapter list, then the reading controls, so Tab from the top no longer jumps to the bottom of the page. On wide screens the chapter list is still the left column.
- Updated dependencies [[`c93baf2`](https://github.com/knpkv/npm/commit/c93baf29bba9d67ffc4938ce0b0ada533260fddc)]:
  - @knpkv/rly@0.10.0

## 0.3.3

### Patch Changes

- Updated dependencies [[`934843b`](https://github.com/knpkv/npm/commit/934843bbcea57cbf3266fce950c020733046cac1), [`148daa6`](https://github.com/knpkv/npm/commit/148daa6be147dca74bc642bd552b603deb760eae), [`4e8f346`](https://github.com/knpkv/npm/commit/4e8f346b926b859ea2b3be07ec7dc6cb77ca8e76), [`e57bb6d`](https://github.com/knpkv/npm/commit/e57bb6db1b393dbff8e116573cf2db23992c1cf4), [`7df3dbb`](https://github.com/knpkv/npm/commit/7df3dbb9875ab31f369351df2de898b36d40e613), [`8924289`](https://github.com/knpkv/npm/commit/89242895271072b83185d6cc02376b2c56830f6a), [`f8d2612`](https://github.com/knpkv/npm/commit/f8d2612e09b20974dd8eccc8ff197bb072c40cbf)]:
  - @knpkv/rly@0.9.0

## 0.3.2

### Patch Changes

- Updated dependencies [[`487f2ba`](https://github.com/knpkv/npm/commit/487f2ba4fdb585f0cd0b2ab96fd4eeedce9da10d)]:
  - @knpkv/rly@0.8.0

## 0.3.1

### Patch Changes

- Updated dependencies [[`d5ee299`](https://github.com/knpkv/npm/commit/d5ee299ce3fa5584f2f54051009828af4a26fe4b)]:
  - @knpkv/rly@0.7.0

## 0.3.0

### Minor Changes

- [#452](https://github.com/knpkv/npm/pull/452) [`755eafa`](https://github.com/knpkv/npm/commit/755eafab8c0bc3e82b00e2dd27c68d669a1de87e) Thanks [@konopkov](https://github.com/konopkov)! - Upgrade to Effect 4.0.0 stable. `effect` and every `@effect/*` dependency or peer dependency now require `4.0.0`; imports move from the removed `effect/unstable/*` paths to `effect/*`.

- [#433](https://github.com/knpkv/npm/pull/433) [`8022091`](https://github.com/knpkv/npm/commit/802209142207593461eaef384d31757f746a2452) Thanks [@konopkov](https://github.com/konopkov)! - Add patch-based diff presentation and a reusable guided review reader with portable HTML export. Guides retain chapter coverage and source-line findings, use Rly presentation, and display attributable token usage, cost, and execution time.

  Accept no-prefix and explicitly configured custom-prefix Git patches, CRLF patch
  records, and copied-file identities. Validate usage subsets and source coordinates,
  and replace stale fix guidance when a finding has status.

  Reject overlapping or surplus hunk records, retain diagram updates during active rendering, and keep source attribution and review-context categories visible. Standalone test commands build the export assets first.

  Preserve recorded cost precision and copied source paths, recognize punctuated code-fence languages, and reject non-UTF-8 path bytes instead of collapsing file identities.

  Require file markers for text hunks, document explicit empty prefixes for ambiguous no-prefix paths, and print both guide and review panels through opt-in tab content retention.
  Retain completed diagrams during print media transitions instead of clearing them for an asynchronous system-theme redraw.
  Measure diagrams outside hidden tabs so theme changes preserve their printable dimensions.

  Reject duplicate or contradictory patch records, isolate diagram failures, and display a supplied comparison base.

  Expose a bundled diagram initializer for embedded guides, with host-owned cleanup, theme updates and print preservation. Retain variable-length code fences and ordered-list continuations; reject mode transitions on absent patch sides.

### Patch Changes

- [#452](https://github.com/knpkv/npm/pull/452) [`af0c0e0`](https://github.com/knpkv/npm/commit/af0c0e09ef9ceabda7fd819bced7eb6d1b33e3c3) Thanks [@konopkov](https://github.com/konopkov)! - Update Mermaid to 12 while keeping guide diagrams on the dagre layout and classic look they rendered with before.
- Updated dependencies [[`adfad78`](https://github.com/knpkv/npm/commit/adfad78662f20b698a2c6d76a70e824c52e22029), [`b2d229d`](https://github.com/knpkv/npm/commit/b2d229d2208fb9e7f2d9dc174ff12d769c5b8225), [`379b029`](https://github.com/knpkv/npm/commit/379b02947180d50d4a40cf4b7723851aa68fc183), [`8022091`](https://github.com/knpkv/npm/commit/802209142207593461eaef384d31757f746a2452), [`fa695f0`](https://github.com/knpkv/npm/commit/fa695f0179c67701e468fcedcd07c4b738c9734a), [`6ce5d6a`](https://github.com/knpkv/npm/commit/6ce5d6a1919515b9701ba0f0ec78c01cb408b623), [`fecd5b0`](https://github.com/knpkv/npm/commit/fecd5b05e26df62f87ea0f66f226cefdb685cc59)]:
  - @knpkv/rly@0.6.0

## 0.2.1

### Patch Changes

- Updated dependencies [[`75ece0a`](https://github.com/knpkv/npm/commit/75ece0ab3d666488bc32820aeef56adb0873cead)]:
  - @knpkv/rly@0.5.0

## 0.2.0

### Minor Changes

- [#387](https://github.com/knpkv/npm/pull/387) [`4ad196f`](https://github.com/knpkv/npm/commit/4ad196f7fe5e6ed68b6646681123bc1f603979fa) Thanks [@konopkov](https://github.com/konopkov)! - Add provider-neutral review contracts, pure runtime state, and controlled profile/result UI.

### Patch Changes

- Updated dependencies [[`94ee004`](https://github.com/knpkv/npm/commit/94ee00487f0595cdc16fd8f1332689eb39ecfaf2)]:
  - @knpkv/rly@0.4.1
