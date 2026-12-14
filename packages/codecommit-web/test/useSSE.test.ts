import { describe, expect, it } from "@effect/vitest"
import { approvalOf, PullRequest } from "@knpkv/codecommit-core/Domain.js"
import { Effect, Schema } from "effect"
import { decodeSseState } from "../src/client/hooks/useSSE.js"
import { queuePullRequests } from "../src/client/utils/queuePullRequests.js"
import { CachedPullRequestResponse } from "../src/server/Api.js"
import { encodeSsePayload, SsePayload } from "../src/server/sse-payload.js"

const sandboxSnapshot = (status: string): string =>
  JSON.stringify({
    pullRequests: [],
    accounts: [],
    status: "idle",
    sandboxes: [{
      id: "sandbox-1",
      pullRequestId: "42",
      awsAccountId: "123456789012",
      region: "eu-west-1",
      repositoryName: "payments",
      sourceBranch: "feature",
      containerId: null,
      port: null,
      status,
      statusDetail: null,
      logs: null,
      error: null,
      createdAt: "2026-08-01T00:00:00.000Z",
      lastActivityAt: "2026-08-01T00:00:00.000Z"
    }]
  })

describe("SSE sandbox coordinates", () => {
  it("preserves the sandbox region from the wire snapshot", () => {
    const state = decodeSseState(sandboxSnapshot("running"))

    expect(state.sandboxes?.[0]?.region).toBe("eu-west-1")
  })

  // The views take core's sandbox status without a runtime guard, so a status outside it must stop at decoding.
  it("rejects a sandbox status core does not define", () => {
    expect(() => decodeSseState(sandboxSnapshot("paused"))).toThrow()
  })
})

describe("SSE account visibility", () => {
  const snapshot = (enabledProfiles?: ReadonlyArray<string>) =>
    JSON.stringify({
      pullRequests: [
        {
          id: "11",
          title: "Kept",
          author: "reviewer",
          repositoryName: "payments",
          creationDate: "2026-08-01T00:00:00.000Z",
          lastModifiedDate: "2026-08-02T00:00:00.000Z",
          link: "https://example.invalid/pr/11",
          account: { profile: "kept-profile", region: "eu-west-1" },
          status: "OPEN",
          sourceBranch: "feature",
          destinationBranch: "main",
          isMergeable: true,
          isApproved: false,
          approvedBy: [],
          approvedByArns: [],
          commentedBy: [],
          approvalRules: []
        },
        {
          id: "22",
          title: "Switched off",
          author: "reviewer",
          repositoryName: "payments",
          creationDate: "2026-08-01T00:00:00.000Z",
          lastModifiedDate: "2026-08-02T00:00:00.000Z",
          link: "https://example.invalid/pr/22",
          account: { profile: "switched-off-profile", region: "eu-west-1" },
          status: "OPEN",
          sourceBranch: "feature",
          destinationBranch: "main",
          isMergeable: true,
          isApproved: false,
          approvedBy: [],
          approvedByArns: [],
          commentedBy: [],
          approvalRules: []
        }
      ],
      // Detection found nothing — the case that must not decide visibility.
      accounts: [],
      status: "idle",
      ...(enabledProfiles !== undefined && { enabledProfiles })
    })

  it("carries the server's enabled accounts through to the queue", () => {
    const state = decodeSseState(snapshot(["kept-profile"]))

    expect(state.enabledProfiles).toEqual(["kept-profile"])
    // The whole cache stays in state so a PR detail URL still resolves; only the
    // queue drops the switched-off account.
    expect(state.pullRequests.map((pr) => String(pr.id))).toEqual(["11", "22"])
    expect(queuePullRequests(state).map((pr) => String(pr.id))).toEqual(["11"])
  })

  it("lists everything when the server could not read which accounts are on", () => {
    const state = decodeSseState(snapshot())

    expect(state.enabledProfiles).toBeUndefined()
    expect(queuePullRequests(state).map((pr) => String(pr.id))).toEqual(["11", "22"])
  })
})

describe("SSE approval unknown", () => {
  it("keeps a pull request's unknown approval from the server's encoding through the client's own schema", () => {
    // The server's payload encodes pull requests with the domain schema.
    const sent = Schema.encodeSync(PullRequest)(
      Schema.decodeSync(PullRequest)({
        id: "33",
        title: "Unknown approval",
        author: "reviewer",
        repositoryName: "payments",
        creationDate: new Date("2026-08-01T00:00:00.000Z"),
        lastModifiedDate: new Date("2026-08-02T00:00:00.000Z"),
        link: "https://example.invalid/pr/33",
        account: { profile: "kept-profile", region: "eu-west-1" },
        status: "OPEN",
        sourceBranch: "feature",
        destinationBranch: "main",
        isMergeable: true,
        isApproved: true,
        approvalUnknown: { _tag: "NotPermitted" },
        approvedBy: [],
        commentedBy: []
      })
    )
    const state = decodeSseState(JSON.stringify({ pullRequests: [sent], accounts: [], status: "idle" }))

    expect(state.pullRequests.map(approvalOf)).toEqual([{ _tag: "Unknown", reason: { _tag: "NotPermitted" } }])
  })

  it("keeps the unknown reason on a cached pull-request row the API returns", () => {
    const row = Schema.decodeSync(CachedPullRequestResponse)({
      id: "33",
      awsAccountId: "123456789012",
      accountProfile: "kept-profile",
      accountRegion: "eu-west-1",
      title: "Unknown approval",
      description: null,
      author: "reviewer",
      repositoryName: "payments",
      creationDate: "2026-08-01T00:00:00.000Z",
      lastModifiedDate: "2026-08-02T00:00:00.000Z",
      status: "OPEN",
      sourceBranch: "feature",
      destinationBranch: "main",
      isMergeable: 1,
      isApproved: 1,
      approvalUnknownReason: "Throttled",
      commentCount: null,
      link: "https://example.invalid/pr/33",
      fetchedAt: "2026-08-02T00:00:00.000Z"
    })

    expect(Schema.encodeSync(CachedPullRequestResponse)(row).approvalUnknownReason).toBe("Throttled")
  })
})

