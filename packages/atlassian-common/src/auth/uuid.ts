/**
 * Cryptographic UUID v4 generation via Effect's SecureRandom service.
 *
 * @internal
 */
import * as SecureRandom from "effect/crypto/SecureRandom"
import * as Effect from "effect/Effect"
import type * as PlatformError from "effect/PlatformError"

/**
 * Generate a cryptographically secure UUID v4.
 * Uses Effect's SecureRandom service.
 *
 * @category Utilities
 */
export const generateUUID = (): Effect.Effect<string, PlatformError.PlatformError, SecureRandom.SecureRandom> =>
  Effect.gen(function*() {
    const secureRandom = yield* SecureRandom.SecureRandom
    return yield* secureRandom.uuidV4()
  })
