/**
 * One decision-queue row.
 *
 * The complete row remains one keyboard-focusable link while state, review
 * ownership, health, repository, revision, author, and activity facts stay
 * visible without relying on color alone.
 *
 * @module
 */
import type { PullRequest } from "@knpkv/codecommit-core/Domain.js"
import {
  calculateHealthScore,
  getScoreTier,
  type HealthScore,
  healthUnknownReason
} from "@knpkv/codecommit-core/HealthScore.js"
import { ServiceMark } from "@knpkv/rly/patterns"
import { StateLabel, Text } from "@knpkv/rly/primitives"
import { Option } from "effect"
import { ArrowRightIcon, MessageSquareIcon } from "lucide-react"
import { useId, useMemo } from "react"
import { Link } from "react-router"
import {
  pullRequestRowDecision,
  pullRequestRowStatus,
  pullRequestRowTimeLabel,
  pullRequestRowTimestamp
} from "./pr-row-presentation.js"
import styles from "./review-queue.module.css"
import { type Caller, needsYourReview } from "./workbench-queue.js"

export interface PRRowProps {
  readonly pr: PullRequest
  readonly to: string
  readonly showUpdated?: boolean
  readonly caller: Caller
  /**
   * Defaults to the current clock. Labels read it on each render; health samples it
   * only when the PR object changes. Supplying a clock adds no ticking timer.
   */
  readonly now?: Date
}

const scoreClassName = (tier: ReturnType<typeof getScoreTier>): string => {
  switch (tier) {
    case "green":
      return styles.scorePositive ?? ""
    case "yellow":
      return styles.scoreCaution ?? ""
    case "red":
      return styles.scoreCritical ?? ""
  }
}

export function PRRow({ caller, now, pr, showUpdated, to }: PRRowProps) {
  const reviewRequested = needsYourReview(pr, caller)
  const score: HealthScore | undefined = useMemo(
    () => Option.getOrUndefined(calculateHealthScore(pr, now ?? new Date())),
    [pr]
  )
  const status = pullRequestRowStatus(pr)
  const decision = pullRequestRowDecision(pr)
  const description = pr.description?.split("\n").slice(0, 2).join(" ")
  const reasonId = useId()

  return (
    // An unknown approval's reason is the row's description, so a screen reader hears why after the title.
    <Link aria-describedby={status.reason === undefined ? undefined : reasonId} className={styles.prRow} to={to}>
      <div className={styles.prMain}>
        <div className={styles.prKicker}>
          <ServiceMark service="codecommit" size="compact" />
          <Text className={styles.prNumber} tone="inherit" variant="code">
            PR #{pr.id}
          </Text>
          <StateLabel label={status.label} size="compact" title={status.reason} tone={status.tone} />
          {status.reason === undefined ? null : (
            // Hidden: it describes the link without also joining the link's name.
            <span hidden id={reasonId}>
              {status.reason}
            </span>
          )}
          {reviewRequested ? <StateLabel label="Needs your review" size="compact" tone="caution" /> : null}
        </div>
        <Text as="h3" className={styles.prTitle} variant="card-title">
          {pr.title}
        </Text>
        {description ? (
          <Text className={styles.prDescription} tone="secondary" variant="meta">
            {description}
          </Text>
        ) : null}
        <div className={styles.prByline}>
          <Text tone="secondary" variant="meta">
            {pr.author},
          </Text>
          <Text
            as="time"
            dateTime={pullRequestRowTimestamp(pr, showUpdated === true).toISOString()}
            tone="tertiary"
            variant="meta"
          >
            {pullRequestRowTimeLabel(pr, showUpdated === true, now ?? new Date())}
          </Text>
          {pr.commentCount !== undefined && pr.commentCount > 0 ? (
            <span aria-label={`${pr.commentCount} comments`} className={styles.commentCount}>
              <MessageSquareIcon aria-hidden="true" />
              {pr.commentCount}
            </span>
          ) : null}
        </div>
      </div>

      <dl className={styles.prFacts}>
        <div className={styles.prFact}>
          <dt>Repository</dt>
          <dd>{pr.repositoryName}</dd>
        </div>
        <div className={styles.prFact}>
          <dt>Revision</dt>
          <dd title={`${pr.sourceBranch} into ${pr.destinationBranch}`}>
            {pr.sourceBranch} into {pr.destinationBranch}
          </dd>
        </div>
      </dl>

      <div className={styles.prDecision}>
        {score ? (
          <div className={styles.health}>
            <Text tone="tertiary" variant="meta">
              Health
            </Text>
            <span className={`${styles.healthScore ?? ""} ${scoreClassName(getScoreTier(score.total))}`}>
              {score.total.toFixed(1)}
            </span>
          </div>
        ) : (
          // Unknown: CodeCommit left out a date the score depends on.
          <div
            className={styles.health}
            title={`Not enough data to score: ${Option.getOrElse(healthUnknownReason(pr), () => "no dates")}.`}
          >
            <Text tone="tertiary" variant="meta">
              Health
            </Text>
            <span aria-label="unknown" className={styles.healthScore}>
              —
            </span>
          </div>
        )}
        <Text className={styles.approvalCount} tone="tertiary" variant="meta">
          {decision.summary}
        </Text>
        <span className={styles.openReview}>
          {decision.actionLabel}
          <ArrowRightIcon aria-hidden="true" />
        </span>
      </div>
    </Link>
  )
}
