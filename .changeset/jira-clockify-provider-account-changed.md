---
"@knpkv/jira-clockify": minor
---

Name the rule that stops a recorded-time refresh when a provider account changed since the plan was read. `providerAccountChanged` in `services/ReconcileService` says a side changed only when the write touches that side and both reads know its account and they differ; a plan that recorded no accounts is no change. Behaviour is unchanged.
