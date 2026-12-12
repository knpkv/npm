/**
 * Which CodeCommit activity becomes a banner line: only pull requests the caller wrote or reviews, every
 * live comment, the activity a person cares about (not rule bookkeeping), and the caller's own marked.
 */
import { describe, expect, it } from "@effect/vitest"
import { CodeCommitReadAccount } from "@knpkv/codecommit-core/ReadClient.js"
import { Schema } from "effect"
import { consoleUrl, itemOf, keyOf, parseKey, preview, whoOf } from "../src/index.js"
import { account, ANN, base, comment, DEVELOPERS, event, ME, ME_ADMIN, revision } from "./fixtures.js"

const activity = [
  event({
    _tag: "ApprovalStateChanged",
    ...base(ANN, "2026-12-01T11:00:00Z"),
    revisionId: "rev-1",
    approvalStatus: "APPROVE"
  }),
  event({ _tag: "ApprovalRuleCreated", ...base(ANN, "2026-12-01T11:01:00Z"), approvalRuleName: "x" }),
  event({
    _tag: "MergeStateChanged",
    ...base(ANN, "2026-12-01T11:02:00Z"),
    repositoryName: "payments",
    destinationReference: "refs/heads/main",
    isMerged: true,
    mergedByArn: ANN,
    mergeCommitId: "c".repeat(40)
  }),
  event({ _tag: "StatusChanged", ...base(ME_ADMIN, "2026-12-01T11:03:00Z"), status: "CLOSED" })
]

const comments = [
  comment("c1", ANN, "Why   round\nhere?", { filePath: "src/money.ts" }),
  comment("c2", ME, "Banker's rounding", { inReplyTo: "c1" }),
  comment("c3", ANN, "", { deleted: true })
]

describe("itemOf", () => {
  it("a pull request the caller wrote tells comments and activity, marking their own", () => {
    const item = itemOf(ME, { account, revision: revision({ authorArn: ME }), events: activity, comments })
    expect(item?.key).toBe("work/eu-west-1/42")
    expect(item?.title).toBe("payments: Fix rounding")
    expect(item?.url).toBe(
      "https://eu-west-1.console.aws.amazon.com/codesuite/codecommit/repositories/payments/pull-requests/42/details?region=eu-west-1"
    )
    expect(item?.events.map(({ byMe, id, text }) => ({ id, byMe, text }))).toEqual([
      { id: "comment:c1", byMe: false, text: "ann@example.test on src/money.ts: Why round here?" },
      { id: "comment:c2", byMe: true, text: "me@example.test replied: Banker's rounding" },
      {
        id: `ApprovalStateChanged:${Date.parse("2026-12-01T11:00:00Z")}:${ANN}`,
        byMe: false,
        text: "ann@example.test approved"
      },
      {
        id: `MergeStateChanged:${Date.parse("2026-12-01T11:02:00Z")}:${ANN}`,
        byMe: false,
        text: "ann@example.test merged it"
      },
      {
        id: `StatusChanged:${Date.parse("2026-12-01T11:03:00Z")}:${ME_ADMIN}`,
        byMe: true,
        text: "me@example.test closed it"
      }
    ])
  })

  it("a pull request whose approval pool counts the caller's role sessions is followed as a reviewer", () => {
    const item = itemOf(ME, {
      account,
      revision: revision({ authorArn: ANN, pool: [DEVELOPERS] }),
      events: [],
      comments: []
    })
    expect(item?.key).toBe("work/eu-west-1/42")
  })

  it("a pull request the caller neither wrote nor reviews is not an item", () => {
    const pool = ["arn:aws:sts::111122223333:assumed-role/Other/*"]
    expect(itemOf(ME, { account, revision: revision({ authorArn: ANN, pool }), events: [], comments })).toBeUndefined()
  })
})

describe("keys and names", () => {
  it("a comment preview is one line, cut between code points", () => {
    expect(preview(`a\n  b`)).toBe("a b")
    expect(preview(`${"a".repeat(138)}😀😀x`)).toBe(`${"a".repeat(138)}😀…`)
  })

  it("a key round-trips, and a foreign key does not parse", () => {
    expect(parseKey(keyOf(account, "42"))).toEqual({ profile: "work", region: "eu-west-1", pullRequestId: "42" })
    expect(parseKey("ABC-7")).toBeUndefined()
  })

  it("a name is the ARN's last path segment, and an unknown actor is Someone", () => {
    expect(whoOf(ANN)).toBe("ann@example.test")
    expect(whoOf(null)).toBe("Someone")
  })

  it("China and GovCloud regions link to their own console domain", () => {
    const inRegion = (region: string) => Schema.decodeSync(CodeCommitReadAccount)({ profile: "work", region })
    expect(consoleUrl(inRegion("cn-north-1"), "r", "7")).toMatch(/^https:\/\/cn-north-1\.console\.amazonaws\.cn\//)
    expect(consoleUrl(inRegion("us-gov-west-1"), "r", "7")).toMatch(
      /^https:\/\/us-gov-west-1\.console\.amazonaws-us-gov\.com\//
    )
    expect(consoleUrl(account, "r", "7")).toMatch(/^https:\/\/eu-west-1\.console\.aws\.amazon\.com\//)
  })

  it("a repository name is escaped in the console URL", () => {
    expect(consoleUrl(account, "a b", "7")).toContain("/repositories/a%20b/pull-requests/7/")
  })
})
