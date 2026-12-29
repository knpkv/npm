import { Effect, FileSystem, Schema } from "effect"

import { WorkspaceId } from "../../src/domain/identifiers.js"
import { UtcTimestamp } from "../../src/domain/utcTimestamp.js"
import { Database } from "../../src/server/persistence/Database.js"

/** Deterministic workspace identities shared by persistence integration suites. */
export const fixtureWorkspaceIds = {
  alpha: Schema.decodeSync(WorkspaceId)("01890f6f-6d6a-7cc0-98d2-000000000021"),
  beta: Schema.decodeSync(WorkspaceId)("01890f6f-6d6a-7cc0-98d2-000000000022"),
  missing: Schema.decodeSync(WorkspaceId)("01890f6f-6d6a-7cc0-98d2-000000000023")
}

/** Deterministic observation times shared by persistence integration suites. */
export const fixtureTimestamps = {
  created: Schema.decodeSync(UtcTimestamp)("2026-07-13T10:00:00.000Z"),
  verifiedEarlier: Schema.decodeSync(UtcTimestamp)("2026-07-13T10:05:00.000Z"),
  verifiedLater: Schema.decodeSync(UtcTimestamp)("2026-07-13T10:10:00.000Z")
}

/** Create isolated local persistence configuration with scoped teardown. */
export const makePersistenceTestConfig = (prefix: string) =>
  Effect.gen(function*() {
    const fileSystem = yield* FileSystem.FileSystem
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix })
    return {
      blobRoot: `${root}/blobs`,
      busyTimeoutMilliseconds: 5_000,
      databaseUrl: `file:${root}/control-center.db`,
      maxConnections: 1
    }
  })

/**
 * Every distinct digest a scenario left in its database, as `table.column` to sorted values.
 *
 * Tests compare it with literal values: a data directory outlives the release that wrote it, so a
 * digest that changes for the same input makes existing rows fail their integrity check.
 */
export const readStoredDigests = Effect.gen(function*() {
  const { sql } = yield* Database
  const columns = yield* sql<{ readonly columnName: string; readonly tableName: string }>`SELECT
      stored.name AS tableName, info.name AS columnName
    FROM sqlite_master AS stored JOIN pragma_table_info(stored.name) AS info
    WHERE stored.type = 'table'
      AND (info.name LIKE '%digest' OR info.name LIKE '%fingerprint')
    ORDER BY stored.name, info.name`
  const digests: Record<string, ReadonlyArray<string>> = {}
  for (const { columnName, tableName } of columns) {
    const rows = yield* sql<{ readonly value: string }>`SELECT DISTINCT ${sql(columnName)} AS value
      FROM ${sql(tableName)} WHERE ${sql(columnName)} IS NOT NULL ORDER BY value`
    if (rows.length > 0) digests[`${tableName}.${columnName}`] = rows.map(({ value }) => value)
  }
  return digests
})
