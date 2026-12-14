import { describe, expect, it } from "@effect/vitest"
import { SandboxActiveStatus, SandboxProvisioningStatus, SandboxStatus, SandboxTerminalStatus } from "../src/Domain.js"

describe("sandbox status groups", () => {
  // SandboxStatus is built from its groups; this pins the statuses, their order and each group's members.
  it("lists every status once, in lifecycle order, with its group", () => {
    expect(SandboxStatus.literals).toStrictEqual([
      "creating",
      "cloning",
      "starting",
      "running",
      "stopping",
      "stopped",
      "error"
    ])
    expect(SandboxProvisioningStatus.literals).toStrictEqual(["creating", "cloning", "starting"])
    expect(SandboxActiveStatus.literals).toStrictEqual(["creating", "cloning", "starting", "running"])
    expect(SandboxTerminalStatus.literals).toStrictEqual(["stopped", "error"])
  })
})
