/** Private, versioned bindings between confirmed session writes and provider entries. */
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as Schema from "effect/Schema"
import { ConfigService } from "./ConfigService.js"

const validDuration = (value: { readonly startMs: number; readonly endMs: number; readonly seconds: number }) =>
  value.endMs > value.startMs && Math.abs((value.endMs - value.startMs) / 1000 - value.seconds) < 0.000_001

const Identity = Schema.Struct({
  provider: Schema.Literals(["clockify", "jira"]),
  scope: Schema.NonEmptyString,
  rowId: Schema.NonEmptyString,
  sourceStartMs: Schema.Finite,
  startMs: Schema.Finite,
  endMs: Schema.Finite,
  seconds: Schema.Finite.check(Schema.isGreaterThan(0)),
  ticketKey: Schema.NonEmptyString
}).check(
  Schema.makeFilter(
    validDuration,
    {
      expected: "source segment duration matches its interval"
    }
  )
)

export interface SourceIdentity extends Schema.Schema.Type<typeof Identity> {}

const LegacyBinding = Identity.pipe(Schema.fieldsAssign({ entryId: Schema.NonEmptyString }))
/** Jira provider time, not the machine clock; old bindings have no ordering checkpoint. */
const jiraCreatedAtMs = Schema.Number.check(Schema.makeFilter(
  (value) => Number.isSafeInteger(value) && value >= 0,
  { expected: "safe Jira worklog creation timestamp" }
))
const Binding = LegacyBinding.pipe(Schema.fieldsAssign({
  jiraCreatedAtMs: Schema.optionalKey(jiraCreatedAtMs)
}))
export interface SourceBinding extends Schema.Schema.Type<typeof Binding> {}
// A binding the stored ledger accepts: what a held first scan may keep from the markers it saw.
const isStorableBinding = (binding: SourceBinding): boolean => Schema.is(Binding)(binding) && validDuration(binding)

const ReviewedWindow = Schema.Struct({
  provider: Schema.Literals(["clockify", "jira"]),
  scope: Schema.NonEmptyString,
  fromMs: Schema.Finite,
  toMs: Schema.Finite
}).check(Schema.makeFilter((value) => value.toMs > value.fromMs, { expected: "non-empty review window" }))
export interface SourceWindow extends Schema.Schema.Type<typeof ReviewedWindow> {}

const ObservedUnbound = Schema.Struct({
  provider: Schema.Literals(["clockify", "jira"]),
  scope: Schema.NonEmptyString,
  entryId: Schema.NonEmptyString,
  startMs: Schema.Finite,
  /**
   * The {@link entryFingerprint} of the entry when it was admitted or shown in a review. Missing only on
   * records written before fingerprints were kept: such an entry holds until a person reviews it again.
   */
  fingerprint: Schema.optionalKey(Schema.NonEmptyString)
})

/** One provider entry as a scan sees it, with its {@link entryFingerprint}. */
export interface ObservedEntry {
  readonly entryId: string
  readonly startMs: number
  readonly fingerprint: string
}

/** An entry a person reviewed, with the fingerprint of what they were shown. */
export interface ReviewedEntry {
  readonly entryId: string
  readonly startMs: number
  readonly fingerprint: string
}

/**
 * An entry's end, ticket and text as one exact key, so the ledger can tell a reviewed entry was later
 * lengthened, moved to another ticket or reworded. The text is the exact stored comment where the
 * provider keeps more than its description (Jira), so an edit the description cannot show still
 * counts. The ID and start are stored beside it. Kept as text rather than a digest: equality is all
 * it is used for, and the ledger is private.
 */
export const entryFingerprint = (entry: {
  readonly endMs: number
  readonly ticketKey: string | null
  readonly description: string | null
  readonly evidence?: string | undefined
}): string => JSON.stringify([entry.endMs, entry.ticketKey, entry.evidence ?? entry.description])

const LegacyLedgerFile = Schema.Struct({
  version: Schema.Literal(1),
  reviewedWindows: Schema.Array(ReviewedWindow),
  pending: Schema.Array(Identity),
  bindings: Schema.Array(LegacyBinding)
})

const V2LedgerFile = Schema.Struct({
  version: Schema.Literal(2),
  reviewedWindows: Schema.Array(ReviewedWindow),
  pending: Schema.Array(Identity),
  bindings: Schema.Array(LegacyBinding),
  observedUnbound: Schema.Array(ObservedUnbound)
})

const V3LedgerFile = Schema.Struct({
  version: Schema.Literal(3),
  reviewedWindows: Schema.Array(ReviewedWindow),
  pending: Schema.Array(Identity),
  bindings: Schema.Array(LegacyBinding),
  observedUnbound: Schema.Array(ObservedUnbound)
})

const V4LedgerFile = Schema.Struct({
  version: Schema.Literal(4),
  reviewedWindows: Schema.Array(ReviewedWindow),
  pending: Schema.Array(Identity),
  bindings: Schema.Array(Binding),
  observedUnbound: Schema.Array(ObservedUnbound)
})

const EntryIdentity = Schema.Struct({
  provider: Identity.fields.provider,
  scope: Schema.NonEmptyString,
  entryId: Schema.NonEmptyString
})
interface EntryIdentity extends Schema.Schema.Type<typeof EntryIdentity> {}