describe("SSE caller identities", () => {
  it("keeps every account's caller identity, resolved or not, from the wire snapshot", () => {
    const callerIdentities = {
      alpha: {
        _tag: "Resolved",
        accountId: "111111111111",
        arn: "arn:aws:sts::111111111111:assumed-role/Reviewers/alice@example.com",
        username: "alice@example.com"
      },
      beta: { _tag: "Unresolved", reason: { _tag: "CredentialsUnavailable" } }
    }
    const state = decodeSseState(JSON.stringify({
      pullRequests: [],
      accounts: [],
      status: "idle",
      pendingReviewCount: 0,
      callerIdentities
    }))

    expect(state.callerIdentities).toEqual(callerIdentities)
  })
})

describe("SSE unevaluated pull requests", () => {
  it("keeps the pull requests a refresh could not re-evaluate from the wire snapshot", () => {
    const unevaluatedPullRequests = [{
      profile: "alpha",
      region: "eu-west-1",
      pullRequestId: "8",
      repositoryName: "payments",
      message: "EvaluatePullRequestApprovalRules failed for pull request 8: not authorized"
    }]
    const state = decodeSseState(JSON.stringify({
      pullRequests: [],
      accounts: [],
      status: "idle",
      unevaluatedPullRequests
    }))

    expect(state.unevaluatedPullRequests).toEqual(unevaluatedPullRequests)
  })
})

describe("SSE payload contract", () => {
  // Every key the server's schema declares, so a field added there fails to compile here until set.
  const everyField = {
    pullRequests: [{
      id: "44",
      title: "Everything set",
      author: "reviewer",
      repositoryName: "payments",
      creationDate: new Date("2026-08-01T00:00:00.000Z"),
      lastModifiedDate: new Date("2026-08-02T00:00:00.000Z"),
      link: "https://example.invalid/pr/44",
      account: { profile: "alpha", region: "eu-west-1" },
      status: "OPEN",
      sourceBranch: "feature",
      destinationBranch: "main",
      isMergeable: true,
      isApproved: false,
      approvedBy: [],
      commentedBy: []
    }],
    accounts: [{ profile: "alpha", region: "eu-west-1", enabled: true }],
    enabledProfiles: ["alpha"],
    status: "loading",
    statusDetail: "Refreshing alpha",
    error: "Last refresh failed",
    lastUpdated: new Date("2026-08-03T00:00:00.000Z"),
    currentUser: "reviewer",
    callerIdentities: { beta: { _tag: "Unresolved", reason: { _tag: "CredentialsUnavailable" } } },
    unevaluatedPullRequests: [{
      profile: "alpha",
      region: "eu-west-1",
      pullRequestId: "8",
      repositoryName: "payments",
      message: "EvaluatePullRequestApprovalRules failed for pull request 8: not authorized"
    }],
    unreadNotificationCount: 1,
    notifications: {
      items: [{
        id: 5,
        pullRequestId: "44",
        awsAccountId: "123456789012",
        type: "new_pr",
        title: "New pull request",
        profile: "alpha",
        repositoryName: "payments",
        accountRegion: "eu-west-1",
        message: "Everything set",
        createdAt: "2026-08-03T00:00:00.000Z",
        read: 0
      }],
      nextCursor: 5
    },
    sandboxes: [{
      id: "sandbox-1",
      pullRequestId: "44",
      awsAccountId: "123456789012",
      region: "eu-west-1",
      repositoryName: "payments",
      sourceBranch: "feature",
      containerId: null,
      port: null,
      status: "running",
      statusDetail: null,
      logs: null,
      error: null,
      createdAt: "2026-08-03T00:00:00.000Z",
      lastActivityAt: "2026-08-03T00:00:00.000Z"
    }],
    permissionPrompt: { id: "prompt-1", operation: "GetPullRequest", category: "read", context: "payments #44" },
    pendingReads: { count: 1, contexts: ["payments #44"] }
  } satisfies { readonly [K in keyof typeof SsePayload.Encoded]-?: (typeof SsePayload.Encoded)[K] }

  it.effect("brings every field the server writes into the browser's app state", () =>
    Effect.gen(function*() {
      const sent = yield* Schema.decodeEffect(SsePayload)(everyField)
      const state = decodeSseState(yield* encodeSsePayload(sent))

      expect(Object.keys(state).sort()).toEqual(Object.keys(SsePayload.fields).sort())
      expect(state).toEqual(sent)
      expect(state.lastUpdated).toEqual(sent.lastUpdated)
      expect(state.pullRequests[0]).toBeInstanceOf(PullRequest)
      expect(state.pullRequests[0]?.creationDate).toEqual(sent.pullRequests[0]?.creationDate)
      expect(state.notifications).toEqual(sent.notifications)
      expect(state.sandboxes).toEqual(sent.sandboxes)
    }))
})
