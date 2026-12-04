---
"@knpkv/jira-clockify": patch
---

A long `jcf sync reconcile --agent` run no longer fails with a Jira 401 once its OAuth token expires: the verified Jira snapshot stays pinned to the same login but sends that login's refreshed token on every request. A login stored without an account id keeps its verified token instead.
