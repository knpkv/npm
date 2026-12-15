import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Predicate, Schema, Stream } from "effect"
import type { HttpClientRequest } from "effect/http"
import { HttpClient, HttpClientResponse } from "effect/http"
import { getPullRequest } from "../src/AwsClient/getPullRequest.js"
import { getPullRequests } from "../src/AwsClient/getPullRequests.js"
import { AwsProfileName, AwsRegion } from "../src/Domain.js"
import { type AwsClientError, describeAwsClientError } from "../src/Errors.js"
import { codeCommitMockAwsClientConfig } from "../src/MockTransport.js"

const account = {
  profile: Schema.decodeSync(AwsProfileName)("dev"),
  region: Schema.decodeSync(AwsRegion)("eu-west-1")
}

/** What CodeCommit says about the one pull request: its raw status, if any, and whether it was merged. */
interface Reported {
  readonly status: string | undefined
  readonly isMerged: boolean
}

/** One CodeCommit account with one pull request, `7`, answered at the AWS JSON protocol. */
const codeCommit = (reported: Reported) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) => answer(reported, request, (request.headers["x-amz-target"] ?? "").split(".").at(-1)))
  ).pipe(Layer.merge(codeCommitMockAwsClientConfig))

const answer = (
  reported: Reported,
  request: HttpClientRequest.HttpClientRequest,
  operation: string | undefined
) => {
  const json = (body: Schema.Json, status = 200) =>
    Effect.succeed(HttpClientResponse.fromWeb(
      request,
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/x-amz-json-1.1" }
      })
    ))
  switch (operation) {
    case "ListRepositories":
      return json({ repositories: [{ repositoryName: "repo" }] })
    case "ListPullRequests":
      return json({ pullRequestIds: ["7"] })
    case "GetPullRequest":
      return json({
        pullRequest: {
          pullRequestId: "7",
          title: "Status read",
          authorArn: "arn:aws:iam::111111111111:user/author",
          ...(reported.status !== undefined && { pullRequestStatus: reported.status }),
          revisionId: "rev-1",
          creationDate: 1_700_000_000,
          lastActivityDate: 1_700_000_000,
          pullRequestTargets: [{
            repositoryName: "repo",
            sourceReference: "refs/heads/feature",
            destinationReference: "refs/heads/main",
            sourceCommit: "a".repeat(40),
            destinationCommit: "b".repeat(40),
            mergeMetadata: { isMerged: reported.isMerged }
          }]
        }
      })
    case "GetRepository":
      return json({ repositoryMetadata: { accountId: "111111111111" } })
    case "GetPullRequestApprovalStates":
      return json({ approvals: [] })
    case "GetMergeConflicts":
      return json({ mergeable: true })
    case "EvaluatePullRequestApprovalRules":
      return json({ evaluation: { approved: false, approvalRulesSatisfied: [] } })
    case undefined:
    default:
      return json({ __type: "UnknownOperationException", message: "unknown" }, 400)
  }
}

/** The status CodeCommit did not know, when that is why the read failed. */
const unknownStatus = (error: AwsClientError) =>
  error._tag === "AwsApiError" && Predicate.isTagged(error.cause, "UnknownPullRequestStatus")
    ? error.cause
    : undefined

// The listing and the single read decode the status alike, so a diff of their rows compares known statuses.
describe("pull request status at the AWS client boundary", () => {
  const known = [
    { status: "OPEN", isMerged: false, expected: "OPEN" },
    { status: "CLOSED", isMerged: false, expected: "CLOSED" },
    // CodeCommit reports a merged pull request as CLOSED; the merge metadata says it merged.
    { status: "CLOSED", isMerged: true, expected: "MERGED" }
  ]
  for (const { expected, ...reported } of known) {
    it.layer(codeCommit(reported))((it) => {
      it.effect(`reads ${reported.status} (merged: ${reported.isMerged}) as ${expected} on the list and the detail read`, () =>
        Effect.gen(function*() {
          const [listed] = yield* Stream.runCollect(getPullRequests(account))
          const detail = yield* getPullRequest({ account, pullRequestId: "7" })
          expect([listed?.status, detail.status]).toEqual([expected, expected])
        }))
    })
  }

  // A status CodeCommit adds later, or none, must not be read as one we know: the read fails and names it.
  const unknown = [
    { status: "ARCHIVED", label: "ARCHIVED", words: "status ARCHIVED" },
    { status: undefined, label: "no status", words: "no status" }
  ]
  for (const { label, status, words } of unknown) {
    it.layer(codeCommit({ status, isMerged: false }))((it) => {
      it.effect(`fails the list and the detail read with UnknownPullRequestStatus on ${label}`, () =>
        Effect.gen(function*() {
          const listed = yield* Effect.flip(Stream.runCollect(getPullRequests(account)))
          const detail = yield* Effect.flip(getPullRequest({ account, pullRequestId: "7" }))
          const expected = { _tag: "UnknownPullRequestStatus", pullRequestId: "7", status }
          expect([unknownStatus(listed), unknownStatus(detail)]).toMatchObject([expected, expected])
          // The refresh notification names the pull request and what CodeCommit said, not only the tag.
          expect(describeAwsClientError(listed)).toContain(`CodeCommit reported ${words} for pull request 7`)
        }))
    })
  }
})
