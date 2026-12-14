import { describe, expect, it } from "@effect/vitest"
import { Domain } from "@knpkv/codecommit-core"
import { AwsClientGatedLive, InnerAwsClient } from "@knpkv/codecommit-core/AwsClient/AwsClientGated.js"
import { AwsClient } from "@knpkv/codecommit-core/AwsClient/index.js"
import { AuditLogRepo } from "@knpkv/codecommit-core/PermissionService/AuditLog.js"
import { PermissionService } from "@knpkv/codecommit-core/PermissionService/index.js"
import { allOperations } from "@knpkv/codecommit-core/PermissionService/operations.js"
import { PermissionGate } from "@knpkv/codecommit-core/PermissionService/PermissionGate.js"
import type * as ReadClient from "@knpkv/codecommit-core/ReadClient.js"
import { CodeCommitReviewAction, CodeCommitReviewClient } from "@knpkv/codecommit-core/ReviewClient.js"
import { Context, Effect, Layer, Ref, Schema, Stream } from "effect"
import { makePermissionedReadClient } from "../src/server/internal/PermissionedReadClient.js"
import { makeRelayFindingPublisher } from "../src/server/review/RelayFindingPublisher.js"

const notCalled = (name: string) => Effect.die(`provider ${name} runs only after the gate`)

const account = { profile: Domain.AwsProfileName.make("gate-fixture"), region: Domain.AwsRegion.make("eu-west-1") }
const repositoryName = "gate-fixture-repository"
const pullRequestId = "7"

const inner: AwsClient.Service = {
  getPullRequests: () => Stream.empty,
  getCallerIdentity: () => notCalled("getCallerIdentity"),
  createPullRequest: () => notCalled("createPullRequest"),
  listBranches: () => notCalled("listBranches"),
  getCommentsForPullRequest: () => notCalled("getCommentsForPullRequest"),
  updatePullRequestTitle: () => notCalled("updatePullRequestTitle"),
  updatePullRequestDescription: () => notCalled("updatePullRequestDescription"),
  getPullRequest: () => notCalled("getPullRequest"),
  getDifferences: () => notCalled("getDifferences"),
  createApprovalRule: () => notCalled("createApprovalRule"),
  updateApprovalRule: () => notCalled("updateApprovalRule"),
  deleteApprovalRule: () => notCalled("deleteApprovalRule")
}

const innerRead: ReadClient.CodeCommitReadClientService = {
  discoverAccount: () => notCalled("discoverAccount"),
  listRepositoriesPage: () => notCalled("listRepositoriesPage"),
  getBlob: () => notCalled("getBlob"),
  getCommit: () => notCalled("getCommit"),
  listPullRequestsPage: () => notCalled("listPullRequestsPage"),
  listPullRequestIdsPage: () => notCalled("listPullRequestIdsPage"),
  streamPullRequests: () => Stream.die("streamPullRequests is composed from gated pages"),
  getPullRequest: () => notCalled("getPullRequest"),
  getRepositoryIdentity: () => notCalled("getRepositoryIdentity"),
  getChangedFilesPage: () => notCalled("getChangedFilesPage"),
  streamChangedFiles: () => Stream.die("streamChangedFiles is composed from gated pages")
}

const findingAction = Schema.decodeSync(CodeCommitReviewAction.cases.comment)({
  _tag: "comment",
  target: {
    account: { profile: "gate-fixture", region: "eu-west-1" },
    repositoryName,
    pullRequestId,
    revisionId: "revision-1",
    sourceCommit: "a".repeat(40),
    destinationCommit: "b".repeat(40),
    destinationReference: "refs/heads/main"
  },
  content: "A finding that reaches the comment gate.",
  clientRequestToken: "gate-fixture-token",
  location: { filePath: "src/example.ts", filePosition: 1, relativeFileVersion: "AFTER" }
})

/** Records each operation a gate asks about and allows it, so the gate goes on to the provider. */
const recordingPermissions = (checked: Ref.Ref<ReadonlyArray<string>>) =>
  PermissionService.of({
    check: (operation) => Ref.update(checked, (all) => [...all, operation]).pipe(Effect.as("always_allow")),
    set: () => Effect.void,
    setCategory: () => Effect.void,
    getAll: () => Effect.succeed({}),
    resetAll: () => Effect.void,
    isAuditEnabled: () => Effect.succeed(false),
    getAuditRetention: () => Effect.succeed(30),
    setAudit: () => Effect.void
  })

