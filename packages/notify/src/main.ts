#!/usr/bin/env node
/**
 * `knpkv-notify`: one notifier pass over the configured sources and sinks.
 *
 * - `knpkv-notify once` reads, tells what is new, saves. Start it on a timer (launchd `StartInterval`, a
 *   systemd timer); it exits after one pass.
 * - `knpkv-notify once --dry-run` prints what the next pass would tell, and delivers and saves nothing.
 * - `knpkv-notify test` sends one sample notice through every sink.
 *
 * The config is `$XDG_CONFIG_HOME/knpkv-notify/config.json` unless `--config` names another; the state
 * is `$XDG_STATE_HOME/knpkv-notify/state.json` unless the config's `state` names another.
 *
 * @module
 */
import { NodeHttpClient, NodeRuntime, NodeServices } from "@effect/platform-node"
import * as AwsClientConfig from "@knpkv/codecommit-core/AwsClientConfig.js"
import { CodeCommitActivityClient, CodeCommitReadClient } from "@knpkv/codecommit-core/ReadClient.js"
import { makeFileStore, runOnce, type SinkFailed, Sinks, Sources, StateStore } from "@knpkv/notify-core"
import { Command, Flag } from "effect/cli"
import * as Console from "effect/Console"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import { createRequire } from "node:module"
import { homedir } from "node:os"
import { join } from "node:path"
import { env } from "node:process"
import { buildSinks, buildSources, loadConfig, type NotifyConfig } from "./Config.js"
import { describePass, sampleNotice } from "./Report.js"

const { version } = Schema.decodeUnknownSync(Schema.Struct({ version: Schema.String }))(
  createRequire(import.meta.url)("../package.json")
)

// The XDG spec treats an empty variable as unset.
const xdg = (name: string, fallback: string): string => {
  const value = env[name]
  return value === undefined || value === "" ? join(homedir(), fallback) : value
}

const defaultConfigFile = join(xdg("XDG_CONFIG_HOME", ".config"), "knpkv-notify", "config.json")
const defaultStateFile = join(xdg("XDG_STATE_HOME", join(".local", "state")), "knpkv-notify", "state.json")

const configFlag = Flag.String("config").pipe(
  Flag.withDescription(`The config file (default ${defaultConfigFile})`),
  Flag.optional
)

const configured = (flag: Option.Option<string>) => loadConfig(Option.getOrElse(flag, () => defaultConfigFile))

/** Runs a pass with the config's sources, sinks and state file plugged in. */
const passWith = (config: NotifyConfig, dryRun: boolean) =>
  Effect.gen(function*() {
    const sources = yield* buildSources(config)
    const sinks = yield* buildSinks(config)
    const store = yield* makeFileStore(config.state ?? defaultStateFile)
    return yield* runOnce({ dryRun }).pipe(
      Effect.provideService(Sources, sources),
      Effect.provideService(Sinks, sinks),
      Effect.provideService(StateStore, store)
    )
  })

const once = Command.make(
  "once",
  {
    config: configFlag,
    dryRun: Flag.Boolean("dry-run").pipe(
      Flag.withDescription("Print what would be told; deliver and save nothing"),
      Flag.withDefault(false)
    )
  },
  Effect.fn(function*({ config: flag, dryRun }) {
    const config = yield* configured(flag)
    const report = yield* passWith(config, dryRun)
    for (const line of describePass(report, dryRun)) yield* Console.log(line)
  })
).pipe(Command.withDescription("Run one pass: read every source, tell what is new, remember it"))

const test = Command.make(
  "test",
  { config: configFlag },
  Effect.fn(function*({ config: flag }) {
    const config = yield* configured(flag)
    const sinks = yield* buildSinks(config)
    const failures: Array<SinkFailed> = []
    for (const sink of sinks) {
      const result = yield* Effect.result(sink.deliver(sampleNotice))
      if (Result.isFailure(result)) {
        failures.push(result.failure)
        yield* Console.error(`sink ${sink.name} failed: ${result.failure.detail}`)
      } else {
        yield* Console.log(`sent a sample notice through ${sink.name}`)
      }
    }
    const [first] = failures
    if (first !== undefined) return yield* first
  })
).pipe(Command.withDescription("Send one sample notice through every configured sink"))

const cli = Command.make("knpkv-notify").pipe(
  Command.withDescription("Tell new activity from your sources once, never your own"),
  Command.withSubcommands([once, test]),
  Command.run({ version })
)

const platform = Layer.mergeAll(NodeServices.layer, NodeHttpClient.layerUndici)

// The CodeCommit clients are built for every run; they only reach AWS when a codecommit source polls.
const codecommit = CodeCommitActivityClient.live.pipe(
  Layer.provideMerge(CodeCommitReadClient.live),
  Layer.provide(Layer.mergeAll(AwsClientConfig.Default, NodeHttpClient.layerUndici))
)

NodeRuntime.runMain(cli.pipe(Effect.provide(Layer.mergeAll(platform, codecommit))))
