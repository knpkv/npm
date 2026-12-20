import { NodeServices } from "@effect/platform-node"
import { assert, it } from "@effect/vitest"
import { AwsProfileName } from "@knpkv/codecommit-core/Domain.js"
import { AwsApiError } from "@knpkv/codecommit-core/Errors.js"
import { type EnsureCheckoutInput, GitSpawnError } from "@knpkv/codecommit-core/ProfileGitCheckout.js"
import type { CodeCommitReadAccount } from "@knpkv/codecommit-core/ReadClient.js"
import { Array, Deferred, Effect, Fiber, Layer, Option, Ref, Result } from "effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"

import { AccountPickCancelledError, AccountPicker } from "../src/AccountPicker.js"
import { OpenConsent, OpenDeclinedError, type OpenTarget } from "../src/OpenConsent.js"
import { InvalidPullRequestUrlError, MergeBaseMissingError, openPullRequest } from "../src/OpenPullRequest.js"
import { ReviewCheckout } from "../src/ReviewCheckout.js"
import { readReviewMetadata } from "../src/ReviewMetadata.js"
import { checkout, clientLayer, consoleUrl, provider, rawCallerIdentity, rawPullRequest, region } from "./fixtures.js"

/** A profile's name says how its account answers get-pull-request. */
const account = (profile: `${string}.${"holds" | "missing" | "no-merge-base"}`): CodeCommitReadAccount => ({
  profile: AwsProfileName.make(profile),
  region
})

const scripted = provider({
  getCallerIdentity: () => Effect.succeed(rawCallerIdentity),
  getPullRequest: ({ account: requested }) => {
    if (requested.profile.endsWith(".holds")) return Effect.succeed(rawPullRequest({ mergeBase: "merge-base-42" }))
    if (requested.profile.endsWith(".no-merge-base")) return Effect.succeed(rawPullRequest({ mergeBase: null }))
    return Effect.fail(
      new AwsApiError({
        operation: "getPullRequest",
        profile: requested.profile,
        region: requested.region,
        cause: { _tag: "PullRequestDoesNotExistException" }
      })
    )
  }
})

const pickerThatFails = AccountPicker.of({
  pick: (matches) => Effect.fail(new AccountPickCancelledError({ candidates: matches.length }))
})

const consentThatAgrees = OpenConsent.of({ confirm: () => Effect.void })

/** A fake clone: leaves the `.git` directory a real one would, where the review record goes. */
const fakeClone = (
  { fs, path }: { readonly fs: FileSystem.FileSystem; readonly path: Path.Path },
  input: EnsureCheckoutInput
) =>
  fs.makeDirectory(path.join(input.path, ".git"), { recursive: true }).pipe(
    Effect.as({ path: input.path, head: input.sourceCommit, cloned: true }),
    Effect.orDie
  )

/**
 * Runs the open in a fresh temp review root, recording what the git boundary was asked to place.
 * `clonedFor` leaves an earlier review clone of PR 42 under each named account id.
 */
const openIn = Effect.fn("openIn")(function*(
  {
    candidates,
    clonedFor = [],
    consent = consentThatAgrees,
    picker = pickerThatFails,
    pointing = Effect.succeed(true)
  }: {
    readonly candidates: ReadonlyArray<CodeCommitReadAccount>
    readonly clonedFor?: ReadonlyArray<string>
    /** What `git remote set-head` reports: set, refused (`false`) or failed to start. */
    readonly pointing?: Effect.Effect<boolean, GitSpawnError>
    readonly picker?: AccountPicker["Service"]
    readonly consent?: OpenConsent["Service"]
  }
) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const tempDirectory = yield* fs.makeTempDirectoryScoped({ prefix: "codecommit-review-" })
  const reviewRoot = path.join(tempDirectory, "review")
  yield* Effect.forEach(
    clonedFor,
    (accountId) =>
      fs.makeDirectory(path.join(reviewRoot, accountId, "eu-west-1", "payments-api", "pr-42", ".git"), {
        recursive: true
      })
  )
  const placed = yield* Ref.make<ReadonlyArray<EnsureCheckoutInput>>([])
  const pointed = yield* Ref.make<ReadonlyArray<{ readonly checkoutPath: string; readonly branch: string }>>([])
  const result = yield* openPullRequest({ url: consoleUrl, candidates, reviewRoot }).pipe(
    Effect.provideService(AccountPicker, picker),
    Effect.provideService(OpenConsent, consent),
    Effect.provideService(
      ReviewCheckout,
      checkout({
        ensure: (input) => Ref.update(placed, Array.append(input)).pipe(Effect.andThen(fakeClone({ fs, path }, input))),
        pointOriginHead: (checkoutPath, branch) =>
          Ref.update(pointed, Array.append({ checkoutPath, branch })).pipe(Effect.andThen(pointing))
      })
    ),
    Effect.result
  )
  return { result, reviewRoot, placed: yield* Ref.get(placed), pointed: yield* Ref.get(pointed) }
})

