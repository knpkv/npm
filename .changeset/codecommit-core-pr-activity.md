---
"@knpkv/codecommit-core": minor
---

Read what happened on a CodeCommit pull request. The new `CodeCommitActivityClient` streams an account's repositories, every pull request event (creation, status changes, merges, source updates, approval rule changes, approvals) and every comment, across all pages. Pull request revisions now carry their approval rules with decoded approval pool members. `isCaller` and `relationOf` tell whether an ARN is the caller and whether the caller authored or reviews a pull request.

ReadClient now reports an expired or invalid AWS session as `AwsCredentialError` and exhausted throttling as `AwsThrottleError`, where it used to report both as `AwsApiError`. Callers that match on `AwsApiError` to detect these should match the new errors.

The activity client needs the `codecommit:DescribePullRequestEvents` and `codecommit:GetCommentsForPullRequest` IAM actions.
