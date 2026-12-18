/**
 * The extension's entry: binds the Effect services to the editor and registers what the manifest
 * contributes. This file is the only place that touches the host process or the `vscode` API; the
 * flows it calls are plain Effect programs tested without either.
 *
 * Opening a pull request: the browser opens code-server with
 * `payload=[["openFile","codecommit-pr:/open?url=<console url>"]]`. Reading that file answers
 * "Opening PR…" and starts {@link openPullRequest}; when the checkout is ready the window reopens on
 * it, and `workspaceContains:.git/codecommit-review.json` activates the changed-files view there.
 */
import { NodeHttpClient, NodeServices } from "@effect/platform-node"
import * as AwsClientConfig from "@knpkv/codecommit-core/AwsClientConfig.js"
import { EventsHub } from "@knpkv/codecommit-core/CacheService/EventsHub.js"
import * as ChildEnv from "@knpkv/codecommit-core/ChildEnv.js"
import { ConfigServiceLive } from "@knpkv/codecommit-core/ConfigService.js"
import { CodeCommitReadClient, type PullRequestAccountMatch } from "@knpkv/codecommit-core/ReadClient.js"
import type { Array } from "effect"
import { Cause, Effect, Exit, Layer, ManagedRuntime, Option, Predicate } from "effect"
import { homedir } from "node:os"
import * as nodePath from "node:path"
import * as vscode from "vscode"

import { AccountPickCancelledError, AccountPicker } from "./AccountPicker.js"
import { loadCandidates } from "./Candidates.js"
import { type ChangedFileEntry, DiffSide, type DiffSide as DiffSideType, loadChangedFiles } from "./ChangedFiles.js"
import { type BlobRequest, encodeBlobRequest, readBlobDocument } from "./DiffDocument.js"
import { failureMessage, failureSeverity, type ReviewFailure } from "./FailureMessage.js"
import { OpenConsent, OpenDeclinedError, type OpenTarget } from "./OpenConsent.js"
import { openPullRequest } from "./OpenPullRequest.js"
import * as ReviewCheckout from "./ReviewCheckout.js"
import { readReviewMetadata, type ReviewMetadata } from "./ReviewMetadata.js"

const OPEN_SCHEME = "codecommit-pr"
const BLOB_SCHEME = "codecommit-pr-blob"
const OPENING_TEXT = new TextEncoder().encode("Opening PR…\n")
const CHANGED_FILES_VIEW = "codecommit.changedFiles"

/** One row of the changed-files view, with the checkout its paths are relative to. */
interface ChangedFileRow {
  readonly checkoutPath: string
  readonly metadata: ReviewMetadata
  readonly entry: ChangedFileEntry
}

const quickPickAccounts = (matches: Array.NonEmptyReadonlyArray<PullRequestAccountMatch>) =>
  Effect.promise(() =>
    Promise.resolve(vscode.window.showQuickPick(
      matches.map((match) => ({
        label: match.account.profile,
        description: match.account.region,
        detail: match.pullRequest.title,
        match
      })),
      { title: "Several accounts hold this pull request", placeHolder: "Pick the account to review with" }
    ))
  ).pipe(
    Effect.flatMap((picked) =>
      Option.match(Option.fromNullishOr(picked), {
        onNone: () => Effect.fail(new AccountPickCancelledError({ candidates: matches.length })),
        onSome: (item) => Effect.succeed(item.match)
      })
    )
  )

const makeRuntime = () => {
  const hostEnvironment = ChildEnv.layerHostEnvironment(process.env)
  const readClient = CodeCommitReadClient.live.pipe(
    Layer.provide(NodeHttpClient.layerFetch),
    Layer.provide(AwsClientConfig.Default)
  )
  const config = ConfigServiceLive.pipe(Layer.provide(EventsHub.Default))
  const picker = Layer.succeed(AccountPicker, AccountPicker.of({ pick: quickPickAccounts }))
  const consent = Layer.succeed(OpenConsent, OpenConsent.of({ confirm: confirmOpen }))
  return ManagedRuntime.make(
    Layer.mergeAll(readClient, config, ReviewCheckout.layer, picker, consent).pipe(
      Layer.provide(hostEnvironment),
      Layer.provideMerge(NodeServices.layer)
    )
  )
}

