import { CacheService, Domain, ReadClient, ReviewClient } from "@knpkv/codecommit-core"
import { Crypto, Effect, Stream } from "effect"
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner"
import {
  relayFindingCanonicalIdentity,
  relayFindingCanPublishAutomatically,
  relayFindingCommentContent,
  relayFindingFileIndex,
  relayFindingPublicationOptions,
  type RelayReviewConversationTurn,
  type RelayReviewFinding,
  type RelayReviewKind,
  type RelayReviewResult,
  runRelayReview,
  runRelayReviewConversation,
  runRelayReviewVerification
} from "../../RelayReview.js"
import type { RelayReviewSkillId } from "../../ReviewSkills.js"
import { WorktreeError, type WorktreePlan, WorktreeService } from "../../WorktreeService.js"
import { openConsoleAfterClipboard, type OpenConsoleInput } from "../console-launch.js"
import {
  actionOutcome,
  changedFilePath,
  fileDiffIdentity,
  mergeFailureWorkspaceRefreshReason,
  pullRequestWorkspaceIdentity,
  WorkspaceRefreshActionError
} from "../details-model.js"
import { type OpenEditorInput, openLocalEditor } from "../editor-launch.js"
import {
  type FileDiffOutcome,
  type FileDiffRequest,
  loadFileDiff,
  loadLocalGitBlob,
  preloadLocalFileDiffs,
  validateChangedFileLine
} from "../file-diff.js"
import {
  loadPullRequestRevision,
  loadPullRequestWorkspace,
  type PullRequestRevisionCheck,
  type PullRequestWorkspace
} from "../workspace.js"
import { copyToClipboard } from "./actions.js"
import { runtimeAtom } from "./runtime.js"

export type { PullRequestWorkspace } from "../workspace.js"

export interface RelayReviewActionInput {
  readonly kind: RelayReviewKind
  readonly plan: WorktreePlan
  readonly requestId: string
  readonly revision: ReadClient.CodeCommitPullRequestRevision
  readonly skills: ReadonlyArray<RelayReviewSkillId>
}

export interface RelayReviewConversationActionInput extends RelayReviewActionInput {
  readonly currentReview: RelayReviewResult
  readonly findingId: string
  readonly message: string
  readonly turns: ReadonlyArray<RelayReviewConversationTurn>
}

export interface VerifyRelayFindingActionInput {
  readonly currentReview: RelayReviewResult
  readonly findingId: string
  readonly kind: RelayReviewKind
  readonly previousRevision: ReadClient.CodeCommitPullRequestRevision
  readonly pr: Domain.PullRequest
  readonly requestId: string
  readonly skills: ReadonlyArray<RelayReviewSkillId>
  readonly turns: ReadonlyArray<RelayReviewConversationTurn>
}

export interface WorktreeActionInput {
  readonly plan: WorktreePlan
  readonly requestId: string
}

export interface PostRelayFindingInput {
  readonly files: ReadonlyArray<ReadClient.CodeCommitChangedFile>
  readonly finding: RelayReviewFinding
  readonly findingIndex: number
  readonly pr: Domain.PullRequest
  readonly requestId: string
  readonly revision: ReadClient.CodeCommitPullRequestRevision
}

export interface MergePullRequestInput {
  readonly pr: Domain.PullRequest
  readonly requestId: string
  readonly revision: ReadClient.CodeCommitPullRequestRevision
  readonly strategy: ReviewClient.CodeCommitMergeStrategy
}

export const loadPullRequestWorkspaceAtom = runtimeAtom.fn((pr: Domain.PullRequest) =>
  loadPullRequestWorkspace(pr).pipe(Effect.withSpan("loadPullRequestWorkspaceAtom", { attributes: { prId: pr.id } }))
)

export const refreshPullRequestWorkspaceAtom = runtimeAtom.fn(
  (input: { readonly check: PullRequestRevisionCheck; readonly pr: Domain.PullRequest }) =>
    loadPullRequestWorkspace(input.pr).pipe(
      Effect.map((workspace) => ({ check: input.check, workspace })),
      Effect.withSpan("refreshPullRequestWorkspaceAtom", { attributes: { prId: input.pr.id } })
    )
)

