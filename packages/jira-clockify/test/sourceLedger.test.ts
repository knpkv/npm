import { expect, it } from "@effect/vitest"
import { Context, Deferred, Effect, Fiber, Layer } from "effect"
import { type SourceIdentity, SourceLedger, type SourceWindow } from "../src/services/SourceLedger.js"
import { FAKE_HOME, FAKE_USER_ID, FAKE_WORKSPACE_ID, makeFakeHeadless } from "../src/testing/fakeHeadless.js"

const file = `${FAKE_HOME}/.jcf/source-consumption.v1.json`
const lock = `${file}.lock`
const identity: SourceIdentity = {
  provider: "clockify",
  scope: JSON.stringify(["clockify-v3", "https://api.clockify.me/api", FAKE_WORKSPACE_ID, FAKE_USER_ID]),
  rowId: "2026-07-01:PROJ-1",
  sourceStartMs: 1_000,
  startMs: 1_000,
  endMs: 1_801_000,
  seconds: 1_800,
  ticketKey: "PROJ-2"
}

const withLedger = <A, E>(
  fake: ReturnType<typeof makeFakeHeadless>,
  use: (ledger: SourceLedger["Service"]) => Effect.Effect<A, E>
) =>
  Effect.scoped(Effect.gen(function*() {
    const context = yield* Layer.build(fake.sourceLedgerLayer)
    return yield* use(Context.get(context, SourceLedger))
  }))

it.effect("copies a replacement claim before deletion and releases only the exact provider entry scope", () => {
  const fake = makeFakeHeadless()
  return withLedger(fake, (ledger) =>
    Effect.gen(function*() {
      const foreign = { ...identity, scope: "foreign-account" }
      yield* ledger.ensureWindow(
        { provider: foreign.provider, scope: foreign.scope, fromMs: 0, toMs: 2_000_000 },
        [],
        []
      )
      yield* ledger.reserve(identity)
      yield* ledger.bind(identity, "old")
      yield* ledger.reserve(foreign)
      yield* ledger.bind(foreign, "old")
      const entry = { provider: identity.provider, scope: identity.scope, entryId: "old" }
      yield* ledger.copyEntry(entry, { entryId: "new", ticketKey: "PROJ-9" })
      const copied = (yield* ledger.read).bindings
      expect(copied).toHaveLength(3)
      expect(copied.find((binding) => binding.entryId === "new")).toEqual({
        ...identity,
        ticketKey: "PROJ-9",
        entryId: "new"
      })
      yield* ledger.removeEntry(entry)
      expect((yield* ledger.read).bindings).toEqual([{ ...foreign, entryId: "old" }, {
        ...identity,
        ticketKey: "PROJ-9",
        entryId: "new"
      }])
    }))
})

it.effect("persists a pending write and its provider binding across service restarts", () => {
  const first = makeFakeHeadless()
  return Effect.gen(function*() {
    yield* withLedger(first, (ledger) =>
      Effect.gen(function*() {
        yield* ledger.reserve(identity)
        expect((yield* ledger.read).pending).toHaveLength(1)
        yield* ledger.bind(identity, "provider-entry-1")
      }))

    const restarted = makeFakeHeadless({ writtenFiles: first.world.writtenFiles })
    yield* withLedger(restarted, (ledger) =>
      Effect.gen(function*() {
        const stored = yield* ledger.read
        expect(stored.pending).toEqual([])
        expect(stored.bindings).toEqual([{ ...identity, entryId: "provider-entry-1" }])
      }))
  })
})

