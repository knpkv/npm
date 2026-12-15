/**
 * The Confluence space-page sync checkpoint: the string the host stores between sync runs.
 *
 * Each stored form is one {@link SyncCheckpoint} variant carrying exactly its own data, so
 * {@link encodeSyncCheckpoint} and {@link decodeSyncCheckpoint} are inverses for every form a sync
 * writes. Three legacy forms are read only: `null` and `"complete"` decode to {@link SyncCheckpoint}
 * `Initial` and `Complete`, and `bounded:<cursor>` decodes to `Next`.
 *
 * @internal
 * @module
 */
import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import { PluginConfigurationFailure } from "../failures.js"

/** The longest checkpoint the host stores. @internal */
export const MAXIMUM_CHECKPOINT_LENGTH = 2_048

const LEGACY_COMPLETE_CHECKPOINT = "complete"
const COMPLETE_CHECKPOINT_PREFIX = "complete:"
const NEXT_CHECKPOINT_PREFIX = "next:"
const BOUNDED_CHECKPOINT_PREFIX = "bounded:"
const DURABLE_BOUNDED_CHECKPOINT_PREFIX = "bounded:v1:"
const DURABLE_MULTI_BOUNDED_CHECKPOINT_PREFIX = "bounded:v2:"
const DURABLE_COMPLETE_CHECKPOINT_PREFIX = "complete:v1:"
const DURABLE_MULTI_COMPLETE_CHECKPOINT_PREFIX = "complete:v2:"
const RESTART_INITIAL_CHECKPOINT = "restart:initial"
const RESTART_CURSOR_PREFIX = "restart:cursor:"
const INVENTORY_DIGEST_LENGTH = 64
const MAXIMUM_CHECKPOINT_GENERATION_DIGITS = 9
const MAXIMUM_CHECKPOINT_CURSOR_LENGTH_DIGITS = 4

/** The longest provider cursor: two must fit in one `bounded:v2:` checkpoint. @internal */
export const MAXIMUM_SYNC_CURSOR_LENGTH = Math.floor(
  (MAXIMUM_CHECKPOINT_LENGTH
    - DURABLE_MULTI_BOUNDED_CHECKPOINT_PREFIX.length
    - MAXIMUM_CHECKPOINT_GENERATION_DIGITS
    - 1
    - INVENTORY_DIGEST_LENGTH
    - 1
    - MAXIMUM_CHECKPOINT_CURSOR_LENGTH_DIGITS
    - 1
    - INVENTORY_DIGEST_LENGTH
    - 1) / 2
)

/** The inventory read before a bounded stop, and the cursor it stopped at. @internal */
export interface BoundedPrefixCheckpoint {
  readonly cursor: string
  readonly inventoryDigest: string
}

/**
 * One stored checkpoint.
 *
 * - `Initial` (`restart:initial`): start from the first page.
 * - `Complete` (`complete:<digest>`): the last run read the whole space.
 * - `Next` (`next:<cursor>`) and `RestartCursor` (`restart:cursor:<cursor>`): resume at a cursor.
 * - `BoundedV1` and `BoundedV2` (`bounded:v1:`, `bounded:v2:`): a run stopped at the page limit;
 *   the next run resumes after the prefix it already read. `BoundedV2` also numbers the generation.
 * - `CompleteV1` and `CompleteV2` (`complete:v1:`, `complete:v2:`): a bounded run finished; the next
 *   run may skip the prefix it expects to find unchanged.
 *
 * @internal
 */
export type SyncCheckpoint = Data.TaggedEnum<{
  Initial: {}
  Complete: { readonly inventoryDigest: string | null }
  Next: { readonly cursor: string }
  RestartCursor: { readonly cursor: string }
  BoundedV1: { readonly boundedPrefix: BoundedPrefixCheckpoint }
  BoundedV2: {
    readonly boundedPrefix: BoundedPrefixCheckpoint
    readonly cursor: string
    readonly generation: number
    readonly inventoryDigest: string
  }
  CompleteV1: { readonly boundedPrefix: BoundedPrefixCheckpoint; readonly inventoryDigest: string }
  CompleteV2: {
    readonly boundedPrefix: BoundedPrefixCheckpoint
    readonly generation: number
    readonly inventoryDigest: string
  }
}>

/** @internal */
export const SyncCheckpoint = Data.taggedEnum<SyncCheckpoint>()

const validSyncCursor = (cursor: string): boolean => cursor.length > 0 && cursor.length <= MAXIMUM_SYNC_CURSOR_LENGTH

const invalid = () =>
  Effect.fail(new PluginConfigurationFailure({ diagnosticCode: "confluence-sync-checkpoint-invalid" }))

