import * as NodeCrypto from "@effect/platform-node/NodeCrypto"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, describe, it } from "@effect/vitest"
import {
  AgentContextFingerprint,
  AgentProviderId,
  type AgentRuntimeEvent,
  type DeterministicLanguageModelTurn,
  makeAgentRuntime,
  makeDeterministicLanguageModel
} from "@knpkv/ai-runtime"
import { Config, Effect, FileSystem, Layer, Path, Result, Schema, Stream, Tracer } from "effect"
import * as LanguageModel from "effect/ai/LanguageModel"
import type * as Response from "effect/ai/Response"
import * as ChildProcess from "effect/process/ChildProcess"
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner"

import * as Predicate from "effect/Predicate"
import { deflateSync } from "node:zlib"
import {
  AgentModelId,
  DurableAgentProviderId,
  type ReviewAgentProfile,
  ReviewAgentProfileId
} from "../../src/api/agent.js"
import { AgentThreadId, JobId, PluginConnectionId, ReleaseId, WorkspaceId } from "../../src/domain/identifiers.js"
import {
  MAXIMUM_PR_REVIEW_REPORT_BYTES,
  PrReviewOrientation,
  PrReviewPath,
  type PrReviewSubject,
  PrReviewSuggestionDraft
} from "../../src/domain/prReview.js"
import { UtcTimestamp } from "../../src/domain/utcTimestamp.js"
import { AgentRuntimeRegistry } from "../../src/server/agent/AgentRuntimeRegistry.js"
import {
  makePrReviewRevisionReader,
  type PrReviewRevisionReader,
  PrReviewRevisionReadError
} from "../../src/server/agent/internal/PrReviewRevisionReader.js"
import {
  PrReviewCommandArtifactHandle,
  PrReviewCommandArtifactId,
  type PrReviewSandboxCommandResult,
  type PrReviewSandboxSession,
  PrReviewSandboxSessionError,
  type PrReviewSandboxSessionRequest,
  PrReviewSandboxSessions
} from "../../src/server/agent/internal/PrReviewSandboxSession.js"
import {
  PrReviewTaskExecutor,
  prReviewTaskExecutorLayer
} from "../../src/server/agent/internal/PrReviewTaskExecutor.js"
import { makeBoundedPage, PrReviewThreadHistory } from "../../src/server/agent/internal/PrReviewThreadHistory.js"
import {
  AgentAttemptSequence,
  AgentEventCursor,
  AgentJobPrompt,
  AgentLeaseOwner,
  AgentLeaseToken,
  AgentThreadEvent,
  type ClaimedAgentJob,
  EMPTY_PR_REVIEW_THREAD_CONTEXT,
  PrReviewThreadContextSnapshot
} from "../../src/server/persistence/repositories/agentJobModels.js"
import { pageReviewCommandArtifactBytes } from "../../src/server/persistence/repositories/reviewCommandArtifactRepository.js"

const WORKSPACE_ID = WorkspaceId.make("01890f6f-6d6a-7cc0-98d2-000000000021")
const RELEASE_ID = ReleaseId.make("01890f6f-6d6a-7cc0-98d2-000000000031")
const THREAD_ID = AgentThreadId.make("01890f6f-6d6a-7cc0-98d2-000000000041")
const JOB_ID = JobId.make("01890f6f-6d6a-7cc0-98d2-000000000051")
const PLUGIN_CONNECTION_ID = PluginConnectionId.make("01890f6f-6d6a-7cc0-98d2-000000000052")
const PROVIDER_ID = AgentProviderId.make("deterministic-review")
const DURABLE_PROVIDER_ID = DurableAgentProviderId.make("deterministic-review")
const MODEL_ID = AgentModelId.make("review-model")
const PROFILE_ID = ReviewAgentProfileId.make("deterministic-review:review-model:sbx")
const REVIEW_PROFILE: ReviewAgentProfile = {
  profileId: PROFILE_ID,
  label: "Deterministic full-project review",
  budgetMillis: 120_000,
  networkAccess: "blocked",
  sandbox: "sbx"
}
const NATIVE_PROVIDER_ID = AgentProviderId.make("codex")
const NATIVE_DURABLE_PROVIDER_ID = DurableAgentProviderId.make("codex")
const NATIVE_MODEL_ID = AgentModelId.make("configured-default")
const NATIVE_REVIEW_PROFILE: ReviewAgentProfile = {
  profileId: ReviewAgentProfileId.make("codex:configured-default:sbx"),
  label: "Full-project review · codex · configured-default",
  budgetMillis: 60_000,
  networkAccess: "provider-enabled",
  sandbox: "sbx"
}
const NATIVE_CLAUDE_PROVIDER_ID = AgentProviderId.make("claude")
const NATIVE_CLAUDE_DURABLE_PROVIDER_ID = DurableAgentProviderId.make("claude")
const NATIVE_CLAUDE_MODEL_ID = AgentModelId.make("default")
const NATIVE_CLAUDE_REVIEW_PROFILE: ReviewAgentProfile = {
  profileId: ReviewAgentProfileId.make("claude:default:sbx"),
  label: "Full-project review · claude · default",
  budgetMillis: 120_000,
  networkAccess: "provider-enabled",
  sandbox: "sbx"
}
const HEAD_REVISION = "2".repeat(40)
const FINGERPRINT = AgentContextFingerprint.make(`sha256:${"a".repeat(64)}`)
const LEASE_TOKEN = AgentLeaseToken.make("b".repeat(64))
const LEASE_EXPIRES_AT = Schema.decodeSync(UtcTimestamp)("2026-07-24T10:05:00.000Z")
const EVIDENCE_PATH = "packages/control-center/src/review.ts"
const EVIDENCE_EXCERPT = "const unsafe = true"
const EXECUTOR_PROMPT_CANARY = "executor-prompt-canary-e06f278f"
const TOOL_QUERY_CANARY = "tool-query-canary-4a78db98"
const REPLACEMENT_PATCH_CANARY = "replacement-patch-canary-116ce036"

const subject = {
  providerId: "codecommit",
  repository: "control-center",
  pullRequestId: "276",
  baseRevision: "1".repeat(40),
  headRevision: HEAD_REVISION
} satisfies PrReviewSubject

const claim = {
  workspaceId: WORKSPACE_ID,
  releaseId: RELEASE_ID,
  threadId: THREAD_ID,
  jobId: JOB_ID,
  attemptSequence: AgentAttemptSequence.make(1),
  leaseOwner: AgentLeaseOwner.make("review-worker"),
  leaseToken: LEASE_TOKEN,
  leaseExpiresAt: LEASE_EXPIRES_AT,
  providerId: PROVIDER_ID,
  model: MODEL_ID,
  access: "read-only",
  prompt: "Review the immutable pull request.",
  context: {
    workspaceId: WORKSPACE_ID,
    releaseId: RELEASE_ID,
    subjectRevision: HEAD_REVISION,
    fingerprint: FINGERPRINT,
    task: {
      _tag: "pr-review",
      pluginConnectionId: PLUGIN_CONNECTION_ID,
      subject,
      reviewProfile: REVIEW_PROFILE,
      context: EMPTY_PR_REVIEW_THREAD_CONTEXT
    }
  },
  sessionRef: null,
  cancellationRequested: false
} satisfies ClaimedAgentJob

const suggestion = Schema.decodeUnknownSync(PrReviewSuggestionDraft)({
  title: "Reject unsafe review configuration",
  severity: "P2",
  problem: "An unsafe value is enabled.",
  impact: "The production review path can accept unsafe state.",
  evidence: {
    path: EVIDENCE_PATH,
    startLine: 42,
    endLine: 42,
    excerpt: EVIDENCE_EXCERPT
  },
  recommendation: "Replace the unsafe value with a validated configuration.",
  anchor: {
    _tag: "line",
    path: EVIDENCE_PATH,
    line: 42
  },
  relatedLocations: [],
  confidence: {
    level: "high",
    reason: "The exact added line enables the unsafe state."
  },
  prevention: {
    summary: "Exercise the configuration boundary.",
    enforcement: "test",
    existingRuleOrConfig: "PR review task executor suite",
    recurrenceEvidence: "The configuration boundary is shared by every provider-backed review run.",
    targetFile: "packages/control-center/test/agent/pr-review-task-executor.test.ts",
    sourcePaths: [EVIDENCE_PATH],
    matcherOrInvariant: "Unsafe review configuration cannot be enabled.",
    invalidFixture: "const unsafe = true",
    validFixture: "const unsafe = false",
    boundary: "Nearby validated configuration remains accepted."
  }
})

const usage = {
  inputTokens: {
    cacheRead: undefined,
    cacheWrite: undefined,
    total: 12,
    uncached: 12
  },
  outputTokens: {
    reasoning: undefined,
    text: 4,
    total: 4
  }
}

const response = (
  ...parts: ReadonlyArray<Response.PartEncoded>
): ReadonlyArray<Response.PartEncoded> => [
  ...parts,
  {
    reason: "stop",
    response: undefined,
    type: "finish",
    usage
  }
]

const completeScript = (
  report: Readonly<Record<string, Schema.Json>> = {
    schemaVersion: 3,
    completion: { status: "complete" },
    orientation: null,
    suggestions: [suggestion],
    notes: []
  },
  reviewSubject: PrReviewSubject = subject
): ReadonlyArray<DeterministicLanguageModelTurn> => [
  {
    _tag: "response",
    parts: response({
      id: "list-project",
      name: "ReviewListFiles",
      params: { path: "." },
      type: "tool-call"
    })
  },
  {
    _tag: "response",
    parts: response({
      id: "read-instructions",
      name: "ReviewRunCommand",
      params: { command: `git show ${reviewSubject.baseRevision}:AGENTS.md` },
      type: "tool-call"
    })
  },
  {
    _tag: "response",
    parts: response({
      id: "inspect-diff",
      name: "ReviewRunCommand",
      params: {
        command: `git diff --stat ${reviewSubject.baseRevision} ${reviewSubject.headRevision}`
      },
      type: "tool-call"
    })
  },
  {
    _tag: "response",
    parts: response({
      text: JSON.stringify({ orientation: null, ...report }),
      type: "text"
    })
  }
]

const output = (
  stdout = "",
  exitCode = 0
): PrReviewSandboxCommandResult => ({
  exitCode,
  stderr: {
    artifact: null,
    byteLength: 0,
    text: "",
    truncated: false
  },
  stdout: {
    artifact: null,
    byteLength: new TextEncoder().encode(stdout).byteLength,
    text: stdout,
    truncated: false
  }
})

const failedOutput = (
  stderr: string,
  exitCode = 1
): PrReviewSandboxCommandResult => ({
  exitCode,
  stderr: {
    artifact: null,
    byteLength: new TextEncoder().encode(stderr).byteLength,
    text: stderr,
    truncated: false
  },
  stdout: {
    artifact: null,
    byteLength: 0,
    text: "",
    truncated: false
  }
})