it.effect("persists a replacement hold across restart and blocks only that provider account", () => {
  const first = makeFakeHeadless()
  const request = {
    provider: identity.provider,
    scope: identity.scope,
    entryId: "ordinary-original",
    originalTicketKey: "PROJ-1",
    ticketKey: "PROJ-2",
    startMs: identity.startMs,
    endMs: identity.endMs,
    description: "replacement description"
  }
  return Effect.gen(function*() {
    yield* withLedger(first, (ledger) =>
      Effect.gen(function*() {
        yield* ledger.reserveReplacement(request)
        expect((yield* Effect.flip(ledger.reserve(identity))).message).toContain("replacement")
        expect((yield* Effect.flip(ledger.reserveReplacement(request))).message).toContain("unresolved")
        yield* ledger.identifyReplacement(request, "replacement-id")
      }))
    const restarted = makeFakeHeadless({ writtenFiles: first.world.writtenFiles })
    yield* withLedger(restarted, (ledger) =>
      Effect.gen(function*() {
        expect((yield* ledger.read).replacementIntents).toEqual([{
          _tag: "Pending",
          ...request,
          replacementId: "replacement-id"
        }])
        expect((yield* Effect.flip(ledger.reserve(identity))).message).toContain("replacement")
        const foreign = { ...identity, scope: "other-workspace" }
        yield* ledger.ensureWindow(
          { provider: foreign.provider, scope: foreign.scope, fromMs: 0, toMs: 2_000_000 },
          [],
          []
        )
        yield* ledger.reserve(foreign)
        expect((yield* ledger.read).pending).toEqual([foreign])
      }))
  })
})

it.effect("keeps a Jira provider-created checkpoint with the exact binding across restart", () => {
  const jiraIdentity: SourceIdentity = {
    ...identity,
    provider: "jira",
    scope: JSON.stringify(["cloud-synthetic", "account-synthetic"])
  }
  const first = makeFakeHeadless({ writtenFiles: {} })
  return Effect.gen(function*() {
    yield* withLedger(first, (ledger) =>
      Effect.gen(function*() {
        const window: SourceWindow = {
          provider: "jira",
          scope: jiraIdentity.scope,
          fromMs: 0,
          toMs: 2_000_000
        }
        yield* ledger.ensureWindow(window, [], [])
        yield* ledger.reserve(jiraIdentity)
        yield* ledger.bind(jiraIdentity, "12345", 1_780_000_000_000)
      }))
    const restarted = makeFakeHeadless({ writtenFiles: first.world.writtenFiles })
    yield* withLedger(restarted, (ledger) =>
      Effect.gen(function*() {
        const stored = yield* ledger.read
        expect(stored.version).toBe(5)
        expect(stored.pending).toEqual([])
        expect(stored.bindings).toEqual([{
          ...jiraIdentity,
          entryId: "12345",
          jiraCreatedAtMs: 1_780_000_000_000
        }])
      }))
  })
})

it.effect("migrates old bindings without inventing a Jira checkpoint or releasing pending writes", () => {
  const oldBinding = { ...identity, provider: "jira", entryId: "12345" }
  const pending = { ...identity, provider: "jira", rowId: "pending-synthetic" }
  const original = JSON.stringify({
    version: 3,
    reviewedWindows: [],
    pending: [pending],
    bindings: [oldBinding],
    observedUnbound: []
  })
  const fake = makeFakeHeadless({ writtenFiles: { [file]: original } })
  return withLedger(fake, (ledger) =>
    Effect.gen(function*() {
      const loaded = yield* ledger.read
      expect(loaded.version).toBe(5)
      expect(loaded.bindings).toEqual([oldBinding])
      expect(loaded.pending).toEqual([pending])
      expect(fake.world.writtenFiles[file]).toBe(original)
    }))
})

it.effect("rejects fabricated or cross-provider checkpoints without clearing the pending write", () => {
  const fake = makeFakeHeadless({ writtenFiles: {} })
  return withLedger(fake, (ledger) =>
    Effect.gen(function*() {
      const window: SourceWindow = {
        provider: "clockify",
        scope: identity.scope,
        fromMs: 0,
        toMs: 2_000_000
      }
      yield* ledger.ensureWindow(window, [], [])
      yield* ledger.reserve(identity)
      const before = fake.world.writtenFiles[file]
      for (const timestamp of [1_780_000_000_000, Number.MAX_SAFE_INTEGER + 1]) {
        expect((yield* Effect.result(ledger.bind(identity, "synthetic-entry", timestamp)))._tag).toBe("Failure")
        expect(fake.world.writtenFiles[file]).toBe(before)
      }
      expect((yield* ledger.read).pending).toEqual([identity])
    }))
})

