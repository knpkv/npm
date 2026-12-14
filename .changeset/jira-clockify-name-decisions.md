---
"@knpkv/jira-clockify": minor
---

Name two decisions once. `ownerPhrase` in `services/IssueFacts` is the one line that says who a ticket that is not yours belongs to, now used by both `jcf sync reconcile` and `jcf watch`. `isInReadScope` in `services/ReconcileService` decides whether a source-ledger record belongs to the provider account a read was made under. Output is unchanged.
