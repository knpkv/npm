import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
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

// Every form a sync writes, with the exact string the host stores. Changing one breaks stored syncs.
const written: ReadonlyArray<readonly [SyncCheckpoint, string]> = [
  [SyncCheckpoint.Initial(), "restart:initial"],
  [SyncCheckpoint.Complete({ inventoryDigest: digest }), `complete:${digest}`],
  [SyncCheckpoint.Next({ cursor: "c2" }), "next:c2"],
  [SyncCheckpoint.RestartCursor({ cursor: "c2" }), "restart:cursor:c2"],
  [SyncCheckpoint.BoundedV1({ boundedPrefix: prefix }), `bounded:v1:${prefixDigest}:p1`],
  [
    SyncCheckpoint.BoundedV2({ boundedPrefix: prefix, cursor: "c7", generation: 3, inventoryDigest: digest }),
    `bounded:v2:3:${prefixDigest}:2:p1${digest}:c7`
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
      assert.deepStrictEqual(yield* decodeSyncCheckpoint("bounded:c2"), SyncCheckpoint.Next({ cursor: "c2" }))
    }))

  it.effect("refuses malformed checkpoints", () =>
    Effect.gen(function*() {
      for (
        const stored of [
          "unknown",
          "next:",
          `next:${"c".repeat(MAXIMUM_SYNC_CURSOR_LENGTH + 1)}`,
          "complete:short",
          `complete:v1:${digest}:${prefixDigest}:`,
          `complete:v2:999999999:${digest}:${prefixDigest}:p1`,
          `bounded:v1:${digest}:`,
          `bounded:v2:3:${prefixDigest}:9:p1${digest}:c7`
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
