import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Console from "effect/Console"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import { ChildProcessSpawner } from "effect/process"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import { HerdrPackContractError, runPackContractCommand as run } from "./pack-contract-command.js"

const PackageSideEffects = Schema.Array(Schema.String)
const HerdrPackFailure = Schema.TaggedStruct("HerdrPackContractError", {
  reason: Schema.String
})
const PackageManifest = Schema.fromJsonString(Schema.Struct({
  dependencies: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  devDependencies: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  exports: Schema.optionalKey(Schema.Json),
  files: Schema.Array(Schema.String),
  name: Schema.String,
  optionalDependencies: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  peerDependencies: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  sideEffects: Schema.optionalKey(Schema.Union([Schema.Literal(false), PackageSideEffects])),
  version: Schema.String
}))

const herdrPackages = [
  "herdr-tailscale",
  "herdr-fleet",
  "herdr-connect",
  "herdr-coordinator",
  "herdr-work",
  "herdr-hub"
]

const reactSurfacePeers = new Map<string, ReadonlyArray<string>>([
  ["@knpkv/herdr-connect", ["react", "react-dom"]],
  ["@knpkv/herdr-work", ["react"]],
  ["@knpkv/herdr-hub", ["react", "react-dom"]]
])

const sameBytes = (left: Uint8Array, right: Uint8Array): boolean =>
  left.byteLength === right.byteLength && left.every((byte, index) => byte === right[index])

const archiveNameFor = (name: string, version: string): string =>
  `${name.replace("@", "").replace("/", "-")}-${version}.tgz`

const expectedFiles = Effect.fn("HerdrPackContract.expectedFiles")(function*(
  fileSystem: FileSystem.FileSystem,
  path: Path.Path,
  packageRoot: string,
  entries: ReadonlyArray<string>
) {
  const expected = ["package/LICENSE", "package/package.json"]
  for (const entry of entries) {
    const source = path.join(packageRoot, entry)
    const info = yield* fileSystem.stat(source).pipe(
      Effect.mapError((cause) => new HerdrPackContractError({ cause, reason: `Could not inspect ${source}` }))
    )
    if (info.type === "File") {
      expected.push(`package/${entry}`)
      continue
    }
    if (info.type !== "Directory") {
      return yield* new HerdrPackContractError({ reason: `Packed entry is not a file or directory: ${entry}` })
    }
    const children = yield* fileSystem.readDirectory(source, { recursive: true }).pipe(
      Effect.mapError((cause) => new HerdrPackContractError({ cause, reason: `Could not list ${source}` }))
    )
    for (const child of children) {
      const childInfo = yield* fileSystem.stat(path.join(source, child)).pipe(
        Effect.mapError((cause) => new HerdrPackContractError({ cause, reason: `Could not inspect ${child}` }))
      )
      if (childInfo.type === "File") expected.push(`package/${entry}/${child}`)
    }
  }
  return expected.sort()
})

const assertManifestDependencies = (name: string, manifest: typeof PackageManifest.Type) => {
  const groups = [manifest.dependencies, manifest.optionalDependencies, manifest.peerDependencies]
  for (const dependencies of groups) {
    if (dependencies === undefined) continue
    for (const [dependency, range] of Object.entries(dependencies)) {
      if (
        range.startsWith("workspace:") ||
        range.startsWith("link:") ||
        range.startsWith("file:") ||
        range.startsWith("/")
      ) {
        return Effect.fail(
          new HerdrPackContractError({
            reason: `${name} packed dependency ${dependency} has a local range: ${range}`
          })
        )
      }
    }
  }
  return manifest.devDependencies === undefined
    ? Effect.void
    : Effect.fail(new HerdrPackContractError({ reason: `${name} packed devDependencies` }))
}

const assertReactSurfaceManifest = (
  name: string,
  manifest: typeof PackageManifest.Type,
  requireDevelopmentRuntime: boolean
) => {
  const peers = reactSurfacePeers.get(name)
  if (peers === undefined) return Effect.void
  for (const peer of peers) {
    if (manifest.dependencies?.[peer] !== undefined) {
      return Effect.fail(new HerdrPackContractError({ reason: `${name} owns runtime dependency ${peer}` }))
    }
    if (manifest.peerDependencies?.[peer] === undefined) {
      return Effect.fail(new HerdrPackContractError({ reason: `${name} does not require React peer ${peer}` }))
    }
    if (requireDevelopmentRuntime && manifest.devDependencies?.[peer] === undefined) {
      return Effect.fail(new HerdrPackContractError({ reason: `${name} cannot build against React peer ${peer}` }))
    }
  }
  return Effect.void
}

