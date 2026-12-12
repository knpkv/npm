/**
 * The config file: which sources and sinks a run plugs in. Each entry's `type` picks a plugin, so a new
 * source or sink is one schema here and one case in {@link buildSources} / {@link buildSinks}.
 *
 * ```json
 * {
 *   "sources": [
 *     { "type": "jira", "site": "https://your-team.atlassian.net", "email": "you@example.com",
 *       "token": { "env": "JIRA_API_TOKEN" } },
 *     { "type": "codecommit", "accounts": [{ "profile": "work", "region": "eu-west-1" }] }
 *   ],
 *   "sinks": [{ "type": "macos", "sound": "default" }]
 * }
 * ```
 *
 * Secrets are never in the file: a token is named by an environment variable or a file that holds it.
 * CodeCommit reads its credentials from the named AWS profiles.
 *
 * @module
 */
import {
  type CodeCommitActivityClient,
  CodeCommitReadAccount,
  type CodeCommitReadClient
} from "@knpkv/codecommit-core/ReadClient.js"
import { makeCodeCommitSources } from "@knpkv/notify-codecommit"
import { SourceFailed } from "@knpkv/notify-core"
import type { Sink, Source } from "@knpkv/notify-core"
import { makeJiraSource } from "@knpkv/notify-jira"
import { makeMacosSink } from "@knpkv/notify-macos"
import * as Config from "effect/Config"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import type * as HttpClient from "effect/http/HttpClient"
import * as Redacted from "effect/Redacted"
import * as Schema from "effect/Schema"

/** Where a secret comes from: an environment variable, or a file holding only the secret. Give one. */
export const SecretRef = Schema.Union([
  Schema.Struct({ env: Schema.String }),
  Schema.Struct({ file: Schema.String })
])
export type SecretRef = typeof SecretRef.Type

/** A Jira Cloud source. */
export const JiraEntry = Schema.Struct({
  type: Schema.Literal("jira"),
  name: Schema.optionalKey(Schema.String),
  site: Schema.String.check(Schema.isPattern(/^https?:\/\/[^/\s]+/u)),
  email: Schema.String,
  token: SecretRef,
  lookbackHours: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThan(0)))
})

/** An AWS CodeCommit source: every repository of each profile and region listed. */
export const CodeCommitEntry = Schema.Struct({
  type: Schema.Literal("codecommit"),
  name: Schema.optionalKey(Schema.String),
  accounts: Schema.Array(CodeCommitReadAccount).check(Schema.isMinLength(1))
})

/** A macOS banner sink. */
export const MacosEntry = Schema.Struct({
  type: Schema.Literal("macos"),
  name: Schema.optionalKey(Schema.String),
  command: Schema.optionalKey(Schema.String),
  sound: Schema.optionalKey(Schema.String)
})

/**
 * The whole file. `state` defaults to the XDG state directory. At least one sink: with none, nothing would
 * ever count as shown. Names must differ within sources and within sinks; the pass checks that.
 */
export const NotifyConfig = Schema.Struct({
  state: Schema.optionalKey(Schema.String),
  sources: Schema.Array(Schema.Union([JiraEntry, CodeCommitEntry])),
  sinks: Schema.Array(Schema.Union([MacosEntry])).check(Schema.isMinLength(1))
})
export type NotifyConfig = typeof NotifyConfig.Type

/** The config file is missing or is not a valid config. */
export class ConfigInvalid extends Schema.TaggedError<ConfigInvalid>()("ConfigInvalid", {
  file: Schema.String,
  detail: Schema.String
}) {
  override get message(): string {
    return `config ${this.file}: ${this.detail}`
  }
}

/** A secret the config names could not be read. Its value is never part of the error. */
export class SecretMissing extends Schema.TaggedError<SecretMissing>()("SecretMissing", {
  where: Schema.String
}) {
  override get message(): string {
    return `secret not found in ${this.where}`
  }
}

const decodeConfig = Schema.decodeUnknownEffect(Schema.fromJsonString(NotifyConfig))

