/**
 * The person's yes before an open clones with their credentials and replaces the window.
 *
 * Any page can send the browser to code-server with an entry file for any pull request URL, so the
 * open asks first, naming what it will clone and with which account. The editor shows a modal;
 * tests answer directly.
 */
import { Context, type Effect, Schema } from "effect"

import type { EditorCallError } from "./EditorCall.js"

/** What the person is asked to approve. */
export interface OpenTarget {
  readonly repositoryName: string
  readonly pullRequestId: string
  readonly title: string
  readonly profile: string
  readonly accountId: string
  readonly region: string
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
