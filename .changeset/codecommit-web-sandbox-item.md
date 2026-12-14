---
"@knpkv/codecommit-web": minor
---

Type the browser's sandbox as the decoded sandbox response. `SandboxItem.status`, reachable through the sandbox views' `state` prop, narrows from `string` to core's `SandboxStatus`, which is what the event stream already decodes. The PR-detail sandbox helpers take the same status. State passed to the views must carry a `SandboxStatus`: narrow or decode a plain string first.
