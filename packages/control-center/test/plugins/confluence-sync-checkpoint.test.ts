import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import { PluginCheckpointV1 } from "../../src/domain/plugins/events.js"
import { confluenceInventoryIsComplete } from "../../src/server/plugins/confluence/ConfluencePageAdapter.js"
import {
  decodeSyncCheckpoint,
  encodeSyncCheckpoint,
  MAXIMUM_SYNC_CURSOR_LENGTH,
  SyncCheckpoint,
  syncResumeState
} from "../../src/server/plugins/confluence/ConfluenceSyncCheckpoint.js"

const digest = "a".repeat(64)
const prefixDigest = "b".repeat(64)
const prefix = { inventoryDigest: prefixDigest, cursor: "p1" }
// A prefix cursor holding ":" and digits, so the bounded:v2 length field is what splits it from the digest.
const colonPrefix = { inventoryDigest: prefixDigest, cursor: "a:1" }
const tooLongCursor = "c".repeat(MAXIMUM_SYNC_CURSOR_LENGTH + 1)
const fromStart = {
  boundedPrefix: null,
  checkpointGeneration: 0,
  cursor: null,
  expectedBoundedPrefix: null,
  inventoryDigest: null,
  usesGenerationCheckpoint: false
}

// Every form a sync writes, with the exact string the host stores. Changing one breaks stored syncs.
const written: ReadonlyArray<readonly [SyncCheckpoint, string]> = [
  [SyncCheckpoint.Initial(), "restart:initial"],
  [SyncCheckpoint.Complete({ inventoryDigest: digest }), `complete:${digest}`],
  [SyncCheckpoint.Next({ cursor: "c2" }), "next:c2"],
  [SyncCheckpoint.RestartCursor({ cursor: "c2" }), "restart:cursor:c2"],
  [SyncCheckpoint.BoundedV1({ boundedPrefix: prefix }), `bounded:v1:${prefixDigest}:p1`],
  [
    SyncCheckpoint.BoundedV2({ boundedPrefix: colonPrefix, cursor: "c7", generation: 3, inventoryDigest: digest }),
    `bounded:v2:3:${prefixDigest}:3:a:1${digest}:c7`
  ],
  [
    SyncCheckpoint.CompleteV1({ boundedPrefix: prefix, inventoryDigest: digest }),
    `complete:v1:${digest}:${prefixDigest}:p1`
  ],
  [
    SyncCheckpoint.CompleteV2({ boundedPrefix: prefix, generation: 3, inventoryDigest: digest }),
    `complete:v2:3:${digest}:${prefixDigest}:p1`
  ]
]

