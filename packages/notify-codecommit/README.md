# @knpkv/notify-codecommit

An AWS CodeCommit source for [`@knpkv/notify-core`](../notify-core).

- Pull requests you opened or are asked to review, in every repository of each account.
- Tells new comments, replies, approvals and revocations, pushed commits, merges, closes and reopens.
- Your own actions are recognised by caller identity (the same SSO session in another role counts as you) and never told.
- A pull request you were told about is still read for a day after it merged or closed, so the merge itself is told.

Each account is a named AWS profile and region; credentials come from the profile, SSO included.

```ts
import { CodeCommitActivityClient, CodeCommitReadClient } from "@knpkv/codecommit-core/ReadClient.js"
import { makeCodeCommitSource } from "@knpkv/notify-codecommit"

const source =
  yield *
  makeCodeCommitSource({
    accounts: [{ profile: "work", region: "eu-west-1" }]
  })
// needs CodeCommitReadClient and CodeCommitActivityClient
```

An expired session fails the poll with reason `auth:<profile>` and the fix `aws sso login --profile <profile>`, so it is told once rather than every run.
