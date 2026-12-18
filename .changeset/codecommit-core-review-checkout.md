---
"@knpkv/codecommit-core": minor
---

`CodeCommitPullRequestLocator` and `CodeCommitPullRequestUrl` now reject `.` and `..` as a repository name, so a locator joined into a path cannot leave its folder.

`ReadClient` exports `resolvePullRequestAccount`, which finds the configured account that holds the pull request a console URL names. It checks each enabled account in the URL's region and returns `found` or `ambiguous`. If none holds it, it fails with `PullRequestAccountSignInRequiredError` when a profile needs `aws sso login`, and with `PullRequestAccountNotFoundError` otherwise. `accountsFromConfig` turns config accounts into the candidate list.

The new `ProfileGitCheckout` module runs git over CodeCommit HTTPS signed by one AWS profile, with no stored keys. `ensureCheckout` clones a pull request into a folder at its exact source commit, or moves an existing clone there. It refuses a clone that has local edits or tracks another remote. The clone keeps a credential helper pinned to the profile. Sandbox clones now use it too: `aws codecommit credential-helper` is the only credential helper, so a global keychain helper no longer stores the short-lived signature, and a missing sign-in fails the clone instead of waiting for a prompt.
