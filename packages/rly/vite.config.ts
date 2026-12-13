import react from "@vitejs/plugin-react"
import { pipe } from "effect/Function"
import * as EffectRecord from "effect/Record"
import { basename } from "node:path"
import { fileURLToPath } from "node:url"
import { defineConfig, normalizePath, type Plugin } from "vite"
import { BROWSER_TARGET } from "../../browser-target.ts"
import { componentManifest } from "./component-manifest.js"
import { moduleEntrySources } from "./generated/vite-entries.js"
import { componentStyleSources } from "./scripts/contract.js"

const entries = pipe(
  moduleEntrySources,
  EffectRecord.filter((_, id) => id !== "diff/bounded"),
  EffectRecord.mapKeys((id) => (id === "root" ? "index" : `${id}/index`)),
  EffectRecord.map((source) => fileURLToPath(new URL(`./${source}`, import.meta.url)))
)

const componentStyles = (): Plugin => {
  // Vite's module ids use "/" on every OS (`D:/a/...` on Windows), so the root entry is compared in that form.
  const rootEntry = normalizePath(fileURLToPath(new URL(`./${moduleEntrySources.root}`, import.meta.url)))
  const imports = componentStyleSources(componentManifest)
    .map((source) => `import ${JSON.stringify(`./${source.slice("src/".length)}`)}`)
    .join("\n")

  return {
    name: "rly-component-styles",
    enforce: "pre",
    transform(source, id) {
      if (id !== rootEntry || imports.length === 0) return
      return { code: `${source}\n${imports}\n`, map: null }
    }
  }
}

const entrySourceMaps = (): Plugin => ({
  name: "rly-entry-source-maps",
  generateBundle(_options, bundle) {
    for (const output of Object.values(bundle)) {
      if (output.type !== "chunk") continue
      const mapFileName = `${output.fileName}.map`
      if (bundle[mapFileName] !== undefined) continue
      this.emitFile({
        type: "asset",
        fileName: mapFileName,
        source: JSON.stringify({
          version: 3,
          file: basename(output.fileName),
          sources: [],
          sourcesContent: [],
          names: [],
          mappings: ""
        })
      })
      output.code = `${output.code}\n//# sourceMappingURL=${basename(mapFileName)}\n`
    }
  }
})

export default defineConfig({
  base: "./",
  plugins: [componentStyles(), react(), entrySourceMaps()],
  worker: { format: "es" },
  css: {
    modules: {
      generateScopedName: "rly_[name]__[local]"
    }
  },
  build: {
    target: BROWSER_TARGET,
    cssCodeSplit: false,
    emptyOutDir: true,
    lib: {
      cssFileName: "components",
      entry: entries,
      formats: ["es"]
    },
    rollupOptions: {
      external: ["lucide-react", "radix-ui", "react", "react-dom", "react/jsx-runtime"]
    },
    sourcemap: true
  }
})
