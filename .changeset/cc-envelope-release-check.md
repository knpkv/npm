---
"@knpkv/control-center": minor
---

`GovernedActionEnvelopeV1` now refuses release publication metadata on an action that is not a supported release publication, as `GovernedActionEnvelopeMaterialV1` already did. The repository already refused such rows at digest verification; they are now reported as schema-invalid.
