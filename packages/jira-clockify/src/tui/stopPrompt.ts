/**
 * The popup the TUI shows while a timer is being stopped or discarded.
 *
 * Stopping walks Closed → ConfirmEnd → (EditEnd →) Comment, and the comment
 * submit stops the timer with the end carried on `Comment`. Discarding is one
 * confirmation. Only one popup is open at a time; the stop result popup is
 * separate because it arrives on its own, after the stop request settles.
 */
import * as Data from "effect/Data"
import { formatClock, resolveCorrectedEnd } from "../utils/time.js"

export type StopPrompt = Data.TaggedEnum<{
  Closed: {}
  Discarding: {}
  ConfirmEnd: {}
  /** The end-time input, prefilled with `defaultValue`; `error` explains the last rejected entry. */
  EditEnd: { readonly defaultValue: string; readonly error: string | null }
  /** The comment input; `correctedEnd` is the end the person entered, or null to end now. */
  Comment: { readonly correctedEnd: Date | null }
}>
export const StopPrompt = Data.taggedEnum<StopPrompt>()

/** Open the end-time input, prefilled with the clock time at `now`. */
export const editEndPrompt = (now: Date) => StopPrompt.EditEnd({ defaultValue: formatClock(now), error: null })

/**
 * Where an entered end time leads: the comment popup carrying the corrected end,
 * or the same input again with the reason it was rejected. A timer whose start
 * is unknown cannot be corrected, so it moves on to the comment and ends now.
 */
export const submitEndPrompt = (params: {
  readonly defaultValue: string
  readonly startedAt: Date | null
  readonly input: string
  readonly now: Date
}) => {
  if (params.startedAt === null) return StopPrompt.Comment({ correctedEnd: null })
  const resolved = resolveCorrectedEnd({ start: params.startedAt, input: params.input, now: params.now })
  return resolved.ok
    ? StopPrompt.Comment({ correctedEnd: resolved.end })
    : StopPrompt.EditEnd({ defaultValue: params.defaultValue, error: resolved.error })
}