export const loadPullRequestRevisionAtom = runtimeAtom.fn(
  (input: { readonly baseline: ReadClient.CodeCommitPullRequestRevision; readonly pr: Domain.PullRequest }) =>
    loadPullRequestRevision(input.pr).pipe(
      Effect.map((observation): PullRequestRevisionCheck => ({ ...observation, baseline: input.baseline })),
      Effect.withSpan("loadPullRequestRevisionAtom", { attributes: { prId: input.pr.id } })
    )
)

export const loadFileDiffAtom = runtimeAtom.fn((request: FileDiffRequest) =>
  Effect.gen(function*() {
    const client = yield* ReadClient.CodeCommitReadClient
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const identity = fileDiffIdentity(request.identity, request.revision, request.file)
    return yield* loadFileDiff(
      {
        getBlob: client.getBlob,
        getLocalBlob: (localRequest) => loadLocalGitBlob(spawner, localRequest)
      },
      request
    ).pipe(
      Effect.match({
        onFailure: (): FileDiffOutcome => ({ _tag: "failure", identity }),
        onSuccess: (value): FileDiffOutcome => ({ _tag: "success", identity, value })
      })
    )
  }).pipe(Effect.withSpan("loadFileDiffAtom", { attributes: { path: changedFilePath(request.file) } }))
)

export const openEditorAtom = runtimeAtom.fn((input: OpenEditorInput) =>
  actionOutcome(input.requestId, openLocalEditor(input)).pipe(
    Effect.withSpan("openEditor", { attributes: { editor: input.editor, path: input.filePath } })
  )
)

/**
 * Opens the reviewed file in the CodeCommit console through `assume`.
 *
 * The link is copied first, best-effort, so the destination survives a missing
 * `assume`: the prerequisite dialog renders the link itself, because a host
 * without a clipboard tool reports that failure separately and the launch still
 * has to proceed.
 */
export const openConsoleAtom = runtimeAtom.fn((input: OpenConsoleInput) =>
  actionOutcome(
    input.requestId,
    openConsoleAfterClipboard(copyToClipboard(input.link), input)
  ).pipe(
    Effect.withSpan("openConsole", { attributes: { profile: input.profile } })
  )
)

export const preflightWorktreeAtom = runtimeAtom.fn(
  (input: {
    readonly pr: Domain.PullRequest
    readonly requestId: string
    readonly revision: ReadClient.CodeCommitPullRequestRevision
  }) =>
    Effect.gen(function*() {
      const service = yield* WorktreeService
      return yield* actionOutcome(
        input.requestId,
        service.preflight({
          account: input.pr.account,
          destinationCommit: input.revision.destinationCommit,
          destinationReference: input.pr.destinationBranch,
          pullRequestId: input.pr.id,
          repositoryName: input.pr.repositoryName,
          sourceCommit: input.revision.sourceCommit,
          sourceReference: input.pr.sourceBranch
        })
      )
    }).pipe(Effect.withSpan("preflightWorktree", { attributes: { prId: input.pr.id } }))
)

export const checkoutWorktreeAtom = runtimeAtom.fn((input: WorktreeActionInput) =>
  Effect.gen(function*() {
    const service = yield* WorktreeService
    return yield* actionOutcome(input.requestId, service.checkout(input.plan))
  }).pipe(Effect.withSpan("checkoutWorktree", { attributes: { prId: input.plan.pullRequestId } }))
)

export const runRelayReviewAtom = runtimeAtom.fn((input: RelayReviewActionInput) =>
  Effect.gen(function*() {
    const service = yield* WorktreeService
    return yield* actionOutcome(
      input.requestId,
      Effect.gen(function*() {
        const worktree = yield* service.checkout(input.plan)
        const summary = yield* runRelayReview({
          baseCommit: input.revision.destinationCommit,
          headCommit: input.revision.sourceCommit,
          kind: input.kind,
          pullRequestId: input.revision.pullRequestId,
          repositoryName: input.revision.repositoryName,
          skills: input.skills,
          worktreePath: worktree.path
        })
        return { kind: input.kind, summary, worktree }
      })
    )
  }).pipe(Effect.withSpan("runRelayReview", { attributes: { kind: input.kind } }))
)

