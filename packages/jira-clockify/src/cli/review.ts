/**
 * `jcf sync review`: a person's private review of the provider entries no session claims.
 *
 * Session writes hold while earlier provider entries in a window are not linked to any session:
 * jcf cannot tell whether such an entry already covers the time it is about to write. This command
 * shows those entries and, after the person types how many there are, marks them reviewed so
 * reconcile stops holding on them while they stay as shown. It needs a terminal on both ends, so an
 * agent or a script reading pipes can neither read the private entries nor clear the hold; nothing
 * is ever marked without the typed count.
 *
 * Limit: a program that opens a pseudo-terminal of its own (`script -q`, a pty library) looks like a
 * person at a terminal and can type the count. The guard stops an agent that runs the command
 * through its ordinary tools, not one built to imitate a terminal.
 *
 * @module
 */
import { Console, Effect, Stdio } from "effect"
import { Command, Flag as Options, Prompt } from "effect/cli"
import { type ProviderReview, ReconcileService, type ReviewEntry } from "../services/ReconcileService.js"
import { formatDuration, localDay } from "../utils/time.js"
import { clip } from "./agentWrite.js"
import { formatSpanBounds } from "./calendar.js"
import { CommandFailed, requireTerminal, toCommandFailed } from "./CommandFailed.js"
import { resolvePeriod } from "./reconcile.js"

const NOT_HERE = "Run jcf sync review yourself in a terminal; nothing was marked."

const providerName = { clockify: "Clockify", jira: "Jira" } satisfies Record<
  ProviderReview["window"]["provider"],
  string
>

const notCleared = {
  marker: "carries a session marker no link claims; stays held",
  linked: "already linked to a session",
  outside: "starts outside the window; review the window it starts in"
} satisfies Record<Exclude<ReviewEntry["status"], "ordinary">, string>

/**
 * Provider text as inert characters: control characters (escape sequences, C1) and bidirectional
 * overrides are shown as `\u{…}`, so a description cannot move the cursor, erase lines or reorder
 * what the person reads before typing the count. Ordinary Unicode passes through.
 */
export const printable = (text: string): string =>
  text.replace(
    /[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu,
    (char) => `\\u{${char.codePointAt(0)?.toString(16) ?? ""}}`
  )

/** One entry as a line: day, time range, ticket, duration and its clipped description. */
const entryLine = (entry: ReviewEntry): string =>
  [
    localDay(new Date(entry.startMs)),
    formatSpanBounds([entry]),
    printable(entry.ticketKey ?? "(no ticket)").padEnd(10),
    formatDuration(Math.round((entry.endMs - entry.startMs) / 1000)).padStart(7),
    clip(printable((entry.description ?? "").replace(/\s+/gu, " ").trim()), 60)
  ].join("  ")

/** The window as the person typed it: first day to last day, both inclusive. */
const windowLabel = (review: ProviderReview): string =>
  `${localDay(new Date(review.window.fromMs))}..${localDay(new Date(review.window.toMs - 1))}`

/** What the review prints before it asks: the entries it would clear, then the ones it would not. */
export const reviewLines = (review: ProviderReview): ReadonlyArray<string> => {
  const ordinary = review.entries.filter((entry) => entry.status === "ordinary")
  const others = review.entries.filter((entry) => entry.status !== "ordinary")
  return [
    `${providerName[review.window.provider]} entries ${
      windowLabel(review)
    } not linked to a session: ${ordinary.length}`,
    ...ordinary.map((entry) => `  ${entryLine(entry)}`),
    ...(others.length === 0 ? [] : [
      "Not cleared by this review:",
      ...others.flatMap((entry) =>
        entry.status === "ordinary" ? [] : [`  ${entryLine(entry)}  (${notCleared[entry.status]})`]
      )
    ])
  ]
}

const requireTerminalOutput = Stdio.Stdio.use((stdio) => stdio.stdoutIsTerminal).pipe(
  Effect.flatMap((terminal) =>
    terminal
      ? Effect.void
      : Effect.fail(new CommandFailed({ message: `This step needs an interactive terminal. ${NOT_HERE}` }))
  )
)

export const review = Command.make(
  "review",
  {
    only: Options.Literals("only", ["clockify", "jira"]).pipe(
      Options.withDescription("The system whose entries to review")
    ),
    since: Options.String("since").pipe(Options.withDescription("First day of the window, YYYY-MM-DD")),
    until: Options.String("until").pipe(Options.withDescription("Last day of the window (inclusive), YYYY-MM-DD"))
  },
  ({ only, since, until }) =>
    Effect.gen(function*() {
      yield* requireTerminal(NOT_HERE)
      yield* requireTerminalOutput
      const period = resolvePeriod({ week: false, since, until })
      if ("error" in period) return yield* new CommandFailed({ message: period.error })
      const service = yield* ReconcileService
      const shown = yield* service.reviewEntries(period, only).pipe(Effect.mapError(toCommandFailed))
      yield* Effect.forEach(reviewLines(shown), (line) => Console.log(line))
      const count = shown.entries.filter((entry) => entry.status === "ordinary").length
      if (count === 0) {
        yield* Console.log("No entries this review can clear; nothing marked.")
        return
      }
      const answer = yield* Prompt.String({
        message: `Type ${count} to mark these ${count} entries reviewed for ${
          windowLabel(shown)
        }; anything else cancels`
      }).pipe(
        // Ctrl-C, Ctrl-D or a closed input is an answer too: cancel.
        Effect.catchTag("QuitError", () => Effect.succeed(""))
      )
      // The exact count, nothing around it: a stray space is not a deliberate answer.
      if (answer !== String(count)) {
        yield* Console.log("Cancelled; nothing marked.")
        return
      }
      yield* service.markReviewed(shown).pipe(Effect.mapError(toCommandFailed))
      yield* Console.log(
        `Marked ${providerName[shown.window.provider]} ${
          windowLabel(shown)
        } reviewed; reconcile no longer holds on these entries.`
      )
    })
)
