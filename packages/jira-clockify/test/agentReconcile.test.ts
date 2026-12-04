/**
 * `jcf sync reconcile --agent claude`, exercised end to end through {@link makeFakeHeadless}.
 *
 * These assert externally observable behaviour only: what the command printed, what it proposed,
 * what it wrote, and what it refused. Nothing here inspects how attribution was implemented or in
 * what order services were consulted.
 */
import { describe, expect, it } from "@effect/vitest"
import * as Cause from "effect/Cause"
import { Command } from "effect/cli"
import * as Context from "effect/Context"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Fiber from "effect/Fiber"
import * as HttpClient from "effect/http/HttpClient"
import * as HttpClientRequest from "effect/http/HttpClientRequest"
import * as HttpClientResponse from "effect/http/HttpClientResponse"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as TestClock from "effect/testing/TestClock"
import * as SourceConsumption from "../src/agent/sourceConsumption.js"
import { root } from "../src/cli/root.js"
import { ConfigService } from "../src/services/ConfigService.js"
import {
  layer as reconcileServiceLayer,
  type ReconcileDirection,
  ReconcileService
} from "../src/services/ReconcileService.js"
import { entryFingerprint, type SourceBinding } from "../src/services/SourceLedger.js"
import {
  FAKE_ACCOUNT_ID,
  FAKE_HOME,
  FAKE_USER_ID,
  FAKE_WORKSPACE_ID,
  type FakeHeadlessOptions,
  makeFakeHeadless,
  type ScriptedKey
} from "../src/testing/fakeHeadless.js"

// A test case is its own entry point: it composes exactly the layers that case needs and
// provides them there. Both provide diagnostics are about production wiring, where a Layer
// provided mid-graph can cut a scope short.
// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics multipleEffectProvide:off

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const WORK_ROOT = `${FAKE_HOME}/dev/work`

/**
 * The Idle Cap the fake config uses. Sessions credit one of these past their final prompt — the
 * most time creditable after someone stops typing — so most expectations carry it.
 */
const IDLE_CAP = 300

/** Local components, so a day boundary is a local midnight wherever this suite runs. */
const at = (year: number, month: number, day: number, hour: number, minute: number): number =>
  new Date(year, month - 1, day, hour, minute, 0, 0).getTime()

const iso = (atMs: number): string => new Date(atMs).toISOString()

/**
 * `kind` decides whether the event evidences *presence*:
 * - `human` — a message the person typed. Opens a supervised turn.
 * - `queued` — a message typed while the agent was busy, stored as a `queued_command` attachment.
 * - `assistant` — the agent's own output; counts only inside a supervised turn.
 * - `tool` — a tool result, which the transcript records as a `user` message even though nobody
 *   typed it. These outnumber real prompts by roughly ten to one in practice.
 * - `notification` — a turn nobody typed (`origin.kind: "task-notification"`); ends supervision.
 * - `meta` — an `isMeta` line such as an expanded skill; never opens a turn.
 */
interface TranscriptEvent {
  readonly atMs: number
  readonly text?: string | undefined
  readonly kind?: "human" | "queued" | "assistant" | "tool" | "notification" | "meta" | undefined
  /** An assistant line's stop reason; `end_turn` ends the supervised turn. */
  readonly stopReason?: string | undefined
  /** A turn the agent addressed to its own subagent. Shaped exactly like a typed prompt. */
  readonly sidechain?: boolean | undefined
  /** Overrides the transcript's session id for this line only — a resumed or forked session. */
  readonly sessionId?: string | undefined
  /** The branch for *this line only*; an event without one falls back to the transcript default. */
  readonly branch?: string | undefined
}

/**
 * A minimal but realistic transcript: two header lines that carry no time, one malformed line,
 * then the activity. Real transcripts carry many more fields; the point of the noise is that a
 * changed or broken line is skipped rather than failing the run.
 */
const transcript = (options: {
  readonly sessionId: string
  readonly cwd: string
  readonly gitBranch?: string | null | undefined
  readonly events: ReadonlyArray<TranscriptEvent>
}): string =>
  [
    JSON.stringify({ type: "mode", mode: "default", sessionId: options.sessionId }),
    JSON.stringify({ type: "ai-title", aiTitle: "Some title", sessionId: options.sessionId }),
    "{ this line is not valid json",
    JSON.stringify({ type: "future-line-type-we-do-not-know", sessionId: options.sessionId, timestamp: "nonsense" }),
    ...options.events.map((event) => {
      const kind = event.kind ?? "human"
      if (kind === "queued") {
        return JSON.stringify({
          type: "attachment",
          sessionId: event.sessionId ?? options.sessionId,
          timestamp: iso(event.atMs),
          cwd: options.cwd,
          gitBranch: event.branch ?? options.gitBranch ?? null,
          attachment: {
            type: "queued_command",
            commandMode: "prompt",
            origin: { kind: "human" },
            prompt: event.text ?? "working"
          }
        })
      }
      const content = kind === "assistant"
        ? [{ type: "thinking", thinking: "..." }, { type: "text", text: event.text ?? "working" }]
        : kind === "tool"
        ? [{ tool_use_id: `toolu_${event.atMs}`, type: "tool_result", content: event.text ?? "ok" }]
        : event.text ?? "working"
      return JSON.stringify({
        type: kind === "assistant" ? "assistant" : "user",
        sessionId: event.sessionId ?? options.sessionId,
        timestamp: iso(event.atMs),
        cwd: options.cwd,
        gitBranch: event.branch ?? options.gitBranch ?? null,
        isSidechain: event.sidechain ?? false,
        ...(kind === "meta" && { isMeta: true }),
        ...(kind === "notification" && { origin: { kind: "task-notification" } }),
        uuid: `${options.sessionId}-${event.atMs}`,
        version: "9.9.9",
        message: {
          role: kind === "assistant" ? "assistant" : "user",
          content,
          ...(event.stopReason !== undefined && { stop_reason: event.stopReason })
        }
      })
    })
  ].join("\n")

/** A human prompt every minute for `minutes`, so no gap ever reaches the Idle Cap. */
const steady = (startMs: number, minutes: number, text?: string): ReadonlyArray<TranscriptEvent> =>
  Array.from({ length: minutes + 1 }, (_, index) => ({
    atMs: startMs + index * 60_000,
    ...((index === 0 && text !== undefined) && { text })
  }))

/** Agent output and tool results every 30s — a busy agent with nobody necessarily watching. */
const agentChatter = (startMs: number, minutes: number): ReadonlyArray<TranscriptEvent> =>
  Array.from({ length: minutes * 2 }, (_, index): TranscriptEvent => ({
    atMs: startMs + index * 30_000,
    kind: index % 2 === 0 ? "assistant" : "tool"
  }))

const DAY = { year: 2026, month: 7, day: 1 }
const SINCE = ["--since", "2026-07-01", "--until", "2026-07-01"]
const HISTORICAL_NOW = at(2026, 7, 3, 0, 0)

const baseOptions = (overrides: FakeHeadlessOptions = {}): FakeHeadlessOptions => ({
  ...overrides,
  config: { sessionRoots: [WORK_ROOT], sessionOwnership: "any", ...overrides.config }
})

const CLOCKIFY_SCOPE = JSON.stringify(["clockify-v3", "https://api.clockify.me/api", FAKE_WORKSPACE_ID, FAKE_USER_ID])
const JIRA_SCOPE = JSON.stringify(["cloud-fake", FAKE_ACCOUNT_ID])

/** The stored ledger as far as a test that adds a binding to it reads it. */
const GapLedger = Schema.Struct({ bindings: Schema.Array(Schema.Json) })

// The fake's default ledger (all history reviewed) plus the ordinary entries that review saw. A
// reviewed window is checked again on every run, so seeded history has to be history it saw.
const seenLedger = (
  seen: {
    readonly jira: ReadonlyArray<{ readonly entryId: string; readonly startMs: number; readonly fingerprint: string }>
  }
) => ({
  [`${FAKE_HOME}/.jcf/source-consumption.v1.json`]: JSON.stringify({
    version: 3,
    reviewedWindows: [
      { provider: "clockify", scope: CLOCKIFY_SCOPE, fromMs: 0, toMs: 4_102_444_800_000 },
      { provider: "jira", scope: JIRA_SCOPE, fromMs: 0, toMs: 4_102_444_800_000 }
    ],
    pending: [],
    bindings: [],
    observedUnbound: seen.jira.map((entry) => ({ provider: "jira", scope: JIRA_SCOPE, ...entry }))
  })
})

const run = (args: ReadonlyArray<string>, options: FakeHeadlessOptions = {}, nowMs = HISTORICAL_NOW) => {
  const fake = makeFakeHeadless(options)
  return TestClock.setTime(nowMs).pipe(
    Effect.andThen(Command.runWith(root, { version: "0.0.0-test" })(args)),
    Effect.exit,
    Effect.provide(fake.layer),
    Effect.map((exit) => ({ exit, world: fake.world }))
  )
}

const agent = (extra: ReadonlyArray<string> = []) => ["sync", "reconcile", "--agent", "claude", ...SINCE, ...extra]

const output = (lines: ReadonlyArray<string>): string => lines.join("\n")
const visibleDescription = (description: string): string => description.replace(/\n\[jcf-source:[^\]]+\]$/, "")

/**
 * The `--json` payload, decoded rather than picked apart.
 *
 * Decoding is the point of asserting on the JSON Output Contract at all: a test that reaches into
 * an `unknown` with `typeof` checks goes on passing when the shape changes underneath it, which is
 * the one failure this contract exists to catch.
 */
const ReportProposal = Schema.Struct({
  writeBlocked: Schema.optional(
    Schema.Struct({ clockify: Schema.optional(Schema.String), jira: Schema.optional(Schema.String) })
  ),
  ticketKey: Schema.String,
  day: Schema.String,
  signal: Schema.optional(Schema.String),
  sessionSeconds: Schema.Finite,
  activeSeconds: Schema.optional(Schema.Finite),
  clockifyDelta: Schema.optional(Schema.Finite),
  jiraDelta: Schema.optional(Schema.Finite),
  summary: Schema.NullOr(Schema.String),
  assignee: Schema.NullOr(Schema.String),
  startedAt: Schema.NullOr(Schema.String),
  endedAt: Schema.NullOr(Schema.String),
  blocks: Schema.Array(Schema.Struct({ startMs: Schema.Finite, endMs: Schema.Finite, seconds: Schema.Finite }))
})

const AgentReport = Schema.Struct({
  mode: Schema.optional(Schema.String),
  sharingExact: Schema.optional(Schema.Boolean),
  sides: Schema.Struct({ clockify: Schema.Boolean, jira: Schema.Boolean }),
  proposals: Schema.Array(ReportProposal),
  jiraUnseen: Schema.Array(Schema.Struct({ ticketKey: Schema.String, day: Schema.String, seconds: Schema.Finite })),
  ignored: Schema.Array(Schema.Struct({ ticketKey: Schema.String, day: Schema.String, seconds: Schema.Finite })),
  ignoredTickets: Schema.Array(Schema.String),
  ownershipWithheld: Schema.Array(
    Schema.Struct({
      ...ReportProposal.fields,
      reason: Schema.Literals(["other-assignee", "unassigned"])
    })
  )
})

const decodeAgentReport = Schema.decodeUnknownOption(Schema.fromJsonString(AgentReport))

/** The proposals from a `--json` run, or an empty list when stdout was not a report. */
const jsonProposals = (stdout: ReadonlyArray<string>): ReadonlyArray<typeof ReportProposal.Type> =>
  Option.match(decodeAgentReport(stdout.join("\n")), {
    onNone: () => [],
    onSome: (report) => report.proposals
  })

// ---------------------------------------------------------------------------
// Usage
// ---------------------------------------------------------------------------

describe("jcf sync reconcile --agent: usage", () => {
  it.effect("fails a scan for corrupt private ledger storage rather than treating it as a review hold", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(
        agent(["--json"]),
        baseOptions({
          writtenFiles: { [`${FAKE_HOME}/.jcf/source-consumption.v1.json`]: "{ broken" },
          transcripts: {
            "work/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-work",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
            })
          }
        })
      )
      expect(exit._tag).toBe("Failure")
      expect(jsonProposals(world.stdout)).toEqual([])
      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
      expect(world.writtenFiles[`${FAKE_HOME}/.jcf/source-consumption.v1.json`]).toBe("{ broken")
    }))

  it.effect("reports readable session proposals while unreviewed Clockify time blocks its writes", () =>
    Effect.gen(function*() {
      const transcripts = {
        "work/s1.jsonl": transcript({
          sessionId: "s1",
          cwd: `${WORK_ROOT}/repo`,
          gitBranch: "feat/PROJ-5662-work",
          events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
        })
      }
      const options = baseOptions({
        writtenFiles: {},
        transcripts,
        clockifyEntries: [{
          description: "[PROJ-5662] earlier manual time",
          start: iso(at(DAY.year, DAY.month, DAY.day, 9, 0)),
          end: iso(at(DAY.year, DAY.month, DAY.day, 9, 5))
        }],
        keep: [true]
      })
      const read = yield* run(agent(["--json"]), options)
      expect(read.exit._tag).toBe("Success")
      const rows = jsonProposals(read.world.stdout)
      expect(rows).toHaveLength(1)
      expect(rows[0]?.sessionSeconds).toBe(30 * 60 + IDLE_CAP)
      expect(rows[0]?.writeBlocked?.clockify).toContain("manual review")
      expect(rows[0]?.writeBlocked?.jira).toBeUndefined()
      expect(read.world.createdClockifyEntries).toEqual([])
      expect(read.world.jiraWorklogs).toEqual([])

      const write = yield* run(agent(), options)
      expect(write.world.createdClockifyEntries).toEqual([])
      expect(write.world.jiraWorklogs).toHaveLength(1)
      expect(output(write.world.stdout)).toContain("manual review")
    }))

  // --agent changes where the evidence comes from, so pairing it with a direction is
  // contradictory. Honouring one silently would leave the user guessing which.
  it.effect("rejects --agent combined with a direction", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(["sync", "reconcile", "clockify-to-jira", "--agent", "claude"], baseOptions())
      expect(exit._tag).toBe("Failure")
      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
    }))

  it.effect("rejects an unsupported agent and names what is supported", () =>
    Effect.gen(function*() {
      const { exit } = yield* run(["sync", "reconcile", "--agent", "codex"], baseOptions())
      expect(exit._tag).toBe("Failure")
      if (exit._tag === "Failure") {
        expect(JSON.stringify(exit.cause)).toContain("claude")
      }
    }))

  it.effect("rejects --json without --agent rather than ignoring it", () =>
    Effect.gen(function*() {
      const { exit } = yield* run(["sync", "reconcile", "--json"], baseOptions())
      expect(exit._tag).toBe("Failure")
    }))
})

// ---------------------------------------------------------------------------
// Headless writes: --yes and --ticket
// ---------------------------------------------------------------------------

describe("jcf sync review", () => {
  const LEDGER = `${FAKE_HOME}/.jcf/source-consumption.v1.json`
  const review = ["sync", "review", "--only", "jira", ...SINCE]
  const earlier = at(DAY.year, DAY.month, DAY.day, 9, 0)
  const manual = { id: "10001", started: iso(earlier), timeSpentSeconds: 300, comment: "earlier manual time" }
  const confirm: ReadonlyArray<ReadonlyArray<ScriptedKey>> = [[{ text: "1" }, "enter"]]
  // One earlier Jira worklog no session claims: the reconcile holds Jira writes on it until reviewed.
  const held = (writtenFiles: Record<string, string>, extra: FakeHeadlessOptions = {}) =>
    baseOptions({
      transcripts: {
        "work/s1.jsonl": transcript({
          sessionId: "s1",
          cwd: `${WORK_ROOT}/repo`,
          gitBranch: "feat/PROJ-5662-work",
          events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
        })
      },
      jiraWorklogs: { "PROJ-5662": [manual] },
      ...extra,
      writtenFiles
    })
  const blocked = (stdout: ReadonlyArray<string>) => jsonProposals(stdout)[0]?.writeBlocked?.jira
  // Hold, then review: the ledger a later reconcile starts from.
  const reviewed = Effect.gen(function*() {
    const before = yield* run(agent(["--json", "--only", "jira"]), held({}))
    const marked = yield* run(
      review,
      held({ ...before.world.writtenFiles }, { interactive: true, promptInputs: confirm })
    )
    expect(marked.exit._tag).toBe("Success")
    return { ...marked.world.writtenFiles }
  })

  it.effect("holds Jira writes until the person marks the window reviewed, and stops holding after", () =>
    Effect.gen(function*() {
      const before = yield* run(agent(["--json", "--only", "jira"]), held({}))
      expect(before.exit._tag).toBe("Success")
      expect(jsonProposals(before.world.stdout)[0]?.writeBlocked?.jira).toContain("manual review")

      const marked = yield* run(
        review,
        held({ ...before.world.writtenFiles }, { interactive: true, promptInputs: confirm })
      )
      expect(marked.exit._tag).toBe("Success")
      const shown = output(marked.world.stdout)
      expect(shown).toContain("Jira entries 2026-07-01..2026-07-01 not linked to a session: 1")
      expect(shown).toContain("PROJ-5662")
      expect(shown).toContain("earlier manual time")
      expect(shown).toContain("Marked Jira 2026-07-01..2026-07-01 reviewed")
      expect(marked.world.writtenFiles[LEDGER]).not.toBe(before.world.writtenFiles[LEDGER])

      const after = yield* run(agent(["--json", "--only", "jira"]), held({ ...marked.world.writtenFiles }))
      expect(after.exit._tag).toBe("Success")
      const rows = jsonProposals(after.world.stdout)
      expect(rows).toHaveLength(1)
      expect(rows[0]?.writeBlocked?.jira).toBeUndefined()
    }))

  it.effect("refuses when the input is not a terminal, as when an agent or a script runs it, and marks nothing", () =>
    Effect.gen(function*() {
      const before = yield* run(agent(["--json", "--only", "jira"]), held({}))
      const ledger = before.world.writtenFiles[LEDGER]
      const { exit, world } = yield* run(
        review,
        held({ ...before.world.writtenFiles }, { stdoutIsTerminal: true, promptInputs: [[{ text: "1" }, "enter"]] })
      )
      expect(exit._tag).toBe("Failure")
      expect(output(world.stdout)).not.toContain("PROJ-5662")
      expect(world.writtenFiles[LEDGER]).toBe(ledger)
    }))

  it.effect("refuses when only the input is a terminal, so piped output cannot read the entries", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(
        review,
        held({}, { interactive: true, stdoutIsTerminal: false, promptInputs: [[{ text: "1" }, "enter"]] })
      )
      expect(exit._tag).toBe("Failure")
      expect(output(world.stdout)).not.toContain("PROJ-5662")
      expect(world.writtenFiles[LEDGER]).toBeUndefined()
    }))

  it.effect("refuses to mark entries that changed while the person was reading them", () =>
    Effect.gen(function*() {
      const before = yield* run(agent(["--json", "--only", "jira"]), held({}))
      const ledger = before.world.writtenFiles[LEDGER]
      const { exit, world } = yield* run(
        review,
        held({ ...before.world.writtenFiles }, {
          interactive: true,
          promptInputs: [[{ text: "1" }, "enter"]],
          beforePromptInput: (world) =>
            world.setJiraWorklogs({
              "PROJ-5662": [
                { started: iso(earlier), timeSpentSeconds: 300, comment: "earlier manual time" },
                { started: iso(earlier + 600_000), timeSpentSeconds: 300, comment: "added meanwhile" }
              ]
            })
        })
      )
      expect(exit._tag).toBe("Failure")
      expect(output(world.stdout)).not.toContain("Marked")
      expect(world.writtenFiles[LEDGER]).toBe(ledger)
    }))

  it.effect("cancels on any answer but the exact count and marks nothing", () =>
    Effect.gen(function*() {
      const before = yield* run(agent(["--json", "--only", "jira"]), held({}))
      const ledger = before.world.writtenFiles[LEDGER]
      const answers: ReadonlyArray<ReadonlyArray<ScriptedKey>> = [
        ...["", "0", "2", "yes", "11", " 1", "1 "].map((text): ReadonlyArray<ScriptedKey> => [{ text }, "enter"]),
        // Ctrl-C ends the input there; the Enter after it never reaches the prompt.
        [{ text: "1" }, "ctrl-c", "enter"],
        // A closed input before Enter.
        [{ text: "1" }]
      ]
      for (const keys of answers) {
        const { exit, world } = yield* run(
          review,
          held({ ...before.world.writtenFiles }, { interactive: true, promptInputs: [keys] })
        )
        expect(exit._tag).toBe("Success")
        expect(output(world.stdout)).toContain("Cancelled; nothing marked.")
        expect(world.writtenFiles[LEDGER]).toBe(ledger)
      }
      const after = yield* run(agent(["--json", "--only", "jira"]), held({ ...before.world.writtenFiles }))
      expect(jsonProposals(after.world.stdout)[0]?.writeBlocked?.jira).toContain("manual review")
    }))

  // Review says an entry is not session work. A person who logged the session on another ticket
  // would then see it logged twice, so time another ticket's entry covers is held back.
  describe("an entry on another ticket", () => {
    const session = at(DAY.year, DAY.month, DAY.day, 10, 0)
    const minute = 60 * 1000
    const elsewhere = (entries: ReadonlyArray<readonly [startMinute: number, minutes: number]>) => ({
      "PROJ-2": entries.map(([startMinute, minutes], index) => ({
        id: `1000${index + 1}`,
        started: iso(session + startMinute * minute),
        timeSpentSeconds: minutes * 60,
        comment: "logged elsewhere"
      }))
    })
    const reviewedThenWritten = (started: number) =>
      reviewedThenWrittenWith(elsewhere([[(started - session) / minute, 35]]))
    const reviewedThenWrittenWith = (onOther: ReturnType<typeof elsewhere>) =>
      Effect.gen(function*() {
        const options = (writtenFiles: Record<string, string>, extra: FakeHeadlessOptions = {}) =>
          held(writtenFiles, { jiraWorklogs: onOther, ...extra })
        const before = yield* run(agent(["--json", "--only", "jira"]), options({}))
        const offered = jsonProposals(before.world.stdout)
        const marked = yield* run(
          review,
          options({ ...before.world.writtenFiles }, {
            interactive: true,
            // The review asks for the count of entries it clears: every entry on the other ticket.
            promptInputs: [[{ text: String(onOther["PROJ-2"].length) }, "enter"]]
          })
        )
        expect(marked.exit._tag).toBe("Success")
        const write = yield* run(agent(["--yes", "--only", "jira"]), options({ ...marked.world.writtenFiles }))
        expect(write.exit._tag).toBe("Success")
        return { offered, world: write.world }
      })

    it.effect("holds the session time it covers, so a reviewed entry is not logged again", () =>
      Effect.gen(function*() {
        const { offered, world } = yield* reviewedThenWritten(session)
        expect(offered.filter((proposal) => proposal.ticketKey === "PROJ-5662")).toEqual([])
        expect(world.jiraWorklogs).toEqual([])
      }))

    it.effect("holds nothing when it lies outside the session", () =>
      Effect.gen(function*() {
        const { offered, world } = yield* reviewedThenWritten(session - 2 * 60 * 60 * 1000)
        expect(offered[0]?.writeBlocked?.jira).toContain("manual review")
        expect(world.jiraWorklogs).toHaveLength(1)
        expect(world.jiraWorklogs[0]?.issueKey).toBe("PROJ-5662")
      }))

    // The session runs 10:00-10:35. Each case names the other ticket's entries as [start minute, minutes]
    // and the one worklog left to post as [start minute, minutes].
    it.effect.each(
      [
        { name: "covering its end", entries: [[20, 35]], posted: [0, 20] },
        { name: "covering its start", entries: [[0, 20]], posted: [20, 15] },
        { name: "coincident, counted once", entries: [[0, 20], [0, 20]], posted: [20, 15] },
        { name: "adjacent, counted together", entries: [[0, 15], [15, 10]], posted: [25, 10] }
      ] satisfies ReadonlyArray<{
        name: string
        entries: ReadonlyArray<readonly [number, number]>
        posted: readonly [number, number]
      }>
    )("posts only the minutes left uncovered by entries $name", ({ entries, posted }) =>
      Effect.gen(function*() {
        const { world } = yield* reviewedThenWrittenWith(elsewhere(entries))
        expect(world.jiraWorklogs.map(({ issueKey, started, timeSpentSeconds }) => ({
          issueKey,
          startedMs: new Date(started).getTime(),
          timeSpentSeconds
        }))).toEqual([
          { issueKey: "PROJ-5662", startedMs: session + posted[0] * minute, timeSpentSeconds: posted[1] * 60 }
        ])
      }))
  })

  it.effect("holds again when a reviewed entry is edited afterwards: longer, reworded or on another ticket", () =>
    Effect.gen(function*() {
      const ledger = yield* reviewed
      const edits = [
        { "PROJ-5662": [{ ...manual, timeSpentSeconds: 1800 }] },
        { "PROJ-5662": [{ ...manual, comment: "reworded" }] },
        { "PROJ-5663": [manual] }
      ]
      for (const jiraWorklogs of edits) {
        const after = yield* run(agent(["--json", "--only", "jira"]), held({ ...ledger }, { jiraWorklogs }))
        expect(after.exit._tag).toBe("Success")
        expect(blocked(after.world.stdout)).toContain("manual review")
      }
    }))

  it.effect("holds again when an entry is added to a reviewed window afterwards", () =>
    Effect.gen(function*() {
      const ledger = yield* reviewed
      const after = yield* run(
        agent(["--json", "--only", "jira"]),
        held({ ...ledger }, {
          jiraWorklogs: {
            "PROJ-5662": [manual, {
              id: "10002",
              started: iso(earlier + 600_000),
              timeSpentSeconds: 300,
              comment: "backdated"
            }]
          }
        })
      )
      expect(after.exit._tag).toBe("Success")
      expect(blocked(after.world.stdout)).toContain("manual review")
    }))

  it.effect("refuses to mark an entry lengthened while the person was reading it, though its start stayed", () =>
    Effect.gen(function*() {
      const before = yield* run(agent(["--json", "--only", "jira"]), held({}))
      const ledger = before.world.writtenFiles[LEDGER]
      const { exit, world } = yield* run(
        review,
        held({ ...before.world.writtenFiles }, {
          interactive: true,
          promptInputs: confirm,
          beforePromptInput: (world) => world.setJiraWorklogs({ "PROJ-5662": [{ ...manual, timeSpentSeconds: 1800 }] })
        })
      )
      expect(exit._tag).toBe("Failure")
      expect(output(world.stdout)).not.toContain("Marked")
      expect(world.writtenFiles[LEDGER]).toBe(ledger)
    }))

  // Only the description changes, so the re-read must compare it, not just the ID, start and length.
  // The same re-read with nothing changed is the control: it confirms.
  it.effect("refuses an entry reworded while the person was reading it, and confirms an unchanged one", () =>
    Effect.gen(function*() {
      const before = yield* run(agent(["--json", "--only", "jira"]), held({}))
      const ledger = before.world.writtenFiles[LEDGER]
      const reread = (comment: string) =>
        run(
          review,
          held({ ...before.world.writtenFiles }, {
            interactive: true,
            promptInputs: confirm,
            beforePromptInput: (world) => world.setJiraWorklogs({ "PROJ-5662": [{ ...manual, comment }] })
          })
        )
      const reworded = yield* reread("rewritten meanwhile")
      expect(reworded.exit._tag).toBe("Failure")
      expect(reworded.world.writtenFiles[LEDGER]).toBe(ledger)
      const same = yield* reread(manual.comment)
      expect(same.exit._tag).toBe("Success")
      expect(output(same.world.stdout)).toContain("Marked")
    }))

  it.effect("a worklog that starts the day before is cleared only by reviewing the day it starts", () =>
    Effect.gen(function*() {
      // 23:55 to 00:05: it overlaps the next day but starts the day before.
      const overnight = {
        id: "10003",
        started: iso(at(DAY.year, DAY.month, DAY.day, 0, 0) - 300_000),
        timeSpentSeconds: 600,
        comment: "overnight"
      }
      const options = { jiraWorklogs: { "PROJ-5662": [overnight] } }
      const before = yield* run(agent(["--json", "--only", "jira"]), held({}, options))
      expect(blocked(before.world.stdout)).toContain("manual review")

      const sameDay = yield* run(
        review,
        held({ ...before.world.writtenFiles }, {
          ...options,
          interactive: true,
          promptInputs: [[{ text: "0" }, "enter"]]
        })
      )
      expect(sameDay.exit._tag).toBe("Success")
      expect(output(sameDay.world.stdout)).toContain("review the window it starts in")
      expect(output(sameDay.world.stdout)).toContain("No entries this review can clear; nothing marked.")
      expect(sameDay.world.writtenFiles[LEDGER]).toBe(before.world.writtenFiles[LEDGER])
      const stillHeld = yield* run(
        agent(["--json", "--only", "jira"]),
        held({ ...sameDay.world.writtenFiles }, options)
      )
      expect(blocked(stillHeld.world.stdout)).toContain("manual review")

      const dayBefore = yield* run(
        ["sync", "review", "--only", "jira", "--since", "2026-06-30", "--until", "2026-06-30"],
        held({ ...before.world.writtenFiles }, { ...options, interactive: true, promptInputs: confirm })
      )
      expect(dayBefore.exit._tag).toBe("Success")
      expect(output(dayBefore.world.stdout)).toContain("Marked Jira 2026-06-30..2026-06-30 reviewed")
      const cleared = yield* run(
        agent(["--json", "--only", "jira"]),
        held({ ...dayBefore.world.writtenFiles }, options)
      )
      expect(blocked(cleared.world.stdout)).toBeUndefined()
    }))

  it.effect("rejects a day that is not on the calendar and marks nothing", () =>
    Effect.gen(function*() {
      for (const day of ["2026-02-30", "2026-13-01", "0026-07-01"]) {
        const { exit, world } = yield* run(
          ["sync", "review", "--only", "jira", "--since", day, "--until", day],
          held({}, { interactive: true, promptInputs: confirm })
        )
        expect(exit._tag).toBe("Failure")
        if (exit._tag === "Failure") expect(JSON.stringify(exit.cause)).toContain("YYYY-MM-DD")
        expect(world.writtenFiles[LEDGER]).toBeUndefined()
      }
    }))
})

