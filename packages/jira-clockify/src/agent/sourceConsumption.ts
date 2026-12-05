/** Durable correlation between evidence blocks and entries written under a corrected ticket. */

export type Source = "clockify" | "jira"

export interface ConsumedSeconds {
  readonly clockify: number
  readonly jira: number
}

export type Consumption = Map<string, ConsumedSeconds>

export interface RecordedRow {
  readonly ticketKey?: string | undefined
  readonly day?: string | undefined
  readonly intervals: ReadonlyArray<{
    readonly entry?: {
      readonly source: Source
      readonly id: string
      readonly startMs: number
      readonly endMs: number
      readonly description: string | null
    } | undefined
  }>
}

interface Span {
  readonly startMs: number
  readonly endMs: number
}

interface SessionBlock extends Span {
  readonly sourceStartMs?: number | undefined
}

/** Milliseconds the spans cover together, each instant once. */
const unionMs = (spans: ReadonlyArray<Span>): number => {
  let coveredMs = 0
  let endMs = Number.NEGATIVE_INFINITY
  for (const span of [...spans].sort((a, b) => a.startMs - b.startMs)) {
    const startMs = Math.max(span.startMs, endMs)
    if (span.endMs > startMs) coveredMs += span.endMs - startMs
    endMs = Math.max(endMs, span.endMs)
  }
  return coveredMs
}

/** Existing provider seconds overlapping one credited block, unioned and capped by its credit. */
export const recordedSecondsInBlock = (
  block: { readonly startMs: number; readonly endMs: number; readonly seconds: number },
  intervals: ReadonlyArray<{
    readonly startMs: number
    readonly endMs: number
    readonly source: Source
  }>,
  source: Source
): number =>
  Math.min(
    block.seconds,
    unionMs(
      intervals
        .filter((interval) => interval.source === source)
        .map((interval) => ({
          startMs: Math.max(block.startMs, interval.startMs),
          endMs: Math.min(block.endMs, interval.endMs)
        }))
    ) / 1000
  )

/**
 * Seconds a ticket's day total counts twice because its entries overlap: their summed length minus
 * their union. A day total minus this counts every minute once, so two entries over the same half
 * hour hold half an hour, while two adjacent half hours still hold an hour.
 */
export const overlapExcessSeconds = (intervals: ReadonlyArray<CoveredInterval>, source: Source): number => {
  const spans = intervals.filter((interval) => interval.source === source && interval.endMs > interval.startMs)
  return (spans.reduce((total, span) => total + span.endMs - span.startMs, 0) - unionMs(spans)) / 1000
}

// Markers are machine-written without whitespace, so a line break or space always ends one.
const sourceMarkerPattern = /\[jcf-source:([^\]\s]+)\]/g

/** Complete durable markers already present in a provider description. */
export const markers = (
  description: string
): ReadonlyArray<string> => [...new Set([...description.matchAll(sourceMarkerPattern)].map((match) => match[0]))]

/** Keep server-owned source markers stable while allowing the visible description to change. */
export const retainMarkers = (current: string, replacement: string): string => {
  const retained = markers(current)
  const submitted = markers(replacement)
  if (
    retained.length === submitted.length &&
    retained.every((value) => submitted.includes(value))
  ) return replacement

  const visible = replacement.replace(sourceMarkerPattern, "").trimEnd()
  return [visible, ...retained].filter((part) => part.length > 0).join("\n")
}

/** Stable key for one original row and source cluster. */
export const blockKey = (rowId: string, sourceStartMs: number): string => JSON.stringify([rowId, sourceStartMs])

/** Provider-visible correlation retained when a person changes the attributed ticket. */
export const marker = (rowId: string, sourceStartMs: number): string =>
  `[jcf-source:${encodeURIComponent(rowId)}:${String(sourceStartMs)}]`

interface MarkedEntry {
  readonly entryEndMs: number
  readonly entryStartMs: number
  readonly id: string
  readonly key: string
  readonly rowId: string
  readonly seconds: number
  readonly source: Source
  readonly sourceStartMs: number
}

/** Provider-ID-verified private projection; never serialized into a browser response. */
export interface ResolvedEntry {
  readonly source: Source
  readonly id: string
  readonly rowId: string
  readonly sourceStartMs: number
  readonly startMs: number
  readonly endMs: number
}

/** Ambiguous ordinary Clockify time holds only the credited blocks it intersects. */
export const unlinkedClockifyOverlaps = (
  blocks: ReadonlyArray<{ readonly startMs: number; readonly endMs: number }>,
  unlinked: ReadonlyArray<RecordedRow>,
  resolved: ReadonlyArray<ResolvedEntry> = []
): ReadonlyArray<boolean> => {
  const bound = new Set(resolved.filter((entry) => entry.source === "clockify").map((entry) => entry.id))
  const ordinary = unlinked.flatMap((row) =>
    row.intervals.flatMap(({ entry }) => entry?.source === "clockify" && !bound.has(entry.id) ? [entry] : [])
  )
  return blocks.map((block) =>
    ordinary.some((entry) => Math.min(block.endMs, entry.endMs) > Math.max(block.startMs, entry.startMs))
  )
}

