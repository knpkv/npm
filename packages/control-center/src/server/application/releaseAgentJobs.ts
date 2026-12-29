/** Provider-neutral durable release-agent enqueue and replay operations. @module */
import { AgentContextFingerprint, AgentProviderError, AgentProviderId, AgentRuntimeEvent } from "@knpkv/ai-runtime"
import * as Digest from "effect/crypto/Digest"
import * as SecureRandom from "effect/crypto/SecureRandom"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import { Base64, Hex } from "effect/encoding"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"

import {
  DurableAgentPrompt,
  DurableAgentProviderId,
  ReleaseAgentThreadCursor,
  type ReleaseAgentThreadEvent
} from "../../api/agent.js"
import { JobId, ReleaseId, WorkspaceId } from "../../domain/identifiers.js"
import { UtcTimestamp } from "../../domain/utcTimestamp.js"
import { AgentRuntimeRegistry } from "../agent/AgentRuntimeRegistry.js"
import { renderDurableReleaseAgentPrompt } from "../agent/ReleaseAgentPrompt.js"
import { ApplicationServiceUnavailable, ReleaseAgentJobs } from "../api/ApplicationServices.js"
import { Persistence } from "../persistence/Persistence.js"
import {
  AgentEventCursor,
  AgentJobPrompt,
  type AgentThreadEvent,
  AgentThreadEventPageSize
} from "../persistence/repositories/agentJobModels.js"
import { assertAgentProviderAllowed } from "./agentWorkspacePolicy.js"
import { mapPersistenceRead, mapPersistenceWriteError } from "./errors.js"

const ContextIdentity = Schema.Struct({
  workspaceId: WorkspaceId,
  releaseId: ReleaseId,
  subjectRevision: Schema.String.check(Schema.isNonEmpty(), Schema.isMaxLength(500))
})

const UserMessagePayload = Schema.Struct({ prompt: DurableAgentPrompt })
const JobQueuedPayload = Schema.Struct({ providerId: AgentProviderId })
const CancellationRequestedPayload = Schema.Struct({ requestedAt: UtcTimestamp })
const ProviderFailurePayload = Schema.Struct({ error: AgentProviderError })

const unavailable = (): ApplicationServiceUnavailable => new ApplicationServiceUnavailable({ retryAt: null })

const decodePayload = <SchemaType, Encoded, Requirements, UnparsedInput>(
  schema: Schema.Codec<SchemaType, Encoded, Requirements, never>,
  payload: UnparsedInput
): Effect.Effect<SchemaType, ApplicationServiceUnavailable, Requirements> =>
  Schema.decodeUnknownEffect(schema)(payload).pipe(Effect.mapError(unavailable))

const runtimePayload = Effect.fn("ReleaseAgentJobs.runtimePayload")(function*(
  event: AgentThreadEvent
) {
  return yield* decodePayload(AgentRuntimeEvent, event.payload)
})

