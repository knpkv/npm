---
"@knpkv/control-center": patch
---

Release work no longer colours a status by substring. Jira statuses match whole words and skip a phrase right after "not", "non", "never", "not yet" or a "n't" contraction, so "Unresolved", "Unblocked", "Not Done" and "Not yet ready" are neutral rather than green or red. Pull requests, pipelines, pages, deployments and time entries take their tone from their typed state, so a pull request whose review was never requested is neutral rather than in progress.
