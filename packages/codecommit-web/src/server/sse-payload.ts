/**
 * The SSE snapshot contract, declared once for the server that writes it and the
 * browser that reads it.
 *
 * The server streams one {@link SsePayload} per state change from `/api/events/`
 * through {@link encodeSsePayload}; `useSSE` reads it back with
 * {@link decodeSsePayload}, through {@link SsePayloadRead}, which is derived from it.
 * A field added here reaches both sides, so the browser can no longer drop a field
 * it was never told about.
 *
 * **Gotchas**
 *
 * - The two directions use different codecs on purpose. The server encodes with
 *   the schema and `JSON.stringify`, which leaves out optional fields that are
 *   `undefined`. The JSON codec from `Schema.toCodecJson` would write them as
 *   `null` instead. The browser decodes with that JSON codec, which turns the ISO
 *   date strings back into `Date`s.
 *
 * @module
 */
import {
  AppStatus,
  AwsProfileName,
  AwsRegion,
  CallerIdentities,
  PullRequest,
  UnevaluatedPullRequest
} from "@knpkv/codecommit-core/Domain.js"
import { Effect, Schema } from "effect"
import { NotificationResponse, SandboxResponse } from "./Api.js"

const AccountState = Schema.Struct({
  profile: AwsProfileName,
  region: AwsRegion,
  enabled: Schema.Boolean
})

/** One full app-state snapshot, as streamed on every change. */
export const SsePayload = Schema.Struct({
  pullRequests: Schema.Array(PullRequest),
  accounts: Schema.Array(AccountState),
  // Which accounts are switched on, from the persisted config. Absent means the
  // config could not be read, and the browser then lists everything rather than
  // blanking the queue. `accounts` above is a profile-detection snapshot and is
  // not authoritative for this.
  enabledProfiles: Schema.optional(Schema.Array(Schema.String)),
  status: AppStatus,
  statusDetail: Schema.optional(Schema.String),
  error: Schema.optional(Schema.String),
  lastUpdated: Schema.optional(Schema.Date),
  currentUser: Schema.optional(Schema.String),
  // Per-account caller identity, keyed by profile. Absent until the first refresh resolves.
  callerIdentities: Schema.optional(CallerIdentities),
  // Pull requests the last refresh kept from cache because their approval rules failed to evaluate.
  unevaluatedPullRequests: Schema.optional(Schema.Array(UnevaluatedPullRequest)),
  unreadNotificationCount: Schema.Finite,
  notifications: Schema.Struct({
    items: Schema.Array(NotificationResponse),
    nextCursor: Schema.optional(Schema.Finite)
  }),
  sandboxes: Schema.Array(SandboxResponse),
  permissionPrompt: Schema.optional(Schema.Struct({
    id: Schema.String,
    operation: Schema.String,
    category: Schema.String,
    context: Schema.String
  })),
  /** Reads waiting for an answer in this process, with the first three contexts, while one is shown. */
  pendingReads: Schema.optional(Schema.Struct({ count: Schema.Finite, contexts: Schema.Array(Schema.String) }))
})

/** Server side: a snapshot as the JSON text of one SSE `data:` line. */
export const encodeSsePayload = (payload: typeof SsePayload.Type) =>
  Schema.encodeEffect(SsePayload)(payload).pipe(Effect.map((encoded) => JSON.stringify(encoded)))

/**
 * What the browser accepts: the server's snapshot, except that the notification count, the
 * notifications and the sandboxes may be absent. The server always sends them; the browser has
 * always read a snapshot without them, and the mocked streams in `e2e/` rely on that.
 */
export const SsePayloadRead = SsePayload.mapFields((fields) => ({
  ...fields,
  unreadNotificationCount: Schema.optional(fields.unreadNotificationCount),
  notifications: Schema.optional(fields.notifications),
  sandboxes: Schema.optional(fields.sandboxes)
}))

/** Browser side: one SSE message's data back to a snapshot. Throws when the text is not a snapshot. */
export const decodeSsePayload = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.toCodecJson(SsePayloadRead)))
