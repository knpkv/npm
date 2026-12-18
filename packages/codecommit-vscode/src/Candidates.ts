/**
 * The accounts to ask for a pull request: the enabled accounts in `~/.codecommit/config.json`, one
 * per configured region, the same set the CodeCommit TUI and web app show.
 */
import { ConfigService } from "@knpkv/codecommit-core/ConfigService.js"
import { accountsFromConfig } from "@knpkv/codecommit-core/ReadClient.js"
import { Effect, Schema } from "effect"

/** `~/.codecommit/config.json` could not be read or decoded. */
export class ReviewConfigUnreadableError extends Schema.TaggedError<ReviewConfigUnreadableError>()(
  "ReviewConfigUnreadableError",
  { message: Schema.String }
) {}

/** Enabled accounts from the CodeCommit config. */
export const loadCandidates = Effect.fn("loadCandidates")(function*() {
  const configService = yield* ConfigService
  const config = yield* configService.load.pipe(
    Effect.mapError(() => new ReviewConfigUnreadableError({ message: "Could not read ~/.codecommit/config.json" }))
  )

  return accountsFromConfig(config.accounts)
})
