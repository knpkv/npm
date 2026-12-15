/**
 * `@knpkv/agent-usage/limits` — the limits part of agent-usage, safe to bundle for a browser: the
 * snapshot schemas, what `agent-usage limits` prints ({@link LimitsNow}), the model that turns the
 * latest snapshots into windows and tone words, and the "Limits now" cards. Pair it with
 * `@knpkv/agent-usage/limits.css` and Rly's stylesheet. Nothing here reads a file, a clock or the
 * network; the caller passes `now`.
 *
 * @module
 */
export {
  Agent,
  Balance,
  BalanceReading,
  failureCovers,
  isWholeAgentFailure,
  LimitReading,
  LimitSnapshot,
  UnknownReason
} from "../core/Model.js"
export { LimitsNow } from "../shared/contracts.js"
export { LimitsSummary } from "./LimitsSummary.js"
export {
  type AgentLimits,
  agentName,
  describeProjection,
  type LimitTone,
  limitTone,
  NEAR_PERCENT,
  type ProjectionText,
  relativeReset,
  STALE_AFTER_MILLIS,
  summarizeLimits,
  windowName,
  type WindowSummary
} from "./model.js"
export { type Projection, type ProjectionGap, projectionMaxAge, projectWindow } from "./projection.js"