/** Server-private replacement intent; provider/account coordinates never cross the web boundary. */
const ReplacementRequest = EntryIdentity.pipe(Schema.fieldsAssign({
  originalTicketKey: Schema.NullOr(Schema.String),
  ticketKey: Schema.NonEmptyString,
  startMs: Schema.Finite,
  endMs: Schema.Finite,
  description: Schema.String
})).check(Schema.makeFilter((value) => value.endMs > value.startMs, { expected: "positive replacement duration" }))
export interface ReplacementRequest extends Schema.Schema.Type<typeof ReplacementRequest> {}

const ReplacementEntry = Schema.Struct({
  entryId: Schema.NonEmptyString,
  ticketKey: Schema.NonEmptyString,
  startMs: Schema.Finite,
  endMs: Schema.Finite,
  jiraCreatedAtMs: Schema.optionalKey(jiraCreatedAtMs)
}).check(Schema.makeFilter((value) => value.endMs > value.startMs, { expected: "positive replacement duration" }))
interface ReplacementEntry extends Schema.Schema.Type<typeof ReplacementEntry> {}

const ReplacementIntent = Schema.TaggedUnion({
  Pending: { ...ReplacementRequest.fields, replacementId: Schema.optionalKey(Schema.NonEmptyString) },
  Verified: { ...ReplacementRequest.fields, replacement: ReplacementEntry }
})

const V5LedgerFile = Schema.Struct({
  ...V4LedgerFile.fields,
  version: Schema.Literal(5),
  replacementIntents: Schema.Array(ReplacementIntent)
})

/** A provider scope whose first scan held: its unreserved markers were taken then, and none since. */
const ScannedScope = Schema.Struct({
  provider: Identity.fields.provider,
  scope: Schema.NonEmptyString
})

const LedgerFile = Schema.Struct({
  ...V5LedgerFile.fields,
  version: Schema.Literal(6),
  scannedScopes: Schema.Array(ScannedScope)
}).check(Schema.makeFilter((value) => {
  const keys = value.bindings.map((binding) => JSON.stringify([binding.provider, binding.scope, binding.entryId]))
  const observedKeys = value.observedUnbound.map((entry) =>
    JSON.stringify([entry.provider, entry.scope, entry.entryId])
  )
  const replacementScopes = value.replacementIntents.map((entry) => JSON.stringify([entry.provider, entry.scope]))
  const scannedScopes = value.scannedScopes.map((entry) => JSON.stringify([entry.provider, entry.scope]))
  return new Set(replacementScopes).size === replacementScopes.length &&
    new Set(scannedScopes).size === scannedScopes.length &&
    value.replacementIntents.every((entry) =>
      entry.endMs > entry.startMs &&
      (entry._tag === "Pending"
        ? entry.replacementId !== entry.entryId
        : entry.replacement.entryId !== entry.entryId && entry.replacement.ticketKey === entry.ticketKey &&
          (entry.replacement.jiraCreatedAtMs === undefined || entry.provider === "jira"))
    ) &&
    new Set(keys).size === keys.length &&
    new Set(observedKeys).size === observedKeys.length &&
    observedKeys.every((key) => !keys.includes(key)) &&
    value.observedUnbound.every((entry) => entry.entryId.trim() !== "") &&
    value.pending.every(validDuration) && value.bindings.every((binding) =>
      validDuration(binding) && (binding.jiraCreatedAtMs === undefined || binding.provider === "jira")
    )
}, { expected: "valid reviewed observations, unique provider entries and source durations" }))

export type LedgerFile = typeof LedgerFile.Type

const empty: LedgerFile = {
  version: 6,
  reviewedWindows: [],
  pending: [],
  bindings: [],
  observedUnbound: [],
  replacementIntents: [],
  scannedScopes: []
}
const decodeStored = Schema.decodeUnknownEffect(
  Schema.fromJsonString(
    Schema.Union([LegacyLedgerFile, V2LedgerFile, V3LedgerFile, V4LedgerFile, V5LedgerFile, LedgerFile])
  ),
  { onExcessProperty: "error" }
)
const decode = (content: string) =>
  decodeStored(content).pipe(
    Effect.flatMap((stored) =>
      stored.version === 6
        ? Effect.succeed(stored)
        : Schema.decodeEffect(LedgerFile)({
          ...stored,
          version: 6,
          observedUnbound: stored.version === 1 ? [] : stored.observedUnbound,
          replacementIntents: stored.version === 5 ? stored.replacementIntents : [],
          scannedScopes: []
        })
    )
  )
const positiveProcessNumber = Schema.Number.check(Schema.makeFilter(
  (value) => Number.isSafeInteger(value) && value > 0,
  { expected: "positive process identity" }
))
const LockOwner = Schema.Struct({
  version: Schema.Literal(1),
  pid: positiveProcessNumber,
  namespace: positiveProcessNumber
})
const decodeLockOwner = Schema.decodeUnknownEffect(Schema.fromJsonString(LockOwner), { onExcessProperty: "error" })
const lockOwner = (pid: number, namespace: number): typeof LockOwner.Type => ({ version: 1, pid, namespace })

export class SourceLedgerError extends Schema.TaggedError<SourceLedgerError>()("SourceLedgerError", {
  message: Schema.String,
  /** A known review hold can be reported by a scan; storage and identity failures still fail it. */
  reason: Schema.optionalKey(Schema.Literal("review-required")),
  cause: Schema.optionalKey(Schema.Defect())
}) {}