export const continueRelayReviewAtom = runtimeAtom.fn((input: RelayReviewConversationActionInput) =>
  Effect.gen(function*() {
    const service = yield* WorktreeService
    return yield* actionOutcome(
      input.requestId,
      Effect.gen(function*() {
        const worktree = yield* service.checkout(input.plan)
        const response = yield* runRelayReviewConversation({
          baseCommit: input.revision.destinationCommit,
          currentReview: input.currentReview,
          headCommit: input.revision.sourceCommit,
          kind: input.kind,
          message: input.message,
          pullRequestId: input.revision.pullRequestId,
          repositoryName: input.revision.repositoryName,
          selectedFindingId: input.findingId,
          skills: input.skills,
          turns: input.turns,
          worktreePath: worktree.path
        })
        return { findingId: input.findingId, response, worktree }
      })
    )
  }).pipe(Effect.withSpan("continueRelayReview", { attributes: { findingId: input.findingId } }))
)

/** Refreshes the provider head and verifies one finding against a new exact local checkout. */
export const verifyRelayFindingAtom = runtimeAtom.fn((input: VerifyRelayFindingActionInput) =>
  Effect.gen(function*() {
    const client = yield* ReadClient.CodeCommitReadClient
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const service = yield* WorktreeService
    return yield* actionOutcome(
      input.requestId,
      Effect.gen(function*() {
        const account = { profile: input.pr.account.profile, region: input.pr.account.region }
        const revision = yield* client
          .getPullRequest({
            account,
            pullRequestId: input.pr.id
          })
          .pipe(
            Effect.mapError(
              (cause) =>
                new WorktreeError({
                  operation: "verify-finding-revision",
                  message: "Unable to refresh the pull request's latest revision",
                  cause
                })
            )
          )
        const plan = yield* service.preflight({
          account: input.pr.account,
          destinationCommit: revision.destinationCommit,
          destinationReference: input.pr.destinationBranch,
          pullRequestId: input.pr.id,
          repositoryName: input.pr.repositoryName,
          sourceCommit: revision.sourceCommit,
          sourceReference: input.pr.sourceBranch
        })
        const worktree = yield* service.checkout(plan)
        const files = yield* client
          .streamChangedFiles({
            account,
            repositoryName: revision.repositoryName,
            beforeCommitSpecifier: revision.destinationCommit,
            afterCommitSpecifier: revision.sourceCommit
          })
          .pipe(
            Stream.runCollect,
            Effect.mapError(
              (cause) =>
                new WorktreeError({
                  operation: "verify-finding-files",
                  message: "Unable to load the latest changed files for verification",
                  cause
                })
            )
          )
        const response = yield* runRelayReviewVerification({
          baseCommit: revision.destinationCommit,
          currentReview: input.currentReview,
          headCommit: revision.sourceCommit,
          kind: input.kind,
          previousBaseCommit: input.previousRevision.destinationCommit,
          previousHeadCommit: input.previousRevision.sourceCommit,
          pullRequestId: revision.pullRequestId,
          repositoryName: revision.repositoryName,
          selectedFindingId: input.findingId,
          skills: input.skills,
          turns: input.turns,
          worktreePath: worktree.path
        })
        const fileArray = Array.from(files)
        const identity = pullRequestWorkspaceIdentity(input.pr)
        const fileDiffs = yield* preloadLocalFileDiffs(
          {
            getBlob: client.getBlob,
            getLocalBlob: (request) => loadLocalGitBlob(spawner, request)
          },
          {
            account: input.pr.account,
            files: fileArray,
            identity,
            localWorktreePath: worktree.path,
            repositoryName: revision.repositoryName,
            revision
          }
        )
        const workspace: PullRequestWorkspace = {
          fileDiffs,
          identity,
          revision,
          files: fileArray,
          localDiff: { _tag: "ready", plan, worktree }
        }
        return { findingId: input.findingId, plan, response, workspace }
      })
    )
  }).pipe(Effect.withSpan("verifyRelayFinding", { attributes: { findingId: input.findingId } }))
)

const textEncoder = new TextEncoder()

const reviewPostingMessage = (error: ReviewClient.CodeCommitReviewError): string => {
  switch (error._tag) {
    case "CodeCommitReviewConflictError":
      return `The finding was not posted because the pull-request target changed (${error.reason})`
    case "AwsCredentialError":
      return "AWS credentials could not be acquired for the finding post"
    case "AwsThrottleError":
      return "CodeCommit throttled the finding post"
    case "AwsApiError":
      return "CodeCommit rejected the finding post"
    case "CodeCommitBlobTooLargeError":
    case "CodeCommitMalformedResponseError":
    case "CodeCommitReadNotFoundError":
      return "The exact pull-request target could not be verified for the finding post"
  }
}

