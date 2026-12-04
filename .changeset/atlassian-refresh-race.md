---
"@knpkv/atlassian-common": major
"@knpkv/jira-cli": major
"@knpkv/confluence-to-markdown": major
---

A rejected token refresh no longer deletes the stored profile. When Atlassian answers `invalid_grant`, `getAccessToken` now fails with the new `LoginExpiredError`. It names the profile and the command that logs in again, and the profile stays in the store. Before, this failed with an `OAuthError` and deleted the profile. Every other refresh failure keeps its original error: an `OAuthError`, or a storage error when the store cannot be written. Because `getAccessToken`'s error union gained a tag and the profile is no longer deleted, this is a major release.

A refresh that loses the rotation race to another process sharing the store now uses the token that process saved, instead of failing. It takes that token only when it belongs to the same site and the same known account, so a profile switch during the refresh never hands back another login's token. A token granted while its save failed is saved again on the next call.

`isLoggedIn()` means "a token is stored", not "the login is still valid". A profile whose refresh token Atlassian rejected stays until the user logs in again or removes it.

`@knpkv/jira-cli` and `@knpkv/confluence-to-markdown` are major too: the error union of `getAccessToken` on their exported `JiraAuthService` and `ConfluenceAuthService` gains `LoginExpiredError`.

Profile and token stores are written to a temporary file that is then renamed over the old one, so a write that fails partway leaves the old file whole instead of a cut-off one. Each write creates its own temporary file, so two overlapping writes never share one, and a write runs to the end once started, so an interrupt never leaves a temporary copy of the credentials behind.
