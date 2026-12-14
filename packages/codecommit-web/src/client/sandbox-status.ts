/**
 * How a sandbox's lifecycle status reads in the browser: its tone, its label, and whether it is still
 * being prepared. The sandbox list and the single-sandbox view share it.
 *
 * @module
 */
import { SandboxStatus } from "@knpkv/codecommit-core/Domain.js"
import type { RlyStateTone } from "@knpkv/rly/primitives"
import { Schema } from "effect"

// Keyed by core's status list, so a new status cannot ship without a tone.
const tones = {
  creating: "progress",
  cloning: "progress",
  starting: "progress",
  running: "positive",
  stopping: "progress",
  stopped: "neutral",
  error: "critical"
} satisfies Record<SandboxStatus, RlyStateTone>

const provisioning: ReadonlySet<SandboxStatus> = new Set<SandboxStatus>(["creating", "cloning", "starting"])

const isSandboxStatus = Schema.is(SandboxStatus)

/** The status tone; a status this build does not know reads as neutral. */
export const sandboxStatusTone = (status: string): RlyStateTone => isSandboxStatus(status) ? tones[status] : "neutral"

/** True while the sandbox is being created, cloned or started. */
export const isSandboxProvisioning = (status: string): boolean => isSandboxStatus(status) && provisioning.has(status)

/** The status with its first letter capitalized, or "Unknown" when empty. */
export const sandboxStatusLabel = (status: string): string =>
  status.length === 0 ? "Unknown" : `${status.slice(0, 1).toUpperCase()}${status.slice(1)}`