describe("Confluence sync checkpoint", () => {
  it("stores each written form as its exact string", () => {
    for (const [checkpoint, stored] of written) assert.strictEqual(encodeSyncCheckpoint(checkpoint), stored)
  })

  it.effect("reads each stored string back to the checkpoint that wrote it", () =>
    Effect.gen(function*() {
      for (const [checkpoint, stored] of written) {
        assert.deepStrictEqual(yield* decodeSyncCheckpoint(stored), checkpoint)
      }
    }))

  it.effect("reads the legacy forms a sync no longer writes", () =>
    Effect.gen(function*() {
      assert.deepStrictEqual(yield* decodeSyncCheckpoint(null), SyncCheckpoint.Initial())
      assert.deepStrictEqual(
        yield* decodeSyncCheckpoint("complete"),
        SyncCheckpoint.Complete({ inventoryDigest: null })
      )
      assert.strictEqual(encodeSyncCheckpoint(SyncCheckpoint.Complete({ inventoryDigest: null })), "complete")
      assert.deepStrictEqual(yield* decodeSyncCheckpoint("bounded:c2"), SyncCheckpoint.Next({ cursor: "c2" }))
    }))

  it.effect("reads a cursor of exactly the maximum length", () =>
    Effect.gen(function*() {
      const cursor = "c".repeat(MAXIMUM_SYNC_CURSOR_LENGTH)
      assert.deepStrictEqual(yield* decodeSyncCheckpoint(`next:${cursor}`), SyncCheckpoint.Next({ cursor }))
    }))

  it.effect("resumes a stored string from the start or its cursor", () =>
    Effect.gen(function*() {
      const resume = (stored: string | null) => decodeSyncCheckpoint(stored).pipe(Effect.map(syncResumeState))
      assert.deepStrictEqual(yield* resume(null), fromStart)
      assert.deepStrictEqual(yield* resume("restart:initial"), fromStart)
      assert.deepStrictEqual(yield* resume("complete"), fromStart)
      assert.deepStrictEqual(yield* resume(`complete:${digest}`), fromStart)
      assert.deepStrictEqual(yield* resume("next:c2"), { ...fromStart, cursor: "c2" })
      assert.deepStrictEqual(yield* resume("bounded:c2"), { ...fromStart, cursor: "c2" })
    }))

  it.effect("reports inventory complete only for a finished run", () =>
    Effect.gen(function*() {
      const cases: ReadonlyArray<readonly [string | null, boolean]> = [
        [null, false],
        ["restart:initial", false],
        ["next:c", false],
        ["restart:cursor:c", false],
        [`bounded:v1:${prefixDigest}:p1`, false],
        [`bounded:v2:3:${prefixDigest}:2:p1${digest}:c7`, false],
        ["complete", true],
        [`complete:${digest}`, true],
        [`complete:v1:${digest}:${prefixDigest}:p1`, true],
        [`complete:v2:3:${digest}:${prefixDigest}:p1`, true]
      ]
      for (const [stored, complete] of cases) {
        const checkpoint = stored === null ? null : PluginCheckpointV1.make(stored)
        assert.strictEqual(yield* confluenceInventoryIsComplete(checkpoint), complete, String(stored))
      }
      const failure = yield* Effect.flip(confluenceInventoryIsComplete(PluginCheckpointV1.make("unknown")))
      assert.strictEqual(failure.diagnosticCode, "confluence-sync-checkpoint-invalid")
    }))

  it.effect("refuses malformed checkpoints", () =>
    Effect.gen(function*() {
      for (
        const stored of [
          "unknown",
          "next:",
          `next:${tooLongCursor}`,
          "complete:short",
          `complete:v1:${digest}:${prefixDigest}:`,
          `complete:v2:999999999:${digest}:${prefixDigest}:p1`,
          `bounded:v1:${digest}:`,
          `bounded:v2:3:${prefixDigest}:9:p1${digest}:c7`,
          `bounded:v2:3:${prefixDigest}:0:${digest}:c7`,
          `bounded:v2:3:${prefixDigest}:00002:p1${digest}:c7`,
          "bounded:v2:x",
          "bounded:",
          `bounded:v1:${"g".repeat(64)}:c`,
          `bounded:v1:${digest}:a\nb`,
          `bounded:v1:${digest}:${tooLongCursor}`,
          `complete:v1:${digest}:${prefixDigest}:${tooLongCursor}`,
          `complete:v2:3:${digest}:${prefixDigest}:${tooLongCursor}`,
          `complete:${"A".repeat(64)}`,
          "restart:cursor:",
          "restart:initialx"
        ]
      ) {
        const failure = yield* Effect.flip(decodeSyncCheckpoint(stored))
        assert.strictEqual(failure.diagnosticCode, "confluence-sync-checkpoint-invalid", stored)
      }
    }))

  it("resumes a bounded stop after its prefix, and a finished bounded run in the next generation", () => {
    assert.deepStrictEqual(syncResumeState(SyncCheckpoint.BoundedV1({ boundedPrefix: prefix })), {
      boundedPrefix: prefix,
      checkpointGeneration: 0,
      cursor: "p1",
      expectedBoundedPrefix: null,
      inventoryDigest: prefixDigest,
      usesGenerationCheckpoint: false
    })
    assert.deepStrictEqual(
      syncResumeState(
        SyncCheckpoint.BoundedV2({ boundedPrefix: prefix, cursor: "c7", generation: 3, inventoryDigest: digest })
      ),
      {
        boundedPrefix: prefix,
        checkpointGeneration: 3,
        cursor: "c7",
        expectedBoundedPrefix: null,
        inventoryDigest: digest,
        usesGenerationCheckpoint: true
      }
    )
    assert.deepStrictEqual(
      syncResumeState(SyncCheckpoint.CompleteV2({ boundedPrefix: prefix, generation: 3, inventoryDigest: digest })),
      {
        boundedPrefix: null,
        checkpointGeneration: 4,
        cursor: null,
        expectedBoundedPrefix: prefix,
        inventoryDigest: null,
        usesGenerationCheckpoint: true
      }
    )
    assert.deepStrictEqual(
      syncResumeState(SyncCheckpoint.CompleteV1({ boundedPrefix: prefix, inventoryDigest: digest })),
      {
        boundedPrefix: null,
        checkpointGeneration: 0,
        cursor: null,
        expectedBoundedPrefix: prefix,
        inventoryDigest: null,
        usesGenerationCheckpoint: false
      }
    )
    assert.strictEqual(syncResumeState(SyncCheckpoint.RestartCursor({ cursor: "c2" })).cursor, "c2")
    assert.strictEqual(syncResumeState(SyncCheckpoint.Complete({ inventoryDigest: digest })).cursor, null)
  })
})
