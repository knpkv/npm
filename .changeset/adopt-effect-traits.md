---
"@knpkv/ai-codex": patch
"@knpkv/alchemy-console": patch
"@knpkv/codecommit-core": patch
"@knpkv/confluence-to-markdown": patch
"@knpkv/control-center": patch
"@knpkv/herdr-coordinator": patch
"@knpkv/herdr-hub": patch
"@knpkv/jira-clockify": patch
"@knpkv/notify-core": patch
"@knpkv/sandbox-pool": patch
---

Replace hand-rolled `Option.match` and `Object.fromEntries(Object.entries(...))` helpers with Effect `Option` and `Record` combinators.