describe("jcf sync reconcile --agent: --yes and --ticket", () => {
  const twoBranches = () => ({
    "work-repo/s1.jsonl": transcript({
      sessionId: "s1",
      cwd: `${WORK_ROOT}/repo`,
      gitBranch: "feat/PROJ-5662-otel",
      events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
    }),
    "work-repo/s2.jsonl": transcript({
      sessionId: "s2",
      cwd: `${WORK_ROOT}/repo`,
      gitBranch: "feat/PROJ-7001-docs",
      events: steady(at(DAY.year, DAY.month, DAY.day, 14, 0), 30)
    })
  })

  // An agent has no TTY: without --yes the picker reads no input and nothing is written.
  it.effect("--yes writes every offered row with no terminal input", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(agent(["--yes"]), baseOptions({ transcripts: twoBranches() }))
      expect(exit._tag).toBe("Success")
      expect(world.jiraWorklogs.map((log) => log.issueKey).sort()).toEqual(["PROJ-5662", "PROJ-7001"])
      expect(world.createdClockifyEntries).toHaveLength(2)
    }))

  it.effect("--ticket keeps only the named keys, case-insensitive and comma-separated", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(
        agent(["--yes", "--ticket", "proj-5662,PROJ-9999"]),
        baseOptions({ transcripts: twoBranches() })
      )
      expect(exit._tag).toBe("Success")
      expect(world.jiraWorklogs.map((log) => log.issueKey)).toEqual(["PROJ-5662"])
      expect(world.createdClockifyEntries).toHaveLength(1)
      expect(world.createdClockifyEntries[0]!.description).toContain("PROJ-5662")
    }))

  it.effect("--ticket narrows the --json report too", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(
        agent(["--json", "--ticket", "PROJ-7001"]),
        baseOptions({ transcripts: twoBranches() })
      )
      expect(exit._tag).toBe("Success")
      expect(jsonProposals(world.stdout).map((row) => row.ticketKey)).toEqual(["PROJ-7001"])
      expect(world.jiraWorklogs).toEqual([])
    }))

  it.effect("rejects --yes with --json: one writes, the other promises not to", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(agent(["--yes", "--json"]), baseOptions({ transcripts: twoBranches() }))
      expect(exit._tag).toBe("Failure")
      expect(world.jiraWorklogs).toEqual([])
      expect(world.createdClockifyEntries).toEqual([])
    }))

  // `null` means every key, so an empty list that collapsed to it would turn a filtered --yes run
  // into an unfiltered one. Each spelling of "no key" fails before anything is read or written.
  it.effect("rejects an empty --ticket rather than writing every ticket", () =>
    Effect.gen(function*() {
      for (const value of ["", ",", " , "]) {
        const { exit, world } = yield* run(
          agent(["--yes", "--ticket", value]),
          baseOptions({ transcripts: twoBranches() })
        )
        expect(exit._tag).toBe("Failure")
        expect(world.jiraWorklogs).toEqual([])
        expect(world.createdClockifyEntries).toEqual([])
      }
    }))

  it.effect("rejects --yes and --ticket without --agent", () =>
    Effect.gen(function*() {
      const yes = yield* run(["sync", "reconcile", "--yes"], baseOptions())
      const ticket = yield* run(["sync", "reconcile", "--ticket", "PROJ-1"], baseOptions())
      expect(yes.exit._tag).toBe("Failure")
      expect(ticket.exit._tag).toBe("Failure")
    }))
})

// ---------------------------------------------------------------------------
// Scope
// ---------------------------------------------------------------------------

describe("jcf sync reconcile --agent: scope", () => {
  it.effect("says nothing is opted in when no Session Root is configured", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(agent(), {
        config: { sessionRoots: [] },
        transcripts: {
          "work-repo/s1.jsonl": transcript({
            sessionId: "s1",
            cwd: `${WORK_ROOT}/repo`,
            gitBranch: "feat/PROJ-1-thing",
            events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
          })
        }
      })
      expect(exit._tag).toBe("Success")
      expect(output(world.stdout)).toContain("session-root")
      expect(world.createdClockifyEntries).toEqual([])
    }))

  // "Never read" is a promise about the file, not about the proposal. A transcript outside every
  // Session Root is someone's private work; opening it and then discarding what it said is not the
  // same as leaving it closed, and the Claude CLI names its project directories after the working
  // directory precisely so this can be decided before anything is opened.
  it.effect("never opens a transcript outside every Session Root", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            "in/s-in.jsonl": transcript({
              sessionId: "s-in",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
            }),
            "out/s-out.jsonl": transcript({
              sessionId: "s-out",
              cwd: `${FAKE_HOME}/personal/taxes`,
              gitBranch: "feat/PROJ-9999-private",
              events: steady(at(DAY.year, DAY.month, DAY.day, 14, 0), 30)
            })
          },
          keep: [true]
        })
      )
      const opened = world.transcriptReads.join("\n")
      expect(opened).toContain("s-in.jsonl")
      expect(opened).not.toContain("s-out.jsonl")
      expect(world.jiraWorklogs).toHaveLength(1)
      expect(world.jiraWorklogs[0]?.issueKey).toBe("PROJ-5662")
    }))

  // Out-of-scope work must reach neither a proposal nor a Coding Agent — nothing about it leaves
  // the machine and nothing about it is guessed at.
  it.effect("never reads sessions outside every Session Root", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            "scratch/s-out.jsonl": transcript({
              sessionId: "s-out",
              cwd: "/private/tmp/scratch",
              gitBranch: "develop",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30, "poking at PROJ-9 for fun")
            })
          },
          attributor: () => ({ _tag: "Chosen", ticketKey: "PROJ-9", confidence: 1 })
        })
      )
      expect(world.attributorRequests).toEqual([])
      expect(world.createdClockifyEntries).toEqual([])
    }))
})

// ---------------------------------------------------------------------------
// Proposing and writing
// ---------------------------------------------------------------------------

