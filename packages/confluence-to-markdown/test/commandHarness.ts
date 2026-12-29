import { NodeServices } from "@effect/platform-node"
import { Command } from "effect/cli"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Ref from "effect/Ref"
import * as Terminal from "effect/Terminal"
import { layer as AdfSchemaValidatorLayer } from "../src/AdfSchemaValidator.js"
import { PageId } from "../src/Brand.js"
import type { ConfluenceCommandOptions } from "../src/commands/root.js"
import { makeConfluenceCommand } from "../src/commands/root.js"
import { ConfluenceAuth } from "../src/ConfluenceAuth.js"
import { ConfluenceClient } from "../src/ConfluenceClient.js"
import { layerFromValues as ConfluenceConfigLayerFromValues } from "../src/ConfluenceConfig.js"
import { GitService } from "../src/GitService.js"
import { layer as LocalFileSystemLayer } from "../src/LocalFileSystem.js"
import { MarkdownConverter } from "../src/MarkdownConverter.js"
import { SyncEngine } from "../src/SyncEngine.js"

const notCalled = (calls: Ref.Ref<number>) =>
  Ref.update(calls, (count) => count + 1).pipe(
    Effect.flatMap(() => Effect.die("GitService should not be called"))
  )

export const GitShouldNotBeCalledLayer = (calls: Ref.Ref<number>) =>
  Layer.succeed(
    GitService,
    GitService.of({
      validateGit: () => notCalled(calls),
      init: () => notCalled(calls),
      isInitialized: () => notCalled(calls),
      status: () => notCalled(calls),
      commit: () => notCalled(calls),
      log: () => notCalled(calls),
      diff: () => notCalled(calls),
      addAll: () => notCalled(calls),
      hasConflicts: () => notCalled(calls),
      mergeContinue: () => notCalled(calls),
      syncFromDocs: () => notCalled(calls),
      syncToDocs: () => notCalled(calls),
      getHead: () => notCalled(calls),
      getCurrentBranch: () => notCalled(calls),
      createBranch: () => notCalled(calls),
      checkout: () => notCalled(calls),
      reset: () => notCalled(calls),
      deleteBranch: () => notCalled(calls),
      getParent: () => notCalled(calls),
      cherryPick: () => notCalled(calls),
      getChangedFiles: () => notCalled(calls),
      showFile: () => notCalled(calls),
      amend: () => notCalled(calls),
      logRange: () => notCalled(calls),
      branchExists: () => notCalled(calls),
      updateBranch: () => notCalled(calls),
      merge: () => notCalled(calls),
      getDeletedFiles: () => notCalled(calls),
      getFileContentAt: () => notCalled(calls)
    })
  )

export interface CommandHarnessRefs {
  readonly gitCalls: Ref.Ref<number>
  readonly stdout: Ref.Ref<string>
}

const CaptureTerminalLayer = (stdout: Ref.Ref<string>) =>
  Layer.succeed(
    Terminal.Terminal,
    Terminal.make({
      columns: Effect.succeed(80),
      rows: Effect.succeed(24),
      size: Effect.die("size should not be called"),
      readInput: Effect.die("readInput should not be called"),
      readLine: Effect.die("readLine should not be called"),
      display: (text) => Ref.update(stdout, (output) => output + text)
    })
  )

const AuthLayer = Layer.succeed(
  ConfluenceAuth,
  ConfluenceAuth.of({
    configure: () => Effect.void,
    isConfigured: () => Effect.succeed(true),
    login: () => Effect.void,
    logout: () => Effect.void,
    getAccessToken: () => Effect.succeed("access-token"),
    getCloudId: () => Effect.succeed("cloud-id"),
    getCurrentUser: () => Effect.succeed(null),
    getActiveProfile: () => Effect.succeed(null),
    listProfiles: () => Effect.succeed([]),
    switchProfile: () => Effect.succeed(null),
    removeProfile: () => Effect.succeed(null),
    isLoggedIn: () => Effect.succeed(true)
  })
)

const SyncEngineLayer = Layer.succeed(
  SyncEngine,
  SyncEngine.of({
    pull: () => Effect.die("SyncEngine should not be called"),
    push: () => Effect.die("SyncEngine should not be called"),
    status: () => Effect.die("SyncEngine should not be called")
  })
)

const MarkdownConverterLayer = Layer.succeed(
  MarkdownConverter,
  MarkdownConverter.of({
    adfToMarkdown: () => Effect.succeed("# Harness Page\n"),
    markdownToAdf: () => Effect.die("markdownToAdf should not be called")
  })
)

/**
 * Every `ConfluenceClient` member, dying with `reason`.
 *
 * Spread this and override only what a test actually exercises, so a stub keeps
 * a real guard for the members it does not care about. Centralised on purpose:
 * `test/**` is excluded from the package `tsconfig.json`, so `ConfluenceClient.of`
 * is never checked against the service shape and a member added to the service
 * but missed here fails at runtime with `client.x is not a function` instead of
 * the intended die. One list to update beats nine that drift.
 */
export const notCalledConfluenceClient = (reason = "ConfluenceClient should not be called") => ({
  getPage: () => Effect.die(reason),
  getChildren: () => Effect.die(reason),
  getAllChildren: () => Effect.die(reason),
  createPage: () => Effect.die(reason),
  updatePage: () => Effect.die(reason),
  deletePage: () => Effect.die(reason),
  getPageVersions: () => Effect.die(reason),
  getPageAttachments: () => Effect.die(reason),
  uploadAttachmentToPage: () => Effect.die(reason),
  getUser: () => Effect.die(reason),
  getSpaceId: () => Effect.die(reason),
  setEditorVersion: () => Effect.die(reason),
  getFolder: () => Effect.die(reason),
  getFolderChildren: () => Effect.die(reason),
  createFolder: () => Effect.die(reason),
  searchByCql: () => Effect.die(reason)
})

const DummyConfluenceClientLayer = Layer.succeed(
  ConfluenceClient,
  ConfluenceClient.of({
    ...notCalledConfluenceClient(),
    getPage: () => Effect.die("Use an injected fetch client layer in command tests")
  })
)

const ConfigLayer = ConfluenceConfigLayerFromValues({
  rootPageId: PageId("dummy"),
  baseUrl: "https://dummy.atlassian.net",
  docsPath: ".confluence/docs",
  excludePatterns: [],
  saveSource: false,
  trackedPaths: ["**/*.md"]
})

/** Every service the root command needs; the platform first, so the capturing Terminal replaces its own. */
export const CommandHarnessLayer = (refs: CommandHarnessRefs) =>
  Layer.mergeAll(
    NodeServices.layer,
    LocalFileSystemLayer.pipe(Layer.provide(NodeServices.layer)),
    AdfSchemaValidatorLayer,
    AuthLayer,
    GitShouldNotBeCalledLayer(refs.gitCalls),
    SyncEngineLayer,
    MarkdownConverterLayer,
    DummyConfluenceClientLayer,
    ConfigLayer,
    CaptureTerminalLayer(refs.stdout)
  )

export const runConfluenceCommand = (
  args: ReadonlyArray<string>,
  options: ConfluenceCommandOptions = {}
) => {
  const cli = Command.runWith(makeConfluenceCommand(options), { version: "0.0.0-test" })
  return cli(args).pipe(Effect.exit)
}
