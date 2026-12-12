/**
 * A macOS banner sink for `@knpkv/notify-core`, through `terminal-notifier`: one banner per notice, a
 * click opens the notice's URL.
 *
 * **Mental model**
 *
 * - Banners are grouped by source and item (`-group`), so a newer banner for the same item replaces the
 *   older one in Notification Center instead of stacking.
 * - `terminal-notifier` must be on `PATH`, or named by `command`. A missing binary, a non-zero exit or a
 *   hang past {@link TIMEOUT} is a `SinkFailed`, and the notice is offered again next pass.
 *
 * @example
 * ```ts
 * import { Sinks } from "@knpkv/notify-core"
 * import { makeMacosSink } from "@knpkv/notify-macos"
 *
 * const sinks = Layer.effect(Sinks, Effect.map(makeMacosSink(), (sink) => [sink]))
 * ```
 *
 * @module
 */
import type { Notice, Sink } from "@knpkv/notify-core"
import { SinkFailed } from "@knpkv/notify-core"
import * as Duration from "effect/Duration"
import * as Effect from "effect/Effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

/** How long one banner may take before it counts as failed. */
export const TIMEOUT = Duration.seconds(10)

/** Options for {@link makeMacosSink}. */
export interface MacosSinkOptions {
  /** The sink's name in reports. Default `macos`. */
  readonly name?: string | undefined
  /** The `terminal-notifier` executable. Default `terminal-notifier`, from `PATH`. */
  readonly command?: string | undefined
  /** A system sound name such as `default` or `Glass`. Silent when absent. */
  readonly sound?: string | undefined
}

/** The `terminal-notifier` arguments for a notice. Pure, so the banner's shape is testable anywhere. */
export const argsOf = (notice: Notice, options: Pick<MacosSinkOptions, "sound"> = {}): ReadonlyArray<string> => [
  "-title",
  asText(notice.title),
  "-subtitle",
  asText(notice.source),
  "-message",
  asText(notice.lines.join("\n")),
  "-group",
  asText(`${notice.source}:${notice.key}`),
  ...(notice.url === undefined ? [] : ["-open", withoutNul(notice.url)]),
  ...(options.sound === undefined ? [] : ["-sound", withoutNul(options.sound)])
]

// A NUL byte cannot cross exec(2), and Node throws rather than truncate; text from a source may carry one.
const withoutNul = (arg: string): string => arg.replaceAll("\u0000", "")

// terminal-notifier reads a leading "-" as an option and "[" as a placeholder, and parses a value through
// NSUserDefaults, which reads a leading "(", "{", "\"" or "<" as a property list. A zero-width space in
// front is none of those and does not show. NULs go first, so removing one cannot expose such a lead.
const asText = (text: string): string => withoutNul(text).replace(/^[-[({"<]/u, "\u200B$&")

/** Builds the sink. Needs a `ChildProcessSpawner` (from `@effect/platform-node`'s `NodeServices`). */
export const makeMacosSink = Effect.fn("notify.makeMacosSink")(function*(options: MacosSinkOptions = {}) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const name = options.name ?? "macos"
  const command = options.command ?? "terminal-notifier"
  const failed = (detail: string) => new SinkFailed({ sink: name, detail })
  return {
    name,
    deliver: (notice: Notice) =>
      spawner.exitCode(ChildProcess.make(command, argsOf(notice, options), { stdout: "ignore", stderr: "ignore" }))
        .pipe(
          Effect.timeout(TIMEOUT),
          Effect.mapError((error) =>
            failed(
              error._tag === "TimeoutError"
                ? `${command} did not finish in ${Duration.format(TIMEOUT)}`
                : `${command}: ${error.message}`
            )
          ),
          Effect.flatMap((code) => code === 0 ? Effect.void : Effect.fail(failed(`${command} exited ${code}`)))
        )
  } satisfies Sink
})
