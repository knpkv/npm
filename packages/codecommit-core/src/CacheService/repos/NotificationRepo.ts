import { Array as Arr, Clock, Context, Effect, Layer, Option, Schema } from "effect"
import type { Success } from "effect/Effect"
import * as SqlClient from "effect/sql/SqlClient"
import * as SqlSchema from "effect/sql/SqlSchema"
import type * as Statement from "effect/sql/Statement"
import { NotificationFilter } from "../../Domain.js"
import { CacheError } from "../CacheError.js"
import { DatabaseLive } from "../Database.js"
import type { NewNotification } from "../diff.js"
import { EventsHub, RepoChange } from "../EventsHub.js"

const NotificationRow = Schema.Struct({
  id: Schema.Number,
  pullRequestId: Schema.String,
  awsAccountId: Schema.String,
  type: Schema.String,
  message: Schema.String,
  title: Schema.String,
  profile: Schema.String,
  repositoryName: Schema.String,
  accountRegion: Schema.String,
  createdAt: Schema.String,
  read: Schema.Number
})

export type NotificationRow = typeof NotificationRow.Type
export type { NewNotification }

const DEFAULT_LIMIT = 20

/** The filter a query runs with: a caller's filter, or every notification. */
const NotificationQueryFilter = Schema.Literals([...NotificationFilter.literals, "all"])

export interface PaginatedNotifications {
  readonly items: ReadonlyArray<NotificationRow>
  readonly nextCursor?: number
}

// We fetch limit+1 rows; if we got more than limit, the extra row proves there's a next page.
// Trim to limit and use the last returned row's id as the cursor for the next request.
const paginate = (rows: ReadonlyArray<NotificationRow>, limit: number): PaginatedNotifications => {
  const [items, overflow] = Arr.splitAt(rows, limit)
  return Arr.isReadonlyArrayNonEmpty(overflow)
    ? { items, nextCursor: Option.getOrThrow(Arr.last(items)).id }
    : { items }
}

const cacheError = (op: string) => <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.mapError((cause) => new CacheError({ operation: `NotificationRepo.${op}`, cause })),
    Effect.withSpan(`NotificationRepo.${op}`)
  )

