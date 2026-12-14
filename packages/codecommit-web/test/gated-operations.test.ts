import { describe, expect, it } from "@effect/vitest"
import { Domain } from "@knpkv/codecommit-core"
import { AwsClientGatedLive, InnerAwsClient } from "@knpkv/codecommit-core/AwsClient/AwsClientGated.js"
import { AwsClient } from "@knpkv/codecommit-core/AwsClient/index.js"
import { AuditLogRepo } from "@knpkv/codecommit-core/PermissionService/AuditLog.js"
import { PermissionService } from "@knpkv/codecommit-core/PermissionService/index.js"
import { allOperations, type BuiltinOperation } from "@knpkv/codecommit-core/PermissionService/operations.js"
import { PermissionGate } from "@knpkv/codecommit-core/PermissionService/PermissionGate.js"
import type * as ReadClient from "@knpkv/codecommit-core/ReadClient.js"
import { CodeCommitReviewAction, CodeCommitReviewClient } from "@knpkv/codecommit-core/ReviewClient.js"
import { Context, Effect, Layer, Ref, Schema, Stream } from "effect"
import { makePermissionedReadClient } from "../src/server/internal/PermissionedReadClient.js"
import {
  makeRelayFindingPublisher,
  type RelayFindingPublisherService
} from "../src/server/review/RelayFindingPublisher.js"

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

/** What one client method must ask the permission service, and how to call it. */
interface Probe<Client> {
  readonly checks: ReadonlyArray<BuiltinOperation>
  readonly call: (client: Client) => Effect.Effect<unknown, unknown>
}

const rule = { account, pullRequestId, approvalRuleName: "gate-fixture-rule" }
const differences = { account, repositoryName, beforeCommitSpecifier: "main", afterCommitSpecifier: "feature" }
const pullRequestPage: Parameters<ReadClient.CodeCommitReadClientService["listPullRequestsPage"]>[0] = {
  account,
  repositoryName,
  status: "OPEN",
  nextToken: null
}

/** Every `AwsClient` method: a new method does not compile until it says which operation it gates. */
const awsClientProbes = {
  getPullRequests: { checks: ["getPullRequests"], call: (c) => c.getPullRequests(account).pipe(Stream.runDrain) },
  getCallerIdentity: { checks: ["getCallerIdentity"], call: (c) => c.getCallerIdentity(account) },
  createPullRequest: {
    checks: ["createPullRequest"],
    call: (c) =>
      c.createPullRequest({
        account,
        repositoryName,
        title: "Gate fixture",
        sourceReference: "feature",
        destinationReference: "main"
      })
  },
  listBranches: { checks: ["listBranches"], call: (c) => c.listBranches({ account, repositoryName }) },
  getCommentsForPullRequest: {
    checks: ["getCommentsForPullRequest"],
    call: (c) => c.getCommentsForPullRequest({ account, pullRequestId, repositoryName })
  },
  updatePullRequestTitle: {
    checks: ["updatePullRequestTitle"],
    call: (c) => c.updatePullRequestTitle({ account, pullRequestId, title: "Gate fixture" })
  },
  updatePullRequestDescription: {
    checks: ["updatePullRequestDescription"],
    call: (c) => c.updatePullRequestDescription({ account, pullRequestId, description: "Gate fixture" })
  },
  getPullRequest: { checks: ["getPullRequest"], call: (c) => c.getPullRequest({ account, pullRequestId }) },
  getDifferences: { checks: ["getDifferences"], call: (c) => c.getDifferences(differences) },
  createApprovalRule: {
    checks: ["createApprovalRule"],
    call: (c) => c.createApprovalRule({ ...rule, approvalRuleContent: "{}" })
  },
  updateApprovalRule: {
    checks: ["updateApprovalRule"],
    call: (c) => c.updateApprovalRule({ ...rule, newApprovalRuleContent: "{}" })
  },
  deleteApprovalRule: { checks: ["deleteApprovalRule"], call: (c) => c.deleteApprovalRule(rule) }
} satisfies { readonly [Method in keyof AwsClient.Service]: Probe<AwsClient.Service> }

