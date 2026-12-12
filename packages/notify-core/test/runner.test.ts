/**
 * The promises a notifier makes, driven through one real pass with a scripted source and a recording
 * sink: each event once, never the reader's own, nothing on the first read, nothing lost when a sink
 * fails, and one alert per cause when a source breaks.
 */
import { describe, expect, it } from "@effect/vitest"
import { Effect, Predicate, Ref } from "effect"
import { TestClock } from "effect/testing"
import type { Item, ItemEvent, Notice, Sink, Source } from "../src/index.js"
import { makeMemoryStore, runOnce, SinkFailed, Sinks, SourceFailed, Sources, StateStore } from "../src/index.js"

/** Hours as epoch milliseconds: pass times are far enough apart that the skew window is small beside them. */
const hour = (n: number): number => n * 3_600_000

const event = (id: string, at: number, text: string, byMe = false): ItemEvent => ({ id, at, byMe, text })
const pr = (events: ReadonlyArray<ItemEvent>): Item => ({
  key: "repo#1",
  title: "Fix login",
  url: "https://example.test/pr/1",
  events
})

type Reply = ReadonlyArray<Item> | SourceFailed

/** A source that answers each pass with the next scripted reply, and a sink that records or fails. */
const harness = Effect.gen(function*() {
  const replies = yield* Ref.make<ReadonlyArray<Reply>>([])
  const shown = yield* Ref.make<ReadonlyArray<Notice>>([])
  const sinkDown = yield* Ref.make(false)
  const store = yield* makeMemoryStore()
  const source: Source = {
    name: "fake",
    poll: () =>
      Ref.modify(replies, ([next, ...rest]) => [next ?? [], rest]).pipe(
        Effect.flatMap((reply) =>
          Predicate.isTagged(reply, "SourceFailed") ? Effect.fail(reply) : Effect.succeed(reply)
        )
      )
  }
  const sink: Sink = {
    name: "recorder",
    deliver: (notice) =>
      Effect.flatMap(Ref.get(sinkDown), (down) =>
        down
          ? Effect.fail(new SinkFailed({ sink: "recorder", detail: "down" }))
          : Ref.update(shown, (all) => [...all, notice]))
  }
  const plug = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.provideService(StateStore, store),
      Effect.provideService(Sources, [source]),
      Effect.provideService(Sinks, [sink])
    )
  /** Runs one pass at `now` answering `reply`, and returns the lines shown in that pass. */
  const pass = (now: number, reply: Reply) =>
    Effect.gen(function*() {
      yield* TestClock.setTime(now)
      yield* Ref.set(replies, [reply])
      const before = (yield* Ref.get(shown)).length
      yield* runOnce()
      return (yield* Ref.get(shown)).slice(before).flatMap((notice) => notice.lines)
    })
  return { pass, plug, sinkDown }
})

const scenario = <A, E>(
  body: (h: Effect.Success<typeof harness>) => Effect.Effect<A, E, Sources | Sinks | StateStore>
) =>
  Effect.gen(function*() {
    const h = yield* harness
    return yield* h.plug(body(h))
  })

