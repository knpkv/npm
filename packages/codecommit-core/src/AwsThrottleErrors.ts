/**
 * Classify AWS provider errors that mean the request was throttled.
 *
 * Shared by Control Center's AWS adapters so a slowed-down call reads as a rate limit wherever it surfaces,
 * rather than as a rate limit in one adapter and an outage in the next. Each AWS protocol names its throttle
 * differently: `Throttling` (Query), `ThrottlingException` and `TooManyRequestsException` (JSON and
 * REST-JSON), `SlowDown` (S3) and `RequestLimitExceeded` (EC2).
 *
 * @example
 * ```typescript
 * import { isThrottleCause } from "@knpkv/codecommit-core/AwsThrottleErrors.js"
 *
 * if (isThrottleCause(error.cause)) {
 *   // back off and try again later
 * }
 * ```
 *
 * @module
 */
import { Predicate } from "effect"

/** Provider error tags that mean the request was throttled. */
export const throttleTags: ReadonlySet<string> = new Set([
  "Throttling",
  "ThrottlingException",
  "TooManyRequestsException",
  "SlowDown",
  "RequestLimitExceeded"
])

const stringProperty = <Value>(value: Value, key: "_tag" | "errorTag" | "name"): string =>
  Predicate.hasProperty(value, key) && Predicate.isString(value[key]) ? value[key] : ""

/**
 * Whether a provider error says the request was throttled: its tag, its `name`, or, for an error the
 * provider client doesn't know (`UnknownAwsError`), its wire tag.
 */
export const isThrottleCause = <Cause>(cause: Cause): boolean =>
  throttleTags.has(stringProperty(cause, "_tag")) ||
  throttleTags.has(stringProperty(cause, "name")) ||
  (stringProperty(cause, "_tag") === "UnknownAwsError" && throttleTags.has(stringProperty(cause, "errorTag")))
