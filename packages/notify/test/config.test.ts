/**
 * The config file is the plug board: it must reject what no plugin understands, and a secret must come
 * only from the place the file names, never from the file itself. A secret that is missing breaks only
 * its own source, which is told once like any other broken source.
 */
import { NodeHttpClient, NodeServices } from "@effect/platform-node"
import { describe, expect, it, layer } from "@effect/vitest"
import * as AwsClientConfig from "@knpkv/codecommit-core/AwsClientConfig.js"
import { CodeCommitActivityClient, CodeCommitReadClient } from "@knpkv/codecommit-core/ReadClient.js"
import { ConfigProvider, Effect, FileSystem, Layer, Redacted } from "effect"
import { buildSources, loadConfig, readSecret, SecretUnreadable, withoutSecret } from "../src/Config.js"
import { describePass } from "../src/Report.js"

const writeTemp = (name: string, text: string) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const dir = yield* fs.makeTempDirectoryScoped()
    const file = `${dir}/${name}`
    yield* fs.writeFileString(file, text)
    return file
  })

const jira = {
  type: "jira",
  site: "https://example.atlassian.net",
  email: "someone@example.com",
  token: { env: "JIRA_API_TOKEN" }
}

// The clients buildSources needs; a codecommit source only reaches AWS when it polls.
const clients = Layer.mergeAll(
  NodeServices.layer,
  NodeHttpClient.layerUndici,
  CodeCommitActivityClient.live.pipe(
    Layer.provideMerge(CodeCommitReadClient.live),
    Layer.provide(Layer.mergeAll(AwsClientConfig.Default, NodeHttpClient.layerUndici))
  )
)

layer(clients)("config", (it) => {
  it.effect("reads sources and sinks by type", () =>
    Effect.gen(function*() {
      const file = yield* writeTemp("config.json", JSON.stringify({ sources: [jira], sinks: [{ type: "macos" }] }))
      const config = yield* loadConfig(file)
      expect(config.sources.map((source) => source.type)).toEqual(["jira"])
      expect(config.sinks.map((sink) => sink.type)).toEqual(["macos"])
    }).pipe(Effect.scoped))

  it.effect("a codecommit source names its accounts, and needs at least one", () =>
    Effect.gen(function*() {
      const codecommit = { type: "codecommit", accounts: [{ profile: "work", region: "eu-west-1" }] }
      const file = yield* writeTemp(
        "config.json",
        JSON.stringify({ sources: [codecommit], sinks: [{ type: "macos" }] })
      )
      expect((yield* loadConfig(file)).sources).toEqual([codecommit])
      const none = yield* writeTemp(
        "none.json",
        JSON.stringify({ sources: [{ ...codecommit, accounts: [] }], sinks: [{ type: "macos" }] })
      )
      expect((yield* Effect.flip(loadConfig(none)))._tag).toBe("ConfigInvalid")
    }).pipe(Effect.scoped))

  it.effect("an unknown plugin type is ConfigInvalid", () =>
    Effect.gen(function*() {
      const file = yield* writeTemp(
        "config.json",
        JSON.stringify({ sources: [{ type: "fax" }], sinks: [{ type: "macos" }] })
      )
      const error = yield* Effect.flip(loadConfig(file))
      expect(error._tag).toBe("ConfigInvalid")
    }).pipe(Effect.scoped))

  it.effect("no sink, a lookback that is not a positive whole number, or a site that is not a URL is ConfigInvalid", () =>
    Effect.gen(function*() {
      const invalid = [
        { sources: [jira], sinks: [] },
        { sources: [{ ...jira, lookbackHours: -5 }], sinks: [{ type: "macos" }] },
        { sources: [{ ...jira, lookbackHours: 1.5 }], sinks: [{ type: "macos" }] },
        { sources: [{ ...jira, site: "example.atlassian.net" }], sinks: [{ type: "macos" }] }
      ]
      for (const config of invalid) {
        const file = yield* writeTemp("config.json", JSON.stringify(config))
        const error = yield* Effect.flip(loadConfig(file))
        expect(error._tag).toBe("ConfigInvalid")
      }
    }).pipe(Effect.scoped))

  it.effect("a token file that cannot be read is SecretUnreadable, not missing", () =>
    Effect.gen(function*() {
      const fs = yield* FileSystem.FileSystem
      const dir = yield* fs.makeTempDirectoryScoped()
      const error = yield* Effect.flip(readSecret({ file: dir }))
      expect(error).toMatchObject({ _tag: "SecretUnreadable", file: dir })
      const gone = yield* Effect.flip(readSecret({ file: `${dir}/absent` }))
      expect(gone).toMatchObject({ _tag: "SecretMissing", where: `${dir}/absent` })
    }).pipe(Effect.scoped))

  it.effect("a missing token is one failing source named for it, not a failed run", () =>
    Effect.gen(function*() {
      const file = yield* writeTemp("config.json", JSON.stringify({ sources: [jira], sinks: [{ type: "macos" }] }))
      const [source, ...rest] = yield* buildSources(yield* loadConfig(file))
      expect(rest).toEqual([])
      expect(source?.name).toBe("jira")
      if (source === undefined) return
      const failure = yield* Effect.flip(source.poll({ keys: [] }))
      expect(failure).toMatchObject({
        _tag: "SourceFailed",
        source: "jira",
        reason: "secret",
        fix: "Provide the token in env JIRA_API_TOKEN"
      })
    }).pipe(Effect.scoped, Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromUnknown({}))))

  it.effect("an unreadable token file is a failing source that says what to fix", () =>
    Effect.gen(function*() {
      const source = withoutSecret("jira", new SecretUnreadable({ file: "/run/token", detail: "permission denied" }))
      const failure = yield* Effect.flip(source.poll({ keys: [] }))
      expect(failure).toMatchObject({ reason: "secret", fix: "Let this user read /run/token" })
    }))

  it.effect("reads a token from the named variable", () =>
    Effect.gen(function*() {
      const token = yield* readSecret({ env: "JIRA_API_TOKEN" })
      expect(Redacted.value(token)).toBe("t0ken")
    }).pipe(
      Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromUnknown({ JIRA_API_TOKEN: "t0ken" }))
    ))

  it.effect("reads a token file without its newline, and an empty one is missing", () =>
    Effect.gen(function*() {
      const file = yield* writeTemp("token", "t0ken\n")
      expect(Redacted.value(yield* readSecret({ file }))).toBe("t0ken")
      const empty = yield* writeTemp("empty", "\n")
      const error = yield* Effect.flip(readSecret({ file: empty }))
      expect(error).toMatchObject({ _tag: "SecretMissing", where: empty })
    }).pipe(Effect.scoped))
})

describe("describePass", () => {
  it("logs what was told, what failed and the delivery count", () => {
    expect(describePass({
      notices: [{ source: "jira", key: "ABC-1", title: "ABC-1 Fix", lines: ["Ann: hi", "Bob: ok"], url: "u" }],
      delivered: 1,
      sinkFailures: [],
      sourceFailures: []
    }, false)).toEqual(["to tell jira ABC-1 Fix: Ann: hi | Bob: ok", "1/1 delivered"])
  })
})
