import { FleetValidationError, type HostConfiguration } from "@knpkv/herdr-fleet"
import {
  finishedNotShown,
  goalsNotShown,
  WorkGoalCheckpoint,
  WorkGoalId,
  WorkPullRequestAttach,
  WorkSnapshots,
  WorkSnapshotsNewerVersion,
  workSnapshotsVersion,
  workSnapshotWindows
} from "@knpkv/herdr-work/model"
import { Effect, Schema } from "effect"

export const workSnapshotPath = "/v1/work"
export const workPullRequestAttachPath = "/v1/work/attach-pr"
export const workCheckpointPath = "/v1/work/checkpoints"
export const workAdmissionPreflightPath = "/v1/work/admission-preflight"
export const workRecoveryPreflightPath = "/v1/work/recovery-preflight"

export const workRecoveryContextPath = "/v1/work/recovery-context"

export const workCheckpointFromJson = Effect.fn("Fleetctl.workCheckpointFromJson")(function*(text: string) {
  const input = yield* Effect.try({
    try: () => JSON.parse(text),
    catch: (cause) =>
      new FleetValidationError({
        detail: `invalid work checkpoint JSON: ${String(cause)}`
      })
  })
  return yield* Schema.decodeUnknownEffect(WorkGoalCheckpoint, {
    onExcessProperty: "error"
  })(input).pipe(
    Effect.mapError(
      (cause) =>
        new FleetValidationError({
          detail: `invalid work checkpoint: ${String(cause)}`
        })
    )
  )
})

export const workPullRequestAttachFromJson = Effect.fn("Fleetctl.workPullRequestAttachFromJson")(
  (text: string) =>
    Schema.decodeEffect(Schema.fromJsonString(WorkPullRequestAttach), {
      onExcessProperty: "error"
    })(text).pipe(
      Effect.mapError((cause) =>
        new FleetValidationError({ detail: `invalid pull request attachment: ${String(cause)}` })
      )
    )
)

export const workPullRequestAttachUrl = Effect.fn("Fleetctl.workPullRequestAttachUrl")(function*(
  config: HostConfiguration,
  target: string
) {
  const base = yield* workLocalBaseUrl(config, target)
  return new URL(workPullRequestAttachPath, base).href
})

/**
 * Decodes a Work snapshot read from a hub, which may run a newer version. Keys this version doesn't know
 * are dropped, never passed on, so a newer hub's additions can't fail the read and only the known shape
 * is returned. Checkpoints sent to a hub stay strict (`workCheckpointFromJson`).
 */
export const workSnapshotFromJson = Effect.fn("Fleetctl.workSnapshotFromJson")(function*(text: string) {
  const input = yield* Effect.try({
    try: () => JSON.parse(text),
    catch: (cause) =>
      new FleetValidationError({
        detail: `invalid work snapshot JSON: ${String(cause)}`
      })
  })
  return yield* Schema.decodeUnknownEffect(WorkSnapshots)(input).pipe(
    Effect.mapError((cause) => {
      // A newer format that no longer decodes is named as such: the fix is an upgrade, not a broken hub.
      const newer = Schema.decodeUnknownOption(WorkSnapshotsNewerVersion)(input)
      return new FleetValidationError({
        detail: newer._tag === "Some"
          ? `the hub sends Work snapshot version ${String(newer.value.version)}; this fleetctl reads version ` +
            `${String(workSnapshotsVersion)}: upgrade fleetctl with the hub`
          : `invalid work snapshot: ${String(cause)}`
      })
    })
  )
})

/**
 * The lines `fleetctl work snapshot` adds on stderr for each window that left goals out (finished a day ago, or
 * cut from a large board): stdout stays the snapshot alone, and no goal leaves the view silently.
 */
export const workSnapshotNotes = (snapshot: WorkSnapshots): ReadonlyArray<string> =>
  workSnapshotWindows.flatMap((window) => {
    const { finishedOmitted, goalsOmitted } = snapshot[window]
    return [
      ...(finishedOmitted === undefined ? [] : [`${window}: ${finishedNotShown(finishedOmitted)}`]),
      ...(goalsOmitted === undefined ? [] : [`${window}: ${goalsNotShown(goalsOmitted)}`])
    ]
  })

const workLocalBaseUrl = Effect.fn("Fleetctl.workLocalBaseUrl")(function*(
  config: HostConfiguration,
  target: string
) {
  const known = config.machines.find(({ host }) => host.toLowerCase() === target.toLowerCase())
  if (known === undefined) {
    return yield* new FleetValidationError({ detail: `unknown host: ${target}` })
  }
  if (config.crossHost) {
    if (known.host.toLowerCase() !== config.approvalHub.host.toLowerCase()) {
      return yield* new FleetValidationError({
        detail: "work commands can only target the canonical approval hub"
      })
    }
    return config.approvalHub.url
  }
  if (known.host.toLowerCase() !== config.host.toLowerCase()) {
    return yield* new FleetValidationError({
      detail: "work commands can only target the local host"
    })
  }
  const workBindAddress = config.workBindAddress ?? "127.0.0.1"
  return `http://${workBindAddress}:${config.port}`
})

export const workDefaultTarget = (config: HostConfiguration): HostConfiguration["host"] =>
  config.crossHost ? config.approvalHub.host : config.host

export const workSnapshotTarget = (
  config: HostConfiguration,
  target: string | undefined
): HostConfiguration["host"] => target ?? workDefaultTarget(config)

export const workCheckpointUrl = Effect.fn("Fleetctl.workCheckpointUrl")(function*(
  config: HostConfiguration,
  target: string
) {
  const base = yield* workLocalBaseUrl(config, target)
  return new URL(workCheckpointPath, base).href
})

export const workSnapshotUrl = Effect.fn("Fleetctl.workSnapshotUrl")(function*(
  config: HostConfiguration,
  target: string
) {
  const base = yield* workLocalBaseUrl(config, target)
  return new URL(workSnapshotPath, base).href
})

const workPreflightBaseUrl = Effect.fn("Fleetctl.workPreflightBaseUrl")(function*(
  config: HostConfiguration,
  target: string
) {
  const workBase = yield* workLocalBaseUrl(config, target)
  return config.crossHost ? workBase : `http://127.0.0.1:${config.localPort}`
})

export const workRecoveryContextUrl = Effect.fn("Fleetctl.workRecoveryContextUrl")(function*(
  config: HostConfiguration,
  target: string,
  goalId: string
) {
  const id = yield* Schema.decodeUnknownEffect(WorkGoalId)(goalId).pipe(
    Effect.mapError(() => new FleetValidationError({ detail: "invalid Work goal ID" }))
  )
  const base = yield* workPreflightBaseUrl(config, target)
  const url = new URL(workRecoveryContextPath, base)
  url.searchParams.set("goalId", id)
  return url.href
})

export const workAdmissionPreflightUrl = Effect.fn("Fleetctl.workAdmissionPreflightUrl")(function*(
  config: HostConfiguration,
  target: string
) {
  const base = yield* workPreflightBaseUrl(config, target)
  return new URL(workAdmissionPreflightPath, base).href
})

export const workRecoveryPreflightUrl = Effect.fn("Fleetctl.workRecoveryPreflightUrl")(function*(
  config: HostConfiguration,
  target: string
) {
  const base = yield* workPreflightBaseUrl(config, target)
  return new URL(workRecoveryPreflightPath, base).href
})
