---
"@knpkv/agent-usage": minor
"@knpkv/herdr-usage": patch
---

`@knpkv/agent-usage/limits` exports `isWholeAgentFailure`, the rule that a snapshot labelled `*` is a failure for the whole agent rather than one window. The herdr-usage limits page uses it instead of comparing the label by hand. No behaviour change.
