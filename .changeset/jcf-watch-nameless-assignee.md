---
"@knpkv/jira-clockify": patch
---

`jcf watch` no longer calls a ticket "unassigned" when Jira names its assignee by account only, in either the not-written or the skipped line. It now says "assigned to somebody else", as `jcf reconcile` does.
