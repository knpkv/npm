---
"@knpkv/codecommit-core": minor
"@knpkv/control-center": patch
---

AWS throttles are classified from one list. `@knpkv/codecommit-core/AwsThrottleErrors.js` exports `throttleTags` and `isThrottleCause`, covering `Throttling`, `ThrottlingException`, `TooManyRequestsException`, `SlowDown` and `RequestLimitExceeded`. Control Center's region discovery no longer reports a `SlowDown` or `RequestLimitExceeded` throttle as an outage, and its CodeCommit plugin now treats `Throttling`, `SlowDown` and `RequestLimitExceeded` as rate limits too. Its CodePipeline plugin now also treats `Throttling` and an unknown provider error whose wire tag is a throttle as a rate limit rather than an outage. Resource discovery also matches a throttle by its `name` and by an unknown provider error's wire tag.