it.effect("a failed checkpointed bind leaves the confirmed remote write pending for manual recovery", () => {
  const jiraIdentity: SourceIdentity = {
    ...identity,
    provider: "jira",
    scope: JSON.stringify(["cloud-synthetic", "account-synthetic"])
  }
  const first = makeFakeHeadless({ writtenFiles: {} })
  return Effect.gen(function*() {
    yield* withLedger(first, (ledger) =>
      Effect.gen(function*() {
        yield* ledger.ensureWindow(
          {
            provider: "jira",
            scope: jiraIdentity.scope,
            fromMs: 0,
            toMs: 2_000_000
          },
          [],
          []
        )
        yield* ledger.reserve(jiraIdentity)
      }))
    const before = first.world.writtenFiles[file]
    const failed = makeFakeHeadless({
      writtenFiles: first.world.writtenFiles,
      unwritablePaths: [`${file}.tmp`]
    })
    yield* withLedger(failed, (ledger) =>
      Effect.gen(function*() {
        expect((yield* Effect.result(ledger.bind(jiraIdentity, "12345", 1_780_000_000_000)))._tag)
          .toBe("Failure")
        expect(failed.world.writtenFiles[file]).toBe(before)
        expect((yield* ledger.read).pending).toEqual([jiraIdentity])
      }))
  })
})

it.effect("holds legacy Clockify evidence without discarding unrelated Jira or new-scope state", () => {
  const oldScope = JSON.stringify([FAKE_WORKSPACE_ID, FAKE_USER_ID])
  const legacy = JSON.stringify({
    version: 2,
    reviewedWindows: [{ provider: "clockify", scope: oldScope, fromMs: 0, toMs: 2_000_000 }],
    observedUnbound: [],
    pending: [],
    bindings: []
  })
  const fake = makeFakeHeadless({ writtenFiles: { [file]: legacy } })
  return withLedger(fake, (ledger) =>
    Effect.gen(function*() {
      expect((yield* Effect.flip(ledger.assertNoLegacyClockify(oldScope))).message).toContain("manual")
      expect((yield* Effect.flip(ledger.reserve(identity, oldScope))).message).toContain("manual")
      expect(fake.world.writtenFiles[file]).toBe(legacy)
      expect((yield* ledger.read).reviewedWindows[0]?.scope).toBe(oldScope)
    }))
})

it.effect("preserves all four legacy Clockify evidence classes through a strict v2 read and failed v3 write", () => {
  const oldScope = JSON.stringify([FAKE_WORKSPACE_ID, FAKE_USER_ID])
  const oldIdentity = { ...identity, scope: oldScope }
  const window = { provider: "clockify", scope: oldScope, fromMs: 0, toMs: 2_000_000 }
  const stored = JSON.stringify({
    version: 2,
    reviewedWindows: [window],
    observedUnbound: [{ provider: "clockify", scope: oldScope, entryId: "ordinary-old", startMs: 1_000 }],
    pending: [oldIdentity],
    bindings: [{ ...oldIdentity, entryId: "bound-old" }]
  })
  const fake = makeFakeHeadless({ writtenFiles: { [file]: stored }, unwritablePaths: [`${file}.tmp`] })
  return withLedger(fake, (ledger) =>
    Effect.gen(function*() {
      const loaded = yield* ledger.read
      expect(loaded.version).toBe(5)
      expect(loaded.reviewedWindows).toEqual([window])
      expect(loaded.observedUnbound).toHaveLength(1)
      expect(loaded.pending).toEqual([oldIdentity])
      expect(loaded.bindings).toHaveLength(1)
      expect((yield* Effect.flip(ledger.assertNoLegacyClockify(oldScope))).message).toContain("manual")
      expect((yield* Effect.flip(ledger.reserve(identity, oldScope))).message).toContain("manual")
      expect(fake.world.writtenFiles[file]).toBe(stored)
      expect(fake.world.writtenFiles[`${file}.tmp`]).toBeUndefined()
    }))
})

it.effect("holds legacy pending and binding records even without a reviewed window", () =>
  Effect.gen(function*() {
    const oldScope = JSON.stringify([FAKE_WORKSPACE_ID, FAKE_USER_ID])
    const fields: ReadonlyArray<"pending" | "bindings"> = ["pending", "bindings"]
    for (const field of fields) {
      const oldIdentity = { ...identity, scope: oldScope }
      const stored = JSON.stringify({
        version: 2,
        reviewedWindows: [],
        observedUnbound: [],
        pending: field === "pending" ? [oldIdentity] : [],
        bindings: field === "bindings" ? [{ ...oldIdentity, entryId: "bound-old" }] : []
      })
      const fake = makeFakeHeadless({ writtenFiles: { [file]: stored } })
      yield* withLedger(fake, (ledger) =>
        Effect.gen(function*() {
          expect((yield* Effect.flip(ledger.assertNoLegacyClockify(oldScope))).message).toContain("manual")
          expect(fake.world.writtenFiles[file]).toBe(stored)
        }))
    }
  }))

