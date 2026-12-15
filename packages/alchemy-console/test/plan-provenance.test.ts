import { describe, expect, it } from "@effect/vitest"
import type { Job, Run } from "../src/server/plan/github.js"
import {
  nativePlanSucceeded,
  producingRunVouchesFor,
  publicationJobRecorded,
  receiptMatchesPublication
} from "../src/server/plan/provenance.js"
import type { Receipt } from "../src/server/plan/receipt.js"
import { base, head, plannedPullRequest, planWorkflow, producer, publisher, receipt } from "./planFixture.js"

const other = "f".repeat(40)
const planStep: Job["steps"][number] = {
  name: "Native read-only plan",
  started_at: producer.run_started_at,
  status: "completed",
  conclusion: "success"
}
const nativeJob: Job = {
  id: 200,
  name: "site / native",
  run_attempt: 1,
  status: "completed",
  conclusion: "success",
  steps: [planStep]
}
const publishJob: Job = {
  id: 201,
  name: "site / publish",
  run_attempt: 1,
  status: "completed",
  conclusion: "success",
  steps: []
}

describe("receiptMatchesPublication", () => {
  it("accepts the receipt its publication names", () => {
    expect(receiptMatchesPublication({ receipt: receipt(), publisher, head, stack: "site" })).toBe(true)
  })

  const mismatches: ReadonlyArray<readonly [string, (r: Receipt) => Receipt, string, Run]> = [
    ["another publishing run", (r) => ({ ...r, runId: 999 }), head, publisher],
    ["another base", (r) => ({ ...r, base: other }), head, publisher],
    ["another head", (r) => r, other, publisher],
    ["another stage", (r) => ({ ...r, native: { ...r.native, stage: "org" } }), head, publisher],
    ["a publisher at another commit", (r) => r, head, { ...publisher, head_sha: other }]
  ]
  it.each(mismatches)("rejects %s", (_, mutate, artifactHead, run) => {
    expect(receiptMatchesPublication({ receipt: mutate(receipt()), publisher: run, head: artifactHead, stack: "site" }))
      .toBe(false)
  })
})

describe("producingRunVouchesFor", () => {
  it("accepts the successful plan run for the receipt's pull request", () => {
    expect(producingRunVouchesFor(producer, receipt())).toBe(true)
  })

  const workflow = planWorkflow
  const pullRequest = plannedPullRequest
  const { referenced_workflows: _, ...withoutWorkflows } = producer
  const mismatches: ReadonlyArray<readonly [string, Run]> = [
    ["a run at another head", { ...producer, head_sha: other }],
    ["a run still in progress", { ...producer, status: "in_progress" }],
    ["a failed run", { ...producer, conclusion: "failure" }],
    ["a run without the plan workflow", { ...producer, referenced_workflows: [] }],
    ["a run that reports no referenced workflows", withoutWorkflows],
    ["another plan workflow", { ...producer, referenced_workflows: [{ ...workflow, path: "other/plan.yml@main" }] }],
    ["the plan workflow off main", { ...producer, referenced_workflows: [{ ...workflow, ref: "refs/heads/feature" }] }],
    ["the plan workflow at another base", { ...producer, referenced_workflows: [{ ...workflow, sha: other }] }],
    ["a run for no pull request", { ...producer, pull_requests: [] }],
    ["another pull request", { ...producer, pull_requests: [{ ...pullRequest, number: 7 }] }],
    ["a pull request at another head", { ...producer, pull_requests: [{ ...pullRequest, head: { sha: other } }] }],
    ["a pull request on another base", { ...producer, pull_requests: [{ ...pullRequest, base: { sha: other } }] }]
  ]
  it.each(mismatches)("rejects %s", (_, run) => {
    expect(producingRunVouchesFor(run, receipt())).toBe(false)
  })

  it("accepts the plan workflow named by either main ref", () => {
    const shortRef = { ...workflow, path: "knpkv/infra/.github/workflows/_infra-plan.yml@main", sha: base }
    expect(producingRunVouchesFor({ ...producer, referenced_workflows: [shortRef] }, receipt())).toBe(true)
  })
})

describe("nativePlanSucceeded", () => {
  it("accepts one successful native job whose plan step started and succeeded", () => {
    expect(nativePlanSucceeded({ run: producer, jobs: [nativeJob, publishJob], stack: "site" })).toBe(true)
  })

  const mismatches: ReadonlyArray<readonly [string, ReadonlyArray<Job>]> = [
    ["no native job", [publishJob]],
    ["another stack's native job", [{ ...nativeJob, name: "aws-org / native" }]],
    ["two native jobs", [nativeJob, { ...nativeJob, id: 202 }]],
    ["a job from an earlier attempt", [{ ...nativeJob, run_attempt: 2 }]],
    ["a job still running", [{ ...nativeJob, status: "in_progress" }]],
    ["a failed job", [{ ...nativeJob, conclusion: "failure" }]],
    ["no plan step", [{ ...nativeJob, steps: [] }]],
    ["only a step with another name", [{ ...nativeJob, steps: [{ ...planStep, name: "Checkout" }] }]],
    ["two plan steps", [{ ...nativeJob, steps: [planStep, planStep] }]],
    ["a plan step still running", [{ ...nativeJob, steps: [{ ...planStep, status: "in_progress" }] }]],
    ["a skipped plan step", [{ ...nativeJob, steps: [{ ...planStep, conclusion: "skipped" }] }]],
    ["a plan step that never started", [{ ...nativeJob, steps: [{ ...planStep, started_at: null }] }]],
    ["a plan step without a start time", [{
      ...nativeJob,
      steps: [{ name: planStep.name, status: planStep.status, conclusion: planStep.conclusion }]
    }]]
  ]
  it.each(mismatches)("rejects %s", (_, jobs) => {
    expect(nativePlanSucceeded({ run: producer, jobs, stack: "site" })).toBe(false)
  })
})

describe("publicationJobRecorded", () => {
  it("accepts the publish job the receipt names", () => {
    expect(publicationJobRecorded({ receipt: receipt(), publisher, jobs: [publishJob], stack: "site" })).toBe(true)
  })

  const mismatches: ReadonlyArray<readonly [string, Job]> = [
    ["another job id", { ...publishJob, id: 999 }],
    ["another stack's publish job", { ...publishJob, name: "aws-org / publish" }],
    ["a job from an earlier attempt", { ...publishJob, run_attempt: 2 }],
    ["a job still running", { ...publishJob, status: "in_progress" }],
    ["a failed job", { ...publishJob, conclusion: "failure" }]
  ]
  it.each(mismatches)("rejects %s", (_, job) => {
    expect(publicationJobRecorded({ receipt: receipt(), publisher, jobs: [job], stack: "site" })).toBe(false)
  })

  it("finds the publish job among the run's other jobs, and rejects a run with no jobs", () => {
    expect(publicationJobRecorded({ receipt: receipt(), publisher, jobs: [nativeJob, publishJob], stack: "site" }))
      .toBe(true)
    expect(publicationJobRecorded({ receipt: receipt(), publisher, jobs: [], stack: "site" })).toBe(false)
  })
})
