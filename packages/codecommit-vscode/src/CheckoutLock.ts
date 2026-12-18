/**
 * One open at a time per checkout path, across fibers and across editor windows.
 *
 * Each code-server window runs its own extension host, so an in-memory lock would not stop two
 * windows cloning into one directory. The lock is a sibling directory, `<checkout>.lock`: creating
 * a directory is atomic, so exactly one opener gets it. Others wait, then give up naming the lock,
 * which a crashed opener leaves behind for the person to remove.
 */
import { Effect, Predicate, Schedule, Schema } from "effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import type * as PlatformError from "effect/PlatformError"

/** Another opener held the checkout's lock for longer than an open should take. */
export class CheckoutBusyError extends Schema.TaggedError<CheckoutBusyError>()(
  "CheckoutBusyError",
  { lockPath: Schema.String }
) {}

/** How long a second opener waits: a fresh clone of a large repository fits in two minutes. */
const LOCK_RETRY_INTERVAL = "250 millis"
const LOCK_RETRY_ATTEMPTS = 480

const isHeld = (error: PlatformError.PlatformError) => Predicate.isTagged(error.reason, "AlreadyExists")

/** Runs `effect` holding the lock of `checkoutPath`; the lock is removed however it ends. */
export const withCheckoutLock = <A, E, R>(checkoutPath: string, effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const lockPath = `${checkoutPath}.lock`
    yield* fs.makeDirectory(path.dirname(checkoutPath), { recursive: true })

    const acquire = fs.makeDirectory(lockPath).pipe(
      Effect.retry({ while: isHeld, times: LOCK_RETRY_ATTEMPTS, schedule: Schedule.spaced(LOCK_RETRY_INTERVAL) }),
      Effect.catchIf(isHeld, () => Effect.fail(new CheckoutBusyError({ lockPath })))
    )
    // A lock that cannot be removed would block every later open: that is a defect, not an outcome.
    const release = () => fs.remove(lockPath, { recursive: true }).pipe(Effect.orDie)

    return yield* Effect.acquireUseRelease(acquire, () => effect, release)
  })
