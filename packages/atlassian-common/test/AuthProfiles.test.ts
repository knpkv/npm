import { describe, expect, it } from "@effect/vitest"
import { ConfigProvider, Effect, Layer } from "effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import { PlatformError, SystemError } from "effect/PlatformError"
import {
  deleteProfileBySelector,
  HomeDirectoryLive,
  type HomeDirectoryTag,
  loadActiveProfileToken,
  loadProfiles,
  type OAuthToken,
  saveProfiles,
  saveProfileToken,
  saveRotatedToken,
  setActiveProfileBySelector
} from "../src/config/index.js"

const TEST_HOME = "/tmp/atlassian-common-profile-test"
const TOOL_NAME = "test-tool"
const basePath = `${TEST_HOME}/.config/atlassian/${TOOL_NAME}`
const authPath = `${basePath}/auth.json`
const profilesPath = `${basePath}/profiles.json`

const fsError = (method: string) =>
  Effect.fail(
    new PlatformError(
      new SystemError({ _tag: "NotFound", module: "FileSystem", method, description: "mock not found" })
    )
  )

const makeToken = (n: number): OAuthToken => ({
  access_token: `access-${n}`,
  refresh_token: `refresh-${n}`,
  expires_at: Date.now() + 60_000,
  scope: "read:me offline_access",
  cloud_id: `cloud-${n}`,
  site_url: `https://site-${n}.atlassian.net`,
  user: {
    account_id: `account-${n}`,
    name: `User ${n}`,
    email: `user-${n}@example.com`
  }
})

const makeMockFS = (files: Record<string, string> = {}) => {
  const store = { ...files }
  const partial: Partial<FileSystem.FileSystem> = {
    exists: (path) => Effect.succeed(path in store),
    readFileString: (path) => path in store ? Effect.succeed(store[path]!) : fsError("readFileString"),
    writeFileString: (path: string, content: string) => {
      store[path] = content
      return Effect.void
    },
    makeDirectory: () => Effect.void,
    chmod: () => Effect.void,
    remove: (path: string) => {
      delete store[path]
      return Effect.void
    },
    rename: (from: string, to: string) => {
      if (!(from in store)) return fsError("rename")
      store[to] = store[from]!
      delete store[from]
      return Effect.void
    }
  }

  return {
    store,
    layer: FileSystem.layerNoop(partial)
  }
}

const ConfigProviderLive = ConfigProvider.layer(
  ConfigProvider.fromEnv({ env: { HOME: TEST_HOME } })
)

const run = <A>(
  effect: Effect.Effect<A, unknown, FileSystem.FileSystem | Path.Path | HomeDirectoryTag>,
  files?: Record<string, string>
) => {
  const mock = makeMockFS(files)
  const layer = Layer.mergeAll(mock.layer, Path.layer, HomeDirectoryLive, ConfigProviderLive)
  return Effect.runPromise(effect.pipe(Effect.provide(layer))).then((result) => ({ result, store: mock.store }))
}