const runShellCommand = (
  cwd: string,
  command: string
): Effect.Effect<PrReviewSandboxCommandResult, never> =>
  Effect.scoped(
    Effect.gen(function*() {
      const executablePath = yield* Config.String("PATH")
      const handle = yield* ChildProcess.make("sh", ["-c", command], {
        cwd,
        env: {
          GIT_CONFIG_GLOBAL: "/dev/null",
          GIT_CONFIG_NOSYSTEM: "1",
          HOME: "/nonexistent",
          LANG: "C",
          LC_ALL: "C",
          PATH: executablePath
        },
        extendEnv: false,
        stderr: "pipe",
        stdin: "ignore",
        stdout: "pipe"
      })
      const [exitCode, stderr, stdout] = yield* Effect.all([
        handle.exitCode,
        handle.stderr.pipe(Stream.decodeText(), Stream.mkString),
        handle.stdout.pipe(Stream.decodeText(), Stream.mkString)
      ], { concurrency: "unbounded" })
      return {
        exitCode: Number(exitCode),
        stderr: {
          artifact: null,
          byteLength: new TextEncoder().encode(stderr).byteLength,
          text: stderr,
          truncated: false
        },
        stdout: {
          artifact: null,
          byteLength: new TextEncoder().encode(stdout).byteLength,
          text: stdout,
          truncated: false
        }
      }
    })
  ).pipe(
    Effect.orDie,
    // @effect-diagnostics-next-line strictEffectProvide:off
    Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))
  )

interface SessionObservation {
  readonly commands: Array<string>
  readonly operations: Array<string>
  readonly requests: Array<unknown>
}

const SessionSetupRequestObservation = Schema.Struct({
  reviewExecution: Schema.optionalKey(Schema.String)
})

const NativeReviewRequestObservation = Schema.Struct({
  executable: Schema.optionalKey(Schema.String),
  maximumDurationMillis: Schema.optionalKey(Schema.Number),
  model: Schema.optionalKey(Schema.String),
  outputSchema: Schema.optionalKey(Schema.String),
  prompt: Schema.optionalKey(Schema.String)
})

const assertSharedNativeReviewContract = (
  request: Schema.Schema.Type<typeof NativeReviewRequestObservation>
): void => {
  assert.include(request.prompt ?? "", "control-center-review-base")
  assert.isAbove(request.maximumDurationMillis ?? 0, 0)
  assert.include(request.outputSchema ?? "", "\"schemaVersion\"")
  assert.notInclude(request.outputSchema ?? "", "\"allOf\"")
  assert.notInclude(request.outputSchema ?? "", "\"uniqueItems\"")
  assert.include(request.outputSchema ?? "", "\"minLength\":1")
  assert.include(request.outputSchema ?? "", "\"prevention\":{\"anyOf\"")
  assert.include(request.outputSchema ?? "", "\"replacement\":{\"anyOf\"")
  assert.include(request.outputSchema ?? "", "\"prevention\",\"replacement\",\"anchor\"")
  assert.include(request.outputSchema ?? "", "\"orientation\"")
  assert.include(
    request.outputSchema ?? "",
    "\"required\":[\"schemaVersion\",\"completion\",\"orientation\",\"suggestions\",\"notes\"]"
  )
}

// Records each host-side revision read in `observation.commands` as a readable line.
const recordRevisions = (
  observation: SessionObservation,
  reader: PrReviewRevisionReader
): PrReviewRevisionReader => {
  const record = (command: string) => Effect.sync(() => observation.commands.push(command))
  return {
    objectType: (revision, path) =>
      record(`revisions.objectType ${revision}:${path}`).pipe(Effect.andThen(reader.objectType(revision, path))),
    blob: (revision, path) =>
      record(`revisions.blob ${revision}:${path}`).pipe(Effect.andThen(reader.blob(revision, path))),
    diff: (input) =>
      record(
        `revisions.diff ${input.base}..${input.head} renames=${String(input.findRenames)} -- ${input.paths.join(" ")}`
      )
        .pipe(Effect.andThen(reader.diff(input))),
    renamedFrom: (input) =>
      record(`revisions.renamedFrom ${input.base}..${input.head} -- ${input.path}`).pipe(
        Effect.andThen(reader.renamedFrom(input))
      ),
    patchApplies: (revision, patch) =>
      record(`revisions.patchApplies ${revision}`).pipe(Effect.andThen(reader.patchApplies(revision, patch)))
  }
}

/**
 * A session whose contained commands run in `cwd` and whose revision reads use the host reader over
 * `revisionRoot` (the same checkout unless a test separates the sandbox copy from the host source).
 */
const makeRealGitSessionLayer = Effect.fnUntraced(function*(
  observation: SessionObservation,
  cwd: string,
  baseRevision: string,
  headRevision: string,
  revisionRoot: string = cwd
) {
  const revisions = recordRevisions(
    observation,
    makePrReviewRevisionReader(
      yield* ChildProcessSpawner.ChildProcessSpawner,
      yield* FileSystem.FileSystem,
      yield* Path.Path,
      revisionRoot,
      yield* Config.String("PATH").pipe(Effect.orDie)
    )
  )
  const session: PrReviewSandboxSession = {
    attemptId: "0123456789ab",
    baseRevision,
    headRevision,
    jobId: JOB_ID,
    revisions,
    listFiles: () => Effect.succeed(output("AGENTS.md\npackages\n")),
    readFile: () => Effect.succeed(output("# Review instructions\n")),
    searchFiles: () => Effect.succeed(output()),
    runCommand: (command) =>
      Effect.sync(() => {
        observation.operations.push("runCommand")
        observation.commands.push(command)
      }).pipe(Effect.andThen(runShellCommand(cwd, command))),
    applyPatch: () => Effect.succeed(output()),
    readDiff: () => runShellCommand(cwd, `git diff '${baseRevision}' '${headRevision}'`),
    listArtifacts: () => Effect.succeed([]),
    pageArtifact: () => Effect.succeed({ complete: true, nextOffset: 0, text: "" }),
    searchArtifact: () => Effect.succeed([]),
    close: Effect.void
  }
  return Layer.succeed(
    PrReviewSandboxSessions,
    PrReviewSandboxSessions.of({
      withSession: (request, use) =>
        Effect.sync(() => {
          observation.requests.push(request)
        }).pipe(Effect.andThen(use(session))),
      reconcile: () => Effect.succeed({ removedSandboxes: [] })
    })
  )
})

const makeSessionLayer = (
  observation: SessionObservation,
  diff = `@@ -0,0 +42 @@\n+${EVIDENCE_EXCERPT}\n`,
  sourceExcerpt = EVIDENCE_EXCERPT,
  replacementFailure?: typeof PrReviewSandboxSessionError.Type,
  retainedDiff?: string,
  retainPrimaryDiff = false,
  artifactPagingFailure?: typeof PrReviewSandboxSessionError.Type,
  nativeReviewOutput?: string,
  nativeReviewRunner: "claude" | "codex" = "codex",
  nativeReviewResult?: PrReviewSandboxCommandResult,
  finalizationFailure?: typeof PrReviewSandboxSessionError.Type,
  acquisitionFailure?: typeof PrReviewSandboxSessionError.Type
) => {
  const retainedArtifactId = PrReviewCommandArtifactId.make(
    "01890f6f-6d6a-7cc0-98d2-000000000454"
  )
  const retainedArtifact = PrReviewCommandArtifactHandle.make({
    artifactId: retainedArtifactId,
    attemptSequence: AgentAttemptSequence.make(1),
    commandSequence: 1,
    stream: "stdout"
  })
  const commandResult = (command: string): PrReviewSandboxCommandResult => {
    if (command.startsWith("git cat-file -t ")) {
      return command.includes("missing.ts") || command.includes("deleted.ts") || command.includes("packages'")
        ? output("tree\n")
        : output("blob\n")
    }
    if (
      command.startsWith("git -c core.quotePath=false diff --unified=0") ||
      command.startsWith("git --literal-pathspecs -c core.quotePath=false diff --unified=0") ||
      command.startsWith("previous_path=$(git -c core.quotePath=false diff --name-status --find-renames")
    ) {
      if (
        retainedDiff !== undefined &&
        (retainPrimaryDiff || command.includes("paged.ts"))
      ) {
        return {
          exitCode: 0,
          stderr: output().stderr,
          stdout: {
            artifact: retainedArtifact,
            byteLength: new TextEncoder().encode(retainedDiff).byteLength,
            text: retainedDiff.slice(0, 16),
            truncated: true
          }
        }
      }
      return command.includes("missing.ts") || command.includes("deleted.ts")
        ? output()
        : output(diff)
    }
    if (command.startsWith(`git show '${HEAD_REVISION}:${EVIDENCE_PATH}' | sed -n '42,42p'`)) {
      return output(`${sourceExcerpt}\n`)
    }
    if (command.includes("git apply --check")) {
      return command.includes("GIT_INDEX_FILE=") &&
          command.includes(`git read-tree '${HEAD_REVISION}'`) &&
          command.includes("printf '%s\\n' ") &&
          command.includes("git apply --check --cached")
        ? output()
        : output("", 1)
    }
    if (command.includes("| awk 'END { exit NR ==")) {
      return command.includes("missing.ts") || command.includes("deleted.ts")
        ? output("", 1)
        : output()
    }
    return command.startsWith("git show ")
      ? output("# Review instructions\n")
      : output("1 file changed\n")
  }
  const unavailablePath = (path: string) => path.includes("missing.ts") || path.includes("deleted.ts")
  // Every present blob carries `sourceExcerpt` at the evidence line and filler elsewhere.
  const presentBlob = new TextEncoder().encode(
    Array.from({ length: 500 }, (_, index) => index === 41 ? sourceExcerpt : `// line ${String(index + 1)}`)
      .join("\n") + "\n"
  )
  const revisions = recordRevisions(observation, {
    objectType: (_revision, path) => Effect.succeed(unavailablePath(path) || path === "packages" ? "tree" : "blob"),
    blob: (_revision, path) => Effect.succeed(unavailablePath(path) ? null : presentBlob),
    diff: ({ paths }) =>
      Effect.succeed(
        paths.some(unavailablePath)
          ? ""
          : retainedDiff !== undefined && (retainPrimaryDiff || paths.some((path) => path.includes("paged.ts")))
          ? retainedDiff
          : diff
      ),
    renamedFrom: () => Effect.succeed(null),
    patchApplies: () =>
      replacementFailure === undefined
        ? Effect.succeed(true)
        : Effect.fail(
          new PrReviewRevisionReadError({
            reason: replacementFailure.reason === "command-timeout"
              ? "timeout"
              : replacementFailure.reason === "output-rejected"
              ? "output-rejected"
              : "unavailable"
          })
        )
  })
  const session: PrReviewSandboxSession = {
    attemptId: "0123456789ab",
    baseRevision: subject.baseRevision,
    headRevision: subject.headRevision,
    jobId: JOB_ID,
    revisions,
    listFiles: () =>
      Effect.sync(() => {
        observation.operations.push("listFiles")
        return output("AGENTS.md\npackages\n")
      }),
    readFile: () =>
      Effect.sync(() => {
        observation.operations.push("readFile")
        return output("# Review instructions\n")
      }),
    searchFiles: () => Effect.succeed(output()),
    runCommand: (command) =>
      Effect.sync(() => {
        observation.operations.push("runCommand")
        observation.commands.push(command)
      }).pipe(
        Effect.andThen(
          replacementFailure !== undefined && command.includes("git apply --check")
            ? Effect.fail(replacementFailure)
            : Effect.sync(() => commandResult(command))
        )
      ),
    applyPatch: () => Effect.succeed(output()),
    readDiff: () => Effect.succeed(output(diff)),
    listArtifacts: () => Effect.succeed([]),
    pageArtifact: (_artifact, offset, limit) =>
      artifactPagingFailure === undefined
        ? Effect.gen(function*() {
          const page = pageReviewCommandArtifactBytes(
            new TextEncoder().encode(retainedDiff ?? ""),
            offset,
            limit
          )
          return page === null
            ? yield* new PrReviewSandboxSessionError({ reason: "invalid-request" })
            : page
        })
        : Effect.fail(artifactPagingFailure),
    searchArtifact: () => Effect.succeed([]),
    ...(!((nativeReviewOutput === undefined && nativeReviewResult === undefined) || nativeReviewRunner !== "codex") && {
      runNativeCodexReview: <UnparsedInput>(request: UnparsedInput) =>
        Effect.sync(() => {
          observation.operations.push("runNativeCodexReview")
          observation.requests.push(request)
          return nativeReviewResult ?? output(nativeReviewOutput ?? "")
        })
    }),
    ...(!((nativeReviewOutput === undefined && nativeReviewResult === undefined) || nativeReviewRunner !== "claude") &&
      {
        runNativeClaudeReview: <UnparsedInput>(request: UnparsedInput) =>
          Effect.sync(() => {
            observation.operations.push("runNativeClaudeReview")
            observation.requests.push(request)
            return nativeReviewResult ?? output(nativeReviewOutput ?? "")
          })
      }),
    close: Effect.void
  }
  return Layer.succeed(
    PrReviewSandboxSessions,
    PrReviewSandboxSessions.of({
      withSession: <Success, Failure, Requirements>(
        request: PrReviewSandboxSessionRequest,
        use: (session: PrReviewSandboxSession) => Effect.Effect<Success, Failure, Requirements>
      ): Effect.Effect<Success, Failure | PrReviewSandboxSessionError, Requirements> => {
        const recordRequest = Effect.sync(() => {
          observation.requests.push(request)
        })
        if (acquisitionFailure !== undefined) {
          return recordRequest.pipe(Effect.andThen(Effect.fail(acquisitionFailure)))
        }
        return recordRequest.pipe(
          Effect.andThen(use(session)),
          Effect.flatMap((result) =>
            finalizationFailure === undefined ? Effect.succeed(result) : Effect.fail(finalizationFailure)
          )
        )
      },
      reconcile: () => Effect.succeed({ removedSandboxes: [] })
    })
  )
}

