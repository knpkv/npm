import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import { basename, isAbsolute, relative } from "node:path"
import type { Plugin } from "vite"

export const CONTROL_CENTER_BUILD_GRAPH_VERSION = 2
export type ControlCenterBuildTarget = "client" | "server"

export type ControlCenterBuildModule = {
  readonly dynamicImports: ReadonlyArray<string>
  readonly id: string
  readonly imports: ReadonlyArray<string>
  readonly isEntry: boolean
}

export type ControlCenterBuildGraph = {
  readonly modules: ReadonlyArray<ControlCenterBuildModule>
  /** Bundled modules, dependencies included, that start or describe processes. */
  readonly processModules: ReadonlyArray<string>
  readonly target: ControlCenterBuildTarget
  readonly version: number
}

const portableId = (packageRoot: string, id: string): string => {
  const withoutQuery = id.split("?", 1)[0] ?? id
  if (!isAbsolute(withoutQuery)) return withoutQuery.replaceAll("\\", "/")
  const normalizedId = withoutQuery.replaceAll("\\", "/")
  const nodeModulesMarker = "/node_modules/"
  const nodeModulesIndex = normalizedId.lastIndexOf(nodeModulesMarker)
  if (nodeModulesIndex >= 0) return `npm:${normalizedId.slice(nodeModulesIndex + nodeModulesMarker.length)}`
  const packagePath = relative(packageRoot, withoutQuery).replaceAll("\\", "/")
  if (!packagePath.startsWith("../")) return packagePath
  if (!packagePath.startsWith("../../")) return `workspace:${packagePath.slice(3)}`
  return `external:${basename(withoutQuery)}`
}

/** Whether a portable module id starts child processes or stands in for a Node built-in. */
export const isProcessModule = (id: string): boolean =>
  /^(?:node:|__vite-browser-external)/u.test(id) ||
  /^npm:(?:effect\/(?:dist|src)\/process\/|@effect\/platform-(?:node|bun))/u.test(id) ||
  /(?:^|[/:])ai-runtime\/(?:dist|src)\/cliMetadata\.[jt]s$/u.test(id)

/** Emit the resolved Rollup module graph used by a Control Center build. */
export const controlCenterBuildGraph = (packageRoot: string, target: ControlCenterBuildTarget): Plugin => ({
  name: `control-center-${target}-build-graph`,
  generateBundle(_options, bundle) {
    // The module graph below keeps tree-shaken dependencies; only rendered code reaches a reader.
    const processModules = Object.values(bundle)
      .flatMap((output) =>
        output.type === "chunk"
          ? Object.entries(output.modules).flatMap(([id, { renderedLength }]) =>
            renderedLength > 0 ? [portableId(packageRoot, id)] : []
          )
          : []
      )
      .filter(isProcessModule)
      .sort()
    const modules = Array.from(this.getModuleIds())
      .flatMap((id): ReadonlyArray<ControlCenterBuildModule> => {
        const info = this.getModuleInfo(id)
        const portableModuleId = portableId(packageRoot, id)
        const isApplicationModule = portableModuleId === "index.html" || portableModuleId.startsWith("src/")
        return info === null || !isApplicationModule
          ? []
          : [
            {
              dynamicImports: info.dynamicallyImportedIds.map((dependency) => portableId(packageRoot, dependency)),
              id: portableModuleId,
              imports: info.importedIds.map((dependency) => portableId(packageRoot, dependency)),
              isEntry: info.isEntry
            }
          ]
      })
      .sort((left, right) => left.id.localeCompare(right.id))
    const graph: ControlCenterBuildGraph = {
      modules,
      processModules: Array.from(new Set(processModules)),
      target,
      version: CONTROL_CENTER_BUILD_GRAPH_VERSION
    }
    this.emitFile({
      fileName: "build-graph.json",
      source: `${JSON.stringify(graph, undefined, 2)}\n`,
      type: "asset"
    })
  }
})

const BuildModuleSchema = Schema.Struct({
  dynamicImports: Schema.Array(Schema.String),
  id: Schema.String,
  imports: Schema.Array(Schema.String),
  isEntry: Schema.Boolean
})

const BuildGraphSchema = Schema.Struct({
  modules: Schema.Array(BuildModuleSchema),
  processModules: Schema.Array(Schema.String),
  target: Schema.Literals(["client", "server"]),
  version: Schema.Literal(CONTROL_CENTER_BUILD_GRAPH_VERSION)
})

/** Decode an emitted graph without trusting build output JSON. */
export const decodeBuildGraph = <UnparsedInput>(value: UnparsedInput): ControlCenterBuildGraph | undefined => {
  const decoded = Schema.decodeUnknownResult(BuildGraphSchema)(value)
  return Result.isSuccess(decoded) ? decoded.success : undefined
}

/** Return graph contract violations for the selected runtime target. */
export const inspectBuildGraph = (graph: ControlCenterBuildGraph): ReadonlyArray<string> => {
  const ids = graph.modules.flatMap(({ dynamicImports, id, imports }) => [id, ...imports, ...dynamicImports])
  const violations: Array<string> = []
  const entryIds = graph.modules.filter(({ isEntry }) => isEntry).map(({ id }) => id)

  if (graph.target === "client") {
    if (!ids.includes("src/client/main.tsx")) violations.push("client graph is missing src/client/main.tsx")
    if (!entryIds.includes("index.html")) violations.push("client graph is missing index.html")
    if (ids.some((id) => id.includes("src/server/"))) violations.push("client graph contains server source")
    if (ids.some((id) => /^src\/domain\/readiness\/(?:evaluate|material|model|policy|rollup)\.ts$/u.test(id))) {
      violations.push("client graph contains readiness evaluation source")
    }
    if (ids.some((id) => id.startsWith("node:") || id.includes("/node:"))) {
      violations.push("client graph contains a Node built-in")
    }
    for (const id of graph.processModules) violations.push(`client bundle contains process code: ${id}`)
  } else {
    const expectedEntries = ["src/api/index.ts", "src/domain/index.ts", "src/index.ts", "src/server/index.ts"]
    for (const entry of expectedEntries) {
      if (!entryIds.includes(entry)) violations.push(`server graph is missing ${entry}`)
    }
    const codePipelineProvider = graph.modules.find(
      ({ id }) => id === "src/server/plugins/codepipeline/CodePipelineReadProvider.ts"
    )
    if (!codePipelineProvider?.imports.includes("@aws-sdk/client-codepipeline")) {
      violations.push("server CodePipeline provider is missing the official AWS SDK")
    }
    if (
      !codePipelineProvider?.imports.includes(
        "src/server/plugins/codepipeline/CodePipelineStateDecoder.ts"
      )
    ) {
      violations.push("server CodePipeline provider is missing the shipped state decoder")
    }
    if (ids.some((id) => id.includes("src/client/"))) violations.push("server graph contains client source")
    if (ids.some((id) => id === "@knpkv/rly" || id.includes("@knpkv/rly/"))) {
      violations.push("server graph contains rly")
    }
  }

  if (ids.some((id) => id.split(/[/?#]/).includes("prototypes"))) {
    violations.push(`${graph.target} graph contains prototype source`)
  }
  if (ids.some((id) => id.startsWith("/") || /^[A-Za-z]:[\\/]/.test(id))) {
    violations.push(`${graph.target} graph contains an absolute path`)
  }
  return violations
}
