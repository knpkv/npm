---
"@knpkv/codecommit-core": patch
"@knpkv/codecommit-web": patch
---

The permissions page no longer lists approval checks, approver reads and merge-conflict checks as separate settings. Those calls are steps of listing pull requests and always followed the "List PRs" setting, so changing them had no effect. Gates now accept only registered operation names, so a misspelt operation fails to compile.
