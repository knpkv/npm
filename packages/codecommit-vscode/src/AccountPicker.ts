/**
 * The person's choice when more than one account holds a pull request with this repository name
 * and id. The editor shows a quick pick; tests answer directly.
 */
import type { PullRequestAccountMatch } from "@knpkv/codecommit-core/ReadClient.js"
import { Context, type Effect, Schema } from "effect"
import type * as Array from "effect/Array"

import type { EditorCallError } from "./EditorCall.js"

/** The person closed the pick without choosing. */
export class AccountPickCancelledError extends Schema.TaggedError<AccountPickCancelledError>()(
  "AccountPickCancelledError",
  { candidates: Schema.Finite }
) {}

/** Picks one of several accounts that hold the pull request. */
export class AccountPicker extends Context.Service<AccountPicker, {
  readonly pick: (
    matches: Array.NonEmptyReadonlyArray<PullRequestAccountMatch>
  ) => Effect.Effect<PullRequestAccountMatch, AccountPickCancelledError | EditorCallError>
}>()("@knpkv/codecommit-vscode/AccountPicker") {}
