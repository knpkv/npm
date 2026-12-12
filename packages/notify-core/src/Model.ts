/**
 * What a notifier moves around, with no knowledge of where it came from.
 *
 * **Mental model**
 *
 * - A {@link Source} reads a set of {@link Item}s: things a person follows, such as a pull request or a
 *   ticket. Each item carries its {@link ItemEvent}s, each with an id that stays the same on every read.
 * - The engine tells an event once. `byMe` events are never told: the reader did them.
 * - A {@link Sink} shows a {@link Notice}, one per item per pass, and fails with {@link SinkFailed} when it
 *   cannot. An undelivered notice is offered again on the next pass.
 *
 * @module
 */
import * as Schema from "effect/Schema"

/** One thing that happened to an item. `id` must be stable across reads, `at` is epoch milliseconds. */
export interface ItemEvent {
  readonly id: string
  readonly at: number
  readonly byMe: boolean
  readonly text: string
}

/**
 * Something followed: a pull request, a ticket. `key` is unique within its source and stable across reads.
 */
export interface Item {
  readonly key: string
  readonly title: string
  /** Where a click goes; absent when the item has no page. */
  readonly url: string | undefined
  readonly events: ReadonlyArray<ItemEvent>
}

/** A banner: one item, the lines that are new on it, and where a click goes. */
export interface Notice {
  readonly source: string
  readonly key: string
  readonly title: string
  readonly lines: ReadonlyArray<string>
  /** Absent on an alert about a source, which has nowhere to go. */
  readonly url: string | undefined
}

/**
 * Why a source could not be read. `reason` is a stable cause used to alert once per cause; `detail` and
 * `fix` are shown to the person.
 */
export class SourceFailed extends Schema.TaggedError<SourceFailed>()("SourceFailed", {
  source: Schema.String,
  reason: Schema.String,
  detail: Schema.String,
  fix: Schema.optionalKey(Schema.String)
}) {
  override get message(): string {
    return this.fix === undefined ? `${this.source}: ${this.detail}` : `${this.source}: ${this.detail} (${this.fix})`
  }
}

/** A sink could not show a notice. */
export class SinkFailed extends Schema.TaggedError<SinkFailed>()("SinkFailed", {
  sink: Schema.String,
  detail: Schema.String
}) {
  override get message(): string {
    return `${this.sink}: ${this.detail}`
  }
}

/** The outcome of reading one source on one pass. */
export type Observation =
  | { readonly _tag: "Read"; readonly source: string; readonly items: ReadonlyArray<Item> }
  | { readonly _tag: "Unread"; readonly source: string; readonly failure: SourceFailed }
