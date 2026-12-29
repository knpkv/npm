import { NodeHttpClient } from "@effect/platform-node"
import { assert, describe, it } from "@effect/vitest"
import { Clock, Duration, Effect, Layer, Ref, Result, Schema } from "effect"
import { HttpClient, HttpClientResponse } from "effect/http"

import { listBranches } from "../src/AwsClient/listBranches.js"
import { updatePullRequestTitle } from "../src/AwsClient/updatePullRequestTitle.js"
import * as AwsClientConfig from "../src/AwsClientConfig.js"
import { AwsProfileName, AwsRegion } from "../src/Domain.js"
import { AwsCredentialError } from "../src/Errors.js"
import { CodeCommitReadClient } from "../src/ReadClient/ReadClient.js"

const liveReadClient = CodeCommitReadClient.live.pipe(
  Layer.provide([AwsClientConfig.Default, NodeHttpClient.layerFetch])
)

const account = {
  profile: Schema.decodeSync(AwsProfileName)("dev"),
  region: Schema.decodeSync(AwsRegion)("eu-west-1")
}

interface Refusal {
  readonly code: string
  readonly status: number
}

/** Synthetic credentials, and a credential timeout longer than any backoff step. */
const patientClientConfig = AwsClientConfig.layer({
  credentialProvider: () =>
    Promise.resolve({
      accessKeyId: "CODECOMMITMOCKACCESSKEY",
      secretAccessKey: "codecommit-mock-secret-not-valid-for-aws"
    }),
  credentialTimeout: "1 minute"
})

/** Longer sleeps than any backoff step are the client's own timeouts, which must not fire here. */
const LONGEST_BACKOFF_MILLIS = 10_000

/**
 * Runs one call against a provider that refuses every request. Returns how many requests were sent and
 * how long the client asked to wait before each retry, without waiting.
 */
const refuseEveryRequest = Effect.fn("ReadProviderCompatibility.refuseEveryRequest")(
  function*<A, E>(
    call: Effect.Effect<A, E, AwsClientConfig.AwsClientConfig | HttpClient.HttpClient>,
    refusal: Refusal
  ) {
    const requests = yield* Ref.make(0)
    const waits = yield* Ref.make<ReadonlyArray<number>>([])
    const clock = yield* Clock.Clock
    const recordingClock: Clock.Clock = {
      currentTimeMillisUnsafe: () => clock.currentTimeMillisUnsafe(),
      currentTimeMillis: clock.currentTimeMillis,
      currentTimeNanosUnsafe: () => clock.currentTimeNanosUnsafe(),
      currentTimeNanos: clock.currentTimeNanos,
      monotonicTimeNanosUnsafe: () => clock.monotonicTimeNanosUnsafe(),
      monotonicTimeNanos: clock.monotonicTimeNanos,
      sleep: (duration) =>
        Duration.toMillis(duration) > LONGEST_BACKOFF_MILLIS
          ? Effect.never
          : Ref.update(waits, (all) => [...all, Duration.toMillis(duration)])
    }
    const refusing = HttpClient.make((request) =>
      Ref.update(requests, (count) => count + 1).pipe(
        Effect.as(HttpClientResponse.fromWeb(
          request,
          new Response(JSON.stringify({ __type: refusal.code, message: "refused" }), {
            status: refusal.status,
            headers: { "content-type": "application/x-amz-json-1.1", "x-amzn-errortype": refusal.code }
          })
        ))
      )
    )
    const result = yield* Effect.scoped(
      Layer.build(patientClientConfig).pipe(
        Effect.flatMap((services) =>
          call.pipe(
            Effect.provide(services),
            Effect.provideService(HttpClient.HttpClient, refusing),
            Effect.provideService(Clock.Clock, recordingClock)
          )
        )
      )
    ).pipe(Effect.result)
    assert.isTrue(Result.isFailure(result))
    return { requests: yield* Ref.get(requests), waits: yield* Ref.get(waits) }
  }
)

/** Each wait is its backoff step plus at most 50 ms of jitter. */
const assertWaits = (waits: ReadonlyArray<number>, steps: ReadonlyArray<number>) => {
  assert.strictEqual(waits.length, steps.length)
  steps.forEach((step, index) => {
    assert.isAtLeast(waits[index] ?? 0, step)
    assert.isAtMost(waits[index] ?? 0, step + 50)
  })
}

describe("CodeCommitReadProvider compatibility", () => {
  it.effect("retries a throttled read 8 times, waiting at least 500 ms", () =>
    Effect.gen(function*() {
      const { requests, waits } = yield* refuseEveryRequest(
        listBranches({ account, repositoryName: "repo" }),
        { code: "ThrottlingException", status: 400 }
      )
      assert.strictEqual(requests, 9)
      assertWaits(waits, [500, 500, 1000, 2000, 4000, 5000, 5000, 5000])
    }))

  it.effect("retries a read the provider failed on 8 times, from 250 ms", () =>
    Effect.gen(function*() {
      const { requests, waits } = yield* refuseEveryRequest(
        listBranches({ account, repositoryName: "repo" }),
        { code: "InternalFailure", status: 500 }
      )
      assert.strictEqual(requests, 9)
      assertWaits(waits, [250, 500, 1000, 2000, 4000, 5000, 5000, 5000])
    }))

  it.effect("sends a read that cannot succeed once", () =>
    Effect.gen(function*() {
      const { requests } = yield* refuseEveryRequest(
        listBranches({ account, repositoryName: "repo" }),
        { code: "AccessDeniedException", status: 400 }
      )
      assert.strictEqual(requests, 1)
    }))

  it.effect("sends a throttled write at most 3 times", () =>
    Effect.gen(function*() {
      const { requests } = yield* refuseEveryRequest(
        updatePullRequestTitle({ account, pullRequestId: "7", title: "title" }),
        { code: "ThrottlingException", status: 400 }
      )
      assert.strictEqual(requests, 3)
    }))

  it.effect("preserves missing AWS credentials as a typed failure", () =>
    Effect.gen(function*() {
      const client = yield* CodeCommitReadClient
      const result = yield* client.discoverAccount({
        profile: Schema.decodeUnknownSync(AwsProfileName)("control-center-definitely-missing-profile"),
        region: Schema.decodeUnknownSync(AwsRegion)("eu-central-1")
      }).pipe(Effect.result)

      assert.isTrue(Result.isFailure(result))
      if (Result.isFailure(result)) assert.instanceOf(result.failure, AwsCredentialError)
    }).pipe(Effect.provide(liveReadClient)))
})
