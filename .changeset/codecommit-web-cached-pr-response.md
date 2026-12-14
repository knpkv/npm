---
"@knpkv/codecommit-web": minor
---

Derive `CachedPullRequestResponse` from core's cached pull-request row instead of restating it. The search response sends the same values, but the exported schema is stricter: `status` is `"OPEN" | "CLOSED" | "MERGED"` instead of any string, and `approvalUnknownReason` is a required nullable field instead of an optional one.