it.effect("does not repeat a pending remote write or treat malformed storage as empty", () => {
  const fake = makeFakeHeadless()
  return withLedger(fake, (ledger) =>
    Effect.gen(function*() {
      yield* ledger.reserve(identity)
      expect((yield* Effect.flip(ledger.reserve(identity)))._tag).toBe("SourceLedgerError")
      fake.world.writtenFiles[file] = "{invalid"
      expect((yield* Effect.flip(ledger.read))._tag).toBe("SourceLedgerError")
    }))
})

it.effect("first-run migration refuses unmarked provider history and accepts only verified markers", () => {
  const fake = makeFakeHeadless({ writtenFiles: {} })
  return withLedger(fake, (ledger) =>
    Effect.gen(function*() {
      const window: SourceWindow = { provider: "clockify", scope: identity.scope, fromMs: 0, toMs: 10_000_000 }
      const observed = [{ entryId: "legacy-entry", startMs: identity.startMs }]
      expect((yield* Effect.flip(ledger.ensureWindow(window, observed, [])))._tag).toBe("SourceLedgerError")
      expect(fake.world.writtenFiles[file]).toBeUndefined()
      expect(
        (yield* Effect.flip(ledger.ensureWindow(window, [{ entryId: "invalid-duration", startMs: identity.startMs }], [{
          ...identity,
          seconds: 1,
          entryId: "invalid-duration"
        }]))).message
      ).toContain("Invalid consumption ledger update")
      expect(fake.world.writtenFiles[file]).toBeUndefined()
      yield* ledger.ensureWindow(window, observed, [{ ...identity, entryId: "legacy-entry" }])
      expect((yield* ledger.read).bindings).toEqual([{ ...identity, entryId: "legacy-entry" }])
      expect((yield* ledger.read).reviewedWindows).toEqual([window])
    }))
})

it.effect("extends verified coverage for later ordinary entries but rejects new unmarked old-prefix history", () => {
  const fake = makeFakeHeadless({ writtenFiles: {} })
  return withLedger(fake, (ledger) =>
    Effect.gen(function*() {
      const first: SourceWindow = { provider: "clockify", scope: identity.scope, fromMs: 0, toMs: 2_000_000 }
      const extended: SourceWindow = { ...first, toMs: 4_000_000 }
      const marker = { ...identity, entryId: "legacy-entry" }
      const prior = { entryId: marker.entryId, startMs: identity.startMs }
      yield* ledger.ensureWindow(first, [prior], [marker])
      expect(
        (yield* Effect.flip(ledger.ensureWindow({ ...first, fromMs: -1_000_000 }, [
          prior,
          { entryId: "older-unmarked-entry", startMs: -500_000 }
        ], [marker]))).message
      ).toContain("manual review")
      const later = { entryId: "ordinary-later-entry", startMs: 3_000_000 }
      yield* ledger.ensureWindow(extended, [prior, later], [marker])
      expect((yield* ledger.read).reviewedWindows).toEqual([first, extended])
      expect((yield* ledger.read).observedUnbound).toEqual([{
        provider: "clockify",
        scope: identity.scope,
        ...later
      }])
      expect(
        (yield* Effect.flip(ledger.ensureWindow({ ...first, fromMs: 5_000_000, toMs: 7_000_000 }, [
          { entryId: "unreviewed-gap-tail", startMs: 6_000_000 }
        ], []))).message
      ).toContain("manual review")
      const another = { ...extended, toMs: 5_000_000 }
      yield* ledger.ensureWindow(another, [prior, later], [marker])
      yield* ledger.ensureWindow({ ...first, fromMs: 1_000_000 }, [prior, later], [marker])
      expect(
        (yield* Effect.flip(ledger.ensureWindow({ ...another, toMs: 6_000_000 }, [
          prior,
          later,
          { entryId: "ambiguous-old-entry", startMs: 1_500_000 }
        ], [marker]))).message
      ).toContain("manual review")
    }))
})

