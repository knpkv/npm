---
"@knpkv/jira-clockify": minor
"@knpkv/agent-skills": patch
---

`jcf sync reconcile --agent` takes `--ticket <KEY>` to keep only the named Issue Keys and `--yes` to write every offered row without the picker, so an agent with no terminal can log a known ticket set. An empty `--ticket` is a usage error, never "every key", and each confirmed Jira write prints its exact seconds. With `--json --ticket`, the agent is only asked about sessions that mention a requested key: a fast preview, marked `sharingExact: false` and noted on stderr, because time shared with skipped sessions can come out larger or smaller. `--yes` and the picker still ask about every session and only filter the rows, so what they write for a ticket matches a full run. Transcripts are read in 1 MiB chunks instead of 64 KiB, which cuts the read phase by about a fifth.
