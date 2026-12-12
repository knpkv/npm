import assert from "node:assert/strict"
import test, { after } from "node:test"
import { fileURLToPath, URL } from "node:url"

import { NodeServices } from "@effect/platform-node"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as ManagedRuntime from "effect/ManagedRuntime"
import { parseDocument } from "yaml"

const runtime = ManagedRuntime.make(NodeServices.layer)
after(() => runtime.dispose())
const workflowText = await runtime.runPromise(
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    return yield* fileSystem.readFileString(fileURLToPath(new URL("../.github/workflows/release.yml", import.meta.url)))
  })
)
const workflow = parseDocument(workflowText).toJS()
const { jobs } = workflow
const steps = jobs.release.steps
const stepIndex = (name, jobSteps = steps) => jobSteps.findIndex((step) => step.name === name)
const changesetsAction = (step) => String(step.uses).startsWith("changesets/action@")

const released = "steps.released.outputs.outstanding == 'true'"
const willPublish =
  "steps.released.outputs.outstanding == 'true' || (steps.released.outputs.pending != 'true' && steps.released.outputs.propagating != 'true')"
const expectedAppTokenInputs = {
  "app-id": "${{ vars.RELEASE_APP_ID }}",
  "private-key": "${{ secrets.RELEASE_APP_PRIVATE_KEY }}",
  owner: "knpkv",
  repositories: "npm",
  "permission-contents": "write",
  "permission-pull-requests": "write"
}

test("ready versions publish before pending changesets are versioned and exported", () => {
  const prepare = stepIndex("Prepare versions ready to publish")
  const publish = stepIndex("Publish the released versions")
  const restore = stepIndex("Restore pending changesets")
  const version = stepIndex("Version pending changesets")
  const upload = stepIndex("Upload release patch")
  assert.ok(prepare >= 0 && prepare < publish && publish < restore && restore < version && version < upload)
  assert.deepEqual(
    steps.filter(changesetsAction).map((step) => step.name),
    [steps[publish].name]
  )
  assert.equal(steps[prepare].if, undefined)
  assert.equal(steps[prepare].id, "released")
  assert.equal(steps[prepare].run, "node scripts/check-version-bumps.mjs --prepare-release")

  // Publishing runs with GITHUB_TOKEN (contents: write + id-token: write), never the App key.
  assert.equal(steps[publish].if, willPublish)
  assert.equal(steps[publish].with["github-token"], "${{ github.token }}")
  assert.equal(steps[publish].with["version-script"], undefined)
  assert.equal(steps[publish].with["publish-script"], "pnpm changeset:publish")
  assert.equal(steps[publish]["continue-on-error"], undefined)
  assert.equal(steps[restore].if, released)
  assert.equal(steps[restore].run, "git checkout HEAD -- .changeset")

  // Pending changesets are versioned with GITHUB_TOKEN for changelog-github GraphQL reads and exported as a patch.
  assert.equal(steps[version].id, "version")
  assert.equal(steps[version].if, "steps.released.outputs.pending == 'true'")
  assert.equal(steps[version].env.GITHUB_TOKEN, "${{ github.token }}")
  assert.match(steps[version].run, /pnpm changeset:version/u)
  assert.match(steps[version].run, /node scripts\/check-version-bumps\.mjs --format-release-pr-body/u)
  assert.match(steps[version].run, /git diff --cached --binary > "\$RUNNER_TEMP\/release-pr\/release\.patch"/u)
  // A file outside the patch's paths fails the step rather than being dropped from the PR.
  assert.match(
    steps[version].run,
    /before=\$\(git status --porcelain --untracked-files=all \| grep -v '\^\[MADRC\] ' \|\| true\)/u
  )
  assert.match(steps[version].run, /if \[ "\$left" != "\$before" \]; then/u)
  assert.equal(steps[upload].if, "steps.version.outputs.versioned == 'true'")
  assert.equal(jobs.release.outputs.versioned, "${{ steps.version.outputs.versioned }}")
})

