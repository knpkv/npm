# @knpkv/notify-codecommit

An AWS CodeCommit source for [`@knpkv/notify-core`](../notify-core).

- Pull requests you opened or are asked to review, in every repository of each account.
- Tells new comments, replies, approvals and revocations, pushed commits, merges, closes and reopens.
- Your own actions are recognised by caller identity (the same SSO session in another role counts as you) and never told.
- A pull request you were told about is still read for a day after it merged or closed, so the merge itself is told.

Each account is a named AWS profile and region; credentials come from the profile, SSO included. `makeCodeCommitSources` gives one source per account, so an expired profile is told alone while the others keep telling; `makeCodeCommitSource` reads every account as one source. Only pull requests you follow have their activity read.

```ts
import { CodeCommitReadAccount } from "@knpkv/codecommit-core/ReadClient.js"
import { makeCodeCommitSources } from "@knpkv/notify-codecommit"
import { Schema } from "effect"

const account = Schema.decodeSync(CodeCommitReadAccount)({ profile: "work", region: "eu-west-1" })
const sources = yield * makeCodeCommitSources({ accounts: [account] })
// needs CodeCommitReadClient and CodeCommitActivityClient
```

An expired session fails the poll with reason `auth:<profile>` and the fix `aws sso login --profile <profile>`, so it is told once rather than every run.
