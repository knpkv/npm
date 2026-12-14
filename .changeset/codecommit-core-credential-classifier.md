---
"@knpkv/codecommit-core": patch
---

A failed pull request listing signs the account out only when the error's type says its credentials no longer work. Before, any error whose text contained "credentials", "unauthorized", "ExpiredToken" or "AuthFailure" signed it out too, so a repository named after credentials, or an unknown error code naming an unauthorized call, showed a working account as signed out.
