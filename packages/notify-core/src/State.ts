/**
 * What a notifier remembers between passes, and where it keeps it.
 *
 * **Mental model**
 *
 * - `baselines[source]` is the time of the source's last good read. Before the first one, nothing is
 *   told: the first read only learns what already exists. An item that appears later tells only events
 *   newer than the baseline, so an old pull request entering scope does not replay its history.
 * - `items[source][key].seen` holds every event id already told or deliberately skipped. It only grows,
 *   until the item has not been read for {@link FORGET_AFTER_MS}. `pending` holds the ids whose notice
 *   failed, offered again next pass whatever their age; `lastObserved` is the item's last read.
 * - `alerts[source]` is the failure reason last told, so a broken source alerts once per cause.
 *
 * @module
 */
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as Random from "effect/Random"
import * as Ref from "effect/Ref"
import * as Schema from "effect/Schema"

/** An item not read for this long is forgotten. */
export const FORGET_AFTER_MS = 90 * 24 * 60 * 60 * 1000

/** One followed item's memory. */
export const ItemState = Schema.Struct({
  seen: Schema.Array(Schema.String),
  pending: Schema.Array(Schema.String),
  lastObserved: Schema.Finite
})
export type ItemState = typeof ItemState.Type

/** The whole state file. */
export const State = Schema.Struct({
  version: Schema.Literal(1),
  baselines: Schema.Record(Schema.String, Schema.Finite),
  alerts: Schema.Record(Schema.String, Schema.String),
  items: Schema.Record(Schema.String, Schema.Record(Schema.String, ItemState))
})
export type State = typeof State.Type

/** The state before the first pass. */
export const emptyState: State = { version: 1, baselines: {}, alerts: {}, items: {} }

/** The state file exists but cannot be read as a state. Fix it or delete it; the next pass starts over. */
export class StateCorrupt extends Schema.TaggedError<StateCorrupt>()("StateCorrupt", {
  file: Schema.String,
  detail: Schema.String
}) {
  override get message(): string {
    return `state file ${this.file} is unreadable, fix or delete it: ${this.detail}`
  }
}

/** The state could not be read or written. */
export class StateIoFailed extends Schema.TaggedError<StateIoFailed>()("StateIoFailed", {
  file: Schema.String,
  detail: Schema.String
}) {
  override get message(): string {
    return `state file ${this.file}: ${this.detail}`
  }
}

/** Loads and saves the state. */
export interface StateStorage {
  readonly load: Effect.Effect<State, StateCorrupt | StateIoFailed>
  readonly save: (state: State) => Effect.Effect<void, StateIoFailed>
}

/** Where the state lives. */
export class StateStore extends Context.Service<StateStore, StateStorage>()("@knpkv/notify-core/StateStore") {}

const decodeState = Schema.decodeUnknownEffect(Schema.fromJsonString(State))
const encodeState = Schema.encodeEffect(Schema.fromJsonString(State))

/**
 * A JSON file. A missing file is the empty state. Saving writes a sibling temp file and renames it over
 * the old one, so a crash mid-write leaves the previous state, never half of one.
 */
export const makeFileStore = (file: string): Effect.Effect<StateStorage, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const ioFailed = (error: { readonly message: string }) => new StateIoFailed({ file, detail: error.message })

    const load = Effect.gen(function*() {
      const exists = yield* fs.exists(file).pipe(Effect.mapError(ioFailed))
      if (!exists) return emptyState
      const text = yield* fs.readFileString(file).pipe(Effect.mapError(ioFailed))
      return yield* decodeState(text).pipe(
        Effect.mapError((error) => new StateCorrupt({ file, detail: error.message }))
      )
    })

    const save = (state: State) =>
      Effect.gen(function*() {
        const text = yield* encodeState(state).pipe(Effect.mapError(ioFailed))
        const temp = `${file}.${yield* Random.nextIntBetween(0, 1_000_000_000)}.tmp`
        yield* fs.makeDirectory(path.dirname(file), { recursive: true }).pipe(Effect.mapError(ioFailed))
        yield* fs.writeFileString(temp, text).pipe(Effect.mapError(ioFailed))
        yield* fs.rename(temp, file).pipe(Effect.mapError(ioFailed))
      })

    return StateStore.of({ load, save })
  })

/** {@link makeFileStore} as a layer. */
export const fileLayer = (file: string): Layer.Layer<StateStore, never, FileSystem.FileSystem | Path.Path> =>
  Layer.effect(StateStore, makeFileStore(file))

/** In memory, for tests. Starts from `initial`. */
export const makeMemoryStore = (initial: State = emptyState): Effect.Effect<StateStorage> =>
  Effect.map(Ref.make(initial), (ref) =>
    StateStore.of({
      load: Ref.get(ref),
      save: (state) => Ref.set(ref, state)
    }))

/** In memory, for tests. Starts from `initial`. */
export const memoryLayer = (initial: State = emptyState): Layer.Layer<StateStore> =>
  Layer.effect(StateStore, makeMemoryStore(initial))
