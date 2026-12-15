---
"@knpkv/codecommit": patch
---

Fix the create-PR dialog briefly listing the previous repository's branches after another repository is picked. The dialog now shows its loading row until the new repository's branches arrive, so a branch from the wrong repository can no longer be chosen.
