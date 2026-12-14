---
"@knpkv/codecommit-core": minor
"@knpkv/codecommit-web": patch
---

The permissions page no longer lists approval checks, approver reads and merge-conflict checks as separate settings. Those calls are steps of reading pull requests and always followed the `getPullRequests` setting in a listing, or `getPullRequest` for a single read, so changing them had no effect. Gates now accept only registered operation names, so a misspelt operation fails to compile. `BuiltinOperation` no longer includes `evaluatePullRequestApprovalRules`, `getPullRequestApprovalStates` or `getMergeConflicts`; `OperationName` still accepts any string.