/** The string a sync stores for `checkpoint`. @internal */
export const encodeSyncCheckpoint = (checkpoint: SyncCheckpoint): string =>
  SyncCheckpoint.$match(checkpoint, {
    Initial: () => RESTART_INITIAL_CHECKPOINT,
    Complete: ({ inventoryDigest }) =>
      inventoryDigest === null ? LEGACY_COMPLETE_CHECKPOINT : `${COMPLETE_CHECKPOINT_PREFIX}${inventoryDigest}`,
    Next: ({ cursor }) => `${NEXT_CHECKPOINT_PREFIX}${cursor}`,
    RestartCursor: ({ cursor }) => `${RESTART_CURSOR_PREFIX}${cursor}`,
    BoundedV1: ({ boundedPrefix }) =>
      `${DURABLE_BOUNDED_CHECKPOINT_PREFIX}${boundedPrefix.inventoryDigest}:${boundedPrefix.cursor}`,
    BoundedV2: ({ boundedPrefix, cursor, generation, inventoryDigest }) =>
      `${DURABLE_MULTI_BOUNDED_CHECKPOINT_PREFIX}${generation}:${boundedPrefix.inventoryDigest}:${boundedPrefix.cursor.length}:${boundedPrefix.cursor}${inventoryDigest}:${cursor}`,
    CompleteV1: ({ boundedPrefix, inventoryDigest }) =>
      `${DURABLE_COMPLETE_CHECKPOINT_PREFIX}${inventoryDigest}:${boundedPrefix.inventoryDigest}:${boundedPrefix.cursor}`,
    CompleteV2: ({ boundedPrefix, generation, inventoryDigest }) =>
      `${DURABLE_MULTI_COMPLETE_CHECKPOINT_PREFIX}${generation}:${inventoryDigest}:${boundedPrefix.inventoryDigest}:${boundedPrefix.cursor}`
  })

/** Reads a stored checkpoint; a malformed one fails as `confluence-sync-checkpoint-invalid`. @internal */
export const decodeSyncCheckpoint = (
  checkpoint: string | null
): Effect.Effect<SyncCheckpoint, PluginConfigurationFailure> => {
  if (checkpoint === null || checkpoint === RESTART_INITIAL_CHECKPOINT) {
    return Effect.succeed(SyncCheckpoint.Initial())
  }
  if (checkpoint === LEGACY_COMPLETE_CHECKPOINT) {
    return Effect.succeed(SyncCheckpoint.Complete({ inventoryDigest: null }))
  }
  if (checkpoint.startsWith(DURABLE_MULTI_COMPLETE_CHECKPOINT_PREFIX)) {
    const match = /^([0-9]{1,9}):([0-9a-f]{64}):([0-9a-f]{64}):(.+)$/u.exec(
      checkpoint.slice(DURABLE_MULTI_COMPLETE_CHECKPOINT_PREFIX.length)
    )
    if (match === null) return invalid()
    const [, generationText = "", inventoryDigest = "", prefixDigest = "", prefixCursor = ""] = match
    const generation = Number(generationText)
    return Number.isSafeInteger(generation) && generation < 999_999_999 && validSyncCursor(prefixCursor)
      ? Effect.succeed(
        SyncCheckpoint.CompleteV2({
          boundedPrefix: { inventoryDigest: prefixDigest, cursor: prefixCursor },
          generation,
          inventoryDigest
        })
      )
      : invalid()
  }
  if (checkpoint.startsWith(DURABLE_COMPLETE_CHECKPOINT_PREFIX)) {
    const match = /^([0-9a-f]{64}):([0-9a-f]{64}):(.+)$/u.exec(
      checkpoint.slice(DURABLE_COMPLETE_CHECKPOINT_PREFIX.length)
    )
    if (match === null) return invalid()
    const [, inventoryDigest = "", prefixDigest = "", prefixCursor = ""] = match
    return validSyncCursor(prefixCursor)
      ? Effect.succeed(
        SyncCheckpoint.CompleteV1({
          boundedPrefix: { inventoryDigest: prefixDigest, cursor: prefixCursor },
          inventoryDigest
        })
      )
      : invalid()
  }
  if (checkpoint.startsWith(COMPLETE_CHECKPOINT_PREFIX)) {
    const inventoryDigest = checkpoint.slice(COMPLETE_CHECKPOINT_PREFIX.length)
    return /^[0-9a-f]{64}$/u.test(inventoryDigest)
      ? Effect.succeed(SyncCheckpoint.Complete({ inventoryDigest }))
      : invalid()
  }
  if (checkpoint.startsWith(DURABLE_MULTI_BOUNDED_CHECKPOINT_PREFIX)) {
    const payload = checkpoint.slice(DURABLE_MULTI_BOUNDED_CHECKPOINT_PREFIX.length)
    const header = /^([0-9]{1,9}):([0-9a-f]{64}):([0-9]{1,4}):/u.exec(payload)
    if (header === null) return invalid()
    const [headerText, generationText = "", prefixDigest = "", prefixCursorLengthText = ""] = header
    const generation = Number(generationText)
    const prefixCursorLength = Number(prefixCursorLengthText)
    const remaining = payload.slice(headerText.length)
    const prefixCursor = remaining.slice(0, prefixCursorLength)
    const current = /^([0-9a-f]{64}):(.+)$/u.exec(remaining.slice(prefixCursorLength))
    if (current === null) return invalid()
    const [, inventoryDigest = "", cursor = ""] = current
    return Number.isSafeInteger(generation) &&
        prefixCursor.length === prefixCursorLength &&
        validSyncCursor(prefixCursor) &&
        validSyncCursor(cursor)
      ? Effect.succeed(
        SyncCheckpoint.BoundedV2({
          boundedPrefix: { inventoryDigest: prefixDigest, cursor: prefixCursor },
          cursor,
          generation,
          inventoryDigest
        })
      )
      : invalid()
  }
  if (checkpoint.startsWith(DURABLE_BOUNDED_CHECKPOINT_PREFIX)) {
    const match = /^([0-9a-f]{64}):(.+)$/u.exec(checkpoint.slice(DURABLE_BOUNDED_CHECKPOINT_PREFIX.length))
    if (match === null) return invalid()
    const [, inventoryDigest = "", cursor = ""] = match
    return validSyncCursor(cursor)
      ? Effect.succeed(SyncCheckpoint.BoundedV1({ boundedPrefix: { inventoryDigest, cursor } }))
      : invalid()
  }
  if (checkpoint.startsWith(NEXT_CHECKPOINT_PREFIX) || checkpoint.startsWith(BOUNDED_CHECKPOINT_PREFIX)) {
    const prefix = checkpoint.startsWith(NEXT_CHECKPOINT_PREFIX) ? NEXT_CHECKPOINT_PREFIX : BOUNDED_CHECKPOINT_PREFIX
    const cursor = checkpoint.slice(prefix.length)
    return validSyncCursor(cursor) ? Effect.succeed(SyncCheckpoint.Next({ cursor })) : invalid()
  }
  if (checkpoint.startsWith(RESTART_CURSOR_PREFIX)) {
    const cursor = checkpoint.slice(RESTART_CURSOR_PREFIX.length)
    return validSyncCursor(cursor) ? Effect.succeed(SyncCheckpoint.RestartCursor({ cursor })) : invalid()
  }
  return invalid()
}