/** A secret file exists but cannot be read, such as one without read permission. */
export class SecretUnreadable extends Schema.TaggedError<SecretUnreadable>()("SecretUnreadable", {
  file: Schema.String,
  detail: Schema.String
}) {
  override get message(): string {
    return `secret file ${this.file} cannot be read: ${this.detail}`
  }
}

/** Reads and validates the config file. */
export const loadConfig = Effect.fn("notify.loadConfig")(function*(file: string) {
  const fs = yield* FileSystem.FileSystem
  const text = yield* fs.readFileString(file).pipe(
    Effect.mapError((error) => new ConfigInvalid({ file, detail: error.message }))
  )
  return yield* decodeConfig(text).pipe(
    Effect.mapError((error) => new ConfigInvalid({ file, detail: error.message }))
  )
})

/** Reads a secret. Surrounding whitespace, such as a file's trailing newline, is dropped. */
export const readSecret = Effect.fn("notify.readSecret")(function*(ref: SecretRef) {
  const fs = yield* FileSystem.FileSystem
  const text = "env" in ref
    ? yield* Config.String(ref.env).pipe(Effect.mapError(() => new SecretMissing({ where: `env ${ref.env}` })))
    : yield* fs.readFileString(ref.file).pipe(Effect.mapError((error) =>
      error.reason._tag === "NotFound"
        ? new SecretMissing({ where: ref.file })
        : new SecretUnreadable({ file: ref.file, detail: error.message })
    ))
  const value = text.trim()
  if (value === "") return yield* new SecretMissing({ where: "env" in ref ? `env ${ref.env}` : ref.file })
  return Redacted.make(value)
})

/**
 * A source whose secret could not be read: every poll fails with reason `secret`, so it is told once
 * like any other broken source while the other sources keep working, and it recovers on the first run
 * that finds the secret.
 */
export const withoutSecret = (source: string, error: SecretMissing | SecretUnreadable): Source => {
  const failure = error._tag === "SecretMissing"
    ? new SourceFailed({
      source,
      reason: "secret",
      detail: `No token: ${error.where} is empty or missing`,
      fix: `Provide the token in ${error.where}`
    })
    : new SourceFailed({
      source,
      reason: "secret",
      detail: `Token file ${error.file} cannot be read: ${error.detail}`,
      fix: `Let this user read ${error.file}`
    })
  return { name: source, poll: () => Effect.fail(failure) }
}

/** What building a source needs: secrets read from disk, HTTP, the CodeCommit clients. It cannot fail. */
type SourceBuild = Effect.Effect<
  ReadonlyArray<Source>,
  never,
  FileSystem.FileSystem | HttpClient.HttpClient | CodeCommitReadClient | CodeCommitActivityClient
>

const buildSource = (entry: NotifyConfig["sources"][number]): SourceBuild => {
  switch (entry.type) {
    case "jira":
      return Effect.flatMap(readSecret(entry.token), (apiToken) =>
        makeJiraSource({
          name: entry.name,
          site: entry.site,
          email: entry.email,
          apiToken,
          lookbackHours: entry.lookbackHours
        })).pipe(
          Effect.catchTags({
            SecretMissing: (error) => Effect.succeed(withoutSecret(entry.name ?? "jira", error)),
            SecretUnreadable: (error) => Effect.succeed(withoutSecret(entry.name ?? "jira", error))
          }),
          Effect.map((source) => [source])
        )
    case "codecommit":
      return makeCodeCommitSources({ name: entry.name, accounts: entry.accounts })
  }
}

/** Builds every configured source; a codecommit entry is one source per account. */
export const buildSources = (config: NotifyConfig) =>
  Effect.forEach(config.sources, buildSource).pipe(Effect.map((built) => built.flat()))

/** Builds every configured sink. */
export const buildSinks = (config: NotifyConfig) =>
  Effect.forEach(config.sinks, (entry) => {
    switch (entry.type) {
      case "macos":
        return makeMacosSink({ name: entry.name, command: entry.command, sound: entry.sound })
    }
  }).pipe(Effect.map((sinks): ReadonlyArray<Sink> => sinks))
