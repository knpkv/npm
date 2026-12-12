/**
 * Where items come from. A source is a name and a poll; a plugin (CodeCommit, Jira, GitHub…) builds one.
 *
 * **Mental model**
 *
 * - `name` keys the source's state, so two sources of one kind need two names (`jira-work`, `jira-home`).
 * - `poll` returns every item the person follows right now. An item missing from a read is not an event;
 *   it is simply not followed any more.
 * - `poll` is given the {@link Recall}: the keys of this source's items read within {@link RECALL_MS}. A
 *   source whose listing drops an item the moment something final happens to it (a pull request merged
 *   out of the open list) reads those keys again, so the final event is still told. Most sources ignore it.
 *
 * @module
 */
import * as Context from "effect/Context"
import type * as Effect from "effect/Effect"
import type { Item, SourceFailed } from "./Model.js"

/** How long an item's key stays in the {@link Recall} after it was last read. */
export const RECALL_MS = 24 * 60 * 60 * 1000

/** What a source is reminded of on each poll. */
export interface Recall {
  /** Keys of the items this source returned within {@link RECALL_MS}. */
  readonly keys: ReadonlyArray<string>
}

/** One readable source. */
export interface Source {
  readonly name: string
  readonly poll: (recall: Recall) => Effect.Effect<ReadonlyArray<Item>, SourceFailed>
}

/** The sources a run reads, in config order. */
export class Sources extends Context.Service<Sources, ReadonlyArray<Source>>()("@knpkv/notify-core/Sources") {}