describe("jcf sync reconcile --agent: proposals", () => {
  const branchSession = (overrides: { readonly minutes?: number } = {}) => ({
    "work-repo/s1.jsonl": transcript({
      sessionId: "s1",
      cwd: `${WORK_ROOT}/repo`,
      gitBranch: "feat/PROJ-5662-otel",
      events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), overrides.minutes ?? 30)
    })
  })

  it.effect("proposes the session's time and writes both sides when confirmed", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(
        agent(),
        baseOptions({
          transcripts: branchSession(),
          keep: [true]
        })
      )
      expect(exit._tag).toBe("Success")
      // The picker's rows are the report: what is credited, and on what evidence.
      expect(output(world.prompts)).toContain("PROJ-5662")
      expect(output(world.prompts)).toContain("[branch]")

      expect(world.createdClockifyEntries).toHaveLength(1)
      expect(world.createdClockifyEntries[0]!.description).toContain("PROJ-5662")
      expect(world.jiraWorklogs).toHaveLength(1)
      expect(world.jiraWorklogs[0]!.issueKey).toBe("PROJ-5662")
      // 30 one-minute gaps, none of which reaches the 5-minute Idle Cap.
      expect(world.jiraWorklogs[0]!.timeSpentSeconds).toBe(1800 + IDLE_CAP)
    }))

  it.effect("refuses the switched Clockify account after the final CLI provider read", () =>
    Effect.gen(function*() {
      const otherUser = "user-other"
      const clockifyScope = (user: string) =>
        JSON.stringify([
          "clockify-v3",
          "https://api.clockify.me/api",
          FAKE_WORKSPACE_ID,
          user
        ])
      const fake = makeFakeHeadless(baseOptions({
        transcripts: branchSession(),
        keep: [true],
        writtenFiles: {
          [`${FAKE_HOME}/.jcf/source-consumption.v1.json`]: JSON.stringify({
            version: 3,
            reviewedWindows: [FAKE_USER_ID, otherUser].map((user) => ({
              provider: "clockify",
              scope: clockifyScope(user),
              fromMs: 0,
              toMs: 4_102_444_800_000
            })).concat([{
              provider: "jira",
              scope: JSON.stringify(["cloud-fake", FAKE_ACCOUNT_ID]),
              fromMs: 0,
              toMs: 4_102_444_800_000
            }]),
            pending: [],
            bindings: [],
            observedUnbound: []
          })
        },
        afterConsoleLog: (line, world) => {
          if (
            !line.includes("PROJ-5662") || world.describeRequests.length === 0 ||
            world.clockifyVerifiedUserId === otherUser
          ) return
          world.clockifyAuth.userId = otherUser
          world.clockifyVerifiedUserId = otherUser
        }
      }))
      const exit = yield* TestClock.setTime(HISTORICAL_NOW).pipe(
        Effect.andThen(Command.runWith(root, { version: "0.0.0-test" })(agent())),
        Effect.exit,
        Effect.provide(fake.layer)
      )

      expect(exit._tag).toBe("Success")
      expect(fake.world.clockifyVerifiedUserId).toBe(otherUser)
      expect(fake.world.createdClockifyEntries).toEqual([])
      expect(fake.world.jiraWorklogs).toHaveLength(1)
      expect(output(fake.world.stdout)).toContain("Clockify")
    }))

  it.effect("accepts a rotated credential for the same verified account", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(
        agent(),
        baseOptions({
          transcripts: branchSession(),
          keep: [true],
          afterConsoleLog: (line, current) => {
            if (line.includes("PROJ-5662") && current.describeRequests.length > 0) {
              current.clockifyAuth.apiKey = "rotated-synthetic-key"
            }
          }
        })
      )
      expect(exit._tag).toBe("Success")
      expect(world.clockifyAuth.apiKey).toBe("rotated-synthetic-key")
      expect(world.createdClockifyEntries).toHaveLength(1)
      expect(world.jiraWorklogs).toHaveLength(1)
    }))

  it.effect("anchors ordinary provider time after corrected source consumption", () =>
    Effect.gen(function*() {
      const morning = at(DAY.year, DAY.month, DAY.day, 10, 0)
      const afternoon = at(DAY.year, DAY.month, DAY.day, 15, 0)
      const sourceMarker = SourceConsumption.marker("2026-07-01:PROJ-1", morning)
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            "work-morning/s-morning.jsonl": transcript({
              sessionId: "s-morning",
              cwd: `${WORK_ROOT}/morning`,
              gitBranch: "feat/PROJ-1-morning",
              events: steady(morning, 55)
            }),
            "work-afternoon/s-afternoon.jsonl": transcript({
              sessionId: "s-afternoon",
              cwd: `${WORK_ROOT}/afternoon`,
              gitBranch: "feat/PROJ-1-afternoon",
              events: steady(afternoon, 55)
            })
          },
          clockifyEntries: [
            {
              id: "corrected-clockify",
              description: `[PROJ-2] corrected\n${sourceMarker}`,
              start: iso(morning),
              end: iso(morning + 3600000)
            },
            {
              id: "partial-clockify",
              description: "[PROJ-1] partial",
              start: iso(afternoon),
              end: iso(afternoon + 1800000)
            }
          ],
          jiraWorklogs: {
            "PROJ-1": [{ id: "partial-jira", started: iso(afternoon), timeSpentSeconds: 1800 }],
            "PROJ-2": [{
              id: "corrected-jira",
              comment: `corrected\n${sourceMarker}`,
              started: iso(morning),
              timeSpentSeconds: 3600
            }]
          },
          writtenFiles: {
            [`${FAKE_HOME}/.jcf/source-consumption.v1.json`]: JSON.stringify({
              version: 6,
              reviewedWindows: [
                {
                  provider: "clockify",
                  scope: JSON.stringify([
                    "clockify-v3",
                    "https://api.clockify.me/api",
                    FAKE_WORKSPACE_ID,
                    FAKE_USER_ID
                  ]),
                  fromMs: 0,
                  toMs: 4_102_444_800_000
                },
                {
                  provider: "jira",
                  scope: JSON.stringify(["cloud-fake", FAKE_ACCOUNT_ID]),
                  fromMs: 0,
                  toMs: 4_102_444_800_000
                }
              ],
              pending: [],
              observedUnbound: [
                {
                  provider: "clockify",
                  scope: CLOCKIFY_SCOPE,
                  entryId: "partial-clockify",
                  startMs: afternoon,
                  fingerprint: entryFingerprint({
                    endMs: afternoon + 1_800_000,
                    ticketKey: "PROJ-1",
                    description: "[PROJ-1] partial"
                  })
                },
                {
                  provider: "jira",
                  scope: JIRA_SCOPE,
                  entryId: "partial-jira",
                  startMs: afternoon,
                  fingerprint: entryFingerprint({
                    endMs: afternoon + 1_800_000,
                    ticketKey: "PROJ-1",
                    description: null
                  })
                }
              ],
              bindings: [
                {
                  provider: "clockify",
                  scope: JSON.stringify([
                    "clockify-v3",
                    "https://api.clockify.me/api",
                    FAKE_WORKSPACE_ID,
                    FAKE_USER_ID
                  ]),
                  entryId: "corrected-clockify",
                  rowId: "2026-07-01:PROJ-1",
                  sourceStartMs: morning,
                  startMs: morning,
                  endMs: morning + 3_600_000,
                  seconds: 3600,
                  ticketKey: "PROJ-2"
                },
                {
                  provider: "jira",
                  scope: JSON.stringify(["cloud-fake", FAKE_ACCOUNT_ID]),
                  entryId: "corrected-jira",
                  rowId: "2026-07-01:PROJ-1",
                  sourceStartMs: morning,
                  startMs: morning,
                  endMs: morning + 3_600_000,
                  seconds: 3600,
                  ticketKey: "PROJ-2"
                }
              ],
              replacementIntents: []
            })
          },
          keep: [true]
        })
      )

      expect(world.createdClockifyEntries).toHaveLength(1)
      expect(new Date(world.createdClockifyEntries[0]!.start).getTime()).toBe(afternoon + 1800000)
      expect(world.createdClockifyEntries[0]!.end).toBe(iso(afternoon + 3600000))
      expect(world.jiraWorklogs).toHaveLength(1)
      expect(new Date(world.jiraWorklogs[0]!.started.replace("+0000", "Z")).getTime()).toBe(afternoon + 1800000)
      expect(world.jiraWorklogs[0]!.timeSpentSeconds).toBe(1800)
    }))

  it.effect("never writes more than the provider gaps approved in the picker", () =>
    Effect.gen(function*() {
      const startMs = at(DAY.year, DAY.month, DAY.day, 10, 0)
      const endMs = startMs + 1800000
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: branchSession({ minutes: 60 }),
          clockifyEntries: [{ description: "[PROJ-5662] existing", start: iso(startMs), end: iso(endMs) }],
          jiraWorklogs: { "PROJ-5662": [{ started: iso(startMs), timeSpentSeconds: 1800 }] },
          keep: [true],
          beforeDescribe: (world) => {
            world.setClockifyEntries([])
            world.setJiraWorklogs({})
          }
        })
      )

      expect(world.createdClockifyEntries).toHaveLength(1)
      expect(
        new Date(world.createdClockifyEntries[0]!.end ?? 0).getTime() -
          new Date(world.createdClockifyEntries[0]!.start).getTime()
      ).toBe(2100000)
      expect(world.jiraWorklogs).toMatchObject([{ timeSpentSeconds: 2100 }])
    }))

  // Ranking needs who logged what on which day, which only worklog bodies say. The read takes that
  // tally before attribution and the recorded refresh reuses it, so Jira worklogs are read once.
  it.effect("reads Jira worklogs once per scan for both ranking and recorded time", () =>
    Effect.gen(function*() {
      const startMs = at(DAY.year, DAY.month, DAY.day, 10, 0)
      const { world } = yield* run(
        agent(["--json"]),
        baseOptions({
          transcripts: branchSession({ minutes: 60 }),
          jiraWorklogs: { "PROJ-5662": [{ started: iso(startMs), timeSpentSeconds: 1800 }] }
        })
      )
      const worklogReads = world.jiraRequests.filter((request) =>
        request.method === "GET" && request.url.includes("PROJ-5662/worklog")
      )
      expect(worklogReads).toHaveLength(1)
      expect(jsonProposals(world.stdout)[0]).toMatchObject({ jiraDelta: 3900 - 1800 })
    }))

  // The agent can choose a ticket the pre-read neither required nor found holding my time. Only that
  // ticket is read on its own and merged; the pre-read's own tickets are not read again.
  it.effect("tops up an agent-chosen ticket without re-reading the pre-read tickets", () =>
    Effect.gen(function*() {
      const start = at(DAY.year, DAY.month, DAY.day, 14, 0)
      const { world } = yield* run(
        agent(["--json"]),
        baseOptions({
          transcripts: {
            ...branchSession({ minutes: 60 }),
            "work-dev/s-dev.jsonl": transcript({
              sessionId: "s-dev",
              cwd: `${WORK_ROOT}/dev`,
              gitBranch: "develop",
              events: steady(start, 30, "continue PROJ-77")
            })
          },
          jiraWorklogs: {
            "PROJ-5662": [{ started: iso(at(DAY.year, DAY.month, DAY.day, 10, 0)), timeSpentSeconds: 1800 }],
            "PROJ-77": [{ started: iso(start), timeSpentSeconds: 600 }]
          },
          // Eventual consistency: the window search has not indexed PROJ-77's worklog yet.
          jiraSearchHiddenIssues: ["PROJ-77"],
          attributor: (request) => ({ _tag: "Chosen", ticketKey: request.candidateKeys[0]!, confidence: 0.9 })
        })
      )
      const reads = (key: string) =>
        world.jiraRequests.filter((request) => request.method === "GET" && request.url.includes(`${key}/worklog`))
      expect(reads("PROJ-5662")).toHaveLength(1)
      expect(reads("PROJ-77")).toHaveLength(1)
      const chosen = jsonProposals(world.stdout).find((proposal) => proposal.ticketKey === "PROJ-77")
      expect(chosen).toMatchObject({ jiraDelta: (30 * 60 + IDLE_CAP) - 600 })
    }))

  // Time logged by hand between approval and write lands in a window this run just reviewed. It
  // could be a copy of what jcf is about to write, so both sides hold for a review instead.
  it.effect("holds writes when provider time appears in the window after approval", () =>
    Effect.gen(function*() {
      const startMs = at(DAY.year, DAY.month, DAY.day, 10, 0)
      const endMs = startMs + 2700000
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: branchSession({ minutes: 60 }),
          keep: [true],
          beforeDescribe: (world) => {
            world.setClockifyEntries([
              { description: "[PROJ-5662] appeared", start: iso(startMs), end: iso(endMs) }
            ])
            world.setJiraWorklogs({ "PROJ-5662": [{ started: iso(startMs), timeSpentSeconds: 2700 }] })
          }
        })
      )

      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
      expect(output(world.stdout)).toContain("Clockify: Unlinked earlier provider entries need private manual review")
      expect(output(world.stdout)).toContain("Jira: Unlinked earlier provider entries need private manual review")
    }))

  it.effect("refuses provider writes while another machine writer holds the guard", () =>
    Effect.gen(function*() {
      const fake = makeFakeHeadless(baseOptions({ transcripts: branchSession(), keep: [true] }))
      const leasePath = `${FAKE_HOME}/.jcf/watch.lease`
      fake.world.writtenFiles[leasePath] = JSON.stringify({
        owner: "active-watch",
        heldSinceMs: 1,
        refreshedAtMs: 1,
        intervalSeconds: 300
      })
      const cli = Command.runWith(root, { version: "0.0.0-test" })

      yield* cli(agent()).pipe(Effect.exit, Effect.provide(fake.layer))
      expect(fake.world.createdClockifyEntries).toEqual([])
      expect(fake.world.jiraWorklogs).toEqual([])
      expect(output(fake.world.stdout)).toContain("another JCF writer holds the machine guard")

      delete fake.world.writtenFiles[leasePath]
      fake.world.stdout.length = 0
      yield* cli(agent()).pipe(Effect.exit, Effect.provide(fake.layer))
      expect(fake.world.createdClockifyEntries).toHaveLength(1)
      expect(fake.world.jiraWorklogs).toHaveLength(1)
      expect(fake.world.writtenFiles[leasePath]).toBeUndefined()
    }))

  // The heart of the granularity question: a transcript is mostly the agent's own output, so
  // counting every event measures how long the agent was busy, not how long anyone was working.
  it.effect("credits nothing for a session where the agent worked but nobody typed", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: agentChatter(at(DAY.year, DAY.month, DAY.day, 10, 0), 90)
            })
          }
        })
      )
      // No presence at all, so the session carries no time and drops out entirely.
      expect(output(world.stdout)).toContain("No in-scope Agent Sessions")
      expect(world.createdClockifyEntries).toEqual([])
    }))

  it.effect("credits trailing presence only through the current clock", () =>
    Effect.gen(function*() {
      const startedAt = at(DAY.year, DAY.month, DAY.day, 10, 0)
      const options = baseOptions({
        transcripts: {
          "work-repo/s-current.jsonl": transcript({
            sessionId: "s-current",
            cwd: `${WORK_ROOT}/repo`,
            gitBranch: "feat/PROJ-1-current",
            events: steady(startedAt, 0)
          })
        }
      })

      const recent = yield* run(agent(["--json"]), options, startedAt + 60000)
      expect(jsonProposals(recent.world.stdout)[0]?.sessionSeconds).toBe(60)

      const historical = yield* run(agent(["--json"]), options, startedAt + 600000)
      expect(jsonProposals(historical.world.stdout)[0]?.sessionSeconds).toBe(IDLE_CAP)
    }))

  // The person asked for something and the agent worked on it for twenty minutes, then ended its
  // turn. The work they started is supervised; the hour of silence before the next prompt is not.
  it.effect("credits the agent's work inside a turn the person started, until the turn ends", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(["--json"]),
        baseOptions({
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: [
                { atMs: at(DAY.year, DAY.month, DAY.day, 10, 0) },
                ...agentChatter(at(DAY.year, DAY.month, DAY.day, 10, 1), 19),
                { atMs: at(DAY.year, DAY.month, DAY.day, 10, 20), kind: "assistant", stopReason: "end_turn" },
                ...agentChatter(at(DAY.year, DAY.month, DAY.day, 10, 21), 60),
                { atMs: at(DAY.year, DAY.month, DAY.day, 11, 30) }
              ]
            })
          }
        })
      )
      // Twenty supervised minutes plus the Idle Cap after the turn ended, then the final prompt's cap.
      expect(jsonProposals(world.stdout)[0]).toMatchObject({ sessionSeconds: 1200 + 300 + IDLE_CAP })
    }))

  // A message typed while the agent was busy is a `queued_command` attachment, not a `user` line.
  it.effect("counts a prompt queued while the agent was busy", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(["--json"]),
        baseOptions({
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: [
                { atMs: at(DAY.year, DAY.month, DAY.day, 10, 0) },
                { atMs: at(DAY.year, DAY.month, DAY.day, 10, 30), kind: "queued" }
              ]
            })
          }
        })
      )
      expect(jsonProposals(world.stdout)[0]).toMatchObject({ sessionSeconds: 300 + IDLE_CAP })
    }))

  // Background tasks report back as `user` lines with a machine origin, and the agent then works on
  // them. Nobody typed either, so they neither open a turn nor extend the one the person started.
  it.effect("credits nothing for work started by a task notification or an isMeta line", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(["--json"]),
        baseOptions({
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: [
                { atMs: at(DAY.year, DAY.month, DAY.day, 10, 0) },
                ...agentChatter(at(DAY.year, DAY.month, DAY.day, 10, 1), 9),
                { atMs: at(DAY.year, DAY.month, DAY.day, 10, 10), kind: "notification", text: "<task-notification>" },
                ...agentChatter(at(DAY.year, DAY.month, DAY.day, 10, 11), 40),
                { atMs: at(DAY.year, DAY.month, DAY.day, 11, 0), kind: "meta", text: "skill body" },
                ...agentChatter(at(DAY.year, DAY.month, DAY.day, 11, 1), 40)
              ]
            })
          }
        })
      )
      // Supervised until the last chatter before the notification, plus its Idle Cap; nothing after.
      expect(jsonProposals(world.stdout)[0]).toMatchObject({ sessionSeconds: 570 + IDLE_CAP })
    }))

  // A worklog someone asks about months later has to explain itself. The source suffix is
  // load-bearing if a later saved-entry edit changes the ticket; the visible prose is not.
  it.effect("records that the write came from an Agent Session, on both sides", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: branchSession(),
          keep: [true]
        })
      )
      const description = world.createdClockifyEntries[0]!.description
      expect(visibleDescription(description)).toBe("[PROJ-5662] Reconciled from Claude Agent Session")
      expect(SourceConsumption.markers(description)).toHaveLength(1)
      expect(SourceConsumption.markers(world.jiraWorklogs[0]!.comment)).toEqual(
        SourceConsumption.markers(description)
      )
      // And the entry still parses back to its ticket, which is what makes a second run idempotent.
      expect(world.createdClockifyEntries[0]!.description).toMatch(/^\[PROJ-5662\]/)
    }))

  // ---------------------------------------------------------------------------
  // What a written entry says
  // ---------------------------------------------------------------------------

  // A timesheet line is read months later, by which point the Issue Key is a lookup and the
  // transcript is gone. What the time went on has to be in the entry itself.
  describe("entry text", () => {
    const described = (overrides: Partial<FakeHeadlessOptions> = {}): FakeHeadlessOptions =>
      baseOptions({
        transcripts: branchSession(),
        issueSummaries: { "PROJ-5662": "Add OTEL spans to the ingest worker" },
        describer: () => "Traced the retry path and fixed the flaky span assertion",
        keep: [true],
        ...overrides
      })

    it.effect("writes the ticket name and what was worked on to both sides", () =>
      Effect.gen(function*() {
        const { world } = yield* run(agent(), described())

        const description = world.createdClockifyEntries[0]!.description
        // The key still leads, because that is what a second run tallies on.
        expect(description).toMatch(/^\[PROJ-5662\]/)
        expect(description).toContain("Add OTEL spans to the ingest worker")
        expect(description).toContain("Traced the retry path and fixed the flaky span assertion")
        expect(description).toContain("Reconciled from Claude Agent Session")

        // Jira gets the same sentence, so the two systems do not disagree about the same hour.
        expect(world.jiraWorklogs[0]!.comment).toContain("Add OTEL spans to the ingest worker")
        expect(world.jiraWorklogs[0]!.comment).toContain("Traced the retry path")
      }))

    // Text written into two systems other people read should never be a surprise found later.
    it.effect("prints what it is about to write", () =>
      Effect.gen(function*() {
        const { world } = yield* run(agent(), described())
        expect(output(world.stdout)).toContain("Traced the retry path and fixed the flaky span assertion")
      }))

    // The note is read off the session's own prompts, and the issue title goes along as context.
    it.effect("asks about the confirmed row, from that row's sessions", () =>
      Effect.gen(function*() {
        const { world } = yield* run(agent(), described())
        expect(world.describeRequests).toHaveLength(1)
        expect(world.describeRequests[0]!.ticketKey).toBe("PROJ-5662")
        expect(world.describeRequests[0]!.summary).toBe("Add OTEL spans to the ingest worker")
        expect(world.describeRequests[0]!.digest).toContain("working")
      }))

    // Nothing is spent describing a row the user just unchecked.
    it.effect("describes only the rows that are written", () =>
      Effect.gen(function*() {
        const twoDays = {
          "work-a/s-a.jsonl": transcript({
            sessionId: "s-a",
            cwd: `${WORK_ROOT}/a`,
            gitBranch: "feat/PROJ-1-a",
            events: steady(at(DAY.year, DAY.month, DAY.day, 9, 0), 20)
          }),
          "work-b/s-b.jsonl": transcript({
            sessionId: "s-b",
            cwd: `${WORK_ROOT}/b`,
            gitBranch: "feat/PROJ-2-b",
            events: steady(at(DAY.year, DAY.month, DAY.day, 12, 0), 20)
          })
        }
        const { world } = yield* run(agent(), described({ transcripts: twoDays, keep: [true, false] }))
        expect(world.describeRequests.map((request) => request.ticketKey)).toEqual(["PROJ-1"])
      }))

    it.effect("asks nothing when every row is unchecked", () =>
      Effect.gen(function*() {
        const { world } = yield* run(agent(), described({ keep: [false] }))
        expect(world.describeRequests).toEqual([])
        expect(world.createdClockifyEntries).toEqual([])
      }))

    it.effect("spends one call on a batch of rows rather than one each", () =>
      Effect.gen(function*() {
        const threeDays = Object.fromEntries(
          [1, 2, 3].map((index) => [
            `work-${index}/s-${index}.jsonl`,
            transcript({
              sessionId: `s-${index}`,
              cwd: `${WORK_ROOT}/${index}`,
              gitBranch: `feat/PROJ-${index}-a`,
              events: steady(at(DAY.year, DAY.month, DAY.day, 8 + index, 0), 20)
            })
          ])
        )
        const { world } = yield* run(agent(), described({ transcripts: threeDays, keep: [true, true, true] }))
        expect(world.describeRequests).toHaveLength(3)
        expect(world.describeBatches).toHaveLength(1)
      }))

    // A worklog with no sentence is still a correct worklog. Losing the Coding Agent must not cost
    // the write, only the description.
    it.effect("still writes when the note cannot be produced", () =>
      Effect.gen(function*() {
        const { world } = yield* run(agent(), described({ describer: () => "fail" }))
        expect(world.createdClockifyEntries).toHaveLength(1)
        expect(visibleDescription(world.createdClockifyEntries[0]!.description)).toBe(
          "[PROJ-5662] Add OTEL spans to the ingest worker (Reconciled from Claude Agent Session)"
        )
        expect(world.jiraWorklogs).toHaveLength(1)
      }))

    // The honest answer when the prompts say nothing about the work: the title and the provenance,
    // and no invented sentence.
    it.effect("writes no sentence when the sessions do not say what was done", () =>
      Effect.gen(function*() {
        const { world } = yield* run(agent(), described({ describer: () => null }))
        expect(visibleDescription(world.createdClockifyEntries[0]!.description)).toBe(
          "[PROJ-5662] Add OTEL spans to the ingest worker (Reconciled from Claude Agent Session)"
        )
      }))

    it.effect("falls back to provenance alone when Jira knows neither title nor note", () =>
      Effect.gen(function*() {
        const { world } = yield* run(agent(), described({ issueSummaries: {}, describer: () => null }))
        expect(visibleDescription(world.createdClockifyEntries[0]!.description))
          .toBe("[PROJ-5662] Reconciled from Claude Agent Session")
      }))
  })

  // An Issue Key alone does not say whether the afternoon belongs to it. The summary is what makes
  // the confirm prompt answerable.
  it.effect("shows the Jira issue summary on the picker row", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: branchSession(),
          issueSummaries: { "PROJ-5662": "Add OTEL spans to the ingest worker" },
          keep: [true]
        })
      )
      const picker = output(world.prompts)
      expect(picker).toContain("PROJ-5662")
      // Unclipped: at this width the fixed facts leave room for the whole title.
      expect(picker).toContain("Add OTEL spans to the ingest worker")
      expect(picker).toContain(`+${String(30 + IDLE_CAP / 60)}m 0s to both`)
      // The picker is what is on screen when the decision is made, so the times belong here too.
      expect(picker).toContain("2026-07-01 10:00-10:35")
      // ...and nothing above it, where it would have scrolled away unread. (Below it is another
      // matter: what each write says about itself is printed as it happens.)
      const beforePicker = world.stdout.slice(0, world.stdout.findIndex((line) => line.includes("Would add")))
      expect(output(beforePicker)).not.toContain("Add OTEL spans")
    }))

  // Who owns the issue is the cheapest check on a wrong attribution: time credited to someone
  // else's ticket is worth a second look before it is written.
  it.effect("shows the assignee next to the summary", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: branchSession(),
          config: { sessionRoots: [WORK_ROOT], sessionOwnership: "any" },
          issueSummaries: { "PROJ-5662": "Add OTEL spans" },
          issueAssignees: { "PROJ-5662": "Dana Reviewer" },
          keep: [true]
        })
      )
      // On the row itself, not in the choice's `description`: a description renders only while its
      // row is highlighted, and the owner of an issue is worth seeing on every row at once.
      expect(output(world.prompts)).toContain("Add OTEL spans · Dana Reviewer")
    }))

  it.effect("does not call a hidden-name other assignee unassigned in the human report", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          config: { sessionRoots: [WORK_ROOT], sessionOwnership: "assigned" },
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 55)
            })
          },
          issueSummaries: { "PROJ-5662": "Synthetic issue" },
          issueAssignees: { "PROJ-5662": "acct-other" },
          issueAssigneeDisplayNames: { "PROJ-5662": null },
          keep: [false]
        })
      )
      const printed = output(world.stdout)
      expect(printed).toContain("not offered — assigned to somebody else")
      expect(printed).toContain("1h 0m")
      expect(printed).toContain("Synthetic issue")
      expect(printed).not.toContain("unassigned")
      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
    }))

  for (
    const policy of [
      { label: "my hidden-name assignment", assignee: "acct-me" },
      { label: "omitted assignment identity", assignee: undefined }
    ] satisfies ReadonlyArray<{ readonly label: string; readonly assignee: string | undefined }>
  ) {
    it.effect(`does not invent an unassigned picker label for ${policy.label}`, () =>
      Effect.gen(function*() {
        const { world } = yield* run(
          agent(),
          baseOptions({
            config: { sessionRoots: [WORK_ROOT], sessionOwnership: "assigned" },
            transcripts: branchSession(),
            issueSummaries: { "PROJ-5662": "Add OTEL spans" },
            issueAssignees: policy.assignee === undefined ? {} : { "PROJ-5662": policy.assignee },
            issueAssigneeDisplayNames: policy.assignee === undefined ? {} : { "PROJ-5662": null },
            keep: [false]
          })
        )
        const picker = output(world.prompts)
        expect(picker).toContain("Add OTEL spans")
        expect(picker).not.toContain("unassigned")
        expect(world.createdClockifyEntries).toEqual([])
        expect(world.jiraWorklogs).toEqual([])
      }))
  }

  for (
    const policy of [
      { label: "assigned ownership", config: { sessionOwnership: "assigned" }, writes: false },
      { label: "any ownership", config: { sessionOwnership: "any" }, writes: true },
      { label: "an explicit ownership override", config: { sessionOwnershipOverrides: ["PROJ-5662"] }, writes: true }
    ] satisfies ReadonlyArray<{
      readonly label: string
      readonly config: FakeHeadlessOptions["config"]
      readonly writes: boolean
    }>
  ) {
    it.effect(`${policy.label} controls interactive agent writes for somebody else's ticket`, () =>
      Effect.gen(function*() {
        const { world } = yield* run(
          agent(),
          baseOptions({
            config: policy.config,
            transcripts: branchSession(),
            issueSummaries: { "PROJ-5662": "Add OTEL spans" },
            issueAssignees: { "PROJ-5662": "someone-else" },
            keep: [true]
          })
        )

        expect(world.createdClockifyEntries).toHaveLength(policy.writes ? 1 : 0)
        expect(world.jiraWorklogs).toHaveLength(policy.writes ? 1 : 0)
        if (!policy.writes) expect(output(world.stdout)).toContain("not offered — assigned to someone-else")
      }))
  }

  it.effect("says so when an issue is unassigned", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          config: { sessionOwnership: "assigned" },
          transcripts: branchSession(),
          issueSummaries: { "PROJ-5662": "Add OTEL spans" },
          issueAssignees: { "PROJ-5662": null },
          keep: [false]
        })
      )
      expect(output(world.stdout)).toContain("not offered — unassigned")
      expect(output(world.stdout)).toContain("Add OTEL spans  · unassigned")
      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
    }))

  // A missing login or a deleted issue must cost the summary, not the run.
  it.effect("still proposes and writes when the summary cannot be fetched", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: branchSession(),
          issueSummaries: {},
          keep: [true]
        })
      )
      expect(output(world.stdout)).toContain("PROJ-5662")
      expect(world.createdClockifyEntries).toHaveLength(1)
    }))

  // "2h 35m" is an assertion; the clock ranges are the evidence for it, and the grid is the same
  // evidence in a shape you can compare against a memory of the day.
  it.effect("shows when the time was credited, and draws it with --calendar", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(["--calendar"]),
        baseOptions({
          transcripts: branchSession(),
          keep: [true]
        })
      )
      // Steady activity from 10:00 for 30 minutes, so one contiguous block.
      expect(output(world.prompts)).toContain("10:00-10:35")
      const printed = output(world.stdout)
      expect(printed).toContain("# PROJ-5662")
      expect(printed).toMatch(/ {2}10h\s+\.*#+\.*/)
    }))

  // The pair a timesheet actually asks for, and the pair the written entry is anchored to.
  it.effect("shows when the work item started and ended, and anchors the entry there", () =>
    Effect.gen(function*() {
      const { world } = yield* run(agent(), baseOptions({ transcripts: branchSession(), keep: [true] }))
      // Steady prompts from 10:00 for 30 minutes.
      expect(output(world.prompts)).toContain("10:00-10:35")

      // Written at 10:00, not the local noon the service falls back to when it knows only a day.
      const start = new Date(world.createdClockifyEntries[0]!.start)
      expect(start.getHours()).toBe(10)
      expect(start.getMinutes()).toBe(0)
      const jiraStart = new Date(world.jiraWorklogs[0]!.started.replace("+0000", "Z"))
      expect(jiraStart.getHours()).toBe(10)
    }))

  it.effect("names the bounds and the blocks inside them when work was interrupted", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(["--json"]),
        baseOptions({
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: [
                ...steady(at(DAY.year, DAY.month, DAY.day, 9, 0), 10),
                ...steady(at(DAY.year, DAY.month, DAY.day, 11, 0), 10)
              ]
            })
          }
        })
      )
      const proposals = jsonProposals(world.stdout)
      const row = proposals[0]
      // Bounds span the interruption; the credited total does not.
      expect(row).toMatchObject({ sessionSeconds: 10 * 60 + 10 * 60 + 300 + IDLE_CAP })
      // Returns null rather than throwing, so a missing bound fails as a readable assertion instead
      // of an exception from inside a helper.
      const instant = (field: "startedAt" | "endedAt"): Date | null => {
        const value = row?.[field]
        return value === undefined || value === null ? null : new Date(value)
      }
      expect(instant("startedAt")?.getHours()).toBe(9)
      expect(instant("endedAt")?.getHours()).toBe(11)
      expect(row?.blocks).toEqual([
        {
          startMs: at(DAY.year, DAY.month, DAY.day, 9, 0),
          endMs: at(DAY.year, DAY.month, DAY.day, 9, 15),
          seconds: 900
        },
        {
          startMs: at(DAY.year, DAY.month, DAY.day, 11, 0),
          endMs: at(DAY.year, DAY.month, DAY.day, 11, 15),
          seconds: 900
        }
      ])
    }))

  it.effect("draws no grid without --calendar", () =>
    Effect.gen(function*() {
      const { world } = yield* run(agent(), baseOptions({ transcripts: branchSession(), keep: [true] }))
      expect(output(world.stdout)).not.toContain("# PROJ-5662")
      // The clock ranges are always on the picker row; only the grid is opt-in.
      expect(output(world.prompts)).toContain("10:00-10:35")
    }))

  it.effect("rejects --calendar without --agent", () =>
    Effect.gen(function*() {
      const { exit } = yield* run(["sync", "reconcile", "--calendar"], baseOptions())
      expect(exit._tag).toBe("Failure")
    }))

  // The whole point of a picker over a row-by-row interrogation: pick a subset in one pass.
  it.effect("writes only the checked rows", () =>
    Effect.gen(function*() {
      const threeDays = {
        "work-a/s-a.jsonl": transcript({
          sessionId: "s-a",
          cwd: `${WORK_ROOT}/a`,
          gitBranch: "feat/PROJ-1-a",
          events: steady(at(DAY.year, DAY.month, DAY.day, 9, 0), 20)
        }),
        "work-b/s-b.jsonl": transcript({
          sessionId: "s-b",
          cwd: `${WORK_ROOT}/b`,
          gitBranch: "feat/PROJ-2-b",
          events: steady(at(DAY.year, DAY.month, DAY.day, 12, 0), 20)
        }),
        "work-c/s-c.jsonl": transcript({
          sessionId: "s-c",
          cwd: `${WORK_ROOT}/c`,
          gitBranch: "feat/PROJ-3-c",
          events: steady(at(DAY.year, DAY.month, DAY.day, 15, 0), 20)
        })
      }
      // Rows are ordered by day then Issue Key, so this drops PROJ-2 and keeps PROJ-1 and PROJ-3.
      const { world } = yield* run(agent(), baseOptions({ transcripts: threeDays, keep: [true, false, true] }))

      const written = world.createdClockifyEntries.map((entry) => entry.description)
      expect(written).toHaveLength(2)
      expect(written.join(" ")).toContain("PROJ-1")
      expect(written.join(" ")).toContain("PROJ-3")
      expect(written.join(" ")).not.toContain("PROJ-2")
      expect(world.jiraWorklogs.map((worklog) => worklog.issueKey)).toEqual(["PROJ-1", "PROJ-3"])
    }))

  it.effect("writes nothing when every row is unchecked", () =>
    Effect.gen(function*() {
      const { world } = yield* run(agent(), baseOptions({ transcripts: branchSession(), keep: [false] }))
      expect(output(world.stdout)).toContain("Nothing selected")
      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
    }))

  // Everything starts checked, so accepting a whole week is one keystroke.
  it.effect("keeps every row checked by default", () =>
    Effect.gen(function*() {
      const { world } = yield* run(agent(), baseOptions({ transcripts: branchSession(), keep: [] }))
      expect(world.createdClockifyEntries).toHaveLength(1)
    }))

  // A row carries everything needed to judge it, which makes it long — and the picker redraws by
  // erasing a counted number of rows, so a line that wraps or a line the count misses corrupts the
  // list on the very first keypress.
  describe("layout", () => {
    /** Sessions on issues whose titles and owners fill the second line of every row. */
    const wordySessions = {
      "work-a/s-a.jsonl": transcript({
        sessionId: "s-a",
        cwd: `${WORK_ROOT}/a`,
        gitBranch: "feat/PROJ-5662-otel",
        events: steady(at(DAY.year, DAY.month, DAY.day, 9, 0), 20)
      }),
      "work-b/s-b.jsonl": transcript({
        sessionId: "s-b",
        cwd: `${WORK_ROOT}/b`,
        gitBranch: "feat/PROJ-5663-permissions",
        events: [
          ...steady(at(DAY.year, DAY.month, DAY.day, 12, 0), 20),
          ...steady(at(DAY.year, DAY.month, DAY.day, 16, 0), 20)
        ]
      })
    }

    const wordy = (columns?: number): FakeHeadlessOptions =>
      baseOptions({
        transcripts: wordySessions,
        issueSummaries: {
          "PROJ-5662": "Add OpenTelemetry spans to the ingest worker and its retry path",
          "PROJ-5663": "Expose a per-user application list from the service provider API"
        },
        issueAssignees: { "PROJ-5662": "Someone With A Long Name", "PROJ-5663": "Dana Reviewer" },
        keep: [true, false],
        ...((columns !== undefined) && { columns })
      })

    const wordyOptions = wordy()

    // Built rather than written as a literal: an ESC in a regex literal is a control character, which
    // `no-control-regex` rejects.
    const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, "g")
    const plain = (frame: string): string => frame.replace(ANSI, "")

    /**
     * The frames showing the live list, as plain text. The prompt's final frame — its echo of what
     * was chosen — is not one of these: it reprints the selected titles on a single line, so it is
     * neither erased nor bound by the width.
     */
    const listFrames = (world: { readonly prompts: ReadonlyArray<string> }): ReadonlyArray<string> =>
      world.prompts.map(plain).filter((frame) => frame.includes("Inverse Selection"))

    it.effect("keeps every line inside the terminal's width", () =>
      Effect.gen(function*() {
        const { world } = yield* run(agent(), wordyOptions)
        const drawn = listFrames(world)
        expect(drawn.length).toBeGreaterThan(1)
        for (const line of drawn.flatMap((frame) => frame.split("\n"))) {
          expect(line.length).toBeLessThanOrEqual(80)
        }
      }))

    // `Ansi.eraseLines(n)` emits one `2K` per row it clears, and the prompt adds one more for the
    // line the cursor sits on. Erasing fewer rows than were drawn leaves the tail of the old list
    // on screen — which is what a two-line row would cause if the prompt counted rows, not lines.
    it.effect("erases every line it drew before redrawing", () =>
      Effect.gen(function*() {
        const { world } = yield* run(agent(), wordyOptions)
        const erasures = world.prompts
          .map((frame, index) => ({ frame, previous: world.prompts[index - 1] }))
          .filter((step) => step.frame.includes("2K") && step.previous !== undefined)
        expect(erasures.length).toBeGreaterThan(0)
        for (const step of erasures) {
          expect((step.frame.match(/2K/g) ?? []).length).toBe(plain(step.previous!).split("\n").length + 1)
        }
      }))

    it.effect("shows two lines for every row", () =>
      Effect.gen(function*() {
        const { world } = yield* run(agent(), wordyOptions)
        // One prompt line, two meta options, then two lines for each of the two rows.
        expect(listFrames(world).at(-1)!.split("\n")).toHaveLength(1 + 2 + 2 * 2)
      }))

    // The summary and the block times are what a wider terminal buys: at 80 columns the title is
    // clipped and the times are dropped, and neither loss should be permanent.
    // Both lines, not just the detail one. A long key with unequal gaps overflowed 80 columns, and
    // the prompt counts only the title lines it was handed — so the terminal wrapped the surplus and
    // every later row sat a line out of place, mid-decision.
    it.effect("keeps the header inside the terminal width too", () =>
      Effect.gen(function*() {
        const { world } = yield* run(
          agent(),
          baseOptions({
            transcripts: {
              "work-repo/s1.jsonl": transcript({
                sessionId: "s1",
                cwd: `${WORK_ROOT}/repo`,
                gitBranch: "feat/PROJECTKEY-999999-a-very-long-branch-name",
                events: steady(at(DAY.year, DAY.month, DAY.day, 9, 0), 30)
              })
            },
            jiraWorklogs: {
              "PROJECTKEY-999999": [{
                started: iso(at(DAY.year, DAY.month, DAY.day, 9, 0)),
                timeSpentSeconds: 60
              }]
            },
            issueSummaries: { "PROJECTKEY-999999": "A title long enough to fill the second line twice over" },
            keep: [true]
          })
        )
        const drawn = listFrames(world)
        expect(drawn.length).toBeGreaterThan(0)
        for (const line of drawn.flatMap((frame) => frame.split("\n"))) {
          expect(line.length).toBeLessThanOrEqual(80)
        }
      }))

    it.effect("spends a wider terminal on the summary and the block times", () =>
      Effect.gen(function*() {
        const narrow = yield* run(agent(), wordy(80))
        const wide = yield* run(agent(), wordy(140))

        const narrowList = listFrames(narrow.world).at(-1)!
        // Clipped, and the block times dropped rather than half-printed.
        expect(narrowList).toContain("Expose a per-user application")
        expect(narrowList).not.toContain("the service provider API")
        expect(narrowList).toContain("2 blocks")
        expect(narrowList).not.toContain("12:00-12:25")

        const wideList = listFrames(wide.world).at(-1)!
        // Unclipped, and the blocks named rather than just counted.
        expect(wideList).toContain("Expose a per-user application list from the service provider API")
        expect(wideList).toContain("2 blocks · 12:00-12:25, 16:00-16:25")
        for (const line of wideList.split("\n")) expect(line.length).toBeLessThanOrEqual(140)
      }))

    // Below what a row needs there is nothing useful to do, so the layout stops shrinking rather
    // than clipping every row down to an ellipsis.
    it.effect("lays out for 80 columns when the terminal reports less", () =>
      Effect.gen(function*() {
        const { world } = yield* run(agent(), wordy(40))
        const drawn = listFrames(world).at(-1)!
        // The same rows an 80-column terminal gets, wrapped by the terminal rather than pre-clipped
        // into uselessness.
        expect(drawn).toContain("Expose a per-user application")
        for (const line of drawn.split("\n")) expect(line.length).toBeLessThanOrEqual(80)
      }))
  })

  // Losing the terminal (no TTY, or Ctrl-C) ends the run having written nothing further, rather
  // than crashing halfway through a list of rows.
  it.effect("stops without writing when terminal input ends", () =>
    Effect.gen(function*() {
      // No `keep` at all: the picker never receives a keypress, which is what a missing TTY looks
      // like. An empty `keep` would instead mean "accept the default selection".
      const { exit, world } = yield* run(agent(), baseOptions({ transcripts: branchSession() }))
      expect(exit._tag).toBe("Success")
      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
    }))

  it.effect("sizes each side to its own gap", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: branchSession(),
          // Jira already holds 10 of the 30 minutes; Clockify holds none.
          jiraWorklogs: {
            "PROJ-5662": [{
              id: "earlier-jira",
              started: iso(at(DAY.year, DAY.month, DAY.day, 12, 0)),
              timeSpentSeconds: 600
            }]
          },
          writtenFiles: seenLedger({
            jira: [{
              entryId: "earlier-jira",
              startMs: at(DAY.year, DAY.month, DAY.day, 12, 0),
              fingerprint: entryFingerprint({
                endMs: at(DAY.year, DAY.month, DAY.day, 12, 10),
                ticketKey: "PROJ-5662",
                description: null
              })
            }]
          }),
          keep: [true]
        })
      )
      expect(world.createdClockifyEntries).toHaveLength(1)
      expect(world.jiraWorklogs).toHaveLength(1)
      expect(world.jiraWorklogs[0]!.timeSpentSeconds).toBe(1200 + IDLE_CAP)
    }))

  it.effect("proposes nothing on an immediate second run", () =>
    Effect.gen(function*() {
      const fake = makeFakeHeadless(baseOptions({
        transcripts: branchSession(),
        keep: [true, true]
      }))
      const cli = Command.runWith(root, { version: "0.0.0-test" })

      yield* cli(agent()).pipe(Effect.exit, Effect.provide(fake.layer))
      expect(fake.world.createdClockifyEntries).toHaveLength(1)

      fake.world.stdout.length = 0
      yield* cli(agent()).pipe(Effect.exit, Effect.provide(fake.layer))

      // Still one write: the second run subtracted what the first one recorded.
      expect(fake.world.createdClockifyEntries).toHaveLength(1)
      expect(fake.world.jiraWorklogs).toHaveLength(1)
      expect(output(fake.world.stdout)).toContain("Nothing to propose")
    }))

  it.effect("reports nothing to propose when both sides already hold the time", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: branchSession(),
          clockifyEntries: [{
            description: "[PROJ-5662] earlier",
            start: iso(at(DAY.year, DAY.month, DAY.day, 9, 0)),
            end: iso(at(DAY.year, DAY.month, DAY.day, 9, 40))
          }],
          jiraWorklogs: {
            "PROJ-5662": [{ started: iso(at(DAY.year, DAY.month, DAY.day, 9, 0)), timeSpentSeconds: 2400 }]
          },
          keep: [true]
        })
      )
      expect(output(world.stdout)).toContain("Nothing to propose")
      expect(world.createdClockifyEntries).toEqual([])
    }))

  // Clockify's own default page size is 50, and the tally asked for no page at all — so on any busy
  // week the recorded side arrived truncated, and an entry past the first page read as time Clockify
  // never had. Everything downstream subtracts this before writing the difference.
  it.effect("reads every page of the recorded Clockify side", () =>
    Effect.gen(function*() {
      const filler = Array.from({ length: 3 }, (_, index) => ({
        description: `[OTHER-${index}] unrelated`,
        start: iso(at(DAY.year, DAY.month, DAY.day, 1, index)),
        end: iso(at(DAY.year, DAY.month, DAY.day, 1, index + 1))
      }))
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: branchSession(),
          // The entry that matters is last, so a single-page read cannot see it.
          clockifyEntries: [
            ...filler,
            {
              description: "[PROJ-5662] earlier",
              start: iso(at(DAY.year, DAY.month, DAY.day, 10, 0)),
              end: iso(at(DAY.year, DAY.month, DAY.day, 10, 35))
            }
          ],
          clockifyPageSize: 2,
          keep: [true]
        })
      )
      // Clockify already holds the whole block, so its side is not short and nothing is written to it.
      expect(world.createdClockifyEntries).toEqual([])
    }))

  // Session credits are split at each local midnight, so a recorded entry has to be too. Crediting
  // an overnight entry entirely to the day it started left the following day looking untouched.
  it.effect("splits a recorded entry that crosses midnight across both days", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        ["sync", "reconcile", "--agent", "claude", "--since", "2026-06-30", "--until", "2026-07-01"],
        baseOptions({
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: steady(at(2026, 6, 30, 23, 30), 60)
            })
          },
          clockifyEntries: [{
            description: "[PROJ-5662] overnight",
            start: iso(at(2026, 6, 30, 23, 30)),
            end: iso(at(DAY.year, DAY.month, DAY.day, 0, 35))
          }],
          jiraWorklogs: {
            "PROJ-5662": [{ started: iso(at(2026, 6, 30, 23, 30)), timeSpentSeconds: 3900 }]
          },
          keep: [true, true]
        })
      )
      // Both days are fully accounted for by the one existing entry, so neither is written again.
      // Crediting all 65 minutes to 30 June left 1 July looking untouched and wrote it a second time.
      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
    }))

  it.effect("reads the prior start of a Jira worklog that overlaps a narrow day", () =>
    Effect.gen(function*() {
      const startMs = at(2026, 6, 30, 23, 30)
      const { world } = yield* run(
        ["sync", "reconcile", "clockify-to-jira", "--since", "2026-07-01", "--until", "2026-07-01"],
        baseOptions({
          clockifyEntries: [{
            description: "[PROJ-5662] overnight",
            start: iso(startMs),
            end: iso(startMs + 3600000)
          }],
          jiraWorklogs: { "PROJ-5662": [{ started: iso(startMs), timeSpentSeconds: 3600 }] },
          keep: [true]
        })
      )

      expect(world.jiraWorklogs).toEqual([])
      expect(output(world.stdout)).toContain("Clockify 30m 0s  Jira 30m 0s")
    }))

  it.effect("does not pull a non-overlapping prior-day Jira worklog into a narrow day", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        ["sync", "reconcile", "jira-to-clockify", "--since", "2026-07-01", "--until", "2026-07-01"],
        baseOptions({
          jiraWorklogs: {
            "PROJ-5662": [{ started: iso(at(2026, 6, 30, 22, 0)), timeSpentSeconds: 3600 }]
          },
          keep: [true]
        })
      )

      expect(world.createdClockifyEntries).toEqual([])
      expect(output(world.stdout)).toContain("No time logged on either side")
    }))

  // `jcf timer start` sends the configured flag; this path did not, so Clockify applied its own
  // default and a reconciled entry could be billed differently from a timed one on the same ticket.
  it.effect("sends the configured billable default on entries it creates", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: branchSession(),
          config: { sessionRoots: [WORK_ROOT], defaultBillable: false },
          keep: [true]
        })
      )
      expect(world.createdClockifyEntries).toHaveLength(1)
      expect(world.createdClockifyEntries[0]?.billable).toBe(false)
    }))

  // An in-scope transcript that cannot be read is not an absent one: it may overlap a readable
  // session on another ticket, and skipping it takes that ticket out of the overlap sharing — so the
  // interval it should have halved is credited whole to whichever file happened to open.
  it.effect("fails rather than deriving proposals from a partly unreadable session set", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            ...branchSession(),
            "work-other/s2.jsonl": transcript({
              sessionId: "s2",
              cwd: `${WORK_ROOT}/other`,
              gitBranch: "feat/PROJ-9-x",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
            })
          },
          unreadableTranscripts: ["s2.jsonl"]
        })
      )
      expect(exit._tag).toBe("Failure")
      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
    }))

  // Jira's recorded time cannot be read signed out, so no proposal can be trusted: nothing is written,
  // not even the Clockify half that used to land before the Jira half failed.
  it.effect("writes nothing, even to Clockify, when Jira is not connected", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            ...branchSession(),
            "work-other/s2.jsonl": transcript({
              sessionId: "s2",
              cwd: `${WORK_ROOT}/other`,
              gitBranch: "feat/PROJ-9-x",
              events: steady(at(DAY.year, DAY.month, DAY.day, 14, 0), 20)
            })
          },
          jiraLoggedIn: false,
          keep: [true, true]
        })
      )
      expect(exit._tag).toBe("Failure")
      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
    }))

  it.effect("stops with a refresh remedy when Jira is logged in but cannot be verified", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            ...branchSession(),
            "work-other/s2.jsonl": transcript({
              sessionId: "s2",
              cwd: `${WORK_ROOT}/other`,
              gitBranch: "feat/PROJ-9-x",
              events: steady(at(DAY.year, DAY.month, DAY.day, 14, 0), 20)
            })
          },
          jiraCurrentUserFails: true,
          keep: [true, true]
        })
      )
      const printed = output(world.stdout)
      expect(world.createdClockifyEntries).toHaveLength(1)
      expect(world.jiraWorklogs).toEqual([])
      expect(printed).toContain("provider account for this session was not verified")
      expect(printed).not.toContain("jcf auth jira token")
    }))

  it.effect("stops later rows when Jira verification fails after the first Clockify write", () =>
    Effect.gen(function*() {
      let armed = false
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            ...branchSession(),
            "work-other/s2.jsonl": transcript({
              sessionId: "s2",
              cwd: `${WORK_ROOT}/other`,
              gitBranch: "feat/PROJ-9-x",
              events: steady(at(DAY.year, DAY.month, DAY.day, 14, 0), 20)
            })
          },
          keep: [true, true],
          afterConsoleLog: (line, current) => {
            if (armed || !line.includes("PROJ-5662") || current.describeRequests.length === 0) return
            armed = true
            current.jiraCurrentUserReadFailuresRemaining = 1
          }
        })
      )

      const printed = output(world.stdout)
      expect(armed).toBe(true)
      expect(world.createdClockifyEntries).toHaveLength(1)
      expect(world.createdClockifyEntries[0]?.description).toContain("PROJ-5662")
      expect(world.jiraWorklogs).toEqual([])
      expect(world.jiraRequests.filter((request) => request.method === "POST")).toEqual([])
      expect(printed).toContain("provider account for this session was not verified")
      expect(printed).not.toContain("jcf auth jira token")
    }))
})

