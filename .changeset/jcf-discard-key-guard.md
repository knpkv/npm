---
"@knpkv/jira-clockify": patch
---

Block the TUI's global keys while the discard confirmation is open. They fired behind it, so `x` could start a stop and `q` could quit with the popup still showing.
