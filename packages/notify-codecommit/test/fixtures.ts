/** Read-client values decoded from raw fields, as `@knpkv/codecommit-core` returns them. */
import {
  CodeCommitPullRequestComment,
  CodeCommitPullRequestEvent,
  CodeCommitPullRequestRevision,
  CodeCommitReadAccount
} from "@knpkv/codecommit-core/ReadClient.js"
import { Schema } from "effect"

export const ME = "arn:aws:sts::111122223333:assumed-role/Developer/me@example.test"
/** The caller in another role: still them. */
export const ME_ADMIN = "arn:aws:sts::111122223333:assumed-role/Admin/me@example.test"
export const DEVELOPERS = "arn:aws:sts::111122223333:assumed-role/Developer/*"
export const ANN = "arn:aws:sts::111122223333:assumed-role/Developer/ann@example.test"

export const account = Schema.decodeSync(CodeCommitReadAccount)({ profile: "work", region: "eu-west-1" })
export const at = (iso: string) => new Date(iso)

/** A revision decoded from raw fields, as the read client returns it. */
export const revision = (fields: {
  readonly authorArn: string | null
  readonly pool?: ReadonlyArray<string>
  readonly status?: "OPEN" | "CLOSED" | "MERGED"
  readonly lastActivity?: string
  readonly pullRequestId?: string
}) =>
  Schema.decodeSync(CodeCommitPullRequestRevision)({
    pullRequestId: fields.pullRequestId ?? "42",
    revisionId: "rev-1",
    repositoryName: "payments",
    title: "Fix rounding",
    authorArn: fields.authorArn,
    status: fields.status ?? "OPEN",
    sourceReference: "refs/heads/fix",
    destinationReference: "refs/heads/main",
    sourceCommit: "a".repeat(40),
    destinationCommit: "b".repeat(40),
    mergeBase: null,
    creationDate: at("2026-12-01T09:00:00Z"),
    lastActivityDate: at(fields.lastActivity ?? "2026-12-01T12:00:00Z"),
    approvalRules: fields.pool === undefined ? [] : [{
      approvalRuleId: "rule-1",
      approvalRuleName: "Two reviewers",
      requiredApprovals: 2,
      poolMemberArns: fields.pool,
      templateName: null
    }]
  })

export const comment = (id: string, authorArn: string, content: string, extra: Partial<{
  readonly inReplyTo: string
  readonly deleted: boolean
  readonly filePath: string
}> = {}) =>
  Schema.decodeSync(CodeCommitPullRequestComment)({
    commentId: id,
    pullRequestId: "42",
    inReplyTo: extra.inReplyTo ?? null,
    authorArn,
    content: extra.deleted === true ? "" : content,
    deleted: extra.deleted ?? false,
    creationDate: at("2026-12-01T10:00:00Z"),
    lastModifiedDate: at("2026-12-01T10:00:00Z"),
    location: extra.filePath === undefined
      ? null
      : { filePath: extra.filePath, filePosition: 3, relativeFileVersion: "AFTER" }
  })

export const base = (actorArn: string | null, iso: string) => ({ pullRequestId: "42", eventDate: at(iso), actorArn })

export const event = Schema.decodeUnknownSync(CodeCommitPullRequestEvent)