export interface SourceLedgerContract {
  readonly read: Effect.Effect<LedgerFile, SourceLedgerError>
  readonly assertNoLegacyClockify: (legacyScope: string) => Effect.Effect<void, SourceLedgerError>
  readonly reserve: (identity: SourceIdentity, legacyScope?: string) => Effect.Effect<void, SourceLedgerError>
  readonly bind: (
    identity: SourceIdentity,
    entryId: string,
    jiraCreatedAtMs?: number
  ) => Effect.Effect<void, SourceLedgerError>
  readonly release: (identity: SourceIdentity) => Effect.Effect<void, SourceLedgerError>
  /** Reserve before POST; an interrupted or failed POST is never permission to repeat it. */
  readonly reserveReplacement: (request: ReplacementRequest) => Effect.Effect<void, SourceLedgerError>
  /** Retain an acknowledged remote ID before attempting its full provider verification. */
  readonly identifyReplacement: (entry: EntryIdentity, replacementId: string) => Effect.Effect<void, SourceLedgerError>
  /** Copy source claims or remember an ordinary replacement before the original can be deleted. */
  readonly verifyReplacement: (
    entry: EntryIdentity,
    replacement: ReplacementEntry,
    /** The replacement's {@link entryFingerprint}, so a later edit of it holds like any reviewed entry. */
    fingerprint: string
  ) => Effect.Effect<void, SourceLedgerError>
  /** Remove only the deleted entry's scoped bindings; other providers and accounts retain their claims. */
  readonly removeEntry: (
    entry: { readonly provider: "clockify" | "jira"; readonly scope: string; readonly entryId: string }
  ) => Effect.Effect<void, SourceLedgerError>
  /** Retain original source identity on a replacement entry before the original is deleted. */
  readonly copyEntry: (
    entry: { readonly provider: "clockify" | "jira"; readonly scope: string; readonly entryId: string },
    replacement: { readonly entryId: string; readonly ticketKey: string; readonly jiraCreatedAtMs?: number }
  ) => Effect.Effect<void, SourceLedgerError>
  readonly ensureWindow: (
    window: SourceWindow,
    observed: ReadonlyArray<ObservedEntry>,
    markerBindings: ReadonlyArray<SourceBinding>,
    legacyScope?: string
  ) => Effect.Effect<void, SourceLedgerError>
  /** Persist a person's private review of one provider window; see {@link markReviewed}. */
  readonly markReviewed: (
    window: SourceWindow,
    ordinary: ReadonlyArray<ReviewedEntry>,
    legacyScope?: string
  ) => Effect.Effect<void, SourceLedgerError>
  /** Remember an entry jcf just wrote by hand as known ordinary time; see {@link noteOwnWrite}. */
  readonly noteOwnWrite: (
    provider: "clockify" | "jira",
    scope: string,
    entry: ReviewedEntry
  ) => Effect.Effect<void, SourceLedgerError>
}

export class SourceLedger extends Context.Service<SourceLedger, SourceLedgerContract>()("jcf/SourceLedger") {}

const sameIdentity = (left: SourceIdentity, right: SourceIdentity): boolean =>
  left.provider === right.provider && left.scope === right.scope && left.rowId === right.rowId &&
  left.sourceStartMs === right.sourceStartMs && left.startMs === right.startMs &&
  left.endMs === right.endMs && left.seconds === right.seconds && left.ticketKey === right.ticketKey

const hasLegacyClockify = (current: LedgerFile, legacyScope: string): boolean =>
  current.reviewedWindows.some((value) => value.provider === "clockify" && value.scope === legacyScope) ||
  current.observedUnbound.some((value) => value.provider === "clockify" && value.scope === legacyScope) ||
  current.pending.some((value) => value.provider === "clockify" && value.scope === legacyScope) ||
  current.bindings.some((value) => value.provider === "clockify" && value.scope === legacyScope) ||
  current.replacementIntents.some((value) => value.provider === "clockify" && value.scope === legacyScope)

const sameEntry = (left: EntryIdentity, right: EntryIdentity): boolean =>
  left.provider === right.provider && left.scope === right.scope && left.entryId === right.entryId

const rejectLegacyClockify = (current: LedgerFile, legacyScope: string) =>
  hasLegacyClockify(current, legacyScope)
    ? Effect.fail(
      new SourceLedgerError({
        message: "Earlier Clockify scope needs private manual consumption review",
        reason: "review-required"
      })
    )
    : Effect.void

/**
 * Rejects a ledger no write would accept. Every update runs it before persisting, and a preview runs
 * it on its in-memory copy so it fails exactly where a real run would.
 */
export const checkUpdate = (next: LedgerFile): Effect.Effect<LedgerFile, SourceLedgerError> =>
  Schema.decodeEffect(LedgerFile)(next).pipe(
    Effect.as(next),
    Effect.mapError((cause) => new SourceLedgerError({ message: "Invalid consumption ledger update", cause }))
  )

/**
 * Records one provider window as reviewed, binding its source-marked entries and noting the rest as
 * ordinary, each with its fingerprint. Pure over the ledger: `ensureWindow` persists the result, and a
 * preview applies it in memory so a narrowed run never leaves its partial view in the ledger. Returns
 * `current` itself when the window adds nothing, so a caller can skip the write.
 *
 * Holds with `review-required` when an entry already noted changed its start or fingerprint (or was
 * noted before fingerprints were kept), when a new ordinary entry is not later than everything already
 * reviewed, or, once the scope has any reviewed history, when a new marked entry has no pending write
 * of exactly that segment: a marker is text anyone can type, so only a write this ledger reserved
 * vouches for it, before or after the reviewed days. One reservation vouches for one entry: two new
 * entries naming the same reservation both hold. Only a scope's first scan binds markers unreserved;
 * when that scan holds, `ensureWindow` keeps the markers it saw through {@link closeBootstrap}, so a
 * marker typed while the hold waits needs a reserved write like any later one.
 */