/** One provider entry's wall-clock span. */
export interface CoveredInterval {
  readonly source: Source
  readonly startMs: number
  readonly endMs: number
}

/**
 * Ordinary entries on other tickets, as provider intervals.
 *
 * An entry someone logged by hand on another ticket during a session says that wall-clock time went
 * there, so the session must not log it again. Entries jcf wrote (bound in the private ledger) are
 * accounted by their binding and never count here; an entry that only carries a source marker is
 * ordinary time and does. Callers union these with the ticket's own entries, so time two entries
 * cover counts once and a write lands only in what neither covers.
 */
export const otherTicketIntervals = (
  recorded: ReadonlyArray<RecordedRow>,
  ticketKey: string,
  resolved: ReadonlyArray<ResolvedEntry> = []
): ReadonlyArray<CoveredInterval> => {
  const bound = new Set(resolved.map((entry) => `${entry.source}\u0000${entry.id}`))
  const seen = new Set<string>()
  return recorded.flatMap((row) =>
    row.ticketKey === undefined || row.ticketKey === ticketKey ?
      [] :
      row.intervals.flatMap(({ entry }) => {
        if (entry === undefined) return []
        const key = `${entry.source}\u0000${entry.id}`
        if (bound.has(key) || seen.has(key)) return []
        seen.add(key)
        return [{ source: entry.source, startMs: entry.startMs, endMs: entry.endMs }]
      })
  )
}

/**
 * Where entries the ledger binds to a session row sit now, outside the row a write lands on
 * (`placedRowId`, the session's own row unless the write is retargeted). The placed row's entries are
 * already its own cover, so placement leaves only these other minutes out, and a top-up never lands
 * over a corrected entry.
 */
export const boundElsewhereIntervals = (
  recorded: ReadonlyArray<RecordedRow>,
  rowId: string,
  resolved: ReadonlyArray<ResolvedEntry> = [],
  placedRowId: string = rowId
): ReadonlyArray<CoveredInterval> => {
  const bound = new Map(
    resolved.filter((entry) => entry.rowId === rowId).map((entry) => [`${entry.source}\u0000${entry.id}`, entry])
  )
  const seen = new Set<string>()
  return recorded.flatMap((row) =>
    `${row.day}:${row.ticketKey}` === placedRowId ?
      [] :
      row.intervals.flatMap(({ entry }) => {
        if (entry === undefined) return []
        const key = `${entry.source}\u0000${entry.id}`
        if (!bound.has(key) || seen.has(key)) return []
        seen.add(key)
        return [{ source: entry.source, startMs: entry.startMs, endMs: entry.endMs }]
      })
  )
}

/** Seconds of a block that entries elsewhere cover beyond what the ticket's own entries already do. */
export const coveredBeyond = (
  block: { readonly startMs: number; readonly endMs: number; readonly seconds: number },
  own: ReadonlyArray<CoveredInterval>,
  elsewhere: ReadonlyArray<CoveredInterval>,
  source: Source
): number => recordedSecondsInBlock(block, [...own, ...elsewhere], source) - recordedSecondsInBlock(block, own, source)

/**
 * Entries the private ledger binds to a session block, deduplicated across day slices and omitted from
 * their source row. Only a binding counts: a source marker in the text links nothing.
 */
const markedEntries = (
  recorded: ReadonlyArray<RecordedRow>,
  resolved: ReadonlyArray<ResolvedEntry>
): ReadonlyArray<MarkedEntry> => {
  const discovered: Array<MarkedEntry> = []
  const seen = new Set<string>()
  const byId = new Map(resolved.map((entry) => [`${entry.source}\u0000${entry.id}`, entry]))
  for (const row of recorded) {
    for (const interval of row.intervals) {
      const entry = interval.entry
      if (entry === undefined) continue
      const bound = byId.get(`${entry.source}\u0000${entry.id}`)
      if (bound === undefined) continue
      const key = blockKey(bound.rowId, bound.sourceStartMs)
      const seenKey = `${entry.source}\u0000${entry.id}\u0000${key}`
      if (seen.has(seenKey) || `${row.day}:${row.ticketKey}` === bound.rowId) continue
      seen.add(seenKey)
      discovered.push({
        entryEndMs: bound.endMs,
        entryStartMs: bound.startMs,
        id: entry.id,
        key,
        rowId: bound.rowId,
        seconds: Math.max(0, (bound.endMs - bound.startMs) / 1000),
        source: entry.source,
        sourceStartMs: bound.sourceStartMs
      })
    }
  }
  return discovered
}

/**
 * Assign marked entries to the current reconstruction of their source blocks.
 *
 * A watch window can clip a continuous source cluster, so its marker start is not necessarily the
 * start a later week read reconstructs. Prefer exact identity, then a block containing that marker,
 * then provider-time overlap. Each marker chooses one block so a long edited entry cannot consume
 * two genuinely separate stretches.
 */
