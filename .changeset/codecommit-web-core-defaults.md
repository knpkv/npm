---
"@knpkv/codecommit-core": patch
"@knpkv/codecommit-web": patch
---

Take permission and config defaults from their core owners. The permissions list asks the permission service for each operation's state, the API reuses core's permission-state schema, and a fresh or unreadable config (the config list, config save and auto-refresh) falls back to the config schema's own decoding defaults instead of a restated copy.
