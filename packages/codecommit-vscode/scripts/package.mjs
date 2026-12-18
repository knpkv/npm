/**
 * Package the built bundle as `dist/codecommit-vscode.vsix`. Runs after `pnpm build`, from the package
 * directory.
 *
 * The editor's manifest rules refuse a scoped name, and the workspace needs `@knpkv/codecommit-vscode`,
 * so the `.vsix` is made from a staging directory whose manifest carries the bare name. Everything else
 * in the manifest is copied as is; the staging directory holds only what the `.vsix` ships.
 */
import { createVSIX } from "@vscode/vsce"
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { resolve } from "node:path"

const staging = "dist/vsix"
const manifest = JSON.parse(await readFile("package.json", "utf8"))

await rm(staging, { recursive: true, force: true })
await mkdir(`${staging}/dist`, { recursive: true })
await copyFile("dist/extension.cjs", `${staging}/dist/extension.cjs`)
await copyFile("README.md", `${staging}/README.md`)
await writeFile(
  `${staging}/package.json`,
  JSON.stringify(
    { ...manifest, name: manifest.name.replace(/^@[^/]+\//u, ""), scripts: {}, dependencies: {}, devDependencies: {} },
    null,
    2
  )
)

await createVSIX({
  cwd: staging,
  packagePath: resolve("dist/codecommit-vscode.vsix"),
  dependencies: false,
  skipLicense: true
})
