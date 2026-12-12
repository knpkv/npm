import { assert, describe, it } from "@effect/vitest"

import { isCaller, isInApprovalPool, relationOf } from "../src/ReadClient/identity.js"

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

  it("rejects ARNs that are not IAM or STS identities", () => {
    const malformed = [
      "arn::::123456789012:alice@example.com",
      "arn:aws:sts:eu-west-1:123456789012:assumed-role/AWSReservedSSO_Developer_abc/alice@example.com",
      "arn:aws:sts::12345:assumed-role/AWSReservedSSO_Developer_abc/alice@example.com",
      "arn:aws:s3::123456789012:user/alice@example.com",
      "arn:aws:sts::123456789012:assumed-role/alice@example.com",
      "arn:aws:iam::123456789012:group/alice@example.com",
      "arn:aws:sts::123456789012:assumed-role/*/alice@example.com"
    ]
    for (const arn of malformed) {
      assert.isFalse(isCaller(caller, arn), arn)
      assert.isFalse(isInApprovalPool(arn, "*"), arn)
    }
  })
})

describe("isInApprovalPool", () => {
  const sso = "arn:aws:sts::123456789012:assumed-role/AWSReservedSSO_Developer_abc/Alice@Example.com"
  const user = "arn:aws:iam::123456789012:user/engineering/Mary_Major"
  const federated = "arn:aws:sts::123456789012:federated-user/Mary_Major"

  it("counts an exact fully qualified ARN, and nothing under another role or principal type", () => {
    assert.isTrue(isInApprovalPool(sso, sso))
    assert.isFalse(
      isInApprovalPool("arn:aws:sts::123456789012:assumed-role/AWSReservedSSO_Admin_def/Alice@Example.com", sso)
    )
    assert.isFalse(isInApprovalPool("arn:aws:iam::123456789012:user/Alice@Example.com", sso))
  })

  it("counts every session of a role-wide wildcard ARN, in that account only", () => {
    const team = "arn:aws:sts::123456789012:assumed-role/AWSReservedSSO_Developer_abc/*"
    assert.isTrue(isInApprovalPool(sso, team))
    assert.isFalse(isInApprovalPool(sso, "arn:aws:sts::123456789012:assumed-role/AWSReservedSSO_Admin_def/*"))
    assert.isFalse(
      isInApprovalPool("arn:aws:sts::999999999999:assumed-role/AWSReservedSSO_Developer_abc/Alice@Example.com", team)
    )
  })

  it("matches CodeCommitApprovers names against IAM and federated users, not assumed-role sessions", () => {
    assert.isTrue(isInApprovalPool(user, "CodeCommitApprovers:123456789012:Mary_Major"))
    assert.isTrue(isInApprovalPool(federated, "CodeCommitApprovers:123456789012:Mary_Major"))
    assert.isFalse(isInApprovalPool(user, "CodeCommitApprovers:999999999999:Mary_Major"))
    assert.isFalse(isInApprovalPool(sso, "CodeCommitApprovers:123456789012:Alice@Example.com"))
  })

  it("matches CodeCommitApprovers role/session names and wildcards against assumed-role sessions", () => {
    assert.isTrue(isInApprovalPool(sso, "CodeCommitApprovers:123456789012:*Alice@Example.com"))
    assert.isTrue(isInApprovalPool(sso, "CodeCommitApprovers:123456789012:AWSReservedSSO_Developer_abc/*"))
    assert.isTrue(
      isInApprovalPool(sso, "CodeCommitApprovers:123456789012:AWSReservedSSO_Developer_abc/Alice@Example.com")
    )
    assert.isFalse(isInApprovalPool(sso, "CodeCommitApprovers:123456789012:AWSReservedSSO_Admin_def/*"))
    assert.isFalse(isInApprovalPool(sso, "CodeCommitApprovers:123456789012:*Bob@Example.com"))
  })

  it("counts a bare wildcard, and never a malformed entry or a non-ARN caller", () => {
    assert.isTrue(isInApprovalPool(sso, "*"))
    assert.isFalse(isInApprovalPool(sso, "CodeCommitApprovers:123456789012"))
    assert.isFalse(isInApprovalPool(sso, "Alice@Example.com"))
    assert.isFalse(isInApprovalPool("not-an-arn", "*"))
  })

  it("counts no ARN entry outside the caller's account and no wildcard that is not an ARN", () => {
    assert.isFalse(isInApprovalPool(sso, "arn:aws:sts::*:assumed-role/AWSReservedSSO_Developer_abc/*"))
    assert.isFalse(isInApprovalPool(sso, "*Alice@Example.com"))
    assert.isFalse(isInApprovalPool(sso, "arn:aws:sts::123456789012:assumed-role/AWSReservedSSO_Developer_abc/*:x"))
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

  it("is reviewer when the caller's role is in a role-wide pool", () => {
    assert.strictEqual(
      relationOf(caller, {
        authorArn: null,
        approvalRules: [rule("arn:aws:sts::123456789012:assumed-role/AWSReservedSSO_Developer_abc/*")]
      }),
      "reviewer"
    )
  })

  it("is none when the pool names the same session under another role, or there are no rules", () => {
    assert.strictEqual(
      relationOf(caller, {
        authorArn: null,
        approvalRules: [rule("arn:aws:sts::123456789012:assumed-role/AWSReservedSSO_Admin_def/Alice@Example.com")]
      }),
      "none"
    )
    assert.strictEqual(relationOf(caller, { authorArn: null, approvalRules: [] }), "none")
  })
})
