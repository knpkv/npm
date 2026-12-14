/**
 * Copy text to the host clipboard through whichever platform helper is installed.
 *
 * Shared by the TUI and the web server so both try the same helpers in the same order. A copy that
 * only knows `pbcopy` and `xclip` fails on a Wayland-only Linux desktop and on Windows, where the
 * helpers are `wl-copy` and `clip.exe`. A helper that is missing, exits non-zero or hangs passes to
 * the next; the copy fails only when none of them worked.
 *
 * On Linux, `wl-copy` and `xclip` exit 0 and leave a background child that serves the selection.
 * The spawner signals a finished helper's process group when its scope closes, which would take that
 * child, and the copied text, with it. A helper that exits 0 is therefore released (`unref`) first.
 * A helper stopped for hanging gets half a second to exit on SIGTERM before it is killed.
 *
 * @example
 * ```typescript
 * import { Clipboard } from "@knpkv/codecommit-core"
 * import { Effect } from "effect"
 *
 * const copied = Clipboard.copyText(link).pipe(
 *   Effect.as(true),
 *   Effect.catchTag("ClipboardUnavailableError", () => Effect.succeed(false))
 * )
 * ```
 *
 * @module
 */
import { Duration, Effect, Option, Schema, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

/** One platform clipboard helper: an executable that reads the text on standard input. */
export interface ClipboardCommand {
  readonly command: string
  readonly args: ReadonlyArray<string>
}

/** Clipboard helpers in the order they are tried: macOS, Wayland, X11, then Windows and WSL. */
export const clipboardCommands: ReadonlyArray<ClipboardCommand> = [
  { command: "pbcopy", args: [] },
  { command: "wl-copy", args: [] },
  { command: "xclip", args: ["-selection", "clipboard"] },
  { command: "clip.exe", args: [] }
]

/** How long one helper may take before it is stopped and the next one is tried. */
export const helperTimeout: Duration.Duration = Duration.seconds(2)

// How long a stopped helper gets to exit on SIGTERM before it is killed, so one that ignores the
// signal cannot hold up the next helper.
const helperKillGrace = Duration.millis(500)

/** No clipboard helper copied the text. `attempts` says why each one failed, in the order tried. */
export class ClipboardUnavailableError extends Schema.TaggedError<ClipboardUnavailableError>()(
  "ClipboardUnavailableError",
  { attempts: Schema.Array(Schema.String) }
) {
  override get message(): string {
    return `No clipboard helper copied the text: ${this.attempts.join("; ")}`
  }
}

/**
 * Copy `text` with the first of `commands` that starts and exits 0 within {@link helperTimeout}. Later
 * commands are not run once one succeeds.
 */
export const copyTextWith = Effect.fn("Clipboard.copyTextWith")(
  function*(commands: ReadonlyArray<ClipboardCommand>, text: string) {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    // `None` when the helper copied the text, otherwise why it did not.
    const attempt = ({ args, command }: ClipboardCommand) =>
      Effect.scoped(
        Effect.gen(function*() {
          const handle = yield* spawner.spawn(
            ChildProcess.make(command, args, {
              stdin: Stream.make(text).pipe(Stream.encodeText),
              stdout: "ignore",
              stderr: "ignore",
              forceKillAfter: helperKillGrace
            })
          )
          const exitCode = yield* handle.exitCode
          if (exitCode !== 0) return Option.some(`${command} exited ${exitCode}`)
          // Keep the background child that `wl-copy` and `xclip` leave to serve the selection.
          yield* Effect.asVoid(handle.unref)
          return Option.none<string>()
        })
      ).pipe(
        Effect.timeoutOption(helperTimeout),
        Effect.map(Option.getOrElse(() => Option.some(`${command} timed out`))),
        Effect.catchTag("PlatformError", (error) => Effect.succeedSome(`${command}: ${error.message}`))
      )
    const attempts: Array<string> = []
    for (const command of commands) {
      const failure = yield* attempt(command)
      if (Option.isNone(failure)) return
      attempts.push(failure.value)
    }
    return yield* new ClipboardUnavailableError({ attempts })
  }
)

/** Copy `text` with the first platform helper in {@link clipboardCommands} that works. */
export const copyText = Effect.fn("Clipboard.copyText")(function*(text: string) {
  return yield* copyTextWith(clipboardCommands, text)
})
