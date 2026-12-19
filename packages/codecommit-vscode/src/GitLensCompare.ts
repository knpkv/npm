/**
 * Opens the review's comparison in GitLens's Search & Compare view: the merge base against the
 * pull request's head, the same two commits the changed-files view diffs.
 *
 * GitLens is optional. Without it, or when the clone lacks either commit, the comparison is skipped
 * with a {@link GitLensCompareResult} that says why; the pull request has already opened by then.
 *
 * The command is `gitlens.compareWith` with `{ repoPath, ref1, ref2 }`, from GitLens 19.8.0:
 * - `package.json` `contributes.commands` declares `gitlens.compareWith`.
 * - `dist/gitlens.js`, class registering `["gitlens.compareWith", "gitlens.compareHeadWith",
 *   "gitlens.compareWorkingWith"]`: with `repoPath`, `ref1` and `ref2` all set it skips its pickers
 *   and calls `views.searchAndCompare.compare(repoPath, ref1, ref2)`.
 * - The comparison's files list diffs `${ref2}..${ref1}`, two dots, so it does not find a merge base
 *   itself: `ref2` must be the merge base, not the destination tip.
 *
 * GitLens labels the comparison with the refs it was given. When the destination's remote-tracking
 * branch (`origin/main` for `refs/heads/main`) still points at the merge base, `ref2` is that name,
 * which reads better than a SHA and diffs the same commit. Once the destination has moved on, `ref2`
 * stays the merge base's SHA.
 */
import { Context, Data, Effect, Option } from "effect"

import type { EditorCallError } from "./EditorCall.js"
import { ReviewCheckout } from "./ReviewCheckout.js"
import type { ReviewMetadata } from "./ReviewMetadata.js"

/** GitLens's extension id on Open VSX and the Marketplace. */
export const GITLENS_EXTENSION_ID = "eamodio.gitlens"

/** The GitLens command that opens a comparison in Search & Compare. */
export const GITLENS_COMPARE_COMMAND = "gitlens.compareWith"

/** Arguments of {@link GITLENS_COMPARE_COMMAND}: `ref1` is shown compared with `ref2`. */
export interface GitLensCompareArgs {
  readonly repoPath: string
  readonly ref1: string
  readonly ref2: string
}

/** The editor side GitLens needs: whether it is installed, and running its command. */
export interface GitLensHostService {
  readonly installed: Effect.Effect<boolean>
  readonly compare: (args: GitLensCompareArgs) => Effect.Effect<void, EditorCallError>
}

/** The {@link GitLensHostService} in context. */
export class GitLensHost extends Context.Service<GitLensHost, GitLensHostService>()(
  "@knpkv/codecommit-vscode/GitLensHost"
) {}

/** What {@link openGitLensCompare} did. */
export type GitLensCompareResult = Data.TaggedEnum<{
  Opened: { readonly args: GitLensCompareArgs }
  /** GitLens is not installed; the review works without it. */
  NotInstalled: {}
  /** The clone lacks a commit the comparison needs; GitLens would show an error instead. */
  CommitMissing: { readonly commit: string }
}>

/** Constructors and `$match` for {@link GitLensCompareResult}. */
export const GitLensCompareResult = Data.taggedEnum<GitLensCompareResult>()

const BRANCH_PREFIX = "refs/heads/"

/** The clone's remote-tracking name of a branch reference: `refs/heads/main` → `origin/main`. */
export const remoteTrackingName = (reference: string): Option.Option<string> =>
  reference.startsWith(BRANCH_PREFIX) && reference.length > BRANCH_PREFIX.length
    ? Option.some(`origin/${reference.slice(BRANCH_PREFIX.length)}`)
    : Option.none()

/** The destination's remote-tracking name when it resolves to `baseCommit`, else `baseCommit` itself. */
const baseRef = Effect.fn("GitLensCompare.baseRef")(function*(
  checkoutPath: string,
  metadata: ReviewMetadata
) {
  const checkout = yield* ReviewCheckout
  const name = Option.flatMap(Option.fromUndefinedOr(metadata.destinationReference), remoteTrackingName)
  if (Option.isNone(name)) return metadata.baseCommit

  const resolved = yield* checkout.resolveCommit(checkoutPath, name.value)
  return Option.contains(resolved, metadata.baseCommit) ? name.value : metadata.baseCommit
})

/** Open the merge base vs head comparison of the review checkout at `checkoutPath`. */
export const openGitLensCompare = Effect.fn("openGitLensCompare")(function*(
  review: { readonly checkoutPath: string; readonly metadata: ReviewMetadata }
) {
  const gitLens = yield* GitLensHost
  const checkout = yield* ReviewCheckout

  if (!(yield* gitLens.installed)) return GitLensCompareResult.NotInstalled()

  const { baseCommit, sourceCommit } = review.metadata
  for (const commit of [baseCommit, sourceCommit]) {
    if (!(yield* checkout.hasCommit(review.checkoutPath, commit))) {
      return GitLensCompareResult.CommitMissing({ commit })
    }
  }

  const ref2 = yield* baseRef(review.checkoutPath, review.metadata)
  const args: GitLensCompareArgs = { repoPath: review.checkoutPath, ref1: sourceCommit, ref2 }
  yield* gitLens.compare(args)
  return GitLensCompareResult.Opened({ args })
})