// ---------------------------------------------------------------------------
// Duration properties
// ---------------------------------------------------------------------------

describe("jcf sync reconcile --agent: duration", () => {
  it.effect("keeps a day of concurrent sessions within its wall clock", () =>
    Effect.gen(function*() {
      const start = at(DAY.year, DAY.month, DAY.day, 9, 0)
      const { world } = yield* run(
        agent(["--json"]),
        baseOptions({
          transcripts: {
            "work-a/s-a.jsonl": transcript({
              sessionId: "s-a",
              cwd: `${WORK_ROOT}/a`,
              gitBranch: "feat/PROJ-1-a",
              events: steady(start, 120)
            }),
            "work-b/s-b.jsonl": transcript({
              sessionId: "s-b",
              cwd: `${WORK_ROOT}/b`,
              gitBranch: "feat/PROJ-2-b",
              events: steady(start + 30_000, 120)
            }),
            "work-c/s-c.jsonl": transcript({
              sessionId: "s-c",
              cwd: `${WORK_ROOT}/c`,
              gitBranch: "feat/PROJ-3-c",
              events: steady(start + 45_000, 120)
            })
          }
        })
      )
      const proposals = jsonProposals(world.stdout)
      expect(proposals.length).toBe(3)

      const total = proposals.reduce((sum, proposal) => sum + proposal.sessionSeconds, 0)
      // Three sessions overlapping for two hours account for two hours, not six. The union of
      // presence runs from the first prompt to one Idle Cap past the last, and no arrangement of
      // overlapping sessions may sum past it — that is the property that makes a day's proposals
      // safe to accept without auditing them against each other.
      const presenceUnion = 120 * 60 + 45 + IDLE_CAP
      expect(total).toBeLessThanOrEqual(presenceUnion)
    }))

  it.effect("bills neither the overnight gap nor the wrong day for a resumed session", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        ["sync", "reconcile", "--agent", "claude", "--since", "2026-07-01", "--until", "2026-07-02", "--json"],
        baseOptions({
          transcripts: {
            "work-night/s-night.jsonl": transcript({
              sessionId: "s-night",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-77-x",
              events: [
                ...steady(at(2026, 7, 1, 22, 0), 30),
                ...steady(at(2026, 7, 2, 9, 0), 30)
              ]
            })
          }
        })
      )
      const proposals = jsonProposals(world.stdout)
      const byDay = new Map<string, number>(
        proposals.map((proposal): readonly [string, number] => [proposal.day, proposal.sessionSeconds])
      )
      // 30 credited minutes on each day, plus one capped 5-minute gap on the evening side.
      expect(byDay.get("2026-07-01")).toBe(30 * 60 + 300)
      expect(byDay.get("2026-07-02")).toBe(30 * 60 + IDLE_CAP)
    }))
})

// ---------------------------------------------------------------------------
// The running Timer hazard
// ---------------------------------------------------------------------------

describe("jcf sync reconcile --agent: running timer", () => {
  // A running Clockify entry has no end, so the Clockify tally cannot see its time. Proposing
  // that day would log those hours a second time the moment the Timer is stopped.
  it.effect("reports the day, states why, and proposes nothing for it", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
            })
          },
          runningTimer: {
            description: "[PROJ-5662] still going",
            start: iso(at(DAY.year, DAY.month, DAY.day, 10, 0))
          },
          keep: [true]
        })
      )
      const printed = output(world.stdout)
      expect(printed).toContain("2026-07-01")
      expect(printed).toContain("timer is still running")
      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
    }))

  // A Timer left running overnight hides time on every day it crosses, not only the one it started
  // on. The start day is simply the one a shorter rule happened to notice.
  it.effect("excludes every day a Timer left running spans, not only the one it started on", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        ["sync", "reconcile", "--agent", "claude", "--since", "2026-06-29", "--until", "2026-07-01"],
        baseOptions({
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: [
                ...steady(at(2026, 6, 30, 10, 0), 30),
                ...steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
              ]
            })
          },
          runningTimer: {
            description: "[PROJ-5662] still going",
            start: iso(at(2026, 6, 30, 9, 0))
          },
          keep: [true]
        })
      )
      const skipped = world.stdout.filter((line) => line.includes("timer is still running"))
      expect(skipped.map((line) => line.trim().slice(0, 10))).toEqual(["2026-06-30", "2026-07-01"])
      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
    }))
})

// ---------------------------------------------------------------------------
// Evidence the reader must not miscount
// ---------------------------------------------------------------------------

describe("jcf sync reconcile --agent: what counts as presence", () => {
  // A subagent turn is `type: "user"` with plain string content — the exact shape of a typed
  // prompt, so nothing else excludes it. A run that fans out to subagents would otherwise
  // manufacture prompts dense enough to bridge every Idle Cap gap, which is the one thing the
  // Idle Cap exists to stop.
  it.effect("credits nothing for a session whose only prompts went to a subagent", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 40).map((event) => ({
                ...event,
                sidechain: true
              }))
            })
          },
          keep: [true]
        })
      )
      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
    }))

  // The person typed for ten minutes, then the agent drove subagents for forty. Subagent turns may
  // continue a turn the person started; they never open one (see the test above).
  it.effect("supervises subagent work that follows a typed prompt", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: [
                ...steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 10),
                ...steady(at(DAY.year, DAY.month, DAY.day, 10, 10), 40).map((event) => ({
                  ...event,
                  sidechain: true
                }))
              ]
            })
          },
          keep: [true]
        })
      )
      expect(world.jiraWorklogs).toHaveLength(1)
      expect(world.jiraWorklogs[0]?.timeSpentSeconds).toBe(3000 + IDLE_CAP)
    }))

  // Windows are grouped by the activity's session id and attributions are looked up by the
  // record's. Labelling them from two different places is how a transcript carrying more than one
  // id produces windows no attribution matches — hours that vanish into "unattributed".
  it.effect("attributes a transcript whose lines carry more than one session id", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1-resumed",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: [
                ...steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 20).map((event) => ({
                  ...event,
                  sessionId: "s1-original"
                })),
                ...steady(at(DAY.year, DAY.month, DAY.day, 10, 20), 20)
              ]
            })
          },
          keep: [true]
        })
      )
      expect(output(world.stdout)).not.toContain("unattributed")
      expect(world.jiraWorklogs[0]?.timeSpentSeconds).toBe(2400 + IDLE_CAP)
    }))

  // Sessions are tracked per bucket *and day*. A week's run emits one row per day, and each row's
  // evidence has to be that day's — otherwise a Coding Agent is asked to describe Monday's work from
  // Friday's prompts, and that sentence goes verbatim into a Clockify description and a worklog.
  it.effect("describes each day from that day's sessions, not the whole week's", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        ["sync", "reconcile", "--agent", "claude", "--since", "2026-07-01", "--until", "2026-07-02"],
        baseOptions({
          transcripts: {
            "work-repo/mon.jsonl": transcript({
              sessionId: "s-mon",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: steady(at(2026, 7, 1, 10, 0), 30, "Wednesday: add the ingest spans")
            }),
            "work-repo/thu.jsonl": transcript({
              sessionId: "s-thu",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: steady(at(2026, 7, 2, 10, 0), 30, "Thursday: chase the flaky flush test")
            })
          },
          describer: (request) => request.digest.slice(0, 40),
          keep: [true, true]
        })
      )
      expect(world.describeRequests).toHaveLength(2)
      const [firstDay, secondDay] = world.describeRequests
      expect(firstDay?.digest).toContain("Wednesday")
      expect(firstDay?.digest).not.toContain("Thursday")
      expect(secondDay?.digest).toContain("Thursday")
      expect(secondDay?.digest).not.toContain("Wednesday")
    }))
})

// ---------------------------------------------------------------------------
// The JSON Output Contract
// ---------------------------------------------------------------------------

describe("jcf sync reconcile --agent --json", () => {
  // Silence on stdout with a zero exit reads as "no unlogged work", and the skill tells an agent to
  // act on exactly that. A run that could not read its evidence has to be distinguishable from one
  // that found nothing.
  it.effect("fails rather than exiting 0 with no JSON when the run cannot read", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(
        agent(["--json"]),
        baseOptions({
          jiraWorklogReadFails: true,
          jiraWorklogs: {
            "PROJ-5662": [{ started: iso(at(DAY.year, DAY.month, DAY.day, 10, 0)), timeSpentSeconds: 60 }]
          },
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
            })
          }
        })
      )
      expect(exit._tag).toBe("Failure")
      expect(world.stdout).toEqual([])
      expect(output(world.stderr)).toContain("Jira worklog fetch failed")
    }))

  // A branch can name a ticket that was deleted or sits in a project this account cannot read. The
  // search already proved Jira reachable, so its 404 means no visible worklogs, not an outage — one
  // such key must not fail the whole week.
  it.effect("reads a session-only key Jira cannot see as having no worklogs", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(
        agent(["--json"]),
        baseOptions({
          jiraMissingIssues: ["PROJ-5663"],
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5663-gone",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
            })
          }
        })
      )
      expect(exit._tag).toBe("Success")
      expect(output(world.stderr)).not.toContain("Jira worklog fetch failed")
      // Reported, never offered: Jira would refuse a worklog on a ticket it cannot see.
      const report = Option.getOrThrow(decodeAgentReport(world.stdout.join("\n")))
      expect(report.proposals.map((proposal) => proposal.ticketKey)).not.toContain("PROJ-5663")
      expect(report.jiraUnseen).toEqual([{ ticketKey: "PROJ-5663", day: "2026-07-01", seconds: expect.any(Number) }])
      expect(report.jiraUnseen[0]!.seconds).toBeGreaterThan(0)
    }))

  // `--ticket` narrows every per-ticket list in the report, so an unseen ticket the caller did not ask
  // about stays out of it.
  it.effect("--ticket keeps only the requested keys among tickets Jira cannot see", () =>
    Effect.gen(function*() {
      const branched = (sessionId: string, branch: string, hour: number) =>
        transcript({
          sessionId,
          cwd: `${WORK_ROOT}/repo`,
          gitBranch: branch,
          events: steady(at(DAY.year, DAY.month, DAY.day, hour, 0), 30)
        })
      const { exit, world } = yield* run(
        agent(["--json", "--ticket", "PROJ-5664"]),
        baseOptions({
          jiraMissingIssues: ["PROJ-5663", "PROJ-5664"],
          transcripts: {
            "work-repo/s1.jsonl": branched("s1", "feat/PROJ-5663-gone", 10),
            "work-repo/s2.jsonl": branched("s2", "feat/PROJ-5664-gone", 14)
          }
        })
      )
      expect(exit._tag).toBe("Success")
      const report = Option.getOrThrow(decodeAgentReport(world.stdout.join("\n")))
      expect(report.jiraUnseen.map((entry) => entry.ticketKey)).toEqual(["PROJ-5664"])
    }))

  // A key the worklog search itself returned cannot then be missing; that contradiction still fails,
  // and the message names the status instead of the bare "Error" a status error stringifies to.
  it.effect("fails, naming the status, when a searched key answers 404", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(
        agent(["--json"]),
        baseOptions({
          jiraMissingIssues: ["PROJ-5662"],
          jiraWorklogs: {
            "PROJ-5662": [{ started: iso(at(DAY.year, DAY.month, DAY.day, 10, 0)), timeSpentSeconds: 60 }]
          },
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
            })
          }
        })
      )
      expect(exit._tag).toBe("Failure")
      expect(output(world.stderr)).toContain("Jira worklog fetch failed for PROJ-5662: GetIssueWorklog404")
    }))
})

describe("jcf sync reconcile --agent: a session that changes branch", () => {
  // Taking the last line's branch for the whole transcript credits the morning's prompts to the
  // afternoon's ticket. Under `jcf watch` that is worse than a misattribution: the morning can
  // already have been written under the first ticket, and is then derived again under the second —
  // the same wall clock on two tickets.
  it.effect("credits each stretch to the branch it actually ran under", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-1000-first",
              events: [
                ...steady(at(DAY.year, DAY.month, DAY.day, 9, 0), 20),
                ...steady(at(DAY.year, DAY.month, DAY.day, 14, 0), 20).map((event) => ({
                  ...event,
                  branch: "feat/PROJ-2000-second"
                }))
              ]
            })
          },
          keep: [true, true]
        })
      )
      const byKey = new Map(world.jiraWorklogs.map((worklog) => [worklog.issueKey, worklog.timeSpentSeconds]))
      expect(byKey.get("PROJ-1000")).toBe(20 * 60 + IDLE_CAP)
      expect(byKey.get("PROJ-2000")).toBe(20 * 60 + IDLE_CAP)
    }))

  // The tail after a stretch's final prompt ends where the next stretch begins. Left unbounded it
  // ran a full Idle Cap into the new branch's work and was shared back onto the old ticket, so a
  // switch a minute in put those minutes on both tickets at once.
  it.effect("ends a stretch's tail where the next branch starts, not one Idle Cap later", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-1000-first",
              events: [
                { atMs: at(DAY.year, DAY.month, DAY.day, 9, 0) },
                // One minute later the same person is on another branch.
                { atMs: at(DAY.year, DAY.month, DAY.day, 9, 1), branch: "feat/PROJ-2000-second" },
                { atMs: at(DAY.year, DAY.month, DAY.day, 9, 3), branch: "feat/PROJ-2000-second" }
              ]
            })
          },
          // About where a stretch's tail ends, at minute scale, so the Dwell Floor is off: with it
          // on, a one-minute stretch is exactly what gets absorbed, which the next case asserts.
          config: { sessionDwellSeconds: 0 },
          keep: [true, true]
        })
      )
      const byKey = new Map(world.jiraWorklogs.map((worklog) => [worklog.issueKey, worklog.timeSpentSeconds]))
      // The first stretch is one minute and stops at the switch; the second is two minutes of gap
      // plus its own capped tail. Nothing is credited twice.
      expect(byKey.get("PROJ-1000")).toBe(60)
      expect(byKey.get("PROJ-2000")).toBe(120 + IDLE_CAP)
    }))

  // The Dwell Floor at work end to end. Nobody changes ticket every minute; read literally that is
  // what interleaved transcripts say, and a timesheet built from it is indefensible.
  it.effect("does not change ticket inside the Dwell Floor, and logs the whole stretch once", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-1000-first",
              // Chronological, because segments are cut in transcript order: a prompt appended out
              // of order would bound the earlier segment at it and lose that segment's tail.
              events: [
                ...steady(at(DAY.year, DAY.month, DAY.day, 9, 0), 9),
                // One minute on another branch, in the middle of twenty on this one.
                { atMs: at(DAY.year, DAY.month, DAY.day, 9, 10), branch: "feat/PROJ-2000-second" },
                ...steady(at(DAY.year, DAY.month, DAY.day, 9, 11), 9)
              ]
            })
          },
          keep: [true, true]
        })
      )
      const byKey = new Map(world.jiraWorklogs.map((worklog) => [worklog.issueKey, worklog.timeSpentSeconds]))
      // One row holding the whole stretch: 09:00–09:20 plus its capped tail, with the interrupting
      // minute inside it. The minute did not become a second ticket.
      expect(byKey.get("PROJ-2000")).toBeUndefined()
      expect(byKey.get("PROJ-1000")).toBe(20 * 60 + IDLE_CAP)
      expect(world.jiraWorklogs).toHaveLength(1)
    }))
})

// ---------------------------------------------------------------------------
// Standing Attributions
// ---------------------------------------------------------------------------

describe("jcf sync reconcile --agent: evidence stays inside the window", () => {
  // A session resumed the next day, on something else. Yesterday's hours must not be described — or
  // attributed — from today's prompts, and today's text must not reach a Coding Agent as evidence
  // for a window it falls outside.
  it.effect("mines and describes only from prompts inside the requested window", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: [
                ...steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30, "Wire up the ingest spans"),
                ...steady(at(2026, 7, 2, 10, 0), 30, "Different task on PROJ-7777 tomorrow")
              ]
            })
          },
          describer: (request) => request.digest.slice(0, 60),
          keep: [true]
        })
      )
      expect(world.describeRequests).toHaveLength(1)
      expect(world.describeRequests[0]?.digest).toContain("ingest spans")
      expect(world.describeRequests[0]?.digest).not.toContain("PROJ-7777")
    }))
})

describe("jcf sync reconcile --agent: standing attributions", () => {
  // `jcf config set session-ticket ~/dev/docs PROJ-42` stores the `~` verbatim, and both the
  // command's own hint and the docs show that form. Attribution compares against an absolute
  // working directory, so without expansion the advertised way of configuring one is a no-op —
  // and under `jcf watch`, which never asks a model, the time is simply never logged.
  it.effect("matches a `~`-relative prefix, the form the config command stores", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          config: { sessionTicketMap: { "~/dev/work/docs": "PROJ-42" } },
          transcripts: {
            "work-docs/s-docs.jsonl": transcript({
              sessionId: "s-docs",
              cwd: `${WORK_ROOT}/docs`,
              gitBranch: "main",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
            })
          },
          keep: [true]
        })
      )
      expect(world.attributorBatches).toEqual([])
      expect(world.jiraWorklogs[0]?.issueKey).toBe("PROJ-42")
    }))
})

// ---------------------------------------------------------------------------
// Reading the recorded side
// ---------------------------------------------------------------------------

describe("jcf sync reconcile --agent: unreadable recorded state", () => {
  it.effect("fails closed when Jira search reports another page without a token", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          jiraSearchClaimsMoreWithoutToken: true,
          jiraWorklogs: {
            "PROJ-5662": [{
              started: iso(at(DAY.year, DAY.month, DAY.day, 10, 0)),
              timeSpentSeconds: 1800
            }]
          },
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-review",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
            })
          },
          keep: [true]
        })
      )
      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
      expect(output(world.stderr)).toContain("incomplete Jira search")
    }))

  it.effect("fails closed on a completed Clockify entry with an invalid start", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          clockifyEntries: [{
            description: "[PROJ-5662] existing",
            start: "invalid-start",
            end: iso(at(DAY.year, DAY.month, DAY.day, 10, 30))
          }],
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-review",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
            })
          },
          keep: [true]
        })
      )
      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
      expect(output(world.stderr)).toContain("Clockify returned an incomplete entry")
    }))

  // QA-J5: with Jira not connected there was no way to reconcile Clockify from the CLI.
  const clockifyOnlyWorld = baseOptions({
    jiraLoggedIn: false,
    transcripts: {
      "work-repo/s1.jsonl": transcript({
        sessionId: "s1",
        cwd: `${WORK_ROOT}/repo`,
        gitBranch: "feat/PROJ-5662-review",
        events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
      })
    },
    keep: [true]
  })

  it.effect("--only clockify reconciles Clockify alone while Jira is not connected", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(agent(["--only", "clockify"]), clockifyOnlyWorld)
      expect(exit._tag).toBe("Success")
      expect(world.createdClockifyEntries).toHaveLength(1)
      expect(world.jiraWorklogs).toEqual([])
    }))

  // Before, it planned "+35m to both", wrote Clockify, then failed Jira: Jira's recorded time had
  // never been read, so the plan could not be trusted. Now it stops first and names both ways forward.
  it.effect("without --only, a missing Jira connection stops before planning and names both ways forward", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(agent(), clockifyOnlyWorld)
      expect(world.createdClockifyEntries).toEqual([])
      expect(exit._tag === "Failure" ? Cause.prettyErrors(exit.cause)[0]?.message : "succeeded").toBe(
        "Jira is not connected. Run jcf auth jira token, or pass --only clockify to reconcile Clockify alone."
      )
    }))

  // Review of #563: `--only clockify` still read Jira for ownership and titles, so a slow or failing
  // Jira delayed the run and Jira's assignment could withhold a Clockify-only proposal.
  it.effect("--only clockify sends no Jira request and lets Jira's assignment withhold nothing", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(["--only", "clockify"]),
        baseOptions({
          config: { sessionRoots: [WORK_ROOT], sessionOwnership: "assigned" },
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-review",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
            })
          },
          issueAssignees: { "PROJ-5662": "acct-other" },
          keep: [true]
        })
      )
      expect(world.jiraRequests).toEqual([])
      expect(world.createdClockifyEntries).toHaveLength(1)
      expect(output(world.stdout)).toContain("Would add Clockify 35m 0s across 1 row(s).")
      expect(output(world.stdout)).not.toContain("Jira 0s")
    }))

  // A side that was not read reports zero deltas; the report has to say it was not read, or an
  // empty one-sided run reads as "both systems are complete".
  const recordedInClockify = baseOptions({
    transcripts: {
      "work-repo/s1.jsonl": transcript({
        sessionId: "s1",
        cwd: `${WORK_ROOT}/repo`,
        gitBranch: "feat/PROJ-5662-review",
        events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
      })
    },
    clockifyEntries: [{
      description: "[PROJ-5662] review",
      start: iso(at(DAY.year, DAY.month, DAY.day, 10, 0)),
      end: iso(at(DAY.year, DAY.month, DAY.day, 11, 0))
    }]
  })

  it.effect("a one-sided --json report names the sides it read", () =>
    Effect.gen(function*() {
      const { world } = yield* run(agent(["--only", "clockify", "--json"]), recordedInClockify)
      const report = decodeAgentReport(world.stdout.join("\n"))
      expect(Option.map(report, (decoded) => decoded.sides)).toEqual(Option.some({ clockify: true, jira: false }))
      expect(Option.map(report, (decoded) => decoded.proposals)).toEqual(Option.some([]))
    }))

  it.effect("a one-sided run with nothing to add says the other system was not read", () =>
    Effect.gen(function*() {
      const { world } = yield* run(agent(["--only", "clockify"]), recordedInClockify)
      const printed = output(world.stdout)
      expect(printed).toContain(
        "Nothing to propose — Clockify already holds everything these sessions account for. Jira was not read."
      )
      expect(printed).not.toContain("both sides")
    }))

  it.effect("--only applies to --agent runs only", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(["sync", "reconcile", "--only", "clockify", ...SINCE], baseOptions())
      expect(exit._tag).toBe("Failure")
      expect(output(world.stderr)).toContain("--only applies to `--agent` runs only")
    }))

  it.effect("fails closed when the Jira account identity is unavailable", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          jiraCachedUserMissing: true,
          jiraWorklogs: {
            "PROJ-5662": [{
              author: { accountId: "acct-other" },
              started: iso(at(DAY.year, DAY.month, DAY.day, 10, 0)),
              timeSpentSeconds: 1800
            }]
          },
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-review",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
            })
          },
          keep: [true]
        })
      )
      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
      expect(output(world.stderr)).toContain("Jira account")
    }))

  // Every proposal is `session − (already recorded)`. An unread Jira worklog is indistinguishable
  // from an absent one, so swallowing the error into an empty list would re-log hours that are
  // already there. Failing costs a run; guessing costs someone else's timesheet.
  it.effect("fails rather than proposing time Jira could not be read for", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          jiraWorklogReadFails: true,
          jiraWorklogs: {
            "PROJ-5662": [{ started: iso(at(DAY.year, DAY.month, DAY.day, 10, 0)), timeSpentSeconds: 1800 }]
          },
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
            })
          },
          keep: [true]
        })
      )
      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
      expect(output(world.stderr)).toContain("Jira worklog fetch failed")
    }))
})

// ---------------------------------------------------------------------------
// Attribution and the cost of a Coding Agent
// ---------------------------------------------------------------------------

