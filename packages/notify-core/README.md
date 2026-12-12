# @knpkv/notify-core

A notifier core with no knowledge of any service. Plug in sources and sinks; each pass tells every new event once, never the reader's own.

- **Source**: a name and a `poll` returning the items you follow (a pull request, a ticket), each with events that carry a stable id, a time, `byMe`, and a line of text.
- **Sink**: a name and a `deliver(notice)` that fails with `SinkFailed` when it cannot show it.
- **Engine**: the first read of a source only learns what exists. An item that turns up later tells only events newer than the last good read. An undelivered notice is offered again next pass. A source that fails alerts once per cause.
- **State**: a JSON file, written atomically.

```ts
import { fileLayer, runOnce, Sinks, Sources } from "@knpkv/notify-core"

const report =
  yield *
  runOnce().pipe(
    Effect.provideService(Sources, [mySource]),
    Effect.provideService(Sinks, [mySink]),
    Effect.provide(fileLayer("/path/to/state.json"))
  )
```

A new source (GitHub, Slack…) or sink (ntfy, notify-send…) is one small module implementing `Source` or `Sink`.
