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

// Lockfile entries that resolve css-select to 6.0.0: workspace importers and package snapshots, by name or alias.
const cssSelect6Patterns = [
  /\n {6}css-select: 6\.0\.0(\(|\n|$)/,
  /\n {6}[^\s:]+: css-select@6\.0\.0/,
  /\n {6}css-select:\n {8}specifier: [^\n]*\n {8}version: 6\.0\.0/,
  /\n {8}version: css-select@6\.0\.0/
]

const sectionEntries = (source, header) => {
  const lockfile = `\n${source}`
  const start = lockfile.indexOf(`\n${header}:\n`)
  if (start === -1) return []
  const rest = lockfile.slice(start + header.length + 3)
  const end = rest.search(/\n\S/)
  return (end === -1 ? rest : rest.slice(0, end)).split(/\n(?= {2}\S)/)
}

// Names of importers and snapshots in pnpm-lock.yaml that depend on css-select 6.0.0.
const cssSelect6Consumers = (lockfile) =>
  ["importers", "snapshots"]
    .flatMap((header) => sectionEntries(lockfile, header))
    .filter((entry) => cssSelect6Patterns.some((pattern) => pattern.test(`\n${entry}`)))
    .map((entry) => entry.trim().split(/:(\s|$)/)[0])

const root = fileURLToPath(new URL("..", import.meta.url))
const runtime = ManagedRuntime.make(NodeServices.layer)
after(() => runtime.dispose())

test("finds css-select 6 consumers among importers and snapshots, by name or alias", () => {
  const fixture = [
    "importers:",
    "  .:",
    "    devDependencies:",
    "      eslint:",
    "        specifier: ^9",
    "        version: 9.0.0",
    "  packages/direct:",
    "    dependencies:",
    "      css-select:",
    "        specifier: ^6.0.0",
    "        version: 6.0.0",
    "  packages/aliased:",
    "    dependencies:",
    "      selector:",
    "        specifier: npm:css-select@^6",
    "        version: css-select@6.0.0",
    "packages:",
    "  css-select@6.0.0:",
    "    resolution: {}",
    "snapshots:",
    "  svgo@4.1.0:",
    "    dependencies:",
    "      css-select: 6.0.0",
    "  cheerio@1.0.0:",
    "    dependencies:",
    "      selector: css-select@6.0.0",
    "  other@1.0.0:",
    "    dependencies:",
    "      css-select: 5.2.2"
  ].join("\n")
  assert.deepEqual(cssSelect6Consumers(fixture), ["packages/direct", "packages/aliased", "svgo@4.1.0", "cheerio@1.0.0"])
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
