/**
 * Fetches a single PR's full detail — metadata, approvers, approval rules,
 * and repo account ID in parallel. Returns a {@link PullRequestDetail}
 * transport object.
 *
 * **Mental model**
 *
 * ```
 * codecommit.getPullRequest ─┬─► decodePullRequestDetail
 *                            ├─► fetchApprovers          → { names, arns }
 *                            ├─► evaluateApproval → satisfiedNames, or approval unknown
 *                            └─► fetchRepoAccountId      → repo account ID
 * ```
 *
 * - Shared: {@link buildApprovalRules}, {@link evaluateApproval},
 *   {@link fetchRepoAccountId} from getPullRequests.ts
 * - Runs inside {@link withAwsContext} (Credentials + Region + AwsClientConfig)
 *
 * **Gotchas**
 *
 * - `PullRequestDetail.approvalRules` uses inline struct, not Schema.Class —
 *   class constructors reject plain objects from `buildApprovalRules`
 *
 * @internal
 */
import * as codecommit from "@distilled.cloud/aws/codecommit"
import { Effect, Schema, SchemaGetter } from "effect"
import { PullRequestStatus } from "../Domain.js"
import {
  approverFields,
  buildApprovalRules,
  decodePullRequestStatus,
  evaluateApproval,
  fetchApprovers,
  fetchMergeStatus,
  fetchRepoAccountId,
  MissingPullRequestResponse
} from "./getPullRequests.js"
import {
  type GetPullRequestParams,
  makeApiError,
  normalizeAuthor,
  PullRequestDetail,
  withAwsContext
} from "./internal.js"
import { retryReads } from "./readRetry.js"

const EpochFallback = new Date(0)

// Bidirectional Schema: raw AWS GetPullRequest response, with its status already read, ↔ PullRequestDetail
const RawGetPullRequestResponse = Schema.Struct({
  status: PullRequestStatus,
  pullRequest: Schema.optional(Schema.Struct({
    revisionId: Schema.optional(Schema.String),
    title: Schema.optional(Schema.String),
    description: Schema.optional(Schema.String),
    authorArn: Schema.optional(Schema.String),
    pullRequestTargets: Schema.optional(Schema.Array(Schema.Struct({
      repositoryName: Schema.optional(Schema.String),
      sourceReference: Schema.optional(Schema.String),
      destinationReference: Schema.optional(Schema.String),
      sourceCommit: Schema.optional(Schema.String),
      mergeMetadata: Schema.optional(Schema.Struct({
        mergedBy: Schema.optional(Schema.String)
      }))
    }))),
    creationDate: Schema.optional(Schema.Date),
    lastActivityDate: Schema.optional(Schema.Date)
  }))
})

const RawToPullRequestDetail = RawGetPullRequestResponse.pipe(
  Schema.decodeTo(PullRequestDetail, {
    decode: SchemaGetter.transform((raw) => {
      const pr = raw.pullRequest
      const target = pr?.pullRequestTargets?.[0]
      const mergedByArn = target?.mergeMetadata?.mergedBy
      return {
        revisionId: pr?.revisionId ?? "",
        sourceCommit: target?.sourceCommit ?? "",
        title: pr?.title ?? "",
        description: pr?.description,
        author: pr?.authorArn ? normalizeAuthor(pr.authorArn) : "unknown",
        status: raw.status,
        repositoryName: target?.repositoryName ?? "",
        sourceBranch: target?.sourceReference?.replace(/^refs\/heads\//, "") ?? "",
        destinationBranch: target?.destinationReference?.replace(/^refs\/heads\//, "") ?? "",
        creationDate: pr?.creationDate ?? EpochFallback,
        // Without a last-activity date, the creation date: activity is never earlier, so it is a safe
        // floor, and both reads give the row the same comparable version.
        lastActivityDate: pr?.lastActivityDate ?? pr?.creationDate ?? EpochFallback,
        approvedBy: [],
        mergedBy: mergedByArn ? normalizeAuthor(mergedByArn) : undefined
      }
    }),
    encode: SchemaGetter.transform((detail) => ({
      status: detail.status,
      pullRequest: {
        revisionId: detail.revisionId,
        title: detail.title,
        description: detail.description,
        authorArn: detail.author,
        pullRequestTargets: [{
          repositoryName: detail.repositoryName,
          sourceReference: detail.sourceBranch,
          destinationReference: detail.destinationBranch,
          sourceCommit: detail.sourceCommit
        }],
        creationDate: detail.creationDate,
        lastActivityDate: detail.lastActivityDate
      }
    }))
  })
)

// Effectful decode — ParseError in error channel instead of thrown defect
const decodePullRequestDetail = <UnparsedInput>(raw: UnparsedInput) =>
  Schema.decodeUnknownEffect(RawToPullRequestDetail)(raw)

const callGetPullRequest = (params: GetPullRequestParams) =>
  Effect.gen(function*() {
    const resp = yield* codecommit.getPullRequest({ pullRequestId: params.pullRequestId })
    // Approval unknown is only truthful about a pull request that was read.
    if (resp.pullRequest === undefined) {
      return yield* new MissingPullRequestResponse({ pullRequestId: params.pullRequestId })
    }
    const status = yield* decodePullRequestStatus(
      params.pullRequestId,
      resp.pullRequest.pullRequestStatus,
      resp.pullRequest.pullRequestTargets?.[0]?.mergeMetadata?.isMerged === true
    )
    const revisionId = resp.pullRequest.revisionId ?? ""
    const repoName = resp.pullRequest.pullRequestTargets?.[0]?.repositoryName ?? ""
    const [detail, approvers, evaluation, repoAccountId, isMergeable] = yield* Effect.all([
      decodePullRequestDetail({ ...resp, status }),
      fetchApprovers(params.pullRequestId, revisionId),
      evaluateApproval(params.pullRequestId, revisionId),
      fetchRepoAccountId(repoName),
      // As the listing reads it, so a re-read writes the whole row, mergeability included.
      fetchMergeStatus(repoName, resp.pullRequest.pullRequestTargets?.[0])
    ], { concurrency: 5 })
    const approvalRules = yield* buildApprovalRules(resp.pullRequest?.approvalRules ?? [], evaluation.satisfiedNames)
    return new PullRequestDetail({
      ...detail,
      ...approverFields(approvers),
      approvalRules,
      repoAccountId: repoAccountId || undefined,
      isMergeable,
      isApproved: evaluation.isApproved,
      approvalUnknown: evaluation.approvalUnknown
    })
  }).pipe(
    Effect.mapError((cause) => makeApiError("getPullRequest", params.account.profile, params.account.region, cause))
  )

export const getPullRequest = (params: GetPullRequestParams) =>
  withAwsContext(
    "getPullRequest",
    params.account,
    callGetPullRequest(params).pipe(retryReads)
  )
