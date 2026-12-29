import * as Context from "effect/Context"
import * as Digest from "effect/crypto/Digest"
import * as SecureRandom from "effect/crypto/SecureRandom"
import * as WebCrypto from "effect/crypto/WebCrypto"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest"

import { browserAuthorizedShareTransport } from "../../src/client/items/authorizedShareTransport.js"
import { EntityId, PersonId } from "../../src/domain/identifiers.js"

const input: Parameters<typeof browserAuthorizedShareTransport.prepareCreate>[0] = {
  entityId: Schema.decodeUnknownSync(EntityId)("01890f6f-6d6a-7cc0-98d2-0000000000b1"),
  granteePersonId: Schema.decodeUnknownSync(PersonId)("01890f6f-6d6a-7cc0-98d2-0000000000a1"),
  lifetime: "hour"
}

describe("random ids made in the browser", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("draws every share id from the browser's secure generator", async () => {
    const draw = vi.spyOn(WebCrypto.WebCrypto.defaultValue(), "getRandomValues")
    const first = await browserAuthorizedShareTransport.prepareCreate(input)
    const second = await browserAuthorizedShareTransport.prepareCreate(input)

    expect(draw).toHaveBeenCalled()
    expect(first.shareId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u)
    expect(second.shareId).not.toBe(first.shareId)
  })

  it("makes no share id when the generator fails", async () => {
    vi.spyOn(WebCrypto.WebCrypto.defaultValue(), "getRandomValues").mockImplementation(() => {
      throw new TypeError("no entropy")
    })

    await expect(browserAuthorizedShareTransport.prepareCreate(input)).rejects.toThrow("no entropy")
  })

  it("provides random ids only, so asking it for a digest does not typecheck", async () => {
    expectTypeOf(SecureRandom.layerWebCrypto).toEqualTypeOf<Layer.Layer<SecureRandom.SecureRandom>>()

    const services = await Effect.runPromise(Effect.scoped(Layer.build(SecureRandom.layerWebCrypto)))
    expect(Context.getOption(services, Digest.Digest)._tag).toBe("None")
  })
})
