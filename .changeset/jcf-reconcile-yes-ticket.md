---
"@knpkv/jira-clockify": minor
"@knpkv/agent-skills": patch
---

`jcf sync reconcile --agent` takes `--ticket <KEY>` to keep only the named Issue Keys and `--yes` to write every offered row without the picker, so an agent with no terminal can log a known ticket set. An empty `--ticket` is a usage error, never "every key", and each confirmed Jira write prints its exact seconds. With `--ticket`, the agent is only asked about sessions that mention a requested key, so a narrow run no longer pays for every unplaced session in the window.
