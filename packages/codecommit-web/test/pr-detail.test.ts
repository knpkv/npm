import { describe, expect, it } from "@effect/vitest"
import { Domain } from "@knpkv/codecommit-core"

import {
  commentNavigationIdentityForCoordinates,
  hasFallbackSandboxCollision,
  isReusableSandbox,
  isStoppingSandbox,
  ownsEnterKey,
  reviewApiAccountId,
  sandboxAccountIdForPullRequest,
  sandboxMatchesPullRequest,
  selectCodeCommitPullRequest
} from "../src/client/components/pr-detail-helpers.js"

import { signedOffByOthers } from "../src/client/components/pr-detail-presentation.js"

const pullRequest = new Domain.PullRequest({
  account: new Domain.Account({
    profile: Domain.AwsProfileName.make("production"),
    region: Domain.AwsRegion.make("eu-west-1"),
    awsAccountId: "111122223333",
    repoAccountId: "111122223333"
  }),
  approvalRules: [],
  approvedBy: [],
  approvedByArns: [],
  author: "reviewer",
  commentedBy: [],
  creationDate: new Date(0),
  destinationBranch: "main",
  id: Domain.PullRequestId.make("42"),
  isApproved: false,
  isMergeable: true,
  lastModifiedDate: new Date(1_000),
  link: "https://example.invalid/pr/42",
  repositoryName: Domain.RepositoryName.make("payments"),
  sourceBranch: "feature",
  status: "OPEN",
  title: "Review"
})

describe("PR detail coordinates", () => {
  it("isolates comment state by the complete PR coordinate", () => {
    const payment = commentNavigationIdentityForCoordinates("111122223333", "42", "payments", "eu-west-1")
    const orders = commentNavigationIdentityForCoordinates("111122223333", "42", "orders", "eu-west-1")
    const otherRegion = commentNavigationIdentityForCoordinates("111122223333", "42", "payments", "us-east-1")

    expect(payment).not.toBe(orders)
    expect(payment).not.toBe(otherRegion)
    expect(payment).toBe(commentNavigationIdentityForCoordinates("111122223333", "42", "payments", "eu-west-1"))
  })

  it("does not reuse a sandbox from another repository or region", () => {
    const sandbox = {
      awsAccountId: "111122223333",
      pullRequestId: "42",
      repositoryName: "payments-us",
      region: "us-east-1"
    }

    expect(sandboxMatchesPullRequest(sandbox, pullRequest)).toBe(false)
    expect(
      sandboxMatchesPullRequest({ ...sandbox, repositoryName: "payments", region: "eu-west-1" }, pullRequest)
    ).toBe(true)
  })

  it("uses the discovered account as the sandbox identity", () => {
    expect(sandboxAccountIdForPullRequest(pullRequest)).toBe("111122223333")
    expect(
      sandboxMatchesPullRequest(
        { awsAccountId: "111122223333", pullRequestId: "42", repositoryName: "payments", region: "eu-west-1" },
        pullRequest
      )
    ).toBe(true)
  })

  it("does not reuse an account-keyed sandbox after the profile changes accounts", () => {
    const changedAccountPullRequest = new Domain.PullRequest({
      ...pullRequest,
      account: new Domain.Account({ ...pullRequest.account, awsAccountId: "999988887777" })
    })

    expect(
      sandboxMatchesPullRequest(
        { awsAccountId: "111122223333", pullRequestId: "42", repositoryName: "payments", region: "eu-west-1" },
        changedAccountPullRequest
      )
    ).toBe(false)
    expect(
      sandboxMatchesPullRequest(
        { awsAccountId: "production", pullRequestId: "42", repositoryName: "payments", region: "eu-west-1" },
        changedAccountPullRequest
      )
    ).toBe(false)
  })

  it("uses the profile for sandbox identity when the account id is empty", () => {
    const profilePullRequest = new Domain.PullRequest({
      ...pullRequest,
      account: new Domain.Account({
        ...pullRequest.account,
        awsAccountId: ""
      })
    })

    expect(
      sandboxMatchesPullRequest(
        { awsAccountId: "production", pullRequestId: "42", repositoryName: "payments", region: "eu-west-1" },
        profilePullRequest
      )
    ).toBe(true)
    expect(
      sandboxMatchesPullRequest(
        { awsAccountId: "", pullRequestId: "42", repositoryName: "payments", region: "eu-west-1" },
        profilePullRequest
      )
    ).toBe(false)
  })

  it("does not reuse a sandbox while its legacy retirement is stopping", () => {
    const stopping: Domain.SandboxStatus = "stopping"
    const stoppingSandbox = {
      awsAccountId: "111122223333",
      pullRequestId: "42",
      repositoryName: "payments",
      region: "eu-west-1",
      status: stopping
    }

    expect(isReusableSandbox(stoppingSandbox, pullRequest)).toBe(false)
    expect(isStoppingSandbox(stoppingSandbox, pullRequest)).toBe(true)
    expect(isReusableSandbox({ ...stoppingSandbox, status: "running" }, pullRequest)).toBe(true)
    expect(isStoppingSandbox({ ...stoppingSandbox, status: "running" }, pullRequest)).toBe(false)
  })

  it("blocks fallback-account sandbox creation beside a numeric sandbox", () => {
    const fallbackPullRequest = new Domain.PullRequest({
      ...pullRequest,
      account: new Domain.Account({ ...pullRequest.account, awsAccountId: "" })
    })
    const numericSandbox = {
      awsAccountId: "111122223333",
      pullRequestId: "42",
      repositoryName: "payments",
      region: "eu-west-1"
    }

    expect(hasFallbackSandboxCollision([numericSandbox], fallbackPullRequest)).toBe(true)
    expect(hasFallbackSandboxCollision([], fallbackPullRequest)).toBe(false)
    expect(hasFallbackSandboxCollision([numericSandbox], pullRequest)).toBe(false)
  })

  it("does not classify the configured numeric profile sandbox as an account collision", () => {
    const numericProfilePullRequest = new Domain.PullRequest({
      ...pullRequest,
      account: new Domain.Account({
        ...pullRequest.account,
        awsAccountId: "",
        profile: Domain.AwsProfileName.make("111122223333")
      })
    })
    const profileSandbox = {
      awsAccountId: "111122223333",
      pullRequestId: "42",
      repositoryName: "payments",
      region: "eu-west-1"
    }

    expect(hasFallbackSandboxCollision([profileSandbox], numericProfilePullRequest)).toBe(false)
    expect(
      hasFallbackSandboxCollision(
        [{ ...profileSandbox, awsAccountId: "999988887777" }],
        numericProfilePullRequest
      )
    ).toBe(true)
  })

  it("gives review APIs a validated account-coordinate token", () => {
    const token = reviewApiAccountId(pullRequest)
    expect(token.startsWith("cc1_")).toBe(true)
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(token.length).toBeLessThan(100)
    expect(token).not.toBe("111122223333")
  })

  it("does not select an arbitrary cached PR from an ambiguous legacy route", () => {
    const other = new Domain.PullRequest({
      ...pullRequest,
      repositoryName: Domain.RepositoryName.make("orders"),
      account: new Domain.Account({
        ...pullRequest.account,
        region: Domain.AwsRegion.make("us-east-1")
      })
    })

    const ambiguous = selectCodeCommitPullRequest([pullRequest, other], {
      accountId: "111122223333",
      pullRequestId: "42"
    })
    expect(ambiguous).toEqual({ pullRequest: null, ambiguous: true })

    const exact = selectCodeCommitPullRequest([pullRequest, other], {
      accountId: "111122223333",
      pullRequestId: "42",
      repositoryName: "orders",
      region: "us-east-1"
    })
    expect(exact).toEqual({ pullRequest: other, ambiguous: false })
  })
})

