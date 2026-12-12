/**
 * The pure decision of a pass: given what was remembered and what was just read, what to tell and what to
 * remember next.
 *
 * **Mental model**
 *
 * - {@link plan} returns the notices and a `commit` that takes the ids of the notices actually shown. The
 *   commit is where "told once" is decided: an event is remembered as seen unless its notice failed, in
 *   which case it is offered again next pass.
 * - An event is told when it is unseen, not `byMe`, and either its item is already known or the event is
 *   newer than the source's baseline (see {@link State}).
 * - A source that fails tells an alert once per reason and keeps its baseline, so the items that turn up
 *   when it reads again are measured from its last good read.
 *
 * @module
 */
import type { Item, ItemEvent, Notice, Observation } from "./Model.js"
import { FORGET_AFTER_MS, type ItemState, type State } from "./State.js"

/** Lines shown per banner; older ones fold into a count. */
export const MAX_LINES = 5

/** The key `commit` takes for a notice. */
export const noticeId = (notice: Pick<Notice, "source" | "key">): string => `${notice.source}\u0000${notice.key}`

const ALERT_KEY = "!alert"

/** The result of {@link plan}. */
export interface Plan {
  readonly notices: ReadonlyArray<Notice>
  readonly commit: (delivered: ReadonlySet<string>) => State
}

const linesOf = (events: ReadonlyArray<ItemEvent>): ReadonlyArray<string> => {
  const texts = [...events].sort((a, b) => a.at - b.at).map((event) => event.text)
  if (texts.length <= MAX_LINES) return texts
  const kept = texts.slice(-(MAX_LINES - 1))
  return [`…and ${texts.length - kept.length} earlier`, ...kept]
}

const toTell = (item: Item, known: ItemState | undefined, baseline: number): ReadonlyArray<ItemEvent> => {
  const seen = new Set(known?.seen ?? [])
  return item.events.filter((event) =>
    !seen.has(event.id) && !event.byMe && (known !== undefined || event.at > baseline)
  )
}

const remember = (
  item: Item,
  known: ItemState | undefined,
  withheld: ReadonlyArray<ItemEvent>,
  now: number
): ItemState => {
  const held = new Set(withheld.map((event) => event.id))
  const seen = new Set(known?.seen ?? [])
  for (const event of item.events) if (!held.has(event.id)) seen.add(event.id)
  return { seen: [...seen], lastObserved: now }
}

const forgetStale = (items: Readonly<Record<string, ItemState>>, now: number): Record<string, ItemState> =>
  Object.fromEntries(Object.entries(items).filter(([, item]) => now - item.lastObserved < FORGET_AFTER_MS))

interface SourcePlan {
  readonly notices: ReadonlyArray<Notice>
  readonly commit: (state: State, delivered: ReadonlySet<string>) => State
}

const planRead = (state: State, source: string, items: ReadonlyArray<Item>, now: number): SourcePlan => {
  const baseline = state.baselines[source]
  const memory = state.items[source] ?? {}
  const told = items.map((item) => {
    const known = memory[item.key]
    const events = baseline === undefined ? [] : toTell(item, known, baseline)
    const notice: Notice | undefined = events.length === 0 ? undefined : {
      source,
      key: item.key,
      title: item.title,
      lines: linesOf(events),
      url: item.url
    }
    return { item, known, events, notice }
  })
  return {
    notices: told.flatMap(({ notice }) => notice === undefined ? [] : [notice]),
    commit: (current, delivered) => {
      const updated = Object.fromEntries(told.map(({ events, item, known, notice }) => {
        const shown = notice === undefined || delivered.has(noticeId(notice))
        return [item.key, remember(item, known, shown ? [] : events, now)]
      }))
      const { [source]: _cleared, ...alerts } = current.alerts
      return {
        ...current,
        baselines: { ...current.baselines, [source]: now },
        alerts,
        items: { ...current.items, [source]: forgetStale({ ...memory, ...updated }, now) }
      }
    }
  }
}

const planUnread = (state: State, observation: Extract<Observation, { _tag: "Unread" }>): SourcePlan => {
  const { failure, source } = observation
  if (state.alerts[source] === failure.reason) return { notices: [], commit: (current) => current }
  const notice: Notice = {
    source,
    key: ALERT_KEY,
    title: `${source}: cannot read`,
    lines: failure.fix === undefined ? [failure.detail] : [failure.detail, failure.fix],
    url: undefined
  }
  return {
    notices: [notice],
    commit: (current, delivered) =>
      delivered.has(noticeId(notice))
        ? { ...current, alerts: { ...current.alerts, [source]: failure.reason } }
        : current
  }
}

/** Decides one pass. `now` is epoch milliseconds and becomes the baseline of every source read. */
export const plan = (state: State, observations: ReadonlyArray<Observation>, now: number): Plan => {
  const plans = observations.map((observation) =>
    observation._tag === "Read"
      ? planRead(state, observation.source, observation.items, now)
      : planUnread(state, observation)
  )
  return {
    notices: plans.flatMap((sourcePlan) => sourcePlan.notices),
    commit: (delivered) => plans.reduce((current, sourcePlan) => sourcePlan.commit(current, delivered), state)
  }
}