const mergePullRequestMessage = (error: ReviewClient.CodeCommitReviewError): string => {
  switch (error._tag) {
    case "CodeCommitReviewConflictError":
      switch (error.reason) {
        case "approval-rules-unsatisfied":
          return "CodeCommit approval rules are not satisfied for this exact revision"
        case "merge-conflict":
          return "CodeCommit cannot merge this revision with the selected strategy"
        case "pull-request-closed":
          return "The pull request is already closed"
        case "approval-by-author":
        case "caller-account-changed":
        case "destination-commit-changed":
        case "destination-reference-changed":
        case "repository-account-changed":
        case "repository-changed":
        case "revision-changed":
        case "source-commit-changed":
          return `The pull-request target changed before merge (${error.reason})`
      }
    case "AwsCredentialError":
      return "AWS credentials could not be acquired for the merge"
    case "AwsThrottleError":
      return "CodeCommit throttled the merge request"
    case "AwsApiError":
      return "CodeCommit rejected the merge request"
    case "CodeCommitBlobTooLargeError":
    case "CodeCommitMalformedResponseError":
    case "CodeCommitReadNotFoundError":
      return "The exact pull-request target or merge receipt could not be verified"
  }
}

/** Merges one explicitly confirmed, immutable pull-request revision without checking out source. */
export const mergePullRequestAtom = runtimeAtom.fn((input: MergePullRequestInput) =>
  actionOutcome(
    input.requestId,
    Effect.gen(function*() {
      const expectedCallerAccountId = Domain.normalizeAccountId(input.pr.account.awsAccountId)
      if (expectedCallerAccountId === undefined) {
        return yield* new WorkspaceRefreshActionError({
          operation: `merge-${input.strategy}`,
          message: "The selected AWS caller account identity is unresolved; refresh before merging",
          workspaceRefreshReason: "caller-account-changed"
        })
      }
      const expectedRepositoryAccountId = Domain.normalizeAccountId(input.pr.account.repoAccountId)
      if (expectedRepositoryAccountId === undefined) {
        return yield* new WorkspaceRefreshActionError({
          operation: `merge-${input.strategy}`,
          message: "The selected repository owner account identity is unresolved; refresh before merging",
          workspaceRefreshReason: "repository-account-changed"
        })
      }
      const client = yield* ReviewClient.CodeCommitReviewClient
      const action: Extract<ReviewClient.CodeCommitReviewAction, { readonly _tag: "merge" }> = {
        _tag: "merge",
        strategy: input.strategy,
        target: {
          account: {
            profile: input.pr.account.profile,
            region: input.pr.account.region
          },
          destinationCommit: input.revision.destinationCommit,
          destinationReference: input.revision.destinationReference,
          expectedCallerAccountId,
          expectedRepositoryAccountId,
          pullRequestId: input.revision.pullRequestId,
          repositoryName: input.revision.repositoryName,
          revisionId: input.revision.revisionId,
          sourceCommit: input.revision.sourceCommit
        }
      }
      const receipt = yield* client.execute(action).pipe(
        Effect.mapError((error) => {
          const workspaceRefreshReason = mergeFailureWorkspaceRefreshReason(error)
          return workspaceRefreshReason === null
            ? new WorktreeError({
              operation: `merge-${input.strategy}`,
              message: mergePullRequestMessage(error)
            })
            : new WorkspaceRefreshActionError({
              operation: `merge-${input.strategy}`,
              message: mergePullRequestMessage(error),
              workspaceRefreshReason
            })
        })
      )
      const notificationRepo = yield* CacheService.NotificationRepo
      yield* notificationRepo.add({
        awsAccountId: input.pr.account.repoAccountId ?? "",
        message: `${receipt.summary} at head ${input.revision.sourceCommit.slice(0, 12)}`,
        profile: input.pr.account.profile,
        pullRequestId: input.pr.id,
        title: `Merged PR #${input.pr.id}`,
        type: "success"
        // ast-grep-ignore: no-silent-ignore -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
      }).pipe(Effect.ignore)
      return receipt
    }).pipe(Effect.withSpan("mergePullRequest", { attributes: { strategy: input.strategy } }))
  )
)

