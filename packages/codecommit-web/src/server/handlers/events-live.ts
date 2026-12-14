/**
 * SSE event stream handler — pushes full app state to the browser.
 *
 * Streams a serialized `SsePayload` (pull requests, accounts, notifications,
 * sandboxes, pending review count, permission prompts) on every state or
 * repo change. The payload schema lives in `../sse-payload.ts`, shared with the
 * browser's `useSSE`.
 *
 * **Mental model**
 *
 * - Uses handleRaw (not handle) to bypass schema response encoding
 * - Merges stateChanges (SubscriptionRef) + repoChanges (EventsHub), debounced 200ms
 * - 30s keepalive heartbeat prevents browser/proxy timeout
 *
 * @module
 */
import { CacheService, PRService } from "@knpkv/codecommit-core"
import { PermissionGateLiveTag } from "@knpkv/codecommit-core/PermissionService/PermissionGateLive.js"
import { Duration, Effect, Option, Ref, Schedule, Stream, SubscriptionRef } from "effect"
import { HttpServerResponse } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import type { NotificationResponse, SandboxResponse } from "../Api.js"
import { CodeCommitApi } from "../Api.js"
import { encodeSsePayload } from "../sse-payload.js"
import { encodeSandbox } from "./sandbox-live.js"

const encoder = new TextEncoder()

// SSE keepalive — prevents browser timeout
const keepalive = Stream.schedule(
  Stream.succeed(encoder.encode(":\n\n")),
  Schedule.spaced(Duration.seconds(30))
)

export const EventsLive = HttpApiBuilder.group(CodeCommitApi, "events", (handlers) =>
  Effect.gen(function*() {
    const prService = yield* PRService.PRService
    const prRepo = yield* CacheService.PullRequestRepo
    const notificationRepo = yield* CacheService.NotificationRepo
    const sandboxRepo = yield* CacheService.SandboxRepo
    const hub = yield* CacheService.EventsHub
    const permGate = yield* PermissionGateLiveTag

    // Cache unread count + notifications — re-query on relevant triggers
    // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
    const initialCount = yield* notificationRepo.unreadCount().pipe(Effect.catchIf(() => true, () => Effect.succeed(0)))
    const lastUnreadRef = yield* Ref.make(initialCount)
    const initialNotifications = yield* notificationRepo.findAll({ limit: 20 }).pipe(
      // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
      Effect.catchIf(() => true, () => {
        const items: ReadonlyArray<typeof NotificationResponse.Type> = []
        return Effect.succeed({ items })
      })
    )
    const lastNotificationsRef = yield* Ref.make(initialNotifications)

    // Build full SSE payload — reused for initial event + change events
    const buildPayload = (refreshNotifs: boolean) =>
      Effect.gen(function*() {
        const prState = yield* SubscriptionRef.get(prService.state)
        // The whole cache: the browser resolves a PR detail route from this list,
        // and a URL may name a pull request the queue hides. Queue-shaped views
        // filter it through `queuePullRequests`. Deliberately no fallback to
        // `state.pullRequests`: that one is account-filtered, so serving it here
        // would dead-end exactly those routes. Retry failed reads for the
        // request's lifetime: an idle app may emit no further change event when
        // the database recovers. Request interruption cancels the retry.
        const pullRequests = yield* prRepo.findAll().pipe(
          Effect.tapError((cause) => Effect.logWarning("SSE cache read failed, retrying", cause)),
          Effect.retry(Schedule.spaced(Duration.seconds(1))),
          Effect.map((rows) => rows.map((row) => PRService.decodeCachedPR(row)))
        )
        const enabledProfiles = yield* prService.enabledAccountProfiles
        const unreadCount = refreshNotifs
          ? yield* notificationRepo.unreadCount().pipe(
            Effect.tap((c) => Ref.set(lastUnreadRef, c)),
            Effect.catch(() => Ref.get(lastUnreadRef))
          )
          : yield* Ref.get(lastUnreadRef)
        const notifications = refreshNotifs
          ? yield* notificationRepo.findAll({ limit: 20 }).pipe(
            Effect.tap((p) => Ref.set(lastNotificationsRef, p)),
            Effect.catch(() => Ref.get(lastNotificationsRef))
          )
          : yield* Ref.get(lastNotificationsRef)

        const sandboxes = yield* sandboxRepo.findAll().pipe(
          Effect.map((rows) => rows.map(encodeSandbox)),
          // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
          Effect.catch(() => {
            const sandboxes: ReadonlyArray<typeof SandboxResponse.Type> = []
            return Effect.succeed(sandboxes)
          })
        )

        const pendingPrompt = yield* permGate.getFirstPending()
        const pendingReads = pendingPrompt?.category === "read" ? yield* permGate.pendingOf("read", 3) : undefined

        const payload = yield* encodeSsePayload({
          accounts: prState.accounts,
          ...(Option.isSome(enabledProfiles) && { enabledProfiles: [...enabledProfiles.value] }),
          status: prState.status,
          pullRequests,
          statusDetail: prState.statusDetail,
          error: prState.error,
          lastUpdated: prState.lastUpdated,
          currentUser: prState.currentUser,
          callerIdentities: prState.callerIdentities,
          unevaluatedPullRequests: prState.unevaluatedPullRequests,
          unreadNotificationCount: unreadCount,
          notifications,
          sandboxes,
          permissionPrompt: pendingPrompt,
          pendingReads
        })

        return encoder.encode(`data: ${payload}\n\n`)
      }).pipe(
        Effect.catch((cause) =>
          Effect.logWarning("SSE payload failed", cause).pipe(
            Effect.map(() => encoder.encode(":\n\n"))
          )
        )
      )

    return handlers.handleRaw("stream", () =>
      Effect.gen(function*() {
        // Eagerly build initial snapshot before stream starts
        const initialChunk = yield* buildPayload(true)

        // Watch SubscriptionRef changes directly (no bridge daemon)
        const stateChanges = SubscriptionRef.changes(prService.state).pipe(
          Stream.map((): boolean => false)
        )
        // Repo changes via hub (PR upserts, notification adds, etc.)
        const repoChanges = hub.subscribe.pipe(
          Stream.map((): boolean => true)
        )

        const changes = Stream.merge(stateChanges, repoChanges).pipe(
          Stream.debounce(Duration.millis(200)),
          Stream.mapEffect((refreshNotifs) => buildPayload(refreshNotifs))
        )

        // merge (not concat) so subscriptions start immediately — no missed events
        return HttpServerResponse.stream(
          Stream.merge(
            Stream.concat(Stream.make(initialChunk), changes),
            keepalive
          ),
          {
            headers: {
              "content-type": "text/event-stream",
              "cache-control": "no-cache",
              "connection": "keep-alive"
            }
          }
        )
      }))
  }))