const mapThreadEvent = Effect.fn("ReleaseAgentJobs.mapThreadEvent")(function*(
  event: AgentThreadEvent
): Effect.fn.Return<ReleaseAgentThreadEvent, ApplicationServiceUnavailable> {
  const common = {
    eventSequence: yield* Schema.decodeUnknownEffect(ReleaseAgentThreadCursor)(event.eventSequence).pipe(
      Effect.mapError(unavailable)
    ),
    jobId: event.jobId,
    occurredAt: event.occurredAt
  }
  switch (event.eventKind) {
    case "user-message": {
      const payload = yield* decodePayload(UserMessagePayload, event.payload)
      return { _tag: "user-message", ...common, prompt: payload.prompt }
    }
    case "job-queued": {
      const payload = yield* decodePayload(JobQueuedPayload, event.payload)
      const providerId = yield* Schema.decodeUnknownEffect(DurableAgentProviderId)(payload.providerId).pipe(
        Effect.mapError(unavailable)
      )
      return { _tag: "job-queued", ...common, providerId }
    }
    case "job-started": {
      const payload = yield* runtimePayload(event)
      if (payload._tag !== "started") return yield* unavailable()
      return {
        _tag: "job-started",
        ...common,
        ...(!(payload.runtimeMetadata === undefined) && { runtimeMetadata: payload.runtimeMetadata })
      }
    }
    case "assistant-output": {
      const payload = yield* runtimePayload(event)
      if (payload._tag !== "output" || payload.channel !== "assistant") return yield* unavailable()
      return { _tag: "assistant-output", ...common, text: payload.text }
    }
    case "progress": {
      const payload = yield* runtimePayload(event)
      if (payload._tag !== "output" || payload.channel !== "progress") return yield* unavailable()
      return { _tag: "progress", ...common, text: payload.text }
    }
    case "usage": {
      const payload = yield* runtimePayload(event)
      if (payload._tag !== "usage") return yield* unavailable()
      return {
        _tag: "usage",
        ...common,
        inputTokens: payload.inputTokens,
        outputTokens: payload.outputTokens
      }
    }
    case "job-completed": {
      const payload = yield* runtimePayload(event)
      if (payload._tag !== "completed") return yield* unavailable()
      return { _tag: "job-completed", ...common, outcome: payload.outcome }
    }
    case "job-failed": {
      const payload = yield* decodePayload(ProviderFailurePayload, event.payload)
      return { _tag: "job-failed", ...common, retryable: payload.error.retryable }
    }
    case "review-report":
    case "review-suggestion-revised":
    case "review-suggestion-published":
      return yield* unavailable()
    case "cancel-requested": {
      const payload = yield* decodePayload(CancellationRequestedPayload, event.payload)
      return { _tag: "cancel-requested", ...common, requestedAt: payload.requestedAt }
    }
  }
})