/** Posts one explicitly accepted Relay finding after an immutable-revision preflight. */
export const postRelayFindingAtom = runtimeAtom.fn((input: PostRelayFindingInput) =>
  actionOutcome(
    input.requestId,
    Effect.gen(function*() {
      const fileIndex = relayFindingFileIndex(input.finding, input.files)
      if (!relayFindingPublicationOptions(input.finding).includes(input.finding.publicationTarget)) {
        return yield* new WorktreeError({
          operation: "post-finding",
          message: "The selected publication target is incompatible with the finding's evidence anchor"
        })
      }
      if (!relayFindingCanPublishAutomatically(input.finding.publicationTarget)) {
        return yield* new WorktreeError({
          operation: "post-finding-description",
          message: "CodeCommit cannot conditionally update a pull-request description; copy this finding manually"
        })
      }
      const client = yield* ReviewClient.CodeCommitReviewClient
      const readClient = yield* ReadClient.CodeCommitReadClient
      const cryptoService = yield* Crypto.Crypto
      if (input.finding.location.scope !== "general" && fileIndex === null) {
        return yield* new WorktreeError({
          operation: "post-finding",
          message: "The finding anchor does not belong to this exact pull-request revision"
        })
      }
      if (input.finding.publicationTarget === "line-comment" && input.finding.location.scope === "line") {
        const file = fileIndex === null ? undefined : input.files[fileIndex]
        if (file === undefined) {
          return yield* new WorktreeError({
            operation: "post-finding-line",
            message: "The line anchor does not belong to this exact pull-request revision"
          })
        }
        const changed = yield* validateChangedFileLine(
          readClient,
          {
            account: input.pr.account,
            file,
            identity: {
              profile: input.pr.account.profile,
              pullRequestId: input.revision.pullRequestId,
              repoAccountId: input.pr.account.repoAccountId,
              region: input.pr.account.region,
              repositoryName: input.revision.repositoryName
            },
            repositoryName: input.revision.repositoryName,
            revision: input.revision
          },
          input.finding.location.side,
          input.finding.location.line
        )
        if (!changed) {
          return yield* new WorktreeError({
            operation: "post-finding-line",
            message: "The selected line is not changed on the requested side of this exact pull-request revision"
          })
        }
      }
      const repositoryAccountId = input.pr.account.repoAccountId
      if (repositoryAccountId === undefined || repositoryAccountId.length === 0) {
        return yield* new WorktreeError({
          operation: "post-finding-token",
          message: "The resolved CodeCommit repository account ID is required to publish this finding safely"
        })
      }
      const canonicalIdentity = relayFindingCanonicalIdentity(
        {
          destinationCommit: input.revision.destinationCommit,
          pullRequestId: input.revision.pullRequestId,
          region: input.pr.account.region,
          repositoryAccountId,
          repositoryName: input.revision.repositoryName,
          revisionId: input.revision.revisionId,
          sourceCommit: input.revision.sourceCommit
        },
        input.finding
      )
      const digest = yield* cryptoService.digest("SHA-256", textEncoder.encode(canonicalIdentity)).pipe(
        Effect.mapError(
          (cause) =>
            new WorktreeError({
              operation: "post-finding-token",
              message: "Unable to derive the finding idempotency token",
              cause
            })
        )
      )
      const clientRequestToken = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("")
      const location = input.finding.publicationTarget === "line-comment" && input.finding.location.scope === "line"
        ? new ReviewClient.CodeCommitReviewLocation({
          filePath: input.finding.location.filePath,
          filePosition: input.finding.location.line,
          relativeFileVersion: input.finding.location.side === "after" ? "AFTER" : "BEFORE"
        })
        : undefined
      return yield* client
        .execute({
          _tag: "comment",
          target: {
            account: { profile: input.pr.account.profile, region: input.pr.account.region },
            repositoryName: input.revision.repositoryName,
            pullRequestId: input.revision.pullRequestId,
            revisionId: input.revision.revisionId,
            sourceCommit: input.revision.sourceCommit,
            destinationCommit: input.revision.destinationCommit,
            destinationReference: input.revision.destinationReference
          },
          content: relayFindingCommentContent(input.finding),
          clientRequestToken,
          ...(!(location === undefined) && { location })
        })
        .pipe(
          Effect.map((receipt) => ({
            findingId: input.finding.id,
            findingIndex: input.findingIndex,
            receipt,
            target: input.finding.publicationTarget
          })),
          Effect.mapError(
            (cause) =>
              new WorktreeError({
                operation: "post-finding",
                message: reviewPostingMessage(cause),
                cause
              })
          )
        )
    })
  ).pipe(Effect.withSpan("postRelayFinding", { attributes: { findingIndex: input.findingIndex } }))
)
