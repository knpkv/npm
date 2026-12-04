import { NodeFileSystem, NodePath } from "@effect/platform-node"
import { expect, it } from "@effect/vitest"
import { ConfigProvider } from "effect"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Fiber from "effect/Fiber"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Random from "effect/Random"
import { getConfigDir, HomeDirectoryLive, writeSecureFile } from "../src/config/ConfigPaths.js"

// The given file system, except that a write waits for `release` once it has landed.
const gated = (fs: FileSystem.FileSystem, written: Deferred.Deferred<void>, release: Deferred.Deferred<void>) =>
  FileSystem.FileSystem.of({
    ...fs,
    writeFileString: (path, content, options) =>
      fs.writeFileString(path, content, options).pipe(
        Effect.andThen(Deferred.succeed(written, undefined)),
        Effect.andThen(Deferred.await(release))
      )
  })

// A config source whose every read fails.
const unreadable = ConfigProvider.make(() =>
  Effect.fail(new ConfigProvider.SourceError({ message: "environment unreadable" }))
)

it.layer(Layer.mergeAll(NodePath.layer, HomeDirectoryLive, ConfigProvider.layer(unreadable)))(
  "getConfigDir",
  (it) => {
    // An environment that cannot be read is a typed failure of the config directory, which callers handle
    // like any other storage error, not a crash.
    it.effect("fails with HomeDirectoryError when the environment cannot be read", () =>
      Effect.gen(function*() {
        const error = yield* Effect.flip(getConfigDir("tool"))

        expect(error._tag).toBe("HomeDirectoryError")
        expect(error.message).toBe(
          "Cannot determine the config directory: its environment settings could not be read"
        )
      }))
  }
)

// A config source where only HOME fails to read; USERPROFILE is set.
const homeUnreadable = ConfigProvider.make((path) =>
  path[0] === "HOME"
    ? Effect.fail(new ConfigProvider.SourceError({ message: "HOME unreadable" }))
    : ConfigProvider.fromEnv({ env: { USERPROFILE: "/profile" } }).load(path)
)

const configLayer = (provider: ConfigProvider.ConfigProvider) =>
  Layer.mergeAll(NodePath.layer, HomeDirectoryLive, ConfigProvider.layer(provider))

// USERPROFILE stands in for HOME only when HOME is unset. A HOME that fails to read is reported as that
// failure, cause kept, rather than covered by another directory.
it.layer(configLayer(homeUnreadable))("getConfigDir with HOME unreadable", (it) => {
  it.effect("fails with HOME's read error rather than falling back to USERPROFILE", () =>
    Effect.gen(function*() {
      const error = yield* Effect.flip(getConfigDir("tool"))

      expect(error._tag).toBe("HomeDirectoryError")
      expect(error.cause).toMatchObject({ _tag: "ConfigError", cause: { message: "HOME unreadable" } })
      expect(error.message).toBe("Cannot determine the config directory: its environment settings could not be read")
    }))
})

it.layer(configLayer(ConfigProvider.fromEnv({ env: { USERPROFILE: "/profile" } })))(
  "getConfigDir with HOME unset",
  (it) => {
    it.effect("uses USERPROFILE", () =>
      Effect.gen(function*() {
        const dir = yield* getConfigDir("tool")

        expect(dir).toBe("/profile/.config/atlassian/tool")
      }))
  }
)

it.layer(NodeFileSystem.layer, { excludeTestServices: true })("writeSecureFile", (it) => {
  // Two writes of one file overlap and draw the same temporary name, as two runs with the same random
  // seed do. Each must write only a temporary file it created: both succeed, the file holds one of the
  // two contents whole, stays owner-only, and no temporary file is left beside it.
  it.effect("keeps overlapping writes that draw the same temporary name apart", () =>
    Effect.gen(function*() {
      const fs = yield* FileSystem.FileSystem
      const dir = yield* fs.makeTempDirectoryScoped({ prefix: "atlassian-secure-write-" })
      const filePath = `${dir}/profiles.json`
      const write = (content: string) => writeSecureFile(filePath, content).pipe(Random.withSeed("same"), Effect.exit)

      const [first, second] = yield* Effect.all([write("first"), write("second")], { concurrency: 2 })

      expect(Exit.isSuccess(first)).toBe(true)
      expect(Exit.isSuccess(second)).toBe(true)
      expect(["first", "second"]).toContain(yield* fs.readFileString(filePath))
      expect((yield* fs.stat(filePath)).mode & 0o777).toBe(0o600)
      expect(yield* fs.readDirectory(dir)).toEqual(["profiles.json"])
    }))

  // A write is interrupted right after its temporary file landed. It finishes instead of stopping
  // there, so the new content is stored and no copy of it is left beside the file.
  it.effect("finishes a write interrupted after its temporary file landed", () =>
    Effect.gen(function*() {
      const fs = yield* FileSystem.FileSystem
      const dir = yield* fs.makeTempDirectoryScoped({ prefix: "atlassian-secure-write-" })
      const filePath = `${dir}/profiles.json`
      yield* writeSecureFile(filePath, "old")
      const written = yield* Deferred.make<void>()
      const release = yield* Deferred.make<void>()

      const writing = yield* writeSecureFile(filePath, "new").pipe(
        Effect.provideService(FileSystem.FileSystem, gated(fs, written, release)),
        Effect.forkChild({ startImmediately: true })
      )
      yield* Deferred.await(written)
      const interrupting = yield* Fiber.interrupt(writing).pipe(Effect.forkChild({ startImmediately: true }))
      yield* Deferred.succeed(release, undefined)
      yield* Fiber.join(interrupting)

      expect(yield* fs.readFileString(filePath)).toBe("new")
      expect(yield* fs.readDirectory(dir)).toEqual(["profiles.json"])
    }))
})
