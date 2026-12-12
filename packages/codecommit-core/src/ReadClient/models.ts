/**
 * Schema-decoded read models for immutable CodeCommit pull request revisions
 * and complete changed-file inventory pages.
 *
 * @category Read client
 * @module
 */
import { Effect, Schema } from "effect"

import { AwsProfileName, AwsRegion, PullRequestId, RepositoryName } from "../Domain.js"

const NonEmptyString = Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty())
const NonEmptyPath = Schema.String.check(Schema.isNonEmpty())

/** Maximum blob content retained by one CodeCommit read. */
export const CODECOMMIT_BLOB_MAXIMUM_BYTES = 1_048_576

/** Opaque CodeCommit pagination token. */
export const CodeCommitPageToken = NonEmptyString.pipe(Schema.brand("CodeCommitPageToken"))

/** Decoded CodeCommit pagination token. */
export type CodeCommitPageToken = typeof CodeCommitPageToken.Type

/** Stable immutable CodeCommit commit identifier. */
export const CodeCommitCommitId = NonEmptyString.pipe(Schema.brand("CodeCommitCommitId"))

/** Decoded immutable CodeCommit commit identifier. */
export type CodeCommitCommitId = typeof CodeCommitCommitId.Type

/**
 * A commit as a person names it: the first line of its message and when it was committed.
 * `title` is null when the message has no text.
 */
export class CodeCommitCommitSummary extends Schema.Class<CodeCommitCommitSummary>("CodeCommitCommitSummary")({
  commitId: CodeCommitCommitId,
  title: Schema.NullOr(Schema.String.check(Schema.isTrimmed(), Schema.isNonEmpty())),
  committedAt: Schema.DateTimeUtc
}) {}

/** Stable immutable CodeCommit blob identifier. */
export const CodeCommitBlobId = NonEmptyString.pipe(Schema.brand("CodeCommitBlobId"))

/** Decoded immutable CodeCommit blob identifier. */
export type CodeCommitBlobId = typeof CodeCommitBlobId.Type

/** Bounded immutable CodeCommit blob content. */
export class CodeCommitBlobContent extends Schema.Class<CodeCommitBlobContent>(
  "CodeCommitBlobContent"
)({
  blobId: CodeCommitBlobId,
  bytes: Schema.Uint8Array.check(
    Schema.makeFilter((bytes) => bytes.byteLength <= CODECOMMIT_BLOB_MAXIMUM_BYTES, {
      expected: `at most ${CODECOMMIT_BLOB_MAXIMUM_BYTES} blob bytes`
    })
  )
}) {
  /** Exact decoded content length without duplicated caller-controlled metadata. */
  get byteLength(): number {
    return this.bytes.byteLength
  }
}

/** Account coordinates used by CodeCommit provider reads. */
export const CodeCommitReadAccount = Schema.Struct({
  profile: AwsProfileName,
  region: AwsRegion
}).annotate({ identifier: "CodeCommitReadAccount" })

/** Decoded account coordinates used by CodeCommit provider reads. */
export type CodeCommitReadAccount = typeof CodeCommitReadAccount.Type

/** One bounded provider page of CodeCommit repository names. */
export class CodeCommitRepositoryPage extends Schema.Class<CodeCommitRepositoryPage>(
  "CodeCommitRepositoryPage"
)({
  repositoryNames: Schema.Array(
    RepositoryName.check(Schema.isTrimmed(), Schema.isNonEmpty(), Schema.isMaxLength(100))
  ).check(Schema.isMaxLength(1_000)),
  nextToken: Schema.NullOr(CodeCommitPageToken)
}) {}

/** Secret-free identity returned by AWS STS for a configured account. */
export class CodeCommitAccountIdentity extends Schema.Class<CodeCommitAccountIdentity>(
  "CodeCommitAccountIdentity"
)({
  accountId: NonEmptyString,
  arn: NonEmptyString
}) {}

/** Secret-free owning account identity for one CodeCommit repository. */
export class CodeCommitRepositoryIdentity extends Schema.Class<CodeCommitRepositoryIdentity>(
  "CodeCommitRepositoryIdentity"
)({
  accountId: NonEmptyString,
  repositoryName: RepositoryName
}) {}

