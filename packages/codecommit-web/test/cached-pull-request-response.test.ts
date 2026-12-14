import { describe, expect, it } from "@effect/vitest"
import { CacheService } from "@knpkv/codecommit-core"
import { Schema, Struct } from "effect"
import { CachedPullRequestResponse } from "../src/server/Api.js"

// One cache row in its stored form, as the search handler encodes it before responding.
const storedRow = {
  id: "41",
  awsAccountId: "123456789012",
  repoAccountId: null,
  accountProfile: "search-profile",
  accountRegion: "eu-west-1",
  title: "Searchable change",
  description: "Body",
  author: "author",
  repositoryName: "payments",
  creationDate: "2026-08-01T00:00:00.000Z",
  lastModifiedDate: "2026-08-02T00:00:00.000Z",
  observationSeq: 3,
  approvalVersion: "2026-08-02T00:00:00.000Z",
  approvalObservationSeq: 3,
  status: "OPEN",
  sourceBranch: "feature",
  destinationBranch: "main",
  isMergeable: 1,
  isApproved: 0,
  approvalUnknownReason: null,
  approvalBaselineKnown: 1,
  approversUnknown: 0,
  commentCount: 2,
  healthScore: null,
  link: "https://example.invalid/pr/41",
  fetchedAt: "2026-08-02T00:00:00.000Z",
  filesAdded: null,
  filesModified: null,
  filesDeleted: null,
  closedAt: null,
  mergedBy: null,
  approvedBy: "",
  approvedByArns: "",
  commentedBy: "",
  approvalRules: null
} satisfies typeof CacheService.CachedPullRequest.Encoded

// Exactly the columns the endpoint returns; a new column leaving the server is a deliberate choice.
const returnedFields = [
  "accountProfile",
  "accountRegion",
  "approvalUnknownReason",
  "author",
  "awsAccountId",
  "commentCount",
  "creationDate",
  "description",
  "destinationBranch",
  "fetchedAt",
  "id",
  "isApproved",
  "isMergeable",
  "lastModifiedDate",
  "link",
  "repositoryName",
  "sourceBranch",
  "status",
  "title"
]

describe("CachedPullRequestResponse", () => {
  // The response is core's stored cache row trimmed to the fields the endpoint returns, so a change to
  // a field's stored form reaches the API schema instead of failing every search response.
  it("sends the stored form of exactly the returned fields", () => {
    const encoded = Schema.encodeSync(CacheService.CachedPullRequest)(
      Schema.decodeSync(CacheService.CachedPullRequest)(storedRow)
    )
    const sent = Schema.encodeSync(CachedPullRequestResponse)(Schema.decodeSync(CachedPullRequestResponse)(encoded))
    expect(Object.keys(sent).sort()).toEqual(returnedFields)
    expect(sent).toEqual(Struct.pick(encoded, Struct.keys(CachedPullRequestResponse.fields)))
  })

  // Derived from core, the schema rejects what the cache never stores.
  it("rejects a status core does not know", () => {
    expect(() => Schema.decodeUnknownSync(CachedPullRequestResponse)({ ...storedRow, status: "DRAFT" })).toThrow()
  })

  it("requires the approval unknown reason, null when the last evaluation succeeded", () => {
    const { approvalUnknownReason: _omitted, ...withoutReason } = storedRow
    expect(() => Schema.decodeUnknownSync(CachedPullRequestResponse)(withoutReason)).toThrow()
  })
})
