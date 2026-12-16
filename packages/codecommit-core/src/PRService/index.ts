/**
 * Pull request orchestration service.
 *
 * @category Service
 * @module
 */
import { Context, Effect, Layer, Option, Semaphore, SubscriptionRef } from "effect"
import type { Success } from "effect/Effect"
import { AwsClient } from "../AwsClient/index.js"
import { EventsHub } from "../CacheService/EventsHub.js"
import { CommentRepo } from "../CacheService/repos/CommentRepo.js"
import type { CommentCoordinates } from "../CacheService/repos/CommentRepo.js"
import { NotificationRepo } from "../CacheService/repos/NotificationRepo.js"
import type { PaginatedNotifications } from "../CacheService/repos/NotificationRepo.js"
import type { CachedPullRequest, SearchResult } from "../CacheService/repos/PullRequestRepo/index.js"
import { PullRequestRepo } from "../CacheService/repos/PullRequestRepo/index.js"
import { SubscriptionRepo } from "../CacheService/repos/SubscriptionRepo.js"
import type { SubscriptionCoordinates } from "../CacheService/repos/SubscriptionRepo.js"
import { SyncMetadataRepo } from "../CacheService/repos/SyncMetadataRepo.js"
import { ConfigService } from "../ConfigService/index.js"
import type { AppState, AwsProfileName, PRCommentLocation, PullRequestId } from "../Domain.js"
import { decodeCachedPR } from "./internal.js"
import { makeRefresh, type RefreshDeps } from "./refresh.js"
import { makeRefreshSinglePR, type RefreshSinglePRCoordinates } from "./refreshSinglePR.js"
import { makeSetAllAccounts } from "./setAllAccounts.js"
import { makeToggleAccount } from "./toggleAccount.js"
import { currentEnabledProfiles, enabledProfiles, retainEnabledAccountRows } from "./visibility.js"

export type { SearchResult } from "../CacheService/repos/PullRequestRepo/index.js"
export { CachedPRToPullRequest, decodeCachedPR, PullRequestToUpsertInput } from "./internal.js"
export type { RefreshSinglePRCoordinates, RefreshSinglePRError, RefreshSinglePRResult } from "./refreshSinglePR.js"

// ---------------------------------------------------------------------------
// Service Definition
// ---------------------------------------------------------------------------