/**
 * One approval rule on a pull request, with its pool decoded from the rule content.
 * `poolMemberArns` are kept as written: an entry may be an exact identity, a role-wide
 * `.../*` wildcard or a bare `*`.
 */
export class CodeCommitApprovalRule extends Schema.Class<CodeCommitApprovalRule>("CodeCommitApprovalRule")({
  approvalRuleId: NonEmptyString,
  approvalRuleName: NonEmptyString,
  requiredApprovals: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  poolMemberArns: Schema.Array(NonEmptyString),
  templateName: Schema.NullOr(NonEmptyString)
}) {}

/** Immutable CodeCommit pull request revision and its exact base/head commits. */
export class CodeCommitPullRequestRevision extends Schema.Class<CodeCommitPullRequestRevision>(
  "CodeCommitPullRequestRevision"
)({
  pullRequestId: PullRequestId,
  revisionId: NonEmptyString,
  repositoryName: RepositoryName,
  title: NonEmptyString,
  description: Schema.optional(Schema.String),
  authorArn: Schema.NullOr(NonEmptyString),
  status: Schema.Literals(["OPEN", "CLOSED", "MERGED"]),
  sourceReference: NonEmptyString,
  destinationReference: NonEmptyString,
  sourceCommit: CodeCommitCommitId,
  destinationCommit: CodeCommitCommitId,
  mergeBase: Schema.NullOr(CodeCommitCommitId),
  creationDate: Schema.Date,
  lastActivityDate: Schema.Date,
  /**
   * Approval rules on the revision; empty when the pull request has none. Defaults to empty when
   * constructed or decoded without it, so revisions encoded before the field existed still decode.
   */
  approvalRules: Schema.Array(CodeCommitApprovalRule).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed([])),
    Schema.withConstructorDefault(Effect.succeed([]))
  )
}) {}

/** One decoded page of pull requests from a repository. */
export class CodeCommitPullRequestIdsPage extends Schema.Class<CodeCommitPullRequestIdsPage>(
  "CodeCommitPullRequestIdsPage"
)({
  pullRequestIds: Schema.Array(PullRequestId),
  nextToken: Schema.NullOr(CodeCommitPageToken)
}) {}

/** One decoded page of hydrated pull requests from a repository. */
export class CodeCommitPullRequestPage extends Schema.Class<CodeCommitPullRequestPage>(
  "CodeCommitPullRequestPage"
)({
  pullRequests: Schema.Array(CodeCommitPullRequestRevision),
  nextToken: Schema.NullOr(CodeCommitPageToken)
}) {}

/** Immutable blob metadata attached to one side of a changed file. */
export class CodeCommitBlobMetadata extends Schema.Class<CodeCommitBlobMetadata>(
  "CodeCommitBlobMetadata"
)({
  blobId: CodeCommitBlobId,
  path: NonEmptyPath,
  mode: NonEmptyString
}) {}

/** One changed file with both provider paths, blobs, and modes preserved. */
export class CodeCommitChangedFile extends Schema.Class<CodeCommitChangedFile>(
  "CodeCommitChangedFile"
)({
  status: Schema.Literals(["added", "modified", "deleted", "renamed"]),
  before: Schema.NullOr(CodeCommitBlobMetadata),
  after: Schema.NullOr(CodeCommitBlobMetadata)
}) {}

/** One bounded provider page from the complete CodeCommit changed-file inventory. */
export class CodeCommitChangedFilesPage extends Schema.Class<CodeCommitChangedFilesPage>(
  "CodeCommitChangedFilesPage"
)({
  files: Schema.Array(CodeCommitChangedFile),
  nextToken: Schema.NullOr(CodeCommitPageToken),
  providerPageLimit: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 }))
}) {}

const ActorArn = Schema.NullOr(NonEmptyString)

const PullRequestEventFields = {
  pullRequestId: PullRequestId,
  eventDate: Schema.Date,
  /** Who caused the event; null when CodeCommit omits it (deleted or system identities). */
  actorArn: ActorArn
}

