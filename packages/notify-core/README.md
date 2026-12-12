# @knpkv/notify-core

A notifier core with no knowledge of any service. Plug in sources and sinks; each pass tells every new event once, never the reader's own.

- **Source**: a name and a `poll(recall)` returning the items you follow (a pull request, a ticket), each with events that carry a stable id, a time, `byMe`, and a line of text. `recall.keys` are the items it returned within the last day, so it can keep reading one that left its listing (a merged pull request) and tell what ended it.
- **Sink**: a name and a `deliver(notice)` that fails with `SinkFailed` when it cannot show it.
- **Engine**: the first read of a source only learns what exists. An item that turns up later tells only events newer than the last good read, and history an item brings along later (a ticket newly assigned) is not told; events dated a few minutes early still count, for clock skew and late indexing. An undelivered notice is offered again next pass, to every sink, so with two sinks a working one may show it twice while the other is down. A source that fails, or dies, alerts once per cause. Two sources or two sinks with one name fail the pass.
- **State**: a JSON file, written atomically. A live pass holds a lock beside it from load to save, so two overlapping passes never tell one event twice; the holder touches the lock every minute, and one untouched for ten minutes is taken over.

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
