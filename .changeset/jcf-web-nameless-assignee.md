---
"@knpkv/jcf-web": minor
---

The "Assigned to somebody else" list no longer calls a ticket unassigned when Jira omits its assignee's name. Each not-mine row now carries `assignment` (`other-assignee` or `unassigned`), decided from the account rather than from the display name.