/**
 * One pull-request event from DescribePullRequestEvents, tagged by what happened.
 * Every CodeCommit event type has its own case. A type CodeCommit adds later decodes as
 * `Unknown`, carrying the provider's `eventType`, so a new type neither breaks the stream nor
 * disappears; a known type missing its metadata still fails as `CodeCommitMalformedResponseError`.
 */
export const CodeCommitPullRequestEvent = Schema.TaggedUnion({
  Created: {
    ...PullRequestEventFields,
    repositoryName: RepositoryName,
    sourceCommitId: CodeCommitCommitId,
    destinationCommitId: CodeCommitCommitId
  },
  StatusChanged: { ...PullRequestEventFields, status: Schema.Literals(["OPEN", "CLOSED"]) },
  SourceReferenceUpdated: {
    ...PullRequestEventFields,
    repositoryName: RepositoryName,
    beforeCommitId: CodeCommitCommitId,
    afterCommitId: CodeCommitCommitId
  },
  MergeStateChanged: {
    ...PullRequestEventFields,
    repositoryName: RepositoryName,
    destinationReference: NonEmptyString,
    isMerged: Schema.Boolean,
    mergedByArn: Schema.NullOr(NonEmptyString),
    mergeCommitId: Schema.NullOr(CodeCommitCommitId)
  },
  ApprovalRuleCreated: { ...PullRequestEventFields, approvalRuleName: NonEmptyString },
  ApprovalRuleUpdated: { ...PullRequestEventFields, approvalRuleName: NonEmptyString },
  ApprovalRuleDeleted: { ...PullRequestEventFields, approvalRuleName: NonEmptyString },
  ApprovalRuleOverridden: {
    ...PullRequestEventFields,
    revisionId: NonEmptyString,
    overrideStatus: Schema.Literals(["OVERRIDE", "REVOKE"])
  },
  ApprovalStateChanged: {
    ...PullRequestEventFields,
    revisionId: NonEmptyString,
    approvalStatus: Schema.Literals(["APPROVE", "REVOKE"])
  },
  Unknown: { ...PullRequestEventFields, eventType: NonEmptyString }
}).annotate({ identifier: "CodeCommitPullRequestEvent" })

/** Decoded pull-request event. */
export type CodeCommitPullRequestEvent = typeof CodeCommitPullRequestEvent.Type

/** One decoded page of pull-request events, oldest provider order preserved. */
export class CodeCommitPullRequestEventsPage extends Schema.Class<CodeCommitPullRequestEventsPage>(
  "CodeCommitPullRequestEventsPage"
)({
  events: Schema.Array(CodeCommitPullRequestEvent),
  nextToken: Schema.NullOr(CodeCommitPageToken)
}) {}

/** Where a file-anchored comment sits; absent for comments on the pull request as a whole. */
export class CodeCommitCommentLocation extends Schema.Class<CodeCommitCommentLocation>("CodeCommitCommentLocation")({
  filePath: NonEmptyPath,
  filePosition: Schema.NullOr(Schema.Int),
  relativeFileVersion: Schema.NullOr(Schema.Literals(["BEFORE", "AFTER"]))
}) {}

/**
 * One pull-request comment. A deleted comment keeps its id and dates; CodeCommit
 * clears its content, so `content` is then the empty string.
 */
export class CodeCommitPullRequestComment extends Schema.Class<CodeCommitPullRequestComment>(
  "CodeCommitPullRequestComment"
)({
  commentId: NonEmptyString,
  pullRequestId: PullRequestId,
  inReplyTo: Schema.NullOr(NonEmptyString),
  authorArn: Schema.NullOr(NonEmptyString),
  content: Schema.String,
  deleted: Schema.Boolean,
  creationDate: Schema.Date,
  lastModifiedDate: Schema.Date,
  location: Schema.NullOr(CodeCommitCommentLocation)
}) {}

/** One decoded page of pull-request comments, flattened across comment locations. */
export class CodeCommitPullRequestCommentsPage extends Schema.Class<CodeCommitPullRequestCommentsPage>(
  "CodeCommitPullRequestCommentsPage"
)({
  comments: Schema.Array(CodeCommitPullRequestComment),
  nextToken: Schema.NullOr(CodeCommitPageToken)
}) {}
