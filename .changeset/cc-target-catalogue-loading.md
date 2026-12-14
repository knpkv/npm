---
"@knpkv/control-center": minor
---

Workspace settings no longer warn that the pipeline catalogue, or a saved target's pipeline, is unavailable while the catalogue is still loading, and no longer report changed targets as invalid while a refresh is in flight; saving waits for the catalogue instead. `ReleaseTargetsEditor` takes an optional `catalogueLoading` prop and `SettingsForm` an optional `targetCatalogueLoading` prop; when set, a null catalogue shows "Loading pipeline catalogue" in an always-mounted status region, and saved mappings show "Loading". Both default to false, so existing callers keep the unavailable state.
