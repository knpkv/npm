---
"@knpkv/jcf-web": minor
---

Keep the week page's suggestion filter and its read state as one value each, with no change to what the page shows. A read is now failed or cancelled, never both; the page offers cancel only while reading, so it never reached that state. The web client's state types changed; no export of `src/index.ts` moved.
