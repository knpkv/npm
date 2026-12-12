/**
 * Caller matching for CodeCommit identities: who authored a pull request, and whose approval an
 * approval rule's pool counts.
 *
 * The two questions follow different rules. Authorship compares account and session (or user)
 * name, so a session under another role is still the same person. Pool membership follows
 * CodeCommit's approval pool syntax, where a fully qualified entry pins the role and a wildcard
 * widens it.
 *
 * @category Read client
 * @module
 */

interface ParsedIdentity {
  readonly accountId: string
  /** The resource after the principal type: `<user>`, `<federated-user>` or `<role>/<session>`. */
  readonly resource: string
  readonly name: string
}

// arn:<partition>:<iam|sts>::<12-digit account>:<type>/<path...>/<name>. Anything else, such as
// `arn::::123456789012:alice`, is not an identity. An IAM user's path segments are dropped; an
// assumed role keeps `<role>/<session>`, as CodeCommit names it.
const isIdentityType = (service: string, type: string): boolean =>
  (service === "iam" && (type === "user" || type === "role")) ||
  (service === "sts" && (type === "assumed-role" || type === "federated-user"))

const parseIdentityArn = (arn: string): ParsedIdentity | null => {
  const parts = arn.trim().split(":")
  if (parts.length !== 6 || parts[0] !== "arn" || parts[1] === "" || parts[3] !== "") return null
  const accountId = parts[4] ?? ""
  const segments = (parts[5] ?? "").split("/")
  const type = segments[0] ?? ""
  const name = segments.at(-1) ?? ""
  const minimumSegments = type === "assumed-role" ? 3 : 2
  if (!/^\d{12}$/.test(accountId) || !isIdentityType(parts[2] ?? "", type)) return null
  if (segments.length < minimumSegments || segments.some((segment) => segment === "" || segment.includes("*"))) {
    return null
  }
  const resource = type === "assumed-role" ? segments.slice(1).join("/") : name
  return { accountId, resource, name }
}

// `*` matches any run of characters, including `/` and none; everything else is literal.
const globMatches = (pattern: string, value: string): boolean => {
  const pieces = pattern.split("*")
  const first = pieces[0] ?? ""
  const last = pieces.at(-1) ?? ""
  if (pieces.length === 1) return pattern === value
  if (!value.startsWith(first) || value.length < first.length + last.length) return false
  let cursor = first.length
  for (const piece of pieces.slice(1, -1)) {
    const found = value.indexOf(piece, cursor)
    if (found === -1) return false
    cursor = found + piece.length
  }
  return value.endsWith(last) && value.length - last.length >= cursor
}

const approversPrefix = "CodeCommitApprovers:"

/**
 * Whether `arn` is the caller: same account and same session or user name (case-insensitive,
 * as IAM names are). Non-ARN values, wildcards and malformed ARNs are never the caller. Use it
 * for authorship; pool membership is {@link isInApprovalPool}.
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
  return caller !== null && other !== null && caller.accountId === other.accountId &&
    caller.name.toLowerCase() === other.name.toLowerCase()
}

/**
 * Whether an approval pool entry counts the caller's approval, following CodeCommit's pool syntax:
 *
 * - a fully qualified ARN, with `*` wildcards, is matched against the whole caller ARN, so
 *   `arn:aws:sts::<acct>:assumed-role/Dev/*` counts every session of `Dev` and
 *   `assumed-role/Dev/alice` does not count `assumed-role/Admin/alice`;
 * - `CodeCommitApprovers:<acct>:<resource>` needs the caller's account and matches `<resource>`,
 *   with `*` wildcards, against the IAM or federated user name, or `<role>/<session>` for an
 *   assumed role. A bare name therefore does not count an assumed-role session; `*alice` or
 *   `Dev/alice` does.
 *
 * - a bare `*` counts everyone.
 *
 * Any other entry counts nobody. An ARN entry must name the caller's account literally, since
 * approval rules don't count other accounts. Matching is case-sensitive, as ARNs are.
 */
export const isInApprovalPool = (callerArn: string, member: string): boolean => {
  const caller = parseIdentityArn(callerArn)
  if (caller === null) return false
  const entry = member.trim()
  if (entry === "*") return true
  if (!entry.startsWith(approversPrefix)) {
    // Only an ARN in the caller's own account: approval rules don't count other accounts.
    const parts = entry.split(":")
    return parts.length === 6 && parts[0] === "arn" && parts[4] === caller.accountId &&
      globMatches(entry, callerArn.trim())
  }
  const rest = entry.slice(approversPrefix.length)
  const separator = rest.indexOf(":")
  if (separator === -1) return false
  return rest.slice(0, separator) === caller.accountId && globMatches(rest.slice(separator + 1), caller.resource)
}

/** How the caller relates to a pull request. */
export type PullRequestRelation = "author" | "reviewer" | "none"

/**
 * The caller's relation to a pull request: `author` when they opened it, `reviewer` when an
 * approval rule's pool counts their approval (wildcard pools included), otherwise `none`. Author
 * wins over reviewer.
 */
export const relationOf = (
  callerArn: string,
  pullRequest: {
    readonly authorArn: string | null
    readonly approvalRules: ReadonlyArray<{ readonly poolMemberArns: ReadonlyArray<string> }>
  }
): PullRequestRelation => {
  if (pullRequest.authorArn !== null && isCaller(callerArn, pullRequest.authorArn)) return "author"
  return pullRequest.approvalRules.some((rule) =>
      rule.poolMemberArns.some((member) => isInApprovalPool(callerArn, member))
    )
    ? "reviewer"
    : "none"
}
