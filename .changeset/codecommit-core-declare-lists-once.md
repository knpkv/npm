---
"@knpkv/codecommit-core": minor
"@knpkv/codecommit-web": patch
---

`Domain` exports the sandbox status groups (`SandboxProvisioningStatus`, `SandboxActiveStatus`, `SandboxTerminalStatus`) and `NotificationFilter`. `SandboxStatus` is the active statuses, `stopping`, then the terminal ones. The sandbox repository's SQL filters, the sandbox service's status checks, the notification repository, and the web client's sandbox actions (stop, delete, restart, reuse), active-sandbox count, notifications API and notifications page read these groups instead of hand-written copies. The notification repository's conditions are keyed by filter, so a new filter value has to name its condition. Behaviour is unchanged.