it.effect("remembers an ordinary tail across restart and overlapping extensions without admitting a backdated entry", () => {
  const first = makeFakeHeadless({ writtenFiles: {} })
  const marker = { ...identity, entryId: "marked-entry" }
  const marked = { entryId: marker.entryId, startMs: identity.startMs }
  const ordinary = { entryId: "ordinary-entry", startMs: 3_000_000 }
  const initial: SourceWindow = { provider: "clockify", scope: identity.scope, fromMs: 0, toMs: 2_000_000 }
  return Effect.gen(function*() {
    yield* withLedger(first, (ledger) =>
      Effect.gen(function*() {
        yield* ledger.ensureWindow(initial, [marked], [marker])
        yield* ledger.ensureWindow({ ...initial, toMs: 4_000_000 }, [marked, ordinary], [marker])
      }))
    const restarted = makeFakeHeadless({ writtenFiles: first.world.writtenFiles })
    yield* withLedger(restarted, (ledger) =>
      Effect.gen(function*() {
        yield* ledger.ensureWindow({ ...initial, fromMs: 1_000_000, toMs: 5_000_000 }, [marked, ordinary], [marker])
        expect((yield* ledger.read).observedUnbound).toEqual([{
          provider: "clockify",
          scope: identity.scope,
          ...ordinary
        }])
        const before = restarted.world.writtenFiles[file]
        const newlyBackdated = { entryId: "new-backdated-entry", startMs: 3_500_000 }
        expect(
          (yield* Effect.flip(ledger.ensureWindow({ ...initial, toMs: 6_000_000 }, [
            marked,
            ordinary,
            newlyBackdated
          ], [marker]))).message
        ).toContain("manual review")
        expect(restarted.world.writtenFiles[file]).toBe(before)
        expect(
          (yield* Effect.flip(ledger.ensureWindow({ ...initial, toMs: 6_000_000 }, [
            marked,
            { ...ordinary, startMs: 3_100_000 }
          ], [marker]))).message
        ).toContain("manual review")
        expect(restarted.world.writtenFiles[file]).toBe(before)
        yield* ledger.ensureWindow({ ...initial, toMs: 6_000_000 }, [marked, ordinary, {
          entryId: "new-forward-tail",
          startMs: 5_500_000
        }], [marker])
        expect((yield* ledger.read).observedUnbound).toHaveLength(2)
      }))
  })
})

it.effect("keeps ordinary observations separate by provider and account", () => {
  const fake = makeFakeHeadless({ writtenFiles: {} })
  const clockify: SourceWindow = { provider: "clockify", scope: identity.scope, fromMs: 0, toMs: 2_000_000 }
  const anotherAccount: SourceWindow = { ...clockify, scope: "synthetic-other-account" }
  const jira: SourceWindow = { ...clockify, provider: "jira", scope: "synthetic-jira-account" }
  const prior = { entryId: "shared-provider-id", startMs: 1_000 }
  return withLedger(fake, (ledger) =>
    Effect.gen(function*() {
      yield* ledger.ensureWindow(clockify, [prior], [{ ...identity, entryId: prior.entryId }])
      yield* ledger.ensureWindow({ ...clockify, toMs: 4_000_000 }, [prior, {
        entryId: "ordinary-tail",
        startMs: 3_000_000
      }], [{ ...identity, entryId: prior.entryId }])
      for (const other of [anotherAccount, jira]) {
        expect((yield* Effect.flip(ledger.ensureWindow(other, [prior], []))).message).toContain("manual review")
      }
      expect((yield* ledger.read).observedUnbound).toEqual([{
        provider: "clockify",
        scope: identity.scope,
        entryId: "ordinary-tail",
        startMs: 3_000_000
      }])
    }))
})

