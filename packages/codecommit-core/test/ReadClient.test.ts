import { assert, describe, it } from "@effect/vitest"
import * as DateTime from "effect/DateTime"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"
import * as Layer from "effect/Layer"
import * as Logger from "effect/Logger"
import * as Predicate from "effect/Predicate"
import * as Ref from "effect/Ref"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as Stream from "effect/Stream"

import { AwsProfileName, AwsRegion, PullRequestId, RepositoryName } from "../src/Domain.js"
import { AwsApiError } from "../src/Errors.js"
import {
  CodeCommitBlobTooLargeError,
  CodeCommitMalformedResponseError,
  CodeCommitReadNotFoundError
} from "../src/ReadClient/errors.js"
import {
  CODECOMMIT_BLOB_MAXIMUM_BYTES,
  CodeCommitCommitId,
  CodeCommitPullRequestRevision
} from "../src/ReadClient/models.js"
import { CodeCommitReadClient } from "../src/ReadClient/ReadClient.js"
import { CodeCommitReadProvider, type CodeCommitReadProviderService } from "../src/ReadClient/ReadProvider.js"

const account = {
  profile: Schema.decodeUnknownSync(AwsProfileName)("production"),
  region: Schema.decodeUnknownSync(AwsRegion)("eu-west-1")
}

const pullRequestResponse = (pullRequestId = "17") => ({
  pullRequest: {
    pullRequestId,
    revisionId: `revision-${pullRequestId}`,
    title: "Preserve exact revisions",
    description: "Expose immutable base and head commits.",
    authorArn: "arn:aws:sts::123456789012:assumed-role/Developer/alice",
    pullRequestStatus: "OPEN",
    pullRequestTargets: [{
      repositoryName: "payments-api",
      sourceReference: "refs/heads/feature/read-adapter",
      destinationReference: "refs/heads/main",
      sourceCommit: "head-commit-17",
      destinationCommit: "base-commit-17",
      mergeBase: "merge-base-17"
    }],
    creationDate: new Date("2026-07-16T08:00:00.000Z"),
    lastActivityDate: new Date("2026-07-16T09:00:00.000Z")
  }
})

const commitResponse = (
  commitId: string,
  message = "Restore the draft on reconnect\n\nKeeps the composer text.\n"
) => ({
  commit: {
    commitId,
    message,
    author: { name: "author-01", email: "author-01@example.com", date: "1760698200 +0200" },
    committer: { name: "author-01", email: "author-01@example.com", date: "1760705400 +0200" }
  }
})

const providerLayer = (provider: CodeCommitReadProviderService) => Layer.succeed(CodeCommitReadProvider, provider)

const runWithProvider = <A, E>(
  provider: CodeCommitReadProviderService,
  effect: Effect.Effect<A, E, CodeCommitReadClient>
) =>
  effect.pipe(
    // The helper is the application boundary for each isolated provider test runtime.
    // @effect-diagnostics-next-line strictEffectProvide:off
    Effect.provide(CodeCommitReadClient.layer.pipe(Layer.provide(providerLayer(provider))))
  )

const baseProvider = (overrides: Partial<CodeCommitReadProviderService> = {}): CodeCommitReadProviderService => ({
  getCallerIdentity: () =>
    Effect.succeed({
      Account: "123456789012",
      Arn: "arn:aws:sts::123456789012:assumed-role/Developer/alice"
    }),
  getBlob: () => Effect.succeed({ content: new Uint8Array([1, 2, 3]) }),
  getCommit: ({ commitId }) => Effect.succeed(commitResponse(commitId)),
  listPullRequestsPage: () => Effect.succeed({ pullRequestIds: ["17"], nextToken: "next-pr-page" }),
  getPullRequest: ({ pullRequestId }) => Effect.succeed(pullRequestResponse(pullRequestId)),
  getRepository: () =>
    Effect.succeed({ repositoryMetadata: { accountId: "123456789012", repositoryName: "payments-api" } }),
  getDifferencesPage: () => Effect.succeed({ differences: [] }),
  listRepositoriesPage: () => Effect.succeed({ repositories: [] }),
  ...overrides
})

