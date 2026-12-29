/**
 * Content hashing utilities for change detection.
 *
 * @module
 * @internal
 */
import * as NodeCrypto from "@effect/platform-node/NodeCrypto"
import * as Context from "effect/Context"
import * as Digest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { ContentHash } from "../Brand.js"

/**
 * Hash computation service.
 * This allows mocking in tests.
 *
 * @category Services
 */
export interface HashService {
  readonly computeSha256: (content: string) => Effect.Effect<ContentHash>
}

/**
 * Tag for the HashService.
 *
 * @category Services
 */
export class HashServiceTag extends Context.Service<
  HashServiceTag,
  HashService
>()("@knpkv/confluence-to-markdown/HashService") {}

/**
 * Create a HashService layer from a hash function.
 * This allows injecting platform-specific implementations.
 *
 * @param hashFn - Function that computes SHA256 hash
 * @category Layers
 */
export const makeHashServiceLive = (
  hashFn: (content: string) => Promise<string>
): Layer.Layer<HashServiceTag> =>
  Layer.succeed(
    HashServiceTag,
    {
      computeSha256: (content: string) =>
        Effect.promise(() => hashFn(content)).pipe(
          Effect.map((hash) => ContentHash(hash))
        )
    }
  )

/**
 * Default implementation using Effect's Digest service.
 *
 * @category Layers
 */
const HashServiceFromDigest: Layer.Layer<HashServiceTag, never, Digest.Digest> = Layer.effect(
  HashServiceTag,
  Effect.gen(function*() {
    const digestService = yield* Digest.Digest
    return {
      computeSha256: (content: string) =>
        digestService.digest(Digest.sha256, new TextEncoder().encode(content)).pipe(
          Effect.map((hashArray) =>
            ContentHash(
              Array.from(hashArray)
                .map((b) => b.toString(16).padStart(2, "0"))
                .join("")
            )
          )
        )
    }
  })
)

export const HashServiceLive: Layer.Layer<HashServiceTag> = HashServiceFromDigest.pipe(Layer.provide(NodeCrypto.layer))

/**
 * Compute SHA256 hash of content.
 *
 * @param content - The content to hash
 * @returns The hex-encoded SHA256 hash
 *
 * @internal
 */
export const computeHash = (
  content: string
): Effect.Effect<ContentHash, never, HashServiceTag> =>
  Effect.gen(function*() {
    const hashService = yield* HashServiceTag
    return yield* hashService.computeSha256(content)
  })