describe("jcf sync reconcile --agent: attribution", () => {
  for (
    const answer of ["none", "low", "unknown", "unverified"] satisfies ReadonlyArray<
      "none" | "low" | "unknown" | "unverified"
    >
  ) {
    it.effect(`splits orchestrator mentions only onto known sprint candidates after ${answer} attribution`, () => {
      const fake = makeFakeHeadless(baseOptions({
        config: { sessionTicketMap: {} },
        jiraSprintTickets: ["PROJ-1", "PROJ-2"],
        jiraCurrentUserFails: answer === "unverified",
        attributor: () =>
          answer === "low" ? { _tag: "Chosen", ticketKey: "PROJ-3", confidence: 0.2 } : { _tag: "None" },
        transcripts: {
          "work/orchestrator.jsonl": transcript({
            sessionId: "orchestrator",
            cwd: WORK_ROOT,
            gitBranch: "main",
            events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 55, "PROJ-1 PROJ-1 PROJ-1 PROJ-2 PROJ-3")
          })
        }
      }))
      if (answer === "unknown") fake.world.jiraSearchFailuresRemaining = 1
      return Effect.gen(function*() {
        yield* TestClock.setTime(HISTORICAL_NOW)
        const service = yield* ReconcileService
        const report = yield* service.proposeFromSessions({
          from: new Date(at(DAY.year, DAY.month, DAY.day, 0, 0)),
          to: new Date(at(DAY.year, DAY.month, DAY.day + 1, 0, 0))
        }, { sides: { jira: true, clockify: false } })
        if (answer === "unknown" || answer === "unverified") {
          expect(report.attributed).toEqual([])
          expect(report.unattributed.reduce((sum, row) => sum + row.seconds, 0)).toBe(3600)
        } else {
          expect(report.attributed.map((row) => [row.ticketKey, row.seconds, row.signal])).toEqual([[
            "PROJ-1",
            2700,
            "split"
          ], ["PROJ-2", 900, "split"]])
          expect(report.withheld).toEqual([])
          expect(report.sessionEvidence?.map((evidence) => evidence.ticketKey)).toEqual(["PROJ-1", "PROJ-2"])
        }
      }).pipe(Effect.provide(fake.layer))
    })
  }
  it.effect("does not split orchestrator mentions in a deterministic read", () => {
    const fake = makeFakeHeadless(baseOptions({
      config: { sessionTicketMap: {} },
      jiraSprintTickets: ["PROJ-1", "PROJ-2"],
      transcripts: {
        "work/orchestrator.jsonl": transcript({
          sessionId: "orchestrator",
          cwd: WORK_ROOT,
          gitBranch: "main",
          events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 55, "PROJ-1 PROJ-1 PROJ-2")
        })
      }
    }))
    return Effect.gen(function*() {
      yield* TestClock.setTime(HISTORICAL_NOW)
      const service = yield* ReconcileService
      const report = yield* service.proposeFromSessions({
        from: new Date(at(DAY.year, DAY.month, DAY.day, 0, 0)),
        to: new Date(at(DAY.year, DAY.month, DAY.day + 1, 0, 0))
      }, { sides: { jira: true, clockify: false }, attribution: "deterministic" })
      expect(report.attributed).toEqual([])
      expect(report.unattributed.reduce((sum, row) => sum + row.seconds, 0)).toBe(3600)
    }).pipe(Effect.provide(fake.layer))
  })
  // The slow part of a `--ticket` run is one Coding Agent call per unplaced session. The agent can
  // only choose a key the session mentions, so a session naming none of the requested keys is not
  // worth a call; one that names a requested key keeps every candidate so it can still go elsewhere.
  it.effect("--ticket asks the agent only about sessions that mention a requested key", () =>
    Effect.gen(function*() {
      const unbranched = (sessionId: string, hour: number, text: string) =>
        transcript({
          sessionId,
          cwd: `${WORK_ROOT}/orchestrator`,
          gitBranch: null,
          events: steady(at(DAY.year, DAY.month, DAY.day, hour, 0), 30, text)
        })
      const transcripts = {
        "work/s-other.jsonl": unbranched("other", 9, "routing PROJ-2 and PROJ-3"),
        "work/s-mixed.jsonl": unbranched("mixed", 11, "PROJ-1 is blocked on PROJ-2"),
        "work/s-kept.jsonl": unbranched("kept", 14, "shipping PROJ-1")
      }
      const options = () =>
        baseOptions({ transcripts, attributor: () => ({ _tag: "Chosen", ticketKey: "PROJ-1", confidence: 0.9 }) })
      const filtered = yield* run(agent(["--json", "--ticket", "PROJ-1"]), options())
      const unfiltered = yield* run(agent(["--json"]), options())

      expect(filtered.exit._tag).toBe("Success")
      expect(filtered.world.attributorRequests.map((request) => [...request.candidateKeys].sort())).toEqual([
        ["PROJ-1", "PROJ-2"],
        ["PROJ-1"]
      ])
      expect(unfiltered.world.attributorRequests).toHaveLength(3)
      expect(output(filtered.world.stderr)).toContain("Preview: --ticket asked the Coding Agent only about sessions")
      expect(decodeAgentReport(output(filtered.world.stdout)).pipe(Option.map((report) => report.sharingExact)))
        .toEqual(Option.some(false))
      expect(decodeAgentReport(output(unfiltered.world.stdout)).pipe(Option.map((report) => report.sharingExact)))
        .toEqual(Option.some(true))
    }))

  // A `--ticket` preview skips sessions that mention none of the kept keys, so they share overlapping
  // time as one unattributed bucket instead of as their real tickets. Writes must not inherit that:
  // each fixture below gives the preview a different share than a full run, and `--yes --ticket`
  // must write exactly what a full `--yes` writes for the kept ticket.
  describe("--yes --ticket writes what a full run writes for that ticket", () => {
    const hour = (h: number, m = 0) => at(DAY.year, DAY.month, DAY.day, h, m)
    const unbranched = (sessionId: string, startMs: number, minutes: number, text: string) =>
      transcript({
        sessionId,
        cwd: `${WORK_ROOT}/orchestrator`,
        gitBranch: null,
        events: steady(startMs, minutes, text)
      })
    // 60 minutes of prompts plus the 5-minute idle tail is 3900s; three tickets share it.
    const overlap = {
      name: "three sessions overlapping for an hour",
      full: 1300,
      preview: 1950,
      transcripts: {
        "work/target.jsonl": unbranched("target", hour(10), 60, "shipping PROJ-1"),
        "work/two.jsonl": unbranched("two", hour(10), 60, "routing PROJ-2"),
        "work/three.jsonl": unbranched("three", hour(10), 60, "routing PROJ-3")
      }
    }
    const fixtures: ReadonlyArray<{
      readonly name: string
      readonly full: number
      readonly preview: number
      readonly transcripts: Readonly<Record<string, string>>
    }> = [
      overlap,
      {
        name: "a target placed by its branch alone",
        full: 1300,
        preview: 1950,
        transcripts: {
          "work/target.jsonl": transcript({
            sessionId: "target",
            cwd: `${WORK_ROOT}/repo`,
            gitBranch: "feat/PROJ-1-otel",
            events: steady(hour(10), 60)
          }),
          "work/two.jsonl": unbranched("two", hour(10), 60, "routing PROJ-2"),
          "work/three.jsonl": unbranched("three", hour(10), 60, "routing PROJ-3")
        }
      },
      {
        // The incumbent's window is 10:00-10:10 (five minutes of prompts plus the idle tail), so the
        // target starts exactly where it ends and the 15-minute dwell floor decides the owner.
        name: "touching windows under the dwell floor",
        full: 0,
        preview: 900,
        transcripts: {
          "work/two.jsonl": unbranched("two", hour(10), 5, "routing PROJ-2"),
          "work/target.jsonl": unbranched("target", hour(10, 10), 10, "shipping PROJ-1")
        }
      }
    ]
    const options = (transcripts: Readonly<Record<string, string>>) =>
      baseOptions({
        transcripts,
        attributor: (request) => {
          const ticketKey = request.candidateKeys[0]
          return ticketKey === undefined ? { _tag: "None" } : { _tag: "Chosen", ticketKey, confidence: 0.9 }
        }
      })
    /** PROJ-1's proposed seconds; fails when stdout is not a report, so a broken run never reads as zero. */
    const target = (stdout: ReadonlyArray<string>) =>
      Option.getOrThrow(decodeAgentReport(stdout.join("\n"))).proposals
        .filter((row) => row.ticketKey === "PROJ-1")
        .reduce((sum, row) => sum + row.sessionSeconds, 0)
    const written = (logs: ReadonlyArray<{ readonly issueKey: string; readonly timeSpentSeconds: number }>) =>
      logs.filter((log) => log.issueKey === "PROJ-1").reduce((sum, log) => sum + log.timeSpentSeconds, 0)

    for (const fixture of fixtures) {
      it.effect(fixture.name, () =>
        Effect.gen(function*() {
          const full = yield* run(agent(["--json"]), options(fixture.transcripts))
          const preview = yield* run(agent(["--json", "--ticket", "PROJ-1"]), options(fixture.transcripts))
          const fullWrite = yield* run(agent(["--yes"]), options(fixture.transcripts))
          const ticketWrite = yield* run(agent(["--yes", "--ticket", "PROJ-1"]), options(fixture.transcripts))

          // The preview really is approximate here; otherwise parity proves nothing.
          expect([target(full.world.stdout), target(preview.world.stdout)]).toEqual([fixture.full, fixture.preview])
          expect([fullWrite.exit._tag, ticketWrite.exit._tag]).toEqual(["Success", "Success"])
          expect([written(fullWrite.world.jiraWorklogs), written(ticketWrite.world.jiraWorklogs)]).toEqual([
            fixture.full,
            fixture.full
          ])
          expect(ticketWrite.world.jiraWorklogs.every((log) => log.issueKey === "PROJ-1")).toBe(true)
        }))
    }

    it.effect("splits overlapping time three ways for the target, not two", () =>
      Effect.gen(function*() {
        const full = yield* run(agent(["--yes"]), options(overlap.transcripts))
        expect(new Set(full.world.jiraWorklogs.map((log) => log.issueKey))).toEqual(
          new Set(["PROJ-1", "PROJ-2", "PROJ-3"])
        )
        expect(full.world.jiraWorklogs.reduce((sum, log) => sum + log.timeSpentSeconds, 0)).toBe(3 * overlap.full)
      }))

    // A narrowed preview misses the source markers of the tickets it skipped; recording that view
    // would mark their entries ordinary and block the next real write.
    it.effect("a preview leaves the source ledger as it found it", () =>
      Effect.gen(function*() {
        const ledgerPath = `${FAKE_HOME}/.jcf/source-consumption.v1.json`
        // Reviewed up to the start of the day, so this run has a new window to review.
        const reviewedUntil = (provider: "clockify" | "jira", scope: ReadonlyArray<string>) => ({
          provider,
          scope: JSON.stringify(scope),
          fromMs: 0,
          toMs: hour(0)
        })
        const seeded = JSON.stringify({
          version: 3,
          reviewedWindows: [
            reviewedUntil("clockify", ["clockify-v3", "https://api.clockify.me/api", FAKE_WORKSPACE_ID, FAKE_USER_ID]),
            reviewedUntil("jira", ["cloud-fake", FAKE_ACCOUNT_ID])
          ],
          pending: [],
          bindings: [],
          observedUnbound: []
        })
        const seededOptions = { ...options(overlap.transcripts), writtenFiles: { [ledgerPath]: seeded } }
        const full = yield* run(agent(["--json"]), seededOptions)
        const preview = yield* run(agent(["--json", "--ticket", "PROJ-1"]), seededOptions)
        expect(full.world.writtenFiles[ledgerPath]).not.toBe(seeded)
        expect(preview.world.writtenFiles[ledgerPath]).toBe(seeded)
        expect(target(preview.world.stdout)).toBe(overlap.preview)
      }))
  })

  it.effect("filters an ignored branch key from the agent candidates and accepts a different evidenced ticket", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(
        agent(["--json"]),
        baseOptions({
          config: { sessionIgnoredTickets: ["PROJ-4242"] },
          transcripts: {
            "work/s-int.jsonl": transcript({
              sessionId: "ignored-branch",
              cwd: `${WORK_ROOT}/integration`,
              gitBranch: "feat/PROJ-4242-rollout",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30, "PROJ-4242 mentions PROJ-9")
            })
          },
          attributor: () => ({ _tag: "Chosen", ticketKey: "PROJ-9", confidence: 0.9 })
        })
      )
      expect(exit._tag).toBe("Success")
      expect(world.attributorRequests.map((request) => request.candidateKeys)).toEqual([["PROJ-9"]])
      expect(jsonProposals(world.stdout)).toMatchObject([{ ticketKey: "PROJ-9", sessionSeconds: 2100 }])
      expect(jsonProposals(world.stdout)).toHaveLength(1)
    }))

  it.effect("offers the full parallel stretch and reports unioned ignored solo presence in JSON", () =>
    Effect.gen(function*() {
      const ignoredTranscript = (sessionId: string, hour: number) =>
        transcript({
          sessionId,
          cwd: `${WORK_ROOT}/ignored`,
          gitBranch: "feat/PROJ-4242-ignore",
          events: steady(at(DAY.year, DAY.month, DAY.day, hour, 0), 30)
        })
      const { exit, world } = yield* run(
        agent(["--json"]),
        baseOptions({
          config: { sessionIgnoredTickets: ["PROJ-4242"] },
          transcripts: {
            "work/ignored.jsonl": ignoredTranscript("ignored", 10),
            "work/duplicate.jsonl": ignoredTranscript("duplicate", 10),
            "work/solo.jsonl": ignoredTranscript("solo", 14),
            "work/worked.jsonl": transcript({
              sessionId: "worked",
              cwd: `${WORK_ROOT}/worked`,
              gitBranch: "feat/PROJ-9-work",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
            })
          }
        })
      )
      expect(exit._tag).toBe("Success")
      const report = Schema.decodeUnknownSync(Schema.fromJsonString(AgentReport))(world.stdout.join("\n"))
      expect(report.proposals).toMatchObject([{ ticketKey: "PROJ-9", sessionSeconds: 2100 }])
      expect(report.proposals).toHaveLength(1)
      expect(report.ignored).toEqual([{ ticketKey: "PROJ-4242", day: "2026-07-01", seconds: 4200 }])
      expect(report.ignoredTickets).toEqual(["PROJ-4242"])
      expect(world.attributorRequests).toEqual([])
      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
    }))

  it.effect("removes a newly ignored ticket from retained proposals on the fresh recorded read", () => {
    const fake = makeFakeHeadless(baseOptions({
      transcripts: {
        "work/worked.jsonl": transcript({
          sessionId: "worked",
          cwd: `${WORK_ROOT}/worked`,
          gitBranch: "feat/PROJ-4242-work",
          events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
        })
      }
    }))
    return Effect.gen(function*() {
      yield* TestClock.setTime(HISTORICAL_NOW)
      const service = yield* ReconcileService
      const config = yield* ConfigService
      const period = {
        from: new Date(at(DAY.year, DAY.month, DAY.day, 0, 0)),
        to: new Date(at(DAY.year, DAY.month, DAY.day + 1, 0, 0))
      }
      const initial = yield* service.proposeFromSessions(period)
      expect(initial.proposals).toHaveLength(1)
      expect(initial.ignoredTickets).toEqual([])
      yield* config.set({ sessionIgnoredTickets: ["PROJ-9", "PROJ-4242", "PROJ-1"] })
      const refreshed = yield* service.refreshRecordedTime(period, initial)
      expect(refreshed.attributed).toEqual([])
      expect(refreshed.proposals).toEqual([])
      expect(refreshed.ignored).toEqual([{ ticketKey: "PROJ-4242", day: "2026-07-01", seconds: 2100 }])
      expect(refreshed.ignoredTickets).toEqual(["PROJ-1", "PROJ-4242", "PROJ-9"])
    }).pipe(Effect.provide(fake.layer))
  })

  // Two scans sharing one service: the second waits for the first to finish reading and checking the
  // ledger, so a window is never checked twice against the same stale read.
  it.effect("runs one ledger scan at a time in one service", () => {
    const options = baseOptions({
      transcripts: {
        "work/worked.jsonl": transcript({
          sessionId: "worked",
          cwd: `${WORK_ROOT}/worked`,
          gitBranch: "feat/PROJ-9-work",
          events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
        })
      }
    })
    const period = {
      from: new Date(at(DAY.year, DAY.month, DAY.day, 0, 0)),
      to: new Date(at(DAY.year, DAY.month, DAY.day + 1, 0, 0))
    }
    return Effect.gen(function*() {
      const initial = yield* Effect.gen(function*() {
        yield* TestClock.setTime(HISTORICAL_NOW)
        const service = yield* ReconcileService
        return yield* service.proposeFromSessions(period)
      }).pipe(Effect.provide(makeFakeHeadless(options).layer))
      expect(initial.attributed).not.toEqual([])
      const gate = yield* Deferred.make<void>()
      const gated = makeFakeHeadless({ ...options, jiraWorklogReadGate: gate })
      yield* Effect.gen(function*() {
        yield* TestClock.setTime(HISTORICAL_NOW)
        const service = yield* ReconcileService
        const settle = Effect.yieldNow.pipe(Effect.repeat({ times: 200 }))
        const first = yield* service.refreshRecordedTime(period, initial).pipe(Effect.forkChild)
        yield* settle
        const heldByFirst = gated.world.jiraWorklogReadsHeld
        expect(heldByFirst).toBeGreaterThan(0)
        const second = yield* service.refreshRecordedTime(period, initial).pipe(Effect.forkChild)
        yield* settle
        expect(gated.world.jiraWorklogReadsHeld).toBe(heldByFirst)
        yield* Deferred.succeed(gate, undefined)
        yield* Fiber.join(first)
        yield* Fiber.join(second)
        expect(gated.world.jiraWorklogReadsHeld).toBe(2 * heldByFirst)
      }).pipe(Effect.provide(gated.layer))
    })
  })

  // The Jira tally is read before attribution, outside the ledger permit, and a refresh can settle
  // the review window from it. A jcf write landing in that gap changes the ledger, so the refresh reads Jira
  // again rather than settling on a tally that misses the new worklog.
  it.effect("reads Jira again under the permit when a write landed after the pre-read", () => {
    const start = at(DAY.year, DAY.month, DAY.day, 10, 0)
    const fake = makeFakeHeadless(baseOptions({
      transcripts: {
        "work/worked.jsonl": transcript({
          sessionId: "worked",
          cwd: `${WORK_ROOT}/worked`,
          gitBranch: "feat/PROJ-9-work",
          events: steady(start, 30)
        })
      }
    }))
    const ledgerPath = `${FAKE_HOME}/.jcf/source-consumption.v1.json`
    const period = {
      from: new Date(at(DAY.year, DAY.month, DAY.day, 0, 0)),
      to: new Date(at(DAY.year, DAY.month, DAY.day + 1, 0, 0))
    }
    // Another writer in the gap: it posts a worklog and binds it in the ledger.
    const writeInGap = (client: HttpClient.HttpClient) =>
      Effect.gen(function*() {
        yield* client.execute(
          HttpClientRequest.post("https://api.atlassian.com/ex/jira/cloud-fake/rest/api/3/issue/PROJ-9/worklog").pipe(
            HttpClientRequest.bodyText(
              JSON.stringify({ started: iso(start), timeSpentSeconds: 600 }),
              "application/json"
            )
          )
        )
        const file = fake.world.writtenFiles[ledgerPath] ?? ""
        const whole = yield* Schema.decodeUnknownEffect(
          Schema.fromJsonString(Schema.Record(Schema.String, Schema.Json))
        )(
          file
        )
        const { bindings } = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(GapLedger))(file)
        fake.world.writtenFiles[ledgerPath] = JSON.stringify({
          ...whole,
          bindings: [...bindings, {
            provider: "jira",
            scope: JIRA_SCOPE,
            rowId: `2026-07-01:PROJ-9`,
            sourceStartMs: start,
            startMs: start,
            endMs: start + 600_000,
            seconds: 600,
            ticketKey: "PROJ-9",
            entryId: "wl-created-0"
          }]
        })
      }).pipe(Effect.orDie)
    return Effect.gen(function*() {
      yield* TestClock.setTime(HISTORICAL_NOW)
      const service = yield* ReconcileService
      const client = yield* HttpClient.HttpClient
      const report = yield* service.proposeFromSessions(period, {
        onProgress: (progress) => progress._tag === "ReadingRecordedTime" ? writeInGap(client) : Effect.void
      })
      expect(report.recorded.find((row) => row.ticketKey === "PROJ-9")).toMatchObject({ jiraSeconds: 600 })
    }).pipe(Effect.provide(fake.layer))
  })

  const integrationSession = transcript({
    sessionId: "s-int",
    cwd: `${WORK_ROOT}/integration`,
    gitBranch: "release-candidate",
    events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30, "finishing the PROJ-4242 rollout, also saw PROJ-9")
  })

  // The cost guarantee: a normal day where every session sits on a ticket branch spends nothing.
  it.effect("never calls the Coding Agent when every session is attributed by branch", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            "work-a/s-a.jsonl": transcript({
              sessionId: "s-a",
              cwd: `${WORK_ROOT}/a`,
              gitBranch: "feat/PROJ-1-a",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 20, "mentions PROJ-2 in passing")
            }),
            "work-b/s-b.jsonl": transcript({
              sessionId: "s-b",
              cwd: `${WORK_ROOT}/b`,
              gitBranch: "feat/PROJ-3-b",
              events: steady(at(DAY.year, DAY.month, DAY.day, 14, 0), 20)
            })
          },
          keep: [true, true]
        })
      )
      expect(world.attributorRequests).toEqual([])
      expect(world.createdClockifyEntries).toHaveLength(2)
    }))

  it.effect("consults the Coding Agent for an integration-branch session and offers its choice", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: { "work-int/s-int.jsonl": integrationSession },
          attributor: () => ({ _tag: "Chosen", ticketKey: "PROJ-4242", confidence: 0.9 }),
          keep: [true]
        })
      )
      expect(world.attributorRequests).toHaveLength(1)
      expect(world.attributorRequests[0]!.candidateKeys).toEqual(["PROJ-4242", "PROJ-9"])
      expect(output(world.prompts)).toContain("[agent 0.90]")
      expect(world.jiraWorklogs[0]!.issueKey).toBe("PROJ-4242")
    }))

  // Tool results are attribution evidence even though they are never presence: a key that only a
  // command printed (a branch list, a ticket lookup) must still reach the Coding Agent.
  it.effect("offers an Issue Key that appears only in a tool result", () =>
    Effect.gen(function*() {
      const start = at(DAY.year, DAY.month, DAY.day, 10, 0)
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            "work-dev/s-dev.jsonl": transcript({
              sessionId: "s-dev",
              cwd: `${WORK_ROOT}/dev`,
              gitBranch: "develop",
              events: [
                ...steady(start, 20, "let's continue"),
                { atMs: start + 5 * 60_000 + 15_000, kind: "tool", text: "Fetched PROJ-42: tighten the retry budget" }
              ]
            })
          },
          attributor: (request) => ({ _tag: "Chosen", ticketKey: request.candidateKeys[0]!, confidence: 0.9 }),
          keep: [true]
        })
      )
      expect(world.attributorRequests).toHaveLength(1)
      expect(world.attributorRequests[0]!.candidateKeys).toEqual(["PROJ-42"])
      expect(world.jiraWorklogs[0]!.issueKey).toBe("PROJ-42")
    }))

  /** `count` integration-branch sessions, each mentioning a distinct Issue Key. */
  const integrationSessions = (count: number) =>
    Object.fromEntries(
      Array.from({ length: count }, (_, index) => [
        `work-int-${index}/s-${index}.jsonl`,
        transcript({
          sessionId: `s-int-${index}`,
          cwd: `${WORK_ROOT}/int-${index}`,
          gitBranch: "develop",
          // 6000+ deliberately: `PROJ-111` would be stripped as a placeholder (repeated digits),
          // leaving that session with no candidates and nothing to ask about.
          events: steady(at(DAY.year, DAY.month, DAY.day, 6 + index, 0), 20, `rolling out PROJ-${6000 + index}`)
        })
      ])
    )

  // A call's cost is almost entirely fixed overhead — measured against the real CLI, one session
  // cost $0.080 and seven together cost $0.049 — so sessions go in one call, not one call each.
  it.effect("asks about several sessions in a single call", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: integrationSessions(3),
          attributor: (request) => ({ _tag: "Chosen", ticketKey: request.candidateKeys[0]!, confidence: 0.9 }),
          keep: [true, true, true]
        })
      )
      expect(world.attributorRequests).toHaveLength(3)
      expect(world.attributorBatches).toHaveLength(1)
      expect(world.attributorBatches[0]).toHaveLength(3)
      expect(world.createdClockifyEntries).toHaveLength(3)
    }))

  // Batches are bounded, so a big backlog still becomes several calls — and those overlap rather
  // than running one after another, which is what made a week's run look hung.
  it.effect("splits a large backlog into bounded, overlapping calls", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: integrationSessions(12),
          attributor: (request) => ({ _tag: "Chosen", ticketKey: request.candidateKeys[0]!, confidence: 0.9 })
        })
      )
      expect(world.attributorRequests).toHaveLength(12)
      expect(world.attributorBatches.length).toBeGreaterThan(1)
      for (const batch of world.attributorBatches) expect(batch.length).toBeLessThanOrEqual(8)
      expect(world.maxAttributorInFlight).toBeGreaterThan(1)
    }))

  // Reading transcripts then waking a Coding Agent is slow enough that silence reads as a hang.
  it.effect("says what it is waiting for, on stderr", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: { "work-int/s-int.jsonl": integrationSession },
          attributor: () => ({ _tag: "Chosen", ticketKey: "PROJ-4242", confidence: 0.9 }),
          keep: [true]
        })
      )
      const progress = output(world.stderr)
      expect(progress).toContain("Read 1 in-scope session(s).")
      expect(progress).toContain("Asking claude about 1 session(s)")
      // A line per completed call, naming where it ran and what it decided — a start-and-finish
      // pair would leave the slow middle silent, which is what got reported as a hang.
      expect(progress).toContain("1/1")
      expect(progress).toContain("release-candidate @ work/integration")
      expect(progress).toContain("PROJ-4242 (0.90)")
      expect(progress).toContain("1 placed, 0 declined")
      // Progress is never part of the report body, so piping stays clean.
      expect(output(world.stdout)).not.toContain("Asking claude")
    }))

  // Attribution is the expensive, guessy half; a branch-attributed day must not pay for it. Writing
  // still costs one call for the notes, which is the whole of what a day of ticket-branch work spends.
  it.effect("attributes a branch-attributed day for free, and says nothing about attributing", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            "work-repo/s1.jsonl": transcript({
              sessionId: "s1",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-5662-otel",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
            })
          },
          keep: [true]
        })
      )
      expect(world.attributorRequests).toEqual([])
      expect(output(world.stderr)).not.toContain("Asking claude")
      // One call, and only because a row was written.
      expect(world.describeBatches).toHaveLength(1)
    }))

  it.effect("reports every session in a batch individually, with what was decided", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: integrationSessions(3),
          // Placed and declined within one call — both outcomes the progress line has to render.
          attributor: (request) => {
            const key = request.candidateKeys[0]
            return key === "PROJ-6002" ? { _tag: "None" } : { _tag: "Chosen", ticketKey: key!, confidence: 0.8 }
          },
          keep: [true, true]
        })
      )
      const progress = output(world.stderr)
      expect(progress).toContain("batched into 1 call(s)")
      expect(progress).toContain("1/3")
      expect(progress).toContain("3/3")
      expect(progress).toContain("PROJ-6000 (0.80)")
      expect(progress).toContain("none of the candidates")
      expect(progress).toContain("2 placed, 1 declined")
    }))

  // The cost of batching, stated plainly: one timeout loses every session in that call, not one.
  // It is why batches are bounded rather than sending the whole backlog in one go.
  it.effect("loses every session in a failed call, and says so for each", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({ transcripts: integrationSessions(3), attributor: () => "fail" })
      )
      const progress = output(world.stderr)
      expect(progress).toContain("0 placed, 0 declined, 3 unavailable.")
      expect(progress).toContain("unavailable — ")
      expect(output(world.stdout)).toContain("(unattributed)")
      expect(output(world.stdout)).not.toContain("already hold everything")
    }))

  it.effect("reports a below-floor choice without offering it", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: { "work-int/s-int.jsonl": integrationSession },
          attributor: () => ({ _tag: "Chosen", ticketKey: "PROJ-4242", confidence: 0.3 }),
          keep: [true]
        })
      )
      const printed = output(world.stdout)
      expect(printed).toContain("below the floor")
      // Withheld time is not recorded time: the run must not claim both sides hold everything.
      expect(printed).not.toContain("already hold everything")
      expect(printed).toContain("Nothing written — the rows above still need you")
      expect(world.createdClockifyEntries).toEqual([])
    }))

  // A release-notes session references many tickets and works on none; "none of these" must be a
  // usable answer, not a forced choice.
  it.effect("reports a 'none of these' answer as unattributed hours", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          transcripts: { "work-int/s-int.jsonl": integrationSession },
          attributor: () => ({ _tag: "None" }),
          keep: []
        })
      )
      expect(output(world.stdout)).toContain("(unattributed)")
      expect(world.createdClockifyEntries).toEqual([])
    }))

  it.effect("degrades to deterministic proposals when the Coding Agent is unavailable", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(
        agent(),
        baseOptions({
          transcripts: {
            "work-int/s-int.jsonl": integrationSession,
            "work-branchy/s-branch.jsonl": transcript({
              sessionId: "s-branch",
              cwd: `${WORK_ROOT}/repo`,
              gitBranch: "feat/PROJ-1-a",
              events: steady(at(DAY.year, DAY.month, DAY.day, 14, 0), 20)
            })
          },
          attributor: () => "fail",
          keep: [true]
        })
      )
      expect(exit._tag).toBe("Success")
      const printed = output(world.stdout)
      expect(printed).toContain("(unattributed)")
      expect(printed).toContain("unavailable")
      // The branch-attributed row still went through.
      expect(world.createdClockifyEntries).toHaveLength(1)
      expect(world.createdClockifyEntries[0]!.description).toContain("PROJ-1")
    }))

  it.effect("uses a Standing Attribution for recurring work with no ticket branch", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(),
        baseOptions({
          config: { sessionRoots: [WORK_ROOT], sessionTicketMap: { [`${WORK_ROOT}/docs`]: "DOCS-1" } },
          transcripts: {
            "work-docs/s-docs.jsonl": transcript({
              sessionId: "s-docs",
              cwd: `${WORK_ROOT}/docs/releases`,
              gitBranch: "master",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 20)
            })
          },
          keep: [true]
        })
      )
      expect(output(world.prompts)).toContain("[standing]")
      expect(world.jiraWorklogs[0]!.issueKey).toBe("DOCS-1")
      // A Standing Attribution is deterministic, so it costs no Coding Agent call either.
      expect(world.attributorRequests).toEqual([])
    }))
})

// ---------------------------------------------------------------------------
// Direction mode: "in sync" must not mean "the other side is short"
// ---------------------------------------------------------------------------

