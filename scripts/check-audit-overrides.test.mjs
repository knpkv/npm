import assert from "node:assert/strict"
import test, { after } from "node:test"
import { fileURLToPath, URL } from "node:url"

import { NodeServices } from "@effect/platform-node"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as ManagedRuntime from "effect/ManagedRuntime"

// The "css-select@6.0.0>domutils" override in pnpm-workspace.yaml forces domutils 4, which removed `isTag`.
// css-select's default adapter calls it; svgo 4.1.0 always passes its own adapter, so it is safe only while
// svgo is the sole package depending on css-select 6.0.0. A new consumer would hit the removed function.
const allowedConsumers = ["svgo@4.1.0"]

// Snapshot keys in pnpm-lock.yaml whose dependency list resolves `css-select` to 6.0.0.
const cssSelect6Consumers = (lockfile) => {
  const snapshots = lockfile.slice(lockfile.indexOf("\nsnapshots:\n"))
  return snapshots
    .split(/\n(?= {2}\S)/)
    .filter((entry) => /\n {6}css-select: 6\.0\.0(\n|$)/.test(entry))
    .map((entry) => entry.trim().split(/:\s/)[0].replace(/:$/, ""))
}

const root = fileURLToPath(new URL("..", import.meta.url))
const runtime = ManagedRuntime.make(NodeServices.layer)
after(() => runtime.dispose())

test("finds css-select 6 consumers in snapshot entries only", () => {
  const fixture = [
    "packages:",
    "  css-select@6.0.0:",
    "    resolution: {}",
    "snapshots:",
    "  svgo@4.1.0:",
    "    dependencies:",
    "      css-select: 6.0.0",
    "  cheerio@1.0.0:",
    "    dependencies:",
    "      css-select: 6.0.0",
    "  other@1.0.0:",
    "    dependencies:",
    "      css-select: 5.2.2"
  ].join("\n")
  assert.deepEqual(cssSelect6Consumers(fixture), ["svgo@4.1.0", "cheerio@1.0.0"])
})

test("only svgo depends on css-select 6.0.0 while domutils is overridden to 4.x", async () => {
  const lockfile = await runtime.runPromise(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      return yield* fs.readFileString(`${root}pnpm-lock.yaml`)
    })
  )
  assert.deepEqual(cssSelect6Consumers(lockfile), allowedConsumers)
})