it.effect("migrates strict v1 state on a successful write without inventing earlier ordinary IDs", () => {
  const initial: SourceWindow = { provider: "clockify", scope: identity.scope, fromMs: 0, toMs: 2_000_000 }
  const marker = { ...identity, entryId: "marked-entry" }
  const v1 = JSON.stringify({ version: 1, reviewedWindows: [initial], pending: [identity], bindings: [marker] })
  const fake = makeFakeHeadless({ writtenFiles: { [file]: v1 } })
  return withLedger(fake, (ledger) =>
    Effect.gen(function*() {
      const loaded = yield* ledger.read
      expect(loaded.version).toBe(5)
      expect(loaded.observedUnbound).toEqual([])
      expect(fake.world.writtenFiles[file]).toBe(v1)
      expect(
        (yield* Effect.flip(ledger.ensureWindow({ ...initial, toMs: 4_000_000 }, [
          { entryId: marker.entryId, startMs: identity.startMs },
          { entryId: "unknown-old-entry", startMs: 1_500_000 }
        ], [marker]))).message
      ).toContain("manual review")
      expect(fake.world.writtenFiles[file]).toBe(v1)
      yield* ledger.ensureWindow({ ...initial, toMs: 4_000_000 }, [
        { entryId: marker.entryId, startMs: identity.startMs },
        { entryId: "ordinary-tail", startMs: 3_000_000 }
      ], [marker])
      const migrated = yield* ledger.read
      expect(migrated.version).toBe(5)
      expect(migrated.pending).toEqual([identity])
      expect(migrated.bindings).toEqual([marker])
      expect(migrated.observedUnbound).toEqual([{
        provider: "clockify",
        scope: identity.scope,
        entryId: "ordinary-tail",
        startMs: 3_000_000
      }])
    }))
})

it.effect("does not admit a forward tail if v2-to-v3 migration cannot persist", () => {
  const initial: SourceWindow = { provider: "clockify", scope: identity.scope, fromMs: 0, toMs: 2_000_000 }
  const marker = { ...identity, entryId: "marked-entry" }
  const v2 = JSON.stringify({
    version: 2,
    reviewedWindows: [initial],
    pending: [],
    bindings: [marker],
    observedUnbound: []
  })
  const fake = makeFakeHeadless({
    writtenFiles: { [file]: v2 },
    unwritablePaths: [`${file}.tmp`]
  })
  return withLedger(fake, (ledger) =>
    Effect.gen(function*() {
      const result = yield* Effect.flip(ledger.ensureWindow({ ...initial, toMs: 4_000_000 }, [
        { entryId: marker.entryId, startMs: identity.startMs },
        { entryId: "ordinary-tail", startMs: 3_000_000 }
      ], [marker]))
      expect(result._tag).toBe("SourceLedgerError")
      expect(fake.world.writtenFiles[file]).toBe(v2)
      expect(fake.world.writtenFiles[`${file}.tmp`]).toBeUndefined()
      expect((yield* Effect.flip(ledger.reserve({ ...identity, startMs: 3_000_000, endMs: 4_800_000 })))._tag)
        .toBe("SourceLedgerError")
    }))
})

it.effect("leaves an interrupted migration for manual recovery instead of trusting its temporary bytes", () => {
  const initial: SourceWindow = { provider: "jira", scope: "synthetic-account", fromMs: 0, toMs: 2_000_000 }
  const v1 = JSON.stringify({ version: 1, reviewedWindows: [initial], pending: [], bindings: [] })
  const fake = makeFakeHeadless({ writtenFiles: { [file]: v1 }, unwritablePaths: [file] })
  return withLedger(fake, (ledger) =>
    Effect.gen(function*() {
      expect(
        (yield* Effect.flip(ledger.ensureWindow({ ...initial, toMs: 4_000_000 }, [
          { entryId: "ordinary-tail", startMs: 3_000_000 }
        ], [])))._tag
      ).toBe("SourceLedgerError")
      expect(fake.world.writtenFiles[file]).toBe(v1)
      expect(fake.world.writtenFiles[`${file}.tmp`]).toBeDefined()
      expect((yield* Effect.flip(ledger.ensureWindow({ ...initial, toMs: 4_000_000 }, [], [])))._tag)
        .toBe("SourceLedgerError")
      expect(fake.world.writtenFiles[file]).toBe(v1)
    }))
})

it.effect("recovers a dead lock holder without clearing pending source intent", () => {
  const pending = { version: 1, reviewedWindows: [], pending: [identity], bindings: [] }
  const fake = makeFakeHeadless({
    pidNamespaceInode: 777,
    writtenFiles: {
      [file]: JSON.stringify(pending),
      [lock]: JSON.stringify({ version: 1, pid: 123, namespace: 777 }),
      "/proc/self/stat": "456 (synthetic) R",
      "/proc/456/stat": "456 (synthetic) R"
    }
  })
  return withLedger(fake, (ledger) =>
    Effect.gen(function*() {
      yield* ledger.ensureWindow({ provider: "clockify", scope: identity.scope, fromMs: 0, toMs: 2_000_000 }, [], [])
      expect((yield* ledger.read).pending).toEqual([identity])
      expect(fake.world.writtenFiles[lock]).toBeUndefined()
      expect(fake.world.writtenFiles[`${lock}.recovery`]).toBeUndefined()
    }))
})

