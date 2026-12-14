import { describe, expect, it } from "@effect/vitest"
import { SandboxStatus } from "@knpkv/codecommit-core/Domain.js"
import { isSandboxProvisioning, sandboxStatusLabel, sandboxStatusTone } from "../src/client/sandbox-status.js"

describe("sandbox status presentation", () => {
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

  // A status from a newer server than this client reads as neutral rather than failing the page.
  it("reads an unknown status as neutral and not provisioning", () => {
    expect(sandboxStatusTone("not-a-status")).toBe("neutral")
    expect(isSandboxProvisioning("not-a-status")).toBe(false)
    // An inherited object key is not a status either.
    expect(sandboxStatusTone("toString")).toBe("neutral")
  })

  // Only the steps before the container runs count as provisioning; stopping is not.
  it("counts creating, cloning and starting as provisioning", () => {
    expect(SandboxStatus.literals.filter(isSandboxProvisioning)).toEqual(["creating", "cloning", "starting"])
  })

  it("capitalizes the label and names an empty status", () => {
    expect(sandboxStatusLabel("running")).toBe("Running")
    expect(sandboxStatusLabel("")).toBe("Unknown")
  })
})
