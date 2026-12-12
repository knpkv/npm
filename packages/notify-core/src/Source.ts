/**
 * Where items come from. A source is a name and a poll; a plugin (CodeCommit, Jira, GitHub…) builds one.
 *
 * **Mental model**
 *
 * - `name` keys the source's state, so two sources of one kind need two names (`jira-work`, `jira-home`).
 * - `poll` returns every item the person follows right now. An item missing from a read is not an event;
 *   it is simply not followed any more.
 *
 * @module
 */
import * as Context from "effect/Context"
import type * as Effect from "effect/Effect"
import type { Item, SourceFailed } from "./Model.js"

/** One readable source. */
export interface Source {
  readonly name: string
  readonly poll: Effect.Effect<ReadonlyArray<Item>, SourceFailed>
}

/** The sources a run reads, in config order. */
export class Sources extends Context.Service<Sources, ReadonlyArray<Source>>()("@knpkv/notify-core/Sources") {}
