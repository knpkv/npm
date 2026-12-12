import { assert, describe, it } from "@effect/vitest"

import { isCaller, relationOf } from "../src/ReadClient/identity.js"

const caller = "arn:aws:sts::123456789012:assumed-role/AWSReservedSSO_Developer_abc/Alice@Example.com"

describe("isCaller", () => {
  it("matches the same session name in the same account, whatever the role or case", () => {
    assert.isTrue(isCaller(caller, caller))
    assert.isTrue(isCaller(caller, "arn:aws:sts::123456789012:assumed-role/AWSReservedSSO_Admin_def/alice@example.com"))
    assert.isTrue(isCaller(caller, "arn:aws:iam::123456789012:user/alice@example.com"))
  })

  it("never matches another account, another person, a wildcard or a non-ARN", () => {
    assert.isFalse(
      isCaller(caller, "arn:aws:sts::999999999999:assumed-role/AWSReservedSSO_Developer_abc/alice@example.com")
    )
    assert.isFalse(
      isCaller(caller, "arn:aws:sts::123456789012:assumed-role/AWSReservedSSO_Developer_abc/bob@example.com")
    )
    assert.isFalse(isCaller(caller, "arn:aws:sts::123456789012:assumed-role/AWSReservedSSO_Developer_abc/*"))
    assert.isFalse(isCaller(caller, "*"))
    assert.isFalse(isCaller(caller, "alice@example.com"))
    assert.isFalse(isCaller("not-an-arn", caller))
  })
})

describe("relationOf", () => {
  const rule = (...poolMemberArns: ReadonlyArray<string>) => ({ poolMemberArns })

  it("is author when the caller opened the pull request, even if also in a pool", () => {
    assert.strictEqual(relationOf(caller, { authorArn: caller, approvalRules: [rule(caller)] }), "author")
  })

  it("is reviewer when an approval pool names the caller exactly", () => {
    assert.strictEqual(
      relationOf(caller, {
        authorArn: "arn:aws:sts::123456789012:assumed-role/Developer/bob",
        approvalRules: [rule("arn:aws:sts::123456789012:assumed-role/Lead/*"), rule(caller)]
      }),
      "reviewer"
    )
  })

  it("is none for role-wide pools, unknown authors and no rules", () => {
    assert.strictEqual(
      relationOf(caller, {
        authorArn: null,
        approvalRules: [rule("arn:aws:sts::123456789012:assumed-role/AWSReservedSSO_Developer_abc/*", "*")]
      }),
      "none"
    )
    assert.strictEqual(relationOf(caller, { authorArn: null, approvalRules: [] }), "none")
  })
})