// The release GitHub App private key stays out of the job that installs, builds, tests, or publishes
// workspace code. A preflight job validates App credentials before `release` runs, and `open-release-pr`
// applies the exported patch and opens/updates the Version Packages PR with the App installation token.
test("release App credentials are verified up front and isolated from workspace code", () => {
  assert.doesNotMatch(workflowText, /TOKEN_GITHUB/u)

  const preflight = jobs["verify-release-app"]
  assert.ok(preflight !== undefined)
  assert.equal(preflight.if, "github.repository_owner == 'knpkv'")
  assert.deepEqual(preflight.permissions, {})
  assert.equal(preflight.steps.length, 1)
  assert.match(preflight.steps[0].uses, /^actions\/create-github-app-token@[0-9a-f]{40}$/u)
  assert.deepEqual(preflight.steps[0].with, expectedAppTokenInputs)

  assert.equal(jobs.release.needs, "verify-release-app")
  assert.deepEqual(jobs.release.permissions, {
    contents: "write",
    "id-token": "write",
    "pull-requests": "read"
  })
  assert.doesNotMatch(JSON.stringify(jobs.release), /RELEASE_APP_PRIVATE_KEY|create-github-app-token/u)

  const openPr = jobs["open-release-pr"]
  assert.ok(openPr !== undefined)
  assert.equal(openPr.needs, "release")
  assert.equal(openPr.if, "needs.release.outputs.versioned == 'true' && github.repository_owner == 'knpkv'")
  assert.deepEqual(openPr.permissions, { contents: "read" })
  const apply = stepIndex("Apply release patch", openPr.steps)
  const mint = stepIndex("Create release App token", openPr.steps)
  const createPr = stepIndex("Create or update Version Packages pull request", openPr.steps)
  assert.ok(apply >= 0 && apply < mint && mint < createPr)
  assert.equal(openPr.steps[apply].run, 'git apply "$RUNNER_TEMP/release-pr/release.patch"')
  assert.match(openPr.steps[mint].uses, /^actions\/create-github-app-token@[0-9a-f]{40}$/u)
  assert.deepEqual(openPr.steps[mint].with, expectedAppTokenInputs)
  assert.match(openPr.steps[createPr].uses, /^peter-evans\/create-pull-request@[0-9a-f]{40}$/u)
  assert.equal(openPr.steps[createPr].with.token, "${{ steps.app-token.outputs.token }}")
  assert.equal(openPr.steps[createPr].with.branch, "changeset-release/main")
  assert.equal(openPr.steps[createPr].with.title, "Version Packages")
  assert.equal(openPr.steps[createPr].with["body-path"], "${{ runner.temp }}/release-pr/body.md")
  assert.equal(openPr.steps[createPr].with.labels, "release")
})

// herdr-hub 0.45.0 shipped against an alchemy-console that npm served without `./host`: every workspace check
// passed because the workspace links its own copy. Before publishing, the release runs each app from the tarballs
// it is about to publish with npm's copies of everything already published, which is what users then install.
test("the release runs each app against npm's published dependencies before it can publish", () => {
  const gate = stepIndex("Run each app as npm will serve it")
  const prepare = stepIndex("Prepare versions ready to publish")
  assert.ok(gate > prepare, "after the step that decides what publishes")
  for (const step of steps.filter(changesetsAction)) assert.ok(gate < steps.indexOf(step), step.name)

  // Exactly when a publish follows: the publish-first path, or the usual step with nothing pending to version.
  assert.equal(steps[gate].if, willPublish)
  assert.match(steps[gate].run, /pnpm build/u)
  assert.match(steps[gate].run, /pnpm -r --filter "\.\/packages\/\*" pack --pack-destination "\$RUNNER_TEMP\/packs"/u)
  assert.match(
    steps[gate].run,
    /node scripts\/test-npx-smoke\.mjs --tarballs "\$RUNNER_TEMP\/packs" --registry-for-published --install-through sfw/u
  )
  // It runs workspace code, so it gets no credentials.
  assert.doesNotMatch(JSON.stringify(steps[gate]), /secrets\./u)
})

// The release job holds `id-token: write`, so its steps see the OIDC request variables. The gate step's npm install
// runs third-party lifecycle scripts and starts every app; they stay unable to mint a token only because the smoke
// script starts each child with a stated environment of PATH and HOME and nothing inherited.
test("the release gate's children never inherit the job environment", async () => {
  const source = await runtime.runPromise(
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      return yield* fileSystem.readFileString(fileURLToPath(new URL("./test-npx-smoke.mjs", import.meta.url)))
    })
  )
  const spawns = source.split("ChildProcess.make(").slice(1)
  assert.ok(spawns.length >= 3, "the install, the npm view lookups and each app")
  for (const spawn of spawns) assert.match(spawn.slice(0, 400), /extendEnv: false/u)
  assert.doesNotMatch(source, /extendEnv: true/u)
})

// Build, pack, a cold install of seven apps through the firewall, up to seven ready waits, then publish and version.
test("the release job has room for the gate and the publish", () => {
  assert.ok(jobs.release["timeout-minutes"] >= 45)
})
