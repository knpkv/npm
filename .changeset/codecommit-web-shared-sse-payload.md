---
"@knpkv/codecommit-web": patch
---

The browser now reads the live update stream with the same schema the server writes it with, so a field the server adds can no longer be dropped by an out-of-date copy in the browser.