const makePRService = Effect.gen(function*() {
  const configService = yield* ConfigService
  const awsClient = yield* AwsClient
  const prRepo = yield* PullRequestRepo
  const commentRepo = yield* CommentRepo
  const notificationRepo = yield* NotificationRepo
  const subscriptionRepo = yield* SubscriptionRepo
  const syncMetadataRepo = yield* SyncMetadataRepo
  const eventsHub = yield* EventsHub

  const provide = <A, E>(effect: Effect.Effect<A, E, RefreshDeps>): Effect.Effect<A, E> =>
    effect.pipe(
      Effect.provideService(ConfigService, configService),
      Effect.provideService(AwsClient, awsClient),
      Effect.provideService(PullRequestRepo, prRepo),
      Effect.provideService(CommentRepo, commentRepo),
      Effect.provideService(NotificationRepo, notificationRepo),
      Effect.provideService(SubscriptionRepo, subscriptionRepo),
      Effect.provideService(SyncMetadataRepo, syncMetadataRepo),
      Effect.provideService(EventsHub, eventsHub)
    )

  // Load cached PRs to show immediately. The cache keeps rows for accounts the
  // user switched off, so an unreadable config hides everything until the first
  // refresh reports the real failure — never the other way round.
  const seedEnabled = yield* enabledProfiles.pipe(
    Effect.tapError((cause) => Effect.logWarning("PRService: enabled accounts unreadable at startup", cause)),
    Effect.catch(() => Effect.succeed<ReadonlySet<string>>(new Set()))
  )
  const allCachedPRs = yield* prRepo.findAll().pipe(Effect.catch(() => Effect.succeed<Array<CachedPullRequest>>([])))
  const cachedPRs = retainEnabledAccountRows(allCachedPRs, seedEnabled)

  const state = yield* SubscriptionRef.make<AppState>({
    pullRequests: cachedPRs.map((pr) => decodeCachedPR(pr)),
    accounts: [],
    status: "idle"
  })

  /**
   * Which accounts are switched on, straight from the persisted config, or
   * `None` when it cannot be read. Queue-shaped surfaces outside this process —
   * the browser — filter with this rather than with `AppState.accounts`, which
   * is a profile-detection snapshot and comes back empty on a bad read.
   */
  const enabledAccountProfiles: Effect.Effect<Option.Option<ReadonlySet<string>>> = provide(currentEnabledProfiles)

  const refreshSem = yield* Semaphore.make(1)
  const refreshEffect: Effect.Effect<void, never, RefreshDeps> = makeRefresh(state)
  const refresh: Effect.Effect<void> = refreshSem.withPermits(1)(provide(refreshEffect))
  const toggleAccount = makeToggleAccount(refresh)
  const setAllAccounts = makeSetAllAccounts(refresh)
  const refreshSinglePR = makeRefreshSinglePR(state)

  return {
    state,
    enabledAccountProfiles,
    refresh,
    toggleAccount: (profile: AwsProfileName) => provide(toggleAccount(profile)),
    setAllAccounts: (enabled: boolean, profiles?: Array<AwsProfileName>) => provide(setAllAccounts(enabled, profiles)),
    // Cache delegates – absorb CacheError at the PRService boundary
    searchPullRequests: (
      query: string,
      opts?: { readonly limit?: number; readonly offset?: number }
    ) =>
      prRepo.search(query, opts).pipe(
        Effect.tapError((e) => Effect.logWarning("PRService.searchPullRequests", e)),
        Effect.catch(() => Effect.succeed<SearchResult>({ items: [], total: 0, hasMore: false }))
      ),
    subscribe: (awsAccountId: string, prId: PullRequestId, coordinates?: SubscriptionCoordinates) =>
      // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
      subscriptionRepo.subscribe(awsAccountId, prId, coordinates).pipe(Effect.catch(() => Effect.void)),
    unsubscribe: (awsAccountId: string, prId: PullRequestId, coordinates?: SubscriptionCoordinates) =>
      // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
      subscriptionRepo.unsubscribe(awsAccountId, prId, coordinates).pipe(Effect.catch(() => Effect.void)),
    getSubscriptions: () =>
      subscriptionRepo.findAll().pipe(
        Effect.catch(() =>
          Effect.succeed<
            ReadonlyArray<{
              awsAccountId: string
              pullRequestId: string
              repositoryName: string | null
              accountRegion: string | null
            }>
          >([])
        )
      ),
    isSubscribed: (awsAccountId: string, prId: PullRequestId, coordinates?: SubscriptionCoordinates) =>
      // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
      subscriptionRepo.isSubscribed(awsAccountId, prId, coordinates).pipe(Effect.catch(() => Effect.succeed(false))),
    getPersistentNotifications: (
      opts?: { readonly unreadOnly?: boolean; readonly limit?: number; readonly cursor?: number }
    ) =>
      notificationRepo.findAll(opts).pipe(
        Effect.catch(() => Effect.succeed<PaginatedNotifications>({ items: [] }))
      ),
    // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
    markNotificationRead: (id: number) => notificationRepo.markRead(id).pipe(Effect.catch(() => Effect.void)),
    // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
    markAllNotificationsRead: () => notificationRepo.markAllRead().pipe(Effect.catch(() => Effect.void)),
    // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
    getUnreadNotificationCount: () => notificationRepo.unreadCount().pipe(Effect.catch(() => Effect.succeed(0))),
    getCachedComments: (awsAccountId: string, prId: PullRequestId, coordinates?: CommentCoordinates) =>
      commentRepo.find(awsAccountId, prId, coordinates).pipe(
        // ast-grep-ignore: no-silent-catch-all -- follow-up: silent fallback; fail with a typed error, log it, or mark it best-effort
        Effect.catch(() => Effect.succeed(Option.none<ReadonlyArray<PRCommentLocation>>()))
      ),
    refreshSinglePR: (
      awsAccountId: string,
      prId: PullRequestId,
      coordinates?: RefreshSinglePRCoordinates
    ) => provide(refreshSinglePR(awsAccountId, prId, coordinates))
  }
})

export interface PRServiceContract extends Success<typeof makePRService> {}

export class PRService extends Context.Service<
  PRService,
  PRServiceContract
>()("@knpkv/codecommit-core/PRService") {
  static readonly Default = Layer.effect(PRService, makePRService)
}

// Module-level alias for namespace consumers (barrel uses `export * as PRService`)
export const PRServiceLive = PRService.Default
