/**
 * One pass: read every source, decide, deliver, remember. Meant to be started on a timer (launchd
 * `StartInterval`, a systemd timer) and exit, so a crash costs one pass and no loop needs supervising.
 *
 * **Mental model**
 *
 * - Sources are read concurrently, and one failing never stops the others: it becomes an alert. A defect
 *   in a source (a throw, a `die`) is an alert with reason `defect`, not a crash of the pass.
 * - A live pass holds the store's lock from load to save, so two passes never tell the same event; a pass
 *   that finds it held fails with `StateBusy`.
 * - Each notice goes to every sink; it counts as delivered only when all of them took it. With no sink,
 *   nothing counts as delivered, so nothing is lost.
 * - Two sources, or two sinks, with one name fail the pass with {@link DuplicateName}: the state is keyed
 *   by source name, and two writers of one key would erase each other's memory.
 * - The state is saved after delivery. A `dryRun` delivers nothing and saves nothing, so it can be run
 *   beside a live notifier to see what the next pass would tell.
 *
 * @module
 */
import * as Cause from "effect/Cause"
import * as Clock from "effect/Clock"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import { noticeId, plan } from "./Engine.js"
import { type Notice, type Observation, type SinkFailed, SourceFailed } from "./Model.js"
import { Sinks } from "./Sink.js"
import { type Recall, RECALL_MS, Sources } from "./Source.js"
import { type State, StateStore } from "./State.js"

/** What a pass did. */
export interface PassReport {
  readonly notices: ReadonlyArray<Notice>
  readonly delivered: number
  readonly sinkFailures: ReadonlyArray<SinkFailed>
  readonly sourceFailures: ReadonlyArray<SourceFailed>
}

/** Options for {@link runOnce}. */
export interface RunOptions {
  readonly dryRun?: boolean | undefined
}

/** Two sources, or two sinks, share a name. Name one of them differently in the config. */
export class DuplicateName extends Schema.TaggedError<DuplicateName>()("DuplicateName", {
  kind: Schema.Literals(["source", "sink"]),
  duplicate: Schema.String
}) {
  override get message(): string {
    return `two ${this.kind}s are named ${this.duplicate}`
  }
}

const firstDuplicate = (names: ReadonlyArray<string>): string | undefined =>
  names.find((name, index) => names.indexOf(name) !== index)

const checkNames = Effect.gen(function*() {
  const sources = yield* Sources
  const sinks = yield* Sinks
  const source = firstDuplicate(sources.map(({ name }) => name))
  if (source !== undefined) return yield* new DuplicateName({ kind: "source", duplicate: source })
  const sink = firstDuplicate(sinks.map(({ name }) => name))
  if (sink !== undefined) return yield* new DuplicateName({ kind: "sink", duplicate: sink })
})

const recallOf = (state: State, source: string, now: number): Recall => ({
  keys: Object.entries(state.items[source] ?? {}).flatMap(([key, item]) =>
    now - item.lastObserved < RECALL_MS ? [key] : []
  )
})

const firstLine = (text: string): string => text.split("\n", 1)[0] ?? text

const observeAll = (state: State, now: number) =>
  Effect.gen(function*() {
    const sources = yield* Sources
    return yield* Effect.forEach(
      sources,
      (source) =>
        Effect.suspend(() => source.poll(recallOf(state, source.name, now))).pipe(
          Effect.matchCause({
            onSuccess: (items): Observation => ({ _tag: "Read", source: source.name, items }),
            onFailure: (cause): Observation => ({
              _tag: "Unread",
              source: source.name,
              failure: Option.getOrElse(
                Cause.findErrorOption(cause),
                () =>
                  new SourceFailed({ source: source.name, reason: "defect", detail: firstLine(Cause.pretty(cause)) })
              )
            })
          })
        ),
      { concurrency: "unbounded" }
    )
  })

const deliverAll = (notices: ReadonlyArray<Notice>) =>
  Effect.gen(function*() {
    const sinks = yield* Sinks
    const outcomes = yield* Effect.forEach(notices, (notice) =>
      Effect.map(
        Effect.forEach(sinks, (sink) => Effect.result(sink.deliver(notice))),
        (results) => ({
          id: noticeId(notice),
          failed: results.flatMap((result) => Result.isFailure(result) ? [result.failure] : [])
        })
      ))
    return {
      delivered: new Set(
        sinks.length === 0 ? [] : outcomes.flatMap(({ failed, id }) => failed.length === 0 ? [id] : [])
      ),
      failures: outcomes.flatMap(({ failed }) => failed)
    }
  })

const pass = (options: RunOptions) =>
  Effect.gen(function*() {
    const store = yield* StateStore
    const state = yield* store.load
    const now = yield* Clock.currentTimeMillis
    const observations = yield* observeAll(state, now)
    const decided = plan(state, observations, now)
    const sourceFailures = observations.flatMap((observation) =>
      observation._tag === "Unread" ? [observation.failure] : []
    )
    if (options.dryRun === true) {
      return { notices: decided.notices, delivered: 0, sinkFailures: [], sourceFailures } satisfies PassReport
    }
    const { delivered, failures } = yield* deliverAll(decided.notices)
    yield* store.save(decided.commit(delivered))
    return {
      notices: decided.notices,
      delivered: delivered.size,
      sinkFailures: failures,
      sourceFailures
    } satisfies PassReport
  })

/**
 * Runs one pass. Fails only on a duplicate name, when the state cannot be loaded or saved, or, for a live
 * pass, when another holds the state's lock.
 */
export const runOnce = Effect.fn("notify.runOnce")(function*(options: RunOptions = {}) {
  yield* checkNames
  const store = yield* StateStore
  return yield* options.dryRun === true ? pass(options) : store.exclusive(pass(options))
})
