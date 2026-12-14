---
"@knpkv/jira-clockify": minor
---

Declare each list once. `~/.jcf/config.json` is read through one schema with an entry per setting, so a new setting can no longer be saved and then dropped on the next read; an invalid value still falls back to its default alone. `AttributionSignal`, `SupportedAgent` and `SessionOwnership` are now exported literal schemas, and attribution precedence, the `--agent` check and the ownership check read from them. `jcf config set` and `unset`, run bare, list their settings from the subcommands they register.
