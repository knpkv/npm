import { describe, expect, it } from "@effect/vitest"
import { ClockifyApiClient } from "@knpkv/clockify-api-client"
import { JiraApiClient } from "@knpkv/jira-api-client"
import type { Schema } from "effect"
import { Deferred, Effect, Fiber, Layer, Result } from "effect"
import * as TestClock from "effect/testing/TestClock"
import { marker, markers } from "../src/agent/sourceConsumption.js"
import { make as providerSnapshots, ProviderSnapshotError } from "../src/services/ProviderSnapshots.js"
import { ReconcileService } from "../src/services/ReconcileService.js"
import {
  jiraWorklogDescription,
  jiraWorklogText,
  layer as savedLayer,
  type RecordedEntry,
  SavedEntries
} from "../src/services/SavedEntries.js"
import { entryFingerprint, SourceLedger, SourceLedgerError } from "../src/services/SourceLedger.js"
import { FAKE_HOME, type FakeHeadlessOptions, makeFakeHeadless } from "../src/testing/fakeHeadless.js"
import { localDay } from "../src/utils/time.js"

// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics multipleEffectProvide:off

const startMs = new Date("2026-06-23T10:00:00Z").getTime()
const endMs = startMs + 3_661_000
const interval = { start: new Date(startMs).toISOString(), end: new Date(endMs).toISOString() }
const period = { from: new Date("2026-06-22T00:00:00Z"), to: new Date("2026-06-26T00:00:00Z") }
const clockifyEntry: RecordedEntry = {
  id: "existing-0",
  source: "clockify",
  ticketKey: null,
  startMs,
  endMs,
  description: "  Meeting\nnotes  "
}
// Keys already in sorted order, so the comment serialised is exactly the evidence a read keeps.
const comment = {
  content: [
    {
      content: [{ text: "Hello ", type: "text" }, { marks: [{ type: "strong" }], text: "world", type: "text" }],
      type: "paragraph"
    },
    { content: [{ text: "  Next line  ", type: "text" }], type: "paragraph" }
  ],
  type: "doc",
  version: 1
}
const jiraEntry: RecordedEntry = {
  id: "wl-0",
  source: "jira",
  ticketKey: "PROJ-1",
  startMs,
  endMs,
  description: "Hello world\n  Next line  ",
  evidence: JSON.stringify(comment)
}
const { evidence: _evidence, ...jiraBase } = jiraEntry
// A Jira entry as a read keeps it: the description and evidence come from the stored comment.
const jiraRead = Effect.fn("test.jiraRead")(
  function*(stored: Parameters<typeof jiraWorklogText>[0], entry: Partial<RecordedEntry> = {}) {
    return { ...jiraBase, ...entry, ...(yield* jiraWorklogText(stored)) } satisfies RecordedEntry
  }
)

/** Seed the same server-private verified scope a normal reviewed read retains, never a wire locator. */
const reviewedEntry = Effect.fn("test.reviewedEntry")(function*(entry: RecordedEntry) {
  const snapshots = yield* providerSnapshots
  const ledger = yield* SourceLedger
  const jira = (yield* snapshots.jira).snapshot
  const clockify = yield* snapshots.clockify
  if (jira === null) return yield* new ProviderSnapshotError({ message: "test fixture requires verified Jira" })
  const scope = entry.source === "jira" ? jira.ledgerScope : clockify.scope
  yield* ledger.ensureWindow(
    { provider: entry.source, scope, fromMs: period.from.getTime(), toMs: period.to.getTime() },
    []
  )
  yield* ledger.reserve({
    provider: entry.source,
    scope,
    rowId: `${localDay(new Date(entry.startMs))}:PROJ-1`,
    sourceStartMs: entry.startMs,
    startMs: entry.startMs,
    endMs: entry.endMs,
    seconds: (entry.endMs - entry.startMs) / 1000,
    ticketKey: entry.ticketKey ?? "PROJ-1"
  })
  const pending = (yield* ledger.read).pending.at(-1)
  if (pending === undefined) return yield* new SourceLedgerError({ message: "test fixture requires pending binding" })
  yield* ledger.bind(pending, entry.id)
  return { clockify: clockify.scope, jira: jira.heldScope }
})

