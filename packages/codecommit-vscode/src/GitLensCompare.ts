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
 */
import { Context, Data, Effect } from "effect"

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

  const args: GitLensCompareArgs = { repoPath: review.checkoutPath, ref1: sourceCommit, ref2: baseCommit }
  yield* gitLens.compare(args)
  return GitLensCompareResult.Opened({ args })
})
