/**
 * @title Operation registry — maps operation names to metadata
 *
 * Every gated AWS call has a named operation with a category (read/write)
 * and human-readable description. The gate uses the category for UI
 * badge color; the description appears in the permission prompt modal.
 *
 * `OperationName` is a union of known builtin operations + `(string & {})`
 * for runtime extensions. This gives autocomplete for known ops while
 * allowing {@link registerOperation} to extend at runtime.
 *
 * Builtin operations cover reads (getPullRequests, listBranches, etc.)
 * and writes (createPullRequest, updatePullRequestTitle, and approval
 * rule CRUD: createApprovalRule, updateApprovalRule, deleteApprovalRule).
 * Each entry is one decision a gate asks for. Approval evaluation, approver
 * states and merge conflicts are steps of reading pull requests: they follow
 * `getPullRequests` in a listing and `getPullRequest` for a single read.
 * Gates take {@link BuiltinOperation}, so a call site cannot name an
 * operation the registry lacks.
 *
 * **Common tasks**
 *
 * - Get operation metadata: {@link getOperationMeta}
 * - List all operations: {@link allOperations}
 * - Register new operation: {@link registerOperation}
 *
 * @internal
 */

export interface OperationMeta {
  readonly category: "read" | "write"
  readonly description: string
}

const op = (category: "read" | "write", description: string): OperationMeta => ({ category, description })

const BuiltinOperations = {
  getCallerIdentity: op("read", "Get current user identity"),
  listRepositories: op("read", "List all repositories"),
  getRepository: op("read", "Get repository identity"),
  listPullRequests: op("read", "List PR IDs for a repo"),
  getPullRequests: op("read", "List PRs with approval, approvers and merge status"),
  getPullRequest: op("read", "Single PR with approval, approvers and merge status"),
  getCommentsForPullRequest: op("read", "Fetch PR comments"),
  listBranches: op("read", "List branches"),
  getDifferences: op("read", "Diff stats"),
  getBlob: op("read", "Read immutable file content"),
  getCommit: op("read", "Read a commit's title and time"),
  createPullRequest: op("write", "Create a pull request"),
  updatePullRequestTitle: op("write", "Edit PR title"),
  updatePullRequestDescription: op("write", "Edit PR description"),
  postPullRequestComment: op("write", "Post a comment to a pull request"),
  createApprovalRule: op("write", "Create approval rule"),
  updateApprovalRule: op("write", "Update approval rule"),
  deleteApprovalRule: op("write", "Delete approval rule")
} satisfies Record<string, OperationMeta>

export type BuiltinOperation = keyof typeof BuiltinOperations

// Known literals for autocomplete + string escape hatch for runtime extensions
export type OperationName = BuiltinOperation | (string & {})

const operations = new Map<string, OperationMeta>(Object.entries(BuiltinOperations))

const fallback = (name: string): OperationMeta => ({ category: "read", description: name })

export const getOperationMeta = (name: OperationName): OperationMeta => operations.get(name) ?? fallback(name)

export const allOperations = (): ReadonlyArray<readonly [string, OperationMeta]> => [...operations.entries()]

/** Register an extension and return a cleanup that restores the previous registry entry. */
export const registerOperation = (name: string, meta: OperationMeta): () => void => {
  if (name === "all") {
    throw new Error("The operation name \"all\" is reserved for unfiltered audit queries")
  }
  const previous = operations.get(name)
  operations.set(name, meta)
  return () => {
    if (operations.get(name) !== meta) return
    if (previous === undefined) {
      operations.delete(name)
    } else {
      operations.set(name, previous)
    }
  }
}
