---
"@knpkv/atlassian-common": patch
---

A token refresh that loses the rotation race to another process sharing the same store now uses the token that process saved, instead of failing (and, on `invalid_grant`, deleting the winner's fresh credential).