export const reviewWindow = Effect.fn("SourceLedger.reviewWindow")(function*(
  current: LedgerFile,
  window: SourceWindow,
  observed: ReadonlyArray<ObservedEntry>,
  markerBindings: ReadonlyArray<SourceBinding>,
  legacyScope?: string
) {
  if (window.provider === "clockify" && legacyScope !== undefined) {
    yield* rejectLegacyClockify(current, legacyScope)
  }
  if (
    window.toMs <= window.fromMs ||
    observed.some((entry) => entry.entryId.trim() === "" || !Number.isFinite(entry.startMs))
  ) {
    return yield* new SourceLedgerError({ message: "Invalid provider review window" })
  }
  const priorWindows = current.reviewedWindows.filter((known) =>
    known.provider === window.provider && known.scope === window.scope
  )
  const latestReviewedEnd = priorWindows.reduce((latest, known) => Math.max(latest, known.toMs), -Infinity)
  const bootstrapOpen = firstScanPending(current, window)
  const knownBindings = [...current.bindings, ...markerBindings].filter((binding) =>
    binding.provider === window.provider && binding.scope === window.scope
  )
  const knownBoundIds = new Set(knownBindings.map((binding) => binding.entryId))
  const previousOrdinary = current.observedUnbound.filter((entry) =>
    entry.provider === window.provider && entry.scope === window.scope
  )
  const ordinaryById = new Map(previousOrdinary.map((entry) => [entry.entryId, entry]))
  if (
    new Set(observed.map((entry) => entry.entryId)).size !== observed.length ||
    markerBindings.some((binding) =>
      binding.provider !== window.provider || binding.scope !== window.scope ||
      binding.entryId.trim() === "" ||
      ordinaryById.has(binding.entryId)
    ) ||
    observed.some((entry) => {
      const known = ordinaryById.get(entry.entryId)
      // A reviewed entry stays cleared only while it is what the person saw.
      return known !== undefined && (known.startMs !== entry.startMs || known.fingerprint !== entry.fingerprint)
    })
  ) {
    return yield* new SourceLedgerError({
      message: "Unlinked earlier provider entries need private manual review before session writes",
      reason: "review-required"
    })
  }
  const newBindings = markerBindings.filter((binding) =>
    !current.bindings.some((known) =>
      known.provider === binding.provider &&
      known.scope === binding.scope && known.entryId === binding.entryId
    )
  )
  const newlyOrdinary = observed.filter((entry) =>
    !knownBoundIds.has(entry.entryId) && !ordinaryById.has(entry.entryId)
  )
  // Which reservation vouches for each new marker; one reservation is one write, so it vouches once.
  const claims = newBindings.map((binding) => current.pending.findIndex((pending) => sameIdentity(pending, binding)))
  if (
    claims.some((claim) => !bootstrapOpen && (claim === -1 || claims.indexOf(claim) !== claims.lastIndexOf(claim))) ||
    newlyOrdinary.some((entry) =>
      priorWindows.length === 0 || window.fromMs > latestReviewedEnd ||
      entry.startMs < latestReviewedEnd ||
      entry.startMs < window.fromMs || entry.startMs >= window.toMs
    )
  ) {
    return yield* new SourceLedgerError({
      message: "Unlinked earlier provider entries need private manual review before session writes",
      reason: "review-required"
    })
  }
  const covered = priorWindows.some((known) => known.fromMs <= window.fromMs && known.toMs >= window.toMs)
  if (covered && newBindings.length === 0 && newlyOrdinary.length === 0) return current
  const next: LedgerFile = {
    ...current,
    reviewedWindows: covered ? current.reviewedWindows : [...current.reviewedWindows, window],
    bindings: [...current.bindings, ...newBindings],
    observedUnbound: [
      ...current.observedUnbound,
      ...newlyOrdinary.map((entry) => ({
        provider: window.provider,
        scope: window.scope,
        entryId: entry.entryId,
        startMs: entry.startMs,
        fingerprint: entry.fingerprint
      }))
    ]
  }
  return next
})

const scanned = (current: LedgerFile, window: SourceWindow): boolean =>
  current.scannedScopes.some((known) => known.provider === window.provider && known.scope === window.scope)

/**
 * True while a scope has neither a reviewed window nor a scan: its first scan still binds the markers
 * it sees without a reserved write. The review command checks it, because marking a window reviewed
 * ends that first scan, and markers it has not bound yet would then hold for good.
 */
export const firstScanPending = (current: LedgerFile, window: SourceWindow): boolean =>
  !scanned(current, window) &&
  !current.reviewedWindows.some((known) => known.provider === window.provider && known.scope === window.scope)

/**
 * Ends a scope's first scan after it held: binds the markers that scan saw (the ones it would have
 * bound had it passed) and records the scope as scanned, so {@link reviewWindow} asks every later
 * marker for a reserved write. Returns `current` when the scope already has reviewed or scanned
 * history, or when an earlier Clockify scope still waits for review. A marker on an entry already
 * noted as ordinary, already bound, named by more than one marker, or one the ledger cannot store
 * (no length, say) is left out: it stays unlinked, so later scans hold on it.
 */
