/**
 * Decode, error-classification and pagination helpers shared by the CodeCommit read clients.
 * Not exported from the package.
 *
 * @internal
 * @module
 */
import type * as DistilledCredentials from "@distilled.cloud/aws/Credentials"
import type * as DistilledRegion from "@distilled.cloud/aws/Region"
import { Effect, Option, Predicate, Schema, Stream } from "effect"
import type { HttpClient } from "effect/http"

import { isThrottlingError, makeApiError, withAwsContext } from "../AwsClient/internal.js"
import { isCredentialInvalidCause } from "../AwsCredentialErrors.js"
import { type AwsClientError, AwsCredentialError, AwsThrottleError } from "../Errors.js"
import {
  CodeCommitBlobTooLargeError,
  CodeCommitMalformedResponseError,
  type CodeCommitReadError,
  CodeCommitReadNotFoundError
} from "./errors.js"
import { CODECOMMIT_BLOB_MAXIMUM_BYTES, type CodeCommitReadAccount } from "./models.js"

/**
 * Runs one raw provider call with the account's credentials, mapping failures to `AwsApiError`.
 * Throttle retry is left to @distilled.cloud/aws's own default policy.
 */
export const callProvider = <A, E>(
  operation: string,
  account: CodeCommitReadAccount,
  effect: Effect.Effect<
    A,
    E,
    DistilledCredentials.Credentials | DistilledRegion.Region | HttpClient.HttpClient
  >
) =>
  withAwsContext(
    operation,
    account,
    effect.pipe(
      Effect.mapError((cause) => makeApiError(operation, account.profile, account.region, cause))
    ),
    { retry: false }
  )

/** Largest page CodeCommit returns for the paginated reads used here. */
export const PROVIDER_PAGE_LIMIT = 100

export const malformed = (operation: string) =>
  new CodeCommitMalformedResponseError({
    operation,
    diagnosticCode: "provider-response-schema-invalid"
  })

const isNotFoundCause = (cause: unknown): boolean =>
  Predicate.isTagged(cause, "BlobIdDoesNotExistException") ||
  Predicate.isTagged(cause, "PullRequestDoesNotExistException") ||
  Predicate.isTagged(cause, "RepositoryDoesNotExistException") ||
  Predicate.isTagged(cause, "CommitDoesNotExistException") ||
  Predicate.isTagged(cause, "CommitIdDoesNotExistException")

/**
 * Attempts @distilled.cloud/aws makes before a throttled call surfaces: its default retry policy
 * retries throttling with backoff up to 8 times, so a throttle reaching the read client is exhausted.
 */
const DISTILLED_DEFAULT_RETRIES = 8

export const mapProviderError = (operation: string) => (error: AwsClientError): CodeCommitReadError => {
  if (error._tag !== "AwsApiError") return error
  if (isNotFoundCause(error.cause)) return new CodeCommitReadNotFoundError({ operation })
  // Expired or rejected session: a fresh `aws sso login` fixes it.
  if (isCredentialInvalidCause(error.cause)) {
    return new AwsCredentialError({ profile: error.profile, region: error.region, cause: error.cause })
  }
  if (Predicate.isTagged(error.cause, "ThrottlingException") || isThrottlingError(error.cause)) {
    return new AwsThrottleError({ operation, retryCount: DISTILLED_DEFAULT_RETRIES, cause: error.cause })
  }
  return operation === "get-blob" && Predicate.isTagged(error.cause, "FileTooLargeException")
    ? new CodeCommitBlobTooLargeError({
      operation,
      maximumBytes: CODECOMMIT_BLOB_MAXIMUM_BYTES,
      actualBytes: null,
      source: "provider"
    })
    : error
}

// Effect Schema error messages embed the rejected value. That is a useful
// field-level diagnostic for metadata operations, but get-blob carries raw
// repository file bytes and get-commit carries committer names and addresses, so
// their messages must never reach the logs.
const operationLogsRejectedValue = (operation: string): boolean =>
  operation !== "get-blob" && operation !== "get-commit"

export const decodeProvider = <S extends Schema.Codec<unknown, unknown, never, never>, UnparsedInput>(
  operation: string,
  schema: S,
  value: UnparsedInput
): Effect.Effect<S["Type"], CodeCommitMalformedResponseError> =>
  Schema.decodeUnknownEffect(Schema.toType(schema))(value).pipe(
    Effect.tapError((error) =>
      Effect.logError(
        operationLogsRejectedValue(operation)
          ? `CodeCommit provider response failed schema decode (${operation}): ${error.message}`
          : `CodeCommit provider response failed schema decode (${operation})`
      )
    ),
    Effect.mapError(() => malformed(operation))
  )

interface PageState {
  readonly nextToken: string | null
  readonly seen: ReadonlySet<string>
}

const pageStep = <A>(
  items: ReadonlyArray<A>,
  next: Option.Option<PageState>
): readonly [ReadonlyArray<A>, Option.Option<PageState>] => [items, next]

/**
 * Streams every item of a token-paginated read, one provider page at a time.
 * A page that repeats an earlier token fails as malformed instead of looping forever.
 */
export const streamTokenPages = <A>(
  operation: string,
  page: (
    nextToken: string | null
  ) => Effect.Effect<{ readonly items: ReadonlyArray<A>; readonly nextToken: string | null }, CodeCommitReadError>
): Stream.Stream<A, CodeCommitReadError> =>
  Stream.paginate<PageState, A, CodeCommitReadError>(
    { nextToken: null, seen: new Set() },
    (state) =>
      page(state.nextToken).pipe(
        Effect.flatMap((result) => {
          if (result.nextToken === null) return Effect.succeed(pageStep(result.items, Option.none()))
          if (state.seen.has(result.nextToken)) {
            return Effect.fail(
              new CodeCommitMalformedResponseError({ operation, diagnosticCode: "repeated-page-token" })
            )
          }
          return Effect.succeed(pageStep(
            result.items,
            Option.some({ nextToken: result.nextToken, seen: new Set([...state.seen, result.nextToken]) })
          ))
        })
      )
  )
