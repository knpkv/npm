---
"@knpkv/agent-usage": minor
---

`Model` exports `WHOLE_AGENT_LABEL` and `isWholeAgentFailure`, which name the source-wide failure reading (label `*`). Report, the limits model and the usage charts now use them in place of comparing the label by hand. The `LimitSnapshot` documentation is back on `LimitSnapshot`. No behaviour change.