/** Where a sync resumes from a decoded checkpoint, and what the pages it writes must carry. @internal */
export interface SyncResumeState {
  readonly boundedPrefix: BoundedPrefixCheckpoint | null
  readonly checkpointGeneration: number
  readonly cursor: string | null
  readonly expectedBoundedPrefix: BoundedPrefixCheckpoint | null
  readonly inventoryDigest: string | null
  readonly usesGenerationCheckpoint: boolean
}

const fromStart: SyncResumeState = {
  boundedPrefix: null,
  checkpointGeneration: 0,
  cursor: null,
  expectedBoundedPrefix: null,
  inventoryDigest: null,
  usesGenerationCheckpoint: false
}

/**
 * The resume state a checkpoint starts the next run with. A finished bounded run starts the next
 * generation; an unfinished one keeps its own.
 *
 * @internal
 */
export const syncResumeState = (checkpoint: SyncCheckpoint): SyncResumeState =>
  SyncCheckpoint.$match(checkpoint, {
    Initial: () => fromStart,
    Complete: () => fromStart,
    Next: ({ cursor }) => ({ ...fromStart, cursor }),
    RestartCursor: ({ cursor }) => ({ ...fromStart, cursor }),
    BoundedV1: ({ boundedPrefix }) => ({
      ...fromStart,
      boundedPrefix,
      cursor: boundedPrefix.cursor,
      inventoryDigest: boundedPrefix.inventoryDigest
    }),
    BoundedV2: ({ boundedPrefix, cursor, generation, inventoryDigest }) => ({
      boundedPrefix,
      checkpointGeneration: generation,
      cursor,
      expectedBoundedPrefix: null,
      inventoryDigest,
      usesGenerationCheckpoint: true
    }),
    CompleteV1: ({ boundedPrefix }) => ({ ...fromStart, expectedBoundedPrefix: boundedPrefix }),
    CompleteV2: ({ boundedPrefix, generation }) => ({
      ...fromStart,
      checkpointGeneration: generation + 1,
      expectedBoundedPrefix: boundedPrefix,
      usesGenerationCheckpoint: true
    })
  })