export const closeBootstrap = (
  current: LedgerFile,
  window: SourceWindow,
  markerBindings: ReadonlyArray<SourceBinding>,
  legacyScope?: string
): LedgerFile => {
  const inScope = (entry: { readonly provider: string; readonly scope: string }) =>
    entry.provider === window.provider && entry.scope === window.scope
  if (
    scanned(current, window) || current.reviewedWindows.some(inScope) ||
    (window.provider === "clockify" && legacyScope !== undefined && hasLegacyClockify(current, legacyScope))
  ) return current
  const taken = new Set(
    [...current.bindings, ...current.observedUnbound].filter(inScope).map((entry) => entry.entryId)
  )
  const markerIds = markerBindings.map((binding) => binding.entryId)
  const admissible = markerBindings.filter((binding) =>
    inScope(binding) && isStorableBinding(binding) && binding.entryId.trim() !== "" && !taken.has(binding.entryId) &&
    markerIds.indexOf(binding.entryId) === markerIds.lastIndexOf(binding.entryId)
  )
  return {
    ...current,
    bindings: [...current.bindings, ...admissible],
    scannedScopes: [...current.scannedScopes, { provider: window.provider, scope: window.scope }]
  }
}

/**
 * Records a window the person reviewed by hand (`jcf sync review`): each listed entry becomes an
 * ordinary entry with the start and fingerprint it had when shown, and the window becomes reviewed.
 * A later scan still checks every entry of the window, so only these entries, unchanged, stop
 * holding; one edited, added or starting outside the window holds again. Only the review command
 * calls this, after the person typed the count of entries it lists; a scan never does. Entries
 * already linked to a session are refused, because a review would otherwise turn a claim into
 * ordinary time.
 */
export const markReviewed = Effect.fn("SourceLedger.markReviewed")(function*(
  current: LedgerFile,
  window: SourceWindow,
  ordinary: ReadonlyArray<ReviewedEntry>,
  legacyScope?: string
) {
  if (window.provider === "clockify" && legacyScope !== undefined) {
    yield* rejectLegacyClockify(current, legacyScope)
  }
  const inScope = (entry: { readonly provider: string; readonly scope: string }) =>
    entry.provider === window.provider && entry.scope === window.scope
  const ids = new Set(ordinary.map((entry) => entry.entryId))
  if (
    window.toMs <= window.fromMs || ordinary.length === 0 || ids.size !== ordinary.length ||
    ordinary.some((entry) =>
      entry.entryId.trim() === "" || entry.fingerprint === "" || !Number.isFinite(entry.startMs) ||
      entry.startMs < window.fromMs || entry.startMs >= window.toMs
    )
  ) {
    return yield* new SourceLedgerError({ message: "Invalid provider review window" })
  }
  if (current.bindings.some((binding) => inScope(binding) && ids.has(binding.entryId))) {
    return yield* new SourceLedgerError({ message: "A reviewed entry is already linked to a session" })
  }
  const covered = current.reviewedWindows.some((known) =>
    inScope(known) && known.fromMs <= window.fromMs && known.toMs >= window.toMs
  )
  const next: LedgerFile = {
    ...current,
    reviewedWindows: covered ? current.reviewedWindows : [...current.reviewedWindows, window],
    observedUnbound: [
      ...current.observedUnbound.filter((entry) => !(inScope(entry) && ids.has(entry.entryId))),
      ...ordinary.map((entry) => ({
        provider: window.provider,
        scope: window.scope,
        entryId: entry.entryId,
        startMs: entry.startMs,
        fingerprint: entry.fingerprint
      }))
    ]
  }
  return next
})

/**
 * Records an entry jcf itself just wrote outside a session (a by-hand web entry or a classic copy),
 * read back from the provider and fingerprinted like a scan, so the next scan treats it as known
 * ordinary time instead of an unreviewed later entry. Windows are left alone: only this entry, while
 * unchanged, stops holding. It needs no reviewed window around it: a fresh ledger or a day past the
 * reviewed ones remembers it too, while unknown entries next to it still hold. An entry already
 * linked to a session, or noted with another start or fingerprint, is refused; noting the same entry
 * again changes nothing.
 */
export const noteOwnWrite = Effect.fn("SourceLedger.noteOwnWrite")(function*(
  current: LedgerFile,
  provider: "clockify" | "jira",
  scope: string,
  entry: ReviewedEntry
) {
  const sameEntryId = (known: { readonly provider: string; readonly scope: string; readonly entryId: string }) =>
    known.provider === provider && known.scope === scope && known.entryId === entry.entryId
  if (
    scope.trim() === "" || entry.entryId.trim() === "" || entry.fingerprint === "" ||
    !Number.isFinite(entry.startMs)
  ) {
    return yield* new SourceLedgerError({ message: "Invalid own provider entry" })
  }
  if (current.bindings.some(sameEntryId)) {
    return yield* new SourceLedgerError({ message: "An own provider entry is already linked to a session" })
  }
  const known = current.observedUnbound.find(sameEntryId)
  if (known !== undefined) {
    if (known.startMs === entry.startMs && known.fingerprint === entry.fingerprint) return current
    return yield* new SourceLedgerError({ message: "An own provider entry was already noted differently" })
  }
  const next: LedgerFile = {
    ...current,
    observedUnbound: [...current.observedUnbound, {
      provider,
      scope,
      entryId: entry.entryId,
      startMs: entry.startMs,
      fingerprint: entry.fingerprint
    }]
  }
  return next
})

