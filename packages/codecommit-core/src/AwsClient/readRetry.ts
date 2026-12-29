/**
 * Retry policy for provider calls that only read.
 *
 * The SDK's own default stops after 2 retries. CodeCommit throttles even small
 * repositories, so a queue refresh needs more patience than that. Calls that write
 * must not use this policy: they keep the SDK default, because a lost reply leaves
 * it unknown whether the write happened.
 *
 * @internal
 */
import { isTransientError } from "@distilled.cloud/aws/Category"
import * as Retry from "@distilled.cloud/aws/Retry"
import { Effect, Option } from "effect"

/** Retries after the first attempt of a read; also what an exhausted throttle reports. */
export const READ_RETRIES = 8

/** About 20 seconds of patience in total. A server-sent wait time takes precedence. */
const readRetryPolicy: Retry.Options = {
  while: isTransientError,
  backoff: {
    baseMs: 250,
    factor: 2,
    capMs: 5000,
    minThrottleMs: 500,
    jitterMs: 50,
    maxRetries: READ_RETRIES,
    serverHint: true
  }
}

/** The policy a read runs under: the caller's own when one is provided, otherwise the read policy. */
export const currentReadRetry: Effect.Effect<Retry.Policy> = Effect.serviceOption(Retry.Retry).pipe(
  Effect.map(Option.getOrElse(() => readRetryPolicy))
)

/** Runs every provider call inside the effect under {@link currentReadRetry}. */
export const retryReads = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, Exclude<R, Retry.Retry>> =>
  Effect.provideServiceEffect(effect, Retry.Retry, currentReadRetry)
