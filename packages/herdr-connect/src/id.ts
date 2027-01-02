import { Effect } from "effect"
import { Digest } from "effect/crypto"
import { Base64Url } from "effect/encoding"

export const connectAgentId = Effect.fn("HerdrConnect.agentId")(function*(
  host: string,
  paneId: string
) {
  const digestService = yield* Digest.Digest
  const digest = yield* digestService
    .digest(
      Digest.sha256,
      new TextEncoder().encode(`${host.toLowerCase()}\0${paneId}`)
    )
  return `agent-${Base64Url.encode(digest)}`
})
