---
"@knpkv/atlassian-common": patch
---

One rule now picks the active auth profile. Inspect/refresh now pick the same profile auth uses when `activeProfileId` is empty: before, a store with an empty active id and a profile whose id was also empty made inspect and refresh report or refresh that profile, while auth used the first one.
