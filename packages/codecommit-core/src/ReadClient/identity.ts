/**
 * Exact caller matching for CodeCommit identities given as ARNs.
 *
 * Stricter than `Domain.identityMatches`, which compares username tails only: here both the
 * account and the session (or user) name must match, so the same SSO user in another account is
 * not the caller. Role-wide pool entries (`arn:aws:sts::123:assumed-role/Role/*`) and a bare `*`
 * name nobody in particular, so they never match.
 *
 * @category Read client
 * @module
 */

interface ParsedIdentity {
  readonly accountId: string
  readonly name: string
}

// arn:<partition>:<service>:<region>:<account>:<resource>, where the resource is
// `assumed-role/<role>/<session>`, `user/<path>/<name>` or `role/<name>`; the last segment names
// who it is.
const parseIdentityArn = (arn: string): ParsedIdentity | null => {
  const parts = arn.trim().split(":")
  if (parts.length < 6 || parts[0] !== "arn") return null
  const accountId = parts[4] ?? ""
  const resource = parts.slice(5).join(":")
  const name = resource.split("/").at(-1) ?? ""
  if (accountId === "" || name === "" || name === "*") return null
  return { accountId, name: name.toLowerCase() }
}

/**
 * Whether `arn` is the caller: same account and same session or user name (case-insensitive,
 * as IAM names are). Non-ARN values, wildcards and malformed ARNs are never the caller.
 *
 * @example
 * ```typescript
 * const caller = "arn:aws:sts::123456789012:assumed-role/Dev/alice@example.com"
 * isCaller(caller, "arn:aws:sts::123456789012:assumed-role/Admin/alice@example.com") // true
 * isCaller(caller, "arn:aws:sts::123456789012:assumed-role/Dev/*") // false
 * isCaller(caller, "arn:aws:sts::999999999999:assumed-role/Dev/alice@example.com") // false
 * ```
 */
export const isCaller = (callerArn: string, arn: string): boolean => {
  const caller = parseIdentityArn(callerArn)
  const other = parseIdentityArn(arn)
  return caller !== null && other !== null && caller.accountId === other.accountId && caller.name === other.name
}

/** How the caller relates to a pull request. */
export type PullRequestRelation = "author" | "reviewer" | "none"

/**
 * The caller's relation to a pull request: `author` when they opened it, `reviewer` when an
 * approval rule names them in its pool, otherwise `none`. Author wins over reviewer.
 */
export const relationOf = (
  callerArn: string,
  pullRequest: {
    readonly authorArn: string | null
    readonly approvalRules: ReadonlyArray<{ readonly poolMemberArns: ReadonlyArray<string> }>
  }
): PullRequestRelation => {
  if (pullRequest.authorArn !== null && isCaller(callerArn, pullRequest.authorArn)) return "author"
  return pullRequest.approvalRules.some((rule) => rule.poolMemberArns.some((member) => isCaller(callerArn, member)))
    ? "reviewer"
    : "none"
}
