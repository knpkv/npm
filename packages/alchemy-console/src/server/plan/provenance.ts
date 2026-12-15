/**
 * Four of the provenance questions `PlanReader` asks of a decoded receipt before it renders any row.
 * Each check is pure: `PlanReader` fetches the runs and jobs, these decide whether they vouch for the
 * receipt. The artifact, digest, publisher and private-run checks stay in `PlanReader`.
 */
import type { Job, Run } from "./github.js"
import { type InfraStack, type Receipt, stageFor } from "./receipt.js"

/** Reusable plan workflow the producing run must have called, pinned to main. */
const planWorkflowPaths: ReadonlyArray<string> = [
  "knpkv/infra/.github/workflows/_infra-plan.yml@main",
  "knpkv/infra/.github/workflows/_infra-plan.yml@refs/heads/main"
]

/**
 * The receipt names this publication: the publishing run, the main commit it published from, the
 * head the artifact is named for, and the stage that belongs to the stack.
 */
export const receiptMatchesPublication = (input: {
  readonly receipt: Receipt
  readonly publisher: Run
  readonly head: string
  readonly stack: InfraStack
}): boolean =>
  input.receipt.runId === input.publisher.id && input.receipt.base === input.publisher.head_sha &&
  input.receipt.head === input.head && input.receipt.native.stage === stageFor(input.stack)

/**
 * The producing run planned the receipt's pull request at its head against its base, called the
 * main plan workflow at that base, and succeeded. Which workflow and actor produced it is
 * `PlanReader`'s private-run check.
 */
export const producingRunVouchesFor = (run: Run, receipt: Receipt): boolean =>
  run.head_sha === receipt.head && run.status === "completed" && run.conclusion === "success" &&
  run.referenced_workflows?.some((workflow) =>
      planWorkflowPaths.includes(workflow.path) && workflow.ref === "refs/heads/main" &&
      workflow.sha === receipt.base
    ) === true &&
  run.pull_requests.some((pr) =>
    pr.number === receipt.pr && pr.head.sha === receipt.head && pr.base.sha === receipt.base
  )

/**
 * The stack's native job ran exactly once, on the run's current attempt, and succeeded, and its one
 * plan step started and succeeded. A rerun's stale job or a skipped step does not count.
 */
export const nativePlanSucceeded = (input: {
  readonly run: Run
  readonly jobs: ReadonlyArray<Job>
  readonly stack: InfraStack
}): boolean => {
  const nativeJobs = input.jobs.filter((job) => job.name === `${input.stack} / native`)
  const job = nativeJobs[0]
  if (nativeJobs.length !== 1 || job === undefined) return false
  const planSteps = job.steps.filter((step) => step.name === "Native read-only plan")
  const step = planSteps[0]
  return job.run_attempt === input.run.run_attempt && job.status === "completed" && job.conclusion === "success" &&
    planSteps.length === 1 && step !== undefined && step.status === "completed" && step.conclusion === "success" &&
    step.started_at !== undefined && step.started_at !== null
}

/**
 * The publishing run has the job the receipt names: the stack's publish job, on the publisher's
 * current attempt, and it succeeded.
 */
export const publicationJobRecorded = (input: {
  readonly receipt: Receipt
  readonly publisher: Run
  readonly jobs: ReadonlyArray<Job>
  readonly stack: InfraStack
}): boolean =>
  input.jobs.some((job) =>
    job.id === input.receipt.publisherJobId && job.name === `${input.stack} / publish` &&
    job.run_attempt === input.publisher.run_attempt && job.status === "completed" && job.conclusion === "success"
  )
