import { assert, describe, it } from "@effect/vitest"
import { AwsApiError, AwsCredentialError } from "@knpkv/codecommit-core/Errors.js"
import * as CodeCommit from "@knpkv/codecommit-core/ReadClient.js"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Logger from "effect/Logger"
import * as Predicate from "effect/Predicate"
import * as Ref from "effect/Ref"
import * as References from "effect/References"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as Stream from "effect/Stream"

import { AwsResourceDiscoveryRequest } from "../../src/api/plugins.js"
import {
  ApplicationAwsSignInRequired,
  ApplicationInvalidRequest,
  ApplicationRateLimited
} from "../../src/server/api/ApplicationServices.js"
import { AwsResourceDiscovery, makeAwsResourceDiscovery } from "../../src/server/application/awsResourceDiscovery.js"
import {
  CodePipelineNamePage,
  CodePipelineReadClient,
  type CodePipelineReadClientService
} from "../../src/server/plugins/codepipeline/CodePipelineReadClient.js"
import {
  PluginAuthenticationFailure,
  PluginAuthorizationFailure,
  PluginMalformedResponseFailure
} from "../../src/server/plugins/failures.js"

const request = Schema.decodeUnknownSync(AwsResourceDiscoveryRequest)({
  profile: "production",
  region: "eu-west-1"
})

const repositoryPage = (repositoryNames: ReadonlyArray<string>, nextToken: string | null = null) =>
  Schema.decodeUnknownSync(CodeCommit.CodeCommitRepositoryPage)({ repositoryNames, nextToken })

const pipelinePage = (pipelineNames: ReadonlyArray<string>, nextToken: string | null = null) =>
  Schema.decodeUnknownSync(CodePipelineNamePage)({ pipelineNames, nextToken, providerPageLimit: 100 })

const codeCommitClient = (
  overrides: Partial<CodeCommit.CodeCommitReadClientService> = {}
): CodeCommit.CodeCommitReadClientService => ({
  discoverAccount: () =>
    Effect.succeed(
      new CodeCommit.CodeCommitAccountIdentity({
        accountId: "123456789012",
        arn: "arn:aws:sts::123456789012:assumed-role/Developer/alice"
      })
    ),
  getCommit: () => Effect.die("unused getCommit"),
  getBlob: () => Effect.die("unused"),
  getChangedFilesPage: () => Effect.die("unused"),
  getPullRequest: () => Effect.die("unused"),
  getRepositoryIdentity: () => Effect.die("unused"),
  listPullRequestIdsPage: () => Effect.die("unused"),
  listPullRequestsPage: () => Effect.die("unused"),
  listRepositoriesPage: () => Effect.succeed(repositoryPage([])),
  streamChangedFiles: () => Stream.die("unused"),
  streamPullRequests: () => Stream.die("unused"),
  ...overrides
})

const codePipelineClient = (
  overrides: Partial<CodePipelineReadClientService> = {}
): CodePipelineReadClientService => ({
  discoverAccount: () => Effect.die("unused"),
  findActionExecution: () => Effect.die("unused"),
  getExecutionSnapshot: () => Effect.die("unused"),
  getArtifactRange: () => Effect.die("unused"),
  getLogPage: () => Effect.die("unused"),
  getPipeline: () => Effect.die("unused"),
  getPipelineState: () => Effect.die("unused"),
  listExecutionsPage: () => Effect.die("unused"),
  listPipelinesPage: () => Effect.succeed(pipelinePage([])),
  putApprovalResult: () => Effect.die("unused"),
  startPipelineExecution: () => Effect.die("unused"),
  stopPipelineExecution: () => Effect.die("unused"),
  ...overrides
})

const runDiscovery = <Success, Failure>(
  codeCommit: CodeCommit.CodeCommitReadClientService,
  codePipeline: CodePipelineReadClientService,
  effect: Effect.Effect<Success, Failure, AwsResourceDiscovery>
) =>
  effect.pipe(
    Effect.provide(
      Layer.effect(AwsResourceDiscovery, makeAwsResourceDiscovery()).pipe(
        Layer.provide(Layer.merge(
          Layer.succeed(CodeCommit.CodeCommitReadClient, codeCommit),
          Layer.succeed(CodePipelineReadClient, codePipeline)
        ))
      )
    )
  )

