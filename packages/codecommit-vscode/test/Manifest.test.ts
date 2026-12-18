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
  })
})

it.layer(NodeServices.layer)("extension manifest", (it) => {
  /**
   * code-server opens the fixed empty workspace untrusted, and VS Code disables an extension that does not
   * declare untrusted-workspace support there: the openFile entry then does nothing. The extension only clones
   * with git and reads blobs, so it runs no workspace code and is safe to declare as supported.
   */
  it.effect("runs in untrusted workspaces and refuses virtual ones", () =>
    Effect.gen(function*() {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const text = yield* fs.readFileString(path.join(import.meta.dirname, "..", "package.json"))
      const manifest = yield* Schema.decodeEffect(Schema.fromJsonString(ManifestCapabilities))(text)
      assert.strictEqual(manifest.capabilities.untrustedWorkspaces.supported, true)
      assert.strictEqual(manifest.capabilities.virtualWorkspaces, false)
    }))
})
