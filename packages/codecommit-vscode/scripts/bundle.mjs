/**
 * Bundle the extension into `dist/extension.cjs`, the one file the `.vsix` ships.
 *
 * The editor loads extensions as CommonJS and provides `vscode` itself, so `vscode` stays external and
 * everything else, Effect and codecommit-core included, goes inside. Runs after `tsc -b`, from the
 * package directory; core resolves to its built `dist`, so build workspace dependencies first.
 *
 * codecommit-core's cache pulls in libsql, a native module the extension never uses. The bundle fails
 * if any libsql module put bytes in it, so an import through core's index cannot slip one in.
 */
import { build } from "esbuild"
import console from "node:console"

const outfile = "dist/extension.cjs"

const result = await build({
  entryPoints: ["dist/main.js"],
  outfile,
  bundle: true,
  format: "cjs",
  platform: "node",
  target: "node20",
  sourcemap: "linked",
  metafile: true,
  external: ["vscode"],
  logLevel: "warning"
})

// Only inputs that put bytes in the bundle count: esbuild also lists modules it read and shook out.
const contributing = Object.entries(result.metafile.outputs[outfile].inputs)
  .filter(([, input]) => input.bytesInOutput > 0)
  .map(([path]) => path)
const native = contributing.filter((path) => /libsql/u.test(path))
if (native.length > 0) {
  throw new Error(`The extension bundle took in libsql: ${native.join(", ")}. Import core by subpath, not its index.`)
}

const bytes = result.metafile.outputs[outfile].bytes
console.log(`${outfile}: ${(bytes / 1024 / 1024).toFixed(2)} MB from ${contributing.length} modules`)
