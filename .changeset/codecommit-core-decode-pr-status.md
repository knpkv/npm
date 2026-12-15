---
"@knpkv/codecommit-core": minor
---

Both CodeCommit pull request reads, the listing and the single read, now decode the status CodeCommit reports as `PullRequestStatus`. A status the client does not know, or a missing one, fails the read with `UnknownPullRequestStatus` (inside `AwsApiError`). Before, the listing read it as `CLOSED` and the single read passed it on as text, which the single-PR refresh then threw on. `PullRequestDetail.status` and `DiffablePR.status` are now `PullRequestStatus`.
