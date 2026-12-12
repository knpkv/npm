---
"@knpkv/codecommit-core": minor
---

Read what happened on a CodeCommit pull request. The new `CodeCommitActivityClient` streams an account's repositories, every pull request event (creation, status changes, merges, source updates, approval rule changes, approvals) and every comment, across all pages. Pull request revisions now carry their approval rules with decoded approval pool members. `isCaller`, `isInApprovalPool` and `relationOf` tell whether an ARN is the caller, whether an approval pool entry counts the caller under CodeCommit's pool rules (including role-wide wildcards and `CodeCommitApprovers:` entries), and whether the caller authored or reviews a pull request. An event type CodeCommit adds later arrives as an `Unknown` case instead of failing the stream.

ReadClient now reports an expired or invalid AWS session as `AwsCredentialError` and exhausted throttling as `AwsThrottleError`, where it used to report both as `AwsApiError`. Callers that match on `AwsApiError` to detect these should match the new errors.

The activity client needs the `codecommit:DescribePullRequestEvents` and `codecommit:GetCommentsForPullRequest` IAM actions.
