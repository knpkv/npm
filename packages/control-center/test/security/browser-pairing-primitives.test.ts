import { describe, expect, it } from "@effect/vitest"
import { Effect, Result, Schema } from "effect"
import { Digest } from "effect/crypto"
import packageManifest from "../../package.json" with { type: "json" }
import { CsrfToken, PairingCode, PairSessionRequest } from "../../src/api/session.js"
import { hashCsrfToken, verifyCsrfToken } from "../../src/server/security/RequestSecurity.js"

const pairingCode = "ab".repeat(32)

describe("Control Center browser pairing seam", () => {
  it("shares the strict pairing and CSRF credential contract", () => {
    expect(Result.isSuccess(Schema.decodeUnknownResult(PairingCode)(pairingCode))).toBe(true)
    expect(Result.isFailure(Schema.decodeUnknownResult(PairingCode)("short"))).toBe(true)
    expect(Result.isSuccess(Schema.decodeUnknownResult(PairSessionRequest)({ pairingCode }))).toBe(true)
    expect(Result.isFailure(Schema.decodeUnknownResult(CsrfToken)("not-a-token"))).toBe(true)
  })

  it("builds browser-pairing before the development client starts", () => {
    expect(packageManifest.scripts.predev).toBe("pnpm --filter @knpkv/browser-pairing build")
  })

  it("builds browser-pairing before standalone build and check", () => {
    expect(packageManifest.scripts.prebuild).toBe("pnpm --filter @knpkv/browser-pairing build")
    expect(packageManifest.scripts.precheck).toBe("pnpm --filter @knpkv/browser-pairing build")
  })

  it.effect("uses the shared CSRF digest verifier while keeping request policy local", () =>
    Effect.gen(function*() {
      const digest = yield* hashCsrfToken(pairingCode)
      yield* verifyCsrfToken(pairingCode, digest)
    }).pipe(Effect.provideService(
      Digest.Digest,
      Digest.Digest.of({
        digest: () => Effect.succeed(new Uint8Array(32).fill(0xab)),
        digestHex: () => Effect.die("not used")
      })
    )))
})
