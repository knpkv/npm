---
"@knpkv/agent-skills": minor
"@knpkv/agent-usage": minor
"@knpkv/ai-claude": minor
"@knpkv/ai-codex": minor
"@knpkv/ai-runtime": minor
"@knpkv/alchemy-console": minor
"@knpkv/atlassian-common": minor
"@knpkv/bounded-io": minor
"@knpkv/browser-pairing": minor
"@knpkv/capability": minor
"@knpkv/clockify-api-client": minor
"@knpkv/codecommit": minor
"@knpkv/codecommit-core": minor
"@knpkv/codecommit-web": minor
"@knpkv/confluence-api-client": minor
"@knpkv/confluence-to-markdown": minor
"@knpkv/control-center": minor
"@knpkv/control-center-sql": minor
"@knpkv/herdr-connect": minor
"@knpkv/herdr-coordinator": minor
"@knpkv/herdr-fleet": minor
"@knpkv/herdr-hub": minor
"@knpkv/herdr-monitor": minor
"@knpkv/herdr-tailscale": minor
"@knpkv/herdr-usage": minor
"@knpkv/herdr-work": minor
"@knpkv/hub-app": minor
"@knpkv/jcf-web": minor
"@knpkv/jira-api-client": minor
"@knpkv/jira-cli": minor
"@knpkv/jira-clockify": minor
"@knpkv/notify": minor
"@knpkv/notify-codecommit": minor
"@knpkv/notify-core": minor
"@knpkv/notify-jira": minor
"@knpkv/notify-macos": minor
"@knpkv/relay": minor
"@knpkv/relay-product": minor
"@knpkv/review": minor
"@knpkv/rly": minor
"@knpkv/sandbox-pool": minor
---

Upgrade to Effect 4.2.3. `effect` and every `@effect/*` dependency or peer dependency released with it now require `4.2.3`.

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
