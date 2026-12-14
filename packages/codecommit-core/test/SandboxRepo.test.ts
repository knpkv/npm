/** @effect-diagnostics strictEffectProvide:skip-file */

import * as NodeServices from "@effect/platform-node/NodeServices"
import { describe, expect, it } from "@effect/vitest"
import { ConfigProvider, Effect, FileSystem, Layer, Option } from "effect"
import * as SqlClient from "effect/sql/SqlClient"
import { DatabaseLive } from "../src/CacheService/Database.js"
import { SandboxRepo } from "../src/CacheService/repos/SandboxRepo.js"
import { SandboxActiveStatus, SandboxId, SandboxStatus, SandboxTerminalStatus } from "../src/Domain.js"

describe("SandboxRepo legacy region lookup", () => {
  it.effect("finds rows written by the applied empty-string region migration", () =>
    Effect.gen(function*() {
      const fileSystem = yield* FileSystem.FileSystem
      const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "codecommit-sandbox-repo-" })
      const services = Layer.mergeAll(SandboxRepo.Default, DatabaseLive).pipe(
        Layer.provideMerge(NodeServices.layer),
        Layer.provideMerge(ConfigProvider.layer(ConfigProvider.fromEnv({ env: { HOME: root } })))
      )

      yield* Effect.gen(function*() {
        const repo = yield* SandboxRepo
        const sql = yield* SqlClient.SqlClient
        yield* sql`INSERT INTO sandboxes (
          id, pull_request_id, aws_account_id, repository_name, region, source_branch,
          access_password, container_id, port, workspace_path, status, created_at, last_activity_at
        ) VALUES (
          'legacy', '42', '123', 'payments', '', 'feature',
          'protected', 'container', 18080, '/tmp/legacy', 'error',
          '2026-08-01T00:00:00.000Z', '2026-08-01T00:00:00.000Z'
        )`

        const rows = yield* repo.findRegionlessByPrAll("123", "42", "payments")
        expect(rows.map((row) => row.id)).toEqual(["legacy"])
        expect(rows[0]?.legacyRetiredAt).toBeNull()

        yield* repo.updateStatus(SandboxId.make("legacy"), "stopped", {
          legacyRetiredAt: "2026-08-31T00:00:00.000Z"
        })
        const retired = yield* repo.findById(SandboxId.make("legacy"))
        expect(retired.legacyRetiredAt).toBe("2026-08-31T00:00:00.000Z")
      }).pipe(Effect.provide(services), Effect.scoped)
    }).pipe(Effect.provide(NodeServices.layer)))
})

// The repo's SQL filters read the status groups declared beside SandboxStatus, so a status that joins a
// group is found (or passed over) by every query without editing the SQL.
describe("SandboxRepo status filters", () => {
  it.effect("finds active sandboxes and the open sandbox for a pull request, with or without a region, by status group", () =>
    Effect.gen(function*() {
      const fileSystem = yield* FileSystem.FileSystem
      const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "codecommit-sandbox-repo-" })
      const services = Layer.mergeAll(SandboxRepo.Default, DatabaseLive).pipe(
        Layer.provideMerge(NodeServices.layer),
        Layer.provideMerge(ConfigProvider.layer(ConfigProvider.fromEnv({ env: { HOME: root } })))
      )

      yield* Effect.gen(function*() {
        const repo = yield* SandboxRepo
        const sql = yield* SqlClient.SqlClient
        // Two sandboxes per status, each on its own pull request named after the status: one with a region,
        // and one legacy row without.
        yield* Effect.forEach(
          SandboxStatus.literals.flatMap((status) => [
            { status, region: "eu-west-1" },
            { status, region: "" }
          ]),
          ({ region, status }) =>
            sql`INSERT INTO sandboxes (
            id, pull_request_id, aws_account_id, repository_name, region, source_branch,
            access_password, container_id, port, workspace_path, status, created_at, last_activity_at
          ) VALUES (
            ${`${status}-${region}`}, ${status}, '123', 'payments', ${region}, 'feature',
            'protected', 'container', 18080, '/tmp/sandbox', ${status},
            '2026-08-01T00:00:00.000Z', '2026-08-01T00:00:00.000Z'
          )`
        )

        const active = yield* repo.findActive()
        expect(active.map((row) => row.status).sort()).toStrictEqual(
          SandboxActiveStatus.literals.flatMap((status) => [status, status]).sort()
        )

        const open = yield* Effect.forEach(
          SandboxStatus.literals,
          (status) =>
            repo.findByPr("123", status, "payments", "eu-west-1").pipe(
              Effect.map((row) => ({ status, open: Option.isSome(row) }))
            )
        )
        expect(open).toStrictEqual(
          SandboxStatus.literals.map((status) => ({
            status,
            open: !SandboxTerminalStatus.literals.some((s) => s === status)
          }))
        )

        const regionlessOpen = yield* Effect.forEach(
          SandboxStatus.literals,
          (status) =>
            repo.findRegionlessByPr("123", status, "payments").pipe(
              Effect.map((row) => ({ status, open: Option.isSome(row) }))
            )
        )
        expect(regionlessOpen).toStrictEqual(open)
      }).pipe(Effect.provide(services), Effect.scoped)
    }).pipe(Effect.provide(NodeServices.layer)))
})
