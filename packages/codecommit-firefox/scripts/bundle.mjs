/**
 * Build the unpacked add-on into `dist/ext`: the bundled background and content scripts, the content
 * stylesheet, the manifest and the icon.
 * Load `dist/ext/manifest.json` in Firefox's about:debugging, or pack the folder for signing.
 * Runs from the package directory.
 */
import { build } from "esbuild"
import { copyFile, mkdir, rm } from "node:fs/promises"
import { BROWSER_TARGET } from "../../../browser-target.ts"

const out = "dist/ext"

await rm(out, { recursive: true, force: true })
await mkdir(`${out}/icons`, { recursive: true })
await build({
  entryPoints: ["src/background.ts", "src/content.ts"],
  outdir: out,
  bundle: true,
  format: "iife",
  platform: "browser",
  target: BROWSER_TARGET,
  logLevel: "warning"
})
await copyFile("manifest.json", `${out}/manifest.json`)
await copyFile("content.css", `${out}/content.css`)
await copyFile("icons/codecommit.svg", `${out}/icons/codecommit.svg`)
