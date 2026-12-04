/** Private provider coordinates and pinned authenticated clients; never serialize these snapshots. */
import {
  type AuthenticatedClockifyApi,
  type ClockifyApiConfigContract,
  make as makeClockifyApi
} from "@knpkv/clockify-api-client"
import { make as makeJiraApi } from "@knpkv/jira-api-client"
import { Effect, Option, Schema } from "effect"
import * as HttpClient from "effect/http/HttpClient"
import { ClockifyAuth } from "./ClockifyAuth.js"
import { JiraAccess, type JiraConnection } from "./JiraAccess.js"

export class ProviderSnapshotError extends Schema.TaggedError<ProviderSnapshotError>()("ProviderSnapshotError", {
  message: Schema.String,
  cause: Schema.optionalKey(Schema.Defect())
}) {}

export interface ClockifyWriteSnapshot {
  readonly auth: ClockifyApiConfigContract
  readonly client: AuthenticatedClockifyApi
  readonly scope: string
  readonly legacyScope: string
}

export interface JiraWriteSnapshot {
  readonly client: ReturnType<typeof makeJiraApi>
  readonly ledgerScope: string
  readonly heldScope: string
  readonly accountId: string
  readonly cloudId: string
  readonly siteUrl: string
}

export type JiraWriteState =
  | { readonly availability: "verified"; readonly snapshot: JiraWriteSnapshot }
  | { readonly availability: "not-logged-in" | "unverified"; readonly snapshot: null }

/**
 * Whether a re-read Jira connection is still the login a snapshot verified; only its token may differ.
 * An unknown account (an OAuth profile stored without user info) matches nothing, so such a login keeps
 * its verified token rather than borrowing another account's on the same site.
 */
export const sameJiraLogin = (
  pinned: Pick<JiraConnection, "method" | "cloudId" | "siteUrl" | "accountId">,
  current: Pick<JiraConnection, "method" | "cloudId" | "siteUrl" | "accountId">
): boolean =>
  pinned.method === current.method && pinned.cloudId === current.cloudId && pinned.siteUrl === current.siteUrl &&
  pinned.accountId !== "" && pinned.accountId === current.accountId

/** Bind all reads and mutations in an operation to one verified credential and selected provider endpoint. */
export const make = Effect.gen(function*() {
  const clockifyAuth = yield* ClockifyAuth
  const jiraAccess = yield* JiraAccess
  const httpClient = yield* HttpClient.HttpClient
  /** One decoded credential and endpoint back every Clockify read and write in this operation. */
  const clockifyWriteSnapshot: Effect.Effect<ClockifyWriteSnapshot, ProviderSnapshotError> = Effect.gen(function*() {
    const auth = yield* clockifyAuth.getConfig.pipe(
      Effect.mapError((cause) => new ProviderSnapshotError({ message: cause.message, cause }))
    )
    const endpoint = yield* Effect.try({
      try: () => new URL(auth.baseUrl),
      catch: (cause) => new ProviderSnapshotError({ message: "Configured Clockify endpoint is invalid", cause })
    })
    if (
      !["https:", "http:"].includes(endpoint.protocol) || endpoint.username !== "" ||
      endpoint.password !== "" || endpoint.search !== "" || endpoint.hash !== ""
    ) return yield* new ProviderSnapshotError({ message: "Configured Clockify endpoint is invalid" })
    const canonicalEndpoint = `${endpoint.origin}${endpoint.pathname.replace(/\/+$/u, "")}`
    const pinnedAuth = { ...auth, baseUrl: canonicalEndpoint }
    const client = makeClockifyApi(httpClient, pinnedAuth)
    const user = yield* client.getLoggedUser(undefined).pipe(
      Effect.mapError((cause) => new ProviderSnapshotError({ message: "Cannot verify the Clockify account", cause }))
    )
    if (user.id === "" || auth.userId !== user.id || auth.workspaceId === "" || auth.baseUrl === "") {
      return yield* new ProviderSnapshotError({ message: "Configured Clockify account does not match the credential" })
    }
    return {
      auth: pinnedAuth,
      client,
      scope: JSON.stringify(["clockify-v3", canonicalEndpoint, auth.workspaceId, user.id]),
      legacyScope: JSON.stringify([auth.workspaceId, user.id])
    }
  })

  /** Bind verification and worklog POST to one credential and its site, whether API token or OAuth. */
  const jiraWriteState: Effect.Effect<JiraWriteState> = Effect.gen(function*() {
    const read = yield* Effect.result(jiraAccess.connection)
    if (read._tag === "Failure") return { availability: "unverified", snapshot: null }
    if (Option.isNone(read.success)) return { availability: "not-logged-in", snapshot: null }
    const connection = read.success.value
    if (connection.cloudId === "" || connection.siteUrl === "") return { availability: "unverified", snapshot: null }
    // Pinned to this login's identity, not to its access token. An OAuth token lasts about an hour and
    // `jcf sync reconcile --agent` reads Jira again after hours of attribution, so a token captured
    // here 401s that read. Each request re-reads the connection and takes its refreshed credential
    // only while method, site and account are unchanged; any other login keeps the pinned one, which
    // fails closed rather than reading or writing another account.
    const resolveAuth = jiraAccess.connection.pipe(
      Effect.map(Option.match({
        onNone: () => connection.credential,
        onSome: (current) => sameJiraLogin(connection, current) ? current.credential : connection.credential
      })),
      // An unreadable login re-read is not a reason to switch accounts: keep the verified token, which
      // 401s if it has expired, and leave the cause in --log-level debug.
      Effect.catch((error) =>
        Effect.logDebug("Jira connection re-read failed; using the verified token", error).pipe(
          Effect.as(connection.credential)
        )
      )
    )
    const client = makeJiraApi(httpClient, { baseUrl: "", auth: connection.credential, resolveAuth })
    // A failed identity check is reported as "unverified" below; the cause is kept for --verbose.
    const live = yield* client.getCurrentUser({}).pipe(
      Effect.catch((error) => Effect.logDebug("Jira identity check failed", error).pipe(Effect.as(null)))
    )
    if (live?.accountId === undefined || live.accountId === "") {
      return { availability: "unverified", snapshot: null }
    }
    return {
      availability: "verified",
      snapshot: {
        client,
        ledgerScope: JSON.stringify([connection.cloudId, live.accountId]),
        heldScope: JSON.stringify([connection.cloudId, connection.siteUrl, live.accountId]),
        accountId: live.accountId,
        cloudId: connection.cloudId,
        siteUrl: connection.siteUrl
      }
    }
  })
  return { clockify: clockifyWriteSnapshot, jira: jiraWriteState }
})
