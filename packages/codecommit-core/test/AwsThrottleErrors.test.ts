import * as AwsErrors from "@distilled.cloud/aws/Errors"
import { assert, describe, it } from "@effect/vitest"

import { isThrottleCause, throttleTags } from "../src/AwsThrottleErrors.js"

describe("isThrottleCause", () => {
  it("recognises every service's throttle by tag, by name, and by the wire tag of an unknown error", () => {
    for (const tag of throttleTags) {
      assert.isTrue(isThrottleCause({ _tag: tag }), tag)
      assert.isTrue(isThrottleCause({ name: tag }), tag)
      assert.isTrue(
        isThrottleCause(new AwsErrors.UnknownAwsError({ errorTag: tag, errorData: undefined, message: "slow down" })),
        tag
      )
    }
  })

  it("names the throttles of the Query, JSON, S3 and EC2 protocols", () => {
    assert.deepStrictEqual(
      [...throttleTags].sort(),
      ["RequestLimitExceeded", "SlowDown", "Throttling", "ThrottlingException", "TooManyRequestsException"]
    )
  })

  it("keeps other provider failures out", () => {
    assert.isFalse(isThrottleCause(new AwsErrors.AccessDeniedException({ message: "not authorized" })))
    assert.isFalse(isThrottleCause({ _tag: "InternalFailure" }))
    assert.isFalse(isThrottleCause({ _tag: "UnknownAwsError", errorTag: "OptInRequired" }))
    assert.isFalse(isThrottleCause({ _tag: "InternalFailure", errorTag: "Throttling" }))
  })

  it("ignores values without a string tag", () => {
    assert.isFalse(isThrottleCause({ _tag: 7 }))
    assert.isFalse(isThrottleCause("ThrottlingException"))
  })
})