/** A pending remote create never becomes permission to repeat it after a crash. */
export const layer = Layer.effect(
  SourceLedger,
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const config = yield* ConfigService
    const dir = yield* config.configDir
    const file = path.join(dir, "source-consumption.v1.json")
    const temporary = `${file}.tmp`
    const lock = `${file}.lock`
    const recovery = `${lock}.recovery`

    const ownLockIdentity = Effect.gen(function*() {
      const stat = yield* fs.readFileString("/proc/self/stat")
      const pid = Number(/^\d+/u.exec(stat)?.[0])
      const namespace = Option.getOrUndefined((yield* fs.stat("/proc/self/ns/pid")).ino)
      if (
        !Number.isSafeInteger(pid) || pid <= 0 || namespace === undefined ||
        !Number.isSafeInteger(namespace) || namespace <= 0
      ) return null
      return lockOwner(pid, namespace)
    }).pipe(
      Effect.catch((error) =>
        Effect.logDebug("No verifiable process namespace; a leftover lock needs manual recovery", error).pipe(
          Effect.as(null)
        )
      )
    )

    const acquireLock = Effect.gen(function*() {
      // On hosts without a verifiable process namespace, exclusive creation still works; a
      // leftover lock requires manual recovery rather than a guessed liveness decision.
      const owner = yield* ownLockIdentity
      const content = owner === null ? "held" : JSON.stringify(owner)
      yield* fs.writeFileString(lock, content, { flag: "wx", mode: 0o600 }).pipe(
        Effect.catch((cause) =>
          Effect.gen(function*() {
            if (!(yield* fs.exists(lock))) return yield* cause
            yield* fs.writeFileString(recovery, "recovering", { flag: "wx", mode: 0o600 })
            return yield* Effect.gen(function*() {
              const info = yield* fs.stat(lock)
              const realDirectory = yield* fs.realPath(dir)
              if (
                info.type !== "File" || (info.mode & 0o077) !== 0 ||
                (yield* fs.realPath(lock)) !== path.join(realDirectory, "source-consumption.v1.json.lock")
              ) {
                return yield* new SourceLedgerError({
                  message: "Private consumption lock has unsafe type or permissions"
                })
              }
              const previous = yield* decodeLockOwner(yield* fs.readFileString(lock)).pipe(
                Effect.mapError((decodeCause) =>
                  new SourceLedgerError({
                    message: "Private consumption lock needs manual recovery",
                    cause: decodeCause
                  })
                )
              )
              if (owner === null || owner.namespace !== previous.namespace || owner.pid === previous.pid) {
                return yield* new SourceLedgerError({ message: "Private consumption lock may have a live holder" })
              }
              const holderGone = yield* fs.stat(`/proc/${previous.pid}/stat`).pipe(
                Effect.map(() => false),
                Effect.catch((probeCause) =>
                  probeCause.reason._tag === "NotFound"
                    ? Effect.succeed(true)
                    : Effect.fail(probeCause)
                )
              )
              if (!holderGone) {
                return yield* new SourceLedgerError({ message: "Private consumption lock may have a live holder" })
              }
              yield* fs.remove(lock)
              yield* fs.writeFileString(lock, content, { flag: "wx", mode: 0o600 })
            }).pipe(Effect.onExit(() => fs.remove(recovery)))
          })
        )
      )
    })

    const syncPath = (target: string) =>
      Effect.scoped(Effect.gen(function*() {
        const handle = yield* fs.open(target, { flag: "r" })
        yield* handle.sync
      }))

    const read = Effect.gen(function*() {
      const exists = yield* fs.exists(file)
      if (!exists) return empty
      const info = yield* fs.stat(file)
      const directory = yield* fs.stat(dir)
      const realDirectory = yield* fs.realPath(dir)
      const realFile = yield* fs.realPath(file)
      if (
        info.type !== "File" || (info.mode & 0o077) !== 0 ||
        directory.type !== "Directory" || (directory.mode & 0o022) !== 0 ||
        realFile !== path.join(realDirectory, "source-consumption.v1.json")
      ) {
        return yield* new SourceLedgerError({ message: "Private consumption ledger has unsafe permissions or type" })
      }
      return yield* decode(yield* fs.readFileString(file)).pipe(
        Effect.mapError((cause) => new SourceLedgerError({ message: "Private consumption ledger is invalid", cause }))
      )
    }).pipe(
      Effect.mapError((cause) =>
        cause._tag === "SourceLedgerError"
          ? cause
          : new SourceLedgerError({ message: "Could not read private consumption ledger", cause })
      )
    )

    const update = Effect.fn("SourceLedger.update")(
      function*(change: (current: LedgerFile) => Effect.Effect<LedgerFile, SourceLedgerError>) {
        yield* fs.makeDirectory(dir, { recursive: true })
        const directory = yield* fs.stat(dir)
        if (directory.type !== "Directory" || (directory.mode & 0o022) !== 0) {
          return yield* new SourceLedgerError({ message: "Private consumption directory is writable by others" })
        }
        yield* acquireLock
        return yield* Effect.gen(function*() {
          const next = yield* change(yield* read).pipe(Effect.flatMap(checkUpdate))
          // Exclusive creation makes a leftover temp file a visible recovery case, not an overwrite.
          yield* fs.writeFileString(temporary, JSON.stringify(next), { flag: "wx", mode: 0o600 })
          yield* syncPath(temporary)
          yield* fs.rename(temporary, file)
          yield* syncPath(dir)
        }).pipe(Effect.onExit(() => fs.remove(lock)))
      },
      Effect.mapError((cause) =>
        cause._tag === "SourceLedgerError"
          ? cause
          : new SourceLedgerError({ message: "Could not update private consumption ledger", cause })
      )
    )

    const assertNoLegacyClockify = (legacyScope: string) =>
      read.pipe(Effect.flatMap((current) => rejectLegacyClockify(current, legacyScope)))

    const reserve = (identity: SourceIdentity, legacyScope?: string) =>
      update((current) =>
        Effect.gen(function*() {
          if (identity.provider === "clockify" && legacyScope !== undefined) {
            yield* rejectLegacyClockify(current, legacyScope)
          }
          yield* Schema.decodeEffect(Identity)(identity).pipe(
            Effect.mapError((cause) => new SourceLedgerError({ message: "Invalid source identity", cause }))
          )
          if (identity.endMs <= identity.startMs || identity.seconds <= 0) {
            return yield* new SourceLedgerError({ message: "Invalid source duration" })
          }
          if (
            !current.reviewedWindows.some((window) =>
              window.provider === identity.provider &&
              window.scope === identity.scope && window.fromMs <= identity.startMs && window.toMs >= identity.endMs
            )
          ) {
            return yield* new SourceLedgerError({ message: "Earlier provider entries need manual consumption review" })
          }
          if (
            current.replacementIntents.some((entry) =>
              entry.provider === identity.provider && entry.scope === identity.scope
            )
          ) {
            return yield* new SourceLedgerError({
              message: "An unresolved saved-entry replacement needs manual review"
            })
          }
          if (
            current.pending.some((pending) =>
              pending.provider === identity.provider &&
              pending.scope === identity.scope && pending.rowId === identity.rowId
            )
          ) {
            return yield* new SourceLedgerError({
              message: "Source has an unresolved remote write; reconcile it manually"
            })
          }
          return { ...current, pending: [...current.pending, identity] }
        })
      )

    const bind = (identity: SourceIdentity, entryId: string, createdAtMs?: number) =>
      update((current) =>
        Effect.gen(function*() {
          const pending = current.pending.find((value) => sameIdentity(value, identity))
          if (
            pending === undefined || entryId.trim() === "" ||
            createdAtMs !== undefined &&
              (identity.provider !== "jira" || !Number.isSafeInteger(createdAtMs) || createdAtMs < 0)
          ) {
            return yield* new SourceLedgerError({
              message: "Successful write has no unique pending identity or provider ID"
            })
          }
          if (
            current.bindings.some((value) =>
              value.provider === identity.provider &&
              value.scope === identity.scope && value.entryId === entryId
            )
          ) {
            return yield* new SourceLedgerError({ message: "Provider entry is already bound" })
          }
          const binding: SourceBinding = createdAtMs === undefined
            ? { ...pending, entryId }
            : { ...pending, entryId, jiraCreatedAtMs: createdAtMs }
          return {
            ...current,
            pending: current.pending.filter((value) => !sameIdentity(value, identity)),
            bindings: [...current.bindings, binding]
          }
        })
      )

    const release = (identity: SourceIdentity) =>
      update((current) =>
        Effect.succeed({
          ...current,
          pending: current.pending.filter((value) => !sameIdentity(value, identity))
        })
      )

    const reserveReplacement: SourceLedgerContract["reserveReplacement"] = (request) =>
      update((current) =>
        Effect.gen(function*() {
          yield* Schema.decodeEffect(ReplacementRequest)(request).pipe(
            Effect.mapError((cause) => new SourceLedgerError({ message: "Invalid replacement request", cause }))
          )
          if (
            [...current.pending, ...current.replacementIntents].some((entry) =>
              entry.provider === request.provider && entry.scope === request.scope
            )
          ) {
            return yield* new SourceLedgerError({
              message: "This provider has an unresolved write; review it before retrying"
            })
          }
          return { ...current, replacementIntents: [...current.replacementIntents, { _tag: "Pending", ...request }] }
        })
      )

    const identifyReplacement: SourceLedgerContract["identifyReplacement"] = (entry, replacementId) =>
      update((current) =>
        Effect.gen(function*() {
          const intent = current.replacementIntents.find((value) => sameEntry(value, entry))
          if (
            intent === undefined || intent._tag !== "Pending" || intent.replacementId !== undefined ||
            replacementId.trim() === "" || replacementId === entry.entryId
          ) {
            return yield* new SourceLedgerError({
              message: "Replacement identity requires an unresolved create intent"
            })
          }
          return {
            ...current,
            replacementIntents: current.replacementIntents.map((value) =>
              sameEntry(value, entry) ? { ...intent, replacementId } : value
            )
          }
        })
      )

    const copiedBindings = (current: LedgerFile, entry: EntryIdentity, replacement: ReplacementEntry) => {
      const original = current.bindings.find((binding) => sameEntry(binding, entry))
      if (original === undefined) return current.bindings
      const { jiraCreatedAtMs: _oldCreatedAt, ...identity } = original
      return [...current.bindings, {
        ...identity,
        entryId: replacement.entryId,
        ticketKey: replacement.ticketKey,
        ...(replacement.jiraCreatedAtMs !== undefined && { jiraCreatedAtMs: replacement.jiraCreatedAtMs })
      }]
    }

    const verifyReplacement: SourceLedgerContract["verifyReplacement"] = (entry, replacement, fingerprint) =>
      update((current) =>
        Effect.gen(function*() {
          const intent = current.replacementIntents.find((value) => sameEntry(value, entry))
          if (
            fingerprint === "" || intent === undefined || intent._tag !== "Pending" ||
            intent.replacementId !== replacement.entryId ||
            intent.ticketKey !== replacement.ticketKey ||
            current.bindings.some((binding) =>
              binding.provider === entry.provider && binding.scope === entry.scope &&
              binding.entryId === replacement.entryId
            ) ||
            current.observedUnbound.some((known) =>
              known.provider === entry.provider && known.scope === entry.scope && known.entryId === replacement.entryId
            )
          ) return yield* new SourceLedgerError({ message: "Verified replacement does not match its pending intent" })
          const claimed = current.bindings.some((binding) => sameEntry(binding, entry))
          const covered = current.reviewedWindows.some((window) =>
            window.provider === entry.provider && window.scope === entry.scope &&
            window.fromMs <= replacement.startMs && replacement.startMs < window.toMs
          )
          const { _tag: _pendingTag, replacementId: _acknowledgedId, ...request } = intent
          return {
            ...current,
            replacementIntents: current.replacementIntents.map((value) =>
              sameEntry(value, entry) ? { ...request, _tag: "Verified", replacement } : value
            ),
            bindings: copiedBindings(current, entry, replacement),
            // A verified explicit move is known ordinary time, even outside older reviewed bounds.
            // Trust only its exact interval; other earlier IDs still require manual review.
            reviewedWindows: claimed || covered ? current.reviewedWindows : [...current.reviewedWindows, {
              provider: entry.provider,
              scope: entry.scope,
              fromMs: replacement.startMs,
              toMs: replacement.endMs
            }],
            observedUnbound: claimed ? current.observedUnbound : [...current.observedUnbound, {
              provider: entry.provider,
              scope: entry.scope,
              entryId: replacement.entryId,
              startMs: replacement.startMs,
              fingerprint
            }]
          }
        })
      )

    const removeEntry: SourceLedgerContract["removeEntry"] = (entry) =>
      update((current) =>
        Effect.gen(function*() {
          if (current.replacementIntents.some((intent) => sameEntry(intent, entry) && intent._tag === "Pending")) {
            return yield* new SourceLedgerError({ message: "An unverified replacement needs private manual review" })
          }
          return {
            ...current,
            replacementIntents: current.replacementIntents.filter((intent) =>
              intent._tag !== "Verified" ||
              !(sameEntry(intent, entry) || sameEntry({ ...intent, entryId: intent.replacement.entryId }, entry))
            ),
            bindings: current.bindings.filter((binding) =>
              binding.provider !== entry.provider || binding.scope !== entry.scope || binding.entryId !== entry.entryId
            ),
            observedUnbound: current.observedUnbound.filter((observed) =>
              observed.provider !== entry.provider || observed.scope !== entry.scope ||
              observed.entryId !== entry.entryId
            )
          }
        })
      )

    const copyEntry: SourceLedgerContract["copyEntry"] = (entry, replacement) =>
      update((current) =>
        Effect.gen(function*() {
          if (
            replacement.entryId.trim() === "" || replacement.ticketKey.trim() === "" ||
            current.bindings.some((binding) =>
              binding.provider === entry.provider && binding.scope === entry.scope &&
              binding.entryId === replacement.entryId
            )
          ) return yield* new SourceLedgerError({ message: "Replacement entry requires a unique provider identity" })
          const original = current.bindings.find((binding) =>
            binding.provider === entry.provider && binding.scope === entry.scope && binding.entryId === entry.entryId
          )
          if (original === undefined) return current
          return {
            ...current,
            bindings: copiedBindings(current, entry, {
              ...replacement,
              startMs: original.startMs,
              endMs: original.endMs
            })
          }
        })
      )

    const ensureWindow = (
      window: SourceWindow,
      observed: ReadonlyArray<ObservedEntry>,
      markerBindings: ReadonlyArray<SourceBinding>,
      legacyScope?: string
    ) =>
      // A window that adds nothing is settled from a plain read: a report never takes the lock.
      read.pipe(
        Effect.flatMap((snapshot) =>
          reviewWindow(snapshot, window, observed, markerBindings, legacyScope).pipe(
            Effect.flatMap((next) =>
              next === snapshot
                ? Effect.void
                : update((current) => reviewWindow(current, window, observed, markerBindings, legacyScope))
            )
          )
        ),
        // A held first scan still ends the scope's first scan, so the hold cannot be cleared by typing a marker.
        Effect.catch((error) =>
          error.reason !== "review-required" ? Effect.fail(error) : read.pipe(
            Effect.flatMap((snapshot) =>
              closeBootstrap(snapshot, window, markerBindings, legacyScope) === snapshot
                ? Effect.void
                : update((current) => Effect.succeed(closeBootstrap(current, window, markerBindings, legacyScope)))
            ),
            Effect.andThen(Effect.fail(error))
          )
        )
      )

    const markReviewedWindow = Effect.fn("SourceLedger.markReviewedWindow")(function*(
      window: SourceWindow,
      ordinary: ReadonlyArray<ReviewedEntry>,
      legacyScope?: string
    ) {
      yield* update((current) => markReviewed(current, window, ordinary, legacyScope))
    })

    const noteOwnWriteEntry = Effect.fn("SourceLedger.noteOwnWriteEntry")(
      function*(provider: "clockify" | "jira", scope: string, entry: ReviewedEntry) {
        yield* update((current) => noteOwnWrite(current, provider, scope, entry))
      }
    )

    return SourceLedger.of({
      read,
      assertNoLegacyClockify,
      reserve,
      bind,
      release,
      reserveReplacement,
      identifyReplacement,
      verifyReplacement,
      removeEntry,
      copyEntry,
      ensureWindow,
      markReviewed: markReviewedWindow,
      noteOwnWrite: noteOwnWriteEntry
    })
  })
)