describe("AuthProfiles", () => {
  it("upserts profiles and mirrors the active profile to auth.json", async () => {
    const first = makeToken(1)
    const second = makeToken(2)

    const { result: profiles, store } = await run(
      Effect.gen(function*() {
        yield* saveProfileToken(TOOL_NAME, first)
        yield* saveProfileToken(TOOL_NAME, second)
        return yield* loadProfiles(TOOL_NAME)
      })
    )

    expect(profiles.profiles.map((profile) => profile.id)).toEqual(["account-2@cloud-2", "account-1@cloud-1"])
    expect(profiles.activeProfileId).toBe("account-2@cloud-2")
    expect(JSON.parse(store[authPath]!)["access_token"]).toBe("access-2")
    expect(JSON.parse(store[profilesPath]!)["profiles"]).toHaveLength(2)
  })

  it("switches and removes profiles by flexible selector", async () => {
    const first = makeToken(1)
    const second = makeToken(2)

    const { result, store } = await run(
      Effect.gen(function*() {
        yield* saveProfileToken(TOOL_NAME, first)
        yield* saveProfileToken(TOOL_NAME, second)
        const selected = yield* setActiveProfileBySelector(TOOL_NAME, first.site_url)
        const activeAfterSwitch = yield* loadActiveProfileToken(TOOL_NAME)
        const removed = yield* deleteProfileBySelector(TOOL_NAME, first.user!.account_id)
        const activeAfterRemove = yield* loadActiveProfileToken(TOOL_NAME)
        return { selected, activeAfterSwitch, removed, activeAfterRemove }
      })
    )

    expect(result.selected?.id).toBe("account-1@cloud-1")
    expect(result.activeAfterSwitch?.access_token).toBe("access-1")
    expect(result.removed?.id).toBe("account-1@cloud-1")
    expect(result.activeAfterRemove?.access_token).toBe("access-2")
    expect(JSON.parse(store[authPath]!)["access_token"]).toBe("access-2")
  })

  // After a refresh grant: the refreshed token goes back into the profile that held the spent refresh
  // token, keeping its id, creation time and position, and the active profile stays. Another profile is
  // never written, even one whose id the refreshed token maps to, here a newer login of the same account
  // stored under the canonical id.
  it("stores a rotated token only in the profile that held the spent refresh token", async () => {
    const canonical = makeToken(1)
    const legacy: OAuthToken = { ...canonical, access_token: "legacy-access", refresh_token: "legacy-refresh" }
    const rotatedLegacy: OAuthToken = { ...canonical, access_token: "rotated-1", refresh_token: "rotated-refresh-1" }
    const rotatedSecond: OAuthToken = { ...makeToken(2), access_token: "rotated-2", refresh_token: "rotated-refresh-2" }
    const created = "2026-01-01T00:00:00.000Z"

    const { result } = await run(
      Effect.gen(function*() {
        yield* saveProfileToken(TOOL_NAME, makeToken(2))
        yield* saveProfileToken(TOOL_NAME, canonical)
        const seeded = yield* loadProfiles(TOOL_NAME)
        yield* saveProfiles(TOOL_NAME, {
          activeProfileId: "account-2@cloud-2",
          profiles: [
            { id: "legacy-id", name: "Legacy", token: legacy, created_at: created, updated_at: created },
            ...seeded.profiles
          ]
        })
        const unknown = yield* saveRotatedToken(TOOL_NAME, "refresh-unknown", rotatedLegacy)
        const afterUnknown = yield* loadProfiles(TOOL_NAME)
        const collided = yield* saveRotatedToken(TOOL_NAME, "legacy-refresh", rotatedLegacy)
        const afterCollision = yield* loadProfiles(TOOL_NAME)
        const plain = yield* saveRotatedToken(TOOL_NAME, "refresh-2", rotatedSecond)
        const profiles = yield* loadProfiles(TOOL_NAME)
        return { seeded, unknown, afterUnknown, collided, afterCollision, plain, profiles }
      })
    )

    const refreshById = (store: typeof result.profiles) =>
      Object.fromEntries(store.profiles.map((profile) => [profile.id, profile.token.refresh_token]))
    const createdById = (store: typeof result.profiles) =>
      Object.fromEntries(store.profiles.map((profile) => [profile.id, profile.created_at]))
    expect(result.unknown).toBeNull()
    expect(result.afterUnknown.activeProfileId).toBe("account-2@cloud-2")
    expect(refreshById(result.afterUnknown)["legacy-id"]).toBe("legacy-refresh")
    expect(result.collided).toMatchObject({ id: "legacy-id", created_at: created })
    expect(result.afterCollision.activeProfileId).toBe("account-2@cloud-2")
    expect(result.afterCollision.profiles.map((profile) => profile.id)).toEqual(
      result.afterUnknown.profiles.map((profile) => profile.id)
    )
    expect(refreshById(result.afterCollision)).toEqual({
      "legacy-id": "rotated-refresh-1",
      "account-1@cloud-1": "refresh-1",
      "account-2@cloud-2": "refresh-2"
    })
    expect(result.plain).toMatchObject({
      id: "account-2@cloud-2",
      created_at: createdById(result.seeded)["account-2@cloud-2"]
    })
    expect(result.profiles.activeProfileId).toBe("account-2@cloud-2")
    expect(refreshById(result.profiles)).toEqual({
      "legacy-id": "rotated-refresh-1",
      "account-1@cloud-1": "refresh-1",
      "account-2@cloud-2": "rotated-refresh-2"
    })
    expect(createdById(result.profiles)).toEqual({ ...createdById(result.seeded), "legacy-id": created })
  })

  it("loads a legacy auth.json token as a single active profile", async () => {
    const token = makeToken(1)

    const { result } = await run(
      loadProfiles(TOOL_NAME),
      { [authPath]: JSON.stringify(token, null, 2) }
    )

    expect(result.activeProfileId).toBe("account-1@cloud-1")
    expect(result.profiles).toHaveLength(1)
    expect(result.profiles[0]?.token.access_token).toBe("access-1")
  })
})
