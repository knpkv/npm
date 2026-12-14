/**
 * How a sandbox's lifecycle status reads in the browser: its tone, its label, and whether it is still
 * being prepared. The sandbox list and the single-sandbox view share it.
 *
 * @module
 */
import {
  SandboxActiveStatus,
  SandboxProvisioningStatus,
  type SandboxStatus,
  SandboxTerminalStatus
} from "@knpkv/codecommit-core/Domain.js"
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

/** The status tone. */
export const sandboxStatusTone = (status: SandboxStatus): RlyStateTone => tones[status]

/** True while the sandbox is being created, cloned or started. */
export const isSandboxProvisioning: (status: SandboxStatus) => boolean = Schema.is(SandboxProvisioningStatus)

/** True while the sandbox is provisioning or running: it can be stopped, and it still serves its pull request. */
export const isSandboxActive: (status: SandboxStatus) => boolean = Schema.is(SandboxActiveStatus)

/** True once the sandbox stopped or failed: it can be deleted, or restarted if it kept its container. */
export const isSandboxTerminal: (status: SandboxStatus) => boolean = Schema.is(SandboxTerminalStatus)

/** The status with its first letter capitalized. */
export const sandboxStatusLabel = (status: SandboxStatus): string =>
  `${status.slice(0, 1).toUpperCase()}${status.slice(1)}`