describe("PR page Enter shortcut", () => {
  it("leaves Enter to a focused link or button, and keeps it on the page body", () => {
    expect(["A", "BUTTON", "SELECT", "SUMMARY"].map((tagName) => ownsEnterKey({ tagName }))).toEqual([
      true,
      true,
      true,
      true
    ])
    expect(ownsEnterKey({ tagName: "BODY" })).toBe(false)
    expect(ownsEnterKey(null)).toBe(false)
  })
})

describe("review evidence from sign-offs", () => {
  // No rules means approval isn't required, not that nobody reviewed: a colleague's sign-off still
  // counts toward time to first review. An unknown approval only has a last known one, so it doesn't.
  it("counts another person's sign-off whether rules required it or not, never while approval is unknown", () => {
    const signed = (fields: Partial<Domain.PullRequest>) =>
      signedOffByOthers(new Domain.PullRequest({ ...pullRequest, ...fields }))
    const satisfied = new Domain.ApprovalRule({
      ruleName: "r",
      requiredApprovals: 1,
      poolMembers: [],
      poolMemberArns: [],
      satisfied: true
    })
    const twoNeeded = new Domain.ApprovalRule({
      ruleName: "two",
      requiredApprovals: 2,
      poolMembers: [],
      poolMemberArns: [],
      satisfied: false
    })
    expect([
      signed({ isApproved: true, approvedBy: ["alice"] }),
      signed({ isApproved: true, approvedBy: ["alice"], approvalRules: [satisfied] }),
      // One of two required sign-offs: pending, but someone reviewed.
      signed({ isApproved: false, approvedBy: ["alice"], approvalRules: [twoNeeded] }),
      signed({ isApproved: true, approvedBy: [] }),
      signed({ isApproved: true, approvedBy: ["reviewer"] }),
      // The author's own sign-off, under another spelling of the identity.
      signed({ isApproved: true, approvedBy: ["arn:aws:iam::111122223333:user/Reviewer"] }),
      signed({ isApproved: true, approvedBy: ["alice"], approvalUnknown: { _tag: "NotPermitted" } }),
      // A last known list may name someone whose approval was since revoked.
      signed({ isApproved: true, approvedBy: ["alice"], approversUnknown: true })
    ]).toEqual([true, true, true, false, false, false, false, false])
  })
})
