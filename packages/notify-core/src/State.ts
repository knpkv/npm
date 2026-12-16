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
import * as Clock from "effect/Clock"
import * as Context from "effect/Context"
import * as Duration from "effect/Duration"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import type * as PlatformError from "effect/PlatformError"
import * as Random from "effect/Random"
import * as Ref from "effect/Ref"
import * as Schedule from "effect/Schedule"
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

/** Another live pass holds the state's lock. It is released when that pass ends. */
export class StateBusy extends Schema.TaggedError<StateBusy>()("StateBusy", {
  file: Schema.String
}) {
  override get message(): string {
    return `another pass holds ${this.file}.lock; it is taken over once untouched for ${STALE_LOCK_MS / 60_000} minutes`
  }
}

/** A lock untouched this long is left by a pass that stopped, and is taken over. */
export const STALE_LOCK_MS = 10 * 60 * 1000
/** How often a live pass touches its lock. */
export const HEARTBEAT = Duration.minutes(1)
/** A reclaim in progress this long is left by a pass that died mid-reclaim. */
const STALE_RECLAIM_MS = 60 * 1000

/** Loads and saves the state. */
export interface StateStorage {
  readonly load: Effect.Effect<State, StateCorrupt | StateIoFailed>
  readonly save: (state: State) => Effect.Effect<void, StateIoFailed>
  /** Runs `effect` holding the state's lock, released however it ends. */
  readonly exclusive: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E | StateBusy | StateIoFailed, R>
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

    const lockDir = `${file}.lock`
    const ownerFile = `${lockDir}/owner`
    const reclaimDir = `${lockDir}.reclaim`
    const exists = (error: PlatformError.PlatformError) => error.reason._tag === "AlreadyExists"
    const gone = (error: PlatformError.PlatformError) => error.reason._tag === "NotFound"

    /** Makes `dir`; `false` when it already exists. */
    const claim = (dir: string) =>
      fs.makeDirectory(dir).pipe(
        Effect.as(true),
        Effect.catchIf(exists, () => Effect.succeed(false)),
        Effect.mapError(ioFailed)
      )

    /** Milliseconds since `dir` was last touched; none when it is gone. */
    const ageOf = (dir: string) =>
      Effect.gen(function*() {
        const info = yield* fs.stat(dir)
        const now = yield* Clock.currentTimeMillis
        return Option.some(Option.match(info.mtime, { onNone: () => 0, onSome: (mtime) => now - mtime.getTime() }))
      }).pipe(
        Effect.catchIf(gone, () => Effect.succeed(Option.none<number>())),
        Effect.mapError(ioFailed)
      )

    const take = (token: string) =>
      Effect.gen(function*() {
        if (!(yield* claim(lockDir))) return false
        yield* fs.writeFileString(ownerFile, token).pipe(Effect.mapError(ioFailed))
        return true
      })

    // Reclaiming is serialized by its own directory and the lock's age is checked again inside it, so a
    // pass that saw a stale lock cannot remove the fresh one another pass made since.
    const reclaimStale = Effect.gen(function*() {
      if (!(yield* claim(reclaimDir))) {
        const reclaimAge = yield* ageOf(reclaimDir)
        if (Option.exists(reclaimAge, (age) => age > STALE_RECLAIM_MS)) {
          yield* fs.remove(reclaimDir, { recursive: true }).pipe(Effect.mapError(ioFailed))
        }
        return
      }
      yield* Effect.gen(function*() {
        const lockAge = yield* ageOf(lockDir)
        if (Option.exists(lockAge, (age) => age > STALE_LOCK_MS)) {
          yield* fs.remove(lockDir, { recursive: true }).pipe(Effect.mapError(ioFailed))
        }
      }).pipe(Effect.ensuring(fs.remove(reclaimDir, { recursive: true }).pipe(Effect.ignore({ log: true }))))
    })

    const acquire = (token: string) =>
      Effect.gen(function*() {
        yield* fs.makeDirectory(path.dirname(file), { recursive: true }).pipe(Effect.mapError(ioFailed))
        if (yield* take(token)) return
        yield* reclaimStale
        if (!(yield* take(token))) return yield* new StateBusy({ file })
      })

    // A live holder touches its lock every HEARTBEAT, so only a holder that stopped (died, or a machine
    // asleep past STALE_LOCK_MS) leaves a lock old enough to reclaim. Best-effort: a missed touch only
    // ages the lock.
    const heartbeat = Effect.gen(function*() {
      const millis = yield* Clock.currentTimeMillis
      const now = new Date(millis)
      yield* fs.utimes(lockDir, now, now)
    }).pipe(Effect.ignore({ log: true }), Effect.repeat(Schedule.spaced(HEARTBEAT)))

    // Removes the lock only while it still holds this pass's token, so a pass whose lock was reclaimed
    // does not remove its successor's. A release that fails leaves a lock that goes stale.
    const release = (token: string) =>
      Effect.gen(function*() {
        const owner = yield* fs.readFileString(ownerFile)
        if (owner === token) yield* fs.remove(lockDir, { recursive: true })
      }).pipe(Effect.ignore({ log: true }))

    const exclusive = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      Effect.gen(function*() {
        const draw = yield* Random.nextIntBetween(0, Number.MAX_SAFE_INTEGER)
        const token = String(draw)
        return yield* Effect.acquireUseRelease(
          acquire(token),
          () =>
            Effect.gen(function*() {
              const beat = yield* Effect.forkChild(heartbeat)
              return yield* effect.pipe(Effect.ensuring(Fiber.interrupt(beat)))
            }),
          () => release(token)
        )
      })

    return StateStore.of({ load, save, exclusive })
  })

/** {@link makeFileStore} as a layer. */
export const fileLayer = (file: string): Layer.Layer<StateStore, never, FileSystem.FileSystem | Path.Path> =>
  Layer.effect(StateStore, makeFileStore(file))

/** In memory, for tests. Starts from `initial`. */
export const makeMemoryStore = (initial: State = emptyState): Effect.Effect<StateStorage> =>
  Effect.map(Ref.make(initial), (ref) =>
    StateStore.of({
      load: Ref.get(ref),
      save: (state) => Ref.set(ref, state),
      exclusive: (effect) => effect
    }))

/** In memory, for tests. Starts from `initial`. */
export const memoryLayer = (initial: State = emptyState): Layer.Layer<StateStore> =>
  Layer.effect(StateStore, makeMemoryStore(initial))
