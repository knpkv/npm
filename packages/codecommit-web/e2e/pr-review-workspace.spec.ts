import { expect, type Page, test } from "@playwright/test"
import { Schema } from "effect"
import { type PullRequestRelayReviewResponse, RelayReviewProfile, RelayReviewResult } from "../src/server/Api.js"

/** A Relay profile as core stores it: fields a fixture leaves out take core's defaults. */
const reviewProfile = Schema.decodeUnknownSync(RelayReviewProfile)

/** Relay's panel, opened from the app header or a finding's Discuss action: an overlay, or full screen on a phone. */
const relayPanel = (page: Page) =>
  page
    .getByRole("complementary", { exact: true, name: "Relay" })
    .or(page.getByRole("dialog", { exact: true, name: "Relay" }))

/** The page's findings deck, kept apart from Relay's panel, which may quote the same finding. */
const findingDeck = (page: Page) => page.getByRole("region", { name: "Findings" })

/** The retained drawer changes its name when the first review completes. */
const reviewWorkspaceDrawer = (page: Page) => page.getByRole("dialog", { name: /^(Relay review|Findings \(\d+\))$/ })

/** Discuss one finding in Relay: selects it and opens the panel with it as the composer's context. */
const discussInRelay = async (page: Page, finding: RegExp): Promise<void> => {
  await findingDeck(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: finding }) })
    .getByRole("button", { name: "Discuss in Relay" })
    .click()
  await expect(relayPanel(page)).toBeVisible()
}

const sendToRelay = async (page: Page, message: string): Promise<void> => {
  await relayPanel(page).getByLabel("Message Relay").fill(message)
  await relayPanel(page).getByRole("button", { exact: true, name: "Send" }).click()
}

/** Close Relay with Escape from inside it, so the page's own controls are reachable again. */
const closeRelay = async (page: Page): Promise<void> => {
  await relayPanel(page).getByLabel("Message Relay").focus()
  await page.keyboard.press("Escape")
  await expect(relayPanel(page)).toHaveCount(0)
}

const openRelay = async (page: Page): Promise<void> => {
  await page
    .getByRole("banner")
    .getByRole("button", { name: /^Relay/ })
    .click()
  await expect(relayPanel(page)).toBeVisible()
}

// Wide enough that Relay stays a column beside the diff next to the queue rail; the mid-width
// drawer has its own spec (findings-drawer.spec.ts).
test.use({ viewport: { height: 1080, width: 1920 } })

declare global {
  interface Window {
    reviewHistoryAnnouncements?: Array<string>
    emitReviewWorkspaceEvent?: (data: string) => number
    releaseRelayMigration?: () => void
    releaseRelayMigrationReady?: boolean
  }
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/session/current", (route) => route.fulfill({ status: 204 }))
  await page.route("**/api/config", (route) =>
    route.fulfill({
      body: JSON.stringify({
        accounts: [{ profile: "production", regions: ["eu-west-1"], enabled: true }],
        autoDetect: true,
        autoRefresh: true,
        refreshIntervalSeconds: 300,
        review: {
          defaultProfileId: "thorough",
          profiles: [
            reviewProfile({
              id: "thorough",
              name: "Thorough review",
              kind: "review",
              skillIds: ["builtin:pr-review", "builtin:pr-review-diff"]
            })
          ]
        }
      }),
      contentType: "application/json",
      status: 200
    }))
  await page.route(
    "**/api/subscriptions",
    (route) => route.fulfill({ body: "[]", contentType: "application/json", status: 200 })
  )
  await page.route("**/api/prs/*/*/refresh", (route) =>
    route.fulfill({
      body: JSON.stringify({ revisionId: "revision-1", headCommit: "b".repeat(40) }),
      contentType: "application/json",
      status: 200
    }))
  await page.route(
    "**/api/prs/comments*",
    (route) => route.fulfill({ body: "[]", contentType: "application/json", status: 200 })
  )
  // Commits are named by title and time; the two heads the fixture moves between.
  await page.route("**/api/prs/*/*/commits/*", (route) => {
    const commit = new URL(route.request().url()).pathname.split("/").at(-1) ?? ""
    return route.fulfill({
      body: JSON.stringify({
        commitId: commit,
        title: commit.startsWith("c") ? headTitles.c : headTitles.b,
        committedAt: Date.UTC(2026, 9, 17, 14, 18)
      }),
      contentType: "application/json",
      status: 200
    })
  })
})

const headTitles = { b: "Retry the stage socket with backoff", c: "Keep the draft when the socket drops" }

const pullRequest = {
  account: {
    awsAccountId: "111111111111",
    profile: "production",
    repoAccountId: "111111111111",
    region: "eu-west-1"
  },
  approvalRules: [],
  approvedBy: [],
  approvedByArns: [],
  author: "owner",
  commentCount: 0,
  commentedBy: [],
  creationDate: "2026-08-07T09:30:00.000Z",
  description: "Keeps provider callbacks idempotent.",
  destinationBranch: "main",
  fetchedAt: "2026-08-12T09:30:00.000Z",
  healthScore: 10,
  id: "42",
  isApproved: false,
  isMergeable: true,
  lastModifiedDate: "2026-08-12T09:30:00.000Z",
  link: "https://console.aws.amazon.com/codesuite/codecommit/repositories/payments-api/pull-requests/42",
  repositoryName: "payments-api",
  sourceBranch: "feature/safe-retries",
  status: "OPEN",
  title: "feat(payments): make retry handling idempotent"
}

const changedReviewResult: RelayReviewResult = {
  verdict: "The retry finding changed after re-review.",
  findings: [
    {
      id: "F1",
      priority: "P2",
      title: "Retry amplification",
      summary: "The changed retry can duplicate a non-idempotent request.",
      details: "The changed constant still expands retries without an idempotency guard.",
      recommendation: "Require an idempotency key before retrying.",
      verification: "Re-reviewed while publication remained active.",
      publicationTarget: "line-comment",
      location: { scope: "line", filePath: "src/retry.ts", line: 1, side: "after" }
    }
  ]
}

const RelayContinuePayload = Schema.Struct({
  currentReview: RelayReviewResult,
  message: Schema.String,
  profile: RelayReviewProfile,
  turns: Schema.Array(Schema.Struct({ message: Schema.String, role: Schema.String }))
})
type RelayContinuePayload = typeof RelayContinuePayload.Type
const decodeRelayContinuePayload = Schema.decodeUnknownSync(RelayContinuePayload)

const RelayRunPayload = Schema.Struct({
  revisionId: Schema.String,
  baseCommit: Schema.String,
  headCommit: Schema.String,
  profile: RelayReviewProfile
})
type RelayRunPayload = typeof RelayRunPayload.Type
const decodeRelayRunPayload = Schema.decodeUnknownSync(RelayRunPayload)

const expectExactProviderCoordinates = (requestUrl: string): void => {
  const query = new URL(requestUrl).searchParams
  expect(query.get("repositoryName")).toBe("payments-api")
  expect(query.get("region")).toBe("eu-west-1")
}

interface ReviewWorkspaceOptions {
  readonly historyWarning?: PullRequestRelayReviewResponse["historyWarning"]
  readonly commentCount?: () => number
  readonly commentFindingCount?: () => number
  readonly commentUnrelatedCount?: () => number
  readonly commentsGate?: (findingPostCount: number) => Promise<void>
  readonly continueReview?: (payload: RelayContinuePayload) => RelayReviewResult
  readonly configGate?: Promise<void>
  readonly configStatus?: number
  readonly deleteOriginalCommentAfterPost?: boolean
  readonly emptyCommentsInitially?: boolean
  readonly onRun?: (payload: RelayRunPayload) => void
  readonly onPost?: (findingPostCount: number) => void
  readonly postGate?: (findingPostCount: number) => Promise<void>
  readonly postStatus?: number
  readonly pullRequest?: () => typeof pullRequest
  readonly review?: () => {
    readonly defaultProfileId: string
    readonly profiles: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly kind: "explain" | "review" | "security" | "tests"
      readonly provider?: "codex"
      readonly harness?: "native-codex"
      readonly model?: "configured-default" | "gpt-5.6-luna" | "gpt-5.6-terra" | "gpt-5.6-sol"
      readonly skillIds: ReadonlyArray<string>
    }>
  }
  readonly runGate?: (runCount: number) => Promise<void>
}