it.layer(Layer.mergeAll(clientLayer(scripted), NodeServices.layer))("openPullRequest", (it) => {
  it.effect("clones the one account's pull request at its head and records the merge base", () =>
    Effect.gen(function*() {
      const path = yield* Path.Path
      const fs = yield* FileSystem.FileSystem
      const { placed, result, reviewRoot } = yield* openIn({
        candidates: [account("team-a.missing"), account("team-b.holds")]
      })
      assert.deepStrictEqual(Result.getFailure(result), Option.none())
      if (!Result.isSuccess(result)) return
      const expectedPath = path.join(reviewRoot, "111111111111", "eu-west-1", "payments-api", "pr-42")

      assert.strictEqual(result.success.checkoutPath, expectedPath)
      assert.deepStrictEqual(placed, [{
        account: account("team-b.holds"),
        remote: "https://git-codecommit.eu-west-1.amazonaws.com/v1/repos/payments-api",
        path: expectedPath,
        sourceReference: "refs/heads/feature/review",
        sourceCommit: "head-commit-42"
      }])
      assert.strictEqual((yield* fs.stat(reviewRoot)).mode & 0o777, 0o700)

      const maybeMetadata = yield* readReviewMetadata(expectedPath)
      assert.isTrue(Option.isSome(maybeMetadata))
      if (Option.isNone(maybeMetadata)) return
      assert.strictEqual(maybeMetadata.value.profile, "team-b.holds")
      assert.strictEqual(maybeMetadata.value.baseCommit, "merge-base-42")
      assert.strictEqual(maybeMetadata.value.sourceCommit, "head-commit-42")
    }))

  it.effect("points the clone's origin/HEAD at the destination branch, not the remote's default", () =>
    Effect.gen(function*() {
      const path = yield* Path.Path
      const { pointed, result, reviewRoot } = yield* openIn({ candidates: [account("team-b.holds")] })
      assert.isTrue(Result.isSuccess(result))
      if (!Result.isSuccess(result)) return
      const expectedPath = path.join(reviewRoot, "111111111111", "eu-west-1", "payments-api", "pr-42")
      assert.deepStrictEqual(pointed, [{ checkoutPath: expectedPath, branch: "main" }])
      assert.deepStrictEqual(result.success.originHead, Option.some("main"))
    }))

  /** `origin/HEAD` only helps GitLens: the clone and its record are in place, so the open goes on. */
  it.effect("still opens when git refuses or fails to start setting origin/HEAD", () =>
    Effect.gen(function*() {
      const refused = yield* openIn({ candidates: [account("team-b.holds")], pointing: Effect.succeed(false) })
      const failed = yield* openIn({
        candidates: [account("team-b.holds")],
        pointing: Effect.fail(new GitSpawnError({ args: ["remote", "set-head"], message: "spawn git ENOENT" }))
      })
      for (const { result } of [refused, failed]) {
        assert.isTrue(Result.isSuccess(result))
        if (!Result.isSuccess(result)) return
        assert.deepStrictEqual(result.success.originHead, Option.none())
      }
    }))

  it.effect("asks the person when two accounts hold the pull request, and uses the one picked", () =>
    Effect.gen(function*() {
      const { placed, result } = yield* openIn({
        candidates: [account("team-a.holds"), account("team-b.holds")],
        picker: AccountPicker.of({ pick: (matches) => Effect.succeed(Array.lastNonEmpty(matches)) })
      })
      assert.deepStrictEqual(Result.getFailure(result), Option.none())
      assert.deepStrictEqual(placed.map((input) => input.account.profile), ["team-b.holds"])
    }))

  it.effect("stops without a checkout when the person closes the pick", () =>
    Effect.gen(function*() {
      const { placed, result } = yield* openIn({ candidates: [account("team-a.holds"), account("team-b.holds")] })
      assert.deepStrictEqual(result, Result.fail(new AccountPickCancelledError({ candidates: 2 })))
      assert.deepStrictEqual(placed, [])
    }))

  it.effect("asks the person from the URL alone, and reads nothing from AWS when they decline", () =>
    Effect.gen(function*() {
      const asked = yield* Ref.make<ReadonlyArray<OpenTarget>>([])
      const reads = yield* Ref.make(0)
      const counted = <A>(answer: Effect.Effect<A>) => Ref.update(reads, (n) => n + 1).pipe(Effect.andThen(answer))
      const counting = provider({
        getCallerIdentity: () => counted(Effect.succeed(rawCallerIdentity)),
        getPullRequest: () => counted(Effect.succeed(rawPullRequest({ mergeBase: "merge-base-42" })))
      })
      const countingClient = yield* Layer.build(clientLayer(counting))
      const { placed, result, reviewRoot } = yield* openIn({
        candidates: [account("team-b.holds")],
        consent: OpenConsent.of({
          confirm: (target) =>
            Ref.update(asked, Array.append(target)).pipe(
              Effect.andThen(
                Effect.fail(new OpenDeclinedError({ repositoryName: "payments-api", pullRequestId: "42" }))
              )
            )
        })
      }).pipe(Effect.provideContext(countingClient))
      const fs = yield* FileSystem.FileSystem

      assert.deepStrictEqual(yield* Ref.get(asked), [{
        repositoryName: "payments-api",
        pullRequestId: "42",
        region: "eu-west-1",
        checkout: "new"
      }])
      assert.deepStrictEqual(
        result,
        Result.fail(new OpenDeclinedError({ repositoryName: "payments-api", pullRequestId: "42" }))
      )
      assert.strictEqual(yield* Ref.get(reads), 0)
      assert.deepStrictEqual(placed, [])
      assert.isFalse(yield* fs.exists(reviewRoot))
    }))

  it.effect("tells the person the clone exists when this pull request was opened before", () =>
    Effect.gen(function*() {
      const asked = yield* Ref.make<ReadonlyArray<OpenTarget>>([])
      const { result } = yield* openIn({
        candidates: [account("team-b.holds")],
        clonedFor: ["111111111111"],
        consent: OpenConsent.of({ confirm: (target) => Ref.update(asked, Array.append(target)) })
      })
      assert.deepStrictEqual(Result.getFailure(result), Option.none())
      assert.deepStrictEqual((yield* Ref.get(asked)).map((target) => target.checkout), ["existing"])
    }))

  it.effect("asks again before cloning when the clone on disk belongs to another account", () =>
    Effect.gen(function*() {
      const asked = yield* Ref.make<ReadonlyArray<OpenTarget>>([])
      const { placed, result } = yield* openIn({
        candidates: [account("team-b.holds")],
        clonedFor: ["999999999999"],
        consent: OpenConsent.of({ confirm: (target) => Ref.update(asked, Array.append(target)) })
      })
      assert.deepStrictEqual(Result.getFailure(result), Option.none())
      assert.deepStrictEqual((yield* Ref.get(asked)).map((target) => target.checkout), ["existing", "new"])
      assert.strictEqual(placed.length, 1)
    }))

  it.effect("opens a pasted URL that carries surrounding whitespace", () =>
    Effect.gen(function*() {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const tempDirectory = yield* fs.makeTempDirectoryScoped({ prefix: "codecommit-review-" })
      const opened = yield* openPullRequest({
        url: `  ${consoleUrl}\n`,
        candidates: [account("team-b.holds")],
        reviewRoot: path.join(tempDirectory, "review")
      }).pipe(
        Effect.provideService(AccountPicker, pickerThatFails),
        Effect.provideService(OpenConsent, consentThatAgrees),
        Effect.provideService(ReviewCheckout, checkout({ ensure: (input) => fakeClone({ fs, path }, input) }))
      )
      assert.isTrue(opened.checkoutPath.endsWith(path.join("payments-api", "pr-42")))
    }))

  it.effect("refuses a URL that is not a console pull request URL", () =>
    Effect.gen(function*() {
      const fs = yield* FileSystem.FileSystem
      const reviewRoot = yield* fs.makeTempDirectoryScoped({ prefix: "codecommit-review-" })
      const error = yield* openPullRequest({
        url: "https://example.com/pull/42",
        candidates: [account("team-a.holds")],
        reviewRoot
      }).pipe(
        Effect.provideService(AccountPicker, pickerThatFails),
        Effect.provideService(OpenConsent, consentThatAgrees),
        Effect.provideService(ReviewCheckout, checkout({})),
        Effect.flip
      )
      assert.deepStrictEqual(error, new InvalidPullRequestUrlError({ url: "https://example.com/pull/42" }))
    }))

  it.effect("stops when CodeCommit reports no merge base instead of diffing against the destination", () =>
    Effect.gen(function*() {
      const { placed, result } = yield* openIn({ candidates: [account("team-a.no-merge-base")] })
      assert.deepStrictEqual(
        result,
        Result.fail(new MergeBaseMissingError({ repositoryName: "payments-api", pullRequestId: "42" }))
      )
      assert.deepStrictEqual(placed, [])
    }))
})