describe("AWS resource discovery", () => {
  it.effect("verifies identity and returns independently decoded resource lists", () =>
    runDiscovery(
      codeCommitClient({ listRepositoriesPage: () => Effect.succeed(repositoryPage(["risk", "payments"])) }),
      codePipelineClient({ listPipelinesPage: () => Effect.succeed(pipelinePage(["deploy", "release"])) }),
      Effect.gen(function*() {
        const discovery = yield* AwsResourceDiscovery
        const result = yield* discovery.discover(request)
        assert.deepStrictEqual(result, {
          accountId: "123456789012",
          codeCommit: { _tag: "available", names: ["payments", "risk"], truncated: false },
          codePipeline: { _tag: "available", names: ["deploy", "release"], truncated: false }
        })
        assert.notProperty(result, "arn")
      })
    ))

  it.effect("represents empty provider accounts without treating them as failures", () =>
    runDiscovery(
      codeCommitClient(),
      codePipelineClient(),
      Effect.gen(function*() {
        const discovery = yield* AwsResourceDiscovery
        const result = yield* discovery.discover(request)
        assert.deepStrictEqual(result.codeCommit, { _tag: "available", names: [], truncated: false })
        assert.deepStrictEqual(result.codePipeline, { _tag: "available", names: [], truncated: false })
      })
    ))

  it.effect("keeps CodePipeline results when CodeCommit permission is denied", () =>
    runDiscovery(
      codeCommitClient({
        listRepositoriesPage: ({ account }) =>
          Effect.fail(
            new AwsApiError({
              operation: "listRepositoriesPage",
              profile: account.profile,
              region: account.region,
              cause: { _tag: "AccessDeniedException", secret: "must-not-cross-api" }
            })
          )
      }),
      codePipelineClient({ listPipelinesPage: () => Effect.succeed(pipelinePage(["release"])) }),
      Effect.gen(function*() {
        const discovery = yield* AwsResourceDiscovery
        const result = yield* discovery.discover(request)
        assert.deepStrictEqual(result.codeCommit, { _tag: "failed", failureClass: "authorization" })
        assert.deepStrictEqual(result.codePipeline, {
          _tag: "available",
          names: ["release"],
          truncated: false
        })
      })
    ))

  it.effect("classifies a wrapped CodeCommit throttle independently as rate limited", () =>
    runDiscovery(
      codeCommitClient({
        listRepositoriesPage: ({ account }) =>
          Effect.fail(
            new AwsApiError({
              operation: "listRepositoriesPage",
              profile: account.profile,
              region: account.region,
              cause: { _tag: "ThrottlingException", secret: "must-not-cross-api" }
            })
          )
      }),
      codePipelineClient({ listPipelinesPage: () => Effect.succeed(pipelinePage(["release"])) }),
      Effect.gen(function*() {
        const discovery = yield* AwsResourceDiscovery
        const result = yield* discovery.discover(request)
        assert.deepStrictEqual(result.codeCommit, { _tag: "failed", failureClass: "rate-limit" })
        assert.deepStrictEqual(result.codePipeline, {
          _tag: "available",
          names: ["release"],
          truncated: false
        })
      })
    ))

  it.effect("classifies an unknown provider error with a throttle wire tag as rate limited", () =>
    runDiscovery(
      codeCommitClient({
        listRepositoriesPage: ({ account }) =>
          Effect.fail(
            new AwsApiError({
              operation: "listRepositoriesPage",
              profile: account.profile,
              region: account.region,
              cause: { _tag: "UnknownAwsError", errorTag: "Throttling" }
            })
          )
      }),
      codePipelineClient({ listPipelinesPage: () => Effect.succeed(pipelinePage(["release"])) }),
      Effect.gen(function*() {
        const discovery = yield* AwsResourceDiscovery
        const result = yield* discovery.discover(request)
        assert.deepStrictEqual(result.codeCommit, { _tag: "failed", failureClass: "rate-limit" })
      })
    ))

  it.effect("deduplicates, sorts, and truncates each service at twenty names", () => {
    const names = Array.from({ length: 25 }, (_, index) => `repository-${String(24 - index).padStart(2, "0")}`)
    return runDiscovery(
      codeCommitClient({ listRepositoriesPage: () => Effect.succeed(repositoryPage([...names, names[0] ?? ""])) }),
      codePipelineClient({ listPipelinesPage: () => Effect.succeed(pipelinePage(names)) }),
      Effect.gen(function*() {
        const discovery = yield* AwsResourceDiscovery
        const result = yield* discovery.discover(request)
        assert.strictEqual(result.codeCommit._tag, "available")
        assert.strictEqual(result.codePipeline._tag, "available")
        if (result.codeCommit._tag === "available" && result.codePipeline._tag === "available") {
          assert.lengthOf(result.codeCommit.names, 20)
          assert.lengthOf(result.codePipeline.names, 20)
          assert.isTrue(result.codeCommit.truncated)
          assert.isTrue(result.codePipeline.truncated)
          assert.deepStrictEqual(result.codeCommit.names, [...result.codeCommit.names].sort())
        }
      })
    )
  })

  it.effect("stops repository pagination after five provider pages", () =>
    Effect.gen(function*() {
      const pageCalls = yield* Ref.make(0)
      const commitClient = codeCommitClient({
        listRepositoriesPage: () =>
          Ref.getAndUpdate(pageCalls, (count) => count + 1).pipe(
            Effect.map((count) => repositoryPage([`repository-${count}`], `next-${count}`))
          )
      })
      const result = yield* runDiscovery(
        commitClient,
        codePipelineClient(),
        Effect.gen(function*() {
          const discovery = yield* AwsResourceDiscovery
          return yield* discovery.discover(request)
        })
      )
      assert.strictEqual(yield* Ref.get(pageCalls), 5)
      assert.deepStrictEqual(result.codeCommit, {
        _tag: "available",
        names: ["repository-0", "repository-1", "repository-2", "repository-3", "repository-4"],
        truncated: true
      })
    }))

  it.effect("treats identity failure as terminal before either resource list runs", () =>
    Effect.gen(function*() {
      const listCalls = yield* Ref.make(0)
      const commitClient = codeCommitClient({
        discoverAccount: (account) =>
          Effect.fail(
            new AwsCredentialError({
              profile: account.profile,
              region: account.region,
              cause: { secretAccessKey: "must-not-cross-api" }
            })
          ),
        listRepositoriesPage: () =>
          Ref.update(listCalls, (count) => count + 1).pipe(
            Effect.andThen(Effect.succeed(repositoryPage([])))
          )
      })
      const pipelineClient = codePipelineClient({
        listPipelinesPage: () =>
          Ref.update(listCalls, (count) => count + 1).pipe(
            Effect.andThen(Effect.succeed(pipelinePage([])))
          )
      })
      const result = yield* runDiscovery(
        commitClient,
        pipelineClient,
        Effect.gen(function*() {
          const discovery = yield* AwsResourceDiscovery
          return yield* discovery.discover(request)
        })
      ).pipe(Effect.result)
      assert.isTrue(Result.isFailure(result))
      if (Result.isFailure(result)) {
        assert.instanceOf(result.failure, ApplicationAwsSignInRequired)
        assert.deepStrictEqual(
          Predicate.isTagged(result.failure, "ApplicationAwsSignInRequired") ? result.failure.profile : null,
          request.profile
        )
      }
      assert.strictEqual(yield* Ref.get(listCalls), 0)
    }))

  it.effect("maps a wrapped STS throttle to an application rate limit", () =>
    runDiscovery(
      codeCommitClient({
        discoverAccount: (account) =>
          Effect.fail(
            new AwsApiError({
              operation: "discoverAccount",
              profile: account.profile,
              region: account.region,
              cause: { _tag: "ThrottlingException", secret: "must-not-cross-api" }
            })
          )
      }),
      codePipelineClient(),
      Effect.gen(function*() {
        const discovery = yield* AwsResourceDiscovery
        const result = yield* discovery.discover(request).pipe(Effect.result)
        assert.isTrue(Result.isFailure(result))
        if (Result.isFailure(result)) assert.instanceOf(result.failure, ApplicationRateLimited)
      })
    ))

  it.effect("keeps a wrapped STS authorization failure invalid", () =>
    runDiscovery(
      codeCommitClient({
        discoverAccount: (account) =>
          Effect.fail(
            new AwsApiError({
              operation: "discoverAccount",
              profile: account.profile,
              region: account.region,
              cause: { _tag: "AccessDeniedException", secret: "must-not-cross-api" }
            })
          )
      }),
      codePipelineClient(),
      Effect.gen(function*() {
        const discovery = yield* AwsResourceDiscovery
        const result = yield* discovery.discover(request).pipe(Effect.result)
        assert.isTrue(Result.isFailure(result))
        if (Result.isFailure(result)) assert.instanceOf(result.failure, ApplicationInvalidRequest)
      })
    ))

  // AWS names a service control policy in CodeCommit's denial; a pool account's region allowlist is one possible cause.
  describe("services denied by an organization policy", () => {
    const denied = (message: string) =>
      codeCommitClient({
        listRepositoriesPage: ({ account }) =>
          Effect.fail(
            new AwsApiError({
              operation: "listRepositoriesPage",
              profile: account.profile,
              region: account.region,
              cause: { _tag: "AccessDeniedException", message }
            })
          )
      })
    const pipelinesDenied = codePipelineClient({
      listPipelinesPage: () => Effect.fail(new PluginAuthorizationFailure({ operation: "list-pipelines" }))
    })

    // Only CodeCommit's denial is proven to be an SCP (CodePipeline's authorization failure carries no message),
    // so the flag means "an organization policy blocks CodeCommit here, CodePipeline is denied too", never
    // "this region is not allowed".
    it.effect("is reported for an SCP CodeCommit denial beside a CodePipeline authorization failure", () =>
      runDiscovery(
        denied(
          "User: arn:aws:sts::123456789012:assumed-role/Developer/x is not authorized to perform: codecommit:ListRepositories with an explicit deny in a service control policy"
        ),
        pipelinesDenied,
        Effect.gen(function*() {
          const discovery = yield* AwsResourceDiscovery
          const result = yield* discovery.discover(request)
          assert.strictEqual(result.organizationPolicyDenied, true)
          assert.deepStrictEqual(result.codeCommit, { _tag: "failed", failureClass: "authorization" })
        })
      ))

    it.effect("is not reported when CodePipeline is readable", () =>
      runDiscovery(
        denied(
          "not authorized to perform: codecommit:ListRepositories with an explicit deny in a service control policy"
        ),
        codePipelineClient(),
        Effect.gen(function*() {
          const discovery = yield* AwsResourceDiscovery
          assert.notProperty(yield* discovery.discover(request), "organizationPolicyDenied")
        })
      ))

    it.effect("is not reported for an ordinary IAM denial", () =>
      runDiscovery(
        denied("User is not authorized to perform: codecommit:ListRepositories"),
        pipelinesDenied,
        Effect.gen(function*() {
          const discovery = yield* AwsResourceDiscovery
          const result = yield* discovery.discover(request)
          assert.notProperty(result, "organizationPolicyDenied")
        })
      ))
  })

  it.effect("redacts a typed CodePipeline permission failure independently", () =>
    runDiscovery(
      codeCommitClient({ listRepositoriesPage: () => Effect.succeed(repositoryPage(["payments"])) }),
      codePipelineClient({
        listPipelinesPage: () => Effect.fail(new PluginAuthorizationFailure({ operation: "list-pipelines" }))
      }),
      Effect.gen(function*() {
        const discovery = yield* AwsResourceDiscovery
        const result = yield* discovery.discover(request)
        assert.deepStrictEqual(result.codeCommit, {
          _tag: "available",
          names: ["payments"],
          truncated: false
        })
        assert.deepStrictEqual(result.codePipeline, { _tag: "failed", failureClass: "authorization" })
      })
    ))

  describe("sign-in failures", () => {
    it.effect("reports a rejected CodePipeline session as authentication, not unavailable", () =>
      runDiscovery(
        codeCommitClient(),
        codePipelineClient({
          listPipelinesPage: () =>
            Effect.fail(new PluginAuthenticationFailure({ operation: "codepipeline-list-pipelines" }))
        }),
        Effect.gen(function*() {
          const discovery = yield* AwsResourceDiscovery
          const result = yield* discovery.discover(request)
          assert.deepStrictEqual(result.codePipeline, { _tag: "failed", failureClass: "authentication" })
        })
      ))

    it.effect("reports a CodeCommit credential failure as authentication", () =>
      runDiscovery(
        codeCommitClient({
          listRepositoriesPage: ({ account }) =>
            Effect.fail(new AwsCredentialError({ profile: account.profile, region: account.region, cause: "expired" }))
        }),
        codePipelineClient(),
        Effect.gen(function*() {
          const discovery = yield* AwsResourceDiscovery
          const result = yield* discovery.discover(request)
          assert.deepStrictEqual(result.codeCommit, { _tag: "failed", failureClass: "authentication" })
        })
      ))
  })

  it.effect("logs safe operation and diagnostic fields for both malformed provider responses", () =>
    Effect.gen(function*() {
      const annotations: Array<(typeof References.CurrentLogAnnotations)["Service"]> = []
      const logger = Logger.make<unknown, void>(({ fiber }) => {
        annotations.push({ ...fiber.getRef(References.CurrentLogAnnotations) })
      })
      yield* runDiscovery(
        codeCommitClient({
          listRepositoriesPage: () =>
            Effect.fail(
              new CodeCommit.CodeCommitMalformedResponseError({
                operation: "listRepositoriesPage",
                diagnosticCode: "codecommit-discovery-sentinel"
              })
            )
        }),
        codePipelineClient({
          listPipelinesPage: () =>
            Effect.fail(
              new PluginMalformedResponseFailure({
                operation: "codepipeline-list-pipelines",
                diagnosticCode: "codepipeline-discovery-sentinel"
              })
            )
        }),
        Effect.gen(function*() {
          const discovery = yield* AwsResourceDiscovery
          yield* discovery.discover(request)
        })
      ).pipe(Effect.withLogger(logger))
      assert.strictEqual(annotations.length, 2)
      assert.deepStrictEqual(annotations.find(({ service }) => service === "codecommit"), {
        service: "codecommit",
        profile: "production",
        failureClass: "malformed-response",
        failure: "CodeCommitMalformedResponseError",
        operation: "listRepositoriesPage",
        diagnosticCode: "codecommit-discovery-sentinel"
      })
      assert.deepStrictEqual(annotations.find(({ service }) => service === "codepipeline"), {
        service: "codepipeline",
        profile: "production",
        failureClass: "malformed-response",
        failure: "PluginMalformedResponseFailure",
        operation: "codepipeline-list-pipelines",
        diagnosticCode: "codepipeline-discovery-sentinel"
      })
    }))

  it.effect("logs authentication failures without inventing a diagnostic code", () =>
    Effect.gen(function*() {
      const annotations: Array<(typeof References.CurrentLogAnnotations)["Service"]> = []
      const logger = Logger.make<unknown, void>(({ fiber }) => {
        annotations.push({ ...fiber.getRef(References.CurrentLogAnnotations) })
      })
      yield* runDiscovery(
        codeCommitClient(),
        codePipelineClient({
          listPipelinesPage: () =>
            Effect.fail(
              new PluginAuthenticationFailure({
                operation: "codepipeline-list-pipelines"
              })
            )
        }),
        Effect.gen(function*() {
          const discovery = yield* AwsResourceDiscovery
          yield* discovery.discover(request)
        })
      ).pipe(Effect.withLogger(logger))
      assert.deepStrictEqual(annotations, [{
        service: "codepipeline",
        profile: "production",
        failureClass: "authentication",
        failure: "PluginAuthenticationFailure",
        operation: "codepipeline-list-pipelines"
      }])
    }))
})