/** Every read-client method; composed pages and streams check the operation of the page they read. */
const readClientProbes = {
  discoverAccount: { checks: ["getCallerIdentity"], call: (c) => c.discoverAccount(account) },
  listRepositoriesPage: {
    checks: ["listRepositories"],
    call: (c) => c.listRepositoriesPage({ account, nextToken: null })
  },
  getBlob: { checks: ["getBlob"], call: (c) => c.getBlob({ account, repositoryName, blobId: "c".repeat(40) }) },
  getCommit: { checks: ["getCommit"], call: (c) => c.getCommit({ account, repositoryName, commitId: "d".repeat(40) }) },
  listPullRequestsPage: { checks: ["listPullRequests"], call: (c) => c.listPullRequestsPage(pullRequestPage) },
  listPullRequestIdsPage: { checks: ["listPullRequests"], call: (c) => c.listPullRequestIdsPage(pullRequestPage) },
  streamPullRequests: {
    checks: ["listPullRequests"],
    call: (c) => c.streamPullRequests({ account, repositoryName, status: "OPEN" }).pipe(Stream.runDrain)
  },
  getPullRequest: { checks: ["getPullRequest"], call: (c) => c.getPullRequest({ account, pullRequestId }) },
  getRepositoryIdentity: {
    checks: ["getRepository"],
    call: (c) => c.getRepositoryIdentity({ account, repositoryName })
  },
  getChangedFilesPage: {
    checks: ["getDifferences"],
    call: (c) => c.getChangedFilesPage({ ...differences, nextToken: null })
  },
  streamChangedFiles: {
    checks: ["getDifferences"],
    call: (c) => c.streamChangedFiles(differences).pipe(Stream.runDrain)
  }
} satisfies {
  readonly [Method in keyof ReadClient.CodeCommitReadClientService]: Probe<ReadClient.CodeCommitReadClientService>
}

const publisherProbe: Probe<RelayFindingPublisherService> = {
  checks: ["postPullRequestComment"],
  call: (publisher) => publisher.post(findingAction)
}

describe("permission gates", () => {
  /**
   * Each gated method asks about exactly its own operation, before the provider runs. The permissions page lists
   * every registry entry as a setting, and an entry no gate asks about is a setting that changes nothing, so the
   * operations the gates check, together, must be exactly the registry.
   */
  it.effect("check each method's own operation, and together every registered operation", () =>
    Effect.gen(function*() {
      const checked = yield* Ref.make<ReadonlyArray<string>>([])
      const permissions = recordingPermissions(checked)
      const checksOf = <Client>(name: string, client: Client, probe: Probe<Client>) =>
        Effect.gen(function*() {
          yield* Ref.set(checked, [])
          yield* Effect.exit(probe.call(client))
          expect({ method: name, checks: yield* Ref.get(checked) }).toEqual({ method: name, checks: probe.checks })
          return probe.checks
        })

      const gated = yield* Layer.build(AwsClientGatedLive.pipe(Layer.provide(Layer.mergeAll(
        Layer.succeed(InnerAwsClient, inner),
        Layer.succeed(PermissionService, permissions),
        Layer.succeed(PermissionGate, gate),
        Layer.succeed(AuditLogRepo, auditLog)
      )))).pipe(Effect.map(Context.get(AwsClient)), Effect.scoped)
      const reads = yield* makePermissionedReadClient(innerRead).pipe(
        Effect.provideService(PermissionService, permissions),
        Effect.provideService(PermissionGate, gate),
        Effect.provideService(AuditLogRepo, auditLog)
      )
      const publisher = yield* makeRelayFindingPublisher().pipe(
        Effect.provideService(PermissionService, permissions),
        Effect.provideService(PermissionGate, gate),
        Effect.provideService(AuditLogRepo, auditLog),
        Effect.provideService(CodeCommitReviewClient, reviewClient)
      )

      const all = [
        ...(yield* Effect.forEach(Object.entries(awsClientProbes), ([name, probe]) => checksOf(name, gated, probe))),
        ...(yield* Effect.forEach(Object.entries(readClientProbes), ([name, probe]) => checksOf(name, reads, probe))),
        yield* checksOf("post", publisher, publisherProbe)
      ].flat()

      expect(new Set(all)).toEqual(new Set(allOperations().map(([name]) => name)))
    }))
})