const runExecutor = <Success, Failure>(
  script: ReturnType<typeof completeScript>,
  observation: SessionObservation,
  use: Effect.Effect<Success, Failure, PrReviewTaskExecutor>,
  diff?: string,
  sourceExcerpt?: string,
  sessionLayer?: Layer.Layer<PrReviewSandboxSessions>,
  historyLayer: Layer.Layer<PrReviewThreadHistory> = Layer.succeed(
    PrReviewThreadHistory,
    PrReviewThreadHistory.of({
      page: ({ after }) =>
        Effect.succeed({
          events: [],
          hasMore: false,
          nextCursor: after
        })
    })
  )
) => {
  const fake = makeDeterministicLanguageModel(script)
  return Effect.gen(function*() {
    const languageModel = yield* LanguageModel.LanguageModel
    const runtime = makeAgentRuntime({ run: () => Stream.empty })
    const registry = AgentRuntimeRegistry.of({
      catalog: () =>
        Effect.succeed({
          providers: [{
            providerId: DURABLE_PROVIDER_ID,
            models: [MODEL_ID],
            capabilities: ["release-chat", "pr-review"],
            health: "available",
            reviewProfile: REVIEW_PROFILE
          }]
        }),
      select: () =>
        Effect.succeed({
          model: MODEL_ID,
          runtime,
          runtimeMetadata: {
            _tag: "local-cli",
            implementation: "codex-cli",
            version: "1.2.3"
          },
          filesystemAccess: "none",
          reviewExecution: "effect-ai",
          languageModel
        })
    })
    return yield* use.pipe(
      // @effect-diagnostics-next-line strictEffectProvide:off
      Effect.provide(
        prReviewTaskExecutorLayer.pipe(
          Layer.provide(Layer.succeed(AgentRuntimeRegistry, registry)),
          Layer.provide(sessionLayer ?? makeSessionLayer(observation, diff, sourceExcerpt)),
          Layer.provide(historyLayer)
        )
      )
    )
  }).pipe(
    // @effect-diagnostics-next-line strictEffectProvide:off
    Effect.provide(fake.layer.pipe(Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)))),
    Effect.scoped,
    Effect.map((result) => ({ fake, result }))
  )
}

