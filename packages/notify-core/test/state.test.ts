/**
 * The file store's lock, on a real directory: a live pass holds it from load to save, a second one is
 * refused while it is held, and a lock left by a pass that died is taken over once stale.
 */
import { NodeFileSystem, NodePath } from "@effect/platform-node"
import { describe, expect, it } from "@effect/vitest"
import { Effect, FileSystem, Layer } from "effect"
import { makeFileStore, STALE_LOCK_MS } from "../src/index.js"

const platform = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)

const withStore = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const dir = yield* fs.makeTempDirectoryScoped()
  const file = `${dir}/state.json`
  return { fs, file, store: yield* makeFileStore(file) }
})

describe("makeFileStore", () => {
  it.layer(platform, { excludeTestServices: true })((it) => {
    it.effect("a second pass is refused while the lock is held, and the lock is gone after", () =>
      Effect.gen(function*() {
        const { file, fs, store } = yield* withStore
        const inner = yield* store.exclusive(store.exclusive(Effect.void)).pipe(Effect.flip)
        expect(inner).toMatchObject({ _tag: "StateBusy", file })
        expect(yield* fs.exists(`${file}.lock`)).toBe(false)
        yield* store.exclusive(Effect.void)
      }).pipe(Effect.scoped))

    it.effect("a lock older than the stale limit is taken over", () =>
      Effect.gen(function*() {
        const { file, fs, store } = yield* withStore
        yield* fs.makeDirectory(`${file}.lock`)
        const old = new Date(Date.now() - STALE_LOCK_MS - 60_000)
        yield* fs.utimes(`${file}.lock`, old, old)
        expect(yield* store.exclusive(Effect.succeed("ran"))).toBe("ran")
      }).pipe(Effect.scoped))
  })
})
