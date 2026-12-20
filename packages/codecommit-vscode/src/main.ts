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
import { CodeCommitReviewClient } from "@knpkv/codecommit-core/ReviewClient.js"
import { Array, Cause, Effect, Exit, Layer, ManagedRuntime, Option, Predicate, Ref } from "effect"
import { homedir } from "node:os"
import * as nodePath from "node:path"
import * as vscode from "vscode"

import { AccountPickCancelledError, AccountPicker } from "./AccountPicker.js"
import {
  type ApprovalChange,
  ApprovalConsent,
  ApprovalDeclinedError,
  type ApprovalPrompt,
  changeApproval,
  NotAReviewCheckoutError
} from "./Approval.js"
import { clearsArrival, COMPARE_TIMEOUT, PENDING_ARRIVAL_KEY, startReview, startsReview } from "./Arrival.js"
import { loadCandidates } from "./Candidates.js"
import { type ChangedFileEntry, DiffSide, type DiffSide as DiffSideType, loadChangedFiles } from "./ChangedFiles.js"
import { type BlobRequest, encodeBlobRequest, readBlobDocument, repositoryPath } from "./DiffDocument.js"
import { editorCall } from "./EditorCall.js"
import { failureMessage, failureSeverity, type ReviewFailure } from "./FailureMessage.js"
import {
  GITLENS_COMPARE_COMMAND,
  GITLENS_EXTENSION_ID,
  GitLensCompareResult,
  GitLensHost,
  openGitLensCompare
} from "./GitLensCompare.js"
import { OpenConsent, OpenDeclinedError, openPrompt, type OpenTarget } from "./OpenConsent.js"
import { openPullRequest } from "./OpenPullRequest.js"
import * as ReviewCheckout from "./ReviewCheckout.js"
import { readReviewMetadata, type ReviewMetadata } from "./ReviewMetadata.js"
import { pinAfterListing } from "./ShownHead.js"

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
  editorCall("showQuickPick", () =>
    vscode.window.showQuickPick(
      matches.map((match) => ({
        label: match.account.profile,
        description: match.account.region,
        detail: match.pullRequest.title,
        match
      })),
      { title: "Several accounts hold this pull request", placeHolder: "Pick the account to review with" }
    )).pipe(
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
  const reviewClient = CodeCommitReviewClient.live.pipe(
    Layer.provide(readClient),
    Layer.provide(NodeHttpClient.layerFetch),
    Layer.provide(AwsClientConfig.Default)
  )
  const config = ConfigServiceLive.pipe(Layer.provide(EventsHub.Default))
  const picker = Layer.succeed(AccountPicker, AccountPicker.of({ pick: quickPickAccounts }))
  const consent = Layer.succeed(OpenConsent, OpenConsent.of({ confirm: confirmOpen }))
  const approvalConsent = Layer.succeed(ApprovalConsent, ApprovalConsent.of({ confirm: confirmApproval }))
  const gitLens = Layer.succeed(
    GitLensHost,
    GitLensHost.of({
      installed: Effect.sync(() => vscode.extensions.getExtension(GITLENS_EXTENSION_ID) !== undefined),
      compare: (args) =>
        editorCall(GITLENS_COMPARE_COMMAND, () => vscode.commands.executeCommand(GITLENS_COMPARE_COMMAND, args))
    })
  )
  return ManagedRuntime.make(
    Layer.mergeAll(readClient, reviewClient, config, ReviewCheckout.layer, picker, consent, approvalConsent, gitLens)
      .pipe(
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
  Effect.map(
    encodeBlobRequest(request),
    (query) => vscode.Uri.from({ scheme: BLOB_SCHEME, path: `/${request.path}`, query })
  )

// Every side's path is checked before use: CodeCommit's paths are provider data, and a working-tree
// path is joined to the checkout.
const sideUri = ({ row, side }: { readonly row: ChangedFileRow; readonly side: DiffSideType }) =>
  DiffSide.$match(side, {
    Absent: () => blobUri({ side: "absent", path: row.entry.path }),
    AtBase: ({ path }) => blobUri({ side: "base", path }),
    AtSource: ({ path }) => blobUri({ side: "source", path }),
    WorkingTree: ({ path }) =>
      Effect.map(repositoryPath(path), (inside) => vscode.Uri.file(nodePath.join(row.checkoutPath, inside)))
  })

/** The folder open in this window: the review checkout, when the window holds one. */
const openFolderPath = () =>
  Option.map(Option.fromNullishOr(vscode.workspace.workspaceFolders?.[0]), (f) => f.uri.fsPath)

const confirmOpen = (target: OpenTarget) => {
  const prompt = openPrompt(target)
  return editorCall(
    "showWarningMessage",
    () => vscode.window.showWarningMessage(prompt.message, { modal: true, detail: prompt.detail }, prompt.action)
  ).pipe(
    Effect.flatMap((answer) =>
      answer === prompt.action
        ? Effect.void
        : Effect.fail(
          new OpenDeclinedError({ repositoryName: target.repositoryName, pullRequestId: target.pullRequestId })
        )
    )
  )
}

const confirmApproval = ({ change, metadata }: ApprovalPrompt) => {
  const action = change === "approve" ? "Approve" : "Revoke approval"
  return editorCall("showWarningMessage", () =>
    vscode.window.showWarningMessage(
      `${action}: ${metadata.repositoryName} PR ${metadata.pullRequestId}?`,
      {
        modal: true,
        detail: `"${metadata.title}"\n\nAt the reviewed head ${
          metadata.sourceCommit.slice(0, 12)
        }, as profile ${metadata.profile} (account ${metadata.accountId}, ${metadata.region}). Refused if the PR was updated since.`
      },
      action
    )).pipe(
      Effect.flatMap((answer) =>
        answer === action
          ? Effect.void
          : Effect.fail(new ApprovalDeclinedError({ change, pullRequestId: metadata.pullRequestId }))
      )
    )
}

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
            log.info(Option.match(opened.originHead, {
              onNone: () => "origin/HEAD unchanged: the destination is no branch of the clone, or git could not set it",
              onSome: (branch) => `origin/HEAD -> origin/${branch}`
            }))
            yield* editorCall("close entry tabs", closeOpeningTabs)
            yield* editorCall(
              "record arrival",
              () => context.globalState.update(PENDING_ARRIVAL_KEY, opened.checkoutPath)
            )
            yield* editorCall("vscode.openFolder", () =>
              vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(opened.checkoutPath), {
                forceReuseWindow: true
              }))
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

  /** The head the reviewer was shown and approval is pinned to; it moves only as `pinAfterListing` allows. */
  const shownCommit = Ref.makeUnsafe(Option.none<string>())
  /** Set by an approval refused for a moved head: the next listing moves the pin to the new head. */
  const headAcknowledged = Ref.makeUnsafe(false)
  /** The held head last warned about, so a re-render does not repeat the warning. */
  const warnedHead = Ref.makeUnsafe(Option.none<string>())

  /** The changed-files rows of a review checkout; none when the folder is not one. */
  const loadRows = (checkoutPath: string) =>
    Effect.gen(function*() {
      const maybeMetadata = yield* readReviewMetadata(checkoutPath)
      if (Option.isNone(maybeMetadata)) return []
      const metadata = maybeMetadata.value
      const entries = yield* loadChangedFiles(metadata)
      const pinned = yield* Ref.get(shownCommit)
      const acknowledged = yield* Ref.getAndSet(headAcknowledged, false)
      const pin = pinAfterListing({ pinned, listed: metadata.sourceCommit, acknowledged })
      if (pin._tag === "Pinned") {
        yield* Ref.set(shownCommit, Option.some(pin.head))
        return entries.map((entry): ChangedFileRow => ({ checkoutPath, metadata, entry }))
      }
      const warned = yield* Ref.getAndSet(warnedHead, Option.some(pin.listed))
      if (!Option.exists(warned, (head) => head === pin.listed)) {
        void vscode.window.showWarningMessage(
          `PR ${metadata.pullRequestId} moved to ${pin.listed.slice(0, 12)} after you reviewed ${
            pin.pinned.slice(0, 12)
          }. The list shows the new head; approve stays pinned to the reviewed one until you review again.`
        )
      }
      return entries.map((entry): ChangedFileRow => ({ checkoutPath, metadata, entry }))
    })

  const treeChanged = new vscode.EventEmitter<void>()
  const blobChanged = new vscode.EventEmitter<vscode.Uri>()

  /**
   * Another open of the same PR rewrites the review record when it moves the checkout to a newer head:
   * relist the changed files and re-read open blob diffs. Approval stays pinned to the head the reviewer
   * saw until an approve is refused for the moved head.
   */
  const reviewRecordChanged = () => {
    treeChanged.fire()
    for (const document of vscode.workspace.textDocuments) {
      if (document.uri.scheme === BLOB_SCHEME) blobChanged.fire(document.uri)
    }
  }
  const recordWatcher = Option.match(Option.fromNullishOr(vscode.workspace.workspaceFolders?.[0]), {
    onNone: () => vscode.Disposable.from(),
    onSome: (folder) => {
      const watcher = vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(folder, ".git/codecommit-review.json")
      )
      return vscode.Disposable.from(
        watcher,
        watcher.onDidChange(reviewRecordChanged),
        watcher.onDidCreate(reviewRecordChanged),
        watcher.onDidDelete(reviewRecordChanged)
      )
    }
  })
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
      return run(loadRows(maybeFolder.value), [])
    }
  }

  const showDiff = Effect.fnUntraced(function*(row: ChangedFileRow) {
    const left = yield* sideUri({ row, side: row.entry.left })
    const right = yield* sideUri({ row, side: row.entry.right })
    yield* editorCall(
      "vscode.diff",
      () =>
        vscode.commands.executeCommand(
          "vscode.diff",
          left,
          right,
          `${row.entry.path} (PR ${row.metadata.pullRequestId})`
        )
    )
  })

  const openChangedFile = (row: ChangedFileRow) => run(showDiff(row), undefined)

  const compareInGitLens = (review: { readonly checkoutPath: string; readonly metadata: ReviewMetadata }) =>
    Effect.flatMap(
      openGitLensCompare(review),
      (compared) =>
        Effect.sync(() =>
          log.info(GitLensCompareResult.$match(compared, {
            Opened: ({ args }) => `GitLens compare: ${args.ref2.slice(0, 12)}..${args.ref1.slice(0, 12)}`,
            NotInstalled: () => "GitLens not installed: no compare view",
            CommitMissing: ({ commit }) => `GitLens compare skipped: ${commit.slice(0, 12)} is not in the clone`
          }))
        )
    )

  const approval = (change: ApprovalChange) => () =>
    run(
      Effect.gen(function*() {
        const maybeFolder = openFolderPath()
        const maybeShown = yield* Ref.get(shownCommit)
        if (Option.isNone(maybeFolder) || Option.isNone(maybeShown)) {
          return yield* new NotAReviewCheckoutError({ path: Option.getOrElse(maybeFolder, () => "") })
        }
        const summary = yield* changeApproval({
          checkoutPath: maybeFolder.value,
          change,
          shownCommit: maybeShown.value
        }).pipe(Effect.tapError((error) =>
          error._tag === "ReviewedHeadChangedError"
            ? Ref.set(headAcknowledged, true).pipe(Effect.andThen(Effect.sync(() => treeChanged.fire())))
            : Effect.void
        ))
        log.info(summary)
        void vscode.window.showInformationMessage(summary)
      }),
      undefined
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
    blobChanged,
    recordWatcher,
    { dispose: () => void runtime.dispose() },
    vscode.workspace.registerFileSystemProvider(OPEN_SCHEME, entryProvider, { isReadonly: true }),
    vscode.workspace.registerTextDocumentContentProvider(BLOB_SCHEME, {
      onDidChange: blobChanged.event,
      provideTextDocumentContent: (uri) =>
        Option.match(openFolderPath(), {
          onNone: () => "",
          onSome: (checkoutPath) => run(readBlobDocument({ checkoutPath, query: uri.query }), "")
        })
    }),
    vscode.window.registerTreeDataProvider(CHANGED_FILES_VIEW, treeProvider),
    vscode.commands.registerCommand("codecommit.openPullRequestFromUrl", promptForUrl),
    vscode.commands.registerCommand("codecommit.openChangedFile", openChangedFile),
    vscode.commands.registerCommand("codecommit.approvePullRequest", approval("approve")),
    vscode.commands.registerCommand("codecommit.revokeApproval", approval("revoke-approval"))
  )

  // A window reopened on a review checkout shows Source Control with this view collapsed: bring it up.
  // When the review starts (see `startsReview`) also open the first changed file's diff and the GitLens
  // compare, so the review starts on a diff rather than an empty editor or a tab restored from before.
  const hasRestoredTabs = vscode.window.tabGroups.all.some((group) => group.tabs.length > 0)
  const pendingArrival: unknown = context.globalState.get(PENDING_ARRIVAL_KEY)
  void run(
    Effect.gen(function*() {
      const maybeFolder = openFolderPath()
      if (Option.isNone(maybeFolder)) return
      const maybeMetadata = yield* readReviewMetadata(maybeFolder.value)
      if (Option.isNone(maybeMetadata)) return
      const focusChangedFiles = editorCall(
        "focus changed files",
        () => vscode.commands.executeCommand(`${CHANGED_FILES_VIEW}.focus`)
      ).pipe(Effect.tap(() => Effect.sync(() => log.info("Focused Changed files"))))
      if (clearsArrival({ checkoutPath: maybeFolder.value, pendingArrival })) {
        yield* editorCall("clear arrival", () => context.globalState.update(PENDING_ARRIVAL_KEY, undefined)).pipe(
          Effect.catch(report)
        )
      }
      if (!startsReview({ checkoutPath: maybeFolder.value, pendingArrival, hasRestoredTabs })) {
        return yield* focusChangedFiles
      }
      // Each step reports its own failure: a failed comparison still opens the diff, and either
      // failing still focuses Changed files.
      const review = { checkoutPath: maybeFolder.value, metadata: maybeMetadata.value }
      yield* startReview({
        compare: compareInGitLens(review).pipe(Effect.catch(report)),
        compareTimedOut: Effect.sync(() =>
          log.warn(`GitLens compare did not finish within ${COMPARE_TIMEOUT}; opening the diff anyway`)
        ),
        showFirstDiff: loadRows(maybeFolder.value).pipe(
          Effect.flatMap((rows) => Option.match(Array.head(rows), { onNone: () => Effect.void, onSome: showDiff })),
          Effect.catch(report)
        ),
        focusChangedFiles: focusChangedFiles.pipe(Effect.catch(report))
      })
    }),
    undefined
  )
}

/** Called by the editor when the extension stops; the runtime is disposed through the subscriptions. */
export const deactivate = (): void => undefined