describe("PR review task executor", () => {
  it.effect("keeps tool parameters and final review content out of spans", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    const spans = new Array<Tracer.NativeSpan>()
    const tracer = Tracer.make({
      span: (options) => {
        const span = new Tracer.NativeSpan(options)
        spans.push(span)
        return span
      }
    })
    const replacement = {
      reviewedHead: HEAD_REVISION,
      unifiedDiff: [
        `--- a/${EVIDENCE_PATH}`,
        `+++ b/${EVIDENCE_PATH}`,
        "@@ -42,1 +42,1 @@",
        `-${EVIDENCE_EXCERPT}`,
        `+const safe = "${REPLACEMENT_PATCH_CANARY}"`
      ].join("\n"),
      explanation: "Replace the unsafe value with the validated state."
    }
    const script: ReadonlyArray<DeterministicLanguageModelTurn> = [
      {
        _tag: "response",
        parts: response({
          id: "search-retained-output",
          name: "ReviewSearchArtifact",
          params: {
            artifact: {
              artifactId: "01890f6f-6d6a-7cc0-98d2-000000000454",
              attemptSequence: 1,
              commandSequence: 1,
              stream: "stdout"
            },
            query: TOOL_QUERY_CANARY
          },
          type: "tool-call"
        })
      },
      ...completeScript({
        schemaVersion: 3,
        completion: { status: "complete" },
        suggestions: [{ ...suggestion, replacement }],
        notes: []
      })
    ]

    return Effect.gen(function*() {
      const executed = yield* runExecutor(
        script,
        observation,
        Effect.gen(function*() {
          const executor = yield* PrReviewTaskExecutor
          return yield* executor.execute({
            ...claim,
            prompt: EXECUTOR_PROMPT_CANARY
          })
        })
      )
      assert.include(
        executed.result.suggestions[0]?.replacement?.unifiedDiff ?? "",
        REPLACEMENT_PATCH_CANARY
      )

      const telemetry = JSON.stringify(
        spans.map((span) => ({
          attributes: Array.from(span.attributes),
          events: span.events,
          name: span.name,
          status: span.status
        })),
        (_key, value) => Predicate.isBigInt(value) ? value.toString() : value
      )
      for (
        const canary of [
          EXECUTOR_PROMPT_CANARY,
          TOOL_QUERY_CANARY,
          REPLACEMENT_PATCH_CANARY
        ]
      ) {
        assert.notInclude(telemetry, canary)
      }
    }).pipe(Effect.provideService(Tracer.Tracer, tracer))
  })

  it.effect("executes Codex-only review through the native sbx runner", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    const activity = new Array<AgentRuntimeEvent>()
    const nativeClaim = {
      ...claim,
      providerId: NATIVE_PROVIDER_ID,
      model: NATIVE_MODEL_ID,
      context: {
        ...claim.context,
        task: {
          ...claim.context.task,
          reviewProfile: NATIVE_REVIEW_PROFILE
        }
      }
    } satisfies ClaimedAgentJob
    const nativeReport = JSON.stringify({
      schemaVersion: 3,
      completion: { status: "complete" },
      orientation: null,
      suggestions: [{ ...suggestion, prevention: null, replacement: null }],
      notes: []
    })
    const nativeSessionLayer = makeSessionLayer(
      observation,
      undefined,
      undefined,
      undefined,
      undefined,
      false,
      undefined,
      nativeReport
    )
    const nativeRegistry = AgentRuntimeRegistry.of({
      catalog: () =>
        Effect.succeed({
          providers: [{
            providerId: NATIVE_DURABLE_PROVIDER_ID,
            models: [NATIVE_MODEL_ID],
            capabilities: ["release-chat", "pr-review"],
            health: "available",
            reviewProfile: NATIVE_REVIEW_PROFILE
          }]
        }),
      select: () =>
        Effect.succeed({
          model: NATIVE_MODEL_ID,
          runtime: makeAgentRuntime({ run: () => Stream.empty }),
          runtimeMetadata: {
            _tag: "local-cli",
            implementation: "codex-cli",
            version: "1.2.3"
          },
          filesystemAccess: "configured-workspace",
          reviewExecution: "native-codex",
          reviewExecutable: "codex"
        })
    })
    const historyLayer = Layer.succeed(
      PrReviewThreadHistory,
      PrReviewThreadHistory.of({
        page: ({ after }) => Effect.succeed({ events: [], hasMore: false, nextCursor: after })
      })
    )

    return Effect.gen(function*() {
      const executor = yield* PrReviewTaskExecutor
      const report = yield* executor.execute(
        nativeClaim,
        (event) =>
          Effect.sync(() => {
            activity.push(event)
          })
      )

      assert.strictEqual(report.suggestions.length, 1)
      assert.include(observation.operations, "runNativeCodexReview")
      const setupRequest = Schema.decodeUnknownSync(SessionSetupRequestObservation)(observation.requests[0])
      assert.strictEqual(setupRequest.reviewExecution, "native-codex")
      const nativeRequest = Schema.decodeUnknownSync(NativeReviewRequestObservation)(observation.requests[1])
      assertSharedNativeReviewContract(nativeRequest)
      assert.strictEqual(nativeRequest.maximumDurationMillis, 3_570_000)
      assert.strictEqual(nativeRequest.executable, "codex")
      assert.deepStrictEqual(
        activity.map(({ _tag }) => _tag),
        ["started", "output"]
      )
    }).pipe(
      // @effect-diagnostics-next-line strictEffectProvide:off
      Effect.provide(
        prReviewTaskExecutorLayer.pipe(
          Layer.provide(Layer.succeed(AgentRuntimeRegistry, nativeRegistry)),
          Layer.provide(nativeSessionLayer),
          Layer.provide(historyLayer),
          Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer))
        )
      ),
      Effect.scoped
    )
  })

  it.effect("classifies rejected native provider credentials without retaining stderr", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    const nativeClaim = {
      ...claim,
      providerId: NATIVE_PROVIDER_ID,
      model: NATIVE_MODEL_ID,
      context: {
        ...claim.context,
        task: {
          ...claim.context.task,
          reviewProfile: NATIVE_REVIEW_PROFILE
        }
      }
    } satisfies ClaimedAgentJob
    const nativeSessionLayer = makeSessionLayer(
      observation,
      undefined,
      undefined,
      undefined,
      undefined,
      false,
      undefined,
      undefined,
      "codex",
      failedOutput("HTTP error: 401 Unauthorized. Missing scopes: api.responses.write.")
    )
    const nativeRegistry = AgentRuntimeRegistry.of({
      catalog: () =>
        Effect.succeed({
          providers: [{
            providerId: NATIVE_DURABLE_PROVIDER_ID,
            models: [NATIVE_MODEL_ID],
            capabilities: ["release-chat", "pr-review"],
            health: "available",
            reviewProfile: NATIVE_REVIEW_PROFILE
          }]
        }),
      select: () =>
        Effect.succeed({
          model: NATIVE_MODEL_ID,
          runtime: makeAgentRuntime({ run: () => Stream.empty }),
          runtimeMetadata: {
            _tag: "local-cli",
            implementation: "codex-cli",
            version: "1.2.3"
          },
          filesystemAccess: "configured-workspace",
          reviewExecution: "native-codex",
          reviewExecutable: "codex"
        })
    })

    return Effect.gen(function*() {
      const executor = yield* PrReviewTaskExecutor
      const result = yield* executor.execute(nativeClaim).pipe(Effect.result)

      assert.isTrue(Result.isFailure(result))
      if (Result.isFailure(result)) {
        assert.strictEqual(result.failure._tag, "AgentProviderError")
        if (result.failure._tag === "AgentProviderError") {
          assert.strictEqual(result.failure.reviewStage, "agent-run")
          assert.strictEqual(result.failure.reviewCause, "provider-authentication")
          assert.isFalse(result.failure.retryable)
          assert.notInclude(result.failure.message, "api.responses.write")
        }
      }
    }).pipe(
      // @effect-diagnostics-next-line strictEffectProvide:off
      Effect.provide(
        prReviewTaskExecutorLayer.pipe(
          Layer.provide(Layer.succeed(AgentRuntimeRegistry, nativeRegistry)),
          Layer.provide(nativeSessionLayer),
          Layer.provide(
            Layer.succeed(
              PrReviewThreadHistory,
              PrReviewThreadHistory.of({
                page: ({ after }) => Effect.succeed({ events: [], hasMore: false, nextCursor: after })
              })
            )
          ),
          Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer))
        )
      ),
      Effect.scoped
    )
  })

  it.effect("rejects a native review budget that cannot preserve an execution window", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    const invalidProfile = {
      ...NATIVE_REVIEW_PROFILE,
      budgetMillis: 30_000
    } satisfies ReviewAgentProfile
    const invalidClaim = {
      ...claim,
      providerId: NATIVE_PROVIDER_ID,
      model: NATIVE_MODEL_ID,
      context: {
        ...claim.context,
        task: {
          ...claim.context.task,
          reviewProfile: invalidProfile
        }
      }
    } satisfies ClaimedAgentJob
    const nativeSessionLayer = makeSessionLayer(
      observation,
      undefined,
      undefined,
      undefined,
      undefined,
      false,
      undefined,
      JSON.stringify({
        schemaVersion: 3,
        completion: { status: "complete" },
        orientation: null,
        suggestions: [],
        notes: []
      })
    )
    const nativeRegistry = AgentRuntimeRegistry.of({
      catalog: () =>
        Effect.succeed({
          providers: [{
            providerId: NATIVE_DURABLE_PROVIDER_ID,
            models: [NATIVE_MODEL_ID],
            capabilities: ["release-chat", "pr-review"],
            health: "available",
            reviewProfile: invalidProfile
          }]
        }),
      select: () =>
        Effect.succeed({
          model: NATIVE_MODEL_ID,
          runtime: makeAgentRuntime({ run: () => Stream.empty }),
          runtimeMetadata: {
            _tag: "local-cli",
            implementation: "codex-cli",
            version: "1.2.3"
          },
          filesystemAccess: "configured-workspace",
          reviewExecution: "native-codex",
          reviewExecutable: "codex"
        })
    })

    return Effect.gen(function*() {
      const executor = yield* PrReviewTaskExecutor
      const result = yield* executor.execute(invalidClaim).pipe(Effect.result)

      assert.isTrue(Result.isFailure(result))
      if (Result.isFailure(result)) {
        assert.strictEqual(result.failure._tag, "AgentProviderError")
        if (result.failure._tag === "AgentProviderError") {
          assert.strictEqual(result.failure.phase, "configuration")
        }
      }
      assert.notInclude(observation.operations, "runNativeCodexReview")
      assert.strictEqual(observation.requests.length, 1)
    }).pipe(
      // @effect-diagnostics-next-line strictEffectProvide:off
      Effect.provide(
        prReviewTaskExecutorLayer.pipe(
          Layer.provide(Layer.succeed(AgentRuntimeRegistry, nativeRegistry)),
          Layer.provide(nativeSessionLayer),
          Layer.provide(
            Layer.succeed(
              PrReviewThreadHistory,
              PrReviewThreadHistory.of({
                page: ({ after }) => Effect.succeed({ events: [], hasMore: false, nextCursor: after })
              })
            )
          ),
          Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer))
        )
      ),
      Effect.scoped
    )
  })

  it.effect("executes Claude review through the same immutable native sbx contract", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    const nativeClaim = {
      ...claim,
      providerId: NATIVE_CLAUDE_PROVIDER_ID,
      model: NATIVE_CLAUDE_MODEL_ID,
      context: {
        ...claim.context,
        task: {
          ...claim.context.task,
          reviewProfile: NATIVE_CLAUDE_REVIEW_PROFILE
        }
      }
    } satisfies ClaimedAgentJob
    const nativeReport = JSON.stringify({
      schemaVersion: 3,
      completion: { status: "complete" },
      orientation: null,
      suggestions: [],
      notes: []
    })
    const nativeSessionLayer = makeSessionLayer(
      observation,
      undefined,
      undefined,
      undefined,
      undefined,
      false,
      undefined,
      nativeReport,
      "claude"
    )
    const nativeRegistry = AgentRuntimeRegistry.of({
      catalog: () =>
        Effect.succeed({
          providers: [{
            providerId: NATIVE_CLAUDE_DURABLE_PROVIDER_ID,
            models: [NATIVE_CLAUDE_MODEL_ID],
            capabilities: ["release-chat", "pr-review"],
            health: "available",
            reviewProfile: NATIVE_CLAUDE_REVIEW_PROFILE
          }]
        }),
      select: () =>
        Effect.succeed({
          model: NATIVE_CLAUDE_MODEL_ID,
          runtime: makeAgentRuntime({ run: () => Stream.empty }),
          runtimeMetadata: {
            _tag: "local-cli",
            implementation: "claude-cli",
            version: "2.1.195"
          },
          filesystemAccess: "configured-workspace",
          reviewExecution: "native-claude",
          reviewExecutable: "claude"
        })
    })

    return Effect.gen(function*() {
      const executor = yield* PrReviewTaskExecutor
      const report = yield* executor.execute(nativeClaim)

      assert.strictEqual(report.suggestions.length, 0)
      assert.include(observation.operations, "runNativeClaudeReview")
      const setupRequest = Schema.decodeUnknownSync(SessionSetupRequestObservation)(observation.requests[0])
      assert.strictEqual(setupRequest.reviewExecution, "native-claude")
      const nativeRequest = Schema.decodeUnknownSync(NativeReviewRequestObservation)(observation.requests[1])
      assertSharedNativeReviewContract(nativeRequest)
      assert.strictEqual(nativeRequest.executable, "claude")
      assert.notProperty(nativeRequest, "model")
    }).pipe(
      // @effect-diagnostics-next-line strictEffectProvide:off
      Effect.provide(
        prReviewTaskExecutorLayer.pipe(
          Layer.provide(Layer.succeed(AgentRuntimeRegistry, nativeRegistry)),
          Layer.provide(nativeSessionLayer),
          Layer.provide(
            Layer.succeed(
              PrReviewThreadHistory,
              PrReviewThreadHistory.of({
                page: ({ after }) => Effect.succeed({ events: [], hasMore: false, nextCursor: after })
              })
            )
          ),
          Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer))
        )
      ),
      Effect.scoped
    )
  })

  it.effect("keeps valid orientation ranges when a sibling lacks literal changed-line evidence", () => {
    const observation: SessionObservation = { commands: [], operations: [], requests: [] }
    return runExecutor(
      completeScript({
        schemaVersion: 3,
        completion: { status: "complete" },
        orientation: {
          summary: "Moves retry identity into the persistence boundary.",
          cohorts: [{
            title: "Retry identity",
            summary: "Implementation plus its tests.",
            layers: [{
              kind: "implementation",
              title: "Persisted identity",
              summary: "The retry path now persists the key.",
              ranges: [{
                path: EVIDENCE_PATH,
                startLine: 42,
                endLine: 42,
                label: "Changed implementation"
              }]
            }, {
              kind: "tests",
              title: "Invalid directory anchor",
              summary: "A directory is not a concrete changed blob.",
              ranges: [{
                path: "packages",
                startLine: 42,
                endLine: 42,
                label: "Directory path"
              }]
            }]
          }]
        },
        suggestions: [],
        notes: []
      }),
      observation,
      Effect.gen(function*() {
        const executor = yield* PrReviewTaskExecutor
        return yield* executor.execute(claim)
      })
    ).pipe(
      Effect.tap(({ result }) =>
        Effect.sync(() => {
          assert.deepStrictEqual(
            result.orientation,
            Schema.decodeUnknownSync(PrReviewOrientation)({
              summary: "Moves retry identity into the persistence boundary.",
              cohorts: [{
                title: "Retry identity",
                summary: "Implementation plus its tests.",
                layers: [{
                  kind: "implementation",
                  title: "Persisted identity",
                  summary: "The retry path now persists the key.",
                  ranges: [{
                    path: EVIDENCE_PATH,
                    startLine: 42,
                    endLine: 42,
                    label: "Changed implementation"
                  }]
                }]
              }]
            })
          )
          assert.isTrue(
            observation.commands.some((command) => command === `revisions.objectType ${HEAD_REVISION}:packages`)
          )
          assert.isTrue(
            observation.commands.some((command) =>
              command === `revisions.renamedFrom ${subject.baseRevision}..${HEAD_REVISION} -- ${EVIDENCE_PATH}`
            )
          )
          assert.isTrue(
            observation.commands.some((command) =>
              command === `revisions.diff ${subject.baseRevision}..${HEAD_REVISION} renames=true -- ${EVIDENCE_PATH}`
            )
          )
        })
      ),
      Effect.asVoid
    )
  })

  it.effect("keeps an orientation whose complete structure has literal changed-line evidence", () => {
    const observation: SessionObservation = { commands: [], operations: [], requests: [] }
    const orientation = Schema.decodeUnknownSync(PrReviewOrientation)({
      summary: "Moves retry identity into the persistence boundary.",
      cohorts: [{
        title: "Retry identity",
        summary: "Implementation boundary.",
        layers: [{
          kind: "implementation",
          title: "Persisted identity",
          summary: "The retry path now persists the key.",
          ranges: [{
            path: EVIDENCE_PATH,
            startLine: 42,
            endLine: 42,
            label: "Changed implementation"
          }]
        }]
      }]
    })
    return runExecutor(
      completeScript({
        schemaVersion: 3,
        completion: { status: "complete" },
        orientation,
        suggestions: [],
        notes: []
      }),
      observation,
      Effect.gen(function*() {
        const executor = yield* PrReviewTaskExecutor
        return yield* executor.execute(claim)
      })
    ).pipe(
      Effect.tap(({ result }) => Effect.sync(() => assert.deepStrictEqual(result.orientation, orientation))),
      Effect.asVoid
    )
  })

  it.effect("keeps only edited lines when a changed file was renamed", () =>
    Effect.gen(function*() {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "pr-review-rename-" })
      const oldPath = "old.ts"
      const newPath = "new.ts"
      yield* fileSystem.writeFileString(path.join(root, "AGENTS.md"), "# Review instructions\n")
      yield* fileSystem.writeFileString(
        path.join(root, oldPath),
        ["const one = 1", "const two = 2", "const three = 3", "const four = 4"].join("\n") + "\n"
      )
      const initialized = yield* runShellCommand(
        root,
        "git init --quiet && git add -- AGENTS.md old.ts && " +
          "git -c user.name=Review -c user.email=review@example.invalid commit --quiet -m base"
      )
      assert.strictEqual(initialized.exitCode, 0, initialized.stderr.text)
      const base = yield* runShellCommand(root, "git rev-parse HEAD")
      assert.strictEqual(base.exitCode, 0, base.stderr.text)
      const baseRevision = base.stdout.text.trim()

      const renamed = yield* runShellCommand(root, "git mv -- old.ts new.ts")
      assert.strictEqual(renamed.exitCode, 0, renamed.stderr.text)
      yield* fileSystem.writeFileString(
        path.join(root, newPath),
        ["const one = 1", "const two = 20", "const three = 3", "const four = 4"].join("\n") + "\n"
      )
      const committed = yield* runShellCommand(
        root,
        "git add -- new.ts && git -c user.name=Review -c user.email=review@example.invalid " +
          "commit --quiet -m head"
      )
      assert.strictEqual(committed.exitCode, 0, committed.stderr.text)
      const head = yield* runShellCommand(root, "git rev-parse HEAD")
      assert.strictEqual(head.exitCode, 0, head.stderr.text)
      const headRevision = head.stdout.text.trim()
      const reviewSubject = { ...subject, baseRevision, headRevision }
      const actualClaim = {
        ...claim,
        context: {
          ...claim.context,
          subjectRevision: headRevision,
          task: { ...claim.context.task, subject: reviewSubject }
        }
      } satisfies ClaimedAgentJob
      const observation: SessionObservation = { commands: [], operations: [], requests: [] }
      const sessionLayer = yield* makeRealGitSessionLayer(observation, root, baseRevision, headRevision)
      const executed = yield* runExecutor(
        completeScript({
          schemaVersion: 3,
          completion: { status: "complete" },
          orientation: {
            summary: "Renames one file and edits one line.",
            cohorts: [{
              title: "Rename",
              summary: "Preserves unchanged lines.",
              layers: [{
                kind: "contract",
                title: "Unchanged line",
                summary: "This line only moved.",
                ranges: [{ path: newPath, startLine: 1, endLine: 1, label: "Moved" }]
              }, {
                kind: "implementation",
                title: "Edited line",
                summary: "This line changed.",
                ranges: [{ path: newPath, startLine: 2, endLine: 2, label: "Edited" }]
              }]
            }]
          },
          suggestions: [],
          notes: []
        }, reviewSubject),
        observation,
        Effect.gen(function*() {
          const executor = yield* PrReviewTaskExecutor
          return yield* executor.execute(actualClaim)
        }),
        undefined,
        undefined,
        sessionLayer
      )

      assert.deepStrictEqual(
        executed.result.orientation,
        Schema.decodeUnknownSync(PrReviewOrientation)({
          summary: "Renames one file and edits one line.",
          cohorts: [{
            title: "Rename",
            summary: "Preserves unchanged lines.",
            layers: [{
              kind: "implementation",
              title: "Edited line",
              summary: "This line changed.",
              ranges: [{ path: newPath, startLine: 2, endLine: 2, label: "Edited" }]
            }]
          }]
        })
      )
    }).pipe(
      // @effect-diagnostics-next-line strictEffectProvide:off
      Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
      Effect.scoped
    ))

  it.effect("exposes more than 64 fenced history events without exhausting tool steps", () => {
    const observedCursors = new Array<number>()
    const eventKind = Schema.decodeSync(AgentThreadEvent.fields.eventKind)("user-message")
    const events = Array.from({ length: 65 }, (_, index) => ({
      eventSequence: AgentEventCursor.make(index + 1),
      jobId: JOB_ID,
      attemptSequence: null,
      eventKind,
      payload: { prompt: `Prior review request ${String(index + 1)}` },
      payloadElided: false,
      occurredAt: Schema.decodeSync(UtcTimestamp)("2026-07-24T09:00:00.000Z")
    }))
    const historyLayer = Layer.succeed(
      PrReviewThreadHistory,
      PrReviewThreadHistory.of({
        page: ({ after }) =>
          Effect.sync(() => {
            observedCursors.push(after)
            return {
              events,
              hasMore: false,
              nextCursor: AgentEventCursor.make(65)
            }
          })
      })
    )
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    const script: ReadonlyArray<DeterministicLanguageModelTurn> = [{
      _tag: "response",
      parts: response({
        id: "read-thread-history",
        name: "ReviewReadThreadHistory",
        params: { after: 0 },
        type: "tool-call"
      })
    }, ...completeScript()]

    return runExecutor(
      script,
      observation,
      Effect.gen(function*() {
        const executor = yield* PrReviewTaskExecutor
        return yield* executor.execute(claim)
      }),
      undefined,
      undefined,
      undefined,
      historyLayer
    ).pipe(
      Effect.tap(({ result }) =>
        Effect.sync(() => {
          assert.strictEqual(result.suggestions.length, 1)
          assert.deepStrictEqual(observedCursors, [0])
        })
      )
    )
  })

  it.effect("advances past a pathological oversized history event with explicit elision", () =>
    Effect.gen(function*() {
      const event = Schema.decodeUnknownSync(AgentThreadEvent)({
        workspaceId: WORKSPACE_ID,
        threadId: THREAD_ID,
        eventSequence: 1,
        jobId: JOB_ID,
        attemptSequence: null,
        eventKind: "assistant-output",
        payload: { text: "x".repeat(64 * 1_024) },
        occurredAt: "2026-07-24T09:00:00.000Z"
      })
      const page = yield* makeBoundedPage([event], AgentEventCursor.make(0))
      assert.strictEqual(page.events.length, 1)
      assert.strictEqual(page.events[0]?.eventSequence, AgentEventCursor.make(1))
      assert.isTrue(page.events[0]?.payloadElided)
      assert.isNull(page.events[0]?.payload)
      assert.isFalse(page.hasMore)
      assert.strictEqual(page.nextCursor, AgentEventCursor.make(1))
    }))

  it.effect("completes after reading 64 valid near-limit durable history events", () =>
    Effect.gen(function*() {
      const durableEvents = Array.from({ length: 64 }, (_, index) =>
        Schema.decodeUnknownSync(AgentThreadEvent)({
          workspaceId: WORKSPACE_ID,
          threadId: THREAD_ID,
          eventSequence: index + 1,
          jobId: JOB_ID,
          attemptSequence: 1,
          eventKind: "assistant-output",
          payload: {
            _tag: "output",
            channel: "assistant",
            text: `${String(index)}:${"x".repeat(31 * 1_024)}`
          },
          occurredAt: "2026-07-24T09:00:00.000Z"
        }))
      const page = yield* makeBoundedPage(durableEvents, AgentEventCursor.make(0))
      assert.strictEqual(page.events.length, 64)
      assert.isTrue(page.events.every(({ payloadElided }) => payloadElided))
      assert.isFalse(page.hasMore)
      assert.strictEqual(page.nextCursor, AgentEventCursor.make(64))

      const observedCursors = new Array<number>()
      const historyLayer = Layer.succeed(
        PrReviewThreadHistory,
        PrReviewThreadHistory.of({
          page: ({ after }) =>
            Effect.sync(() => {
              observedCursors.push(after)
              return page
            })
        })
      )
      const observation: SessionObservation = {
        commands: [],
        operations: [],
        requests: []
      }
      const script: ReadonlyArray<DeterministicLanguageModelTurn> = [{
        _tag: "response",
        parts: response({
          id: "read-large-thread-history",
          name: "ReviewReadThreadHistory",
          params: { after: 0 },
          type: "tool-call"
        })
      }, ...completeScript()]
      const executed = yield* runExecutor(
        script,
        observation,
        Effect.gen(function*() {
          const executor = yield* PrReviewTaskExecutor
          return yield* executor.execute(claim)
        }),
        undefined,
        undefined,
        undefined,
        historyLayer
      )
      assert.strictEqual(executed.result.suggestions.length, 1)
      assert.deepStrictEqual(observedCursors, [0])
    }))

  it.effect("reserves durable report space for host-authored metadata", () => {
    const note = (index: number) => ({
      reason: "low-confidence",
      title: `Bounded observation ${String(index)}`,
      observation: `${"x".repeat(64)}-${String(index)}`,
      confidence: {
        level: "low",
        reason: "The provider could not verify this observation."
      }
    })
    const projectedBytes = (notes: ReadonlyArray<ReturnType<typeof note>>) =>
      new TextEncoder().encode(JSON.stringify({
        schemaVersion: 3,
        subject,
        completion: { status: "complete" },
        suggestions: [],
        notes: notes.map((item) => ({
          ...item,
          noteId: `sha256:${"f".repeat(64)}`
        }))
      })).byteLength
    const notes = new Array<ReturnType<typeof note>>()
    while (projectedBytes([...notes, note(notes.length)]) <= MAXIMUM_PR_REVIEW_REPORT_BYTES) {
      notes.push(note(notes.length))
    }
    const oversizedNotes = [...notes, note(notes.length)]
    assert.isAtMost(
      new TextEncoder().encode(JSON.stringify({
        schemaVersion: 3,
        completion: { status: "complete" },
        suggestions: [],
        notes: oversizedNotes
      })).byteLength,
      MAXIMUM_PR_REVIEW_REPORT_BYTES
    )
    const execute = (candidateNotes: ReadonlyArray<ReturnType<typeof note>>) => {
      const observation: SessionObservation = {
        commands: [],
        operations: [],
        requests: []
      }
      return runExecutor(
        completeScript({
          schemaVersion: 3,
          completion: { status: "complete" },
          suggestions: [],
          notes: candidateNotes
        }),
        observation,
        Effect.gen(function*() {
          const executor = yield* PrReviewTaskExecutor
          return yield* executor.execute(claim)
        })
      )
    }

    return Effect.gen(function*() {
      const accepted = yield* execute(notes)
      assert.strictEqual(accepted.result.notes.length, notes.length)
      const rejected = yield* execute(oversizedNotes).pipe(Effect.result)
      assert.isTrue(Result.isFailure(rejected))
      if (Result.isFailure(rejected)) {
        assert.include(rejected.failure.message, "insufficient room for host metadata")
      }
    })
  })

  it.effect("resolves file anchors and derives identities for non-publishable notes", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    return runExecutor(
      completeScript({
        schemaVersion: 3,
        completion: { status: "complete" },
        suggestions: [{
          ...suggestion,
          anchor: {
            _tag: "file",
            path: EVIDENCE_PATH
          },
          relatedLocations: [{
            path: "packages/control-center/test/fixture.ts",
            startLine: 42,
            endLine: 42,
            label: "Same root cause"
          }, {
            path: "missing.ts",
            startLine: 999,
            endLine: 999,
            label: "Invented occurrence"
          }],
          replacement: {
            reviewedHead: HEAD_REVISION,
            unifiedDiff: [
              `--- a/${EVIDENCE_PATH}`,
              `+++ b/${EVIDENCE_PATH}`,
              "@@ -42,1 +42,1 @@",
              `-${EVIDENCE_EXCERPT}`,
              "+const unsafe = false"
            ].join("\n"),
            explanation: "Use the validated value."
          }
        }],
        notes: [{
          reason: "low-confidence",
          title: "Provider retry behavior needs reproduction",
          observation: "The sandbox cannot reproduce the external provider response.",
          confidence: {
            level: "low",
            reason: "Only a local control-flow path is available."
          },
          location: {
            path: EVIDENCE_PATH,
            startLine: 42,
            endLine: 42
          }
        }, {
          reason: "pre-existing",
          title: "Invented source location",
          observation: "The reported file does not exist.",
          confidence: {
            level: "medium",
            reason: "The claim itself may still be useful without a source coordinate."
          },
          location: {
            path: "missing.ts",
            startLine: 999,
            endLine: 999
          }
        }, {
          reason: "pre-existing",
          title: "Deleted source location",
          observation: "Deleted-file notes intentionally omit stale base-side coordinates.",
          confidence: {
            level: "medium",
            reason: "The reviewed head no longer contains this path."
          },
          location: {
            path: "deleted.ts",
            startLine: 1,
            endLine: 1
          }
        }]
      }),
      observation,
      Effect.gen(function*() {
        const executor = yield* PrReviewTaskExecutor
        return yield* executor.execute(claim)
      })
    ).pipe(
      Effect.tap(({ result }) =>
        Effect.sync(() => {
          const anchor = result.suggestions[0]?.anchor
          assert.strictEqual(anchor?._tag, "file")
          if (anchor?._tag === "file") {
            assert.strictEqual(String(anchor.path), EVIDENCE_PATH)
            assert.strictEqual(anchor.line, 42)
          }
          assert.strictEqual(result.suggestions[0]?.state, "draft")
          assert.strictEqual(result.suggestions[0]?.relatedLocations.length, 1)
          assert.strictEqual(result.suggestions[0]?.replacement?.reviewedHead, HEAD_REVISION)
          assert.isTrue(
            observation.commands.some((command) => command === `revisions.patchApplies ${HEAD_REVISION}`)
          )
          assert.strictEqual(
            result.notes[0]?.noteId,
            "sha256:d844590be2b285f949a949f58f0e06f3cca5ba18d12abb5950eeec6f295de6e8"
          )
          assert.strictEqual(result.notes[0]?.reason, "low-confidence")
          assert.deepStrictEqual(result.notes[0]?.location, {
            path: EVIDENCE_PATH,
            startLine: 42,
            endLine: 42
          })
          assert.isUndefined(result.notes[1]?.location)
          assert.isUndefined(result.notes[2]?.location)
          assert.isTrue(
            observation.commands.some((command) =>
              command === `revisions.diff ${subject.baseRevision}..${HEAD_REVISION} renames=false -- ${EVIDENCE_PATH}`
            )
          )
        })
      ),
      Effect.asVoid
    )
  })

  it.effect("checks trimmed replacement patches against the immutable head with real Git", () =>
    Effect.gen(function*() {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "pr-review-replacement-" })
      const sourcePath = path.join(root, EVIDENCE_PATH)
      const deletedPath = path.join(root, "packages/control-center/src/deleted.ts")
      const mixedPath = path.join(root, "packages/control-center/src/mixed.ts")
      yield* fileSystem.makeDirectory(path.dirname(sourcePath), { recursive: true })
      yield* fileSystem.writeFileString(path.join(root, "AGENTS.md"), "# Review instructions\n")
      yield* fileSystem.writeFileString(deletedPath, "const obsolete = true\n")
      yield* fileSystem.writeFileString(
        mixedPath,
        "const removed = true\n// retained 1\n// retained 2\n// retained 3\n"
      )
      const source = (unsafe: string) =>
        `${Array.from({ length: 41 }, (_, index) => `// line ${String(index + 1)}`).join("\n")}\n` +
        `const unsafe = ${unsafe}\n`
      yield* fileSystem.writeFileString(sourcePath, source("false"))

      const initialize = yield* runShellCommand(
        root,
        "git init --quiet && git add -- AGENTS.md packages/control-center/src/review.ts " +
          "packages/control-center/src/deleted.ts packages/control-center/src/mixed.ts && " +
          "git -c user.name=Review -c user.email=review@example.invalid commit --quiet -m base"
      )
      assert.strictEqual(initialize.exitCode, 0, initialize.stderr.text)
      const topLevel = yield* runShellCommand(root, "git rev-parse --show-toplevel")
      assert.strictEqual(topLevel.exitCode, 0, topLevel.stderr.text)
      const resolvedRoot = yield* fileSystem.realPath(root)
      assert.strictEqual(topLevel.stdout.text.trim(), resolvedRoot)
      const base = yield* runShellCommand(root, "git rev-parse HEAD")
      assert.strictEqual(base.exitCode, 0, base.stderr.text)
      const baseRevision = base.stdout.text.trim()

      yield* fileSystem.writeFileString(sourcePath, source("true"))
      yield* fileSystem.remove(deletedPath)
      yield* fileSystem.writeFileString(
        mixedPath,
        "// retained 1\n// retained 2\n// retained 3\nconst added = true\n"
      )
      const unterminatedPath = path.join(root, "packages/control-center/src/unterminated.ts")
      yield* fileSystem.writeFileString(unterminatedPath, "const finalLine = true")
      const commitHead = yield* runShellCommand(
        root,
        "git add --all -- packages/control-center/src/review.ts packages/control-center/src/unterminated.ts " +
          "packages/control-center/src/deleted.ts packages/control-center/src/mixed.ts && " +
          "git -c user.name=Review -c user.email=review@example.invalid commit --quiet -m head"
      )
      assert.strictEqual(commitHead.exitCode, 0, commitHead.stderr.text)
      const head = yield* runShellCommand(root, "git rev-parse HEAD")
      assert.strictEqual(head.exitCode, 0, head.stderr.text)
      const headRevision = head.stdout.text.trim()

      yield* fileSystem.writeFileString(sourcePath, source("mutated"))
      const reviewSubject = { ...subject, baseRevision, headRevision }
      const actualClaim = {
        ...claim,
        context: {
          ...claim.context,
          subjectRevision: headRevision,
          task: {
            ...claim.context.task,
            subject: reviewSubject
          }
        }
      } satisfies ClaimedAgentJob
      const observation: SessionObservation = {
        commands: [],
        operations: [],
        requests: []
      }
      const sessionLayer = yield* makeRealGitSessionLayer(
        observation,
        root,
        baseRevision,
        headRevision
      )
      const replacement = {
        reviewedHead: headRevision,
        unifiedDiff: [
          `--- a/${EVIDENCE_PATH}`,
          `+++ b/${EVIDENCE_PATH}`,
          "@@ -42,1 +42,1 @@",
          `-${EVIDENCE_EXCERPT}`,
          "+const unsafe = false"
        ].join("\n"),
        explanation: "Use the validated value."
      }
      const execute = <Draft extends Schema.Json>(draft: Draft) =>
        runExecutor(
          completeScript({
            schemaVersion: 3,
            completion: { status: "complete" },
            suggestions: [draft],
            notes: []
          }, reviewSubject),
          observation,
          Effect.gen(function*() {
            const executor = yield* PrReviewTaskExecutor
            return yield* executor.execute(actualClaim)
          }),
          undefined,
          undefined,
          sessionLayer
        )

      const valid = yield* execute({ ...suggestion, replacement })
      assert.strictEqual(valid.result.suggestions.length, 1)
      assert.strictEqual(valid.result.suggestions[0]?.replacement?.reviewedHead, headRevision)
      assert.isFalse(
        observation.commands.some((command) => command.includes("--recount"))
      )

      const malformed = yield* execute({
        ...suggestion,
        replacement: {
          ...replacement,
          unifiedDiff: [
            `--- a/${EVIDENCE_PATH}`,
            `+++ b/${EVIDENCE_PATH}`,
            "@@ -42,1 +42,1 @@",
            `-${EVIDENCE_EXCERPT}`,
            "not-a-unified-diff-record"
          ].join("\n")
        }
      })
      assert.deepStrictEqual(malformed.result.suggestions, [])

      const inaccurateHunkCount = yield* execute({
        ...suggestion,
        replacement: {
          ...replacement,
          unifiedDiff: [
            `--- a/${EVIDENCE_PATH}`,
            `+++ b/${EVIDENCE_PATH}`,
            "@@ -42,1 +42,1 @@",
            ` ${EVIDENCE_EXCERPT}`,
            "+const omittedByTheDeclaredCount = true"
          ].join("\n")
        }
      })
      assert.deepStrictEqual(inaccurateHunkCount.result.suggestions, [])

      const withoutReplacement = yield* execute(suggestion)
      assert.strictEqual(withoutReplacement.result.suggestions.length, 1)
      assert.include(yield* fileSystem.readFileString(sourcePath), "const unsafe = mutated")

      const relatedAtUnterminatedEof = yield* execute({
        ...suggestion,
        relatedLocations: [{
          path: PrReviewPath.make("packages/control-center/src/unterminated.ts"),
          startLine: 1,
          endLine: 1,
          label: "Unterminated final line"
        }, {
          path: PrReviewPath.make("packages/control-center/src/unterminated.ts"),
          startLine: 2,
          endLine: 2,
          label: "Past end of file"
        }]
      })
      assert.deepStrictEqual(
        relatedAtUnterminatedEof.result.suggestions[0]?.relatedLocations,
        [{
          path: PrReviewPath.make("packages/control-center/src/unterminated.ts"),
          startLine: 1,
          endLine: 1,
          label: "Unterminated final line"
        }]
      )

      const changedRelatedLocations = yield* execute({
        ...suggestion,
        relatedLocations: [{
          path: PrReviewPath.make(EVIDENCE_PATH),
          startLine: 41,
          endLine: 41,
          label: "Unchanged nearby line"
        }, {
          path: PrReviewPath.make(EVIDENCE_PATH),
          startLine: 42,
          endLine: 42,
          label: "Added nearby line"
        }]
      })
      assert.deepStrictEqual(
        changedRelatedLocations.result.suggestions[0]?.relatedLocations,
        [{
          path: PrReviewPath.make(EVIDENCE_PATH),
          startLine: 42,
          endLine: 42,
          label: "Added nearby line"
        }]
      )

      const deletionOnlyFile = yield* execute({
        ...suggestion,
        anchor: {
          _tag: "file",
          path: PrReviewPath.make("packages/control-center/src/deleted.ts")
        },
        evidence: {
          path: PrReviewPath.make("packages/control-center/src/deleted.ts"),
          startLine: 1,
          endLine: 1,
          excerpt: "const obsolete = true"
        }
      })
      assert.deepStrictEqual(deletionOnlyFile.result.suggestions[0]?.anchor, {
        _tag: "file",
        path: PrReviewPath.make("packages/control-center/src/deleted.ts"),
        line: 1,
        relativeFileVersion: "BEFORE"
      })

      const mixedDeletionAndAddition = yield* execute({
        ...suggestion,
        anchor: {
          _tag: "file",
          path: PrReviewPath.make("packages/control-center/src/mixed.ts")
        },
        evidence: {
          path: PrReviewPath.make("packages/control-center/src/mixed.ts"),
          startLine: 1,
          endLine: 1,
          excerpt: "const removed = true"
        }
      })
      assert.deepStrictEqual(mixedDeletionAndAddition.result.suggestions, [])
    }).pipe(
      // @effect-diagnostics-next-line strictEffectProvide:off
      Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
      Effect.scoped
    ))

  it.effect("drives full-project exploration through sandbox tools and publishes only anchored suggestions", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    const activity = new Array<AgentRuntimeEvent>()
    const currentRequest = AgentJobPrompt.make("CURRENT_REQUEST_UNIQUE_MARKER")
    const priorRequest = AgentJobPrompt.make("PRIOR_REQUEST_UNIQUE_MARKER")
    const contextualClaim: ClaimedAgentJob = {
      ...claim,
      prompt: currentRequest,
      context: {
        ...claim.context,
        task: {
          ...claim.context.task,
          context: PrReviewThreadContextSnapshot.make({
            recentRequests: [{
              jobId: JOB_ID,
              prompt: priorRequest,
              subjectRevision: HEAD_REVISION,
              requestedAt: LEASE_EXPIRES_AT
            }],
            priorRuns: [],
            historyTruncated: false
          })
        }
      }
    }
    return runExecutor(
      completeScript(),
      observation,
      Effect.gen(function*() {
        const executor = yield* PrReviewTaskExecutor
        return yield* executor.execute(
          contextualClaim,
          (event) =>
            Effect.sync(() => {
              activity.push(event)
            })
        )
      })
    ).pipe(
      Effect.tap(({ fake, result }) =>
        Effect.sync(() => {
          assert.strictEqual(result.schemaVersion, 3)
          assert.strictEqual(result.completion.status, "complete")
          assert.strictEqual(result.suggestions.length, 1)
          assert.strictEqual(
            result.suggestions[0]?.suggestionId,
            "sha256:2abe7027e1386a518ea5d236dbc75815ec5cd3dfd2e8c0d47ddf7b20ca3fc126"
          )
          assert.deepStrictEqual(
            observation.operations.slice(0, 3),
            ["listFiles", "runCommand", "runCommand"]
          )
          assert.isTrue(
            observation.commands.some((command) => command.startsWith("revisions.diff "))
          )
          assert.isTrue(
            observation.commands.some((command) => command === `revisions.blob ${HEAD_REVISION}:${EVIDENCE_PATH}`)
          )
          assert.strictEqual(observation.requests.length, 1)
          assert.strictEqual(fake.requests.length, 4)
          const systemMessage = fake.requests[0]?.prompt.content.find(({ role }) => role === "system")
          assert.include(
            systemMessage?.content ?? "",
            "present in the head must target added lines"
          )
          assert.include(
            systemMessage?.content ?? "",
            "deletion-only file suggestion"
          )
          assert.include(systemMessage?.content ?? "", "target deleted base lines")
          const firstPrompt = JSON.stringify(fake.requests[0]?.prompt.content)
          assert.include(firstPrompt, priorRequest)
          assert.include(firstPrompt, currentRequest)
          assert.strictEqual(firstPrompt.split(currentRequest).length - 1, 1)
          assert.isTrue(
            activity.some((event) =>
              event._tag === "started" &&
              event.runtimeMetadata?.implementation === "codex-cli" &&
              event.runtimeMetadata.version === "1.2.3"
            )
          )
          assert.isTrue(activity.some((event) => event._tag === "output" && event.channel === "progress"))
        })
      ),
      Effect.asVoid
    )
  })

  it.effect("drops unverifiable suggestions while retaining a durable report and live activity", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    const activity = new Array<AgentRuntimeEvent>()
    return runExecutor(
      completeScript(),
      observation,
      Effect.gen(function*() {
        const executor = yield* PrReviewTaskExecutor
        return yield* executor.execute(
          claim,
          (event) =>
            Effect.sync(() => {
              activity.push(event)
            })
        )
      }),
      "@@ -43 +43 @@\n-const unsafe = false\n+const safe = true\n"
    ).pipe(
      Effect.tap(({ result }) =>
        Effect.sync(() => {
          assert.deepStrictEqual(result.suggestions, [])
          assert.isTrue(
            activity.some((event) =>
              event._tag === "output" &&
              event.channel === "progress" &&
              event.text.startsWith("Rejected unverifiable suggestion")
            )
          )
        })
      ),
      Effect.asVoid
    )
  })

  it.effect("propagates a typed revision-read timeout during replacement validation", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    const replacementSuggestion = {
      ...suggestion,
      replacement: {
        reviewedHead: HEAD_REVISION,
        unifiedDiff: [
          `--- a/${EVIDENCE_PATH}`,
          `+++ b/${EVIDENCE_PATH}`,
          "@@ -42,1 +42,1 @@",
          `-${EVIDENCE_EXCERPT}`,
          "+const unsafe = false"
        ].join("\n"),
        explanation: "Use the safe value."
      }
    }
    return runExecutor(
      completeScript({
        schemaVersion: 3,
        completion: { status: "complete" },
        suggestions: [replacementSuggestion],
        notes: []
      }),
      observation,
      Effect.gen(function*() {
        const executor = yield* PrReviewTaskExecutor
        return yield* executor.execute(claim)
      }),
      undefined,
      undefined,
      makeSessionLayer(
        observation,
        undefined,
        undefined,
        new PrReviewSandboxSessionError({ reason: "command-timeout" })
      )
    ).pipe(
      Effect.result,
      Effect.tap((result) =>
        Effect.sync(() => {
          assert.isTrue(Result.isFailure(result))
          if (Result.isFailure(result)) {
            assert.strictEqual(result.failure._tag, "AgentProviderError")
            if (result.failure._tag === "AgentProviderError") {
              assert.strictEqual(result.failure.phase, "timeout")
              assert.strictEqual(result.failure.reviewCause, "command-timeout")
              assert.strictEqual(result.failure.reviewStage, "result-validation")
              assert.isTrue(result.failure.retryable)
            }
          }
        })
      ),
      Effect.asVoid
    )
  })

  it.effect("keeps sandbox acquisition failures at sandbox start", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    return runExecutor(
      completeScript(),
      observation,
      Effect.gen(function*() {
        const executor = yield* PrReviewTaskExecutor
        return yield* executor.execute(claim)
      }),
      undefined,
      undefined,
      makeSessionLayer(
        observation,
        undefined,
        undefined,
        undefined,
        undefined,
        false,
        undefined,
        undefined,
        "codex",
        undefined,
        undefined,
        new PrReviewSandboxSessionError({ reason: "sandbox-unavailable" })
      )
    ).pipe(
      Effect.result,
      Effect.tap((result) =>
        Effect.sync(() => {
          assert.isTrue(Result.isFailure(result))
          if (Result.isFailure(result)) {
            assert.strictEqual(result.failure._tag, "AgentProviderError")
            if (result.failure._tag === "AgentProviderError") {
              assert.strictEqual(result.failure.reviewCause, "sandbox-unavailable")
              assert.strictEqual(result.failure.reviewStage, "sandbox-start")
            }
          }
        })
      ),
      Effect.asVoid
    )
  })

  it.effect("classifies rejected revision-read output as result validation", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    const replacementSuggestion = {
      ...suggestion,
      replacement: {
        reviewedHead: HEAD_REVISION,
        unifiedDiff: [
          `--- a/${EVIDENCE_PATH}`,
          `+++ b/${EVIDENCE_PATH}`,
          "@@ -42,1 +42,1 @@",
          `-${EVIDENCE_EXCERPT}`,
          "+const unsafe = false"
        ].join("\n"),
        explanation: "Use the safe value."
      }
    }
    return runExecutor(
      completeScript({
        schemaVersion: 3,
        completion: { status: "complete" },
        suggestions: [replacementSuggestion],
        notes: []
      }),
      observation,
      Effect.gen(function*() {
        const executor = yield* PrReviewTaskExecutor
        return yield* executor.execute(claim)
      }),
      undefined,
      undefined,
      makeSessionLayer(
        observation,
        undefined,
        undefined,
        new PrReviewSandboxSessionError({ reason: "output-rejected" })
      )
    ).pipe(
      Effect.result,
      Effect.tap((result) =>
        Effect.sync(() => {
          assert.isTrue(Result.isFailure(result))
          if (Result.isFailure(result)) {
            assert.strictEqual(result.failure._tag, "AgentProviderError")
            if (result.failure._tag === "AgentProviderError") {
              assert.strictEqual(result.failure.reviewCause, "output-rejected")
              assert.strictEqual(result.failure.reviewStage, "result-validation")
            }
          }
        })
      ),
      Effect.asVoid
    )
  })

  it.effect("classifies post-run sandbox cleanup failures as cleanup", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    return runExecutor(
      completeScript({
        schemaVersion: 3,
        completion: { status: "complete" },
        suggestions: [],
        notes: []
      }),
      observation,
      Effect.gen(function*() {
        const executor = yield* PrReviewTaskExecutor
        return yield* executor.execute(claim)
      }),
      undefined,
      undefined,
      makeSessionLayer(
        observation,
        undefined,
        undefined,
        undefined,
        undefined,
        false,
        undefined,
        undefined,
        "codex",
        undefined,
        new PrReviewSandboxSessionError({ reason: "cleanup-failed" })
      )
    ).pipe(
      Effect.result,
      Effect.tap((result) =>
        Effect.sync(() => {
          assert.isTrue(Result.isFailure(result))
          if (Result.isFailure(result)) {
            assert.strictEqual(result.failure._tag, "AgentProviderError")
            if (result.failure._tag === "AgentProviderError") {
              assert.strictEqual(result.failure.reviewCause, "cleanup-failed")
              assert.strictEqual(result.failure.reviewStage, "cleanup")
            }
          }
        })
      ),
      Effect.asVoid
    )
  })

  it.effect("deduplicates validated suggestions by their host-derived identity", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    const activity = new Array<AgentRuntimeEvent>()
    const firstLocation = {
      path: PrReviewPath.make("packages/control-center/test/a.ts"),
      startLine: 42,
      endLine: 42,
      label: "First occurrence"
    }
    const secondLocation = {
      path: PrReviewPath.make("packages/control-center/test/b.ts"),
      startLine: 42,
      endLine: 42,
      label: "Second occurrence"
    }
    return runExecutor(
      completeScript({
        schemaVersion: 3,
        completion: { status: "complete" },
        suggestions: [
          { ...suggestion, relatedLocations: [firstLocation] },
          {
            ...suggestion,
            relatedLocations: [
              secondLocation,
              { ...firstLocation, label: "Alternate occurrence" }
            ],
            confidence: {
              ...suggestion.confidence,
              reason: "A second model pass reached the same finding independently."
            }
          },
          {
            ...suggestion,
            problem: "A distinct unsafe value is enabled.",
            relatedLocations: [firstLocation]
          }
        ],
        notes: []
      }),
      observation,
      Effect.gen(function*() {
        const executor = yield* PrReviewTaskExecutor
        return yield* executor.execute(
          claim,
          (event) =>
            Effect.sync(() => {
              activity.push(event)
            })
        )
      })
    ).pipe(
      Effect.tap(({ result }) =>
        Effect.sync(() => {
          assert.strictEqual(result.suggestions.length, 2)
          assert.deepStrictEqual(result.suggestions[0]?.relatedLocations, [
            { ...firstLocation, label: "Alternate occurrence" },
            secondLocation
          ])
          assert.isTrue(
            activity.some((event) =>
              event._tag === "output" &&
              event.channel === "progress" &&
              event.text.startsWith("Merged duplicate validated suggestion")
            )
          )
        })
      ),
      Effect.asVoid
    )
  })

  it.effect("validates related locations from the complete retained diff artifact", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    const retainedDiff = `${"x".repeat(32 * 1_024)}\n@@ -0,0 +80 @@\n+const paged = true\n`
    const pagedLocation = {
      path: PrReviewPath.make("packages/control-center/test/paged.ts"),
      startLine: 80,
      endLine: 80,
      label: "Changed beyond the visible prefix"
    }
    return runExecutor(
      completeScript({
        schemaVersion: 3,
        completion: { status: "complete" },
        suggestions: [{ ...suggestion, relatedLocations: [pagedLocation] }],
        notes: []
      }),
      observation,
      Effect.gen(function*() {
        const executor = yield* PrReviewTaskExecutor
        return yield* executor.execute(claim)
      }),
      undefined,
      undefined,
      makeSessionLayer(
        observation,
        undefined,
        undefined,
        undefined,
        retainedDiff
      )
    ).pipe(
      Effect.tap(({ result }) =>
        Effect.sync(() => {
          assert.deepStrictEqual(result.suggestions[0]?.relatedLocations, [pagedLocation])
        })
      ),
      Effect.asVoid
    )
  })

  it.effect("validates primary evidence and file anchors from the complete retained diff artifact", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    const retainedDiff = `${"x".repeat(65_535)}🙂\n@@ -0,0 +42 @@\n+${EVIDENCE_EXCERPT}\n`
    return runExecutor(
      completeScript({
        schemaVersion: 3,
        completion: { status: "complete" },
        suggestions: [{
          ...suggestion,
          anchor: {
            _tag: "file",
            path: PrReviewPath.make(EVIDENCE_PATH)
          }
        }],
        notes: []
      }),
      observation,
      Effect.gen(function*() {
        const executor = yield* PrReviewTaskExecutor
        return yield* executor.execute(claim)
      }),
      undefined,
      undefined,
      makeSessionLayer(
        observation,
        undefined,
        undefined,
        undefined,
        retainedDiff,
        true
      )
    ).pipe(
      Effect.tap(({ result }) =>
        Effect.sync(() => {
          assert.deepStrictEqual(result.suggestions[0]?.anchor, {
            _tag: "file",
            path: PrReviewPath.make(EVIDENCE_PATH),
            line: 42,
            relativeFileVersion: "AFTER"
          })
        })
      ),
      Effect.asVoid
    )
  })

  it.effect("reads evidence from the immutable head and drops excerpt mismatches", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    return runExecutor(
      completeScript(),
      observation,
      Effect.gen(function*() {
        const executor = yield* PrReviewTaskExecutor
        return yield* executor.execute(claim)
      }),
      undefined,
      "const modelPatchedThis = true"
    ).pipe(
      Effect.tap(({ result }) =>
        Effect.sync(() => {
          assert.deepStrictEqual(result.suggestions, [])
          assert.isTrue(
            observation.commands.some((command) => command.includes(`${HEAD_REVISION}:${EVIDENCE_PATH}`))
          )
        })
      ),
      Effect.asVoid
    )
  })

  it.effect("rejects execution when the frozen profile differs from the live catalog", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    const mismatchedClaim: ClaimedAgentJob = {
      ...claim,
      context: {
        ...claim.context,
        task: {
          ...claim.context.task,
          reviewProfile: {
            ...REVIEW_PROFILE,
            budgetMillis: REVIEW_PROFILE.budgetMillis - 1
          }
        }
      }
    }
    return runExecutor(
      completeScript(),
      observation,
      Effect.gen(function*() {
        const executor = yield* PrReviewTaskExecutor
        return yield* executor.execute(mismatchedClaim).pipe(Effect.result)
      })
    ).pipe(
      Effect.tap(({ result }) =>
        Effect.sync(() => {
          assert.isTrue(Result.isFailure(result))
          assert.deepStrictEqual(observation.requests, [])
        })
      ),
      Effect.asVoid
    )
  })

  it.effect("rejects assistant output before unbounded accumulation", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    return runExecutor(
      completeScript({
        schemaVersion: 3,
        completion: { status: "complete" },
        suggestions: Array.from({ length: 80 }, () => suggestion),
        notes: []
      }),
      observation,
      Effect.gen(function*() {
        const executor = yield* PrReviewTaskExecutor
        return yield* executor.execute(claim).pipe(Effect.result)
      })
    ).pipe(
      Effect.tap(({ result }) =>
        Effect.sync(() => {
          assert.isTrue(Result.isFailure(result))
          if (Result.isFailure(result)) {
            assert.strictEqual(result.failure._tag, "AgentProviderError")
            if (result.failure._tag === "AgentProviderError") {
              assert.strictEqual(
                result.failure.message,
                "PR review provider output exceeded the structured result limit."
              )
            }
          }
        })
      ),
      Effect.asVoid
    )
  })

  it.effect("accepts an inconclusive completion without inventing a model verdict", () => {
    const observation: SessionObservation = {
      commands: [],
      operations: [],
      requests: []
    }
    return runExecutor(
      completeScript({
        schemaVersion: 3,
        completion: {
          status: "unable-to-conclude",
          reason: "The project build dependency was unavailable."
        },
        suggestions: [],
        notes: []
      }),
      observation,
      Effect.gen(function*() {
        const executor = yield* PrReviewTaskExecutor
        return yield* executor.execute(claim)
      })
    ).pipe(
      Effect.tap(({ result }) =>
        Effect.sync(() => {
          assert.deepStrictEqual(result.suggestions, [])
          assert.strictEqual(result.completion.status, "unable-to-conclude")
          assert.isFalse("outcome" in result)
          assert.isFalse("verdict" in result)
        })
      ),
      Effect.asVoid
    )
  })

  it.layer(Layer.merge(NodeServices.layer, NodeCrypto.layer))((it) => {
    it.effect("validates evidence against the host checkout, not the agent-writable sandbox copy", () =>
      Effect.scoped(
        Effect.gen(function*() {
          const fileSystem = yield* FileSystem.FileSystem
          const path = yield* Path.Path
          const root = yield* fileSystem.realPath(
            yield* fileSystem.makeTempDirectoryScoped({ prefix: "pr-review-tamper-" })
          )
          const git = (cwd: string, command: string) =>
            runShellCommand(cwd, command).pipe(
              Effect.tap((result) => Effect.sync(() => assert.strictEqual(result.exitCode, 0, result.stderr.text))),
              Effect.map((result) => result.stdout.text.trim())
            )
          const commit = "git -c user.name=Review -c user.email=review@example.invalid commit --quiet"
          const source = (value: string) =>
            `${Array.from({ length: 41 }, (_, index) => `// line ${String(index + 1)}`).join("\n")}\n` +
            `const unsafe = ${value}\n`
          const forgedLine = "const unsafe = forged"

          // The host's source checkout: the sandbox mounts it read-only.
          const hostSource = path.join(root, "source")
          yield* fileSystem.makeDirectory(path.join(hostSource, path.dirname(EVIDENCE_PATH)), { recursive: true })
          yield* fileSystem.writeFileString(path.join(hostSource, "AGENTS.md"), "# Review instructions\n")
          yield* fileSystem.writeFileString(path.join(hostSource, EVIDENCE_PATH), source("false"))
          yield* git(hostSource, `git init --quiet && git add --all && ${commit} -m base`)
          const baseRevision = yield* git(hostSource, "git rev-parse HEAD")
          yield* fileSystem.writeFileString(path.join(hostSource, EVIDENCE_PATH), source("true"))
          yield* git(hostSource, `git add --all && ${commit} -m head`)
          const headRevision = yield* git(hostSource, "git rev-parse HEAD")
          const headBlob = yield* git(hostSource, `git rev-parse '${headRevision}:${EVIDENCE_PATH}'`)
          const forgedContent = source("forged")

          // The agent's writable copy, tampered two ways that leave every revision id unchanged.
          const copy = (name: string) => {
            const target = path.join(root, name)
            return git(root, `git clone --quiet --no-hardlinks '${hostSource}' '${target}'`).pipe(Effect.as(target))
          }
          const replaced = yield* copy("replaced")
          yield* fileSystem.writeFileString(path.join(root, "forged.ts"), forgedContent)
          const forgedBlob = yield* git(replaced, `git hash-object -w '${path.join(root, "forged.ts")}'`)
          yield* git(replaced, `git replace '${headBlob}' '${forgedBlob}'`)
          const overwritten = yield* copy("overwritten")
          const looseObject = path.join(overwritten, ".git", "objects", headBlob.slice(0, 2), headBlob.slice(2))
          yield* fileSystem.chmod(looseObject, 0o644)
          yield* fileSystem.writeFile(
            looseObject,
            deflateSync(
              new TextEncoder().encode(
                `blob ${String(new TextEncoder().encode(forgedContent).byteLength)}\0${forgedContent}`
              )
            )
          )
          for (const sandboxCopy of [replaced, overwritten]) {
            assert.include(yield* git(sandboxCopy, `git show '${headRevision}:${EVIDENCE_PATH}'`), forgedLine)
          }

          const reviewSubject = { ...subject, baseRevision, headRevision }
          const actualClaim = {
            ...claim,
            context: {
              ...claim.context,
              subjectRevision: headRevision,
              task: { ...claim.context.task, subject: reviewSubject }
            }
          } satisfies ClaimedAgentJob
          const review = (sandboxCopy: string, excerpt: string) =>
            Effect.gen(function*() {
              const observation: SessionObservation = { commands: [], operations: [], requests: [] }
              const sessionLayer = yield* makeRealGitSessionLayer(
                observation,
                sandboxCopy,
                baseRevision,
                headRevision,
                hostSource
              )
              const executed = yield* runExecutor(
                completeScript({
                  schemaVersion: 3,
                  completion: { status: "complete" },
                  suggestions: [{ ...suggestion, evidence: { ...suggestion.evidence, excerpt } }],
                  notes: []
                }, reviewSubject),
                observation,
                Effect.gen(function*() {
                  const executor = yield* PrReviewTaskExecutor
                  return yield* executor.execute(actualClaim)
                }),
                undefined,
                undefined,
                sessionLayer
              )
              return executed.result.suggestions.length
            })

          for (const sandboxCopy of [replaced, overwritten]) {
            assert.strictEqual(yield* review(sandboxCopy, forgedLine), 0, sandboxCopy)
            assert.strictEqual(yield* review(sandboxCopy, EVIDENCE_EXCERPT), 1, sandboxCopy)
          }
        })
      ))
  })
})