const routeReviewWorkspace = async (
  page: Page,
  expectedKind: "explain" | "review" | "security" | "tests" = "review",
  reviewGate?: Promise<void>,
  onContinue?: (payload: RelayContinuePayload) => void,
  options?: ReviewWorkspaceOptions
) => {
  let findingPostCount = 0
  let reviewRunCount = 0
  await page.route("**/api/events/", async (route) => {
    const activePullRequest = options?.pullRequest?.() ?? pullRequest
    const appState = JSON.stringify({
      accounts: [{ ...activePullRequest.account, enabled: true }],
      currentUser: "reviewer",
      lastUpdated: "2026-08-12T09:30:00.000Z",
      pullRequests: [
        {
          ...activePullRequest,
          commentCount: options?.commentCount?.() ?? activePullRequest.commentCount
        }
      ],
      sandboxes: [],
      status: "idle"
    })
    await route.fulfill({
      body: `${options?.commentCount === undefined ? "" : "retry: 50\n"}data: ${appState}\n\n`,
      contentType: "text/event-stream",
      status: 200
    })
  })
  await page.route("**/api/config", async (route) => {
    await options?.configGate
    if (options?.configStatus !== undefined && options.configStatus !== 200) {
      await route.fulfill({ body: "config unavailable", contentType: "text/plain", status: options.configStatus })
      return
    }
    const review = options?.review?.() ?? {
      defaultProfileId: "thorough",
      profiles: [
        {
          id: "thorough",
          name: "Thorough review",
          kind: expectedKind,
          skillIds: ["builtin:pr-review", "builtin:pr-review-diff"]
        }
      ]
    }
    await route.fulfill({
      body: JSON.stringify({
        accounts: [{ profile: "production", regions: ["eu-west-1"], enabled: true }],
        autoDetect: true,
        autoRefresh: true,
        refreshIntervalSeconds: 300,
        review: {
          ...review,
          profiles: review.profiles.map((profile) => ({
            provider: "codex",
            harness: "native-codex",
            model: "configured-default",
            ...profile
          }))
        }
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/comments*", async (route) => {
    await options?.commentsGate?.(findingPostCount)
    await route.fulfill({
      body: JSON.stringify([
        {
          filePath: "src/retry.ts",
          beforeCommitId: "a".repeat(40),
          afterCommitId: "b".repeat(40),
          relativeFileVersion: "AFTER",
          comments: [
            ...(options?.emptyCommentsInitially === true
              ? []
              : findingPostCount === 0 || options?.deleteOriginalCommentAfterPost !== true
              ? [
                {
                  root: {
                    id: "comment-1",
                    content: "### Keep this retry path idempotent.\n\n**Owner:** reviewer",
                    author: "reviewer",
                    creationDate: "2026-08-12T10:00:00.000Z",
                    deleted: false,
                    filePath: "src/retry.ts",
                    lineNumber: 1
                  },
                  replies: []
                }
              ]
              : []),
            ...(options?.emptyCommentsInitially === true
              ? []
              : [
                {
                  root: {
                    id: "comment-deleted",
                    content: "Deleted provider comment",
                    author: "deleted-reviewer",
                    creationDate: "2026-08-12T10:00:00.000Z",
                    deleted: true,
                    filePath: "src/retry.ts",
                    lineNumber: 1
                  },
                  replies: []
                }
              ]),
            ...Array.from({ length: options?.commentFindingCount?.() ?? findingPostCount }, (_, index) => ({
              root: {
                id: `relay-comment-${String(index + 1)}`,
                content: index === 0 ? "P2: Retry amplification" : "P3: Before-path evidence",
                author: "relay",
                creationDate: "2026-08-12T10:01:00.000Z",
                deleted: false,
                filePath: "src/retry.ts",
                lineNumber: 1
              },
              replies: []
            })),
            ...Array.from({ length: options?.commentUnrelatedCount?.() ?? 0 }, (_, index) => ({
              root: {
                id: `unrelated-comment-${String(index + 1)}`,
                content: "Unrelated provider comment",
                author: "reviewer",
                creationDate: "2026-08-12T10:02:00.000Z",
                deleted: false,
                filePath: "src/retry.ts",
                lineNumber: 1
              },
              replies: []
            }))
          ]
        }
      ]),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/diff*", async (route) => {
    expectExactProviderCoordinates(route.request().url())
    await route.fulfill({
      body: JSON.stringify({
        pullRequestId: "42",
        revisionId: "revision-1",
        baseCommit: "a".repeat(40),
        headCommit: "b".repeat(40),
        files: [
          {
            index: 0,
            status: "renamed",
            path: "src/retry.ts",
            previousPath: "src/old-retry.ts",
            beforeMode: "100644",
            afterMode: "100755"
          }
        ]
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/diff/0?*", async (route) => {
    expectExactProviderCoordinates(route.request().url())
    expect(Object.fromEntries(new URL(route.request().url()).searchParams)).toEqual({
      revisionId: "revision-1",
      baseCommit: "a".repeat(40),
      headCommit: "b".repeat(40),
      repositoryName: "payments-api",
      region: "eu-west-1"
    })
    await route.fulfill({
      body: JSON.stringify({
        fileIndex: 0,
        revisionId: "revision-1",
        state: "text",
        before: "export const retries = 2\n",
        after: "export const retries = 3\n"
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/relay-review/stream*", async (route) => {
    expectExactProviderCoordinates(route.request().url())
    reviewRunCount += 1
    await options?.runGate?.(reviewRunCount)
    await reviewGate
    const payload = decodeRelayRunPayload(route.request().postDataJSON())
    if (options?.onRun === undefined) {
      expect(payload).toEqual({
        revisionId: "revision-1",
        baseCommit: "a".repeat(40),
        headCommit: "b".repeat(40),
        profile: {
          id: "thorough",
          name: "Thorough review",
          kind: expectedKind,
          provider: "codex",
          harness: "native-codex",
          model: "configured-default",
          skillIds: ["builtin:pr-review", "builtin:pr-review-diff"]
        }
      })
    } else {
      options.onRun(payload)
    }
    const review = {
      pullRequestId: "42",
      revisionId: "revision-1",
      baseCommit: "a".repeat(40),
      headCommit: "b".repeat(40),
      kind: payload.profile.kind,
      profile: payload.profile,
      result: payload.profile.kind === "explain"
        ? {
          verdict: "The retry budget changes one shared request path.",
          explanation: "The patch raises the retry budget used by the payment request flow.",
          findings: []
        }
        : {
          verdict: "One retry regression needs attention.",
          findings: [
            {
              id: "F1",
              priority: "P2",
              title: "Retry amplification",
              summary: "The extra retry can duplicate a non-idempotent request.",
              details: "The changed constant expands retries without an idempotency guard.",
              recommendation: "Require an idempotency key before retrying.",
              verification: "Static patch review only.",
              publicationTarget: "line-comment",
              location: { scope: "line", filePath: "src/retry.ts", line: 1, side: "after" }
            },
            {
              id: "F2",
              priority: "P3",
              title: "Before-path evidence",
              summary: "The removed line carries the old filename.",
              details: "The before-side annotation must resolve the renamed file's previous path.",
              recommendation: "Keep the previous path bound to deletion annotations.",
              verification: "Static patch review only.",
              publicationTarget: "line-comment",
              location: { scope: "line", filePath: "src/old-retry.ts", line: 1, side: "before" }
            }
          ]
        }
    }
    await route.fulfill({
      body: [
        JSON.stringify({ type: "progress", phase: "revision", message: "Checking exact revision" }),
        JSON.stringify({ type: "progress", phase: "agent", message: "Relay is reviewing the exact patch" }),
        JSON.stringify({
          type: "complete",
          review: options?.historyWarning === undefined ? review : { ...review, historyWarning: options.historyWarning }
        })
      ].join("\n") + "\n",
      contentType: "application/x-ndjson",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/relay-review/findings/*/post*", async (route) => {
    expectExactProviderCoordinates(route.request().url())
    const finding = route.request().postDataJSON().finding
    findingPostCount += 1
    options?.onPost?.(findingPostCount)
    await options?.postGate?.(findingPostCount)
    if (options?.postStatus !== undefined && options.postStatus !== 200) {
      await route.fulfill({ body: "provider post failed", contentType: "text/plain", status: options.postStatus })
      return
    }
    await route.fulfill({
      body: JSON.stringify({
        findingId: finding.id,
        operationId: `comment:relay-comment-${String(findingPostCount)}`,
        summary: "posted"
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/relay-review/continue*", async (route) => {
    expectExactProviderCoordinates(route.request().url())
    const payload = decodeRelayContinuePayload(route.request().postDataJSON())
    onContinue?.(payload)
    await route.fulfill({
      body: [
        JSON.stringify({ type: "progress", phase: "agent", message: "Relay is re-checking the finding" }),
        JSON.stringify({
          type: "complete",
          review: {
            pullRequestId: "42",
            revisionId: "revision-1",
            baseCommit: "a".repeat(40),
            headCommit: "b".repeat(40),
            kind: payload.profile.kind,
            profile: payload.profile,
            result: options?.continueReview?.(payload) ?? payload.currentReview
          },
          reply: "Confirmed against the same exact revision."
        })
      ].join("\n") + "\n",
      contentType: "application/x-ndjson",
      status: 200
    })
  })
}

const ContinuationTarget = Schema.Struct({ findingId: Schema.String })

for (const width of [390, 1280]) {
  for (const colorScheme of ["light", "dark"] satisfies ReadonlyArray<"light" | "dark">) {
    test.describe(`history warning ${width} ${colorScheme}`, () => {
      test.use({ colorScheme, hasTouch: width === 390, isMobile: width === 390, viewport: { width, height: 900 } })
      test(
        "RR3 keeps the completed review and announces the warning once per completed run",
        async ({ page }, testInfo) => {
          const rerun = Promise.withResolvers<void>()
          await routeReviewWorkspace(page, "review", undefined, undefined, {
            historyWarning: { reason: "io" },
            runGate: (count) => count === 2 ? rerun.promise : Promise.resolve()
          })
          await page.goto("/accounts/111111111111/prs/42")
          if (width === 1280) {
            await page.getByRole("button", { exact: true, name: "Relay review" }).click()
            await expect(reviewWorkspaceDrawer(page)).toBeVisible()
          }
          const panel = page.getByRole("complementary", { exact: true, name: "Relay findings" })
          const status = panel.locator("[data-review-history-status]")
          await expect(status).toHaveCount(1)
          await expect(status).toHaveText("")
          await status.evaluate((element) => {
            window.reviewHistoryAnnouncements = []
            const observer = new MutationObserver(() => {
              window.reviewHistoryAnnouncements?.push(element.textContent ?? "")
            })
            observer.observe(element, { childList: true, subtree: true, characterData: true })
          })
          await panel.getByRole("button", { exact: true, name: "Run Relay" }).click()
          const message = "This completed review is still shown here. Its history couldn’t be saved on this host."
          await expect(status.getByText("Review history not saved", { exact: true })).toBeVisible()
          await expect(status.getByText(message, { exact: true })).toBeVisible()
          await expect(panel.getByText("One retry regression needs attention.", { exact: true })).toBeVisible()
          await expect(findingDeck(page).getByRole("button", { name: /Retry amplification/ })).toBeVisible()
          await expect(status).toHaveAttribute("aria-live", "polite")
          await expect(status).toHaveAttribute("aria-atomic", "true")
          await expect(status.locator("button, a, input, [tabindex]")).toHaveCount(0)
          await expect.poll(() =>
            page.evaluate(() =>
              window.reviewHistoryAnnouncements?.filter((text) => text.startsWith("Review history not saved")).length
            )
          ).toBe(1)
          await page.evaluate(() => document.fonts.ready)
          await status.scrollIntoViewIfNeeded()
          const bounds = await status.boundingBox()
          expect(bounds).not.toBeNull()
          if (bounds === null) throw new Error("Warning region must render before geometry is checked")
          expect(bounds.width).toBeGreaterThan(250)
          expect(bounds.x).toBeGreaterThanOrEqual(0)
          expect(bounds.x + bounds.width).toBeLessThanOrEqual(width)
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
          const styles = await status.locator("p").evaluate((element) => {
            const style = getComputedStyle(element)
            const notice = element.parentElement
            return {
              fontSize: style.fontSize,
              lineHeight: style.lineHeight,
              border: notice === null ? null : getComputedStyle(notice).borderTopWidth,
              padding: notice === null ? null : getComputedStyle(notice).padding,
              radius: notice === null ? null : getComputedStyle(notice).borderRadius
            }
          })
          expect(styles).toEqual({
            fontSize: "14px",
            lineHeight: "21px",
            border: "1px",
            padding: "11.2px 12.8px",
            radius: "20px"
          })
          await page.screenshot({ path: testInfo.outputPath(`rr3-${width}-${colorScheme}.png`) })
          await panel.getByRole("button", { exact: true, name: "Run again" }).click()
          await expect(status).toHaveText("")
          await expect(panel.getByText("Relay is reviewing", { exact: true })).toBeVisible()
          rerun.resolve()
          await expect(status.getByText(message, { exact: true })).toBeVisible()
          await expect.poll(() =>
            page.evaluate(() =>
              window.reviewHistoryAnnouncements?.filter((text) => text.startsWith("Review history not saved")).length
            )
          ).toBe(2)
          await page.reload()
          if (width === 1280) await page.getByRole("button", { name: /^Findings/ }).click()
          await expect(page.getByText(message, { exact: true })).toBeVisible()
          await expect(findingDeck(page).getByRole("button", { name: /Retry amplification/ })).toBeVisible()
        }
      )
    })
  }
}

test.describe("RF-P2a rerun drawer focus", () => {
  test.use({ viewport: { width: 1280, height: 900 } })
  test("keeps keyboard focus through rerun and Escape closes only the findings drawer", async ({ page }) => {
    const rerun = Promise.withResolvers<void>()
    await routeReviewWorkspace(page, "review", undefined, undefined, {
      runGate: (count) => count === 2 ? rerun.promise : Promise.resolve()
    })
    await page.goto("/accounts/111111111111/prs/42")
    const prUrl = page.url()
    await page.getByRole("button", { exact: true, name: "Relay review" }).click()
    const drawer = reviewWorkspaceDrawer(page)
    await expect(drawer).toBeVisible()
    const pane = drawer.getByRole("complementary", { exact: true, name: "Relay findings" })
    await pane.getByRole("button", { exact: true, name: "Run Relay" }).click()
    const run = pane.getByRole("button", { exact: true, name: "Run again" })
    await expect(run).toBeEnabled()
    await run.focus()
    await expect(run).toBeFocused()
    try {
      await page.keyboard.press("Enter")
      await expect(pane.getByText("Relay is reviewing", { exact: true })).toBeVisible()
      await expect(pane).toBeFocused()
      expect(await pane.evaluate((element) => element.tabIndex)).toBe(-1)
      rerun.resolve()
      await expect(run).toBeEnabled()
      await expect(pane).toBeFocused()
      await page.keyboard.press("Escape")
      await expect(drawer).not.toBeVisible()
      await expect(page.getByRole("button", { name: /^Findings/ })).toBeFocused()
      expect(page.url()).toBe(prUrl)
    } finally {
      rerun.resolve()
    }
  })
})

test("opens Relay from the header and discusses findings in its panel", async ({ page }, testInfo) => {
  const targets: Array<string> = []
  page.on("request", (request) => {
    if (request.url().includes("/relay-review/continue")) {
      targets.push(Schema.decodeUnknownSync(ContinuationTarget)(request.postDataJSON()).findingId)
    }
  })
  await routeReviewWorkspace(page)
  await page.goto("/accounts/111111111111/prs/42")
  await page.getByRole("button", { name: "Run Relay" }).click()
  await expect(page.getByText("P2: Retry amplification")).toBeVisible()

  // The header launcher and Ctrl/⌘+J open the same panel; Escape returns focus to the launcher.
  const launcher = page.getByRole("banner").getByRole("button", { name: /^Relay/ })
  await launcher.click()
  await expect(launcher).toHaveAttribute("aria-expanded", "true")
  // The overlay spans the viewport below the header: no ancestor may box it into the header's height.
  const panelBox = await relayPanel(page).boundingBox()
  expect(panelBox?.height ?? 0).toBeGreaterThan(400)
  await closeRelay(page)
  await expect(launcher).toBeFocused()
  await page.keyboard.press("ControlOrMeta+j")
  await expect(relayPanel(page)).toBeVisible()
  await expect(relayPanel(page).getByLabel("Message Relay")).toBeFocused()
  await closeRelay(page)

  // Discuss attaches the finding, and closing returns to that Discuss button.
  const discussRetry = findingDeck(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: /Retry amplification/ }) })
    .getByRole("button", { name: "Discuss in Relay" })
  await discussInRelay(page, /Retry amplification/)
  const asking = relayPanel(page).getByRole("list", { name: "Asking with" })
  await expect(asking).toContainText("Finding: Retry amplification")
  await relayPanel(page).getByLabel("Message Relay").fill("Is the retry bounded?")
  await closeRelay(page)
  await expect(discussRetry).toBeFocused()

  // Discussing another finding keeps the draft and says what it is now about.
  await discussInRelay(page, /Before-path evidence/)
  await expect(asking).toContainText("Finding: Before-path evidence")
  await expect(
    relayPanel(page).getByText("Context changed to Finding: Before-path evidence. Your draft is kept.")
  ).toBeVisible()
  await expect(relayPanel(page).getByLabel("Message Relay")).toHaveValue("Is the retry bounded?")
  await page.screenshot({ path: testInfo.outputPath("relay-context-changed.png") })
  await relayPanel(page).getByRole("button", { exact: true, name: "Send" }).click()
  await expect.poll(() => targets).toEqual(["F2"])
  await expect(relayPanel(page).getByText("About Before-path evidence")).toBeVisible()

  // Removing the reference sends to the whole pull request.
  await relayPanel(page).getByRole("button", { name: "Remove Finding: Before-path evidence" }).click()
  await expect(asking).toHaveCount(0)
  await sendToRelay(page, "Anything else on this PR?")
  await expect.poll(() => targets).toEqual(["F2", "PR"])
  // A completed reply never re-attaches a finding on its own.
  await expect(asking).toHaveCount(0)
  await expect(relayPanel(page).getByText("About the whole pull request")).toBeVisible()

  // Visual evidence of the thread with its notes, in both themes and forced colours.
  await page.screenshot({ path: testInfo.outputPath("relay-thread-light.png") })
  await page.emulateMedia({ colorScheme: "dark" })
  await page.screenshot({ path: testInfo.outputPath("relay-thread-dark.png") })
  await page.emulateMedia({ colorScheme: "light", forcedColors: "active" })
  await page.screenshot({ path: testInfo.outputPath("relay-thread-forced.png") })
  await page.emulateMedia({ forcedColors: "none" })

  // There is one Relay: no fixed chip, no second conversation in the page.
  await expect(page.locator("[data-relay-product-dock-chrome]")).toHaveCount(0)
  await expect(page.getByLabel("Message Relay")).toHaveCount(1)
})

test("hands a finding from the findings drawer to Relay, which takes input", async ({ page }) => {
  const targets: Array<string> = []
  page.on("request", (request) => {
    if (request.url().includes("/relay-review/continue")) {
      targets.push(Schema.decodeUnknownSync(ContinuationTarget)(request.postDataJSON()).findingId)
    }
  })
  await page.setViewportSize({ height: 800, width: 1000 })
  await routeReviewWorkspace(page)
  await page.goto("/accounts/111111111111/prs/42")
  await page.getByRole("button", { exact: true, name: "Relay review" }).click()
  await page.getByRole("dialog", { exact: true, name: "Relay review" }).getByRole("button", { name: "Run Relay" })
    .click()
  const drawer = page.getByRole("dialog", { name: /^Findings/ })
  await expect(drawer).toBeVisible()

  // Discuss closes the modal drawer, which would otherwise leave Relay inert behind it.
  await discussInRelay(page, /Retry amplification/)
  await expect(drawer).toBeHidden()
  const composer = relayPanel(page).getByLabel("Message Relay")
  await expect(composer).toBeFocused()
  await composer.fill("Is the retry bounded?")
  await relayPanel(page).getByRole("button", { exact: true, name: "Send" }).click()
  await expect.poll(() => targets).toEqual(["F1"])

  // Closing Relay returns to the drawer's trigger, the visible control behind the Discuss.
  await closeRelay(page)
  await expect(page.getByRole("button", { name: /^Findings/ })).toBeFocused()
})

test("shows an actionable error when Relay profiles cannot load", async ({ page }) => {
  await routeReviewWorkspace(page, "review", undefined, undefined, { configStatus: 500 })

  await page.goto("/accounts/111111111111/prs/42")

  await expect(page.getByRole("alert").filter({ hasText: "Relay profiles unavailable" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Reload" })).toBeVisible()
  await expect(page.getByText("Loading Relay profiles")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Run Relay" })).toBeDisabled()
})

test("submits the configured default profile as soon as delayed profiles load", async ({ page }) => {
  const configGate = Promise.withResolvers<void>()
  const runs: Array<RelayRunPayload> = []
  await routeReviewWorkspace(page, "security", undefined, undefined, {
    configGate: configGate.promise,
    onRun: (payload) => runs.push(payload),
    review: () => ({
      defaultProfileId: "thorough",
      profiles: [
        { id: "quick", name: "Quick review", kind: "tests", skillIds: [] },
        {
          id: "thorough",
          name: "Thorough review",
          kind: "security",
          skillIds: ["builtin:pr-review", "builtin:pr-review-diff"]
        }
      ]
    })
  })

  await page.goto("/accounts/111111111111/prs/42")
  await expect(page.getByText("Loading Relay profiles")).toBeVisible()
  const run = page.getByRole("button", { name: "Run Relay" })
  await expect(run).toBeDisabled()
  await run.evaluate((button: HTMLButtonElement) => {
    const observer = new MutationObserver(() => {
      if (button.disabled === true) return
      observer.disconnect()
      button.click()
    })
    observer.observe(button, { attributeFilter: ["disabled"], attributes: true })
  })

  configGate.resolve()
  await expect
    .poll(() => runs)
    .toEqual([
      {
        revisionId: "revision-1",
        baseCommit: "a".repeat(40),
        headCommit: "b".repeat(40),
        profile: {
          id: "thorough",
          name: "Thorough review",
          kind: "security",
          provider: "codex",
          harness: "native-codex",
          model: "configured-default",
          skillIds: ["builtin:pr-review", "builtin:pr-review-diff"]
        }
      }
    ])
})

test("keeps a replacement Relay stream visibly active after aborting its predecessor", async ({ page }) => {
  const firstRun = Promise.withResolvers<void>()
  const replacementRun = Promise.withResolvers<void>()
  let runCount = 0
  await routeReviewWorkspace(page, "review", undefined, undefined, {
    runGate: (count) => {
      runCount = count
      return count === 1 ? firstRun.promise : replacementRun.promise
    }
  })
  await page.goto("/accounts/111111111111/prs/42")

  const run = page.getByRole("button", { name: /^(Run Relay|Run again|Relay reviewing…)/ })
  await run.click()
  await expect.poll(() => runCount).toBe(1)
  await run.evaluate((button) => {
    const propsKey = Object.keys(button).find((key) => key.startsWith("__reactProps$"))
    if (propsKey === undefined) throw new Error("mounted button has no React props")
    const descriptor = Object.getOwnPropertyDescriptor(button, propsKey)
    if (descriptor === undefined) throw new Error("mounted button has invalid React props")
    descriptor.value.onClick()
  })
  await expect.poll(() => runCount).toBe(2)
  await expect(run).toBeDisabled()

  firstRun.resolve()
  await expect(run).toBeDisabled()
  expect(runCount).toBe(2)

  replacementRun.resolve()
  await expect(page.getByText("P2: Retry amplification")).toBeVisible()
  await expect(run).toBeEnabled()
})

test("renders a substantive Relay explanation", async ({ page }) => {
  await routeReviewWorkspace(page, "explain")
  await page.goto("/accounts/111111111111/prs/42")

  await expect(page.getByRole("combobox", { name: "Profile" })).toHaveText("Thorough review")
  await page.getByRole("button", { name: "Run Relay" }).click()
  await expect(page.getByRole("heading", { name: "Change explanation" })).toBeVisible()
  await expect(page.getByText("The patch raises the retry budget used by the payment request flow.")).toBeVisible()
})

test("sends the selected Relay review focus with the configured profile", async ({ page }) => {
  const runs: Array<RelayRunPayload> = []
  const streamUrls: Array<string> = []
  page.on("request", (request) => {
    if (request.url().includes("/relay-review/stream")) streamUrls.push(request.url())
  })
  await routeReviewWorkspace(page, "review", undefined, undefined, { onRun: (payload) => runs.push(payload) })
  await page.goto("/accounts/111111111111/prs/42")

  const relayPane = page.getByRole("complementary", { name: "Relay findings" })
  const focuses: ReadonlyArray<{ readonly label: string; readonly kind: "security" | "tests" | "explain" }> = [
    { label: "Security", kind: "security" },
    { label: "Tests", kind: "tests" },
    { label: "Explain", kind: "explain" }
  ]
  for (const [index, focus] of focuses.entries()) {
    await relayPane.getByRole("button", { name: focus.label, exact: true }).click()
    await relayPane.getByRole("button", { name: index === 0 ? "Run Relay" : "Run again" }).click()
    await expect.poll(() => runs.length).toBe(index + 1)
    expect(runs[index]?.profile.kind).toBe(focus.kind)
  }
  const streamUrl = streamUrls[0]
  expect(streamUrl).toBeDefined()
  expect(new URL(streamUrl ?? "http://localhost").searchParams.get("repositoryName")).toBe("payments-api")
  expect(new URL(streamUrl ?? "http://localhost").searchParams.get("region")).toBe("eu-west-1")
})

test("restores the exact profile and roundtrips its model-owned execution", async ({ page }) => {
  const continuations: Array<RelayContinuePayload> = []
  const runs: Array<RelayRunPayload> = []
  let defaultProfileId = "quick"
  await routeReviewWorkspace(page, "tests", undefined, (payload) => continuations.push(payload), {
    onRun: (payload) => runs.push(payload),
    review: () => ({
      defaultProfileId,
      profiles: [
        {
          id: "thorough",
          name: "Thorough review",
          kind: "security",
          skillIds: ["builtin:pr-review", "builtin:pr-review-diff"]
        },
        {
          id: "quick",
          name: "Test review",
          kind: "tests",
          model: "gpt-5.6-luna",
          skillIds: []
        }
      ]
    })
  })
  await page.goto("/accounts/111111111111/prs/42")

  await page.getByRole("button", { name: "Run Relay" }).click()
  await expect(page.getByText("P2: Retry amplification")).toBeVisible()
  expect(runs[0]).toMatchObject({
    profile: {
      id: "quick",
      kind: "tests",
      provider: "codex",
      harness: "native-codex",
      model: "gpt-5.6-luna",
      skillIds: []
    }
  })
  defaultProfileId = "thorough"
  await page.reload()
  await expect(page.getByRole("combobox", { name: "Profile" })).toHaveText("Test review")
  await expect(page.getByText("P2: Retry amplification")).toBeVisible()
  await discussInRelay(page, /Retry amplification/)
  await sendToRelay(page, "Continue this security review.")
  await expect.poll(() => continuations.length).toBe(1)
  expect(continuations[0]).toMatchObject({
    profile: { id: "quick", kind: "tests", model: "gpt-5.6-luna", skillIds: [] },
    message: "Continue this security review.",
    turns: []
  })
  await sendToRelay(page, "Check the evidence once more.")
  await expect.poll(() => continuations.length).toBe(2)
  expect(continuations[1]).toMatchObject({
    profile: { id: "quick", kind: "tests", model: "gpt-5.6-luna" },
    message: "Check the evidence once more.",
    turns: [
      { message: "Continue this security review.", role: "user" },
      { message: "Confirmed against the same exact revision.", role: "assistant" }
    ]
  })
  await closeRelay(page)
  await page.getByRole("combobox", { name: "Profile" }).click()
  await page.getByRole("option", { name: "Thorough review" }).click()
  await page.getByRole("button", { name: "Run again" }).click()
  await expect.poll(() => runs.length).toBe(2)
  expect(runs[1]).toMatchObject({
    profile: { id: "thorough", kind: "security", model: "configured-default" }
  })
  // The rerun keeps both exchanges in the PR thread.
  await openRelay(page)
  await expect(
    relayPanel(page)
      .getByRole("listitem")
      .filter({ hasText: /^You: / })
  ).toHaveCount(2)
  await expect(relayPanel(page).getByText("Confirmed against the same exact revision.")).toHaveCount(2)
})

test("waits for legacy session migration before persisting the first continuation", async ({ page }) => {
  await routeReviewWorkspace(page, "review", undefined, undefined, {
    continueReview: () => changedReviewResult,
    pullRequest: () => ({
      ...pullRequest,
      account: { ...pullRequest.account, repoAccountId: "222222222222" }
    })
  })
  const sourceKey = "codecommit:relay-review-session:111111111111:payments-api:eu-west-1:42"
  const targetPrefix = "codecommit:relay-review-session:222222222222:payments-api:eu-west-1:42"
  await page.addInitScript(
    ({ key, session }) => {
      window.localStorage.setItem(key, JSON.stringify(session))
      void navigator.locks.request("codecommit:relay-review-session", async () => {
        await new Promise<void>((resolve) => {
          window.releaseRelayMigration = resolve
          window.releaseRelayMigrationReady = true
        })
      })
    },
    {
      key: sourceKey,
      session: {
        identity: "legacy-head",
        resource: {
          accountKind: "credential",
          accountId: "111111111111",
          pullRequestId: "42",
          region: "eu-west-1",
          repositoryName: "payments-api"
        },
        review: {
          pullRequestId: "42",
          revisionId: "revision-1",
          baseCommit: "a".repeat(40),
          headCommit: "b".repeat(40),
          kind: "review",
          profile: {
            id: "thorough",
            name: "Thorough review",
            kind: "review",
            provider: "codex",
            harness: "native-codex",
            model: "configured-default",
            skillIds: []
          },
          result: { verdict: "Saved legacy review.", findings: changedReviewResult.findings }
        },
        skillIds: [],
        turns: [],
        dispositions: {},
        version: 2
      }
    }
  )
  await page.goto("/accounts/111111111111/prs/42")
  await expect.poll(() => page.evaluate(() => window.releaseRelayMigrationReady === true)).toBe(true)
  await expect(page.getByRole("button", { name: "Run again" })).toBeVisible()
  await discussInRelay(page, /Retry amplification/)

  await sendToRelay(page, "Continue before migration completes.")
  await expect(page.getByText("Confirmed against the same exact revision.")).toBeVisible()
  await expect(findingDeck(page).getByText("The retry finding changed after re-review.")).toBeVisible()
  expect(
    await page.evaluate(
      (prefix) => Object.keys(window.localStorage).some((key) => key.startsWith(prefix)),
      targetPrefix
    )
  ).toBe(false)

  await page.evaluate(() => {
    window.releaseRelayMigration?.()
    delete window.releaseRelayMigration
  })
  await expect
    .poll(async () =>
      page.evaluate((prefix) => {
        const key = Object.keys(window.localStorage).find((candidate) => candidate.startsWith(prefix))
        return key === undefined ? null : window.localStorage.getItem(key)
      }, targetPrefix)
    )
    .toContain("The retry finding changed after re-review.")
})

test("preserves completed conversations when a rerun fails", async ({ page }) => {
  await routeReviewWorkspace(page)
  await page.goto("/accounts/111111111111/prs/42")
  await page.getByRole("button", { name: "Run Relay" }).click()
  await discussInRelay(page, /Retry amplification/)
  await sendToRelay(page, "Keep this verified conversation.")
  await expect(relayPanel(page).getByText("Confirmed against the same exact revision.")).toBeVisible()
  await closeRelay(page)

  await page.route("**/api/prs/*/42/relay-review/stream*", async (route) => {
    await route.fulfill({ body: "Relay rerun unavailable", contentType: "text/plain", status: 500 })
  })
  await page.getByRole("button", { name: "Run again" }).click()
  await expect(page.getByText("Relay review failed")).toBeVisible()
  await expect(page.getByText("Previous result retained. The latest rerun failed", { exact: false })).toBeVisible()
  await expect(page.getByText("Previous result", { exact: true })).toBeVisible()
  await openRelay(page)
  await expect(relayPanel(page).getByText("Keep this verified conversation.")).toBeVisible()
  await expect(relayPanel(page).getByText("Confirmed against the same exact revision.")).toBeVisible()

  await page.reload()
  await openRelay(page)
  await expect(relayPanel(page).getByText("Keep this verified conversation.")).toBeVisible()
  await expect(relayPanel(page).getByText("Confirmed against the same exact revision.")).toBeVisible()
})

test("retries a failed continuation without persisting the failed turn", async ({ page }) => {
  const continuations: Array<RelayContinuePayload> = []
  await routeReviewWorkspace(page)
  await page.route("**/api/prs/*/42/relay-review/continue*", async (route) => {
    const payload = decodeRelayContinuePayload(route.request().postDataJSON())
    continuations.push(payload)
    if (continuations.length === 1) {
      await route.fulfill({ body: "Relay unavailable", contentType: "text/plain", status: 500 })
      return
    }
    await route.fulfill({
      body: `${
        JSON.stringify({
          type: "complete",
          review: {
            pullRequestId: "42",
            revisionId: "revision-1",
            baseCommit: "a".repeat(40),
            headCommit: "b".repeat(40),
            kind: payload.profile.kind,
            profile: payload.profile,
            result: payload.currentReview
          },
          reply: "Confirmed after retry."
        })
      }\n`,
      contentType: "application/x-ndjson",
      status: 200
    })
  })

  await page.goto("/accounts/111111111111/prs/42")
  await page.getByRole("button", { name: "Run Relay" }).click()
  await discussInRelay(page, /Retry amplification/)
  const message = "Retry this failed follow-up."
  const composer = relayPanel(page).getByLabel("Message Relay")
  await composer.fill(message)
  await relayPanel(page).getByRole("button", { exact: true, name: "Send" }).click()
  await expect(page.getByText("Relay review failed")).toBeVisible()
  await expect(composer).toHaveValue(message)
  expect(continuations[0]?.turns).toEqual([])

  await relayPanel(page).getByRole("button", { exact: true, name: "Send" }).click()
  await expect(page.getByText("Confirmed after retry.")).toBeVisible()
  expect(continuations[1]?.turns).toEqual([])
  // The retried turn lands once in the PR thread, not once per attempt.
  await expect(
    relayPanel(page)
      .getByRole("listitem")
      .filter({ hasText: `You: ${message}` })
  ).toHaveCount(1)
  await expect(relayPanel(page).getByRole("listitem").filter({ hasText: "Relay: Confirmed after retry." })).toHaveCount(
    1
  )
})

test("keeps the prior review session atomic when frames follow completion", async ({ page }) => {
  await routeReviewWorkspace(page)
  await page.route("**/api/prs/*/42/relay-review/continue*", async (route) => {
    const payload = decodeRelayContinuePayload(route.request().postDataJSON())
    await route.fulfill({
      body: [
        JSON.stringify({
          type: "complete",
          review: {
            pullRequestId: "42",
            revisionId: "revision-1",
            baseCommit: "a".repeat(40),
            headCommit: "b".repeat(40),
            kind: payload.profile.kind,
            profile: payload.profile,
            result: {
              verdict: "This invalid terminal frame must not replace the prior deck.",
              findings: [
                {
                  id: "F3",
                  priority: "P1",
                  title: "Uncommitted terminal finding",
                  summary: "The transport has not reached a clean EOF.",
                  details: "A frame follows this complete event.",
                  recommendation: "Stage terminal state until EOF.",
                  verification: "Malformed transport fixture.",
                  publicationTarget: "pr-comment",
                  location: { scope: "file", filePath: "src/retry.ts" }
                }
              ]
            }
          },
          reply: "This reply must not be retained."
        }),
        JSON.stringify({ type: "progress", phase: "agent", message: "Invalid frame after completion" })
      ].join("\n") + "\n",
      contentType: "application/x-ndjson",
      status: 200
    })
  })

  await page.goto("/accounts/111111111111/prs/42")
  await page.getByRole("button", { name: "Run Relay" }).click()
  await findingDeck(page).getByRole("button", { name: /Retry amplification/ }).click()
  await expect
    .poll(() =>
      page.evaluate(() => {
        const key = Object.keys(window.localStorage).find((candidate) =>
          candidate.startsWith("codecommit:relay-review-session:")
        )
        return key === undefined ? null : window.localStorage.getItem(key)
      })
    )
    .toContain("\"revisionId\":\"revision-1\"")
  await page.getByRole("button", { exact: true, name: "Ack" }).first().click()
  await expect(page.getByText("acknowledged")).toBeVisible()
  await expect
    .poll(() =>
      page.evaluate(() => {
        const key = Object.keys(window.localStorage).find((candidate) =>
          candidate.startsWith("codecommit:relay-review-session:")
        )
        return key === undefined ? null : window.localStorage.getItem(key)
      })
    )
    .toContain("\"F1\":\"acknowledged\"")
  const persistedBefore = await page.evaluate(() => {
    const key = Object.keys(window.localStorage).find((candidate) =>
      candidate.startsWith("codecommit:relay-review-session:")
    )
    return key === undefined ? null : window.localStorage.getItem(key)
  })
  expect(persistedBefore).not.toBeNull()

  await discussInRelay(page, /Retry amplification/)
  const composer = relayPanel(page).getByLabel("Message Relay")
  await composer.fill("Try an invalid continuation.")
  await relayPanel(page).getByRole("button", { exact: true, name: "Send" }).click()

  await expect(page.getByText("Relay review failed")).toBeVisible()
  await expect(composer).toHaveValue("Try an invalid continuation.")
  await expect(findingDeck(page).getByRole("button", { name: /Retry amplification/ })).toBeVisible()
  await expect(page.getByText("Uncommitted terminal finding")).toHaveCount(0)
  await expect(page.getByText("acknowledged")).toBeVisible()
  expect(
    await page.evaluate(() => {
      const key = Object.keys(window.localStorage).find((candidate) =>
        candidate.startsWith("codecommit:relay-review-session:")
      )
      return key === undefined ? null : window.localStorage.getItem(key)
    })
  ).toBe(persistedBefore)
})

test("commits a staged continuation after clean EOF", async ({ page }) => {
  await routeReviewWorkspace(page)
  await page.route("**/api/prs/*/42/relay-review/continue*", async (route) => {
    const payload = decodeRelayContinuePayload(route.request().postDataJSON())
    await route.fulfill({
      body: `${
        JSON.stringify({
          type: "complete",
          review: {
            pullRequestId: "42",
            revisionId: "revision-1",
            baseCommit: "a".repeat(40),
            headCommit: "b".repeat(40),
            kind: payload.profile.kind,
            profile: payload.profile,
            result: {
              verdict: "The staged terminal review is committed after clean EOF.",
              findings: [
                {
                  id: "F3",
                  priority: "P1",
                  title: "Committed terminal finding",
                  summary: "The transport reached a clean EOF.",
                  details: "No frame follows this complete event.",
                  recommendation: "Commit the staged terminal state.",
                  verification: "Clean transport fixture.",
                  publicationTarget: "pr-comment",
                  location: { scope: "file", filePath: "src/retry.ts" }
                }
              ]
            }
          },
          reply: "This reply is retained after clean EOF."
        })
      }\n`,
      contentType: "application/x-ndjson",
      status: 200
    })
  })

  await page.goto("/accounts/111111111111/prs/42")
  await page.getByRole("button", { name: "Run Relay" }).click()
  await discussInRelay(page, /Retry amplification/)
  await sendToRelay(page, "Apply the valid continuation.")

  await expect(page.getByRole("button", { name: /Committed terminal finding/ })).toBeVisible()
  await expect(findingDeck(page).getByRole("button", { name: /Retry amplification/ })).toHaveCount(0)
  await expect(page.getByText("This reply is retained after clean EOF.")).toBeVisible()
})

test("keeps a continuation reply visible when its finding is withdrawn", async ({ page }) => {
  await routeReviewWorkspace(page)
  await page.route("**/api/prs/*/42/relay-review/continue*", async (route) => {
    const payload = decodeRelayContinuePayload(route.request().postDataJSON())
    await route.fulfill({
      body: `${
        JSON.stringify({
          type: "complete",
          review: {
            pullRequestId: "42",
            revisionId: "revision-1",
            baseCommit: "a".repeat(40),
            headCommit: "b".repeat(40),
            kind: payload.profile.kind,
            profile: payload.profile,
            result: {
              verdict: "The retry finding was withdrawn after verification.",
              findings: [
                {
                  id: "F2",
                  priority: "P3",
                  title: "Before-path evidence",
                  summary: "The removed line carries the old filename.",
                  details: "The before-side annotation resolves the renamed file's previous path.",
                  recommendation: "Keep the previous path bound to deletion annotations.",
                  verification: "Static patch review only.",
                  publicationTarget: "line-comment",
                  location: { scope: "line", filePath: "src/old-retry.ts", line: 1, side: "before" }
                }
              ]
            }
          },
          reply: "F1 is withdrawn because the retry path is now verified idempotent."
        })
      }\n`,
      contentType: "application/x-ndjson",
      status: 200
    })
  })

  await page.goto("/accounts/111111111111/prs/42")
  await page.getByRole("button", { name: "Run Relay" }).click()
  await discussInRelay(page, /Retry amplification/)
  await sendToRelay(page, "Withdraw this if it is resolved.")

  await expect(findingDeck(page).getByRole("button", { name: /Retry amplification/ })).toHaveCount(0)
  // The withdrawn finding's discussion stays readable in the PR thread, named for what it was about.
  await expect(relayPanel(page).getByText("About F1, no longer in the current deck")).toBeVisible()
  await expect(
    relayPanel(page).getByText("F1 is withdrawn because the retry path is now verified idempotent.")
  ).toBeVisible()
})

test("recovers an interrupted finding publication after reload", async ({ page }) => {
  await routeReviewWorkspace(page)
  await page.goto("/accounts/111111111111/prs/42")
  await page.getByRole("button", { name: "Run Relay" }).click()
  await expect(page.getByText("P2: Retry amplification")).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.localStorage.length)).toBeGreaterThan(0)
  await page.evaluate(() => {
    const key = Object.keys(window.localStorage).find((candidate) =>
      candidate.startsWith("codecommit:relay-review-session:")
    )
    if (key === undefined) throw new Error("Relay session was not stored")
    const session = JSON.parse(window.localStorage.getItem(key) ?? "null")
    session.dispositions = { ...session.dispositions, F1: "posting", F2: "posted" }
    window.localStorage.setItem(key, JSON.stringify(session))
  })

  await page.reload()
  await expect(page.getByText("failed", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Accept and post" }).first()).toBeEnabled()
  await expect(page.getByRole("button", { exact: true, name: "Ack" }).first()).toBeEnabled()
  await expect(page.getByRole("button", { exact: true, name: "Reject" }).first()).toBeEnabled()
  await expect(page.getByRole("button", { name: "Accept and post" }).nth(1)).toBeDisabled()
})

test("preserves an active finding publication across changed live reconciliation", async ({ page }) => {
  const postStarted = Promise.withResolvers<void>()
  const postRelease = Promise.withResolvers<void>()
  let postAttempts = 0
  await routeReviewWorkspace(page, "review", undefined, undefined, {
    continueReview: () => changedReviewResult,
    onPost: (count) => {
      postAttempts = count
      postStarted.resolve()
    },
    postGate: () => postRelease.promise
  })
  await page.goto("/accounts/111111111111/prs/42")
  await page.getByRole("button", { name: "Run Relay" }).click()
  await findingDeck(page).getByRole("button", { name: /Retry amplification/ }).click()

  const post = page.getByRole("button", { name: "Accept and post" }).first()
  await post.click()
  await postStarted.promise
  await expect(post).toBeDisabled()

  await discussInRelay(page, /Retry amplification/)
  await sendToRelay(page, "Re-check while publication is active.")
  await expect(page.getByText("Confirmed against the same exact revision.")).toBeVisible()
  await expect(post).toBeDisabled()
  expect(postAttempts).toBe(1)

  postRelease.resolve()
  await expect(page.getByText("posted-stale", { exact: true })).toBeVisible()
  expect(postAttempts).toBe(1)
  await expect(post).toBeEnabled()

  await post.click()
  await expect(page.getByText("posted", { exact: true })).toBeVisible()
  expect(postAttempts).toBe(2)
})

test("releases a changed finding after its active publication fails", async ({ page }) => {
  const postStarted = Promise.withResolvers<void>()
  const postRelease = Promise.withResolvers<void>()
  let postAttempts = 0
  await routeReviewWorkspace(page, "review", undefined, undefined, {
    continueReview: () => changedReviewResult,
    onPost: (count) => {
      postAttempts = count
      postStarted.resolve()
    },
    postGate: () => postRelease.promise,
    postStatus: 500
  })
  await page.goto("/accounts/111111111111/prs/42")
  await page.getByRole("button", { name: "Run Relay" }).click()
  await findingDeck(page).getByRole("button", { name: /Retry amplification/ }).click()

  const post = page.getByRole("button", { name: "Accept and post" }).first()
  await post.click()
  await postStarted.promise
  await discussInRelay(page, /Retry amplification/)
  await sendToRelay(page, "Re-check while publication is active.")
  await expect(page.getByText("Confirmed against the same exact revision.")).toBeVisible()
  await expect(post).toBeDisabled()

  postRelease.resolve()
  await expect(page.getByText("failed", { exact: true })).toBeVisible()
  await expect(post).toBeEnabled()
  expect(postAttempts).toBe(1)
})

test("reviews an exact CodeCommit diff with Relay", async ({ page }, testInfo) => {
  test.setTimeout(30_000)
  const reviewGate = Promise.withResolvers<void>()
  await page.addInitScript(() => {
    class ReviewEventSource extends EventTarget {
      onerror: ((event: Event) => void) | null = null
      onmessage: ((event: MessageEvent<string>) => void) | null = null
      onopen: ((event: Event) => void) | null = null
      readyState = 1
      readonly url: string
      readonly withCredentials = false

      constructor(url: string | URL) {
        super()
        this.url = String(url)
        sources.push(this)
        window.setTimeout(() => this.onopen?.(new Event("open")), 0)
      }

      close() {
        this.readyState = 2
      }
    }
    const sources: Array<ReviewEventSource> = []
    Object.defineProperty(window, "EventSource", { configurable: true, value: ReviewEventSource })
    window.emitReviewWorkspaceEvent = (data) => {
      const event = new MessageEvent<string>("message", { data })
      let delivered = 0
      for (const source of sources) {
        if (source.onmessage === null || source.readyState === 2) continue
        source.onmessage(event)
        delivered++
      }
      return delivered
    }
  })
  await page.setViewportSize({ height: 1080, width: 1920 })
  await routeReviewWorkspace(page, "review", reviewGate.promise, undefined, {
    commentCount: () => 0
  })
  await page.goto("/accounts/111111111111/prs/42")

  const emitAppState = (commentCount: number) =>
    page.evaluate(
      (data) => {
        const emit = window.emitReviewWorkspaceEvent
        if (emit === undefined) throw new Error("Review workspace event bridge is unavailable")
        return emit(data)
      },
      JSON.stringify({
        accounts: [{ ...pullRequest.account, enabled: true }],
        currentUser: "reviewer",
        lastUpdated: "2026-08-12T09:31:00.000Z",
        pullRequests: [{ ...pullRequest, commentCount }],
        sandboxes: [],
        status: "idle"
      })
    )
  expect(await emitAppState(0)).toBeGreaterThan(0)

  await expect(page.getByRole("heading", { exact: true, name: "Diff" })).toBeVisible()
  const relayPane = page.getByRole("complementary", { name: "Relay findings" })
  await expect(relayPane.getByRole("region", { name: "Relay controls" })).toBeVisible()
  await expect(relayPane.getByRole("combobox", { name: "Profile" })).toBeVisible()
  await expect(relayPane.getByRole("button", { name: "Run Relay" })).toBeVisible()
  await expect(page.getByText("export const retries = 3")).toBeVisible()
  const srcDirectory = page.getByRole("button", { name: "src, directory, 1 changed file" })
  await expect(srcDirectory).toHaveAttribute("aria-expanded", "true")
  await srcDirectory.click()
  await expect(page.getByRole("button", { name: "src/retry.ts, renamed, Ready" })).toHaveCount(0)
  await srcDirectory.click()
  await expect(page.getByRole("button", { name: "src/retry.ts, renamed, Ready" })).toBeVisible()
  const directoryBox = await srcDirectory.locator("code").boundingBox()
  const fileBox = await page.getByRole("button", { name: "src/retry.ts, renamed, Ready" }).locator("code").boundingBox()
  expect(directoryBox).not.toBeNull()
  expect(fileBox).not.toBeNull()
  expect(fileBox!.x).toBeGreaterThan(directoryBox!.x + 8)
  await page.getByRole("button", { name: "Run Relay" }).click()
  await expect(relayPane.getByRole("combobox", { name: "Profile" })).toBeDisabled()
  await expect(relayPane.getByRole("group", { name: "Relay review focus" })).toHaveCount(0)
  await expect(page.getByRole("heading", { name: "Relay is reviewing" })).toBeVisible()
  await expect(page.getByText("Live stages are updating above.")).toBeVisible()
  reviewGate.resolve()
  await expect(findingDeck(page).getByRole("button", { name: /Retry amplification/ })).toBeVisible()
  await expect(page.getByText("Relay is reviewing the exact patch")).toBeVisible()
  await expect(page.getByText("P2: Retry amplification")).toBeVisible()
  await expect(page.getByText("2 actionable findings")).toBeVisible()
  await expect(page.getByText("The changed constant expands retries without an idempotency guard.")).toBeHidden()
  await page.getByText("Evidence & recommendation").first().click()
  await expect(page.getByText("The changed constant expands retries without an idempotency guard.")).toBeVisible()
  expect(
    await page
      .getByRole("complementary", { name: "Relay findings" })
      .evaluate((element) => element.getBoundingClientRect().width)
  ).toBeGreaterThanOrEqual(480)
  await page.getByRole("button", { name: /^Comments/ }).click()
  await expect(page.getByText("Keep this retry path idempotent.").last()).toBeVisible()
  await page.getByRole("button", { name: "View in diff" }).click()
  await expect(page.getByLabel("CodeCommit comment by reviewer")).toBeInViewport()
  await expect(page.getByLabel("CodeCommit comment by reviewer")).not.toContainText("###")
  await page.getByRole("button", { name: "View in comments" }).click()
  await expect(page.getByText("Keep this retry path idempotent.").last()).toBeInViewport()
  const commentsTrigger = page.getByRole("button", { name: /^Comments/ })
  await commentsTrigger.click()
  await expect(commentsTrigger).toHaveAttribute("aria-expanded", "false")
  await page.getByLabel("CodeCommit comment by reviewer").getByRole("button", { name: "View in comments" }).click()
  await expect(commentsTrigger).toHaveAttribute("aria-expanded", "true")
  await expect(page.getByText("Keep this retry path idempotent.").last()).toBeInViewport()
  await expect(page.getByLabel("CodeCommit comment by deleted-reviewer")).toHaveCount(0)
  await expect(page.getByText("Deleted provider comment")).toHaveCount(0)
  await expect(page.getByText("Static patch review only.").first()).toBeVisible()
  await expect(page.getByText("mode 100644 → 100755")).toBeVisible()
  await expect(page.getByLabel("P2 finding: Retry amplification")).toBeVisible()
  await expect(page.getByLabel("P3 finding: Before-path evidence")).toBeVisible()
  await findingDeck(page).getByRole("button", { name: /Retry amplification/ }).click()
  await page.getByRole("button", { exact: true, name: "Ack" }).first().click()
  await expect(page).toHaveURL(/\/accounts\/111111111111\/prs\/42$/)
  await expect(page.getByText("acknowledged")).toBeVisible()
  await page.getByRole("button", { name: "Accept and post" }).first().click()
  await expect(page.getByText("posted")).toBeVisible()
  await expect(page.getByText("P2: Retry amplification").last()).toBeVisible()
  await expect(page.getByRole("button", { name: /^Comments 3$/ })).toBeVisible()
  expect(await emitAppState(3)).toBeGreaterThan(0)
  await expect(page.getByRole("button", { name: /^Comments 3$/ })).toBeVisible()
  await page.getByRole("button", { exact: true, name: "Reject" }).last().click()
  await expect(page.getByText("rejected")).toBeVisible()
  expect(await findingDeck(page).evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)
  await discussInRelay(page, /Retry amplification/)
  await expect(relayPanel(page).getByRole("list", { name: "Asking with" })).toContainText(
    "Finding: Retry amplification"
  )
  await sendToRelay(page, "Verify this again.")
  const replies = relayPanel(page).getByText("Confirmed against the same exact revision.")
  await expect(replies).toHaveCount(1)
  for (let index = 1; index <= 4; index++) {
    const message = `Follow-up ${String(index)}`
    await sendToRelay(page, message)
    await expect(relayPanel(page).getByText(message)).toBeVisible()
    await expect(replies).toHaveCount(index + 1)
  }
  // A long thread scrolls inside Relay's body; the composer stays on screen.
  await page.setViewportSize({ height: 600, width: 1920 })
  const relayBody = relayPanel(page).locator("[data-rly-relay-scroll]")
  expect(await relayBody.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)
  await relayBody.evaluate((element) => element.scrollTo({ top: 0 }))
  await expect(relayPanel(page).getByLabel("Message Relay")).toBeInViewport()
  await page.setViewportSize({ height: 1080, width: 1920 })
  await page.reload()
  expect(await emitAppState(3)).toBeGreaterThan(0)
  await openRelay(page)
  await expect(relayPanel(page).getByText("Verify this again.")).toBeVisible()
  await expect(replies).toHaveCount(5)
  await closeRelay(page)
  await expect(page.getByText("posted")).toBeVisible()
  await expect(page.getByText("rejected")).toBeVisible()
  await page.getByRole("button", { name: "Run again" }).click()
  await openRelay(page)
  await expect(relayPanel(page).getByText("Verify this again.")).toHaveCount(1)
  await expect(replies).toHaveCount(5)
  await closeRelay(page)

  await page.screenshot({ fullPage: true, path: testInfo.outputPath("pr-review-workspace.png") })
  await page.setViewportSize({ height: 844, width: 390 })
  await expect(page.getByRole("heading", { exact: true, name: "Diff" })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})

test("settles an optimistic comment count from refreshed provider comments", async ({ page }) => {
  const settlement = Promise.withResolvers<void>()
  await routeReviewWorkspace(page, "review", undefined, undefined, {
    commentCount: () => 2,
    commentsGate: (findingPostCount) => (findingPostCount > 0 ? settlement.promise : Promise.resolve())
  })
  await page.goto("/accounts/111111111111/prs/42")
  await page.getByRole("button", { name: /^Comments/ }).click()
  await expect(page.getByRole("button", { name: /^Comments 2$/ })).toBeVisible()
  await page.getByRole("button", { name: "Run Relay" }).click()
  await findingDeck(page).getByRole("button", { name: /Retry amplification/ }).click()
  await page.getByRole("button", { name: "Accept and post" }).first().click()
  await expect(page.getByText("posted")).toBeVisible()
  await expect(page.getByRole("button", { name: /^Comments 3$/ })).toBeVisible()

  settlement.resolve()
  await expect(page.getByRole("button", { name: /^Comments 3$/ })).toBeVisible()
  await page.goto("/")
  await page.goto("/accounts/111111111111/prs/42")
  await expect(page.getByRole("button", { name: /^Comments 2$/ })).toBeVisible()
})

test("settles an optimistic comment count when the provider total is unchanged", async ({ page }) => {
  const settlement = Promise.withResolvers<void>()
  await routeReviewWorkspace(page, "review", undefined, undefined, {
    commentCount: () => 2,
    commentsGate: (findingPostCount) => (findingPostCount > 0 ? settlement.promise : Promise.resolve()),
    deleteOriginalCommentAfterPost: true
  })
  await page.goto("/accounts/111111111111/prs/42")
  await page.getByRole("button", { name: /^Comments/ }).click()
  await expect(page.getByRole("button", { name: /^Comments 2$/ })).toBeVisible()
  await page.getByRole("button", { name: "Run Relay" }).click()
  await findingDeck(page).getByRole("button", { name: /Retry amplification/ }).click()
  await page.getByRole("button", { name: "Accept and post" }).first().click()
  await expect(page.getByText("posted")).toBeVisible()
  await expect(page.getByRole("button", { name: /^Comments 3$/ })).toBeVisible()

  settlement.resolve()
  await expect(page.getByRole("button", { name: /^Comments 2$/ })).toBeVisible()
})

test("preserves unobserved optimistic comment increments across partial provider updates", async ({ page }) => {
  const responsesEnabled = Promise.withResolvers<void>()
  const partialObserved = Promise.withResolvers<void>()
  const settledObserved = Promise.withResolvers<void>()
  let authoritativeCount = 0
  let providerFindingCount = 0
  let partialReads = 0
  let settledReads = 0
  await routeReviewWorkspace(page, "review", undefined, undefined, {
    commentCount: () => {
      return authoritativeCount
    },
    commentFindingCount: () => {
      if (providerFindingCount === 1 && ++partialReads >= 2) partialObserved.resolve()
      if (providerFindingCount === 2 && ++settledReads >= 2) settledObserved.resolve()
      return providerFindingCount
    },
    commentsGate: (findingPostCount) => (findingPostCount > 0 ? responsesEnabled.promise : Promise.resolve()),
    emptyCommentsInitially: true
  })
  await page.goto("/accounts/111111111111/prs/42")
  await page.getByRole("button", { name: /^Comments/ }).click()
  await page.getByRole("button", { name: "Run Relay" }).click()

  await findingDeck(page).getByRole("button", { name: /Retry amplification/ }).click()
  await page.getByRole("button", { name: "Accept and post" }).first().click()
  await expect(page.getByRole("button", { name: /^Comments 1$/ })).toBeVisible()
  await page.getByRole("button", { name: /Before-path evidence/ }).click()
  await page.getByRole("button", { name: "Accept and post" }).last().click()
  await expect(page.getByText("posted", { exact: true })).toHaveCount(2)
  await expect(page.getByRole("button", { name: /^Comments 2$/ })).toBeVisible()

  providerFindingCount = 1
  responsesEnabled.resolve()
  await partialObserved.promise
  await expect(page.getByRole("button", { name: /^Comments 2$/ })).toBeVisible()

  authoritativeCount = 1
  await expect(page.getByRole("button", { name: /^Comments 2$/ })).toBeVisible()

  providerFindingCount = 2
  authoritativeCount = 2
  await settledObserved.promise
  await expect(page.getByRole("button", { name: /^Comments 2$/ })).toBeVisible()
})

test("does not double-count pending comments after partial authoritative growth", async ({ page }) => {
  const responsesEnabled = Promise.withResolvers<void>()
  const partialObserved = Promise.withResolvers<void>()
  const settledObserved = Promise.withResolvers<void>()
  let authoritativeCount = 0
  let providerFindingCount = 0
  let partialReads = 0
  let settledReads = 0
  await routeReviewWorkspace(page, "review", undefined, undefined, {
    commentCount: () => {
      if (authoritativeCount === 1 && ++partialReads >= 2) partialObserved.resolve()
      if (authoritativeCount === 2 && ++settledReads >= 2) settledObserved.resolve()
      return authoritativeCount
    },
    commentFindingCount: () => providerFindingCount,
    commentsGate: (findingPostCount) => (findingPostCount > 0 ? responsesEnabled.promise : Promise.resolve()),
    emptyCommentsInitially: true
  })
  await page.goto("/accounts/111111111111/prs/42")
  const commentsTrigger = page.getByRole("button", { name: /^Comments/ })
  await expect(commentsTrigger).toHaveAttribute("aria-expanded", "false")
  await page.getByRole("button", { name: "Run Relay" }).click()

  await findingDeck(page).getByRole("button", { name: /Retry amplification/ }).click()
  await page.getByRole("button", { name: "Accept and post" }).first().click()
  await page.getByRole("button", { name: /Before-path evidence/ }).click()
  await page.getByRole("button", { name: "Accept and post" }).last().click()
  await expect(page.getByText("posted", { exact: true })).toHaveCount(2)
  await expect(page.getByRole("button", { name: /^Comments 2$/ })).toBeVisible()

  authoritativeCount = 1
  await partialObserved.promise
  await expect(page.getByRole("button", { name: /^Comments 2$/ })).toBeVisible()

  providerFindingCount = 1
  responsesEnabled.resolve()
  await expect(page.getByRole("button", { name: /^Comments 2$/ })).toBeVisible()

  providerFindingCount = 2
  authoritativeCount = 2
  await settledObserved.promise
  await expect(page.getByRole("button", { name: /^Comments 2$/ })).toBeVisible()
})

test("reconciles unrelated comment growth while Comments remains collapsed", async ({ page }) => {
  const responsesEnabled = Promise.withResolvers<void>()
  const authoritativeObserved = Promise.withResolvers<void>()
  const identitiesObserved = Promise.withResolvers<void>()
  let authoritativeCount = 0
  let authoritativeReads = 0
  let providerFindingCount = 0
  let unrelatedCount = 0
  await routeReviewWorkspace(page, "review", undefined, undefined, {
    commentCount: () => {
      if (authoritativeCount === 1 && ++authoritativeReads >= 2) authoritativeObserved.resolve()
      return authoritativeCount
    },
    commentFindingCount: () => providerFindingCount,
    commentsGate: (findingPostCount) => (findingPostCount > 0 ? responsesEnabled.promise : Promise.resolve()),
    commentUnrelatedCount: () => {
      if (unrelatedCount === 1) identitiesObserved.resolve()
      return unrelatedCount
    },
    emptyCommentsInitially: true
  })
  await page.goto("/accounts/111111111111/prs/42")
  const commentsTrigger = page.getByRole("button", { name: /^Comments/ })
  await expect(commentsTrigger).toHaveAttribute("aria-expanded", "false")
  await page.getByRole("button", { name: "Run Relay" }).click()

  await findingDeck(page).getByRole("button", { name: /Retry amplification/ }).click()
  await page.getByRole("button", { name: "Accept and post" }).first().click()
  await page.getByRole("button", { name: /Before-path evidence/ }).click()
  await page.getByRole("button", { name: "Accept and post" }).last().click()
  await expect(page.getByText("posted", { exact: true })).toHaveCount(2)
  await expect(page.getByRole("button", { name: /^Comments 2$/ })).toBeVisible()

  authoritativeCount = 1
  await authoritativeObserved.promise
  providerFindingCount = 2
  unrelatedCount = 1
  responsesEnabled.resolve()
  await identitiesObserved.promise
  await expect(page.getByRole("button", { name: /^Comments 3$/ })).toBeVisible()
  await expect(commentsTrigger).toHaveAttribute("aria-expanded", "false")
})

test("preserves a pending Relay comment across unrelated SSE growth", async ({ page }) => {
  const responsesEnabled = Promise.withResolvers<void>()
  const unrelatedObserved = Promise.withResolvers<void>()
  const relayObserved = Promise.withResolvers<void>()
  let authoritativeCount = 0
  let providerFindingCount = 0
  let unrelatedCount = 0
  let unrelatedReads = 0
  let relayReads = 0
  await routeReviewWorkspace(page, "review", undefined, undefined, {
    commentCount: () => authoritativeCount,
    commentFindingCount: () => {
      if (providerFindingCount === 1 && ++relayReads >= 1) relayObserved.resolve()
      return providerFindingCount
    },
    commentsGate: (findingPostCount) => (findingPostCount > 0 ? responsesEnabled.promise : Promise.resolve()),
    commentUnrelatedCount: () => {
      if (unrelatedCount === 1 && ++unrelatedReads >= 2) unrelatedObserved.resolve()
      return unrelatedCount
    },
    emptyCommentsInitially: true
  })
  await page.goto("/accounts/111111111111/prs/42")
  await page.getByRole("button", { name: /^Comments/ }).click()
  await page.getByRole("button", { name: "Run Relay" }).click()
  await findingDeck(page).getByRole("button", { name: /Retry amplification/ }).click()
  await page.getByRole("button", { name: "Accept and post" }).first().click()
  await expect(page.getByRole("button", { name: /^Comments 1$/ })).toBeVisible()

  unrelatedCount = 1
  authoritativeCount = 1
  responsesEnabled.resolve()
  await unrelatedObserved.promise
  await expect(page.getByRole("button", { name: /^Comments 2$/ })).toBeVisible()

  providerFindingCount = 1
  await relayObserved.promise
  await expect(page.getByRole("button", { name: /^Comments 2$/ })).toBeVisible()
})

test("opens the generated console URL with the O shortcut", async ({ page }) => {
  const opened = Promise.withResolvers<{ readonly link: string; readonly profile: string }>()
  await page.addInitScript(() => localStorage.setItem("codecommit-granted-dismissed", "true"))
  await routeReviewWorkspace(page, "review", undefined, undefined, {
    pullRequest: () => ({ ...pullRequest, link: "" })
  })
  await page.route("**/api/prs/open", async (route) => {
    opened.resolve(route.request().postDataJSON())
    await route.fulfill({ body: JSON.stringify("ok"), contentType: "application/json", status: 200 })
  })
  await page.goto("/accounts/111111111111/prs/42")
  await expect(page.getByRole("button", { name: "Open in Console" })).toBeVisible()

  await page.keyboard.press("o")

  await expect
    .poll(async () => (await opened.promise).link)
    .toBe(
      "https://eu-west-1.console.aws.amazon.com/codesuite/codecommit/repositories/payments-api/pull-requests/42?region=eu-west-1"
    )
})

test("preserves manual approver input when the repository account is unavailable", async ({ page }) => {
  await routeReviewWorkspace(page, "review", undefined, undefined, {
    pullRequest: () => ({ ...pullRequest, account: { ...pullRequest.account, repoAccountId: "" } })
  })
  await page.goto("/accounts/111111111111/prs/42")
  await page.getByRole("button", { name: "Add required approvers" }).click()
  const input = page.getByRole("textbox", { name: "Approver" })
  await input.fill("reviewer")

  await input.press("Enter")

  await expect(input).toHaveValue("reviewer")
  await expect(page.getByRole("button", { name: "Add", exact: true })).toBeDisabled()
})

test("clears a failed publication error after a successful retry", async ({ page }) => {
  let attempts = 0
  await routeReviewWorkspace(page)
  await page.route("**/api/prs/*/42/relay-review/findings/*/post*", async (route) => {
    attempts++
    if (attempts === 1) {
      await route.fulfill({ body: JSON.stringify({ message: "Provider rejected the comment." }), status: 500 })
      return
    }
    await route.fulfill({
      body: JSON.stringify({ findingId: "F1", operationId: "comment:retry", summary: "posted" }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.goto("/accounts/111111111111/prs/42")

  await page.getByRole("button", { name: "Run Relay" }).click()
  const post = page.getByRole("button", { name: "Accept and post" }).first()
  await post.click()
  await expect(page.getByText("Finding post failed")).toBeVisible()
  await expect(page.getByText("Newer PR review preserved")).toHaveCount(0)
  await expect(post).toBeEnabled()

  await post.click()
  await expect(page.getByText("posted")).toBeVisible()
  await expect(page.getByText("Finding post failed")).toHaveCount(0)
})

test("keeps an initial diff failure blocking when no exact workspace was retained", async ({ page }) => {
  await routeReviewWorkspace(page)
  await page.route("**/api/prs/*/42/diff*", async (route) => {
    await route.fulfill({ body: "diff unavailable", contentType: "text/plain", status: 500 })
  })
  await page.goto("/accounts/111111111111/prs/42")

  await expect(page.getByText("Exact diff unavailable")).toBeVisible()
  await expect(page.getByRole("heading", { exact: true, name: "Diff" })).toHaveCount(0)
})

test("rejects description-target findings before presenting a post action", async ({ page }) => {
  let postAttempts = 0
  await routeReviewWorkspace(page)
  await page.route("**/api/prs/*/42/relay-review/stream*", async (route) => {
    const payload = decodeRelayRunPayload(route.request().postDataJSON())
    await route.fulfill({
      body: JSON.stringify({
        type: "complete",
        review: {
          pullRequestId: "42",
          revisionId: "revision-1",
          baseCommit: "a".repeat(40),
          headCommit: "b".repeat(40),
          kind: "review",
          profile: payload.profile,
          result: {
            verdict: "Description suggestion.",
            findings: [
              {
                id: "F1",
                priority: "P2",
                title: "Rewrite the description",
                summary: "The description is incomplete.",
                details: "The patch changes behavior not mentioned in the description.",
                recommendation: "Update the pull-request description.",
                verification: "Static patch review only.",
                publicationTarget: "description",
                location: { scope: "general" }
              }
            ]
          }
        }
      }) + "\n",
      contentType: "application/x-ndjson",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/relay-review/findings/*/post*", async (route) => {
    postAttempts++
    await route.abort()
  })
  await page.goto("/accounts/111111111111/prs/42")

  await page.getByRole("button", { name: "Run Relay" }).click()
  await expect(page.getByText("Relay review failed")).toBeVisible()
  await expect(page.getByRole("button", { name: "Accept and post" })).toHaveCount(0)
  expect(postAttempts).toBe(0)
})

test("reloads after a completed manual refresh without refetching for ordinary SSE churn", async ({ page }) => {
  let eventCount = 0
  let diffRequestCount = 0
  let currentRevision = "revision-1"
  let manualRefreshRequested = false
  let manualRefreshCount = 0
  let changedDiffFailures = 0
  const changedRevisionRefresh = Promise.withResolvers<void>()

  await page.route("**/api/config", async (route) => {
    await route.fulfill({
      body: JSON.stringify({
        accounts: [{ profile: "production", regions: ["eu-west-1"], enabled: true }],
        autoDetect: true,
        autoRefresh: true,
        refreshIntervalSeconds: 300,
        review: {
          defaultProfileId: "thorough",
          profiles: [reviewProfile({ id: "thorough", name: "Thorough review", kind: "review", skillIds: [] })]
        }
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/relay-review/stream*", async (route) => {
    const payload = decodeRelayRunPayload(route.request().postDataJSON())
    await route.fulfill({
      body: JSON.stringify({
        type: "complete",
        review: {
          pullRequestId: "42",
          revisionId: "revision-1",
          baseCommit: "a".repeat(40),
          headCommit: "b".repeat(40),
          kind: "review",
          profile: payload.profile,
          result: {
            verdict: "One retry regression needs attention.",
            findings: [
              {
                id: "F1",
                priority: "P2",
                title: "Retry amplification",
                summary: "The extra retry can duplicate a non-idempotent request.",
                details: "The changed constant expands retries without an idempotency guard.",
                recommendation: "Require an idempotency key before retrying.",
                verification: "Static patch review only.",
                publicationTarget: "line-comment",
                location: { scope: "line", filePath: "src/retry.ts", line: 1, side: "after" }
              }
            ]
          }
        }
      }) + "\n",
      contentType: "application/x-ndjson",
      status: 200
    })
  })

  await page.route("**/api/events/", async (route) => {
    eventCount++
    const fetchedAt = new Date(Date.parse(pullRequest.fetchedAt) + eventCount * 1_000).toISOString()
    await route.fulfill({
      body: `data: ${
        JSON.stringify({
          accounts: [{ ...pullRequest.account, enabled: true }],
          currentUser: "reviewer",
          lastUpdated: fetchedAt,
          pullRequests: [{ ...pullRequest, fetchedAt }],
          sandboxes: [],
          status: "idle"
        })
      }\n\n`,
      contentType: "text/event-stream",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/diff*", async (route) => {
    diffRequestCount++
    if (currentRevision === "revision-2" && changedDiffFailures === 0) {
      changedDiffFailures++
      await route.fulfill({ body: "diff unavailable", contentType: "text/plain", status: 500 })
      return
    }
    await route.fulfill({
      body: JSON.stringify({
        pullRequestId: "42",
        revisionId: currentRevision,
        baseCommit: "a".repeat(40),
        headCommit: (currentRevision === "revision-1" ? "b" : "c").repeat(40),
        files: [
          {
            index: 0,
            status: "modified",
            path: "src/retry.ts",
            previousPath: null,
            beforeMode: "100644",
            afterMode: "100644"
          }
        ]
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/diff/0?*", async (route) => {
    const revisionId = new URL(route.request().url()).searchParams.get("revisionId")
    await route.fulfill({
      body: JSON.stringify({
        fileIndex: 0,
        revisionId,
        state: "text",
        before: "export const retries = 2\n",
        after: `export const retries = ${revisionId === "revision-1" ? "3" : "4"}\n`
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/refresh*", async (route) => {
    if (manualRefreshRequested) {
      expectExactProviderCoordinates(route.request().url())
      manualRefreshCount++
      if (manualRefreshCount === 1) {
        await route.fulfill({ body: "refresh failed", contentType: "text/plain", status: 500 })
        return
      }
      if (manualRefreshCount === 3) {
        await changedRevisionRefresh.promise
        currentRevision = "revision-2"
      }
    }
    await route.fulfill({
      body: JSON.stringify({
        revisionId: currentRevision,
        headCommit: (currentRevision === "revision-1" ? "b" : "c").repeat(40)
      }),
      contentType: "application/json",
      status: 200
    })
  })

  await page.goto("/accounts/111111111111/prs/42")
  await expect(page.getByText(headTitles.b).first()).toBeVisible()
  await page.getByRole("button", { name: "Run Relay" }).click()
  await expect(findingDeck(page).getByRole("button", { name: /Retry amplification/ })).toBeVisible()
  await expect(page.getByLabel("P2 finding: Retry amplification")).toBeVisible()
  await expect.poll(() => eventCount, { timeout: 10_000 }).toBeGreaterThanOrEqual(2)
  expect(diffRequestCount).toBe(1)
  manualRefreshRequested = true
  const refreshButton = page.getByRole("button", { exact: true, name: "Refresh" })
  await refreshButton.click()
  await expect(page.getByText("Unable to refresh pull request")).toBeVisible()
  await expect(refreshButton).toBeEnabled()
  expect(diffRequestCount).toBe(1)

  await refreshButton.click()
  await expect(refreshButton).toBeEnabled()
  await expect(page.getByText(headTitles.b).first()).toBeVisible()
  expect(diffRequestCount).toBe(2)

  await refreshButton.click()
  await expect(refreshButton).toBeDisabled()
  expect(diffRequestCount).toBe(2)
  changedRevisionRefresh.resolve()
  await expect(page.getByText("Latest diff unavailable")).toBeVisible()
  await expect(findingDeck(page).getByRole("button", { name: /Retry amplification/ })).toBeVisible()
  await expect(page.getByText(headTitles.b).first()).toBeVisible()
  expect(diffRequestCount).toBe(3)

  await expect(refreshButton).toBeEnabled()
  await refreshButton.click()
  await expect(page.getByText(headTitles.c).first()).toBeVisible()
  await expect(page.getByText("export const retries = 4")).toBeVisible()
  const staleReviewMessage = new RegExp(
    `^This finding deck reviewed “${headTitles.b}, [^”]+”; current head is “${headTitles.c}, [^”]+”\\.$`,
    "u"
  )
  await expect(page.getByText(staleReviewMessage)).toBeVisible()
  await expect(page.getByRole("button", { name: "Re-review latest" })).toBeVisible()
  await expect(page.getByLabel("P2 finding: Retry amplification")).toHaveCount(0)
  // A stale deck holds the PR thread: Relay says why and offers no composer until the rerun.
  await openRelay(page)
  await expect(relayPanel(page).getByText("Relay unavailable for this PR")).toBeVisible()
  await expect(relayPanel(page).getByLabel("Message Relay")).toHaveCount(0)
  expect(diffRequestCount).toBe(4)
})

test("drops exceptional file state when the exact revision changes", async ({ page }) => {
  let currentRevision = "revision-1"
  let manualRefreshRequested = false
  const replacementContent = Promise.withResolvers<void>()
  await routeReviewWorkspace(page)
  await page.route("**/api/prs/*/42/diff*", async (route) => {
    const replacement = currentRevision === "revision-2"
    await route.fulfill({
      body: JSON.stringify({
        pullRequestId: "42",
        revisionId: currentRevision,
        baseCommit: "a".repeat(40),
        headCommit: (replacement ? "c" : "b").repeat(40),
        files: [
          {
            index: 0,
            status: "modified",
            path: "src/retry.ts",
            previousPath: null,
            beforeMode: "100644",
            afterMode: "100644"
          },
          {
            index: 1,
            status: "modified",
            path: replacement ? "src/replacement.ts" : "src/legacy.bin",
            previousPath: null,
            beforeMode: "100644",
            afterMode: "100644"
          }
        ]
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/diff/*?*", async (route) => {
    const fileIndex = Number(new URL(route.request().url()).pathname.split("/").at(-1))
    if (fileIndex === 1 && currentRevision === "revision-1") {
      await route.fulfill({
        body: JSON.stringify({
          fileIndex,
          revisionId: currentRevision,
          state: "binary",
          before: null,
          after: null
        }),
        contentType: "application/json",
        status: 200
      })
      return
    }
    if (fileIndex === 1) await replacementContent.promise
    await route.fulfill({
      body: JSON.stringify({
        fileIndex,
        revisionId: currentRevision,
        state: "text",
        before: "export const value = 1\n",
        after: "export const value = 2\n"
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/refresh*", async (route) => {
    if (manualRefreshRequested) currentRevision = "revision-2"
    await route.fulfill({
      body: JSON.stringify({ revisionId: currentRevision, headCommit: "c".repeat(40) }),
      contentType: "application/json",
      status: 200
    })
  })

  await page.goto("/accounts/111111111111/prs/42")
  await page.getByRole("button", { name: /src\/legacy\.bin, modified, Ready/ }).click()
  await expect(page.getByRole("button", { name: /src\/legacy\.bin, modified, binary:/ })).toBeVisible()

  manualRefreshRequested = true
  await page.getByRole("button", { exact: true, name: "Refresh" }).click()
  await expect(page.getByRole("button", { name: /src\/replacement\.ts, modified, Ready/ })).toBeVisible()
  replacementContent.resolve()
  await expect(page.getByText("export const value = 2")).toBeVisible()
})

test("invalidates approver refreshes once per observed head without polling churn", async ({ page }) => {
  let approvalRequests = 0
  let diffRequestCount = 0
  let refreshRequestCount = 0
  let currentRevision = "revision-1"

  await page.clock.install()
  await page.route("**/api/events/", async (route) => {
    await route.fulfill({
      body: `data: ${
        JSON.stringify({
          accounts: [{ ...pullRequest.account, enabled: true }],
          currentUser: "reviewer",
          lastUpdated: pullRequest.fetchedAt,
          pullRequests: [pullRequest],
          sandboxes: [],
          status: "idle"
        })
      }\n\n`,
      contentType: "text/event-stream",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/diff*", async (route) => {
    diffRequestCount++
    await route.fulfill({
      body: JSON.stringify({
        pullRequestId: "42",
        revisionId: currentRevision,
        baseCommit: "a".repeat(40),
        headCommit: (currentRevision === "revision-1" ? "b" : "c").repeat(40),
        files: [
          {
            index: 0,
            status: "modified",
            path: "src/retry.ts",
            previousPath: null,
            beforeMode: "100644",
            afterMode: "100644"
          }
        ]
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/diff/0?*", async (route) => {
    const revisionId = new URL(route.request().url()).searchParams.get("revisionId")
    await route.fulfill({
      body: JSON.stringify({
        fileIndex: 0,
        revisionId,
        state: "text",
        before: "export const retries = 2\n",
        after: `export const retries = ${revisionId === "revision-1" ? "3" : "4"}\n`
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/approval-rules", async (route) => {
    approvalRequests++
    await route.fulfill({ body: JSON.stringify("ok"), contentType: "application/json", status: 200 })
  })
  await page.route("**/api/prs/*/42/refresh*", async (route) => {
    refreshRequestCount++
    if (approvalRequests > 0) currentRevision = "revision-2"
    await route.fulfill({
      body: JSON.stringify({ revisionId: currentRevision, headCommit: "c".repeat(40) }),
      contentType: "application/json",
      status: 200
    })
  })

  await page.goto("/accounts/111111111111/prs/42")
  await expect(page.getByText(headTitles.b).first()).toBeVisible()
  expect(diffRequestCount).toBe(1)
  const initialRefreshRequestCount = refreshRequestCount

  await page.getByRole("button", { name: "owner" }).first().click()
  await expect.poll(() => approvalRequests).toBe(1)
  await page.clock.fastForward(501)
  await expect.poll(() => refreshRequestCount).toBeGreaterThan(initialRefreshRequestCount)
  await expect(page.getByText(headTitles.c).first()).toBeVisible()
  expect(diffRequestCount).toBe(2)

  await page.clock.fastForward(10_000)
  await expect.poll(() => refreshRequestCount).toBeGreaterThan(initialRefreshRequestCount + 1)
  expect(diffRequestCount).toBe(2)
})

test("scopes file selection to the exact pull request while preserving same-revision layout state", async ({ page }) => {
  const secondPullRequest = {
    ...pullRequest,
    id: "43",
    link: "https://console.aws.amazon.com/codesuite/codecommit/repositories/payments-api/pull-requests/43",
    title: "fix(payments): keep the retry budget bounded"
  }
  const contentRequests = new Map<string, number>()
  const heldSecondPullRequestDiff = Promise.withResolvers<void>()
  let holdSecondPullRequestDiff = false
  await page.clock.install()
  await page.route("**/api/events/", async (route) => {
    await route.fulfill({
      body: `data: ${
        JSON.stringify({
          accounts: [{ ...pullRequest.account, enabled: true }],
          currentUser: "reviewer",
          lastUpdated: pullRequest.fetchedAt,
          pullRequests: [pullRequest, secondPullRequest],
          sandboxes: [],
          status: "idle"
        })
      }\n\n`,
      contentType: "text/event-stream",
      status: 200
    })
  })
  await page.route("**/api/prs/*/*/diff*", async (route) => {
    const pullRequestId = new URL(route.request().url()).pathname.split("/").at(-2) ?? ""
    if (pullRequestId === "43" && holdSecondPullRequestDiff) await heldSecondPullRequestDiff.promise
    await route.fulfill({
      body: JSON.stringify({
        pullRequestId,
        revisionId: `revision-${pullRequestId}`,
        baseCommit: "a".repeat(40),
        headCommit: "b".repeat(40),
        files: Array.from({ length: 6 }, (_, index) => ({
          index,
          status: "modified",
          path: `src/pr-${pullRequestId}-${String(index)}.ts`,
          previousPath: null,
          beforeMode: "100644",
          afterMode: "100644"
        }))
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/*/diff/*?*", async (route) => {
    const segments = new URL(route.request().url()).pathname.split("/")
    const pullRequestId = segments.at(-3) ?? ""
    const fileIndex = Number(segments.at(-1))
    const key = `${pullRequestId}:${String(fileIndex)}`
    contentRequests.set(key, (contentRequests.get(key) ?? 0) + 1)
    await route.fulfill({
      body: JSON.stringify({
        fileIndex,
        revisionId: `revision-${pullRequestId}`,
        state: "text",
        before: `export const value = "${key}:before"\n`,
        after: `export const value = "${key}:after"\n`
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/comments*", async (route) => {
    const pullRequestId = new URL(route.request().url()).searchParams.get("pullRequestId") ?? ""
    await route.fulfill({
      body: JSON.stringify([
        {
          filePath: `src/pr-${pullRequestId}-0.ts`,
          beforeCommitId: "a".repeat(40),
          afterCommitId: "b".repeat(40),
          relativeFileVersion: "AFTER",
          comments: [
            {
              root: {
                id: `comment-${pullRequestId}`,
                content: `Comment for PR ${pullRequestId}`,
                author: "reviewer",
                creationDate: "2026-08-12T10:00:00.000Z",
                deleted: false,
                filePath: `src/pr-${pullRequestId}-0.ts`,
                lineNumber: 1
              },
              replies: []
            }
          ]
        }
      ]),
      contentType: "application/json",
      status: 200
    })
  })

  const navigateTo = async (pullRequestId: string): Promise<void> => {
    await page.evaluate((nextPullRequestId) => {
      window.history.pushState({}, "", `/accounts/111111111111/prs/${nextPullRequestId}`)
      window.dispatchEvent(new PopStateEvent("popstate"))
    }, pullRequestId)
  }

  await page.goto("/accounts/111111111111/prs/43")
  await expect(page.getByText("export const value = \"43:0:after\"")).toBeVisible()
  expect(contentRequests.get("43:0")).toBe(1)

  await navigateTo("42")
  await expect(page.getByRole("heading", { name: "PR 42" })).toBeVisible()
  await page.getByRole("button", { name: /^Comments/ }).click()
  await expect(page.getByText("Comment for PR 42").last()).toBeVisible()
  await page.getByRole("button", { name: "View in diff" }).click()
  await expect(page.getByLabel("CodeCommit comment by reviewer")).toBeVisible()
  await page.getByRole("button", { name: /src\/pr-42-5\.ts, modified, Ready/ }).click()
  await expect(page.getByText("export const value = \"42:5:after\"")).toBeVisible()
  await page.clock.fastForward(31_000)

  holdSecondPullRequestDiff = true
  await navigateTo("43")
  await expect(page.getByText("Loading exact diff")).toBeVisible()
  await expect(page.getByText("Comment link unavailable")).toHaveCount(0)
  await expect(page.getByText("export const value = \"42:5:after\"")).toHaveCount(0)
  expect(contentRequests.get("43:5")).toBeUndefined()
  heldSecondPullRequestDiff.resolve()
  await expect(page.getByText("export const value = \"43:0:after\"")).toBeVisible()
  expect(contentRequests.get("43:5")).toBeUndefined()

  await page.getByRole("button", { name: /src\/pr-43-1\.ts, modified, Ready/ }).click()
  await expect(page.getByText("export const value = \"43:1:after\"")).toBeVisible()
  await page.getByRole("button", { name: "Stacked" }).click()
  await page.getByRole("button", { name: "Wrap" }).click()
  await expect(page.getByText("export const value = \"43:1:after\"")).toBeVisible()
  expect(contentRequests.get("43:1")).toBe(1)
})

test("does not carry a failed Relay run into another pull request", async ({ page }) => {
  const secondPullRequest = {
    ...pullRequest,
    id: "43",
    link: "https://console.aws.amazon.com/codesuite/codecommit/repositories/payments-api/pull-requests/43",
    title: "fix(payments): keep the retry budget bounded"
  }
  await page.route("**/api/events/", async (route) => {
    await route.fulfill({
      body: `data: ${
        JSON.stringify({
          accounts: [{ ...pullRequest.account, enabled: true }],
          currentUser: "reviewer",
          lastUpdated: pullRequest.fetchedAt,
          pullRequests: [pullRequest, secondPullRequest],
          sandboxes: [],
          status: "idle"
        })
      }\n\n`,
      contentType: "text/event-stream",
      status: 200
    })
  })
  await page.route("**/api/config", async (route) => {
    await route.fulfill({
      body: JSON.stringify({
        accounts: [{ profile: "production", regions: ["eu-west-1"], enabled: true }],
        autoDetect: true,
        autoRefresh: true,
        refreshIntervalSeconds: 300,
        review: {
          defaultProfileId: "thorough",
          profiles: [reviewProfile({ id: "thorough", name: "Thorough review", kind: "review", skillIds: [] })]
        }
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/*/diff*", async (route) => {
    const pullRequestId = new URL(route.request().url()).pathname.split("/").at(-2) ?? ""
    await route.fulfill({
      body: JSON.stringify({
        pullRequestId,
        revisionId: `revision-${pullRequestId}`,
        baseCommit: "a".repeat(40),
        headCommit: "b".repeat(40),
        files: [
          {
            index: 0,
            status: "modified",
            path: "src/retry.ts",
            previousPath: null,
            beforeMode: "100644",
            afterMode: "100644"
          }
        ]
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/*/diff/0?*", async (route) => {
    const revisionId = new URL(route.request().url()).searchParams.get("revisionId")
    await route.fulfill({
      body: JSON.stringify({
        fileIndex: 0,
        revisionId,
        state: "text",
        before: "export const retries = 2\n",
        after: "export const retries = 3\n"
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/relay-review/stream*", async (route) => {
    await route.fulfill({
      body: JSON.stringify({ message: "Relay failed for PR 42." }),
      contentType: "application/json",
      status: 500
    })
  })

  await page.goto("/accounts/111111111111/prs/42")
  await page.getByRole("button", { name: "Run Relay" }).click()
  await expect(page.getByText("Relay review failed")).toBeVisible()

  await page.evaluate(() => {
    window.history.pushState({}, "", "/accounts/111111111111/prs/43")
    window.dispatchEvent(new PopStateEvent("popstate"))
  })
  await expect(page.getByText("PR 43")).toBeVisible()
  await expect(page.getByText("Relay review failed")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Run Relay" })).toBeEnabled()
})

test("shows a mode-only change even when file text is unchanged", async ({ page }) => {
  await page.route("**/api/events/", async (route) => {
    await route.fulfill({
      body: `data: ${
        JSON.stringify({
          accounts: [{ ...pullRequest.account, enabled: true }],
          currentUser: "reviewer",
          lastUpdated: pullRequest.fetchedAt,
          pullRequests: [pullRequest],
          sandboxes: [],
          status: "idle"
        })
      }\n\n`,
      contentType: "text/event-stream",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/diff*", async (route) => {
    await route.fulfill({
      body: JSON.stringify({
        pullRequestId: "42",
        revisionId: "revision-1",
        baseCommit: "a".repeat(40),
        headCommit: "b".repeat(40),
        files: [
          {
            index: 0,
            status: "modified",
            path: "scripts/retry.ts",
            previousPath: null,
            beforeMode: "100644",
            afterMode: "100755"
          }
        ]
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/diff/0?*", async (route) => {
    await route.fulfill({
      body: JSON.stringify({
        fileIndex: 0,
        revisionId: "revision-1",
        state: "text",
        before: "#!/usr/bin/env bun\n",
        after: "#!/usr/bin/env bun\n"
      }),
      contentType: "application/json",
      status: 200
    })
  })

  await page.goto("/accounts/111111111111/prs/42")
  await expect(page.getByText("mode 100644 → 100755")).toBeVisible()
  await expect(page.getByText("No textual changes in this file.")).toBeVisible()
})

test("reflects loaded exceptional content states in the file tree", async ({ page }) => {
  await page.route("**/api/events/", async (route) => {
    await route.fulfill({
      body: `data: ${
        JSON.stringify({
          accounts: [{ ...pullRequest.account, enabled: true }],
          currentUser: "reviewer",
          lastUpdated: pullRequest.fetchedAt,
          pullRequests: [pullRequest],
          sandboxes: [],
          status: "idle"
        })
      }\n\n`,
      contentType: "text/event-stream",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/diff*", async (route) => {
    await route.fulfill({
      body: JSON.stringify({
        pullRequestId: "42",
        revisionId: "revision-1",
        baseCommit: "a".repeat(40),
        headCommit: "b".repeat(40),
        files: ["text", "binary", "oversized"].map((name, index) => ({
          index,
          status: "modified",
          path: `src/${name}.ts`,
          previousPath: null,
          beforeMode: "100644",
          afterMode: "100644"
        }))
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/diff/*?*", async (route) => {
    const fileIndex = Number(new URL(route.request().url()).pathname.split("/").at(-1))
    await route.fulfill({
      body: JSON.stringify({
        fileIndex,
        revisionId: "revision-1",
        state: fileIndex === 0 ? "text" : fileIndex === 1 ? "binary" : "oversized",
        before: fileIndex === 0 ? "before\n" : null,
        after: fileIndex === 0 ? "after\n" : null
      }),
      contentType: "application/json",
      status: 200
    })
  })

  await page.goto("/accounts/111111111111/prs/42")
  await expect(page.locator("[data-rly-diff-file-id=\"0\"] button")).toHaveAttribute(
    "data-rly-diff-content-state",
    "ready"
  )
  await page.getByRole("button", { name: /src\/binary\.ts, modified, Ready/ }).click()
  await expect(page.getByText("Binary change")).toBeVisible()
  await expect(page.locator("[data-rly-diff-file-id=\"1\"] button")).toHaveAttribute(
    "data-rly-diff-content-state",
    "binary"
  )
  await page.getByRole("button", { name: /src\/oversized\.ts, modified, Ready/ }).click()
  await expect(page.getByText("File too large")).toBeVisible()
  await expect(page.locator("[data-rly-diff-file-id=\"2\"] button")).toHaveAttribute(
    "data-rly-diff-content-state",
    "oversized"
  )
})

test("uses a bounded fallback for newline- and byte-dense files", async ({ page }) => {
  const denseBefore = Array.from({ length: 2_499 }, (_, index) => `before ${index}`).join("\n")
  const denseAfter = Array.from({ length: 2_499 }, (_, index) => `after ${index}`).join("\n")
  const minifiedBefore = "a".repeat(300 * 1024)
  const minifiedAfter = "b".repeat(300 * 1024)
  const moderateBefore = "a".repeat(16 * 1024)
  const moderateAfter = "b".repeat(16 * 1024)
  await page.route("**/api/events/", async (route) => {
    await route.fulfill({
      body: `data: ${
        JSON.stringify({
          accounts: [{ ...pullRequest.account, enabled: true }],
          currentUser: "reviewer",
          lastUpdated: pullRequest.fetchedAt,
          pullRequests: [pullRequest],
          sandboxes: [],
          status: "idle"
        })
      }\n\n`,
      contentType: "text/event-stream",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/diff*", async (route) => {
    await route.fulfill({
      body: JSON.stringify({
        pullRequestId: "42",
        revisionId: "revision-1",
        baseCommit: "a".repeat(40),
        headCommit: "b".repeat(40),
        files: ["dense", "minified", "moderate"].map((name, index) => ({
          index,
          status: "modified",
          path: `src/${name}.ts`,
          previousPath: null,
          beforeMode: "100644",
          afterMode: "100644"
        }))
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/diff/*?*", async (route) => {
    const fileIndex = Number(new URL(route.request().url()).pathname.split("/").at(-1))
    await route.fulfill({
      body: JSON.stringify({
        fileIndex,
        revisionId: "revision-1",
        state: "text",
        before: fileIndex === 0 ? denseBefore : fileIndex === 1 ? minifiedBefore : moderateBefore,
        after: fileIndex === 0 ? denseAfter : fileIndex === 1 ? minifiedAfter : moderateAfter
      }),
      contentType: "application/json",
      status: 200
    })
  })

  await page.goto("/accounts/111111111111/prs/42")
  await expect(page.getByText("Diff too large to render")).toBeVisible()
  await expect(page.getByText("This file exceeds the browser diff-complexity safety limit.")).toBeVisible()
  await expect(page.locator("[data-rly-diff-code-view]")).toHaveCount(0)
  await expect(page.locator("[data-rly-diff-file-id=\"0\"] button")).toHaveAttribute(
    "data-rly-diff-content-state",
    "oversized"
  )
  await expect(
    page.getByRole("button", {
      name: /src\/dense\.ts, modified, oversized: Browser diff complexity safety limit exceeded\./
    })
  ).toBeVisible()
  await page.getByRole("button", { name: /src\/minified\.ts, modified, Ready/ }).click()
  await expect(page.getByText("Diff too large to render")).toBeVisible()
  await expect(page.locator("[data-rly-diff-code-view]")).toHaveCount(0)
  await page.getByRole("button", { name: /src\/moderate\.ts, modified, Ready/ }).click()
  await expect(page.locator("[data-rly-diff-code-view]")).toHaveCount(1)
  await expect(page.getByText("Diff too large to render")).toHaveCount(0)
})

test("renders small disjoint and large append-only changes within the complexity budget", async ({ page }) => {
  const smallBefore = Array.from({ length: 20 }, (_, index) => `before ${index}`).join("\n")
  const smallAfter = Array.from({ length: 20 }, (_, index) => `after ${index}`).join("\n")
  const appendOnly = Array.from({ length: 4_000 }, (_, index) => `append ${index}`).join("\n")
  await page.route("**/api/events/", async (route) => {
    await route.fulfill({
      body: `data: ${
        JSON.stringify({
          accounts: [{ ...pullRequest.account, enabled: true }],
          currentUser: "reviewer",
          lastUpdated: pullRequest.fetchedAt,
          pullRequests: [pullRequest],
          sandboxes: [],
          status: "idle"
        })
      }\n\n`,
      contentType: "text/event-stream",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/diff*", async (route) => {
    await route.fulfill({
      body: JSON.stringify({
        pullRequestId: "42",
        revisionId: "revision-1",
        baseCommit: "a".repeat(40),
        headCommit: "b".repeat(40),
        files: ["small", "append"].map((name, index) => ({
          index,
          status: "modified",
          path: `src/${name}.ts`,
          previousPath: null,
          beforeMode: "100644",
          afterMode: "100644"
        }))
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/diff/*?*", async (route) => {
    const fileIndex = Number(new URL(route.request().url()).pathname.split("/").at(-1))
    await route.fulfill({
      body: JSON.stringify({
        fileIndex,
        revisionId: "revision-1",
        state: "text",
        before: fileIndex === 0 ? smallBefore : "",
        after: fileIndex === 0 ? smallAfter : appendOnly
      }),
      contentType: "application/json",
      status: 200
    })
  })

  await page.goto("/accounts/111111111111/prs/42")
  await expect(page.getByText("after 0")).toBeVisible()
  await expect(page.locator("[data-rly-diff-code-view]")).toHaveCount(1)
  await page.getByRole("button", { name: /src\/append\.ts, modified, Ready/ }).click()
  await expect(page.getByText("append 0")).toBeVisible()
  await expect(page.locator("[data-rly-diff-code-view]")).toHaveCount(1)
  await expect(page.getByText("Diff too large to render")).toHaveCount(0)
})

test("evicts inactive file content while retaining same-file rerenders", async ({ page }) => {
  const contentRequests = new Map<number, number>()
  await page.clock.install()
  await page.route("**/api/events/", async (route) => {
    await route.fulfill({
      body: `data: ${
        JSON.stringify({
          accounts: [{ ...pullRequest.account, enabled: true }],
          currentUser: "reviewer",
          lastUpdated: pullRequest.fetchedAt,
          pullRequests: [pullRequest],
          sandboxes: [],
          status: "idle"
        })
      }\n\n`,
      contentType: "text/event-stream",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/diff*", async (route) => {
    await route.fulfill({
      body: JSON.stringify({
        pullRequestId: "42",
        revisionId: "revision-1",
        baseCommit: "a".repeat(40),
        headCommit: "b".repeat(40),
        files: ["one", "two"].map((name, index) => ({
          index,
          status: "modified",
          path: `src/${name}.ts`,
          previousPath: null,
          beforeMode: "100644",
          afterMode: "100644"
        }))
      }),
      contentType: "application/json",
      status: 200
    })
  })
  await page.route("**/api/prs/*/42/diff/*?*", async (route) => {
    const fileIndex = Number(new URL(route.request().url()).pathname.split("/").at(-1))
    contentRequests.set(fileIndex, (contentRequests.get(fileIndex) ?? 0) + 1)
    await route.fulfill({
      body: JSON.stringify({
        fileIndex,
        revisionId: "revision-1",
        state: "text",
        before: `export const value = ${fileIndex}\n`,
        after: `export const value = ${fileIndex + 1}\n`
      }),
      contentType: "application/json",
      status: 200
    })
  })

  await page.goto("/accounts/111111111111/prs/42")
  await expect(page.getByText("export const value = 1")).toBeVisible()
  await page.getByRole("button", { name: "Stacked" }).click()
  await expect(page.getByText("export const value = 1")).toBeVisible()
  expect(contentRequests.get(0)).toBe(1)

  await page.getByRole("button", { name: /src\/two\.ts, modified, Ready/ }).click()
  await expect(page.getByText("export const value = 2")).toBeVisible()
  expect(contentRequests.get(1)).toBe(1)
  await page.clock.fastForward(11_000)
  await page.getByRole("button", { name: /src\/one\.ts, modified, Ready/ }).click()
  await expect.poll(() => contentRequests.get(0)).toBe(2)
})