/** Construct durable release-agent operations over the server persistence boundary. */
export const makeReleaseAgentJobs = Effect.gen(function*() {
  const digestService = yield* Digest.Digest
  const secureRandom = yield* SecureRandom.SecureRandom
  const persistence = yield* Persistence
  const runtimes = yield* AgentRuntimeRegistry

  const makeContextFingerprint = Effect.fn("ReleaseAgentJobs.makeContextFingerprint")(function*(input: {
    readonly workspaceId: typeof WorkspaceId.Type
    readonly releaseId: typeof ReleaseId.Type
    readonly subjectRevision: string
  }) {
    const contextJson = yield* Schema.encodeEffect(Schema.fromJsonString(ContextIdentity))(input).pipe(
      Effect.mapError(unavailable)
    )
    const contextBytes = yield* Effect.fromResult(
      Base64.decode(Base64.encode(contextJson))
    ).pipe(Effect.mapError(unavailable))
    const digest = yield* digestService.digest(Digest.sha256, contextBytes)
    return yield* Schema.decodeUnknownEffect(AgentContextFingerprint)(
      `sha256:${Hex.encode(digest)}`
    ).pipe(Effect.mapError(unavailable))
  })

  return ReleaseAgentJobs.of({
    enqueue: Effect.fn("ReleaseAgentJobs.enqueue")(function*(input) {
      const providerId = yield* Schema.decodeUnknownEffect(AgentProviderId)(input.request.providerId).pipe(
        Effect.mapError(unavailable)
      )
      yield* runtimes.select({
        providerId,
        model: input.request.model,
        access: input.request.profile,
        capability: "release-chat"
      }).pipe(Effect.mapError(unavailable))
      const release = yield* mapPersistenceRead(
        persistence.releases.get(input.workspaceId, input.releaseId)
      )
      const readiness = yield* mapPersistenceRead(
        persistence.readiness.readCurrent({
          _tag: "release",
          workspaceId: input.workspaceId,
          releaseId: input.releaseId
        })
      )
      if (readiness._tag !== "release") return yield* unavailable()
      const lastReadinessOutcome = (yield* mapPersistenceRead(
        persistence.events.readLatestReadinessOutcomes(input.workspaceId, [input.releaseId])
      ))[0]
      const readinessFailure = lastReadinessOutcome?.payload.reason === "readiness-failed"
        ? lastReadinessOutcome.payload.readinessFailure ?? null
        : null
      const subjectRevision = `release-revision:${release.revision}${
        readiness.record === null
          ? ""
          : `:readiness:${readiness.record.assessment.assessmentId}:${readiness.record.authority}`
      }`
      const providerPrompt = yield* Schema.decodeUnknownEffect(AgentJobPrompt)(
        renderDurableReleaseAgentPrompt(release.release, input.request.prompt, readiness.record, readinessFailure)
      ).pipe(Effect.mapError(unavailable))
      const jobId = yield* secureRandom.uuidV7().pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(JobId)),
        Effect.mapError(unavailable)
      )
      const contextFingerprint = yield* makeContextFingerprint({
        workspaceId: input.workspaceId,
        releaseId: input.releaseId,
        subjectRevision
      })
      const createdAt = yield* DateTime.now
      yield* persistence.workspaceSettings.readAtomically(input.workspaceId, (settings) =>
        Effect.gen(function*() {
          yield* assertAgentProviderAllowed(settings.settings.agent, String(providerId))
          yield* persistence.agentJobs.enqueue({
            workspaceId: input.workspaceId,
            releaseId: input.releaseId,
            jobId,
            providerId,
            model: input.request.model,
            access: input.request.profile,
            userPrompt: input.request.prompt,
            prompt: providerPrompt,
            contextFingerprint,
            subjectRevision,
            task: { _tag: "release-chat" },
            createdAt
          }).pipe(
            Effect.mapError(mapPersistenceWriteError),
            Effect.mapError((error) => error._tag === "ApplicationResourceNotFound" ? error : unavailable())
          )
        })).pipe(
          Effect.mapError((error) => {
            switch (error._tag) {
              case "ApplicationInvalidRequest":
              case "ApplicationResourceNotFound":
              case "ApplicationServiceUnavailable":
                return error
              // Persistence failures reach the client as unavailable, without their detail.
              case "PersistedRecordError":
              case "PersistenceOperationError":
              case "QuarantineWriteError":
              case "RecordNotFoundError":
                return unavailable()
            }
          })
        )
      return { releaseId: input.releaseId, jobId, state: "queued" }
    }),
    providers: Effect.fn("ReleaseAgentJobs.providers")(function*(workspaceId) {
      const settings = yield* persistence.workspaceSettings.get(workspaceId).pipe(
        Effect.mapError(unavailable)
      )
      const catalog = yield* runtimes.catalog().pipe(Effect.mapError(unavailable))
      const providers = catalog.providers
        .filter(({ providerId }) =>
          settings.settings.agent.allowedProviders.some(
            (allowedProvider) => allowedProvider === String(providerId)
          )
        )
        .map((provider) => {
          if (settings.settings.agent.toolPolicy === "review-sandbox") return provider
          const { reviewProfile: _, ...withoutReviewProfile } = provider
          return {
            ...withoutReviewProfile,
            capabilities: provider.capabilities.filter((capability) => capability !== "pr-review")
          }
        })
        .filter(({ capabilities }) => capabilities.length > 0)
      const defaultProvider = settings.settings.agent.defaultProvider
      const orderedProviders = defaultProvider === null
        ? providers
        : [
          ...providers.filter(({ providerId }) => String(providerId) === defaultProvider),
          ...providers.filter(({ providerId }) => String(providerId) !== defaultProvider)
        ]
      const defaultModel = settings.settings.agent.defaultModel
      return {
        providers: orderedProviders.map((provider) =>
          defaultModel !== null && String(provider.providerId) === defaultProvider &&
            provider.models.some((model) => String(model) === defaultModel)
            ? {
              ...provider,
              models: [
                ...provider.models.filter((model) => String(model) === defaultModel),
                ...provider.models.filter((model) => String(model) !== defaultModel)
              ]
            }
            : provider
        )
      }
    }),
    replay: Effect.fn("ReleaseAgentJobs.replay")(function*(input) {
      yield* mapPersistenceRead(
        persistence.releases.get(input.workspaceId, input.releaseId)
      )
      const after = yield* Schema.decodeUnknownEffect(AgentEventCursor)(input.after).pipe(
        Effect.mapError(unavailable)
      )
      const limit = yield* Schema.decodeUnknownEffect(AgentThreadEventPageSize)(input.limit).pipe(
        Effect.mapError(unavailable)
      )
      const events: Array<ReleaseAgentThreadEvent> = []
      let nextAgentCursor = after
      while (events.length < limit) {
        const remaining = AgentThreadEventPageSize.make(limit - events.length)
        const page = yield* mapPersistenceRead(
          persistence.agentJobs.threadAfter({
            workspaceId: input.workspaceId,
            releaseId: input.releaseId,
            after: nextAgentCursor,
            limit: remaining
          }).pipe(
            Effect.catchTag(
              "RecordNotFoundError",
              () => Effect.succeed({ events: [], nextCursor: nextAgentCursor })
            )
          )
        )
        if (page.events.length === 0) break
        if (page.nextCursor <= nextAgentCursor) {
          return yield* unavailable()
        }
        nextAgentCursor = page.nextCursor
        const visiblePage = yield* Effect.forEach(
          page.events.filter(
            ({ eventKind, task }) => eventKind !== "review-report" && task?._tag !== "pr-review"
          ),
          mapThreadEvent
        )
        for (const event of visiblePage) {
          events.push(event)
        }
        if (page.events.length < remaining) break
      }
      const nextCursor = yield* Schema.decodeUnknownEffect(ReleaseAgentThreadCursor)(nextAgentCursor).pipe(
        Effect.mapError(unavailable)
      )
      return { releaseId: input.releaseId, events, nextCursor }
    })
  })
})