const gate = PermissionGate.of({ request: () => Effect.die("an always-allowed operation never prompts") })
const auditLog = AuditLogRepo.of({
  log: () => Effect.void,
  findAll: () => Effect.succeed({ items: [], total: 0 }),
  prune: () => Effect.succeed(0),
  clearAll: () => Effect.succeed(0),
  exportAll: () => Effect.succeed([])
})
const reviewClient = CodeCommitReviewClient.of({
  execute: () => notCalled("execute"),
  preflight: () => notCalled("preflight"),
  reconcile: () => notCalled("reconcile")
})

describe("permission gates", () => {
  /**
   * The permissions page lists every registry entry as a setting. An entry no gate asks about is a setting
   * that changes nothing, so the set of operations the gates check must be exactly the registry.
   */
  it.effect("check every registered operation, and only registered ones", () =>
    Effect.gen(function*() {
      const checked = yield* Ref.make<ReadonlyArray<string>>([])
      const permissions = recordingPermissions(checked)

      const gated = yield* Layer.build(AwsClientGatedLive.pipe(Layer.provide(Layer.mergeAll(
        Layer.succeed(InnerAwsClient, inner),
        Layer.succeed(PermissionService, permissions),
        Layer.succeed(PermissionGate, gate),
        Layer.succeed(AuditLogRepo, auditLog)
      )))).pipe(Effect.map(Context.get(AwsClient)), Effect.scoped)
      yield* Effect.exit(gated.getPullRequests(account).pipe(Stream.runDrain))
      yield* Effect.exit(gated.getCallerIdentity(account))
      yield* Effect.exit(gated.createPullRequest({
        account,
        repositoryName,
        title: "Gate fixture",
        sourceReference: "feature",
        destinationReference: "main"
      }))
      yield* Effect.exit(gated.listBranches({ account, repositoryName }))
      yield* Effect.exit(gated.getCommentsForPullRequest({ account, pullRequestId, repositoryName }))
      yield* Effect.exit(gated.updatePullRequestTitle({ account, pullRequestId, title: "Gate fixture" }))
      yield* Effect.exit(gated.updatePullRequestDescription({ account, pullRequestId, description: "Gate fixture" }))
      yield* Effect.exit(gated.getPullRequest({ account, pullRequestId }))
      yield* Effect.exit(gated.getDifferences({
        account,
        repositoryName,
        beforeCommitSpecifier: "main",
        afterCommitSpecifier: "feature"
      }))
      const rule = { account, pullRequestId, approvalRuleName: "gate-fixture-rule" }
      yield* Effect.exit(gated.createApprovalRule({ ...rule, approvalRuleContent: "{}" }))
      yield* Effect.exit(gated.updateApprovalRule({ ...rule, newApprovalRuleContent: "{}" }))
      yield* Effect.exit(gated.deleteApprovalRule(rule))

      const reads = yield* makePermissionedReadClient(innerRead).pipe(
        Effect.provideService(PermissionService, permissions),
        Effect.provideService(PermissionGate, gate),
        Effect.provideService(AuditLogRepo, auditLog)
      )
      yield* Effect.exit(reads.discoverAccount(account))
      yield* Effect.exit(reads.listRepositoriesPage({ account, nextToken: null }))
      yield* Effect.exit(reads.getBlob({ account, repositoryName, blobId: "c".repeat(40) }))
      yield* Effect.exit(reads.getCommit({ account, repositoryName, commitId: "d".repeat(40) }))
      yield* Effect.exit(reads.listPullRequestIdsPage({ account, repositoryName, status: "OPEN", nextToken: null }))
      yield* Effect.exit(reads.getPullRequest({ account, pullRequestId }))
      yield* Effect.exit(reads.getRepositoryIdentity({ account, repositoryName }))
      yield* Effect.exit(reads.getChangedFilesPage({
        account,
        repositoryName,
        beforeCommitSpecifier: "main",
        afterCommitSpecifier: "feature",
        nextToken: null
      }))

      const publisher = yield* makeRelayFindingPublisher().pipe(
        Effect.provideService(PermissionService, permissions),
        Effect.provideService(PermissionGate, gate),
        Effect.provideService(AuditLogRepo, auditLog),
        Effect.provideService(CodeCommitReviewClient, reviewClient)
      )
      yield* Effect.exit(publisher.post(findingAction))

      const registered = new Set(allOperations().map(([name]) => name))
      expect(new Set(yield* Ref.get(checked))).toEqual(registered)
    }))
})