describe("jcf sync reconcile <direction>", () => {
  const directions: ReadonlyArray<ReconcileDirection> = ["clockify-to-jira", "jira-to-clockify"]
  const ledgerPath = `${FAKE_HOME}/.jcf/source-consumption.v1.json`
  const clockifyScope = JSON.stringify([
    "clockify-v3",
    "https://api.clockify.me/api",
    FAKE_WORKSPACE_ID,
    FAKE_USER_ID
  ])
  const jiraScope = JSON.stringify(["cloud-fake", FAKE_ACCOUNT_ID])
  const ledgerWith = (bindings: ReadonlyArray<SourceBinding>) => ({
    [ledgerPath]: JSON.stringify({
      version: 6,
      reviewedWindows: [
        { provider: "clockify", scope: clockifyScope, fromMs: 0, toMs: 4_102_444_800_000 },
        { provider: "jira", scope: jiraScope, fromMs: 0, toMs: 4_102_444_800_000 }
      ],
      pending: [],
      bindings,
      observedUnbound: [],
      replacementIntents: []
    })
  })
  const LedgerIdentityEvidence = Schema.Struct({
    provider: Schema.Literals(["clockify", "jira"]),
    scope: Schema.String,
    rowId: Schema.String,
    sourceStartMs: Schema.Number,
    startMs: Schema.Number,
    endMs: Schema.Number,
    seconds: Schema.Number,
    ticketKey: Schema.String
  })
  const LedgerBindingEvidence = LedgerIdentityEvidence.pipe(Schema.fieldsAssign({
    entryId: Schema.String,
    jiraCreatedAtMs: Schema.optionalKey(Schema.Number)
  }))
  const decodeLedgerEvidence = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
    version: Schema.Literal(6),
    reviewedWindows: Schema.Array(Schema.Unknown),
    pending: Schema.Array(LedgerIdentityEvidence),
    bindings: Schema.Array(LedgerBindingEvidence),
    observedUnbound: Schema.Array(Schema.Unknown)
  })))

  // A POST Jira read and refused wrote nothing; holding its intent would block every later read on a
  // review nobody can resolve. A 5xx stays held, because that write may have landed.
  it.effect.each([
    { name: "releases the intent when Jira refuses the POST", refused: true, pending: 0 },
    { name: "holds the intent when the POST fails ambiguously", refused: false, pending: 1 }
  ])("$name", ({ pending, refused }) =>
    Effect.gen(function*() {
      const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
      const rowId = "2026-07-01:POST-REFUSED"
      const sourceId = "clockify-post-refused-source"
      const source = {
        id: sourceId,
        description: `[PROJ-9] source\n${SourceConsumption.marker(rowId, startMs)}`,
        start: iso(startMs),
        end: iso(startMs + 3_600_000)
      }
      const fake = makeFakeHeadless(baseOptions({
        clockifyEntries: [source],
        jiraWorklogs: {},
        ...(refused ? { jiraPostsRefused: true } : { jiraPostsFail: true }),
        keep: [true],
        writtenFiles: ledgerWith([{
          provider: "clockify",
          scope: clockifyScope,
          entryId: sourceId,
          rowId,
          sourceStartMs: startMs,
          startMs,
          endMs: startMs + 3_600_000,
          seconds: 3600,
          ticketKey: "PROJ-9"
        }])
      }))
      yield* TestClock.setTime(HISTORICAL_NOW)
      yield* Command.runWith(root, { version: "0.0.0-test" })([
        "sync",
        "reconcile",
        "clockify-to-jira",
        ...SINCE
      ]).pipe(Effect.exit, Effect.provide(fake.layer))

      expect(fake.world.jiraWorklogs).toEqual([])
      expect(decodeLedgerEvidence(fake.world.writtenFiles[ledgerPath] ?? "").pending).toHaveLength(pending)
    }))

  it.effect("checkpoints an exact Jira POST readback and retains it across a fresh CLI process", () =>
    Effect.gen(function*() {
      const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
      const rowId = "2026-07-01:POST-CHECKPOINT"
      const sourceId = "clockify-post-checkpoint-source"
      const marker = SourceConsumption.marker(rowId, startMs)
      const source = {
        id: sourceId,
        description: `[PROJ-9] source\n${marker}`,
        start: iso(startMs),
        end: iso(startMs + 3_600_000)
      }
      const stored = ledgerWith([{
        provider: "clockify",
        scope: clockifyScope,
        entryId: sourceId,
        rowId,
        sourceStartMs: startMs,
        startMs,
        endMs: startMs + 3_600_000,
        seconds: 3600,
        ticketKey: "PROJ-9"
      }])
      const fake = makeFakeHeadless(baseOptions({
        clockifyEntries: [source],
        jiraWorklogs: {},
        jiraPostedWorklog: { id: "12345", created: iso(startMs + 1_000), accountId: FAKE_ACCOUNT_ID },
        keep: [true],
        writtenFiles: stored
      }))
      yield* TestClock.setTime(HISTORICAL_NOW)
      const command = Command.runWith(root, { version: "0.0.0-test" })([
        "sync",
        "reconcile",
        "clockify-to-jira",
        ...SINCE
      ]).pipe(Effect.exit)
      yield* command.pipe(Effect.provide(fake.layer))

      expect(fake.world.jiraWorklogs).toHaveLength(1)
      const persisted = fake.world.writtenFiles[ledgerPath] ?? ""
      const ledger = decodeLedgerEvidence(persisted)
      const sourceBinding: SourceBinding = {
        provider: "clockify",
        scope: clockifyScope,
        entryId: sourceId,
        rowId,
        sourceStartMs: startMs,
        startMs,
        endMs: startMs + 3_600_000,
        seconds: 3600,
        ticketKey: "PROJ-9"
      }
      const targetBinding: SourceBinding = {
        ...sourceBinding,
        provider: "jira",
        scope: jiraScope,
        entryId: "12345",
        jiraCreatedAtMs: startMs + 1_000
      }
      expect(ledger.pending).toEqual([])
      expect(ledger.bindings).toEqual([sourceBinding, targetBinding])
      const wrongScopePersisted = JSON.stringify({
        ...ledger,
        bindings: ledger.bindings.map((binding) =>
          binding.provider === "jira"
            ? { ...binding, scope: JSON.stringify(["cloud-other", FAKE_ACCOUNT_ID]) }
            : binding
        )
      })
      const wrongScopeLedger = decodeLedgerEvidence(wrongScopePersisted)
      expect(() => expect(wrongScopeLedger.bindings).toEqual([sourceBinding, targetBinding])).toThrow()

      const restarted = makeFakeHeadless(baseOptions({
        clockifyEntries: [source],
        jiraWorklogs: {
          "PROJ-9": [{
            id: "12345",
            author: { accountId: FAKE_ACCOUNT_ID },
            created: iso(startMs + 1_000),
            started: iso(startMs),
            timeSpentSeconds: 3600
          }]
        },
        keep: [true],
        writtenFiles: fake.world.writtenFiles
      }))
      yield* command.pipe(Effect.provide(restarted.layer))
      expect(restarted.world.jiraWorklogs).toEqual([])
      expect(restarted.world.writtenFiles[ledgerPath]).toBe(fake.world.writtenFiles[ledgerPath])
      const afterRestart = decodeLedgerEvidence(restarted.world.writtenFiles[ledgerPath] ?? "")
      expect(afterRestart.pending).toEqual([])
      expect(afterRestart.bindings).toEqual([sourceBinding, targetBinding])
    }))

  const unprovedReadbacks: ReadonlyArray<readonly [string, FakeHeadlessOptions]> = [
    ["unavailable exact read", { jiraExactWorklogReadFault: "permission-404" }],
    ["wrong exact ID", { jiraExactWorklogReturnedId: "54321" }],
    ["wrong account", {
      jiraPostedWorklog: { id: "12345", accountId: "acct-other", created: iso(at(2026, 7, 1, 12, 0) + 1_000) }
    }],
    ["moved start", { jiraExactWorklogPatch: { started: iso(at(2026, 7, 1, 12, 1)) } }],
    ["changed duration", { jiraExactWorklogPatch: { timeSpentSeconds: 3540 } }],
    ["changed comment", {
      jiraExactWorklogPatch: {
        comment: {
          type: "doc",
          version: 1,
          content: [{ type: "paragraph", content: [{ type: "text", text: "someone else's note" }] }]
        }
      }
    }]
  ]
  for (const [label, readback] of unprovedReadbacks) {
    it.effect(`binds no Jira entry and holds its write intent after ${label}`, () =>
      Effect.gen(function*() {
        const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
        const rowId = "2026-07-01:POST-READBACK-HOLD"
        const sourceId = "clockify-readback-hold-source"
        const sourceBinding: SourceBinding = {
          provider: "clockify",
          scope: clockifyScope,
          entryId: sourceId,
          rowId,
          sourceStartMs: startMs,
          startMs,
          endMs: startMs + 3_600_000,
          seconds: 3600,
          ticketKey: "PROJ-9"
        }
        const fake = makeFakeHeadless(baseOptions({
          clockifyEntries: [{
            id: sourceId,
            description: `[PROJ-9] source\n${SourceConsumption.marker(rowId, startMs)}`,
            start: iso(startMs),
            end: iso(startMs + 3_600_000)
          }],
          jiraWorklogs: {},
          jiraPostedWorklog: { id: "12345", accountId: FAKE_ACCOUNT_ID, created: iso(startMs + 1_000) },
          ...readback,
          keep: [true, true],
          writtenFiles: ledgerWith([sourceBinding])
        }))
        yield* TestClock.setTime(HISTORICAL_NOW)
        const command = Command.runWith(root, { version: "0.0.0-test" })([
          "sync",
          "reconcile",
          "clockify-to-jira",
          ...SINCE
        ]).pipe(Effect.exit)
        yield* command.pipe(Effect.provide(fake.layer))
        expect(fake.world.jiraWorklogs).toHaveLength(1)
        const ledger = decodeLedgerEvidence(fake.world.writtenFiles[ledgerPath] ?? "")
        expect(ledger.bindings).toEqual([sourceBinding])
        expect(ledger.pending).toHaveLength(1)

        // The held intent refuses a second POST of the same source.
        yield* command.pipe(Effect.provide(fake.layer))
        expect(fake.world.jiraWorklogs).toHaveLength(1)
        expect(decodeLedgerEvidence(fake.world.writtenFiles[ledgerPath] ?? "").bindings).toEqual([sourceBinding])
      }))
  }

  // A Clockify entry is bound only once it reads back as this write; otherwise its intent stays held.
  it.effect.each([
    { name: "binds a Clockify entry that reads back exactly", patch: undefined, bound: true },
    {
      name: "holds a Clockify entry whose description changed",
      patch: { description: "[PROJ-9] other" },
      bound: false
    },
    { name: "holds a Clockify entry read back for another user", patch: { userId: "user-other" }, bound: false }
  ])("$name", ({ bound, patch }) =>
    Effect.gen(function*() {
      const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
      const rowId = "2026-07-01:CLOCKIFY-READBACK"
      const sourceBinding: SourceBinding = {
        provider: "jira",
        scope: jiraScope,
        entryId: "jira-readback-source",
        rowId,
        sourceStartMs: startMs,
        startMs,
        endMs: startMs + 3_600_000,
        seconds: 3600,
        ticketKey: "PROJ-9"
      }
      const fake = makeFakeHeadless(baseOptions({
        clockifyEntries: [],
        jiraWorklogs: {
          "PROJ-9": [{
            id: "jira-readback-source",
            comment: `source\n${SourceConsumption.marker(rowId, startMs)}`,
            started: iso(startMs),
            timeSpentSeconds: 3600
          }]
        },
        clockifyExactEntryPatch: patch,
        keep: [true, true],
        writtenFiles: ledgerWith([sourceBinding])
      }))
      yield* TestClock.setTime(HISTORICAL_NOW)
      const command = Command.runWith(root, { version: "0.0.0-test" })([
        "sync",
        "reconcile",
        "jira-to-clockify",
        ...SINCE
      ]).pipe(Effect.exit)
      yield* command.pipe(Effect.provide(fake.layer))
      expect(fake.world.createdClockifyEntries).toHaveLength(1)
      const ledger = decodeLedgerEvidence(fake.world.writtenFiles[ledgerPath] ?? "")
      expect(ledger.bindings).toEqual(
        bound
          ? [sourceBinding, { ...sourceBinding, provider: "clockify", scope: clockifyScope, entryId: "created-0" }]
          : [sourceBinding]
      )
      expect(ledger.pending).toHaveLength(bound ? 0 : 1)

      // Neither outcome writes the same source twice.
      yield* command.pipe(Effect.provide(fake.layer))
      expect(fake.world.createdClockifyEntries).toHaveLength(1)
    }))

  const readbackCases: ReadonlyArray<readonly [string, FakeHeadlessOptions]> = [
    ["missing creation time", { jiraPostedWorklog: { id: "12345", accountId: FAKE_ACCOUNT_ID } }],
    ["invalid creation time", { jiraPostedWorklog: { id: "12345", accountId: FAKE_ACCOUNT_ID, created: "not-a-date" } }]
  ]
  for (const [label, readback] of readbackCases) {
    it.effect(`keeps a confirmed Jira binding without a checkpoint after ${label}`, () =>
      Effect.gen(function*() {
        const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
        const rowId = "2026-07-01:POST-READBACK-HOLD"
        const sourceId = "clockify-readback-hold-source"
        const source = {
          id: sourceId,
          description: `[PROJ-9] source\n${SourceConsumption.marker(rowId, startMs)}`,
          start: iso(startMs),
          end: iso(startMs + 3_600_000)
        }
        const posted = readback.jiraPostedWorklog ?? {
          id: "12345",
          accountId: FAKE_ACCOUNT_ID,
          created: iso(startMs + 1_000)
        }
        const fake = makeFakeHeadless(baseOptions({
          clockifyEntries: [source],
          jiraWorklogs: {},
          jiraPostedWorklog: posted,
          ...readback,
          keep: [true],
          writtenFiles: ledgerWith([{
            provider: "clockify",
            scope: clockifyScope,
            entryId: sourceId,
            rowId,
            sourceStartMs: startMs,
            startMs,
            endMs: startMs + 3_600_000,
            seconds: 3600,
            ticketKey: "PROJ-9"
          }])
        }))
        yield* TestClock.setTime(HISTORICAL_NOW)
        const command = Command.runWith(root, { version: "0.0.0-test" })([
          "sync",
          "reconcile",
          "clockify-to-jira",
          ...SINCE
        ]).pipe(Effect.exit)
        yield* command.pipe(Effect.provide(fake.layer))
        expect(fake.world.jiraWorklogs).toHaveLength(1)
        const persisted = fake.world.writtenFiles[ledgerPath] ?? ""
        const ledger = decodeLedgerEvidence(persisted)
        const sourceBinding: SourceBinding = {
          provider: "clockify",
          scope: clockifyScope,
          entryId: sourceId,
          rowId,
          sourceStartMs: startMs,
          startMs,
          endMs: startMs + 3_600_000,
          seconds: 3600,
          ticketKey: "PROJ-9"
        }
        const targetBinding: SourceBinding = {
          ...sourceBinding,
          provider: "jira",
          scope: jiraScope,
          entryId: "12345"
        }
        expect(ledger.pending).toEqual([])
        expect(ledger.bindings).toEqual([sourceBinding, targetBinding])

        const restarted = makeFakeHeadless(baseOptions({
          clockifyEntries: [source],
          jiraWorklogs: {
            "PROJ-9": [{
              id: "12345",
              author: { accountId: posted.accountId },
              ...(posted.created !== undefined && { created: posted.created }),
              started: iso(startMs),
              timeSpentSeconds: 3600
            }]
          },
          keep: [true],
          writtenFiles: fake.world.writtenFiles
        }))
        yield* command.pipe(Effect.provide(restarted.layer))
        expect(restarted.world.jiraWorklogs).toEqual([])
        const afterRestart = decodeLedgerEvidence(restarted.world.writtenFiles[ledgerPath] ?? "")
        expect(afterRestart.pending).toEqual([])
        expect(afterRestart.bindings).toEqual([sourceBinding, targetBinding])
      }))
  }

  it.effect("retains the exact pending intent when Jira POST succeeds but binding persistence fails", () =>
    Effect.gen(function*() {
      const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
      const rowId = "2026-07-01:POST-BIND-FAILURE"
      const sourceId = "clockify-bind-failure-source"
      const source = {
        id: sourceId,
        description: `[PROJ-9] source\n${SourceConsumption.marker(rowId, startMs)}`,
        start: iso(startMs),
        end: iso(startMs + 3_600_000)
      }
      const unwritable: Array<string> = []
      const fake = makeFakeHeadless(baseOptions({
        clockifyEntries: [source],
        jiraWorklogs: {},
        jiraPostedWorklog: { id: "12345", accountId: FAKE_ACCOUNT_ID, created: iso(startMs + 1_000) },
        keep: [true],
        unwritablePaths: unwritable,
        afterFileWrite: (filePath) =>
          Effect.sync(() => {
            if (filePath === `${ledgerPath}.tmp` && fake.world.jiraWorklogs.length > 0) {
              unwritable.push(ledgerPath)
            }
          }),
        writtenFiles: ledgerWith([{
          provider: "clockify",
          scope: clockifyScope,
          entryId: sourceId,
          rowId,
          sourceStartMs: startMs,
          startMs,
          endMs: startMs + 3_600_000,
          seconds: 3600,
          ticketKey: "PROJ-9"
        }])
      }))
      yield* TestClock.setTime(HISTORICAL_NOW)
      const command = Command.runWith(root, { version: "0.0.0-test" })([
        "sync",
        "reconcile",
        "clockify-to-jira",
        ...SINCE
      ]).pipe(Effect.exit)
      yield* command.pipe(Effect.provide(fake.layer))
      expect(fake.world.jiraWorklogs).toHaveLength(1)
      const ledger = decodeLedgerEvidence(fake.world.writtenFiles[ledgerPath] ?? "")
      const pending = {
        provider: "jira",
        scope: jiraScope,
        rowId,
        sourceStartMs: startMs,
        startMs,
        endMs: startMs + 3_600_000,
        seconds: 3600,
        ticketKey: "PROJ-9"
      }
      const sourceBinding: SourceBinding = {
        ...pending,
        provider: "clockify",
        scope: clockifyScope,
        entryId: sourceId
      }
      expect(ledger.pending).toEqual([pending])
      expect(ledger.bindings).toEqual([sourceBinding])

      const restarted = makeFakeHeadless(baseOptions({
        clockifyEntries: [source],
        jiraWorklogs: {
          "PROJ-9": [{
            id: "12345",
            author: { accountId: FAKE_ACCOUNT_ID },
            created: iso(startMs + 1_000),
            started: iso(startMs),
            timeSpentSeconds: 3600
          }]
        },
        keep: [true],
        writtenFiles: fake.world.writtenFiles
      }))
      yield* command.pipe(Effect.provide(restarted.layer))
      expect(restarted.world.jiraWorklogs).toEqual([])
      expect(restarted.world.writtenFiles[ledgerPath]).toBe(fake.world.writtenFiles[ledgerPath])
      const afterRestart = decodeLedgerEvidence(restarted.world.writtenFiles[ledgerPath] ?? "")
      expect(afterRestart.pending).toEqual([pending])
      expect(afterRestart.bindings).toEqual([sourceBinding])
    }))

  for (const direction of directions) {
    if (direction === "clockify-to-jira") {
      it.effect("probes a checkpointed Jira deletion without treating its 404 as release", () =>
        Effect.gen(function*() {
          const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
          const rowId = "2026-07-01:CHECKPOINTED"
          const sourceId = "clockify-source-checkpointed"
          const marker = SourceConsumption.marker(rowId, startMs)
          const stored = ledgerWith([
            {
              provider: "clockify",
              scope: clockifyScope,
              entryId: sourceId,
              rowId,
              sourceStartMs: startMs,
              startMs,
              endMs: startMs + 3_600_000,
              seconds: 3600,
              ticketKey: "PROJ-9"
            },
            {
              provider: "jira",
              scope: jiraScope,
              entryId: "12345",
              rowId,
              sourceStartMs: startMs,
              startMs,
              endMs: startMs + 3_600_000,
              seconds: 3600,
              ticketKey: "PROJ-9",
              jiraCreatedAtMs: startMs
            }
          ])
          const fake = makeFakeHeadless(baseOptions({
            clockifyEntries: [{
              id: sourceId,
              description: `[PROJ-9] source\n${marker}`,
              start: iso(startMs),
              end: iso(startMs + 3_600_000)
            }],
            jiraWorklogs: {},
            keep: [true],
            writtenFiles: stored
          }))
          yield* TestClock.setTime(HISTORICAL_NOW)
          let feedReads = 0
          yield* Effect.scoped(Effect.gen(function*() {
            const context = yield* Layer.build(fake.layer)
            const underlying = Context.get(context, HttpClient.HttpClient)
            const client = HttpClient.make((request) => {
              if (!request.url.includes("/worklog/deleted")) return underlying.execute(request)
              feedReads++
              return Effect.succeed(HttpClientResponse.fromWeb(
                request,
                new Response(
                  JSON.stringify({
                    since: startMs,
                    until: startMs + 10_000,
                    lastPage: true,
                    values: [{ worklogId: 12345, updatedTime: startMs + 10_000 }]
                  }),
                  { status: 200, headers: { "content-type": "application/json" } }
                )
              ))
            })
            const withClient = Context.add(context, HttpClient.HttpClient, client)
            const rebuilt = yield* Layer.build(
              reconcileServiceLayer.pipe(Layer.provide(Layer.succeedContext(withClient)))
            )
            const services = Context.add(withClient, ReconcileService, Context.get(rebuilt, ReconcileService))
            yield* Command.runWith(root, { version: "0.0.0-test" })([
              "sync",
              "reconcile",
              direction,
              ...SINCE
            ]).pipe(Effect.exit, Effect.provide(Layer.succeedContext(services)))
          }))
          expect(feedReads).toBeGreaterThan(0)
          expect(fake.world.jiraWorklogs).toEqual([])
          expect(fake.world.createdClockifyEntries).toEqual([])
          expect(fake.world.writtenFiles[ledgerPath]).toBe(stored[ledgerPath])
          expect(output(fake.world.stdout)).toContain("Could not verify the current jira bound entry")
        }))
    }
    it.effect(`uses one ledger-verified source binding once in ${direction}`, () =>
      Effect.gen(function*() {
        const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
        const rowId = "2026-07-01:PROJ-ORIGINAL"
        const sourceProvider = direction === "clockify-to-jira" ? "clockify" : "jira"
        const sourceEntryId = `${sourceProvider}-source-entry`
        const sourceMarker = SourceConsumption.marker(rowId, startMs)
        const fake = makeFakeHeadless(baseOptions({
          clockifyEntries: sourceProvider === "clockify"
            ? [{
              id: sourceEntryId,
              description: `[PROJ-9] corrected\n${sourceMarker}`,
              start: iso(startMs),
              end: iso(startMs + 3_600_000)
            }]
            : [],
          jiraWorklogs: sourceProvider === "jira"
            ? {
              "PROJ-9": [{
                id: sourceEntryId,
                comment: `corrected\n${sourceMarker}`,
                started: iso(startMs),
                timeSpentSeconds: 3600
              }]
            }
            : {},
          keep: [true, true],
          writtenFiles: ledgerWith([{
            provider: sourceProvider,
            scope: sourceProvider === "clockify" ? clockifyScope : jiraScope,
            entryId: sourceEntryId,
            rowId,
            sourceStartMs: startMs,
            startMs,
            endMs: startMs + 3_600_000,
            seconds: 3600,
            ticketKey: "PROJ-9"
          }])
        }))
        const runDirection = Command.runWith(root, { version: "0.0.0-test" })([
          "sync",
          "reconcile",
          direction,
          ...SINCE
        ]).pipe(Effect.exit)
        yield* TestClock.setTime(HISTORICAL_NOW)
        yield* runDirection.pipe(Effect.provide(fake.layer))
        yield* runDirection.pipe(Effect.provide(fake.layer))

        expect(fake.world.createdClockifyEntries).toHaveLength(sourceProvider === "jira" ? 1 : 0)
        expect(fake.world.jiraWorklogs).toHaveLength(sourceProvider === "clockify" ? 1 : 0)
        expect(fake.world.writtenFiles[ledgerPath]?.match(new RegExp(`"rowId":"${rowId}"`, "gu"))).toHaveLength(2)
      }))

    it.effect(`keeps consumed target time after the source is retargeted in ${direction}`, () =>
      Effect.gen(function*() {
        const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
        const rowId = "2026-07-01:PROJ-ORIGINAL"
        const sourceIsClockify = direction === "clockify-to-jira"
        const sourceProvider = sourceIsClockify ? "clockify" : "jira"
        const targetProvider = sourceIsClockify ? "jira" : "clockify"
        const sourceId = `${sourceProvider}-retargeted-source`
        const targetId = `${targetProvider}-original-target`
        const sourceMarker = SourceConsumption.marker(rowId, startMs)
        const ledger = ledgerWith([
          {
            provider: sourceProvider,
            scope: sourceIsClockify ? clockifyScope : jiraScope,
            entryId: sourceId,
            rowId,
            sourceStartMs: startMs,
            startMs,
            endMs: startMs + 3_600_000,
            seconds: 3600,
            ticketKey: "PROJ-9"
          },
          {
            provider: targetProvider,
            scope: sourceIsClockify ? jiraScope : clockifyScope,
            entryId: targetId,
            rowId,
            sourceStartMs: startMs,
            startMs,
            endMs: startMs + 3_600_000,
            seconds: 3600,
            ticketKey: "PROJ-8"
          }
        ])
        const { world } = yield* run(
          ["sync", "reconcile", direction, ...SINCE],
          baseOptions({
            clockifyEntries: sourceIsClockify
              ? [{
                id: sourceId,
                description: `[PROJ-9] retargeted\n${sourceMarker}`,
                start: iso(startMs),
                end: iso(startMs + 3_600_000)
              }]
              : [{
                id: targetId,
                description: "[PROJ-8] original target",
                start: iso(startMs),
                end: iso(startMs + 3_600_000)
              }],
            jiraWorklogs: sourceIsClockify
              ? {
                "PROJ-8": [{ id: targetId, started: iso(startMs), timeSpentSeconds: 3600 }]
              }
              : {
                "PROJ-9": [{
                  id: sourceId,
                  comment: `retargeted\n${sourceMarker}`,
                  started: iso(startMs),
                  timeSpentSeconds: 3600
                }]
              },
            keep: [true],
            writtenFiles: ledger
          })
        )

        expect(world.createdClockifyEntries).toEqual([])
        expect(world.jiraWorklogs).toEqual([])
        expect(world.writtenFiles[ledgerPath]).toBe(ledger[ledgerPath])
      }))

    for (
      const fault of ["permission-404", "disabled-404", "null-404", "empty-404"] satisfies ReadonlyArray<
        NonNullable<FakeHeadlessOptions["jiraExactWorklogReadFault"]>
      >
    ) {
      if (direction !== "clockify-to-jira") continue
      it.effect(`holds bound Jira time after an ambiguous ${fault} exact read`, () =>
        Effect.gen(function*() {
          const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
          const rowId = "2026-07-01:PERMISSION-404"
          const sourceId = "clockify-visible-source"
          const targetId = "jira-hidden-target"
          const marker = SourceConsumption.marker(rowId, startMs)
          const ledger = ledgerWith([
            {
              provider: "clockify",
              scope: clockifyScope,
              entryId: sourceId,
              rowId,
              sourceStartMs: startMs,
              startMs,
              endMs: startMs + 3_600_000,
              seconds: 3600,
              ticketKey: "PROJ-9"
            },
            {
              provider: "jira",
              scope: jiraScope,
              entryId: targetId,
              rowId,
              sourceStartMs: startMs,
              startMs,
              endMs: startMs + 3_600_000,
              seconds: 3600,
              ticketKey: "PROJ-8"
            }
          ])
          const fake = makeFakeHeadless(baseOptions({
            clockifyEntries: [{
              id: sourceId,
              description: `[PROJ-9] retargeted\n${marker}`,
              start: iso(startMs),
              end: iso(startMs + 3_600_000)
            }],
            jiraWorklogs: {
              "PROJ-8": [{ id: targetId, started: iso(startMs), timeSpentSeconds: 3600 }]
            },
            jiraSearchHiddenIssues: ["PROJ-8"],
            jiraExactWorklogReadFault: fault,
            keep: [true],
            writtenFiles: ledger
          }))

          yield* TestClock.setTime(HISTORICAL_NOW)
          yield* Command.runWith(root, { version: "0.0.0-test" })([
            "sync",
            "reconcile",
            direction,
            ...SINCE
          ]).pipe(Effect.exit, Effect.provide(fake.layer))

          expect(fake.world.createdClockifyEntries).toEqual([])
          expect(fake.world.jiraWorklogs).toEqual([])
          expect(fake.world.writtenFiles[ledgerPath]).toBe(ledger[ledgerPath])
          expect(output(fake.world.stdout)).toContain("Could not verify the current jira bound entry")
        }))
    }

    it.effect(`writes only the verified remainder after a partial retarget in ${direction}`, () =>
      Effect.gen(function*() {
        const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
        const rowId = "2026-07-01:PARTIAL-SOURCE"
        const sourceIsClockify = direction === "clockify-to-jira"
        const sourceProvider = sourceIsClockify ? "clockify" : "jira"
        const targetProvider = sourceIsClockify ? "jira" : "clockify"
        const sourceId = `${sourceProvider}-partial-source`
        const targetId = `${targetProvider}-partial-target`
        const marker = SourceConsumption.marker(rowId, startMs)
        const { world } = yield* run(
          ["sync", "reconcile", direction, ...SINCE],
          baseOptions({
            clockifyEntries: sourceIsClockify
              ? [{
                id: sourceId,
                description: `[PROJ-9] retargeted\n${marker}`,
                start: iso(startMs),
                end: iso(startMs + 3_600_000)
              }]
              : [{
                id: targetId,
                description: "[PROJ-8] partial target",
                start: iso(startMs),
                end: iso(startMs + 1_800_000)
              }],
            jiraWorklogs: sourceIsClockify
              ? { "PROJ-8": [{ id: targetId, started: iso(startMs), timeSpentSeconds: 1800 }] }
              : {
                "PROJ-9": [{
                  id: sourceId,
                  comment: `retargeted\n${marker}`,
                  started: iso(startMs),
                  timeSpentSeconds: 3600
                }]
              },
            keep: [true],
            writtenFiles: ledgerWith([
              {
                provider: sourceProvider,
                scope: sourceIsClockify ? clockifyScope : jiraScope,
                entryId: sourceId,
                rowId,
                sourceStartMs: startMs,
                startMs,
                endMs: startMs + 3_600_000,
                seconds: 3600,
                ticketKey: "PROJ-9"
              },
              {
                provider: targetProvider,
                scope: sourceIsClockify ? jiraScope : clockifyScope,
                entryId: targetId,
                rowId,
                sourceStartMs: startMs,
                startMs,
                endMs: startMs + 1_800_000,
                seconds: 1800,
                ticketKey: "PROJ-8"
              }
            ])
          })
        )

        if (sourceIsClockify) {
          expect(world.jiraWorklogs).toMatchObject([{ timeSpentSeconds: 1800 }])
        } else {
          expect(world.createdClockifyEntries).toHaveLength(1)
          expect(
            new Date(world.createdClockifyEntries[0]!.end ?? 0).getTime() -
              new Date(world.createdClockifyEntries[0]!.start).getTime()
          ).toBe(1_800_000)
        }
      }))

    it.effect(`uses the live target duration after a bound ${direction} entry is shortened`, () =>
      Effect.gen(function*() {
        const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
        const rowId = "2026-07-01:SHORTENED-TARGET"
        const sourceIsClockify = direction === "clockify-to-jira"
        const sourceProvider = sourceIsClockify ? "clockify" : "jira"
        const targetProvider = sourceIsClockify ? "jira" : "clockify"
        const sourceId = `${sourceProvider}-shortened-source`
        const targetId = `${targetProvider}-shortened-target`
        const marker = SourceConsumption.marker(rowId, startMs)
        const { world } = yield* run(
          ["sync", "reconcile", direction, ...SINCE],
          baseOptions({
            clockifyEntries: sourceIsClockify
              ? [{
                id: sourceId,
                description: `[PROJ-9] source\n${marker}`,
                start: iso(startMs),
                end: iso(startMs + 3_600_000)
              }]
              : [{
                id: targetId,
                description: "[PROJ-9] shortened target",
                start: iso(startMs),
                end: iso(startMs + 1_800_000)
              }],
            jiraWorklogs: sourceIsClockify
              ? { "PROJ-9": [{ id: targetId, started: iso(startMs), timeSpentSeconds: 1800 }] }
              : {
                "PROJ-9": [{
                  id: sourceId,
                  comment: `source\n${marker}`,
                  started: iso(startMs),
                  timeSpentSeconds: 3600
                }]
              },
            keep: [true],
            writtenFiles: ledgerWith([
              {
                provider: sourceProvider,
                scope: sourceIsClockify ? clockifyScope : jiraScope,
                entryId: sourceId,
                rowId,
                sourceStartMs: startMs,
                startMs,
                endMs: startMs + 3_600_000,
                seconds: 3600,
                ticketKey: "PROJ-9"
              },
              {
                provider: targetProvider,
                scope: sourceIsClockify ? jiraScope : clockifyScope,
                entryId: targetId,
                rowId,
                sourceStartMs: startMs,
                startMs,
                endMs: startMs + 3_600_000,
                seconds: 3600,
                ticketKey: "PROJ-9"
              }
            ])
          })
        )

        if (sourceIsClockify) {
          expect(world.jiraWorklogs).toMatchObject([{ timeSpentSeconds: 1800 }])
        } else {
          expect(world.createdClockifyEntries).toHaveLength(1)
          expect(
            new Date(world.createdClockifyEntries[0]!.end ?? 0).getTime() -
              new Date(world.createdClockifyEntries[0]!.start).getTime()
          ).toBe(1_800_000)
        }
      }))

    it.effect(`does not regrow a shortened bound ${direction} source`, () => {
      const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
      const rowId = `2026-07-01:SHORTENED-SOURCE-${direction}`
      const sourceIsClockify = direction === "clockify-to-jira"
      const sourceProvider = sourceIsClockify ? "clockify" : "jira"
      const targetProvider = sourceIsClockify ? "jira" : "clockify"
      const sourceId = `${sourceProvider}-shortened-live-source`
      const targetId = `${targetProvider}-consumed-source-half`
      const marker = SourceConsumption.marker(rowId, startMs)
      const fake = makeFakeHeadless(baseOptions({
        clockifyEntries: sourceIsClockify
          ? [{
            id: sourceId,
            description: `[PROJ-9] source\n${marker}`,
            start: iso(startMs),
            end: iso(startMs + 1_800_000)
          }]
          : [{
            id: targetId,
            description: "[PROJ-9] consumed source half",
            start: iso(startMs),
            end: iso(startMs + 1_800_000)
          }],
        jiraWorklogs: sourceIsClockify
          ? { "PROJ-9": [{ id: targetId, started: iso(startMs), timeSpentSeconds: 1800 }] }
          : {
            "PROJ-9": [{
              id: sourceId,
              comment: `source\n${marker}`,
              started: iso(startMs),
              timeSpentSeconds: 1800
            }]
          },
        writtenFiles: ledgerWith([
          {
            provider: sourceProvider,
            scope: sourceIsClockify ? clockifyScope : jiraScope,
            entryId: sourceId,
            rowId,
            sourceStartMs: startMs,
            startMs,
            endMs: startMs + 3_600_000,
            seconds: 3600,
            ticketKey: "PROJ-9"
          },
          {
            provider: targetProvider,
            scope: sourceIsClockify ? jiraScope : clockifyScope,
            entryId: targetId,
            rowId,
            sourceStartMs: startMs,
            startMs,
            endMs: startMs + 1_800_000,
            seconds: 1800,
            ticketKey: "PROJ-9"
          }
        ])
      }))
      return Effect.gen(function*() {
        yield* TestClock.setTime(HISTORICAL_NOW)
        const service = yield* ReconcileService
        const comparison = yield* service.compareDirection({
          from: new Date(DAY.year, DAY.month - 1, DAY.day),
          to: new Date(DAY.year, DAY.month - 1, DAY.day + 1)
        })
        const row = comparison.rows.find((candidate) => candidate.ticketKey === "PROJ-9")
        expect(row).toBeDefined()
        if (row === undefined) return
        const decision = yield* comparison.resolveSource(row, direction, 1800)
        expect(decision).toEqual({
          _tag: "Refused",
          message: "Direction delta exceeds the remaining verified source time"
        })
        expect(fake.world.createdClockifyEntries).toEqual([])
        expect(fake.world.jiraWorklogs).toEqual([])
      }).pipe(Effect.provide(fake.layer))
    })

    it.effect(
      `holds a verified ${direction} source when its bound target is absent from current reads`,
      () =>
        Effect.gen(function*() {
          const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
          const rowId = "2026-07-01:DELETED-TARGET"
          const sourceIsClockify = direction === "clockify-to-jira"
          const sourceProvider = sourceIsClockify ? "clockify" : "jira"
          const targetProvider = sourceIsClockify ? "jira" : "clockify"
          const sourceId = `${sourceProvider}-source-with-deleted-target`
          const marker = SourceConsumption.marker(rowId, startMs)
          const { world } = yield* run(
            ["sync", "reconcile", direction, ...SINCE],
            baseOptions({
              clockifyEntries: sourceIsClockify
                ? [{
                  id: sourceId,
                  description: `[PROJ-9] source\n${marker}`,
                  start: iso(startMs),
                  end: iso(startMs + 3_600_000)
                }]
                : [],
              jiraWorklogs: sourceIsClockify
                ? {}
                : {
                  "PROJ-9": [{
                    id: sourceId,
                    comment: `source\n${marker}`,
                    started: iso(startMs),
                    timeSpentSeconds: 3600
                  }]
                },
              keep: [true],
              writtenFiles: ledgerWith([
                {
                  provider: sourceProvider,
                  scope: sourceIsClockify ? clockifyScope : jiraScope,
                  entryId: sourceId,
                  rowId,
                  sourceStartMs: startMs,
                  startMs,
                  endMs: startMs + 3_600_000,
                  seconds: 3600,
                  ticketKey: "PROJ-9"
                },
                {
                  provider: targetProvider,
                  scope: sourceIsClockify ? jiraScope : clockifyScope,
                  entryId: `${targetProvider}-deleted-target`,
                  rowId,
                  sourceStartMs: startMs,
                  startMs,
                  endMs: startMs + 3_600_000,
                  seconds: 3600,
                  ticketKey: "PROJ-9"
                }
              ])
            })
          )

          expect(world.createdClockifyEntries).toHaveLength(0)
          expect(world.jiraWorklogs).toHaveLength(0)
          expect(output(world.stdout)).toContain(`Could not verify the current ${targetProvider} bound entry`)
        })
    )

    it.effect(`holds ${direction} when targeted provider evidence is not a complete decoded absence`, () =>
      Effect.forEach(
        ["malformed-404", "body-failure-404", "401", "403", "500"] satisfies ReadonlyArray<
          NonNullable<FakeHeadlessOptions["jiraExactWorklogReadFault"]>
        >,
        (fault) =>
          Effect.gen(function*() {
            const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
            const rowId = `2026-07-01:UNCERTAIN-TARGET-${direction}-${fault}`
            const sourceIsClockify = direction === "clockify-to-jira"
            const sourceProvider = sourceIsClockify ? "clockify" : "jira"
            const targetProvider = sourceIsClockify ? "jira" : "clockify"
            const sourceId = `${sourceProvider}-uncertain-source-${fault}`
            const targetId = `${targetProvider}-uncertain-target-${fault}`
            const marker = SourceConsumption.marker(rowId, startMs)
            const ledger = ledgerWith([
              {
                provider: sourceProvider,
                scope: sourceIsClockify ? clockifyScope : jiraScope,
                entryId: sourceId,
                rowId,
                sourceStartMs: startMs,
                startMs,
                endMs: startMs + 3_600_000,
                seconds: 3600,
                ticketKey: "PROJ-9"
              },
              {
                provider: targetProvider,
                scope: sourceIsClockify ? jiraScope : clockifyScope,
                entryId: targetId,
                rowId,
                sourceStartMs: startMs,
                startMs,
                endMs: startMs + 3_600_000,
                seconds: 3600,
                ticketKey: "PROJ-9"
              }
            ])
            const fake = makeFakeHeadless(baseOptions({
              clockifyEntries: sourceIsClockify
                ? [{
                  id: sourceId,
                  description: `[PROJ-9] source\n${marker}`,
                  start: iso(startMs),
                  end: iso(startMs + 3_600_000)
                }]
                : [],
              jiraWorklogs: sourceIsClockify
                ? {}
                : {
                  "PROJ-9": [{
                    id: sourceId,
                    comment: `source\n${marker}`,
                    started: iso(startMs),
                    timeSpentSeconds: 3600
                  }]
                },
              ...(sourceIsClockify
                ? { jiraExactWorklogReadFault: fault }
                : { clockifyExactEntryReadFault: fault }),
              keep: [true],
              writtenFiles: ledger
            }))

            yield* TestClock.setTime(HISTORICAL_NOW)
            yield* Command.runWith(root, { version: "0.0.0-test" })([
              "sync",
              "reconcile",
              direction,
              ...SINCE
            ]).pipe(Effect.exit, Effect.provide(fake.layer))

            expect(fake.world.createdClockifyEntries).toEqual([])
            expect(fake.world.jiraWorklogs).toEqual([])
            expect(fake.world.writtenFiles[ledgerPath]).toBe(ledger[ledgerPath])
            expect(output(fake.world.stdout)).toContain(`Could not verify the current ${targetProvider} bound entry`)
          }),
        { discard: true }
      ))

    it.effect(`does not infer ${direction} target deletion from a failed final read`, () =>
      Effect.gen(function*() {
        const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
        const rowId = "2026-07-01:INCOMPLETE-TARGET"
        const sourceIsClockify = direction === "clockify-to-jira"
        const sourceProvider = sourceIsClockify ? "clockify" : "jira"
        const sourceId = `${sourceProvider}-source-with-unread-target`
        const marker = SourceConsumption.marker(rowId, startMs)
        const fake = makeFakeHeadless(baseOptions({
          clockifyEntries: sourceIsClockify
            ? [{
              id: sourceId,
              description: `[PROJ-9] source\n${marker}`,
              start: iso(startMs),
              end: iso(startMs + 3_600_000)
            }]
            : [],
          jiraWorklogs: sourceIsClockify
            ? {}
            : {
              "PROJ-9": [{
                id: sourceId,
                comment: `source\n${marker}`,
                started: iso(startMs),
                timeSpentSeconds: 3600
              }]
            },
          keep: [true],
          beforePromptInput: (world) => {
            if (sourceIsClockify) world.jiraSearchFailuresRemaining = 1
            else world.clockifyEntriesReadFailuresRemaining = 1
          },
          writtenFiles: ledgerWith([{
            provider: sourceProvider,
            scope: sourceIsClockify ? clockifyScope : jiraScope,
            entryId: sourceId,
            rowId,
            sourceStartMs: startMs,
            startMs,
            endMs: startMs + 3_600_000,
            seconds: 3600,
            ticketKey: "PROJ-9"
          }])
        }))

        yield* TestClock.setTime(HISTORICAL_NOW)
        const exit = yield* Command.runWith(root, { version: "0.0.0-test" })([
          "sync",
          "reconcile",
          direction,
          ...SINCE
        ]).pipe(Effect.exit, Effect.provide(fake.layer))

        expect(fake.world.createdClockifyEntries).toEqual([])
        expect(fake.world.jiraWorklogs).toEqual([])
        // QA-J5: a failed reconcile exits non-zero; the command boundary prints this one line.
        expect(Exit.isFailure(exit) ? Cause.prettyErrors(exit.cause)[0]?.message : "succeeded").toContain(
          "Reconcile failed"
        )
      }))
  }

  for (
    const response of [
      { name: "different ID", id: "jira-different-target", valid: false },
      { name: "blank ID", id: "", valid: false },
      { name: "missing ID", id: undefined, valid: false },
      { name: "matching ID", id: "jira-requested-target", valid: true }
    ]
  ) {
    it.effect(`checks targeted Jira evidence with a ${response.name}`, () =>
      Effect.gen(function*() {
        const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
        const rowId = "2026-07-01:MISMATCHED-JIRA-ID"
        const sourceId = "clockify-mismatched-jira-source"
        const targetId = "jira-requested-target"
        const marker = SourceConsumption.marker(rowId, startMs)
        const ledger = ledgerWith([
          {
            provider: "clockify",
            scope: clockifyScope,
            entryId: sourceId,
            rowId,
            sourceStartMs: startMs,
            startMs,
            endMs: startMs + 3_600_000,
            seconds: 3600,
            ticketKey: "PROJ-9"
          },
          {
            provider: "jira",
            scope: jiraScope,
            entryId: targetId,
            rowId,
            sourceStartMs: startMs,
            startMs,
            endMs: startMs + 3_600_000,
            seconds: 3600,
            ticketKey: "PROJ-9"
          }
        ])
        const options = baseOptions({
          clockifyEntries: [{
            id: sourceId,
            description: `[PROJ-9] source\n${marker}`,
            start: iso(startMs),
            end: iso(startMs + 3_600_000)
          }],
          jiraWorklogs: {
            "PROJ-9": [{ id: targetId, started: iso(startMs), timeSpentSeconds: 1800 }]
          },
          jiraSearchHiddenIssues: ["PROJ-9"],
          keep: [true],
          writtenFiles: ledger
        })
        const fake = makeFakeHeadless(
          response.valid
            ? options
            : response.id === undefined
            ? { ...options, jiraReadOmitsId: true }
            : { ...options, jiraExactWorklogReturnedId: response.id }
        )

        yield* TestClock.setTime(HISTORICAL_NOW)
        yield* Command.runWith(root, { version: "0.0.0-test" })([
          "sync",
          "reconcile",
          "clockify-to-jira",
          ...SINCE
        ]).pipe(Effect.exit, Effect.provide(fake.layer))

        if (response.valid) {
          expect(fake.world.jiraWorklogs).toHaveLength(1)
          expect(fake.world.jiraWorklogs[0]).toMatchObject({ issueKey: "PROJ-9", timeSpentSeconds: 1800 })
        } else {
          expect(fake.world.jiraWorklogs).toEqual([])
        }
        expect(fake.world.createdClockifyEntries).toEqual([])
        if (response.valid) {
          expect(fake.world.writtenFiles[ledgerPath]).not.toBe(ledger[ledgerPath])
          const settled = fake.world.writtenFiles[ledgerPath]
          yield* Command.runWith(root, { version: "0.0.0-test" })([
            "sync",
            "reconcile",
            "clockify-to-jira",
            ...SINCE
          ]).pipe(Effect.exit, Effect.provide(fake.layer))
          expect(fake.world.jiraWorklogs).toHaveLength(1)
          expect(fake.world.writtenFiles[ledgerPath]).toBe(settled)
        } else {
          expect(fake.world.writtenFiles[ledgerPath]).toBe(ledger[ledgerPath])
          expect(output(fake.world.stdout)).toContain("Could not verify the current jira bound entry")
        }
      }))
  }

  it.effect("retains a bound Clockify target after its ticket text is removed", () =>
    Effect.gen(function*() {
      const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
      const rowId = "2026-07-01:UNLINKED-TARGET"
      const sourceId = "jira-unlinked-source"
      const targetId = "clockify-unlinked-target"
      const marker = SourceConsumption.marker(rowId, startMs)
      const ledger = ledgerWith([
        {
          provider: "jira",
          scope: jiraScope,
          entryId: sourceId,
          rowId,
          sourceStartMs: startMs,
          startMs,
          endMs: startMs + 3_600_000,
          seconds: 3600,
          ticketKey: "PROJ-9"
        },
        {
          provider: "clockify",
          scope: clockifyScope,
          entryId: targetId,
          rowId,
          sourceStartMs: startMs,
          startMs,
          endMs: startMs + 3_600_000,
          seconds: 3600,
          ticketKey: "PROJ-9"
        }
      ])
      const { world } = yield* run(
        ["sync", "reconcile", "jira-to-clockify", ...SINCE],
        baseOptions({
          clockifyEntries: [{
            id: targetId,
            description: "Synthetic manual entry",
            start: iso(startMs),
            end: iso(startMs + 3_600_000)
          }],
          jiraWorklogs: {
            "PROJ-9": [{
              id: sourceId,
              comment: `source\n${marker}`,
              started: iso(startMs),
              timeSpentSeconds: 3600
            }]
          },
          keep: [true],
          writtenFiles: ledger
        })
      )

      expect(world.createdClockifyEntries).toEqual([])
      expect(world.writtenFiles[ledgerPath]).toBe(ledger[ledgerPath])
    }))

  it.effect("refuses a bound Jira remainder below one minute after the guarded re-read", () => {
    const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
    const rowId = "2026-07-01:JIRA-REMAINDER"
    const sourceId = "clockify-jira-remainder-source"
    const targetId = "jira-remainder-target"
    const marker = SourceConsumption.marker(rowId, startMs)
    const fake = makeFakeHeadless(baseOptions({
      clockifyEntries: [{
        id: sourceId,
        description: `[PROJ-9] source\n${marker}`,
        start: iso(startMs),
        end: iso(startMs + 3_600_000)
      }],
      jiraWorklogs: {
        "PROJ-9": [{ id: targetId, started: iso(startMs), timeSpentSeconds: 3570 }]
      },
      writtenFiles: ledgerWith([
        {
          provider: "clockify",
          scope: clockifyScope,
          entryId: sourceId,
          rowId,
          sourceStartMs: startMs,
          startMs,
          endMs: startMs + 3_600_000,
          seconds: 3600,
          ticketKey: "PROJ-9"
        },
        {
          provider: "jira",
          scope: jiraScope,
          entryId: targetId,
          rowId,
          sourceStartMs: startMs,
          startMs,
          endMs: startMs + 3_570_000,
          seconds: 3570,
          ticketKey: "PROJ-9"
        }
      ])
    }))
    return Effect.gen(function*() {
      yield* TestClock.setTime(HISTORICAL_NOW)
      const service = yield* ReconcileService
      const comparison = yield* service.compareDirection({
        from: new Date(DAY.year, DAY.month - 1, DAY.day),
        to: new Date(DAY.year, DAY.month - 1, DAY.day + 1)
      })
      const row = comparison.rows.find((candidate) => candidate.ticketKey === "PROJ-9")
      expect(row).toBeDefined()
      if (row === undefined) return
      const decision = yield* comparison.resolveSource(row, "clockify-to-jira", 3600)
      expect(decision).toEqual({
        _tag: "Refused",
        message: "Direction remainder is less than Jira's one-minute minimum"
      })
      expect(fake.world.jiraWorklogs).toEqual([])
    }).pipe(Effect.provide(fake.layer))
  })

  it.effect("reserves, posts, and binds the exact one-minute Jira remainder", () => {
    const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
    const rowId = "2026-07-01:JIRA-EXACT-MINIMUM"
    const sourceId = "clockify-exact-minute-source"
    const targetId = "jira-exact-minute-target"
    const marker = SourceConsumption.marker(rowId, startMs)
    const fake = makeFakeHeadless(baseOptions({
      clockifyEntries: [{
        id: sourceId,
        description: `[PROJ-9] source\n${marker}`,
        start: iso(startMs),
        end: iso(startMs + 3_600_000)
      }],
      jiraWorklogs: {
        "PROJ-9": [{ id: targetId, started: iso(startMs), timeSpentSeconds: 3540 }]
      },
      writtenFiles: ledgerWith([
        {
          provider: "clockify",
          scope: clockifyScope,
          entryId: sourceId,
          rowId,
          sourceStartMs: startMs,
          startMs,
          endMs: startMs + 3_600_000,
          seconds: 3600,
          ticketKey: "PROJ-9"
        },
        {
          provider: "jira",
          scope: jiraScope,
          entryId: targetId,
          rowId,
          sourceStartMs: startMs,
          startMs,
          endMs: startMs + 3_540_000,
          seconds: 3540,
          ticketKey: "PROJ-9"
        }
      ])
    }))
    return Effect.gen(function*() {
      yield* TestClock.setTime(HISTORICAL_NOW)
      const service = yield* ReconcileService
      const comparison = yield* service.compareDirection({
        from: new Date(DAY.year, DAY.month - 1, DAY.day),
        to: new Date(DAY.year, DAY.month - 1, DAY.day + 1)
      })
      const row = comparison.rows.find((candidate) => candidate.ticketKey === "PROJ-9")
      expect(row).toBeDefined()
      if (row === undefined) return
      const decision = yield* comparison.resolveSource(row, "clockify-to-jira", 3600)
      expect(decision._tag).toBe("Bound")
      if (decision._tag !== "Bound") return
      const outcome = yield* service.applyToJira(
        row.ticketKey,
        row.day,
        decision.source.seconds,
        undefined,
        decision.startedAt,
        decision.source
      )
      expect(outcome._tag).toBe("Posted")
      expect(fake.world.jiraWorklogs).toMatchObject([{ timeSpentSeconds: 60 }])
      const stored = fake.world.writtenFiles[ledgerPath] ?? ""
      expect(stored).toContain("\"seconds\":60")
    }).pipe(Effect.provide(fake.layer))
  })

  it.effect("refuses a moved bound target that leaves disconnected source time", () => {
    const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
    const rowId = "2026-07-01:DISCONNECTED-TARGET"
    const sourceId = "clockify-disconnected-source"
    const targetId = "jira-disconnected-target"
    const marker = SourceConsumption.marker(rowId, startMs)
    const fake = makeFakeHeadless(baseOptions({
      clockifyEntries: [{
        id: sourceId,
        description: `[PROJ-9] source\n${marker}`,
        start: iso(startMs),
        end: iso(startMs + 3_600_000)
      }],
      jiraWorklogs: {
        "PROJ-9": [{ id: targetId, started: iso(startMs + 900_000), timeSpentSeconds: 900 }]
      },
      writtenFiles: ledgerWith([
        {
          provider: "clockify",
          scope: clockifyScope,
          entryId: sourceId,
          rowId,
          sourceStartMs: startMs,
          startMs,
          endMs: startMs + 3_600_000,
          seconds: 3600,
          ticketKey: "PROJ-9"
        },
        {
          provider: "jira",
          scope: jiraScope,
          entryId: targetId,
          rowId,
          sourceStartMs: startMs,
          startMs,
          endMs: startMs + 900_000,
          seconds: 900,
          ticketKey: "PROJ-9"
        }
      ])
    }))
    return Effect.gen(function*() {
      yield* TestClock.setTime(HISTORICAL_NOW)
      const service = yield* ReconcileService
      const comparison = yield* service.compareDirection({
        from: new Date(DAY.year, DAY.month - 1, DAY.day),
        to: new Date(DAY.year, DAY.month - 1, DAY.day + 1)
      })
      const row = comparison.rows.find((candidate) => candidate.ticketKey === "PROJ-9")
      expect(row).toBeDefined()
      if (row === undefined) return
      const decision = yield* comparison.resolveSource(row, "clockify-to-jira", 3600)
      expect(decision).toEqual({
        _tag: "Refused",
        message: "Verified target time leaves disconnected source intervals; split it manually before writing"
      })
      expect(fake.world.jiraWorklogs).toEqual([])
    }).pipe(Effect.provide(fake.layer))
  })

  for (const direction of directions) {
    it.effect(`reverifies the ${direction} source after reserving the target write`, () =>
      Effect.gen(function*() {
        const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
        const rowId = `2026-07-01:FINAL-${direction}`
        const sourceIsClockify = direction === "clockify-to-jira"
        const sourceProvider = sourceIsClockify ? "clockify" : "jira"
        const sourceId = `${sourceProvider}-final-source`
        const marker = SourceConsumption.marker(rowId, startMs)
        let switched = false
        const fake = makeFakeHeadless(baseOptions({
          clockifyEntries: sourceIsClockify
            ? [{
              id: sourceId,
              description: `[PROJ-9] source\n${marker}`,
              start: iso(startMs),
              end: iso(startMs + 3_600_000)
            }]
            : [],
          jiraWorklogs: sourceIsClockify
            ? {}
            : {
              "PROJ-9": [{
                id: sourceId,
                comment: `source\n${marker}`,
                started: iso(startMs),
                timeSpentSeconds: 3600
              }]
            },
          keep: [true],
          afterFileWrite: (path) =>
            Effect.sync(() => {
              if (switched || path !== `${ledgerPath}.tmp`) return
              switched = true
              if (sourceIsClockify) {
                fake.world.clockifyAuth.workspaceId = "ws-after-reserve"
                fake.world.clockifyAuth.userId = "user-after-reserve"
                fake.world.clockifyVerifiedUserId = "user-after-reserve"
              } else {
                fake.world.jiraAuth.cloudId = "cloud-after-reserve"
                fake.world.jiraAuth.siteUrl = "https://after-reserve.invalid"
                fake.world.jiraAuth.accountId = "account-after-reserve"
                fake.world.jiraAuth.accessToken = "token-after-reserve"
              }
            }),
          writtenFiles: ledgerWith([{
            provider: sourceProvider,
            scope: sourceIsClockify ? clockifyScope : jiraScope,
            entryId: sourceId,
            rowId,
            sourceStartMs: startMs,
            startMs,
            endMs: startMs + 3_600_000,
            seconds: 3600,
            ticketKey: "PROJ-9"
          }])
        }))

        yield* TestClock.setTime(HISTORICAL_NOW)
        yield* Command.runWith(root, { version: "0.0.0-test" })([
          "sync",
          "reconcile",
          direction,
          ...SINCE
        ]).pipe(Effect.exit, Effect.provide(fake.layer))

        expect(switched).toBe(true)
        expect(fake.world.createdClockifyEntries).toEqual([])
        expect(fake.world.jiraWorklogs).toEqual([])
        const ledger = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
          pending: Schema.Array(Schema.Unknown),
          bindings: Schema.Array(Schema.Unknown)
        })))(fake.world.writtenFiles[ledgerPath] ?? "")
        expect(ledger.pending).toEqual([])
        expect(ledger.bindings).toHaveLength(1)
      }))

    it.effect(`keeps the ${direction} intent for manual review when pre-write cleanup fails`, () =>
      Effect.gen(function*() {
        const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
        const rowId = `2026-07-01:CLEANUP-${direction}`
        const sourceIsClockify = direction === "clockify-to-jira"
        const sourceProvider = sourceIsClockify ? "clockify" : "jira"
        const sourceId = `${sourceProvider}-cleanup-source`
        const marker = SourceConsumption.marker(rowId, startMs)
        const unwritable: Array<string> = []
        let switched = false
        const fake = makeFakeHeadless(baseOptions({
          clockifyEntries: sourceIsClockify
            ? [{
              id: sourceId,
              description: `[PROJ-9] source\n${marker}`,
              start: iso(startMs),
              end: iso(startMs + 3_600_000)
            }]
            : [],
          jiraWorklogs: sourceIsClockify
            ? {}
            : {
              "PROJ-9": [{
                id: sourceId,
                comment: `source\n${marker}`,
                started: iso(startMs),
                timeSpentSeconds: 3600
              }]
            },
          keep: [true],
          unwritablePaths: unwritable,
          afterFileWrite: (path) =>
            Effect.sync(() => {
              if (switched || path !== `${ledgerPath}.tmp`) return
              switched = true
              unwritable.push(`${ledgerPath}.tmp`)
              if (sourceIsClockify) {
                fake.world.clockifyAuth.workspaceId = "ws-cleanup-failure"
                fake.world.clockifyAuth.userId = "user-cleanup-failure"
                fake.world.clockifyVerifiedUserId = "user-cleanup-failure"
              } else {
                fake.world.jiraAuth.cloudId = "cloud-cleanup-failure"
                fake.world.jiraAuth.siteUrl = "https://cleanup-failure.invalid"
                fake.world.jiraAuth.accountId = "account-cleanup-failure"
                fake.world.jiraAuth.accessToken = "token-cleanup-failure"
              }
            }),
          writtenFiles: ledgerWith([{
            provider: sourceProvider,
            scope: sourceIsClockify ? clockifyScope : jiraScope,
            entryId: sourceId,
            rowId,
            sourceStartMs: startMs,
            startMs,
            endMs: startMs + 3_600_000,
            seconds: 3600,
            ticketKey: "PROJ-9"
          }])
        }))

        yield* TestClock.setTime(HISTORICAL_NOW)
        yield* Command.runWith(root, { version: "0.0.0-test" })([
          "sync",
          "reconcile",
          direction,
          ...SINCE
        ]).pipe(Effect.exit, Effect.provide(fake.layer))

        expect(fake.world.createdClockifyEntries).toEqual([])
        expect(fake.world.jiraWorklogs).toEqual([])
        const ledger = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
          pending: Schema.Array(Schema.Unknown)
        })))(fake.world.writtenFiles[ledgerPath] ?? "")
        expect(ledger.pending).toHaveLength(1)
        expect(output(fake.world.stdout)).toContain("manual")
      }))

    it.effect(`keeps the ${direction} intent after a dispatched write has no durable receipt`, () =>
      Effect.gen(function*() {
        const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
        const rowId = `2026-07-01:UNCERTAIN-${direction}`
        const sourceIsClockify = direction === "clockify-to-jira"
        const sourceProvider = sourceIsClockify ? "clockify" : "jira"
        const sourceId = `${sourceProvider}-uncertain-source`
        const marker = SourceConsumption.marker(rowId, startMs)
        const fake = makeFakeHeadless(baseOptions({
          clockifyEntries: sourceIsClockify
            ? [{
              id: sourceId,
              description: `[PROJ-9] source\n${marker}`,
              start: iso(startMs),
              end: iso(startMs + 3_600_000)
            }]
            : [],
          jiraWorklogs: sourceIsClockify
            ? {}
            : {
              "PROJ-9": [{
                id: sourceId,
                comment: `source\n${marker}`,
                started: iso(startMs),
                timeSpentSeconds: 3600
              }]
            },
          keep: [true],
          jiraPostOmitsId: sourceIsClockify,
          clockifyWritesFail: !sourceIsClockify,
          writtenFiles: ledgerWith([{
            provider: sourceProvider,
            scope: sourceIsClockify ? clockifyScope : jiraScope,
            entryId: sourceId,
            rowId,
            sourceStartMs: startMs,
            startMs,
            endMs: startMs + 3_600_000,
            seconds: 3600,
            ticketKey: "PROJ-9"
          }])
        }))

        yield* TestClock.setTime(HISTORICAL_NOW)
        yield* Command.runWith(root, { version: "0.0.0-test" })([
          "sync",
          "reconcile",
          direction,
          ...SINCE
        ]).pipe(Effect.exit, Effect.provide(fake.layer))

        expect(fake.world.jiraWorklogs).toHaveLength(sourceIsClockify ? 1 : 0)
        expect(fake.world.createdClockifyEntries).toEqual([])
        const ledger = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
          pending: Schema.Array(Schema.Unknown)
        })))(fake.world.writtenFiles[ledgerPath] ?? "")
        expect(ledger.pending).toHaveLength(1)
      }))
  }

  it.effect("refuses a Clockify source when its verified account changes after the final read", () =>
    Effect.gen(function*() {
      const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
      const sourceId = "clockify-colliding-source"
      const rowA = "2026-07-01:SOURCE-A"
      const rowB = "2026-07-01:SOURCE-B"
      const scopeB = JSON.stringify(["clockify-v3", "https://api.clockify.me/api", "ws-b", "user-b"])
      let pages = 0
      const fake = makeFakeHeadless(baseOptions({
        clockifyEntries: [{
          id: sourceId,
          description: `[PROJ-9] source A\n${SourceConsumption.marker(rowA, startMs)}`,
          start: iso(startMs),
          end: iso(startMs + 3_600_000)
        }],
        keep: [true],
        afterClockifyEntriesRead: (_page, world) => {
          pages++
          if (pages !== 4) return
          world.clockifyAuth.workspaceId = "ws-b"
          world.clockifyAuth.userId = "user-b"
          world.clockifyVerifiedUserId = "user-b"
        },
        writtenFiles: {
          [ledgerPath]: JSON.stringify({
            version: 6,
            reviewedWindows: [
              { provider: "clockify", scope: clockifyScope, fromMs: 0, toMs: 4_102_444_800_000 },
              { provider: "clockify", scope: scopeB, fromMs: 0, toMs: 4_102_444_800_000 },
              { provider: "jira", scope: jiraScope, fromMs: 0, toMs: 4_102_444_800_000 }
            ],
            pending: [],
            bindings: [
              {
                provider: "clockify",
                scope: clockifyScope,
                entryId: sourceId,
                rowId: rowA,
                sourceStartMs: startMs,
                startMs,
                endMs: startMs + 3_600_000,
                seconds: 3600,
                ticketKey: "PROJ-9"
              },
              {
                provider: "clockify",
                scope: scopeB,
                entryId: sourceId,
                rowId: rowB,
                sourceStartMs: startMs,
                startMs,
                endMs: startMs + 3_600_000,
                seconds: 3600,
                ticketKey: "PROJ-9"
              }
            ],
            observedUnbound: [],
            replacementIntents: []
          })
        }
      }))
      const ledgerBefore = fake.world.writtenFiles[ledgerPath]

      yield* TestClock.setTime(HISTORICAL_NOW)
      yield* Command.runWith(root, { version: "0.0.0-test" })([
        "sync",
        "reconcile",
        "clockify-to-jira",
        ...SINCE
      ]).pipe(Effect.exit, Effect.provide(fake.layer))

      expect(fake.world.jiraWorklogs).toEqual([])
      expect(fake.world.writtenFiles[ledgerPath]).toBe(ledgerBefore)
      expect(output(fake.world.stdout)).toContain("source provider account changed")
    }))

  it.effect("refuses a Jira source when its verified site changes after the final read", () =>
    Effect.gen(function*() {
      const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
      const sourceId = "jira-colliding-source"
      const rowA = "2026-07-01:JIRA-A"
      const rowB = "2026-07-01:JIRA-B"
      const scopeA = JSON.stringify(["cloud-a", "acct-a"])
      const scopeB = JSON.stringify(["cloud-b", "acct-b"])
      let pages = 0
      const fake = makeFakeHeadless(baseOptions({
        jiraCloudId: "cloud-a",
        jiraAccountId: "acct-a",
        jiraWorklogsByCloudId: {
          "cloud-a": {
            "PROJ-9": [{
              id: sourceId,
              comment: `source A\n${SourceConsumption.marker(rowA, startMs)}`,
              started: iso(startMs),
              timeSpentSeconds: 3600,
              author: { accountId: "acct-a" }
            }]
          },
          "cloud-b": {
            "PROJ-9": [{
              id: sourceId,
              comment: `source B\n${SourceConsumption.marker(rowB, startMs)}`,
              started: iso(startMs),
              timeSpentSeconds: 3600,
              author: { accountId: "acct-b" }
            }]
          }
        },
        keep: [true],
        afterJiraWorklogsRead: (_issueKey, _startAt, world) => {
          pages++
          if (pages !== 2) return
          world.jiraAuth.cloudId = "cloud-b"
          world.jiraAuth.siteUrl = "https://b.invalid"
          world.jiraAuth.accountId = "acct-b"
          world.jiraAuth.accessToken = "token-b"
        },
        writtenFiles: {
          [ledgerPath]: JSON.stringify({
            version: 6,
            reviewedWindows: [
              { provider: "clockify", scope: clockifyScope, fromMs: 0, toMs: 4_102_444_800_000 },
              { provider: "jira", scope: scopeA, fromMs: 0, toMs: 4_102_444_800_000 },
              { provider: "jira", scope: scopeB, fromMs: 0, toMs: 4_102_444_800_000 }
            ],
            pending: [],
            bindings: [
              {
                provider: "jira",
                scope: scopeA,
                entryId: sourceId,
                rowId: rowA,
                sourceStartMs: startMs,
                startMs,
                endMs: startMs + 3_600_000,
                seconds: 3600,
                ticketKey: "PROJ-9"
              },
              {
                provider: "jira",
                scope: scopeB,
                entryId: sourceId,
                rowId: rowB,
                sourceStartMs: startMs,
                startMs,
                endMs: startMs + 3_600_000,
                seconds: 3600,
                ticketKey: "PROJ-9"
              }
            ],
            observedUnbound: [],
            replacementIntents: []
          })
        }
      }))
      const ledgerBefore = fake.world.writtenFiles[ledgerPath]

      yield* TestClock.setTime(HISTORICAL_NOW)
      yield* Command.runWith(root, { version: "0.0.0-test" })([
        "sync",
        "reconcile",
        "jira-to-clockify",
        ...SINCE
      ]).pipe(Effect.exit, Effect.provide(fake.layer))

      expect(fake.world.createdClockifyEntries).toEqual([])
      expect(fake.world.writtenFiles[ledgerPath]).toBe(ledgerBefore)
      expect(output(fake.world.stdout)).toContain("source provider account changed")
    }))

  it.effect("accepts Clockify credential rotation when the verified source identity stays the same", () =>
    Effect.gen(function*() {
      const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
      const rowId = "2026-07-01:CLOCKIFY-ROTATION"
      const sourceId = "clockify-rotation-source"
      let pages = 0
      const fake = makeFakeHeadless(baseOptions({
        clockifyEntries: [{
          id: sourceId,
          description: `[PROJ-9] source\n${SourceConsumption.marker(rowId, startMs)}`,
          start: iso(startMs),
          end: iso(startMs + 3_600_000)
        }],
        keep: [true],
        afterClockifyEntriesRead: (_page, world) => {
          pages++
          if (pages === 4) world.clockifyAuth.apiKey = "rotated-key"
        },
        writtenFiles: ledgerWith([{
          provider: "clockify",
          scope: clockifyScope,
          entryId: sourceId,
          rowId,
          sourceStartMs: startMs,
          startMs,
          endMs: startMs + 3_600_000,
          seconds: 3600,
          ticketKey: "PROJ-9"
        }])
      }))

      yield* TestClock.setTime(HISTORICAL_NOW)
      yield* Command.runWith(root, { version: "0.0.0-test" })([
        "sync",
        "reconcile",
        "clockify-to-jira",
        ...SINCE
      ]).pipe(Effect.exit, Effect.provide(fake.layer))

      expect(fake.world.jiraWorklogs).toMatchObject([{ timeSpentSeconds: 3600 }])
    }))

  it.effect("accepts Jira token rotation when the verified source identity stays the same", () =>
    Effect.gen(function*() {
      const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
      const rowId = "2026-07-01:JIRA-ROTATION"
      const sourceId = "jira-rotation-source"
      let pages = 0
      const fake = makeFakeHeadless(baseOptions({
        jiraWorklogs: {
          "PROJ-9": [{
            id: sourceId,
            comment: `source\n${SourceConsumption.marker(rowId, startMs)}`,
            started: iso(startMs),
            timeSpentSeconds: 3600
          }]
        },
        keep: [true],
        afterJiraWorklogsRead: (_issueKey, _startAt, world) => {
          pages++
          if (pages === 2) world.jiraAuth.accessToken = "rotated-token"
        },
        writtenFiles: ledgerWith([{
          provider: "jira",
          scope: jiraScope,
          entryId: sourceId,
          rowId,
          sourceStartMs: startMs,
          startMs,
          endMs: startMs + 3_600_000,
          seconds: 3600,
          ticketKey: "PROJ-9"
        }])
      }))

      yield* TestClock.setTime(HISTORICAL_NOW)
      yield* Command.runWith(root, { version: "0.0.0-test" })([
        "sync",
        "reconcile",
        "jira-to-clockify",
        ...SINCE
      ]).pipe(Effect.exit, Effect.provide(fake.layer))

      expect(fake.world.createdClockifyEntries).toHaveLength(1)
    }))

  it.effect("refuses multiple verified source blocks before a direction write", () =>
    Effect.gen(function*() {
      const first = at(DAY.year, DAY.month, DAY.day, 12, 0)
      const second = first + 1_800_000
      const entries = [first, second].map((startMs, index) => ({
        id: `source-${String(index + 1)}`,
        description: `[PROJ-9] part\n${SourceConsumption.marker(`2026-07-01:SOURCE-${String(index + 1)}`, startMs)}`,
        start: iso(startMs),
        end: iso(startMs + 1_800_000)
      }))
      const independent = {
        id: "independent-source",
        description: "[PROJ-10] independent work",
        start: iso(second + 1_800_000),
        end: iso(second + 3_600_000)
      }
      const { world } = yield* run(
        ["sync", "reconcile", "clockify-to-jira", ...SINCE],
        baseOptions({
          clockifyEntries: [...entries, independent],
          keep: [true, true],
          writtenFiles: ledgerWith(entries.map((entry, index) => ({
            provider: "clockify",
            scope: clockifyScope,
            entryId: entry.id,
            rowId: `2026-07-01:SOURCE-${String(index + 1)}`,
            sourceStartMs: index === 0 ? first : second,
            startMs: index === 0 ? first : second,
            endMs: (index === 0 ? first : second) + 1_800_000,
            seconds: 1800,
            ticketKey: "PROJ-9"
          })))
        })
      )

      expect(world.jiraWorklogs).toHaveLength(1)
      expect(world.jiraWorklogs[0]?.issueKey).toBe("PROJ-10")
      expect(output(world.stdout)).toContain("more than one verified source block")
    }))

  for (const direction of directions) {
    it.effect(`does not duplicate matching overnight records in ${direction}`, () =>
      Effect.gen(function*() {
        const startMs = at(2026, 6, 30, 23, 30)
        const { world } = yield* run(
          ["sync", "reconcile", direction, "--since", "2026-06-30", "--until", "2026-07-01"],
          baseOptions({
            clockifyEntries: [{
              description: "[PROJ-9] overnight",
              start: iso(startMs),
              end: iso(startMs + 3600000)
            }],
            jiraWorklogs: {
              "PROJ-9": [{ started: iso(startMs), timeSpentSeconds: 3600 }]
            },
            keep: [true]
          })
        )

        expect(world.createdClockifyEntries).toEqual([])
        expect(world.jiraWorklogs).toEqual([])
        expect(output(world.stdout)).not.toContain("is short by")
      }))

    it.effect(`refuses ${direction} writes while another machine writer holds the guard`, () =>
      Effect.gen(function*() {
        const sourceIsClockify = direction === "clockify-to-jira"
        const fake = makeFakeHeadless(baseOptions({
          clockifyEntries: sourceIsClockify
            ? [{
              description: "[PROJ-9] approved gap",
              start: iso(at(DAY.year, DAY.month, DAY.day, 12, 0)),
              end: iso(at(DAY.year, DAY.month, DAY.day, 13, 0))
            }]
            : [],
          jiraWorklogs: sourceIsClockify
            ? {}
            : { "PROJ-9": [{ started: iso(at(DAY.year, DAY.month, DAY.day, 12, 0)), timeSpentSeconds: 3600 }] },
          keep: [true]
        }))
        const leasePath = `${FAKE_HOME}/.jcf/watch.lease`
        fake.world.writtenFiles[leasePath] = JSON.stringify({
          owner: "active-watch",
          heldSinceMs: 1,
          refreshedAtMs: 1,
          intervalSeconds: 300
        })

        yield* Command.runWith(root, { version: "0.0.0-test" })(["sync", "reconcile", direction, ...SINCE]).pipe(
          Effect.exit,
          Effect.provide(fake.layer)
        )

        expect(fake.world.createdClockifyEntries).toEqual([])
        expect(fake.world.jiraWorklogs).toEqual([])
        expect(output(fake.world.stdout)).toContain("another JCF writer holds the machine guard")
        expect(fake.world.writtenFiles[leasePath]).toBeDefined()
      }))

    it.effect(`re-tallies and caps an approved ${direction} write inside the guard`, () =>
      Effect.gen(function*() {
        const sourceIsClockify = direction === "clockify-to-jira"
        const startMs = at(DAY.year, DAY.month, DAY.day, 12, 0)
        const fake = makeFakeHeadless(baseOptions({
          clockifyEntries: sourceIsClockify
            ? [{ description: "[PROJ-9] approved gap", start: iso(startMs), end: iso(startMs + 3600000) }]
            : [],
          jiraWorklogs: sourceIsClockify
            ? {}
            : { "PROJ-9": [{ started: iso(startMs), timeSpentSeconds: 3600 }] },
          keep: [true],
          beforePromptInput: (world) => {
            if (sourceIsClockify) {
              world.setJiraWorklogs({ "PROJ-9": [{ started: iso(startMs), timeSpentSeconds: 2700 }] })
            } else {
              world.setClockifyEntries([{
                description: "[PROJ-9] appeared",
                start: iso(startMs),
                end: iso(startMs + 2700000)
              }])
            }
          }
        }))

        yield* Command.runWith(root, { version: "0.0.0-test" })(["sync", "reconcile", direction, ...SINCE]).pipe(
          Effect.exit,
          Effect.provide(fake.layer)
        )

        if (sourceIsClockify) {
          expect(fake.world.jiraWorklogs).toMatchObject([{ timeSpentSeconds: 900 }])
          expect(fake.world.createdClockifyEntries).toEqual([])
        } else {
          expect(fake.world.createdClockifyEntries).toHaveLength(1)
          expect(
            new Date(fake.world.createdClockifyEntries[0]!.end ?? 0).getTime() -
              new Date(fake.world.createdClockifyEntries[0]!.start).getTime()
          ).toBe(900000)
          expect(fake.world.jiraWorklogs).toEqual([])
        }
        expect(fake.world.writtenFiles[`${FAKE_HOME}/.jcf/watch.lease`]).toBeUndefined()
      }))
  }

  // A direction only asks "is the target short?". Reporting "in sync" when the other side holds
  // hours the target does not reads as "everything matches", which is the opposite of the truth.
  it.effect("says which side is short instead of claiming everything matches", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        ["sync", "reconcile", "clockify-to-jira", ...SINCE],
        baseOptions({
          // Jira holds an hour Clockify never recorded — nothing to add *to Jira*.
          jiraWorklogs: {
            "PROJ-9": [{ started: iso(at(DAY.year, DAY.month, DAY.day, 12, 0)), timeSpentSeconds: 3600 }]
          }
        })
      )
      const printed = output(world.stdout)
      expect(printed).not.toContain("in sync with")
      expect(printed).toContain("Jira is not short of Clockify")
      expect(printed).toContain("Clockify is short by")
      expect(printed).toContain("jcf sync reconcile jira-to-clockify")
    }))

  it.effect("shows the issue summary without inventing assignment from a missing label", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        ["sync", "reconcile", "jira-to-clockify", ...SINCE],
        baseOptions({
          jiraWorklogs: {
            "PROJ-9": [{ started: iso(at(DAY.year, DAY.month, DAY.day, 12, 0)), timeSpentSeconds: 3600 }]
          },
          issueSummaries: { "PROJ-9": "Rotate the signing keys" },
          keep: [true]
        })
      )
      const printed = output(world.stdout)
      expect(printed).toContain("PROJ-9")
      expect(printed).toContain("Rotate the signing keys")
      expect(printed).not.toContain("· unassigned")
      // And inline in the confirmation, where the decision is made.
      expect(output(world.prompts)).toContain("PROJ-9 (Rotate the signing keys)")
    }))

  it.effect("still reports rows when a summary cannot be fetched", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        ["sync", "reconcile", "clockify-to-jira", ...SINCE],
        baseOptions({
          jiraWorklogs: {
            "PROJ-9": [{ started: iso(at(DAY.year, DAY.month, DAY.day, 12, 0)), timeSpentSeconds: 3600 }]
          },
          issueSummaries: {}
        })
      )
      expect(output(world.stdout)).toContain("PROJ-9")
    }))

  it.effect("still reports nothing to add when the two sides genuinely match", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        ["sync", "reconcile", "clockify-to-jira", ...SINCE],
        baseOptions({
          clockifyEntries: [{
            description: "[PROJ-9] work",
            start: iso(at(DAY.year, DAY.month, DAY.day, 12, 0)),
            end: iso(at(DAY.year, DAY.month, DAY.day, 13, 0))
          }],
          jiraWorklogs: {
            "PROJ-9": [{ started: iso(at(DAY.year, DAY.month, DAY.day, 12, 0)), timeSpentSeconds: 3600 }]
          }
        })
      )
      const printed = output(world.stdout)
      expect(printed).toContain("Jira is not short of Clockify")
      expect(printed).not.toContain("is short by")
    }))
})

