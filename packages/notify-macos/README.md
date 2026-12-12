# @knpkv/notify-macos

A macOS banner sink for [`@knpkv/notify-core`](../notify-core), through [`terminal-notifier`](https://github.com/julienXX/terminal-notifier). A click opens the item's URL; banners for the same item replace each other.

```ts
import { makeMacosSink } from "@knpkv/notify-macos"

const sink = yield * makeMacosSink({ sound: "default" })
```

`terminal-notifier` must be on `PATH`, or named with `command`.