const makeNotificationRepo = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient
  const hub = yield* EventsHub

  // Keyed by the query filter, so a filter value core adds does not compile until it has a condition.
  const filterConditions = {
    all: [],
    system: [sql`pull_request_id = ''`],
    prs: [sql`pull_request_id != ''`]
  } satisfies { readonly [Filter in typeof NotificationQueryFilter.Type]: ReadonlyArray<Statement.Fragment> }

  const conditionsOf = (req: {
    readonly unreadOnly: boolean
    readonly filter: typeof NotificationQueryFilter.Type
  }): ReadonlyArray<Statement.Fragment> => [
    ...(req.unreadOnly ? [sql`read = 0`] : []),
    ...filterConditions[req.filter]
  ]

  const findAllUnpaginated = SqlSchema.findAll({
    Result: NotificationRow,
    Request: Schema.Struct({ unreadOnly: Schema.Boolean, filter: NotificationQueryFilter }),
    execute: (req) => sql`SELECT * FROM notifications WHERE ${sql.and(conditionsOf(req))} ORDER BY id DESC`
  })

  const findPaginated_ = SqlSchema.findAll({
    Result: NotificationRow,
    Request: Schema.Struct({
      unreadOnly: Schema.Boolean,
      cursor: Schema.Number,
      limit: Schema.Number,
      filter: NotificationQueryFilter
    }),
    execute: (req) =>
      sql`SELECT * FROM notifications WHERE ${
        sql.and([...conditionsOf(req), sql`id < ${req.cursor}`])
      } ORDER BY id DESC LIMIT ${req.limit}`
  })

  const add_ = (n: NewNotification) =>
    Clock.currentTimeMillis.pipe(
      Effect.flatMap((nowMs) =>
        sql`INSERT INTO notifications (
          pull_request_id, aws_account_id, type, message, title, profile,
          repository_name, account_region, created_at
        ) VALUES (
          ${n.pullRequestId}, ${n.awsAccountId}, ${n.type}, ${n.message}, ${n.title ?? ""}, ${n.profile ?? ""},
          ${n.repositoryName ?? ""}, ${n.accountRegion ?? ""}, ${new Date(nowMs).toISOString()}
        )`
      ),
      Effect.asVoid
    )

  const markRead_ = (id: number) => sql`UPDATE notifications SET read = 1 WHERE id = ${id}`.pipe(Effect.asVoid)

  const markUnread_ = (id: number) => sql`UPDATE notifications SET read = 0 WHERE id = ${id}`.pipe(Effect.asVoid)

  const markAllRead_ = () => sql`UPDATE notifications SET read = 1 WHERE read = 0`.pipe(Effect.asVoid)

  const publish = hub.publish(RepoChange.Notifications())

  const service = {
    findAll: (opts?: {
      readonly unreadOnly?: boolean
      readonly limit?: number
      readonly cursor?: number
      readonly filter?: NotificationFilter
    }): Effect.Effect<PaginatedNotifications, CacheError> => {
      const limit = opts?.limit ?? DEFAULT_LIMIT
      const unreadOnly = opts?.unreadOnly ?? false
      const cursor = opts?.cursor
      const filter: typeof NotificationQueryFilter.Type = opts?.filter ?? "all"

      if (cursor === undefined) {
        return findAllUnpaginated({ unreadOnly, filter }).pipe(
          Effect.map((rows) => paginate(rows, limit)),
          cacheError("findAll")
        )
      }

      const fetchLimit = limit + 1
      return findPaginated_({ unreadOnly, cursor, limit: fetchLimit, filter }).pipe(
        Effect.map((rows) => paginate(rows, limit)),
        cacheError("findAll")
      )
    },

    /**
     * Add a pull-request notification, unless an identical one (same pull request, type and message)
     * is still unread. A restart re-diffs every subscribed pull request, so without this one change
     * would be announced again each time. The check and the insert are one statement, so concurrent
     * refreshes announcing the same change write one copy; only a written one is published.
     */
    add: (n: NewNotification) =>
      Clock.currentTimeMillis.pipe(
        Effect.flatMap((nowMs) =>
          sql<{ id: number }>`INSERT INTO notifications (
              pull_request_id, aws_account_id, type, message, title, profile,
              repository_name, account_region, created_at
            )
            SELECT ${n.pullRequestId}, ${n.awsAccountId}, ${n.type}, ${n.message}, ${n.title ?? ""},
              ${n.profile ?? ""}, ${n.repositoryName ?? ""}, ${n.accountRegion ?? ""},
              ${new Date(nowMs).toISOString()}
            WHERE NOT EXISTS (
              SELECT 1 FROM notifications
              WHERE pull_request_id = ${n.pullRequestId} AND aws_account_id = ${n.awsAccountId}
                AND repository_name = ${n.repositoryName ?? ""} AND account_region = ${n.accountRegion ?? ""}
                AND type = ${n.type} AND message = ${n.message} AND read = 0
            )
            RETURNING id`
        ),
        Effect.flatMap((inserted) => inserted.length > 0 ? publish : Effect.void),
        cacheError("add")
      ),

    addSystem: (n: {
      readonly type: string
      readonly title: string
      readonly message: string
      readonly profile?: string
      /** Keep an existing unread notification with the same profile, type and title; insert nothing. */
      readonly deduplicate?: boolean
      /** Replace an existing unread notification with the same profile, type and title, so a summary stays current. */
      readonly replaceUnread?: boolean
    }) => {
      const insertRow = add_({
        pullRequestId: "",
        awsAccountId: "",
        type: n.type,
        message: n.message,
        title: n.title,
        profile: n.profile ?? ""
      })
      const insert = insertRow.pipe(Effect.tap(() => publish))

      if (n.replaceUnread === true) {
        // One transaction, and the unread summary keeps its id: clients alert on ids they have not seen,
        // so an unchanged summary must not look new. Nothing is written, or announced, when it is unchanged.
        const replaced = sql.withTransaction(
          sql<{ id: number; message: string }>`
            SELECT id, message FROM notifications
            WHERE profile = ${n.profile ?? ""} AND type = ${n.type} AND title = ${n.title}
              AND pull_request_id = '' AND read = 0
            ORDER BY id LIMIT 1
          `.pipe(
            Effect.flatMap(([current]) =>
              current === undefined
                ? insertRow.pipe(Effect.as(true))
                : current.message === n.message
                ? Effect.succeed(false)
                : sql`UPDATE notifications SET message = ${n.message} WHERE id = ${current.id}`.pipe(Effect.as(true))
            )
          )
        )
        return replaced.pipe(
          Effect.flatMap((changed) => changed ? publish : Effect.void),
          cacheError("addSystem")
        )
      }

      if (n.deduplicate !== true) {
        return insert.pipe(cacheError("addSystem"))
      }

      // Skip if an unread system notification with the same profile, type and title already exists.
      // The title names the scope or subject, so one profile's unrelated errors do not suppress each other.
      return sql<{ count: number }>`
          SELECT count(*) as count FROM notifications
          WHERE profile = ${n.profile ?? ""} AND type = ${n.type} AND title = ${n.title}
            AND pull_request_id = '' AND read = 0
        `.pipe(
        Effect.flatMap((rows) => (rows[0]?.count ?? 0) > 0 ? Effect.void : insert),
        cacheError("addSystem")
      )
    },

    markRead: (id: number) => markRead_(id).pipe(Effect.tap(() => publish), cacheError("markRead")),

    markUnread: (id: number) => markUnread_(id).pipe(Effect.tap(() => publish), cacheError("markUnread")),

    markAllRead: () => markAllRead_().pipe(Effect.tap(() => publish), cacheError("markAllRead")),

    unreadCount: () =>
      sql<{ count: number }>`SELECT count(*) as count FROM notifications WHERE read = 0`.pipe(
        Effect.map((rows) => rows[0]?.count ?? 0),
        cacheError("unreadCount")
      )
  }
  return service
})

export interface NotificationRepoContract extends Success<typeof makeNotificationRepo> {}

export class NotificationRepo extends Context.Service<
  NotificationRepo,
  NotificationRepoContract
>()("NotificationRepo") {
  static readonly Default = Layer.effect(NotificationRepo, makeNotificationRepo).pipe(
    Layer.provide(Layer.mergeAll(DatabaseLive, EventsHub.Default))
  )
}
