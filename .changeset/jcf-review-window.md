---
"@knpkv/jira-clockify": minor
---

New `jcf sync review --only <clockify|jira> --since <day> --until <day>`. A session write that held with "Unlinked earlier provider entries need private manual review" had no way to clear: this command lists the earlier entries in the window that no session claims and, after the person types how many there are, marks the window reviewed, so the next reconcile writes. It refuses unless both input and output are a terminal, so an agent or a script cannot read the entries or clear the hold, and it refuses when the entries changed between showing and marking. Entries that carry a session marker no link claims, entries already linked, and entries starting outside the window are shown but not cleared.
