/**
 * `jcf sync`: the commands that compare Clockify with Jira and fill in what one is missing.
 *
 * @module
 */
import { Console } from "effect"
import { Command } from "effect/cli"
import { reconcile } from "./reconcile.js"
import { review } from "./review.js"

export const sync = Command.make("sync", {}, () => Console.log("Usage: jcf sync reconcile | jcf sync review")).pipe(
  Command.withDescription("Compare Clockify and Jira and fill in what one is missing"),
  Command.withSubcommands([
    reconcile.pipe(
      Command.withDescription("Compare a day or week of Clockify entries with Jira worklogs, and copy what is missing")
    ),
    review.pipe(
      Command.withDescription(
        "Review entries no session claims and mark the window reviewed, so reconcile stops holding on it"
      )
    )
  ])
)