it.effect("never evicts a live or unverified lock owner", () => {
  const window: SourceWindow = { provider: "clockify", scope: identity.scope, fromMs: 0, toMs: 2_000_000 }
  const owner = JSON.stringify({ version: 1, pid: 123, namespace: 777 })
  return Effect.gen(function*() {
    for (const live of [true, false]) {
      const fake = makeFakeHeadless({
        pidNamespaceInode: 777,
        writtenFiles: {
          [lock]: live ? owner : "held",
          "/proc/self/stat": "456 (synthetic) R",
          "/proc/456/stat": "456 (synthetic) R",
          ...(live && { "/proc/123/stat": "123 (synthetic) R" })
        }
      })
      yield* withLedger(fake, (ledger) =>
        Effect.gen(function*() {
          expect((yield* Effect.flip(ledger.ensureWindow(window, [], [])))._tag).toBe("SourceLedgerError")
          expect(fake.world.writtenFiles[lock]).toBe(live ? owner : "held")
          expect(fake.world.writtenFiles[`${lock}.recovery`]).toBeUndefined()
        }))
    }
    const denied = makeFakeHeadless({
      pidNamespaceInode: 777,
      unreadableTranscripts: ["/proc/123/stat"],
      writtenFiles: {
        [lock]: owner,
        "/proc/self/stat": "456 (synthetic) R",
        "/proc/456/stat": "456 (synthetic) R"
      }
    })
    yield* withLedger(denied, (ledger) =>
      Effect.gen(function*() {
        expect((yield* Effect.flip(ledger.ensureWindow(window, [], [])))._tag).toBe("SourceLedgerError")
        expect(denied.world.writtenFiles[lock]).toBe(owner)
      }))
  })
})

it.effect("allows only one recovery writer while a stale lock is replaced", () =>
  Effect.gen(function*() {
    const created = yield* Deferred.make<void>()
    const release = yield* Deferred.make<void>()
    const fake = makeFakeHeadless({
      pidNamespaceInode: 777,
      writtenFiles: {
        [lock]: JSON.stringify({ version: 1, pid: 123, namespace: 777 }),
        "/proc/self/stat": "456 (synthetic) R",
        "/proc/456/stat": "456 (synthetic) R"
      },
      afterFileWrite: (path) =>
        path === lock
          ? Deferred.succeed(created, undefined).pipe(Effect.andThen(Deferred.await(release)))
          : Effect.void
    })
    const window: SourceWindow = { provider: "clockify", scope: identity.scope, fromMs: 0, toMs: 2_000_000 }
    const first = yield* withLedger(fake, (ledger) => ledger.ensureWindow(window, [], [])).pipe(Effect.forkChild)
    yield* Deferred.await(created)
    const second = yield* withLedger(fake, (ledger) => Effect.flip(ledger.ensureWindow(window, [], [])))
    expect(second._tag).toBe("SourceLedgerError")
    yield* Deferred.succeed(release, undefined)
    yield* Fiber.join(first)
    expect(fake.world.writtenFiles[lock]).toBeUndefined()
  }))

it.effect("carries an unresolved intent across process restart without authorizing a retry", () => {
  const first = makeFakeHeadless()
  return Effect.gen(function*() {
    yield* withLedger(first, (ledger) => ledger.reserve(identity))
    const restarted = makeFakeHeadless({ writtenFiles: first.world.writtenFiles })
    yield* withLedger(restarted, (ledger) =>
      Effect.gen(function*() {
        expect((yield* ledger.read).pending).toEqual([identity])
        expect((yield* Effect.flip(ledger.reserve(identity))).message).toContain("unresolved remote write")
      }))
  })
})