// Real clock: the lock retries on a schedule while the first open holds it.
it.layer(Layer.mergeAll(clientLayer(scripted), NodeServices.layer), { excludeTestServices: true })(
  "openPullRequest across windows",
  (it) => {
    it.effect("never clones into one checkout from two opens at once", () =>
      Effect.gen(function*() {
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const tempDirectory = yield* fs.makeTempDirectoryScoped({ prefix: "codecommit-review-" })
        const reviewRoot = path.join(tempDirectory, "review")
        const inFlight = yield* Ref.make(0)
        const mostInFlight = yield* Ref.make(0)
        const placed = yield* Ref.make(0)
        const firstEntered = yield* Deferred.make<void>()
        const release = yield* Deferred.make<void>()

        const heldClone = (input: EnsureCheckoutInput) =>
          Effect.gen(function*() {
            const now = yield* Ref.updateAndGet(inFlight, (count) => count + 1)
            yield* Ref.update(mostInFlight, (most) => Math.max(most, now))
            yield* Ref.update(placed, (count) => count + 1)
            yield* Deferred.succeed(firstEntered, undefined)
            yield* Deferred.await(release)
            const cloned = yield* fakeClone({ fs, path }, input)
            yield* Ref.update(inFlight, (count) => count - 1)
            return cloned
          })

        const open = openPullRequest({ url: consoleUrl, candidates: [account("team-b.holds")], reviewRoot }).pipe(
          Effect.provideService(AccountPicker, pickerThatFails),
          Effect.provideService(OpenConsent, consentThatAgrees),
          Effect.provideService(ReviewCheckout, checkout({ ensure: heldClone }))
        )
        const first = yield* Effect.forkChild(open)
        yield* Deferred.await(firstEntered)
        const second = yield* Effect.forkChild(open)
        // Long enough for the second open to reach the lock and retry it a few times.
        yield* Effect.sleep("1 second")
        const placedWhileHeld = yield* Ref.get(placed)

        yield* Deferred.succeed(release, undefined)
        const firstOpened = yield* Fiber.join(first)
        const secondOpened = yield* Fiber.join(second)
        const most = yield* Ref.get(mostInFlight)
        const placedInTotal = yield* Ref.get(placed)
        const lockLeft = yield* fs.exists(`${firstOpened.checkoutPath}.lock`)

        assert.strictEqual(placedWhileHeld, 1)
        assert.strictEqual(placedInTotal, 2)
        assert.strictEqual(most, 1)
        assert.strictEqual(firstOpened.checkoutPath, secondOpened.checkoutPath)
        assert.isFalse(lockLeft)
      }))
  }
)
