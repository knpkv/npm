import { describe, expect, expectTypeOf, it } from "@effect/vitest"
import {
  SandboxActiveStatus,
  SandboxProvisioningStatus,
  SandboxStatus,
  SandboxTerminalStatus
} from "@knpkv/codecommit-core/Domain.js"
import type { SandboxItem } from "../src/client/atoms/app.js"
import {
  isSandboxActive,
  isSandboxProvisioning,
  isSandboxTerminal,
  sandboxStatusLabel,
  sandboxStatusTone
} from "../src/client/sandbox-status.js"
import type { SandboxResponse } from "../src/server/Api.js"

describe("sandbox status presentation", () => {
  // The browser's sandbox is exactly what the stream decodes, so no field can drift from the wire schema.
  it("types the browser's sandbox as the decoded sandbox response", () => {
    expectTypeOf<SandboxItem>().toEqualTypeOf<typeof SandboxResponse.Type>()
    expectTypeOf<SandboxItem["status"]>().toEqualTypeOf<SandboxStatus>()
  })

  // The helpers take core's status, so a plain string cannot reach the tone table.
  it("takes core's sandbox status, not any string", () => {
    expectTypeOf(sandboxStatusTone).parameter(0).toEqualTypeOf<SandboxStatus>()
    expectTypeOf(isSandboxProvisioning).parameter(0).toEqualTypeOf<SandboxStatus>()
    expectTypeOf(sandboxStatusLabel).parameter(0).toEqualTypeOf<SandboxStatus>()
  })

  // Every status core can report has a deliberate tone; the list and detail views read the same one.
  it("gives each core status its tone", () => {
    const tones = Object.fromEntries(SandboxStatus.literals.map((status) => [status, sandboxStatusTone(status)]))
    // Strict: a status with no tone would show up as an undefined entry.
    expect(tones).toStrictEqual({
      creating: "progress",
      cloning: "progress",
      starting: "progress",
      running: "positive",
      stopping: "progress",
      stopped: "neutral",
      error: "critical"
    })
  })

  // Only the steps before the container runs count as provisioning; stopping is not.
  it("counts creating, cloning and starting as provisioning", () => {
    expect(SandboxStatus.literals.filter(isSandboxProvisioning)).toEqual(["creating", "cloning", "starting"])
  })

  // The browser reads core's status groups rather than its own copies, so a status core adds to a group
  // changes what the sandbox views offer (stop, delete, restart, reuse) with it.
  it.each<[string, (status: SandboxStatus) => boolean, ReadonlyArray<SandboxStatus>]>([
    ["provisioning", isSandboxProvisioning, SandboxProvisioningStatus.literals],
    ["active", isSandboxActive, SandboxActiveStatus.literals],
    ["terminal", isSandboxTerminal, SandboxTerminalStatus.literals]
  ])("treats a status as %s exactly when core's group holds it", (_, holds, group) => {
    expect(SandboxStatus.literals.filter(holds)).toStrictEqual([...group])
  })

  it("capitalizes the label", () => {
    expect(SandboxStatus.literals.map(sandboxStatusLabel)).toEqual([
      "Creating",
      "Cloning",
      "Starting",
      "Running",
      "Stopping",
      "Stopped",
      "Error"
    ])
  })
})
