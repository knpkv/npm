/**
 * Injectable raw provider for CodeCommit pull-request activity: events and comments.
 *
 * Responses stay `unknown` until {@link CodeCommitActivityClient} decodes them, so tests can
 * supply provider-shaped fixtures without credentials or network access.
 *
 * @category Read client
 * @module
 */
import * as codecommit from "@distilled.cloud/aws/codecommit"
import { Context, Effect, Layer } from "effect"
import { HttpClient } from "effect/http"

import { AwsClientConfig } from "../AwsClientConfig.js"
import type { AwsClientError } from "../Errors.js"
import { callProvider } from "./internal.js"
import type { CodeCommitReadAccount } from "./models.js"

/** Parameters for one bounded page of a pull request's activity. */
export interface PullRequestActivityProviderPageRequest {
  readonly account: CodeCommitReadAccount
  readonly pullRequestId: string
  readonly nextToken: string | null
  readonly maximumResults: number
}

/** Raw activity reads consumed only by the Schema-decoding activity client. */
export interface CodeCommitActivityProviderService {
  /** One DescribePullRequestEvents page. */
  readonly describePullRequestEventsPage: (
    request: PullRequestActivityProviderPageRequest
  ) => Effect.Effect<unknown, AwsClientError>
  /** One GetCommentsForPullRequest page, across every revision and file. */
  readonly getCommentsForPullRequestPage: (
    request: PullRequestActivityProviderPageRequest
  ) => Effect.Effect<unknown, AwsClientError>
}

/** Injectable raw provider service for CodeCommit pull-request activity. */
export class CodeCommitActivityProvider extends Context.Service<
  CodeCommitActivityProvider,
  CodeCommitActivityProviderService
>()("@knpkv/codecommit-core/CodeCommitActivityProvider") {}

const pageParameters = (request: PullRequestActivityProviderPageRequest) => ({
  pullRequestId: request.pullRequestId,
  maxResults: request.maximumResults,
  ...(!(request.nextToken === null) && { nextToken: request.nextToken })
})

/** Live raw activity provider backed by @distilled.cloud/aws CodeCommit operations. */
export const CodeCommitActivityProviderLive = Layer.effect(
  CodeCommitActivityProvider,
  Effect.gen(function*() {
    const config = yield* AwsClientConfig
    const httpClient = yield* HttpClient.HttpClient
    const provideRuntime = <A, E>(
      effect: Effect.Effect<A, E, AwsClientConfig | HttpClient.HttpClient>
    ): Effect.Effect<A, E> =>
      effect.pipe(
        Effect.provideService(AwsClientConfig, config),
        Effect.provideService(HttpClient.HttpClient, httpClient)
      )

    return {
      describePullRequestEventsPage: (request) =>
        provideRuntime(
          callProvider(
            "describePullRequestEventsPage",
            request.account,
            codecommit.describePullRequestEvents(pageParameters(request))
          )
        ),
      getCommentsForPullRequestPage: (request) =>
        provideRuntime(
          callProvider(
            "getCommentsForPullRequestPage",
            request.account,
            codecommit.getCommentsForPullRequest(pageParameters(request))
          )
        )
    } satisfies CodeCommitActivityProviderService
  })
)
