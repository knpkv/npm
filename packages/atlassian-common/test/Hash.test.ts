import { NodeCrypto } from "@effect/platform-node"
import { it as effectIt } from "@effect/vitest"
import * as Digest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import { describe, expect, it } from "vitest"
import { ContentHash } from "../src/Brand.js"
import { hashBuffer, hashContent, hashEquals } from "../src/Hash.js"

const byteSequenceDigest = Uint8Array.from({ length: 32 }, (_, index) => index)
const byteSequenceHash = ContentHash("000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f")

/** A digest service that checks it is asked for SHA-256 of `input`. */
const digestExpecting = (input: ReadonlyArray<number>) =>
  Digest.Digest.of({
    digest: (algorithm, data) => {
      expect(algorithm).toBe(Digest.sha256)
      expect(Array.from(data)).toEqual(input)
      return Effect.succeed(byteSequenceDigest)
    },
    digestHex: () => Effect.die("not used")
  })

describe("Hash", () => {
  effectIt.effect("delegates SHA-256 hashing to the provided Digest service", () =>
    Effect.gen(function*() {
      const hash = yield* hashContent("hello")
      expect(hash).toBe(byteSequenceHash)
    }).pipe(
      Effect.provideService(Digest.Digest, digestExpecting([104, 101, 108, 108, 111]))
    ))

  effectIt.effect("hashes binary content through the provided Digest service", () =>
    Effect.gen(function*() {
      const hash = yield* hashBuffer(Uint8Array.of(1, 2, 3))
      expect(hash).toBe(byteSequenceHash)
    }).pipe(
      Effect.provideService(Digest.Digest, digestExpecting([1, 2, 3]))
    ))

  effectIt.layer(NodeCrypto.layer)("with the Node digest", (it) => {
    it.effect("keeps the SHA-256 value already stored for known content", () =>
      Effect.gen(function*() {
        expect(yield* hashContent("# Überschrift\n\nbody\n")).toBe(
          "bfe198de278cc5bd7bc1acb573ab367ceb093017208b870c3638d99269497e73"
        )
        expect(yield* hashBuffer(Uint8Array.of(0, 127, 128, 255))).toBe(
          "89273d2f70b93285bb7ddb4bcee86a5347ca7159352e3cbdd20c23e9d1e507d3"
        )
      }))
  })

  it("compares content hashes by value", () => {
    expect(hashEquals(byteSequenceHash, byteSequenceHash)).toBe(true)
    expect(hashEquals(byteSequenceHash, ContentHash("f".repeat(64)))).toBe(false)
  })
})