it.effect("rejects an unknown ledger version and conflicting provider identities", () => {
  const fake = makeFakeHeadless()
  return withLedger(fake, (ledger) =>
    Effect.gen(function*() {
      fake.world.writtenFiles[file] = JSON.stringify({ version: 2, reviewedWindows: [], pending: [], bindings: [] })
      expect((yield* Effect.flip(ledger.read))._tag).toBe("SourceLedgerError")
      fake.world.writtenFiles[file] = JSON.stringify({
        version: 1,
        reviewedWindows: [],
        pending: [],
        bindings: [],
        observedUnbound: []
      })
      expect((yield* Effect.flip(ledger.read))._tag).toBe("SourceLedgerError")
      const reviewed: SourceWindow = { provider: "clockify", scope: identity.scope, fromMs: 0, toMs: 2_000 }
      for (
        const invalid of [
          {
            reviewedWindows: [],
            observedUnbound: [{ provider: "clockify", scope: identity.scope, entryId: "unreviewed", startMs: 1_000 }]
          },
          {
            reviewedWindows: [reviewed],
            observedUnbound: [
              { provider: "clockify", scope: identity.scope, entryId: "duplicate", startMs: 1_000 },
              { provider: "clockify", scope: identity.scope, entryId: "duplicate", startMs: 1_000 }
            ]
          },
          {
            reviewedWindows: [reviewed],
            observedUnbound: [{ provider: "clockify", scope: identity.scope, entryId: "   ", startMs: 1_000 }]
          }
        ]
      ) {
        fake.world.writtenFiles[file] = JSON.stringify({
          version: 2,
          pending: [],
          bindings: [],
          ...invalid
        })
        expect((yield* Effect.flip(ledger.read))._tag).toBe("SourceLedgerError")
      }
      fake.world.writtenFiles[file] = JSON.stringify({
        version: 1,
        reviewedWindows: [],
        pending: [],
        bindings: [
          { ...identity, entryId: "same-entry" },
          { ...identity, rowId: "2026-07-01:PROJ-3", entryId: "same-entry" }
        ]
      })
      expect((yield* Effect.flip(ledger.read))._tag).toBe("SourceLedgerError")
    }))
})

it.effect("holds an unreviewed window until the person marks it reviewed, then admits the same entries", () => {
  const fake = makeFakeHeadless({ writtenFiles: {} })
  return withLedger(fake, (ledger) =>
    Effect.gen(function*() {
      const window: SourceWindow = { provider: "clockify", scope: identity.scope, fromMs: 0, toMs: 4_000_000 }
      const observed = [
        { entryId: "earlier-entry", startMs: 1_000_000 },
        { entryId: "later-entry", startMs: 3_000_000 }
      ]
      expect((yield* Effect.flip(ledger.ensureWindow(window, observed, []))).message).toContain("manual review")
      expect(fake.world.writtenFiles[file]).toBeUndefined()
      yield* ledger.markReviewed(window, observed)
      expect((yield* ledger.read).reviewedWindows).toEqual([window])
      yield* ledger.ensureWindow(window, observed, [])
      // A second entry backdated into the reviewed window after the review still holds.
      expect(
        (yield* Effect.flip(
          ledger.ensureWindow(window, [...observed, { entryId: "backdated", startMs: 2_000_000 }], [])
        ))
          .message
      ).toContain("manual review")
    }))
})

it.effect("refuses a review that would unlink a claimed entry or reach outside its window, writing nothing", () => {
  const fake = makeFakeHeadless({ writtenFiles: {} })
  return withLedger(fake, (ledger) =>
    Effect.gen(function*() {
      const window: SourceWindow = { provider: "clockify", scope: identity.scope, fromMs: 0, toMs: 4_000_000 }
      const claimed = { ...identity, entryId: "claimed-entry" }
      yield* ledger.ensureWindow({ ...window, toMs: 2_000_000 }, [{
        entryId: claimed.entryId,
        startMs: claimed.startMs
      }], [
        claimed
      ])
      const before = fake.world.writtenFiles[file]
      expect(
        (yield* Effect.flip(ledger.markReviewed(window, [{ entryId: "claimed-entry", startMs: identity.startMs }])))
          .message
      ).toBe("A reviewed entry is already linked to a session")
      expect(
        (yield* Effect.flip(ledger.markReviewed(window, [{ entryId: "late-entry", startMs: window.toMs }]))).message
      ).toBe("Invalid provider review window")
      expect(before).toBeDefined()
      expect(fake.world.writtenFiles[file]).toBe(before)
    }))
})