/** A tab showing the `codecommit-pr:` entry file; tab inputs are untyped, so read them structurally. */
const isOpeningTab = (tab: vscode.Tab): boolean =>
  Predicate.hasProperty(tab.input, "uri") &&
  Predicate.hasProperty(tab.input.uri, "scheme") &&
  tab.input.uri.scheme === OPEN_SCHEME

const closeOpeningTabs = () =>
  vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((group) => group.tabs.filter(isOpeningTab)))

const blobUri = (request: BlobRequest) =>
  vscode.Uri.from({ scheme: BLOB_SCHEME, path: `/${request.path}`, query: encodeBlobRequest(request) })

const sideUri = ({ row, side }: { readonly row: ChangedFileRow; readonly side: DiffSideType }) =>
  DiffSide.$match(side, {
    Absent: () => blobUri({ side: "absent", path: row.entry.path }),
    AtBase: ({ path }) => blobUri({ side: "base", path }),
    WorkingTree: ({ path }) => vscode.Uri.file(nodePath.join(row.checkoutPath, path))
  })

/** The folder open in this window: the review checkout, when the window holds one. */
const openFolderPath = () =>
  Option.map(Option.fromNullishOr(vscode.workspace.workspaceFolders?.[0]), (f) => f.uri.fsPath)

const OPEN_ACTION = "Clone and open"

const confirmOpen = (target: OpenTarget) =>
  Effect.promise(() =>
    Promise.resolve(vscode.window.showWarningMessage(
      `Open ${target.repositoryName} PR ${target.pullRequestId}?`,
      {
        modal: true,
        detail:
          `"${target.title}"\n\nClones the repository with profile ${target.profile} (account ${target.accountId}, ${target.region}) and reopens this window on the clone.`
      },
      OPEN_ACTION
    ))
  ).pipe(
    Effect.flatMap((answer) =>
      answer === OPEN_ACTION
        ? Effect.void
        : Effect.fail(
          new OpenDeclinedError({ repositoryName: target.repositoryName, pullRequestId: target.pullRequestId })
        )
    )
  )