// ---------------------------------------------------------------------------
// JSON Output Contract
// ---------------------------------------------------------------------------

describe("jcf sync reconcile --agent --json", () => {
  const options = () =>
    baseOptions({
      transcripts: {
        "work-repo/s1.jsonl": transcript({
          sessionId: "s1",
          cwd: `${WORK_ROOT}/repo`,
          gitBranch: "feat/PROJ-5662-otel",
          events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30)
        })
      },
      // Deliberately available: --json must not write even when it could.
      keep: [true, true]
    })

  it.effect("writes exactly one JSON value to stdout and performs no writes", () =>
    Effect.gen(function*() {
      const { exit, world } = yield* run(agent(["--json"]), options())
      expect(exit._tag).toBe("Success")
      expect(world.stdout).toHaveLength(1)

      expect(JSON.parse(world.stdout[0]!)).toMatchObject({
        mode: "agent",
        agent: "claude",
        from: "2026-07-01",
        to: "2026-07-01"
      })
      // `summary` is present but null rather than omitted, so a consumer can tell "unknown" from
      // "never looked up".
      expect(jsonProposals(world.stdout)[0]).toHaveProperty("summary", null)

      expect(world.createdClockifyEntries).toEqual([])
      expect(world.jiraWorklogs).toEqual([])
    }))

  for (
    const policy of [
      {
        label: "another assignee",
        mode: "assigned",
        assignee: "acct-other",
        displayName: undefined,
        override: false,
        reason: "other-assignee"
      },
      {
        label: "another assignee with no display name",
        mode: "assigned",
        assignee: "acct-other",
        displayName: null,
        override: false,
        reason: "other-assignee"
      },
      {
        label: "explicitly unassigned",
        mode: "assigned",
        assignee: null,
        displayName: undefined,
        override: false,
        reason: "unassigned"
      },
      {
        label: "my assignment",
        mode: "assigned",
        assignee: "acct-me",
        displayName: undefined,
        override: false,
        reason: null
      },
      {
        label: "my assignment with no display name",
        mode: "assigned",
        assignee: "acct-me",
        displayName: null,
        override: false,
        reason: null
      },
      {
        label: "omitted identity",
        mode: "assigned",
        assignee: undefined,
        displayName: undefined,
        override: false,
        reason: null
      },
      { label: "ownership-any", mode: "any", assignee: "acct-other", displayName: null, override: false, reason: null },
      {
        label: "explicit ownership override",
        mode: "assigned",
        assignee: "acct-other",
        displayName: null,
        override: true,
        reason: null
      }
    ] satisfies ReadonlyArray<{
      readonly label: string
      readonly mode: "assigned" | "any"
      readonly assignee: string | null | undefined
      readonly displayName: string | null | undefined
      readonly override: boolean
      readonly reason: "other-assignee" | "unassigned" | null
    }>
  ) {
    it.effect(`accounts for 3600 seconds under ${policy.label} without writing`, () =>
      Effect.gen(function*() {
        const { exit, world } = yield* run(
          agent(["--json"]),
          baseOptions({
            config: {
              sessionRoots: [WORK_ROOT],
              sessionOwnership: policy.mode,
              sessionOwnershipOverrides: policy.override ? ["PROJ-5662"] : []
            },
            transcripts: {
              "work-repo/s1.jsonl": transcript({
                sessionId: "s1",
                cwd: `${WORK_ROOT}/repo`,
                gitBranch: "feat/PROJ-5662-otel",
                events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 55)
              })
            },
            issueSummaries: { "PROJ-5662": "Synthetic issue" },
            issueAssignees: policy.assignee === undefined ? {} : { "PROJ-5662": policy.assignee },
            issueAssigneeDisplayNames: policy.displayName === undefined ? {} : { "PROJ-5662": policy.displayName }
          })
        )
        expect(exit._tag).toBe("Success")
        const report = Option.getOrThrow(decodeAgentReport(world.stdout.join("\n")))
        expect(report.proposals.map((row) => row.sessionSeconds)).toEqual(policy.reason === null ? [3600] : [])
        expect(report.ownershipWithheld.map((row) => ({ seconds: row.sessionSeconds, reason: row.reason }))).toEqual(
          policy.reason === null ? [] : [{ seconds: 3600, reason: policy.reason }]
        )
        expect(world.createdClockifyEntries).toEqual([])
        expect(world.jiraWorklogs).toEqual([])
      }))
  }

  // Regression: an Effect log line went to stdout and turned "exactly one JSON value" into
  // unparseable output. Diagnostics are welcome, on stderr.
  it.effect("stays parseable when a session fails to attribute", () =>
    Effect.gen(function*() {
      const { world } = yield* run(
        agent(["--json"]),
        baseOptions({
          transcripts: {
            "work-int/s-int.jsonl": transcript({
              sessionId: "s-int",
              cwd: `${WORK_ROOT}/integration`,
              gitBranch: "develop",
              events: steady(at(DAY.year, DAY.month, DAY.day, 10, 0), 30, "rolling out PROJ-4242")
            })
          },
          attributor: () => "fail"
        })
      )
      expect(world.stdout).toHaveLength(1)
      const parsed: unknown = JSON.parse(world.stdout[0]!)
      expect(parsed).toMatchObject({ attributorAvailable: false, attributorCalls: 1 })
    }))

  it.effect("reports how many Coding Agent calls it made", () =>
    Effect.gen(function*() {
      const { world } = yield* run(agent(["--json"]), options())
      const parsed: unknown = JSON.parse(world.stdout[0]!)
      // Branch-attributed, so the run cost nothing.
      expect(parsed).toMatchObject({ attributorCalls: 0 })
    }))

  it.effect("keeps human-facing lines off stdout", () =>
    Effect.gen(function*() {
      const { world } = yield* run(agent(["--json"]), options())
      expect(world.stdout.join("\n")).not.toContain("Reconcile from")
    }))
})