describe("saved entries", () => {
  for (const source of ["jira", "clockify"] satisfies ReadonlyArray<RecordedEntry["source"]>) {
    it.effect(`deletes a verified ${source} entry and releases only its consumption`, () => {
      const expected = source === "jira" ? jiraEntry : clockifyEntry
      const fake = makeFakeHeadless({
        writtenFiles: {},
        clockifyEntries: [{ ...interval, description: clockifyEntry.description ?? "" }],
        jiraWorklogs: { "PROJ-1": [{ started: interval.start, timeSpentSeconds: 3661, comment }] }
      })
      return Effect.gen(function*() {
        const saved = yield* SavedEntries
        const ledger = yield* SourceLedger
        const expectedScopes = yield* reviewedEntry(expected)
        yield* saved.remove({ expected, expectedScopes })
        expect((yield* ledger.read).bindings).toEqual([])
        expect(
          source === "jira"
            ? fake.world.deletedJiraWorklogs.map((entry) => entry.id)
            : fake.world.deletedClockifyEntries
        ).toEqual([expected.id])
      }).pipe(Effect.provide(fake.layer))
    })

    it.effect(`refuses a stale ${source} delete before any write`, () => {
      const expected = source === "jira" ? jiraEntry : clockifyEntry
      const fake = makeFakeHeadless({
        writtenFiles: {},
        clockifyEntries: [{ ...interval, description: clockifyEntry.description ?? "" }],
        jiraWorklogs: { "PROJ-1": [{ started: interval.start, timeSpentSeconds: 3661, comment }] }
      })
      return Effect.gen(function*() {
        const saved = yield* SavedEntries
        const expectedScopes = yield* reviewedEntry(expected)
        const stale = yield* saved.remove({ expected: { ...expected, description: "stale" }, expectedScopes }).pipe(
          Effect.result
        )
        expect(Result.isFailure(stale) && stale.failure.reason).toBe("conflict")
        const switched = yield* saved.remove({
          expected,
          expectedScopes: { clockify: "other-account", jira: "other-site" }
        }).pipe(Effect.result)
        expect(Result.isFailure(switched) && switched.failure.reason).toBe("conflict")
        expect(fake.world.deletedJiraWorklogs).toEqual([])
        expect(fake.world.deletedClockifyEntries).toEqual([])
      }).pipe(Effect.provide(fake.layer))
    })

    it.effect(`deletes an ordinary ${source} entry in a week never scanned for sessions`, () => {
      const expected = source === "jira" ? jiraEntry : clockifyEntry
      const fake = makeFakeHeadless({
        writtenFiles: {},
        clockifyEntries: [{ ...interval, description: clockifyEntry.description ?? "" }],
        jiraWorklogs: { "PROJ-1": [{ started: interval.start, timeSpentSeconds: 3661, comment }] }
      })
      return Effect.gen(function*() {
        const saved = yield* SavedEntries
        yield* saved.remove({ expected })
        expect(
          source === "jira"
            ? fake.world.deletedJiraWorklogs.map((entry) => entry.id)
            : fake.world.deletedClockifyEntries
        ).toEqual([expected.id])
      }).pipe(Effect.provide(fake.layer))
    })

    for (
      const outcome of ["success", "create-failure", "delete-failure"] satisfies ReadonlyArray<
        "success" | "create-failure" | "delete-failure"
      >
    ) {
      it.effect(`retargets ${source} create-first with ${outcome} and durable source binding`, () => {
        const expected = source === "jira" ? jiraEntry : clockifyEntry
        const fake = makeFakeHeadless({
          clockifyEntries: [{ ...interval, description: clockifyEntry.description ?? "" }],
          jiraWorklogs: { "PROJ-1": [{ started: interval.start, timeSpentSeconds: 3661, comment }] },
          jiraPostsFail: source === "jira" && outcome === "create-failure",
          clockifyWritesFail: source === "clockify" && outcome === "create-failure",
          jiraDeletesFail: source === "jira" && outcome === "delete-failure",
          clockifyDeletesFail: source === "clockify" && outcome === "delete-failure"
        })
        return Effect.gen(function*() {
          const saved = yield* SavedEntries
          const ledger = yield* SourceLedger
          const expectedScopes = yield* reviewedEntry(expected)
          const result = yield* saved.update({
            expected,
            expectedScopes,
            startMs,
            endMs,
            description: expected.description ?? "",
            ticketKey: "PROJ-2"
          }).pipe(Effect.result)
          const bindings = (yield* ledger.read).bindings
          const deleted = source === "jira" ? fake.world.deletedJiraWorklogs : fake.world.deletedClockifyEntries
          if (outcome === "create-failure") {
            expect(Result.isFailure(result) && result.failure.reason).toBe("provider")
            expect(deleted).toEqual([])
            expect(bindings.map((binding) => binding.entryId)).toEqual([expected.id])
          } else if (outcome === "delete-failure") {
            expect(Result.isFailure(result) && result.failure.reason).toBe("partial")
            expect(Result.isFailure(result) && result.failure.replacement?.ticketKey).toBe("PROJ-2")
            expect(Result.isFailure(result) && result.failure.replacementVerified).toBe(true)
            expect(deleted).toEqual([])
            expect(bindings).toHaveLength(2)
          } else {
            expect(Result.isSuccess(result) && result.success.ticketKey).toBe("PROJ-2")
            expect(deleted).toHaveLength(1)
            expect(bindings).toHaveLength(1)
            expect(bindings[0]?.ticketKey).toBe("PROJ-2")
            expect(bindings[0]?.rowId).toBe(`${localDay(new Date(startMs))}:PROJ-1`)
            expect(bindings[0]?.entryId).not.toBe(expected.id)
          }
        }).pipe(Effect.provide(fake.layer))
      })
    }
  }

  it.effect("retains the original when the Clockify account changes after replacement creation", () => {
    const fake = makeFakeHeadless({
      clockifyEntries: [{ ...interval, description: clockifyEntry.description ?? "" }],
      afterClockifyWrite: (world) => {
        world.clockifyAuth = { ...world.clockifyAuth, workspaceId: "other-workspace" }
      }
    })
    return Effect.gen(function*() {
      const saved = yield* SavedEntries
      const ledger = yield* SourceLedger
      const expectedScopes = yield* reviewedEntry(clockifyEntry)
      const result = yield* saved.update({
        expected: clockifyEntry,
        expectedScopes,
        startMs,
        endMs,
        description: clockifyEntry.description ?? "",
        ticketKey: "PROJ-2"
      }).pipe(Effect.result)
      expect(Result.isFailure(result) && result.failure.reason).toBe("partial")
      expect(Result.isFailure(result) && result.failure.replacement?.ticketKey).toBe("PROJ-2")
      expect(fake.world.deletedClockifyEntries).toEqual([])
      expect((yield* ledger.read).bindings.map((binding) => binding.entryId)).toEqual([
        clockifyEntry.id,
        Result.isFailure(result) ? result.failure.replacement?.id : undefined
      ])
    }).pipe(Effect.provide(fake.layer))
  })

  // Everything the create copied from the original must read back before the original is deleted.
  // The patch applies only to reads of the replacement; the original reads as stored.
  it.effect.each(
    [
      { name: "loses billable", original: {}, patch: { billable: false }, kept: true },
      { name: "gains a project", original: {}, patch: { projectId: "project-other" }, kept: true },
      { name: "gains a task", original: {}, patch: { taskId: "task-other" }, kept: true },
      { name: "gains a tag", original: {}, patch: { tagIds: ["tag-other"] }, kept: true },
      { name: "becomes a break", original: {}, patch: { type: "BREAK" }, kept: true },
      {
        name: "keeps the same tags in another order",
        original: { tagIds: ["tag-b", "tag-a"] },
        patch: { tagIds: ["tag-a", "tag-b"] },
        kept: false
      },
      {
        name: "keeps the same project",
        original: { projectId: "project-1" },
        patch: { projectId: "project-1" },
        kept: false
      }
    ] satisfies ReadonlyArray<{
      readonly name: string
      readonly original: { readonly tagIds?: ReadonlyArray<string>; readonly projectId?: string }
      readonly patch: NonNullable<FakeHeadlessOptions["clockifyExactEntryPatch"]>
      readonly kept: boolean
    }>
  )("retargets Clockify only when the replacement $name as asked", ({ kept, original, patch }) => {
    const readsReplacement = () => fake.world.clockifyRequests.at(-1)?.url.includes("/time-entries/created-") === true
    const fake = makeFakeHeadless({
      clockifyEntries: [{ ...interval, ...original, description: clockifyEntry.description ?? "" }],
      get clockifyExactEntryPatch() {
        return readsReplacement() ? patch : undefined
      }
    })
    return Effect.gen(function*() {
      const saved = yield* SavedEntries
      const result = yield* saved.update({
        expected: clockifyEntry,
        expectedScopes: yield* reviewedEntry(clockifyEntry),
        startMs,
        endMs,
        description: clockifyEntry.description ?? "",
        ticketKey: "PROJ-2"
      }).pipe(Effect.result)
      if (kept) {
        expect(Result.isFailure(result) && result.failure.reason).toBe("partial")
        expect(Result.isFailure(result) && result.failure.replacement?.ticketKey).toBe("PROJ-2")
        expect(Result.isFailure(result) && result.failure.replacementVerified).not.toBe(true)
        expect(fake.world.deletedClockifyEntries).toEqual([])
      } else {
        expect(Result.isSuccess(result) && result.success.ticketKey).toBe("PROJ-2")
        expect(fake.world.deletedClockifyEntries).toEqual([clockifyEntry.id])
      }
    }).pipe(Effect.provide(fake.layer))
  })

  // The comment is compared whole: the same flattened text in another structure, or without its
  // marks, is not the comment that was asked for. An unreadable start keeps the original too.
  it.effect.each(
    [
      {
        name: "drops a mark",
        patch: {
          comment: {
            type: "doc",
            version: 1,
            content: [
              { type: "paragraph", content: [{ type: "text", text: "Hello world" }] },
              { type: "paragraph", content: [{ type: "text", text: "  Next line  " }] }
            ]
          }
        },
        kept: true
      },
      {
        name: "splits a text node",
        patch: {
          comment: {
            type: "doc",
            version: 1,
            content: [
              {
                type: "paragraph",
                content: [
                  { type: "text", text: "Hel" },
                  { type: "text", text: "lo " },
                  { type: "text", text: "world", marks: [{ type: "strong" }] }
                ]
              },
              { type: "paragraph", content: [{ type: "text", text: "  Next line  " }] }
            ]
          }
        },
        kept: true
      },
      { name: "has an unreadable start", patch: { started: "not a date" }, kept: true },
      {
        name: "keeps the comment",
        patch: {
          comment: {
            type: "doc",
            version: 1,
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "Hello " }, {
                  type: "text",
                  text: "world",
                  marks: [{ type: "strong" }]
                }]
              },
              { type: "paragraph", content: [{ type: "text", text: "  Next line  " }] }
            ]
          }
        },
        kept: false
      }
    ] satisfies ReadonlyArray<{
      readonly name: string
      readonly patch: NonNullable<FakeHeadlessOptions["jiraExactWorklogPatch"]>
      readonly kept: boolean
    }>
  )("retargets Jira only when the replacement $name", ({ kept, patch }) => {
    const readsReplacement = () => fake.world.jiraRequests.at(-1)?.url.includes("/issue/PROJ-2/worklog/") === true
    const fake = makeFakeHeadless({
      jiraWorklogs: { "PROJ-1": [{ started: interval.start, timeSpentSeconds: 3661, comment }] },
      get jiraExactWorklogPatch() {
        return readsReplacement() ? patch : undefined
      }
    })
    return Effect.gen(function*() {
      const saved = yield* SavedEntries
      const result = yield* saved.update({
        expected: jiraEntry,
        expectedScopes: yield* reviewedEntry(jiraEntry),
        startMs,
        endMs,
        description: jiraEntry.description ?? "",
        ticketKey: "PROJ-2"
      }).pipe(Effect.result)
      if (kept) {
        expect(Result.isFailure(result) && result.failure.reason).toBe("partial")
        expect(Result.isFailure(result) && result.failure.replacement?.ticketKey).toBe("PROJ-2")
        expect(Result.isFailure(result) && result.failure.replacementVerified).not.toBe(true)
        expect(fake.world.deletedJiraWorklogs).toEqual([])
      } else {
        expect(Result.isSuccess(result) && result.success.ticketKey).toBe("PROJ-2")
        expect(fake.world.deletedJiraWorklogs).toHaveLength(1)
      }
    }).pipe(Effect.provide(fake.layer))
  })

  // A replacement's Jira creation time is a checkpoint only when it reads as a real instant. An
  // unreadable one still binds the replacement, with no checkpoint, and the move completes.
  it.effect.each(
    [
      { name: "a readable", created: "2026-06-23T10:30:00.000+0000", checkpoint: Date.parse("2026-06-23T10:30:00Z") },
      { name: "an unreadable", created: "not a date", checkpoint: undefined }
    ] satisfies ReadonlyArray<
      { readonly name: string; readonly created: string; readonly checkpoint: number | undefined }
    >
  )("binds a Jira replacement with $name creation time", ({ checkpoint, created }) => {
    const readsReplacement = () => fake.world.jiraRequests.at(-1)?.url.includes("/issue/PROJ-2/worklog/") === true
    const fake = makeFakeHeadless({
      jiraWorklogs: { "PROJ-1": [{ started: interval.start, timeSpentSeconds: 3661, comment }] },
      get jiraExactWorklogPatch() {
        return readsReplacement() ? { created } : undefined
      }
    })
    return Effect.gen(function*() {
      const saved = yield* SavedEntries
      const ledger = yield* SourceLedger
      const moved = yield* saved.update({
        expected: jiraEntry,
        expectedScopes: yield* reviewedEntry(jiraEntry),
        startMs,
        endMs,
        description: jiraEntry.description ?? "",
        ticketKey: "PROJ-2"
      })
      const stored = yield* ledger.read
      expect(stored.replacementIntents).toEqual([])
      expect(stored.bindings.map((binding) => [binding.entryId, binding.jiraCreatedAtMs])).toEqual([
        [moved.id, checkpoint]
      ])
    }).pipe(Effect.provide(fake.layer))
  })

  it.effect("reoffers the original evidence after deleting its bound Jira entry", () => {
    const description = `work\n${marker(`${localDay(new Date(startMs))}:PROJ-1`, startMs)}`
    const cwd = `${FAKE_HOME}/dev/work`
    const fake = makeFakeHeadless({
      config: { sessionRoots: [cwd] },
      transcripts: {
        "work/session.jsonl": JSON.stringify({
          type: "user",
          sessionId: "worked",
          cwd,
          gitBranch: "feat/PROJ-1",
          timestamp: interval.start,
          message: { role: "user", content: "Implemented validation" }
        })
      },
      jiraWorklogs: { "PROJ-1": [{ started: interval.start, timeSpentSeconds: 300, comment: description }] }
    })
    return Effect.gen(function*() {
      yield* TestClock.setTime(period.to.getTime())
      const saved = yield* SavedEntries
      const reconcile = yield* ReconcileService
      const expected = yield* jiraRead(description, { endMs: startMs + 300_000 })
      const expectedScopes = yield* reviewedEntry(expected)
      const initial = yield* reconcile.proposeFromSessions(period, { sides: { jira: true, clockify: false } })
      expect(initial.proposals).toEqual([])
      yield* saved.remove({ expected, expectedScopes })
      const refreshed = yield* reconcile.refreshRecordedTime(period, initial)
      expect(refreshed.sourceEntries).toEqual([])
      expect(refreshed.proposals.map((proposal) => proposal.jiraDelta)).toEqual([300])
    }).pipe(Effect.provide(fake.layer))
  })
  it.effect("refuses malformed Jira ADF before any provider update", () => {
    const fake = makeFakeHeadless({
      jiraWorklogs: {
        "PROJ-1": [{
          started: interval.start,
          timeSpentSeconds: 3661,
          comment: { type: "doc", content: [{ type: "text", text: 123 }] }
        }]
      }
    })
    return Effect.gen(function*() {
      const saved = yield* SavedEntries
      const result = yield* saved.update({ expected: jiraEntry, startMs, endMs, description: "changed" }).pipe(
        Effect.result
      )
      expect(Result.isFailure(result) && result.failure.reason).toBe("provider")
      expect(fake.world.updatedJiraWorklogs).toEqual([])
      expect(fake.world.updatedClockifyEntries).toEqual([])
    }).pipe(Effect.provide(fake.layer))
  })

  it.effect("writes link targets, card URLs and media into Jira text, so a changed card changes the fingerprint", () => {
    const comment = (cardUrl: string) => ({
      type: "doc",
      version: 1,
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "see " },
            { type: "inlineCard", attrs: { url: cardUrl } },
            { type: "text", text: " and " },
            { type: "text", text: "docs", marks: [{ type: "link", attrs: { href: "https://docs.example/a" } }] },
            { type: "text", text: " " },
            {
              type: "text",
              text: "https://same.example",
              marks: [{ type: "link", attrs: { href: "https://same.example" } }]
            }
          ]
        },
        { type: "mediaSingle", content: [{ type: "media", attrs: { type: "file", id: "media-1" } }] },
        { type: "blockCard", attrs: {} }
      ]
    })
    // The same document with every object's keys in another order.
    const reordered = (cardUrl: string) => ({
      content: [
        {
          content: [
            { text: "see ", type: "text" },
            { attrs: { url: cardUrl }, type: "inlineCard" },
            { text: " and ", type: "text" },
            { marks: [{ attrs: { href: "https://docs.example/a" }, type: "link" }], text: "docs", type: "text" },
            { text: " ", type: "text" },
            {
              marks: [{ attrs: { href: "https://same.example" }, type: "link" }],
              text: "https://same.example",
              type: "text"
            }
          ],
          type: "paragraph"
        },
        { content: [{ attrs: { id: "media-1", type: "file" }, type: "media" }], type: "mediaSingle" },
        { attrs: {}, type: "blockCard" }
      ],
      version: 1,
      type: "doc"
    })
    const fingerprint = (description: string | null) => entryFingerprint({ endMs, ticketKey: "PROJ-1", description })
    return Effect.gen(function*() {
      const first = yield* jiraWorklogDescription(comment("https://jira.example/browse/PROJ-1"))
      expect(first).toBe(
        "see https://jira.example/browse/PROJ-1 and docs (https://docs.example/a) https://same.example\n[media media-1]\n[card]"
      )
      expect(yield* jiraWorklogDescription(reordered("https://jira.example/browse/PROJ-1"))).toBe(first)
      const moved = yield* jiraWorklogDescription(comment("https://jira.example/browse/PROJ-2"))
      expect(fingerprint(moved)).not.toBe(fingerprint(first))
    })
  })

  it.effect("fingerprints the exact Jira comment: what the description drops still counts, key order does not", () => {
    const comment = (card: string, status: string, timestamp: string) => ({
      type: "doc",
      version: 1,
      content: [{
        type: "paragraph",
        content: [
          { type: "text", text: "review " },
          { type: "inlineCard", attrs: { url: "https://jira.example/browse/PROJ-1", data: { name: card } } },
          { type: "status", attrs: { text: status, color: "green" } },
          { type: "date", attrs: { timestamp } }
        ]
      }]
    })
    const reordered = {
      content: [{
        content: [
          { text: "review ", type: "text" },
          { attrs: { data: { name: "Spec" }, url: "https://jira.example/browse/PROJ-1" }, type: "inlineCard" },
          { attrs: { color: "green", text: "DONE" }, type: "status" },
          { attrs: { timestamp: "1767225600000" }, type: "date" }
        ],
        type: "paragraph"
      }],
      type: "doc",
      version: 1
    }
    const fingerprint = Effect.fn("test.fingerprint")(function*(raw: Parameters<typeof jiraWorklogText>[0]) {
      const text = yield* jiraWorklogText(raw)
      return { description: text.description, fingerprint: entryFingerprint({ endMs, ticketKey: "PROJ-1", ...text }) }
    })
    return Effect.gen(function*() {
      const first = yield* fingerprint(comment("Spec", "DONE", "1767225600000"))
      expect(yield* fingerprint(reordered)).toEqual(first)
      for (
        const changed of [
          comment("Other spec", "DONE", "1767225600000"),
          comment("Spec", "BLOCKED", "1767225600000"),
          comment("Spec", "DONE", "1767312000000")
        ]
      ) {
        const result = yield* fingerprint(changed)
        expect(result.description).toBe(first.description)
        expect(result.fingerprint).not.toBe(first.fingerprint)
      }
    })
  })

  it.effect("keeps a source marker only from typed text, never from a link target, card, media or mention", () => {
    const forged = marker("row-1", startMs)
    const paragraph = (content: ReadonlyArray<Schema.Json>): Schema.Json => ({
      type: "doc",
      version: 1,
      content: [{ type: "paragraph", content }]
    })
    return Effect.gen(function*() {
      for (
        const node of [
          { type: "text", text: "docs", marks: [{ type: "link", attrs: { href: `https://x.example/${forged}` } }] },
          { type: "inlineCard", attrs: { url: forged } },
          { type: "media", attrs: { id: forged } },
          { type: "mention", attrs: { text: forged } },
          { type: "emoji", attrs: { shortName: forged } }
        ]
      ) {
        const description = yield* jiraWorklogDescription(paragraph([node]))
        expect(markers(description ?? "")).toEqual([])
      }
      const typed = yield* jiraWorklogDescription(paragraph([{ type: "text", text: forged }]))
      expect(markers(typed ?? "")).toEqual([forged])
    })
  })

  it.effect("reads ADF mention and emoji labels with exact whitespace and preserves raw ADF on time-only edits", () => {
    const richComment = {
      type: "doc",
      version: 1,
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "  Discussed " },
            { type: "text", text: "with ", marks: [{ type: "strong" }] },
            { type: "mention", attrs: { id: "account", text: "@Owner" } },
            { type: "emoji", attrs: { shortName: ":thumbsup:", text: "👍" } },
            { type: "hardBreak" },
            { type: "emoji", attrs: { id: "custom", shortName: ":shipit:" } },
            { type: "text", text: "  " }
          ]
        },
        { type: "paragraph", content: [] },
        { type: "paragraph", content: [{ type: "text", text: "  Done  " }] },
        {
          type: "paragraph",
          content: [{ type: "mention", attrs: { id: "unlabelled" } }, { type: "emoji", attrs: { id: "unlabelled" } }]
        }
      ]
    }
    const description = "  Discussed with @Owner👍\n:shipit:  \n\n  Done  \n[mention][emoji]"
    const fake = makeFakeHeadless({
      jiraWorklogs: {
        "PROJ-1": [{
          started: interval.start,
          timeSpentSeconds: 3661,
          comment: richComment
        }]
      }
    })
    return Effect.gen(function*() {
      const reconcile = yield* ReconcileService
      const rows = yield* reconcile.compare(period, { sides: { jira: true, clockify: false } })
      expect(rows[0]?.intervals[0]?.entry?.description).toBe(description)
      const saved = yield* SavedEntries
      const actual = yield* saved.update({
        expected: yield* jiraRead(richComment),
        startMs,
        endMs: endMs + 1000,
        description
      })
      expect(actual.description).toBe(description)
      expect(fake.world.updatedJiraWorklogs[0]?.payload).not.toHaveProperty("comment")
      const jira = yield* JiraApiClient
      expect((yield* jira.getWorklog("PROJ-1", "wl-0", undefined)).comment).toEqual(richComment)
    }).pipe(Effect.provide(fake.layer))
  })

  it.effect("retains separate keyed and unlinked session windows through refresh", () => {
    const cwd = `${FAKE_HOME}/dev/work`
    const transcript = (sessionId: string, gitBranch: string | null, atMs: number) =>
      JSON.stringify({
        type: "user",
        sessionId,
        cwd,
        gitBranch,
        timestamp: new Date(atMs).toISOString(),
        message: { role: "user", content: "Implemented validation" }
      })
    const fake = makeFakeHeadless({
      config: { sessionRoots: [cwd] },
      transcripts: {
        "project/keyed.jsonl": transcript("keyed", "feat/PROJ-1", startMs),
        "project/unkeyed.jsonl": transcript("unkeyed", null, endMs)
      }
    })
    return Effect.gen(function*() {
      yield* TestClock.setTime(period.to.getTime())
      const reconcile = yield* ReconcileService
      const report = yield* reconcile.proposeFromSessions(period, { attribution: "deterministic" })
      expect(report.sessionEvidence).toEqual([
        { sessionId: "keyed", ticketKey: "PROJ-1", spans: [{ startMs, endMs: startMs + 300_000 }] },
        { sessionId: "unkeyed", ticketKey: null, spans: [{ startMs: endMs, endMs: endMs + 300_000 }] }
      ])
      expect((yield* reconcile.refreshRecordedTime(period, report)).sessionEvidence).toEqual(report.sessionEvidence)
    }).pipe(Effect.provide(fake.layer))
  })

  it.effect("retains entire keyed and unkeyed Clockify entries across midnight slices, and exact Jira ADF text", () => {
    const start = "2026-06-23T23:30:00-04:00"
    const end = "2026-06-24T00:30:00-04:00"
    const fake = makeFakeHeadless({
      clockifyEntries: [{ start, end, description: "[PROJ-1]  exact\ntext  " }, { start, end, description: "unkeyed" }],
      jiraWorklogs: { "PROJ-1": [{ started: interval.start, timeSpentSeconds: 3661, comment }] }
    })
    return Effect.gen(function*() {
      const reconcile = yield* ReconcileService
      const report = yield* reconcile.proposeFromSessions(period, { attribution: "deterministic" })
      const keyed = report.recorded.flatMap((row) => row.intervals).filter((entry) => entry.source === "clockify")
      expect(keyed).toHaveLength(2)
      expect(keyed[0]?.entry).toEqual(keyed[1]?.entry)
      expect(keyed[0]?.entry).toMatchObject({
        startMs: new Date(start).getTime(),
        endMs: new Date(end).getTime(),
        description: "[PROJ-1]  exact\ntext  "
      })
      expect(report.unlinkedClockify).toHaveLength(2)
      expect(report.unlinkedClockify[0]?.entry).toEqual(report.unlinkedClockify[1]?.entry)
      expect(report.recorded.flatMap((row) => row.intervals).find((entry) => entry.source === "jira")?.entry).toEqual(
        jiraEntry
      )
      const refreshed = yield* reconcile.refreshRecordedTime(period, report)
      expect(refreshed.unlinkedClockify[0]?.entry).toEqual(report.unlinkedClockify[0]?.entry)
      expect(refreshed.sessionEvidence).toEqual(report.sessionEvidence)
    }).pipe(Effect.provide(fake.layer))
  })

  it.effect("updates only unkeyed Clockify, preserving project/task/tags/billable and seconds", () => {
    const fake = makeFakeHeadless({
      clockifyEntries: [{
        ...interval,
        description: clockifyEntry.description ?? "",
        projectId: "project",
        taskId: "task",
        tagIds: ["tag"],
        billable: false
      }]
    })
    return Effect.gen(function*() {
      const saved = yield* SavedEntries
      const result = yield* saved.update({
        expected: clockifyEntry,
        startMs,
        endMs: endMs + 1000,
        description: "  changed\nexact  "
      })
      expect(result).toEqual({ ...clockifyEntry, endMs: endMs + 1000, description: "  changed\nexact  " })
      expect(fake.world.updatedClockifyEntries[0]?.payload).toMatchObject({
        projectId: "project",
        taskId: "task",
        tagIds: ["tag"],
        billable: false
      })
      expect(fake.world.createdClockifyEntries).toEqual([])
      expect(fake.world.updatedJiraWorklogs).toEqual([])
      const stale = yield* saved.update({ expected: clockifyEntry, startMs, endMs, description: "stale" }).pipe(
        Effect.result
      )
      expect(Result.isFailure(stale) && stale.failure.reason).toBe("conflict")
      expect(fake.world.updatedClockifyEntries).toHaveLength(1)
    }).pipe(Effect.provide(fake.layer))
  })

  it.effect("updates Jira seconds without replacing long ADF, visibility or estimates; never creates", () => {
    const description = "long ".repeat(2000)
    const longComment = {
      type: "doc",
      version: 1,
      content: [{ type: "paragraph", content: [{ type: "text", text: description }] }]
    }
    const fake = makeFakeHeadless({
      jiraWorklogs: {
        "PROJ-1": [{
          started: interval.start,
          timeSpentSeconds: 3661,
          comment: longComment,
          visibility: { type: "group", value: "team" }
        }]
      }
    })
    return Effect.gen(function*() {
      const saved = yield* SavedEntries
      const expected = yield* jiraRead(longComment)
      const result = yield* saved.update({ expected, startMs, endMs: endMs + 2000, description })
      expect(result).toEqual({ ...expected, endMs: endMs + 2000 })
      expect(fake.world.updatedJiraWorklogs[0]).toMatchObject({
        adjustEstimate: "leave",
        payload: { timeSpentSeconds: 3663 }
      })
      expect(fake.world.updatedJiraWorklogs[0]?.payload).not.toHaveProperty("comment")
      expect(fake.world.updatedJiraWorklogs[0]?.payload).not.toHaveProperty("visibility")
      expect(fake.world.jiraWorklogs).toEqual([])
      expect(fake.world.updatedClockifyEntries).toEqual([])
      const result2 = yield* saved.update({
        expected: result,
        startMs,
        endMs: result.endMs,
        description: "new\n  exact  "
      })
      expect(result2.description).toBe("new\n  exact  ")
    }).pipe(Effect.provide(fake.layer))
  })

  it.effect("refuses another owner, running and deleted entries without writes", () => {
    const fake = makeFakeHeadless({
      clockifyEntries: [
        { ...interval, description: clockifyEntry.description ?? "", userId: "someone-else" },
        { start: interval.start, description: "running" }
      ],
      jiraWorklogs: {
        "PROJ-1": [{ started: interval.start, timeSpentSeconds: 3661, author: { accountId: "someone-else" } }]
      }
    })
    return Effect.gen(function*() {
      const saved = yield* SavedEntries
      for (
        const expected of [
          clockifyEntry,
          { ...clockifyEntry, id: "existing-1" },
          { ...clockifyEntry, id: "deleted" },
          jiraEntry,
          { ...jiraEntry, id: "deleted" }
        ]
      ) {
        const result = yield* saved.update({ expected, startMs, endMs, description: "changed" }).pipe(Effect.result)
        expect(Result.isFailure(result) && result.failure.reason).toBe("conflict")
      }
      expect(fake.world.updatedClockifyEntries).toEqual([])
      expect(fake.world.updatedJiraWorklogs).toEqual([])
    }).pipe(Effect.provide(fake.layer))
  })

  it.effect("rejects invalid times and Jira sub-minute changes, while allowing description-only legacy short entries", () => {
    const fake = makeFakeHeadless({ jiraWorklogs: { "PROJ-1": [{ started: interval.start, timeSpentSeconds: 30 }] } })
    return Effect.gen(function*() {
      const saved = yield* SavedEntries
      for (const end of [startMs, startMs + 59_000, startMs + 60_001, Number.NaN]) {
        const result = yield* saved.update({ expected: jiraEntry, startMs, endMs: end, description: "x" }).pipe(
          Effect.result
        )
        expect(Result.isFailure(result) && result.failure.reason).toBe("validation")
      }
      const short = { ...jiraBase, endMs: startMs + 30_000, description: null }
      expect((yield* saved.update({ expected: short, startMs, endMs: short.endMs, description: "note" })).endMs).toBe(
        short.endMs
      )
    }).pipe(Effect.provide(fake.layer))
  })

  it.effect("holds the permit across read and update so simultaneous stale writes cannot both save", () => {
    const fake = makeFakeHeadless({ clockifyEntries: [{ ...interval, description: clockifyEntry.description ?? "" }] })
    return Effect.gen(function*() {
      const original = yield* ClockifyApiClient
      const reachedUpdate = yield* Deferred.make<void>()
      const releaseUpdate = yield* Deferred.make<void>()
      const client = ClockifyApiClient.of({
        ...original,
        updateTimeEntry: (...args) =>
          Effect.gen(function*() {
            yield* Deferred.succeed(reachedUpdate, undefined)
            yield* Deferred.await(releaseUpdate)
            return yield* original.updateTimeEntry(...args)
          })
      })
      yield* Effect.gen(function*() {
        const saved = yield* SavedEntries
        const input = { expected: clockifyEntry, startMs, endMs, description: "first" }
        const first = yield* saved.update(input).pipe(Effect.forkChild)
        yield* Deferred.await(reachedUpdate)
        const second = yield* saved.update({ ...input, description: "second" }).pipe(Effect.result, Effect.forkChild)
        yield* Effect.yieldNow
        yield* Deferred.succeed(releaseUpdate, undefined)
        yield* Fiber.join(first)
        const result = yield* Fiber.join(second)
        expect(Result.isFailure(result) && result.failure.reason).toBe("conflict")
        expect(fake.world.updatedClockifyEntries).toHaveLength(1)
      }).pipe(Effect.provide(savedLayer.pipe(Layer.provide(Layer.succeed(ClockifyApiClient, client)), Layer.fresh)))
    }).pipe(Effect.provide(fake.layer))
  })
})
