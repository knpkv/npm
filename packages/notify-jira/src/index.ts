/**
 * A Jira Cloud source for `@knpkv/notify-core`: issues assigned to the reader (comments, status changes,
 * reassignments to them), and mentions of them on issues they report or watch.
 *
 * **Mental model**
 *
 * - Each poll is one JQL search for issues updated within `lookbackHours`, with comments and the changelog
 *   expanded. An issue not updated recently is not read, which is fine: an item missing from a read is
 *   not an event, and the engine keeps what it saw.
 * - Basic auth: an account email and an API token, which does not expire mid-run the way an OAuth access
 *   token does. The token is held `Redacted` and never logged.
 * - Who "me" is comes from `/myself` on the first poll, so the reader's own comments and transitions are
 *   recognised by account id rather than by name.
 *
 * @module
 */
import { make } from "@knpkv/jira-api-client"
import type { Item, Source } from "@knpkv/notify-core"
import { SourceFailed } from "@knpkv/notify-core"
import * as Effect from "effect/Effect"
import * as HttpClient from "effect/http/HttpClient"
import * as Predicate from "effect/Predicate"
import type * as Redacted from "effect/Redacted"
import { FIELDS, toIssue } from "./Decode.js"
import { type Issue, itemOf } from "./Issue.js"

export * from "./Issue.js"

/** Options for {@link makeJiraSource}. */
export interface JiraSourceOptions {
  /** The source's name in state and banners. Default `jira`. */
  readonly name?: string | undefined
  /** The site, such as `https://your-team.atlassian.net`. */
  readonly site: string
  readonly email: string
  readonly apiToken: Redacted.Redacted<string>
  /** How far back a poll looks for updated issues. Default 24, longer than any outage worth catching up. */
  readonly lookbackHours?: number | undefined
}

/** Issues the reader is assigned, reports or watches, updated within the window. */
export const jqlFor = (lookbackHours: number): string =>
  `(assignee = currentUser() OR reporter = currentUser() OR watcher = currentUser()) ` +
  `AND updated >= -${lookbackHours}h ORDER BY updated DESC`

const PAGE_SIZE = 50
const MAX_PAGES = 10

/** What a failed Jira call carries that matters here: its tag, and the HTTP status when there was one. */
interface JiraCallFailure {
  readonly _tag: string
  readonly response?: { readonly status: number } | undefined
}

const failure = (source: string, site: string) => (error: JiraCallFailure): SourceFailed => {
  const status = error.response?.status
  if (status === 401 || status === 403) {
    return new SourceFailed({
      source,
      reason: "auth",
      detail: `Jira refused the credentials (${status})`,
      fix: `check the email and API token for ${site}`
    })
  }
  if (status !== undefined) {
    return new SourceFailed({ source, reason: `http-${status}`, detail: `Jira answered ${status}` })
  }
  return new SourceFailed({ source, reason: error._tag, detail: `Jira could not be read (${error._tag})` })
}

/** Builds the source. Needs an `HttpClient` (from `@effect/platform-node`'s `NodeHttpClient`). */
export const makeJiraSource = Effect.fn("notify.makeJiraSource")(function*(options: JiraSourceOptions) {
  const http = yield* HttpClient.HttpClient
  const name = options.name ?? "jira"
  const api = make(http, {
    baseUrl: options.site,
    auth: { type: "basic", email: options.email, apiToken: options.apiToken, siteUrl: options.site }
  })
  const jql = jqlFor(options.lookbackHours ?? 24)
  const failed = failure(name, options.site)

  const firstPage = { jql, fields: [...FIELDS], expand: "changelog", maxResults: PAGE_SIZE }
  const page = (nextPageToken: string | undefined) =>
    api.searchIssuesUsingJqlPost({
      payload: nextPageToken === undefined ? firstPage : { ...firstPage, nextPageToken }
    })

  const searchAll = Effect.gen(function*() {
    const issues: Array<Issue> = []
    let token: string | undefined
    for (let n = 0; n < MAX_PAGES; n++) {
      const result = yield* page(token)
      for (const bean of result.issues ?? []) {
        if (bean.key === undefined) continue
        issues.push(yield* toIssue(bean.key, bean.fields ?? {}, bean.changelog?.histories ?? []))
      }
      token = result.nextPageToken ?? undefined
      if (token === undefined || result.isLast === true) break
    }
    return issues
  })

  const poll = Effect.gen(function*() {
    const myself = yield* api.getCurrentUser(undefined)
    const me = myself.accountId
    if (me === undefined) {
      return yield* new SourceFailed({
        source: name,
        reason: "identity",
        detail: "Jira did not say who this account is"
      })
    }
    const issues = yield* searchAll
    return issues.map((issue): Item => itemOf(issue, me, options.site))
  }).pipe(Effect.mapError((error) => Predicate.isTagged(error, "SourceFailed") ? error : failed(error)))

  return { name, poll } satisfies Source
})
