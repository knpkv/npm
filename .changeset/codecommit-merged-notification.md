---
"@knpkv/codecommit-core": minor
---

Announce merged pull requests. The AWS client reports a merge as `MERGED`, which the notification diff never matched, and a merged pull request drops off the open listing, so the refresh now announces it from its stale re-read. `PullRequestRepo.writeRead` returns the row it replaced, as `upsert` does. A closed, non-mergeable pull request is announced as closed, not merged, and a merged or closed one no longer reports a mergeability change.
