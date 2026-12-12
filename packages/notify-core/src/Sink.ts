/**
 * Where notices go. A sink is a name and a deliver; a plugin (macOS banner, ntfy, notify-send…) builds one.
 *
 * A notice counts as delivered when every sink took it. If one sink fails, the notice is offered to all
 * of them again next pass, so a sink should tolerate a repeat rather than a run losing a notice.
 *
 * @module
 */
import * as Context from "effect/Context"
import type * as Effect from "effect/Effect"
import type { Notice, SinkFailed } from "./Model.js"

/** One way to show a notice. */
export interface Sink {
  readonly name: string
  readonly deliver: (notice: Notice) => Effect.Effect<void, SinkFailed>
}

/** The sinks a run delivers to. */
export class Sinks extends Context.Service<Sinks, ReadonlyArray<Sink>>()("@knpkv/notify-core/Sinks") {}