describe("runOnce", () => {
  it.effect("the first read learns what exists and tells nothing", () =>
    scenario(({ pass }) =>
      Effect.gen(function*() {
        expect(yield* pass(hour(1), [pr([event("c1", hour(0.5), "old comment")])])).toEqual([])
      })
    ))

  it.effect("a new event is told once, and a repeat poll is silent", () =>
    scenario(({ pass }) =>
      Effect.gen(function*() {
        yield* pass(hour(1), [pr([])])
        const items = [pr([event("c1", hour(1.5), "Ann: looks good")])]
        expect(yield* pass(hour(2), items)).toEqual(["Ann: looks good"])
        expect(yield* pass(hour(3), items)).toEqual([])
      })
    ))

  it.effect("the reader's own comment is never told", () =>
    scenario(({ pass }) =>
      Effect.gen(function*() {
        yield* pass(hour(1), [pr([])])
        expect(yield* pass(hour(2), [pr([event("c1", hour(1.5), "me: done", true)])])).toEqual([])
      })
    ))

  it.effect("an item entering scope tells only what happened after the last good read", () =>
    scenario(({ pass }) =>
      Effect.gen(function*() {
        yield* pass(hour(1), [])
        const lines = yield* pass(hour(2), [
          pr([event("c0", hour(0.4), "ancient"), event("c1", hour(1.5), "Bob: review?")])
        ])
        expect(lines).toEqual(["Bob: review?"])
      })
    ))

  it.effect("a notice no sink took is offered again next pass", () =>
    scenario(({ pass, sinkDown }) =>
      Effect.gen(function*() {
        yield* pass(hour(1), [pr([])])
        const items = [pr([event("c1", hour(1.5), "Ann: approved")])]
        yield* Ref.set(sinkDown, true)
        expect(yield* pass(hour(2), items)).toEqual([])
        yield* Ref.set(sinkDown, false)
        expect(yield* pass(hour(3), items)).toEqual(["Ann: approved"])
        expect(yield* pass(hour(4), items)).toEqual([])
      })
    ))

  it.effect("a broken source alerts once per cause and keeps its baseline", () =>
    scenario(({ pass }) =>
      Effect.gen(function*() {
        yield* pass(hour(1), [])
        const expired = new SourceFailed({
          source: "fake",
          reason: "auth",
          detail: "session expired",
          fix: "log in again"
        })
        expect(yield* pass(hour(2), expired)).toEqual(["session expired", "log in again"])
        expect(yield* pass(hour(3), expired)).toEqual([])
        const lines = yield* pass(hour(4), [pr([event("c1", hour(2.5), "Ann: during the outage")])])
        expect(lines).toEqual(["Ann: during the outage"])
      })
    ))

  it.effect("many new events fold into five lines, oldest counted", () =>
    scenario(({ pass }) =>
      Effect.gen(function*() {
        yield* pass(hour(1), [pr([])])
        const events = Array.from({ length: 7 }, (_, i) => event(`c${i}`, hour(1.1) + i, `line ${i}`))
        expect(yield* pass(hour(2), [pr(events)])).toEqual(["…and 3 earlier", "line 3", "line 4", "line 5", "line 6"])
      })
    ))

  it.effect("history a known item brings into view, such as on reassignment, is not told", () =>
    scenario(({ pass }) =>
      Effect.gen(function*() {
        yield* pass(hour(1), [pr([])])
        const widened = [
          pr([event("c0", hour(0.2), "old"), event("c1", hour(0.3), "older"), event("c2", hour(1.5), "Ann: yours now")])
        ]
        expect(yield* pass(hour(2), widened)).toEqual(["Ann: yours now"])
      })
    ))

  it.effect("an event dated at, or a little before, the last read still counts as new", () =>
    scenario(({ pass }) =>
      Effect.gen(function*() {
        yield* pass(hour(1), [])
        const late = [pr([event("c1", hour(1), "exact"), event("c2", hour(1) - 60_000, "skewed")])]
        expect(yield* pass(hour(2), late)).toEqual(["skewed", "exact"])
      })
    ))

  it.effect("one item read twice in a pass is one notice, each event once", () =>
    scenario(({ pass }) =>
      Effect.gen(function*() {
        yield* pass(hour(1), [pr([])])
        const a = event("c1", hour(1.5), "a")
        const b = event("c2", hour(1.6), "b")
        expect(yield* pass(hour(2), [pr([a]), pr([a, b, b])])).toEqual(["a", "b"])
      })
    ))

  it.effect("with no sink nothing counts as shown, so it is told once a sink is back", () =>
    scenario(({ pass }) =>
      Effect.gen(function*() {
        yield* pass(hour(1), [pr([])])
        const items = [pr([event("c1", hour(1.5), "Ann: approved")])]
        yield* pass(hour(2), items).pipe(Effect.provideService(Sinks, []))
        expect(yield* pass(hour(3), items)).toEqual(["Ann: approved"])
      })
    ))

  it.effect("two sources with one name fail the pass before anything is read", () =>
    scenario(() =>
      Effect.gen(function*() {
        const twin: Source = { name: "jira", poll: () => Effect.succeed([]) }
        const error = yield* runOnce().pipe(Effect.provideService(Sources, [twin, twin]), Effect.flip)
        expect(error).toMatchObject({ _tag: "DuplicateName", kind: "source", duplicate: "jira" })
      })
    ))

  it.effect("each poll is reminded of the keys it returned within a day", () =>
    scenario(({ pass }) =>
      Effect.gen(function*() {
        const asked = yield* Ref.make<ReadonlyArray<ReadonlyArray<string>>>([])
        const recorder: Source = {
          name: "fake",
          poll: (recall) => Effect.as(Ref.update(asked, (all) => [...all, recall.keys]), [])
        }
        yield* pass(hour(1), [pr([])])
        const recalled = (now: number) => pass(now, []).pipe(Effect.provideService(Sources, [recorder]))
        yield* recalled(hour(2))
        yield* recalled(hour(30))
        expect(yield* Ref.get(asked)).toEqual([["repo#1"], []])
      })
    ))

  it.effect("a withheld event missing from the next read is still told when it comes back", () =>
    scenario(({ pass, sinkDown }) =>
      Effect.gen(function*() {
        yield* pass(hour(1), [pr([])])
        const items = [pr([event("c1", hour(1.5), "Ann: approved")])]
        yield* Ref.set(sinkDown, true)
        expect(yield* pass(hour(2), items)).toEqual([])
        yield* Ref.set(sinkDown, false)
        expect(yield* pass(hour(3), [pr([])])).toEqual([])
        expect(yield* pass(hour(4), items)).toEqual(["Ann: approved"])
      })
    ))

  it.effect("a source that dies is an alert, and the other sources' pass is kept", () =>
    scenario(({ pass }) =>
      Effect.gen(function*() {
        const broken: Source = { name: "broken", poll: () => Effect.die("parser blew up") }
        const both = (now: number, reply: Reply) =>
          Effect.gen(function*() {
            const sources = yield* Sources
            return yield* pass(now, reply).pipe(Effect.provideService(Sources, [...sources, broken]))
          })
        yield* both(hour(1), [pr([])])
        const lines = yield* both(hour(2), [pr([event("c1", hour(1.5), "Ann: approved")])])
        expect(lines).toEqual(["Ann: approved"])
        expect(yield* both(hour(3), [pr([])])).toEqual([])
      })
    ))

  it.effect("a source that throws while making its poll is an alert, not a lost pass", () =>
    scenario(({ pass }) =>
      Effect.gen(function*() {
        const throwing: Source = {
          name: "throwing",
          poll: () => {
            throw new Error("no poll for you")
          }
        }
        const both = (now: number, reply: Reply) =>
          Effect.gen(function*() {
            const sources = yield* Sources
            return yield* pass(now, reply).pipe(Effect.provideService(Sources, [...sources, throwing]))
          })
        yield* both(hour(1), [pr([])])
        expect(yield* both(hour(2), [pr([event("c1", hour(1.5), "Ann: approved")])])).toEqual(["Ann: approved"])
      })
    ))
})
