import { NodeCrypto, NodeServices } from "@effect/platform-node"
import { describe, expect, it } from "@effect/vitest"
import { ConfigProvider, Effect, Layer } from "effect"
import { loadConfig, machineName } from "../src/server/Config.js"

const load = (env: Record<string, string>, osUser = "a") =>
  loadConfig(
    "Example-MacBook.local",
    ConfigProvider.fromEnvRecord({ HOME: "/home/a", USER: "a", ...env }, { preserveEmptyStrings: true }),
    osUser
  ).pipe(
    Effect.provideService(
      ConfigProvider.ConfigProvider,
      ConfigProvider.fromEnvRecord({ HOME: "/home/a", USER: "a", ...env })
    )
  )

describe("configuration", () => {
  it("names the Machine by its short, lower-cased hostname", () => {
    expect(machineName("Example-MacBook.local")).toBe("example-macbook")
    expect(machineName("")).toBe("localhost")
  })

  it.layer(Layer.merge(NodeServices.layer, NodeCrypto.layer))((it) => {
    it.effect("defaults every root under the home directory", () =>
      Effect.gen(function*() {
        const config = yield* load({})
        expect(config).toEqual({
          storeDirectory: "/home/a/.local/share/agent-usage",
          projects: [],
          claudeConfigDir: "/home/a/.claude",
          claudeCredentials: {
            file: "/home/a/.claude/.credentials.json",
            keychainService: "Claude Code-credentials",
            keychainAccount: "a"
          },
          roots: {
            claudeProjects: "/home/a/.claude/projects",
            codexHome: "/home/a/.codex",
            claudeLimitSamples: "/home/a/.local/state/agent-usage/claude-limits.jsonl",
            machine: "example-macbook"
          }
        })
      }))

    it.effect("finds the limit samples under XDG_STATE_HOME, or where AGENT_USAGE_CLAUDE_LIMITS says", () =>
      Effect.gen(function*() {
        expect((yield* load({ XDG_STATE_HOME: "/state" })).roots.claudeLimitSamples).toBe(
          "/state/agent-usage/claude-limits.jsonl"
        )
        expect((yield* load({ AGENT_USAGE_CLAUDE_LIMITS: "/x/samples.jsonl" })).roots.claudeLimitSamples).toBe(
          "/x/samples.jsonl"
        )
      }))

    it.effect("names the Keychain item the way Claude Code does for a custom config directory", () =>
      Effect.gen(function*() {
        const custom = yield* load({ CLAUDE_CONFIG_DIR: "/home/a/claude-work" })
        expect(custom.claudeCredentials).toEqual({
          file: "/home/a/claude-work/.credentials.json",
          keychainService: "Claude Code-credentials-864021f6",
          keychainAccount: "a"
        })
        // An explicitly empty secure-storage directory means Claude Code's default, unsuffixed item.
        const reset = yield* load({ CLAUDE_CONFIG_DIR: "/home/a/claude-work", CLAUDE_SECURESTORAGE_CONFIG_DIR: "" })
        expect(reset.claudeCredentials).toEqual({
          file: "/home/a/.claude/.credentials.json",
          keychainService: "Claude Code-credentials",
          keychainAccount: "a"
        })
        const moved = yield* load({ CLAUDE_SECURESTORAGE_CONFIG_DIR: "/vault" })
        expect(moved.claudeCredentials.file).toBe("/vault/.credentials.json")
        expect(moved.claudeCredentials.keychainService).toMatch(/^Claude Code-credentials-[0-9a-f]{8}$/u)
      }))

    it.effect("names the Keychain account as Claude Code does: USER, else the OS user, if it is a plain name", () =>
      Effect.gen(function*() {
        const account = (env: Record<string, string>, osUser: string) =>
          load(env, osUser).pipe(Effect.map((config) => config.claudeCredentials.keychainAccount))
        expect(yield* account({ USER: "dev" }, "os-user")).toBe("dev")
        expect(yield* account({ USER: "" }, "os-user")).toBe("os-user")
        expect(yield* account({ USER: "has space" }, "os-user")).toBe("claude-code-user")
      }))

    it.effect("reads extra Known Projects and refuses an entry that is not a project key", () =>
      Effect.gen(function*() {
        expect((yield* load({ AGENT_USAGE_PROJECTS: "RPS, ABC" })).projects).toEqual(["RPS", "ABC"])
        expect((yield* Effect.result(load({ AGENT_USAGE_PROJECTS: "rps" })))._tag).toBe("Failure")
      }))
  })
})
