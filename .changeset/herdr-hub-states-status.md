---
"@knpkv/herdr-hub": patch
---

The apps CLI now reads app states only from a successful hub answer. An error answer counts as no states, even when its body would decode as app states.
