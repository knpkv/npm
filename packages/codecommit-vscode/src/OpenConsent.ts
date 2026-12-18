/**
 * The person's yes before an open reads CodeCommit with their credentials, clones, and replaces the
 * window.
 *
 * Any page can send the browser to code-server with an entry file for any pull request URL, so the
 * open asks first, before any AWS call, from what the URL itself says. The editor shows a modal built
 * by {@link openPrompt}; tests answer directly.
 */
import { Context, type Effect, Schema } from "effect"

import type { EditorCallError } from "./EditorCall.js"

/**
 * What the person is asked to approve: only what the URL names, plus whether a review clone of that
 * pull request is already on disk. Title and account are not known yet; finding them is an AWS read.
 */
export interface OpenTarget {
  readonly repositoryName: string
  readonly pullRequestId: string
  readonly region: string
  readonly checkout: "existing" | "new"
}

/** The modal's text and its one confirming button. */
export interface OpenPrompt {
  readonly message: string
  readonly detail: string
  readonly action: string
}

/** The words the person reads before an open; "Open" when the clone is already there. */
export const openPrompt = (target: OpenTarget): OpenPrompt => {
  const message = `Open ${target.repositoryName} PR ${target.pullRequestId}?`
  return target.checkout === "existing"
    ? {
      message,
      detail:
        `Opens the existing review clone (${target.region}), updated to the PR head with the account that holds it, and reopens this window on it.`,
      action: "Open"
    }
    : {
      message,
      detail:
        `Looks the PR up in your enabled accounts for ${target.region}, clones the repository with the account that holds it, and reopens this window on the clone.`,
      action: "Clone and open"
    }
}

/** The person declined the open. */
export class OpenDeclinedError extends Schema.TaggedError<OpenDeclinedError>()(
  "OpenDeclinedError",
  { repositoryName: Schema.String, pullRequestId: Schema.String }
) {}

/** Asks the person whether to open one pull request. */
export class OpenConsent extends Context.Service<OpenConsent, {
  readonly confirm: (target: OpenTarget) => Effect.Effect<void, OpenDeclinedError | EditorCallError>
}>()("@knpkv/codecommit-vscode/OpenConsent") {}