/** Live provider-neutral durable release-agent application layer. */
export const releaseAgentJobsLayer: Layer.Layer<
  ReleaseAgentJobs,
  never,
  AgentRuntimeRegistry | Digest.Digest | SecureRandom.SecureRandom | Persistence
> = Layer.effect(
  ReleaseAgentJobs,
  makeReleaseAgentJobs
)

/** Admit durable release-chat work only for the workspace owned by the supervised worker. */
export const releaseAgentJobsLayerForWorkerWorkspace = (
  workerWorkspaceId: WorkspaceId
): Layer.Layer<
  ReleaseAgentJobs,
  never,
  AgentRuntimeRegistry | Digest.Digest | SecureRandom.SecureRandom | Persistence
> =>
  Layer.effect(
    ReleaseAgentJobs,
    makeReleaseAgentJobs.pipe(
      Effect.map((jobs) =>
        ReleaseAgentJobs.of({
          enqueue: (input) =>
            input.workspaceId === workerWorkspaceId
              ? jobs.enqueue(input)
              : Effect.fail(unavailable()),
          providers: jobs.providers,
          replay: jobs.replay
        })
      )
    )
  )

/** Durable replay remains readable while enqueue is disabled without a configured runtime. */
export const releaseAgentJobsUnavailableLayer: Layer.Layer<
  ReleaseAgentJobs,
  never,
  AgentRuntimeRegistry | Digest.Digest | SecureRandom.SecureRandom | Persistence
> = Layer.effect(
  ReleaseAgentJobs,
  makeReleaseAgentJobs.pipe(
    Effect.map((jobs) =>
      ReleaseAgentJobs.of({
        enqueue: () => Effect.fail(unavailable()),
        providers: jobs.providers,
        replay: jobs.replay
      })
    )
  )
)