/** Called by the editor when the extension starts. */
export const activate = (context: vscode.ExtensionContext): void => {
  const runtime = makeRuntime()
  const log = vscode.window.createOutputChannel("CodeCommit", { log: true })
  const reviewRoot = nodePath.join(homedir(), ".codecommit", "review")

  const report = (error: ReviewFailure) =>
    Effect.sync(() => {
      const text = failureMessage(error)
      log.warn(text)
      if (failureSeverity(error) === "error") void vscode.window.showErrorMessage(text)
    })

  /** Runs a flow; a typed failure is reported and replaced by `fallback`, a defect is logged. */
  const run = <A>(
    effect: Effect.Effect<A, ReviewFailure, ManagedRuntime.ManagedRuntime.Services<typeof runtime>>,
    fallback: A
  ) =>
    runtime.runPromiseExit(effect.pipe(Effect.catch((error) => Effect.as(report(error), fallback)))).then(
      Exit.match({
        onSuccess: (value) => value,
        onFailure: (cause) => {
          log.error(`Unexpected failure: ${Cause.pretty(cause)}`)
          return fallback
        }
      })
    )

  const openFromUrl = (url: string) =>
    vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: "Opening PR…" },
      () =>
        run(
          Effect.gen(function*() {
            const candidates = yield* loadCandidates()
            const opened = yield* openPullRequest({ url, candidates, reviewRoot })
            yield* Effect.forEach(
              opened.unreachable,
              (unreachable) => Effect.sync(() => log.warn(`Could not ask profile ${unreachable.account.profile}`))
            )
            log.info(`${opened.cloned ? "Cloned" : "Reused"} ${opened.checkoutPath}`)
            yield* Effect.promise(closeOpeningTabs)
            yield* Effect.promise(() =>
              vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(opened.checkoutPath), {
                forceReuseWindow: true
              })
            )
          }),
          undefined
        )
    )

  // The editor reads the entry file more than once (stat, read, restore); one open per URL at a time.
  const opening = new Set<string>()
  const startOpen = (url: string) => {
    if (opening.has(url)) return
    opening.add(url)
    void Promise.resolve(openFromUrl(url)).finally(() => opening.delete(url))
  }

  const entryUrl = (uri: vscode.Uri) => Option.fromNullishOr(new URLSearchParams(uri.query).get("url"))

  const changeEmitter = new vscode.EventEmitter<Array<vscode.FileChangeEvent>>()
  const readOnly = () => vscode.FileSystemError.NoPermissions("CodeCommit PR entries are read-only")
  const entryProvider: vscode.FileSystemProvider = {
    onDidChangeFile: changeEmitter.event,
    watch: () => new vscode.Disposable(() => undefined),
    stat: () => ({ type: vscode.FileType.File, ctime: 0, mtime: 0, size: OPENING_TEXT.byteLength }),
    readDirectory: () => [],
    readFile: (uri) => {
      const url = entryUrl(uri)
      if (Option.isSome(url)) startOpen(url.value)
      return OPENING_TEXT
    },
    createDirectory: () => {
      throw readOnly()
    },
    writeFile: () => {
      throw readOnly()
    },
    delete: () => {
      throw readOnly()
    },
    rename: () => {
      throw readOnly()
    }
  }

  const treeChanged = new vscode.EventEmitter<void>()
  const treeProvider: vscode.TreeDataProvider<ChangedFileRow> = {
    onDidChangeTreeData: treeChanged.event,
    getTreeItem: (row) => {
      const item = new vscode.TreeItem(nodePath.basename(row.entry.path))
      item.description = `${nodePath.dirname(row.entry.path)} · ${row.entry.status}`
      item.resourceUri = vscode.Uri.file(nodePath.join(row.checkoutPath, row.entry.path))
      item.command = { command: "codecommit.openChangedFile", title: "Open diff", arguments: [row] }
      return item
    },
    getChildren: (row) => {
      const maybeFolder = openFolderPath()
      if (row !== undefined || Option.isNone(maybeFolder)) return []
      const checkoutPath = maybeFolder.value
      return run(
        Effect.gen(function*() {
          const maybeMetadata = yield* readReviewMetadata(checkoutPath)
          if (Option.isNone(maybeMetadata)) return []
          const metadata = maybeMetadata.value
          const entries = yield* loadChangedFiles(metadata)
          return entries.map((entry) => ({ checkoutPath, metadata, entry }))
        }),
        []
      )
    }
  }

  const openChangedFile = (row: ChangedFileRow) =>
    vscode.commands.executeCommand(
      "vscode.diff",
      sideUri({ row, side: row.entry.left }),
      sideUri({ row, side: row.entry.right }),
      `${row.entry.path} (PR ${row.metadata.pullRequestId})`
    )

  const promptForUrl = () =>
    vscode.window.showInputBox({
      title: "Open CodeCommit PR",
      prompt: "Paste the pull request URL from the AWS console"
    })
      .then((url) => {
        if (url !== undefined) startOpen(url)
      })

  context.subscriptions.push(
    log,
    changeEmitter,
    treeChanged,
    { dispose: () => void runtime.dispose() },
    vscode.workspace.registerFileSystemProvider(OPEN_SCHEME, entryProvider, { isReadonly: true }),
    vscode.workspace.registerTextDocumentContentProvider(BLOB_SCHEME, {
      provideTextDocumentContent: (uri) =>
        Option.match(openFolderPath(), {
          onNone: () => "",
          onSome: (checkoutPath) => run(readBlobDocument({ checkoutPath, query: uri.query }), "")
        })
    }),
    vscode.window.registerTreeDataProvider(CHANGED_FILES_VIEW, treeProvider),
    vscode.commands.registerCommand("codecommit.openPullRequestFromUrl", promptForUrl),
    vscode.commands.registerCommand("codecommit.openChangedFile", openChangedFile)
  )

  // A window reopened on a review checkout shows Source Control with this view collapsed: bring it up.
  void run(
    Effect.gen(function*() {
      const maybeFolder = openFolderPath()
      if (Option.isNone(maybeFolder)) return
      const maybeMetadata = yield* readReviewMetadata(maybeFolder.value)
      if (Option.isNone(maybeMetadata)) return
      yield* Effect.promise(() => vscode.commands.executeCommand(`${CHANGED_FILES_VIEW}.focus`))
    }),
    undefined
  )
}

/** Called by the editor when the extension stops; the runtime is disposed through the subscriptions. */
export const deactivate = (): void => undefined