const program = Effect.scoped(
  Effect.gen(function*() {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const script = yield* path.fromFileUrl(new URL(import.meta.url))
    const packageRoot = path.dirname(path.dirname(script))
    const workspaceRoot = path.dirname(path.dirname(packageRoot))
    const first = yield* fileSystem.makeTempDirectoryScoped({ prefix: "herdr-pack-first-" })
    const second = yield* fileSystem.makeTempDirectoryScoped({ prefix: "herdr-pack-second-" })
    const archives = new Map<string, string>()

    const stagedPnpmVersion = (yield* run(
      spawner,
      "resolve staged pnpm version",
      "corepack",
      ["pnpm@11.21.0", "--version"],
      first
    )).trim()
    if (stagedPnpmVersion !== "11.21.0") {
      return yield* new HerdrPackContractError({
        reason: `Staging did not resolve pnpm@11.21.0: ${stagedPnpmVersion}`
      })
    }

    const cleanWorkspace = yield* fileSystem.makeTempDirectoryScoped({ prefix: "herdr-pack-clean-" })
    const cleanPackage = path.join(cleanWorkspace, "packages", "sample")
    yield* fileSystem.makeDirectory(cleanPackage, { recursive: true })
    yield* fileSystem.writeFileString(
      path.join(cleanWorkspace, "package.json"),
      "{\"packageManager\":\"pnpm@11.21.0\"}\n"
    )
    yield* fileSystem.writeFileString(path.join(cleanWorkspace, "LICENSE"), "license\n")
    yield* fileSystem.writeFileString(
      path.join(cleanPackage, "package.json"),
      `${
        JSON.stringify({
          dependencies: { "@test/not-installed": "99.99.99" },
          files: ["README.md", "prepack-marker"],
          name: "@test/sample",
          scripts: {
            prepack: "node -e \"require('node:fs').writeFileSync('prepack-marker', 'ran')\""
          },
          version: "1.0.0"
        })
      }\n`
    )
    yield* fileSystem.writeFileString(path.join(cleanPackage, "README.md"), "fixture\n")
    yield* fileSystem.writeFileString(path.join(cleanPackage, "prepack-marker"), "source")
    const cleanArchive = path.join(first, "test-sample-1.0.0.tgz")
    yield* run(
      spawner,
      "pack clean staging fixture",
      "node",
      [path.join(workspaceRoot, "scripts", "pack-herdr.mjs"), cleanPackage, first],
      cleanWorkspace
    )
    const cleanListing = (yield* run(
      spawner,
      "list clean staging archive",
      "tar",
      ["-tzf", cleanArchive],
      cleanWorkspace
    ))
      .split("\n")
      .filter((entry) => entry !== "")
      .sort()
    const cleanExpected = yield* expectedFiles(fileSystem, path, cleanPackage, ["README.md", "prepack-marker"])
    if (JSON.stringify(cleanListing) !== JSON.stringify(cleanExpected)) {
      return yield* new HerdrPackContractError({
        reason: `Clean staged manifest packed unexpected files: ${JSON.stringify({ cleanExpected, cleanListing })}`
      })
    }
    const cleanManifestText = yield* run(
      spawner,
      "read clean staging manifest",
      "tar",
      ["-xOf", cleanArchive, "package/package.json"],
      cleanWorkspace
    )
    const cleanManifest = yield* Schema.decodeUnknownEffect(PackageManifest)(cleanManifestText).pipe(
      Effect.mapError((cause) =>
        new HerdrPackContractError({ cause, reason: "Could not decode clean packed manifest" })
      )
    )
    if (
      cleanManifest.dependencies?.["@test/not-installed"] !== "99.99.99" || cleanManifest.devDependencies !== undefined
    ) {
      return yield* new HerdrPackContractError({
        reason: "Clean staged manifest did not pack without installing dependencies"
      })
    }
    const cleanPrepackMarker = yield* run(
      spawner,
      "read clean staging prepack marker",
      "tar",
      ["-xOf", cleanArchive, "package/prepack-marker"],
      cleanWorkspace
    )
    if (cleanPrepackMarker !== "source") {
      return yield* new HerdrPackContractError({
        reason: `Clean staged pack ran prepack scripts: ${JSON.stringify(cleanPrepackMarker)}`
      })
    }

    if (archiveNameFor("@knpkv/herdr-work", "0.3.0") !== "knpkv-herdr-work-0.3.0.tgz") {
      return yield* new HerdrPackContractError({ reason: "Archive naming does not preserve package versions" })
    }

    const invalidWorkspace = yield* fileSystem.makeTempDirectoryScoped({ prefix: "herdr-pack-invalid-" })
    const invalidPackage = path.join(invalidWorkspace, "packages", "sample")
    yield* fileSystem.makeDirectory(invalidPackage, { recursive: true })
    for (const generatedDirectory of ["relay-product", "review"]) {
      yield* fileSystem.makeDirectory(path.join(invalidWorkspace, "packages", generatedDirectory), {
        recursive: true
      })
    }
    yield* fileSystem.writeFileString(
      path.join(invalidPackage, "package.json"),
      `${
        JSON.stringify({
          dependencies: { "@test/missing": "workspace:^" },
          files: ["README.md"],
          name: "@test/sample",
          version: "1.0.0"
        })
      }\n`
    )
    yield* fileSystem.writeFileString(path.join(invalidPackage, "README.md"), "fixture\n")
    const missingWorkspace = yield* Effect.result(run(
      spawner,
      "reject missing workspace dependency",
      "node",
      [path.join(workspaceRoot, "scripts", "pack-herdr.mjs"), invalidPackage],
      workspaceRoot
    ))
    if (Result.isSuccess(missingWorkspace)) {
      return yield* new HerdrPackContractError({
        reason: "Missing workspace dependencies do not fail through the named pack error channel"
      })
    }
    const missingWorkspaceFailure = Schema.decodeUnknownResult(HerdrPackFailure)(missingWorkspace.failure)
    if (
      Result.isFailure(missingWorkspaceFailure) ||
      missingWorkspaceFailure.success.reason.includes("Missing workspace package @test/missing") === false
    ) {
      return yield* new HerdrPackContractError({
        reason: "Missing workspace dependencies do not fail through the named pack error channel"
      })
    }

    const probeWorkspace = yield* fileSystem.makeTempDirectoryScoped({ prefix: "herdr-pack-probe-" })
    const probePackage = path.join(probeWorkspace, "packages", "sample")
    const brokenPackage = path.join(probeWorkspace, "packages", "broken")
    yield* fileSystem.makeDirectory(probePackage, { recursive: true })
    yield* fileSystem.makeDirectory(brokenPackage, { recursive: true })
    yield* fileSystem.writeFileString(
      path.join(probeWorkspace, "package.json"),
      "{\"packageManager\":\"pnpm@11.21.0\"}\n"
    )
    yield* fileSystem.writeFileString(path.join(probeWorkspace, "LICENSE"), "license\n")
    yield* fileSystem.writeFileString(
      path.join(probePackage, "package.json"),
      `${JSON.stringify({ files: ["README.md"], name: "@test/sample", version: "1.0.0" })}\n`
    )
    yield* fileSystem.writeFileString(path.join(probePackage, "README.md"), "fixture\n")
    yield* fileSystem.symlink("package.json", path.join(brokenPackage, "package.json"))
    const manifestProbe = yield* Effect.result(run(
      spawner,
      "reject invalid manifest probe",
      "node",
      [path.join(workspaceRoot, "scripts", "pack-herdr.mjs"), probePackage],
      probeWorkspace
    ))
    if (Result.isSuccess(manifestProbe)) {
      return yield* new HerdrPackContractError({
        reason: "Manifest probe failures do not fail through the named pack error channel"
      })
    }
    const manifestProbeFailure = Schema.decodeUnknownResult(HerdrPackFailure)(manifestProbe.failure)
    if (
      Result.isFailure(manifestProbeFailure) ||
      manifestProbeFailure.success.reason.includes("Could not inspect") === false ||
      manifestProbeFailure.success.reason.includes("package.json") === false
    ) {
      return yield* new HerdrPackContractError({
        reason: "Manifest probe failures do not retain contextual pack diagnostics"
      })
    }

    for (const directory of herdrPackages) {
      const sourceRoot = path.join(workspaceRoot, "packages", directory)
      const sourceManifest = yield* fileSystem.readFileString(path.join(sourceRoot, "package.json")).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(PackageManifest)),
        Effect.mapError((cause) => new HerdrPackContractError({ cause, reason: `Could not decode ${directory}` }))
      )
      yield* assertReactSurfaceManifest(sourceManifest.name, sourceManifest, true)
      yield* run(
        spawner,
        `pack ${sourceManifest.name} first archive`,
        "pnpm",
        ["--filter", sourceManifest.name, "run", "pack:deterministic", "--", first],
        workspaceRoot
      )
      yield* run(
        spawner,
        `pack ${sourceManifest.name} second archive`,
        "pnpm",
        ["--filter", sourceManifest.name, "run", "pack:deterministic", "--", second],
        workspaceRoot
      )
      const archiveName = archiveNameFor(sourceManifest.name, sourceManifest.version)
      const firstArchive = path.join(first, archiveName)
      archives.set(sourceManifest.name, firstArchive)
      const secondArchive = path.join(second, archiveName)
      const [firstBytes, secondBytes] = yield* Effect.all([
        fileSystem.readFile(firstArchive),
        fileSystem.readFile(secondArchive)
      ]).pipe(
        Effect.mapError((cause) => new HerdrPackContractError({ cause, reason: `Could not read ${archiveName}` }))
      )
      if (!sameBytes(firstBytes, secondBytes)) {
        return yield* new HerdrPackContractError({ reason: `${sourceManifest.name} packs are not byte-identical` })
      }
      const listing = (yield* run(
        spawner,
        `list ${sourceManifest.name} first archive`,
        "tar",
        ["-tzf", firstArchive],
        workspaceRoot
      ))
        .split("\n")
        .filter((entry) => entry !== "")
        .sort()
      const expected = yield* expectedFiles(fileSystem, path, sourceRoot, sourceManifest.files)
      if (JSON.stringify(listing) !== JSON.stringify(expected)) {
        return yield* new HerdrPackContractError({
          reason: `${sourceManifest.name} packed files differ: ${JSON.stringify({ expected, listing })}`
        })
      }
      const packedManifestText = yield* run(
        spawner,
        `read ${sourceManifest.name} packed manifest`,
        "tar",
        ["-xOf", firstArchive, "package/package.json"],
        workspaceRoot
      )
      const packedManifest = yield* Schema.decodeUnknownEffect(PackageManifest)(packedManifestText).pipe(
        Effect.mapError((cause) =>
          new HerdrPackContractError({
            cause,
            reason: `Could not decode packed ${sourceManifest.name} manifest`
          })
        )
      )
      yield* assertManifestDependencies(sourceManifest.name, packedManifest)
      yield* assertReactSurfaceManifest(sourceManifest.name, packedManifest, false)
      if (
        sourceManifest.name === "@knpkv/herdr-hub" &&
        (!Schema.is(PackageSideEffects)(packedManifest.sideEffects) ||
          !packedManifest.sideEffects.includes("./dist/bin.js") ||
          !packedManifest.sideEffects.includes("./dist/fleetctl.js"))
      ) {
        return yield* new HerdrPackContractError({
          reason: "Approval runtime exports are missing from packed sideEffects"
        })
      }
    }

    const fleetArchive = archives.get("@knpkv/herdr-fleet")
    if (fleetArchive === undefined) {
      return yield* new HerdrPackContractError({ reason: "Fleet archive was not packed" })
    }
    const fleetDelegateEntries = yield* Effect.all([
      run(
        spawner,
        "read packed fleet runtime",
        "tar",
        ["-xOf", fleetArchive, "package/dist/model.js"],
        workspaceRoot
      ),
      run(
        spawner,
        "read packed fleet declarations",
        "tar",
        ["-xOf", fleetArchive, "package/dist/model.d.ts"],
        workspaceRoot
      )
    ])
    if (fleetDelegateEntries.some((entry) => entry.includes("transition_summary") === false)) {
      return yield* new HerdrPackContractError({
        reason: "Packed Fleet runtime or declarations omit the transition-summary delegate mode"
      })
    }

    const approvalsArchive = archives.get("@knpkv/herdr-hub")
    if (approvalsArchive === undefined) {
      return yield* new HerdrPackContractError({ reason: "Approval archive was not packed" })
    }
    const consumer = path.join(first, "consumer")
    const installed = path.join(consumer, "node_modules", "@knpkv", "herdr-hub")
    yield* fileSystem.makeDirectory(installed, { recursive: true })
    yield* run(
      spawner,
      "extract packed approvals consumer",
      "tar",
      ["-xzf", approvalsArchive, "--strip-components=1", "-C", installed],
      workspaceRoot
    )
    const resolution = yield* run(
      spawner,
      "resolve packed approvals exports",
      "node",
      [
        "--input-type=module",
        "--eval",
        "console.log(import.meta.resolve('@knpkv/herdr-hub/hostd')); console.log(import.meta.resolve('@knpkv/herdr-hub/hostd-runtime')); console.log(import.meta.resolve('@knpkv/herdr-hub/fleetctl')); console.log(import.meta.resolve('@knpkv/herdr-hub/relay'))"
      ],
      consumer
    )
    const resolved = resolution.trim().split("\n")
    const hostdResolution = resolved[0]
    const hostdRuntimeResolution = resolved[1]
    const fleetctlResolution = resolved[2]
    const relayResolution = resolved[3]
    if (
      resolved.length !== 4 ||
      hostdResolution === undefined ||
      hostdRuntimeResolution === undefined ||
      fleetctlResolution === undefined ||
      relayResolution === undefined ||
      hostdResolution.endsWith("/dist/bin.js") === false ||
      hostdRuntimeResolution.endsWith("/dist/hostd.js") === false ||
      fleetctlResolution.endsWith("/dist/fleetctl.js") === false ||
      relayResolution.endsWith("/dist/relay.js") === false
    ) {
      return yield* new HerdrPackContractError({ reason: `Approval runtime subpaths do not resolve: ${resolution}` })
    }

    // The Usage app's default limits command runs the agent-usage it depends on, found from its own installed
    // files; the hub imports its scoped views.css.
    for (const name of ["herdr-usage", "agent-usage"]) {
      const sourceRoot = path.join(workspaceRoot, "packages", name)
      const sourceManifest = yield* fileSystem.readFileString(path.join(sourceRoot, "package.json")).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(PackageManifest)),
        Effect.mapError((cause) => new HerdrPackContractError({ cause, reason: `Could not decode ${name}` }))
      )
      yield* run(
        spawner,
        `pack ${sourceManifest.name}`,
        "node",
        [path.join(workspaceRoot, "scripts", "pack-herdr.mjs"), ".", first],
        sourceRoot
      )
      const target = path.join(consumer, "node_modules", "@knpkv", name)
      yield* fileSystem.makeDirectory(target, { recursive: true })
      yield* run(
        spawner,
        `extract packed ${sourceManifest.name}`,
        "tar",
        [
          "-xzf",
          path.join(first, archiveNameFor(sourceManifest.name, sourceManifest.version)),
          "--strip-components=1",
          "-C",
          target
        ],
        workspaceRoot
      )
    }
    const usageResolution = (yield* run(
      spawner,
      "resolve packed usage defaults",
      "node",
      [
        "--input-type=module",
        "--eval",
        "import { createRequire } from 'node:module'; const bin = new URL('./bin.js', import.meta.resolve('@knpkv/herdr-usage')); console.log(createRequire(bin).resolve('@knpkv/agent-usage/main.js')); console.log(import.meta.resolve('@knpkv/herdr-usage/views.css'))"
      ],
      consumer
    )).trim().split("\n")
    if (
      usageResolution.length !== 2 ||
      usageResolution[0] !== path.join(consumer, "node_modules", "@knpkv", "agent-usage", "dist", "main.js") ||
      usageResolution[1]?.endsWith("/node_modules/@knpkv/herdr-usage/dist/views/views.css") !== true
    ) {
      return yield* new HerdrPackContractError({
        reason: `Usage's default agent-usage or views.css does not resolve: ${usageResolution.join(", ")}`
      })
    }

    yield* Console.log(
      "six Herdr pnpm packs are reproducible, exact, dependency-clean, and export transition summaries plus both executables and hostd composition"
    )
  }).pipe(
    // The packed-package verifier owns one Node runtime for the complete check.
    // @effect-diagnostics-next-line strictEffectProvide:off
    Effect.provide(NodeServices.layer)
  )
)

NodeRuntime.runMain(program)