const assignedEntries = (
  recorded: ReadonlyArray<RecordedRow>,
  rowId: string,
  blocks: ReadonlyArray<SessionBlock>,
  sides: { readonly clockify: boolean; readonly jira: boolean },
  resolved: ReadonlyArray<ResolvedEntry>
): ReadonlyArray<{ readonly index: number; readonly entry: MarkedEntry }> => {
  const assigned: Array<{ readonly index: number; readonly entry: MarkedEntry }> = []
  for (const entry of markedEntries(recorded, resolved)) {
    if (entry.rowId !== rowId || !sides[entry.source]) continue
    let index = -1
    let bestOverlap = 0
    for (const [candidate, block] of blocks.entries()) {
      if ((block.sourceStartMs ?? block.startMs) !== entry.sourceStartMs) continue
      const overlap = Math.max(0, Math.min(block.endMs, entry.entryEndMs) - Math.max(block.startMs, entry.entryStartMs))
      if (overlap > bestOverlap) {
        bestOverlap = overlap
        index = candidate
      }
    }
    if (index < 0) index = blocks.findIndex((block) => (block.sourceStartMs ?? block.startMs) === entry.sourceStartMs)
    if (index < 0) {
      index = blocks.findIndex((block) => {
        const sourceStartMs = block.sourceStartMs ?? block.startMs
        return entry.sourceStartMs >= sourceStartMs && entry.sourceStartMs < block.endMs
      })
    }
    if (index < 0) {
      let bestOverlap = 0
      for (const [candidate, block] of blocks.entries()) {
        const overlap = Math.max(
          0,
          Math.min(block.endMs, entry.entryEndMs) - Math.max(block.startMs, entry.entryStartMs)
        )
        if (overlap > bestOverlap) {
          bestOverlap = overlap
          index = candidate
        }
      }
    }
    if (index >= 0 && index < blocks.length) assigned.push({ index, entry })
  }
  return assigned
}

const sumByBlock = (
  blocks: ReadonlyArray<SessionBlock>,
  assigned: ReadonlyArray<{ readonly index: number; readonly entry: MarkedEntry }>,
  seconds: (entry: MarkedEntry, block: SessionBlock) => number
): ReadonlyArray<ConsumedSeconds> => {
  const result = blocks.map((): ConsumedSeconds => ({ clockify: 0, jira: 0 }))
  for (const { entry, index } of assigned) {
    const current = result[index]
    const block = blocks[index]
    if (current === undefined || block === undefined) continue
    result[index] = { ...current, [entry.source]: current[entry.source] + seconds(entry, block) }
  }
  return result
}

/** Corrected seconds per block: every bound entry's whole duration, wherever it sits now. */
export const consumptionForBlocks = (
  recorded: ReadonlyArray<RecordedRow>,
  rowId: string,
  blocks: ReadonlyArray<SessionBlock>,
  sides: { readonly clockify: boolean; readonly jira: boolean } = { clockify: true, jira: true },
  resolved: ReadonlyArray<ResolvedEntry> = []
): ReadonlyArray<ConsumedSeconds> =>
  sumByBlock(blocks, assignedEntries(recorded, rowId, blocks, sides, resolved), (entry) => entry.seconds)

/**
 * The part of each block's corrected seconds that its bound entries do not sit inside the block for.
 * Callers count the in-block part as covered minutes, unioned with every other entry there, and add
 * this remainder: a corrected entry moved away still consumes its credit, and one coinciding with
 * another entry counts once.
 */
export const correctedOutsideBlocks = (
  recorded: ReadonlyArray<RecordedRow>,
  rowId: string,
  blocks: ReadonlyArray<SessionBlock>,
  sides: { readonly clockify: boolean; readonly jira: boolean },
  resolved: ReadonlyArray<ResolvedEntry>
): ReadonlyArray<ConsumedSeconds> =>
  sumByBlock(blocks, assignedEntries(recorded, rowId, blocks, sides, resolved), (entry, block) =>
    Math.max(
      0,
      entry.seconds -
        Math.max(0, Math.min(block.endMs, entry.entryEndMs) - Math.max(block.startMs, entry.entryStartMs)) / 1000
    ))

/** Rebuild corrected-ticket consumption from provider entries, preserving sides not read. */
export const reconcile = (
  recorded: ReadonlyArray<RecordedRow>,
  previous: Consumption = new Map(),
  sides: { readonly clockify: boolean; readonly jira: boolean } = { clockify: true, jira: true },
  resolved: ReadonlyArray<ResolvedEntry> = []
): Consumption => {
  const discovered: Consumption = new Map()
  for (const entry of markedEntries(recorded, resolved)) {
    const held = discovered.get(entry.key) ?? { clockify: 0, jira: 0 }
    discovered.set(entry.key, { ...held, [entry.source]: held[entry.source] + entry.seconds })
  }
  const reconciled: Consumption = new Map()
  for (const key of new Set([...previous.keys(), ...discovered.keys()])) {
    const old = previous.get(key) ?? { clockify: 0, jira: 0 }
    const fresh = discovered.get(key) ?? { clockify: 0, jira: 0 }
    const value = {
      clockify: sides.clockify ? fresh.clockify : old.clockify,
      jira: sides.jira ? fresh.jira : old.jira
    }
    if (value.clockify > 0 || value.jira > 0) reconciled.set(key, value)
  }
  return reconciled
}
