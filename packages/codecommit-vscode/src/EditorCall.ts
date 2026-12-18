/**
 * Runs one editor API call (a command, a prompt, closing tabs) as a typed effect. A rejected call
 * fails with {@link EditorCallError}, which reaches the person like any other failure instead of
 * becoming a defect that only the log shows.
 *
 * `main.ts` wraps every `vscode` promise with {@link editorCall}; the ast-grep rule
 * `no-effect-promise-in-vscode-extension` keeps `Effect.promise` out of this package.
 */
import { Effect, Predicate, Schema } from "effect"

/** An editor call was rejected. `call` names it, e.g. `vscode.openFolder`. */
export class EditorCallError extends Schema.TaggedError<EditorCallError>()(
  "EditorCallError",
  { call: Schema.String, message: Schema.String }
) {}

/** Runs `run`, failing with {@link EditorCallError} named `call` when it rejects. */
export const editorCall = <A>(call: string, run: () => PromiseLike<A>): Effect.Effect<A, EditorCallError> =>
  Effect.tryPromise({
    try: () => Promise.resolve(run()),
    catch: (cause) =>
      new EditorCallError({
        call,
        message: Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
          ? cause.message
          : String(cause)
      })
  })
