---
"@knpkv/codecommit-core": patch
---

`CodeCommitPullRequestUrl` accepts links copied from the console's Commits tab (`/pull-requests/<id>/commits`) and a single trailing slash. Before, they were rejected as not a pull request URL.
