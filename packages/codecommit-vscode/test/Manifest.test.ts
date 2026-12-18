import { NodeServices } from "@effect/platform-node"
import { assert, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"

/** The manifest fields VS Code reads to decide whether the extension may run in a workspace. */
const ManifestCapabilities = Schema.Struct({
  capabilities: Schema.Struct({
    untrustedWorkspaces: Schema.Struct({ supported: Schema.Boolean }),
    virtualWorkspaces: Schema.Boolean
  }),
  contributes: Schema.Struct({
    views: Schema.Struct({ scm: Schema.Array(Schema.Struct({ id: Schema.String })) })
  })
})

const readManifest = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const text = yield* fs.readFileString(path.join(import.meta.dirname, "..", "package.json"))
  return yield* Schema.decodeEffect(Schema.fromJsonString(ManifestCapabilities))(text)
})

it.layer(NodeServices.layer)("extension manifest", (it) => {
  /**
   * code-server opens the fixed empty workspace untrusted, and VS Code disables an extension that does not
   * declare untrusted-workspace support there: the openFile entry then does nothing. The extension only clones
   * with git and reads blobs, so it runs no workspace code and is safe to declare as supported.
   */
  it.effect("runs in untrusted workspaces and refuses virtual ones", () =>
    Effect.gen(function*() {
      const manifest = yield* readManifest
      assert.strictEqual(manifest.capabilities.untrustedWorkspaces.supported, true)
      assert.strictEqual(manifest.capabilities.virtualWorkspaces, false)
    }))

  /**
   * The checkout is the PR author's code; with trust off its `.vscode` tasks and settings run as the
   * reviewer, who holds an AWS session. The README must never tell people to turn trust off.
   */
  it.effect("README keeps workspace trust on", () =>
    Effect.gen(function*() {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const readme = yield* fs.readFileString(path.join(import.meta.dirname, "..", "README.md"))
      assert.isFalse(readme.includes("--disable-workspace-trust"))
    }))

  /** Activation on a review checkout runs `codecommit.changedFiles.focus`, which exists only for a contributed view. */
  it.effect("contributes the Changed files view to Source Control", () =>
    Effect.gen(function*() {
      const manifest = yield* readManifest
      assert.deepStrictEqual(manifest.contributes.views.scm.map((view) => view.id), ["codecommit.changedFiles"])
    }))
})
