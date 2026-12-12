---
"@knpkv/notify": patch
---

A missing or unreadable token no longer stops the run: its source fails with reason `secret`, told once like any broken source, while the other sources keep telling.