describe("CodeCommitReadClient", () => {
  it.effect("decodes repository ownership for authority revalidation", () =>
    runWithProvider(
      baseProvider({
        getRepository: () =>
          Effect.succeed({
            repositoryMetadata: { accountId: "123456789012", repositoryName: "payments-api" }
          })
      }),
      Effect.gen(function*() {
        const client = yield* CodeCommitReadClient
        const identity = yield* client.getRepositoryIdentity({ account, repositoryName: "payments-api" })
        assert.strictEqual(identity.accountId, "123456789012")
        assert.strictEqual(identity.repositoryName, "payments-api")
      })
    ))

  it.effect("decodes a bounded repository discovery page", () =>
    runWithProvider(
      baseProvider({
        listRepositoriesPage: () =>
          Effect.succeed({
            repositories: [
              { repositoryName: "payments-api", repositoryId: "repo-1" },
              { repositoryName: "risk-engine", repositoryId: "repo-2" }
            ],
            nextToken: "repositories-page-2"
          })
      }),
      Effect.gen(function*() {
        const client = yield* CodeCommitReadClient
        const page = yield* client.listRepositoriesPage({ account, nextToken: null })
        assert.deepStrictEqual(page.repositoryNames, [
          RepositoryName.make("payments-api"),
          RepositoryName.make("risk-engine")
        ])
        assert.strictEqual(page.nextToken, "repositories-page-2")
      })
    ))

  it.effect("rejects malformed repository discovery output", () =>
    runWithProvider(
      baseProvider({ listRepositoriesPage: () => Effect.succeed({ repositories: [{ repositoryName: "" }] }) }),
      Effect.gen(function*() {
        const client = yield* CodeCommitReadClient
        const result = yield* client.listRepositoriesPage({ account, nextToken: null }).pipe(Effect.result)
        assert.isTrue(Result.isFailure(result))
        if (Result.isFailure(result)) assert.instanceOf(result.failure, CodeCommitMalformedResponseError)
      })
    ))

  it.effect("reads one immutable blob through the bounded public model", () =>
    runWithProvider(
      baseProvider(),
      Effect.gen(function*() {
        const client = yield* CodeCommitReadClient
        const blob = yield* client.getBlob({
          account,
          repositoryName: "payments-api",
          blobId: "blob-head"
        })

        assert.strictEqual(blob.blobId, "blob-head")
        assert.strictEqual(blob.byteLength, 3)
        assert.deepStrictEqual(blob.bytes, new Uint8Array([1, 2, 3]))
      })
    ))

  it.effect("names a commit by its message's first line and when it was committed", () =>
    runWithProvider(
      baseProvider(),
      Effect.gen(function*() {
        const client = yield* CodeCommitReadClient
        const summary = yield* client.getCommit({ account, repositoryName: "payments-api", commitId: "c41e7a2" })

        assert.strictEqual(summary.commitId, "c41e7a2")
        assert.strictEqual(summary.title, "Restore the draft on reconnect")
        assert.strictEqual(DateTime.toEpochMillis(summary.committedAt), 1760705400_000)
      })
    ))

  it.effect("keeps a commit with an empty message, without a title", () =>
    runWithProvider(
      baseProvider({ getCommit: ({ commitId }) => Effect.succeed(commitResponse(commitId, "  \n\n")) }),
      Effect.gen(function*() {
        const client = yield* CodeCommitReadClient
        const summary = yield* client.getCommit({ account, repositoryName: "payments-api", commitId: "c41e7a2" })
        assert.isNull(summary.title)
      })
    ))

  it.effect("rejects a commit whose committer date is not a git timestamp", () =>
    runWithProvider(
      baseProvider({
        getCommit: ({ commitId }) =>
          Effect.succeed({ commit: { commitId, message: "Title", committer: { date: "yesterday" } } })
      }),
      Effect.gen(function*() {
        const client = yield* CodeCommitReadClient
        const result = yield* client.getCommit({ account, repositoryName: "payments-api", commitId: "c41e7a2" }).pipe(
          Effect.result
        )
        assert.isTrue(Result.isFailure(result))
        if (Result.isFailure(result)) assert.instanceOf(result.failure, CodeCommitMalformedResponseError)
      })
    ))

  it.effect.each(["CommitDoesNotExistException", "CommitIdDoesNotExistException"])(
    "retains a missing commit (%s) as a typed not-found read failure",
    (tag) =>
      runWithProvider(
        baseProvider({
          getCommit: () =>
            Effect.fail(
              new AwsApiError({
                operation: "getCommit",
                profile: account.profile,
                region: account.region,
                cause: { _tag: tag }
              })
            )
        }),
        Effect.gen(function*() {
          const client = yield* CodeCommitReadClient
          const result = yield* client.getCommit({ account, repositoryName: "payments-api", commitId: "c41e7a2" }).pipe(
            Effect.result
          )
          assert.isTrue(Result.isFailure(result))
          if (Result.isFailure(result)) assert.instanceOf(result.failure, CodeCommitReadNotFoundError)
        })
      )
  )

  it.effect("rejects blob bytes above the read-client bound with exact metadata", () =>
    runWithProvider(
      baseProvider({
        getBlob: () => Effect.succeed({ content: new Uint8Array(CODECOMMIT_BLOB_MAXIMUM_BYTES + 1) })
      }),
      Effect.gen(function*() {
        const client = yield* CodeCommitReadClient
        const result = yield* client.getBlob({
          account,
          repositoryName: "payments-api",
          blobId: "blob-oversized"
        }).pipe(Effect.result)

        assert.isTrue(Result.isFailure(result))
        if (Result.isFailure(result)) {
          assert.instanceOf(result.failure, CodeCommitBlobTooLargeError)
          if (Predicate.isTagged(result.failure, "CodeCommitBlobTooLargeError")) {
            assert.strictEqual(result.failure.source, "read-client")
            assert.strictEqual(result.failure.actualBytes, CODECOMMIT_BLOB_MAXIMUM_BYTES + 1)
          }
        }
      })
    ))

  it.effect("preserves the provider blob limit as a typed size outcome", () =>
    runWithProvider(
      baseProvider({
        getBlob: () =>
          Effect.fail(
            new AwsApiError({
              operation: "getBlob",
              profile: account.profile,
              region: account.region,
              cause: { _tag: "FileTooLargeException" }
            })
          )
      }),
      Effect.gen(function*() {
        const client = yield* CodeCommitReadClient
        const result = yield* client.getBlob({
          account,
          repositoryName: "payments-api",
          blobId: "blob-provider-limited"
        }).pipe(Effect.result)

        assert.isTrue(Result.isFailure(result))
        if (Result.isFailure(result)) {
          assert.instanceOf(result.failure, CodeCommitBlobTooLargeError)
          if (Predicate.isTagged(result.failure, "CodeCommitBlobTooLargeError")) {
            assert.strictEqual(result.failure.source, "provider")
            assert.strictEqual(result.failure.actualBytes, null)
          }
        }
      })
    ))

  it.effect("rejects malformed blob content before it reaches callers", () =>
    runWithProvider(
      baseProvider({ getBlob: () => Effect.succeed({ content: "not-bytes" }) }),
      Effect.gen(function*() {
        const client = yield* CodeCommitReadClient
        const result = yield* client.getBlob({
          account,
          repositoryName: "payments-api",
          blobId: "blob-malformed"
        }).pipe(Effect.result)

        assert.isTrue(Result.isFailure(result))
        if (Result.isFailure(result)) assert.instanceOf(result.failure, CodeCommitMalformedResponseError)
      })
    ))

  it.effect("never writes raw blob bytes into logs when a blob response fails schema decode", () =>
    Effect.gen(function*() {
      // Blob content is raw repository file data; a schema-decode failure must not
      // leak the rejected value into logs, unlike diagnostic metadata operations.
      const secret = "AKIA-super-secret-blob-payload"
      const messages: Array<unknown> = []
      const logger = Logger.make<unknown, void>((entry) => {
        messages.push(entry.message)
      })
      const result = yield* runWithProvider(
        baseProvider({ getBlob: () => Effect.succeed({ content: secret }) }),
        Effect.gen(function*() {
          const client = yield* CodeCommitReadClient
          return yield* client.getBlob({ account, repositoryName: "payments-api", blobId: "blob-secret" }).pipe(
            Effect.result
          )
        })
      ).pipe(Effect.withLogger(logger))

      assert.isTrue(Result.isFailure(result))
      const logged = messages.map((message) => String(message)).join("\n")
      assert.notInclude(logged, secret)
      assert.include(logged, "get-blob")
    }))

  it.effect("interrupts an in-flight blob provider read", () =>
    Effect.gen(function*() {
      const entered = yield* Deferred.make<void>()
      const interrupted = yield* Ref.make(false)
      const provider = baseProvider({
        getBlob: () =>
          Deferred.succeed(entered, undefined).pipe(
            Effect.andThen(Effect.never),
            Effect.onInterrupt(() => Ref.set(interrupted, true))
          )
      })
      const fiber = yield* runWithProvider(
        provider,
        Effect.gen(function*() {
          const client = yield* CodeCommitReadClient
          return yield* client.getBlob({
            account,
            repositoryName: "payments-api",
            blobId: "blob-cancelled"
          }).pipe(Effect.forkChild)
        })
      )
      yield* Deferred.await(entered)
      yield* Fiber.interrupt(fiber)

      assert.isTrue(yield* Ref.get(interrupted))
    }))

  it.effect("decodes immutable pull request revisions from fake provider responses", () =>
    runWithProvider(
      baseProvider(),
      Effect.gen(function*() {
        const client = yield* CodeCommitReadClient
        const page = yield* client.listPullRequestsPage({
          account,
          repositoryName: "payments-api",
          status: "OPEN",
          nextToken: null
        })

        assert.strictEqual(page.nextToken, "next-pr-page")
        assert.strictEqual(page.pullRequests.length, 1)
        assert.strictEqual(page.pullRequests[0]?.revisionId, "revision-17")
        assert.strictEqual(page.pullRequests[0]?.sourceCommit, "head-commit-17")
        assert.strictEqual(page.pullRequests[0]?.destinationCommit, "base-commit-17")
        assert.strictEqual(page.pullRequests[0]?.mergeBase, "merge-base-17")
      })
    ))

  it.effect("normalizes untrimmed provider pull request titles instead of rejecting them", () =>
    runWithProvider(
      baseProvider({
        getPullRequest: ({ pullRequestId }) =>
          Effect.succeed({
            pullRequest: {
              ...pullRequestResponse(pullRequestId).pullRequest,
              title: "chore(ENG-6255): patch dependency vulnerabilities\n"
            }
          })
      }),
      Effect.gen(function*() {
        const client = yield* CodeCommitReadClient
        const revision = yield* client.getPullRequest({ account, pullRequestId: "17" })
        assert.strictEqual(revision.title, "chore(ENG-6255): patch dependency vulnerabilities")
      })
    ))

  it.effect("decodes a pull request whose author identity the provider omitted", () =>
    runWithProvider(
      baseProvider({
        getPullRequest: ({ pullRequestId }) => {
          const { authorArn: _omitted, ...pullRequest } = pullRequestResponse(pullRequestId).pullRequest
          return Effect.succeed({ pullRequest })
        }
      }),
      Effect.gen(function*() {
        const client = yield* CodeCommitReadClient
        const revision = yield* client.getPullRequest({ account, pullRequestId: "17" })
        assert.strictEqual(revision.authorArn, null)
      })
    ))

  it.effect("paginates every changed file and preserves paths, blobs, modes, and renames", () =>
    Effect.gen(function*() {
      const requestedTokens = yield* Ref.make<ReadonlyArray<string | null>>([])
      const requestedPageLimits = yield* Ref.make<ReadonlyArray<number>>([])
      const provider = baseProvider({
        getDifferencesPage: (request) =>
          Effect.all([
            Ref.update(requestedTokens, (tokens) => [...tokens, request.nextToken]),
            Ref.update(requestedPageLimits, (limits) => [...limits, request.maximumResults])
          ]).pipe(
            Effect.as(
              request.nextToken === null
                ? {
                  differences: [
                    {
                      changeType: "A",
                      afterBlob: { blobId: "blob-added", path: " src/added.ts ", mode: "100644" }
                    },
                    {
                      changeType: "M",
                      beforeBlob: { blobId: "blob-old", path: "src/old-name.ts", mode: "100644" },
                      afterBlob: { blobId: "blob-new", path: "src/new-name.ts", mode: "100755" }
                    }
                  ],
                  NextToken: "diff-page-2"
                }
                : {
                  differences: [{
                    changeType: "D",
                    beforeBlob: { blobId: "blob-deleted", path: "src/deleted.ts", mode: "100644" }
                  }]
                }
            )
          )
      })

      const files = yield* runWithProvider(
        provider,
        Effect.gen(function*() {
          const client = yield* CodeCommitReadClient
          return yield* client.streamChangedFiles({
            account,
            repositoryName: "payments-api",
            beforeCommitSpecifier: "base-commit-17",
            afterCommitSpecifier: "head-commit-17"
          }).pipe(Stream.runCollect)
        })
      )

      assert.deepStrictEqual(yield* Ref.get(requestedTokens), [null, "diff-page-2"])
      assert.deepStrictEqual(yield* Ref.get(requestedPageLimits), [100, 100])
      assert.deepStrictEqual(files.map(({ status }) => status), ["added", "renamed", "deleted"])
      assert.strictEqual(files[0]?.after?.path, " src/added.ts ")
      assert.strictEqual(files[1]?.before?.path, "src/old-name.ts")
      assert.strictEqual(files[1]?.after?.path, "src/new-name.ts")
      assert.strictEqual(files[1]?.before?.blobId, "blob-old")
      assert.strictEqual(files[1]?.after?.mode, "100755")
    }))

  it.effect("fails pull request and changed-file streams whose provider repeats a page token", () =>
    Effect.gen(function*() {
      const provider = baseProvider({
        listPullRequestsPage: () => Effect.succeed({ pullRequestIds: ["17"], nextToken: "p2" }),
        getDifferencesPage: () => Effect.succeed({ differences: [], NextToken: "dup" })
      })
      const failures = yield* runWithProvider(
        provider,
        Effect.gen(function*() {
          const client = yield* CodeCommitReadClient
          const pullRequests = yield* client
            .streamPullRequests({ account, repositoryName: "payments-api", status: "OPEN" })
            .pipe(Stream.runCollect, Effect.flip)
          const files = yield* client
            .streamChangedFiles({
              account,
              repositoryName: "payments-api",
              beforeCommitSpecifier: "base-commit-17",
              afterCommitSpecifier: "head-commit-17"
            })
            .pipe(Stream.runCollect, Effect.flip)
          return [pullRequests, files]
        })
      )
      for (const failure of failures) {
        assert.strictEqual(failure._tag, "CodeCommitMalformedResponseError")
        assert.strictEqual(
          failure._tag === "CodeCommitMalformedResponseError" ? failure.diagnosticCode : undefined,
          "repeated-page-token"
        )
      }
    }))

  it.effect("streams every open pull request across distinct page tokens", () =>
    Effect.gen(function*() {
      const pullRequests = yield* runWithProvider(
        baseProvider({
          listPullRequestsPage: ({ nextToken }) =>
            Effect.succeed(
              nextToken === null ? { pullRequestIds: ["17"], nextToken: "p2" } : { pullRequestIds: ["18"] }
            )
        }),
        Effect.gen(function*() {
          const client = yield* CodeCommitReadClient
          return yield* client
            .streamPullRequests({ account, repositoryName: "payments-api", status: "OPEN" })
            .pipe(Stream.runCollect)
        })
      )
      assert.deepStrictEqual(pullRequests.map(({ pullRequestId }) => pullRequestId), ["17", "18"])
    }))

  it.effect("fails malformed provider responses in the typed error channel", () =>
    runWithProvider(
      baseProvider({
        getPullRequest: () =>
          Effect.succeed({
            pullRequest: {
              ...pullRequestResponse().pullRequest,
              pullRequestTargets: [{
                repositoryName: "payments-api",
                sourceReference: "refs/heads/feature/read-adapter",
                destinationReference: "refs/heads/main",
                destinationCommit: "base-commit-17"
              }]
            }
          })
      }),
      Effect.gen(function*() {
        const client = yield* CodeCommitReadClient
        const result = yield* client.getPullRequest({ account, pullRequestId: "17" }).pipe(Effect.result)
        assert.isTrue(Result.isFailure(result))
        if (Result.isFailure(result)) assert.instanceOf(result.failure, CodeCommitMalformedResponseError)
      })
    ))

  it.effect("rejects multi-target pull requests before selecting a partial revision", () =>
    runWithProvider(
      baseProvider({
        getPullRequest: () =>
          Effect.succeed({
            pullRequest: {
              ...pullRequestResponse().pullRequest,
              pullRequestTargets: [
                {
                  repositoryName: "payments-api",
                  sourceReference: "refs/heads/feature/read-adapter",
                  destinationReference: "refs/heads/main",
                  sourceCommit: "head-commit-17",
                  destinationCommit: "base-commit-17",
                  mergeBase: "merge-base-17"
                },
                {
                  repositoryName: "payments-api",
                  sourceReference: "refs/heads/feature/read-adapter",
                  destinationReference: "refs/heads/release",
                  sourceCommit: "release-head-commit-17",
                  destinationCommit: "release-base-commit-17",
                  mergeBase: "release-merge-base-17"
                }
              ]
            }
          })
      }),
      Effect.gen(function*() {
        const client = yield* CodeCommitReadClient
        const result = yield* client.getPullRequest({ account, pullRequestId: "17" }).pipe(Effect.result)
        assert.isTrue(Result.isFailure(result))
        if (Result.isFailure(result)) assert.instanceOf(result.failure, CodeCommitMalformedResponseError)
      })
    ))

  it.effect("retains repository absence as a typed not-found read failure", () =>
    runWithProvider(
      baseProvider({
        getPullRequest: () =>
          Effect.fail(
            new AwsApiError({
              operation: "getPullRequest",
              profile: account.profile,
              region: account.region,
              cause: { _tag: "RepositoryDoesNotExistException" }
            })
          )
      }),
      Effect.gen(function*() {
        const client = yield* CodeCommitReadClient
        const result = yield* client.getPullRequest({ account, pullRequestId: "17" }).pipe(Effect.result)
        assert.isTrue(Result.isFailure(result))
        if (Result.isFailure(result)) assert.instanceOf(result.failure, CodeCommitReadNotFoundError)
      })
    ))

  it.effect("rejects provider pages that exceed the requested bound", () =>
    runWithProvider(
      baseProvider({
        getDifferencesPage: () =>
          Effect.succeed({
            differences: Array.from({ length: 101 }, (_, index) => ({
              changeType: "A",
              afterBlob: { blobId: `blob-${index}`, path: `src/${index}.ts`, mode: "100644" }
            }))
          })
      }),
      Effect.gen(function*() {
        const client = yield* CodeCommitReadClient
        const result = yield* client.getChangedFilesPage({
          account,
          repositoryName: "payments-api",
          beforeCommitSpecifier: "base-commit-17",
          afterCommitSpecifier: "head-commit-17",
          nextToken: null
        }).pipe(Effect.result)
        assert.isTrue(Result.isFailure(result))
        if (Result.isFailure(result)) assert.instanceOf(result.failure, CodeCommitMalformedResponseError)
      })
    ))

  it.effect("interrupts an in-flight provider page before requesting further work", () =>
    Effect.gen(function*() {
      const secondPageEntered = yield* Deferred.make<void>()
      const interrupted = yield* Ref.make(false)
      const provider = baseProvider({
        getDifferencesPage: (request) =>
          request.nextToken === null
            ? Effect.succeed({
              differences: [{
                changeType: "A",
                afterBlob: { blobId: "blob-added", path: "src/added.ts", mode: "100644" }
              }],
              NextToken: "diff-page-2"
            })
            : Deferred.succeed(secondPageEntered, undefined).pipe(
              Effect.andThen(Effect.never),
              Effect.onInterrupt(() => Ref.set(interrupted, true))
            )
      })
      const fiber = yield* runWithProvider(
        provider,
        Effect.gen(function*() {
          const client = yield* CodeCommitReadClient
          return yield* client.streamChangedFiles({
            account,
            repositoryName: "payments-api",
            beforeCommitSpecifier: "base-commit-17",
            afterCommitSpecifier: "head-commit-17"
          }).pipe(Stream.runDrain, Effect.forkChild)
        })
      )
      yield* Deferred.await(secondPageEntered)
      yield* Fiber.interrupt(fiber)

      assert.isTrue(yield* Ref.get(interrupted))
    }))

  describe("approval rules", () => {
    const withRules = (approvalRules: ReadonlyArray<unknown>) =>
      baseProvider({
        getPullRequest: ({ pullRequestId }) => {
          const response = pullRequestResponse(pullRequestId)
          return Effect.succeed({ pullRequest: { ...response.pullRequest, approvalRules } })
        }
      })

    it.effect("decodes pool members, counts and template names as CodeCommit stores them", () =>
      runWithProvider(
        withRules([
          {
            approvalRuleId: "rule-1",
            approvalRuleName: "two-reviewers",
            approvalRuleContent: JSON.stringify({
              Version: "2018-11-08",
              Statements: [{
                Type: "Approvers",
                NumberOfApprovalsNeeded: 2,
                ApprovalPoolMembers: [
                  "arn:aws:sts::123456789012:assumed-role/Developer/bob",
                  "arn:aws:sts::123456789012:assumed-role/Lead/*"
                ]
              }]
            }),
            originApprovalRuleTemplate: { approvalRuleTemplateId: "t-1", approvalRuleTemplateName: "team-default" }
          },
          {
            approvalRuleId: "rule-2",
            approvalRuleName: "anyone",
            // Read back from AWS: a single member as a bare string and the count as a numeric string.
            approvalRuleContent: "{\"Statements\":[{\"NumberOfApprovalsNeeded\":\"1\",\"ApprovalPoolMembers\":\"*\"}]}"
          }
        ]),
        Effect.gen(function*() {
          const client = yield* CodeCommitReadClient
          const pullRequest = yield* client.getPullRequest({ account, pullRequestId: "17" })
          assert.deepStrictEqual(
            pullRequest.approvalRules.map((rule) => ({
              id: rule.approvalRuleId,
              name: rule.approvalRuleName,
              required: rule.requiredApprovals,
              pool: rule.poolMemberArns,
              template: rule.templateName
            })),
            [
              {
                id: "rule-1",
                name: "two-reviewers",
                required: 2,
                pool: [
                  "arn:aws:sts::123456789012:assumed-role/Developer/bob",
                  "arn:aws:sts::123456789012:assumed-role/Lead/*"
                ],
                template: "team-default"
              },
              { id: "rule-2", name: "anyone", required: 1, pool: ["*"], template: null }
            ]
          )
        })
      ))

    it("decodes a revision encoded before approval rules existed", () => {
      const encoded = Schema.encodeSync(CodeCommitPullRequestRevision)(
        new CodeCommitPullRequestRevision({
          pullRequestId: PullRequestId.make("17"),
          revisionId: "revision-17",
          repositoryName: RepositoryName.make("payments-api"),
          title: "Preserve exact revisions",
          authorArn: null,
          status: "OPEN",
          sourceReference: "refs/heads/feature",
          destinationReference: "refs/heads/main",
          sourceCommit: CodeCommitCommitId.make("head"),
          destinationCommit: CodeCommitCommitId.make("base"),
          mergeBase: null,
          creationDate: new Date("2026-07-16T08:00:00.000Z"),
          lastActivityDate: new Date("2026-07-16T09:00:00.000Z")
        })
      )
      const { approvalRules: _dropped, ...beforeTheField } = encoded
      assert.deepStrictEqual(Schema.decodeUnknownSync(CodeCommitPullRequestRevision)(beforeTheField).approvalRules, [])
    })

    it.effect("reads a pull request without approval rules as an empty list", () =>
      runWithProvider(
        baseProvider(),
        Effect.gen(function*() {
          const client = yield* CodeCommitReadClient
          const pullRequest = yield* client.getPullRequest({ account, pullRequestId: "17" })
          assert.deepStrictEqual(pullRequest.approvalRules, [])
        })
      ))

    const brokenRuleContents: ReadonlyArray<readonly [label: string, content: string]> = [
      ["content that is not JSON", "{not json"],
      ["a count that is not a whole number", "{\"Statements\":[{\"NumberOfApprovalsNeeded\":\"two\"}]}"],
      ["a statement without a count", "{\"Statements\":[{\"ApprovalPoolMembers\":[\"*\"]}]}"],
      ["no statements", "{}"],
      ["an empty statement list", "{\"Statements\":[]}"],
      ["a blank count", "{\"Statements\":[{\"NumberOfApprovalsNeeded\":\"\"}]}"],
      ["a whitespace count", "{\"Statements\":[{\"NumberOfApprovalsNeeded\":\"   \"}]}"]
    ]
    for (const [label, content] of brokenRuleContents) {
      it.effect(`rejects a rule with ${label}`, () =>
        runWithProvider(
          withRules([{ approvalRuleId: "rule-1", approvalRuleName: "broken", approvalRuleContent: content }]),
          Effect.gen(function*() {
            const client = yield* CodeCommitReadClient
            const result = yield* client.getPullRequest({ account, pullRequestId: "17" }).pipe(Effect.result)
            assert.isTrue(Result.isFailure(result))
            if (Result.isFailure(result)) assert.instanceOf(result.failure, CodeCommitMalformedResponseError)
          })
        ))
    }
  })
})
