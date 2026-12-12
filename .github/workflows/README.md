# GitHub Workflows Documentation

This directory contains automated CI/CD workflows for the @knpkv npm monorepo.

## Workflows Overview

### Check (`check.yml`)

**Purpose**: Main CI workflow that runs quality checks on all code changes.

**Triggers**:

- Pull requests to `main` branch
- Pushes to `main` branch
- Manual workflow dispatch

**Jobs**:

#### Format

- Checks code formatting with Prettier
- Ensures consistent formatting across codebase
- **Command**: `pnpm format`
- **Timeout**: 10 minutes
- **Node Version**: 26.7.0

#### Lint static

- Builds workspace types with `pnpm check`, then runs the non-changeset lint checks
- **Command**: `pnpm lint:static`
- **Timeout**: 15 minutes
- **Node Version**: 26.7.0

#### Changeset coverage

- Builds workspace types with `pnpm check`, then validates release and public-callable coverage
- **Command**: `pnpm lint:changeset-coverage`
- **Timeout**: 10 minutes
- **Node Version**: 26.7.0

#### Lint

- Keeps the existing `Lint` check identity. It depends on both jobs above and runs even when either fails or is skipped.
- Succeeds only when both dependency results are `success`; failure, cancellation, skip, or a missing result fails closed.
- Local `pnpm lint` still runs both partitions, with all original checks.
- **Timeout**: 2 minutes

#### Audit

- Runs pnpm dependency vulnerability audit
- Fails the workflow when audited dependencies include advisories
- **Command**: `pnpm run audit`
- **Timeout**: 10 minutes
- **Node Version**: 26.7.0

#### Types

- Validates TypeScript compilation
- **Command**: `pnpm check`
- **Timeout**: 10 minutes
- **Node Version**: 26.7.0

#### Test

- Runs test suite
- Pins Bun 1.3.14 so the shipped CodeCommit runtime and Bun-hosted child-process
  boundary tests run instead of reporting a platform skip
- **Command**: `pnpm test`
- **Timeout**: 15 minutes
- **Node Version**: 26.7.0
- **Bun Version**: 1.3.14

#### Edge runtimes

- Runs on the Ubuntu 26.04 public-preview image as an explicit forward-compatibility canary
- Pins and verifies Node.js 26.7.0 and Bun 1.3.14
- Builds the CodeCommit package and its complete workspace dependency graph from a clean checkout
- Exercises the focused CodeCommit CLI and Node/Bun child-environment boundaries
- Uses Vite's native configuration loader now, ahead of its planned default
- **Commands**:
  - `pnpm --filter @knpkv/codecommit... build`
  - `pnpm exec vitest run --configLoader native packages/codecommit/test/bin.test.ts packages/codecommit-core/test/ChildEnv.test.ts`
- **Timeout**: 10 minutes
- **Node Version**: 26.7.0
- **Bun Version**: 1.3.14

#### Browser

- One matrix leg per package that declares a `test:browser` script (`Browser (<package>)`),
  each with a 15-minute timeout (25 for herdr-connect, and for herdr-hub, whose leg also builds Hub and
  runs its superapp suite) and `fail-fast: false`, so a slow suite cannot cancel the rest
- Each leg installs the Playwright-managed Chromium runtime and its system dependencies,
  builds the package's workspace dependencies, then runs that package's browser suite
- The Chromium runtime and its system packages' `.deb` files are cached per runner image and
  Playwright version (`playwright-chromium-<ImageOS>-<version>`): a slow apt mirror once took 9.5
  minutes for them and cancelled legs at the timeout. A miss saves right after the install
- The required `Browser` check is an aggregate job: it waits for every leg and passes only
  when the whole matrix succeeded (no skipped or cancelled leg counts as success).
  `scripts/check-browser-partition.test.mjs` keeps the matrix equal to the set of packages
  with a `test:browser` script, so a new suite cannot be left out
- A failed leg uploads its package's `test-results` (Playwright traces and screenshots) as
  `browser-test-results-<package>`, kept 5 days, so a flake can be read instead of rerun
- Serializes browser work to one worker through each package's configuration
- Audits Control Center routes for keyboard focus, serious/critical WCAG violations,
  320-pixel reflow, forced colors, and reduced motion
- Exercises second-machine pairing through the trusted HTTPS proxy fixture
- The control-center leg also runs the deterministic large-fixture contract benchmark and
  validates the browser-runtime cardinality, cleanup, and machine-qualified timing report
- Treats the GitHub-hosted runner's `local-ssd` declaration as a trusted CI
  configuration input rather than hardware attestation. The validator fails
  when that declaration is missing or renamed, so timing cannot silently become
  informational in CI.
- Does not automatically retry a timing failure. A timing-only failure is
  quarantined for one deliberate workflow rerun after confirming the declared
  Node, CPU, memory, platform, architecture, and storage class. A second timing
  failure on the eligible class is a release-gate failure; other failures are
  never retried as noise.
- **Commands** (per leg):
  - `pnpm --filter "@knpkv/<package>^..." --sort --if-present run build`
  - `pnpm --filter "@knpkv/<package>" run test:browser`
  - control-center leg: `pnpm --filter @knpkv/control-center benchmark:contracts` and `benchmark:validate-runtime`
- Locally, `pnpm test:browser` still runs every suite one after another
- **Timeout**: 15 minutes per leg (the aggregate check: 2 minutes)
- **Node Version**: 26.7.0

---

### Hub apps on macOS and Windows (`hub-apps-os.yml`)

**Purpose**: Runs the hub-app tests, the hub's app supervisor tests and the hub path tests on macOS and
Windows. The supervisor talks to apps over Unix sockets on macOS and named pipes on Windows; Check covers
Linux only.

**Triggers**:

- Pull requests to `main` and pushes to `main` that touch `packages/hub-app/**`,
  `packages/hub-app-fixture/**`, `packages/browser-pairing/**`, `packages/herdr-hub/src/apps/**`, `packages/herdr-hub/src/socket.ts`,
  the hub's supervisor, apps and fixture tests and its `vitest.config.ts`, `packages/herdr-fleet/src/paths.ts`, `sqlite*` or `test/paths.test.ts`, rly's `vite*.config.ts` and `scripts/build-assets.ts` (rly is in the fixture's build chain),
  `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `vitest.workspace-sources.ts`, `.github/actions/setup/**`
  or the workflow itself
- Manual workflow dispatch

**Jobs**:

#### Hub apps

- **Matrix**: `macos-latest`, `windows-latest`, `fail-fast: false`
- Builds `@knpkv/hub-app-fixture` and its workspace dependencies (the supervisor spawns the fixture's
  `dist`), then runs `@knpkv/hub-app`'s tests, `herdr-fleet`'s `test/paths.test.ts` and `herdr-hub`'s
  `test/supervisor.test.ts` and `test/apps.test.ts`
- **Timeout**: 30 minutes per leg
- **Node Version**: 26.7.0
- **Advisory**: not a required check. A paths-filtered workflow does not report on pull requests it skips.

---

### Snapshot (`snapshot.yml`)

**Purpose**: Creates snapshot releases for testing unreleased changes.

**Triggers**:

- Pushes to `main` branch
- Pull requests to `main` branch
- Manual workflow dispatch

**Condition**: Verification runs only when the repository owner is `knpkv`.
Publishing is impossible for pull-request events. It runs for ordinary pushes
to `main`, or for a repository-authorized manual dispatch against its explicitly
selected ref. Both jobs pin checkout to the event's exact `github.sha`.

**Jobs**:

#### Snapshot

- Builds all packages
- Runs for pull requests with a read-only `GITHUB_TOKEN` for checkout, without
  OIDC authority; checkout credentials are not persisted
- **Commands**:
  - `pnpm build` - Build all packages

#### Publish snapshot

- Runs only for pushes to `main` or a repository-authorized manual dispatch;
  pull-request events can never enter this job
- Checks out the dispatch or push event's exact `github.sha`, rebuilds, and
  alone receives `id-token: write`
- Creates snapshot releases using `pkg-pr-new`
- Publishes to the temporary registry for testing
- **Commands**:
  - `pnpm build` - Build all packages from trusted `main`
  - `sfw pnpm dlx pkg-pr-new@0.0.87 publish --pnpm --comment=off ./packages/*`
- **Timeout**: 10 minutes
- **Node Version**: 26.7.0

---

### Clockify API Spec Check (`clockify-api-update.yml`)

**Purpose**: Detect upstream Clockify OpenAPI changes and open a tested client-regeneration pull request.

**Triggers**:

- Daily at 07:00 UTC
- Manual workflow dispatch

**Pipeline**:

1. Regenerate from the current upstream document; operational failures fail the job.
2. Continue only when the raw spec differs from the repository; a regenerated-client-only diff (generator churn) exits without a pull request.
3. Build both `clockify-api-client` and its `jira-clockify` consumer.
4. Run both packages' test suites.
5. Add a minor changeset and create/update `chore/clockify-api-spec-update`.

The regeneration contract and local review commands are documented in
`packages/clockify-api-client/README.md`.

---

### Jira API Spec Check (`jira-api-update.yml`)

**Purpose**: Detect structural changes to Atlassian's Jira OpenAPI document and open a tested regeneration pull request.

**Pipeline**:

1. Regenerate from the complete upstream document; operational failures fail the job.
2. Continue only when the raw spec differs from the repository; a regenerated-client-only diff (generator churn) exits without a pull request.
3. Build and test `jira-api-client`, `jira-cli`, and `jira-clockify`.
4. Add release changesets and create/update `chore/jira-api-spec-update`.

The generator also normalizes bodyless error responses so non-success statuses
remain failures in the typed Effect error channel. Offline regeneration and the
patch policy are documented in `packages/jira-api-client/README.md`.

---

### Confluence API Spec Check (`confluence-api-update.yml`)

**Purpose**: Detect structural changes to both Confluence OpenAPI documents and open a tested regeneration pull request.

**Pipeline**:

1. Regenerate from both complete upstream documents; operational failures fail the job.
2. Continue only when a raw spec differs from the repository; a regenerated-client-only diff (generator churn) exits without a pull request.
3. Build and test `confluence-api-client` and `confluence-to-markdown`.
4. Add release changesets and create/update `chore/confluence-api-spec-update`.

The comparison deliberately does not trust `info.version`: Atlassian's
Confluence documents can change while continuing to report `1.0.0` and
`2.0.0`. See `packages/confluence-api-client/README.md` for offline
regeneration and patch-review instructions.

---

### Release (`release.yml`)

**Purpose**: Automated npm publishing workflow for releasing packages to npm registry.

**Triggers**:

- Pushes to `main` branch

**Condition**: Only runs if repository owner is 'knpkv'

**Security**: Uses minimal required permissions and repository owner restriction

**Jobs**:

#### Verify release App (`verify-release-app`)

- Preflight job with empty `GITHUB_TOKEN` permissions and no workspace code
- Mints a scoped `knpkv-release` GitHub App installation token (`contents: write`, `pull-requests: write`) before building, publishing, or versioning so a missing installation or invalid key fails immediately
- **Timeout**: 5 minutes

#### Release (`release`)

- Publishes ready packages to npm with OIDC provenance (`id-token: write`) and creates GitHub releases and tags using `GITHUB_TOKEN`
- Runs the npx smoke gate before publishing
- Versions pending changesets using `GITHUB_TOKEN` for read-only `changelog-github` GraphQL queries, formats the PR body, and uploads the version diff as a `release-pr` artifact
- Holds no GitHub App private key
- **Commands**:
  - `pnpm changeset:version` - Version packages based on changesets
  - `pnpm changeset:publish` - Build and publish packages to npm
- **Timeout**: 45 minutes

#### Open Release Pull Request (`open-release-pr`)

- Runs only when `release` produced a version diff
- Applies `release.patch` with plain `git apply`, mints a `knpkv-release` GitHub App installation token, and opens or updates the `changeset-release/main` Version Packages PR with the `release` label so CI runs on it and review bots skip it
- **Timeout**: 10 minutes
- **Required Variables and Secrets**:
  - `RELEASE_APP_ID` (repository variable) - GitHub App ID for `knpkv-release`
  - `RELEASE_APP_PRIVATE_KEY` (secret) - Private key for `knpkv-release` (used only in `verify-release-app` and `open-release-pr`, never alongside workspace code)
  - `TOKEN_NPM` (secret) - npm authentication token passed to the configured npm registry

**Release Process**:

1. Developer adds changeset files describing package changes
2. When changesets are ready, workflow creates a Version PR
3. Merging Version PR triggers package publishing
4. Packages are published to npm with GitHub releases

---

## Concurrency Control

All workflows use concurrency groups to cancel in-progress runs when new commits are pushed:

```yaml
concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true
```

This prevents resource waste and speeds up CI feedback. `check.yml` is the exception on main: it
sets `cancel-in-progress: ${{ github.event_name == 'pull_request' }}`, because main receives pushes faster
than a full run completes, and cancelling there left main with no completed check run. Main runs queue
instead; GitHub keeps one running and only the newest pending one.

---

### Control Center Live Integration (`control-center-live-integration.yml`)

**Purpose**: Prove the real Control Center owner API and production provider runtimes against
controlled read-only CodeCommit, CodePipeline, Jira, and Confluence fixtures.

The workflow runs weekly and by manual dispatch in the protected
`control-center-live-integration` environment. An unprivileged build job receives only
`contents: read`, installs and builds the exact revision, then publishes a one-day sealed runner
artifact with its SHA-256 checksum. The protected execution job downloads and verifies that runner,
contains no checkout, install, or build step, and alone receives `id-token: write`. Repository-wide
permissions remain empty. AWS credentials are temporary and come from
`aws-actions/configure-aws-credentials` using `CONTROL_CENTER_TEST_AWS_ROLE_ARN`. Long-lived AWS
access-key secrets are forbidden.

Stable provider locators are environment variables, while Jira and Confluence email/API-token pairs
are environment secrets. The only artifact is the pre-credential runner bundle; provider results,
logs, credentials, and runtime evidence are never uploaded. The test prints no raw provider payloads
and fails before allocating its scoped temporary server when configuration is incomplete. Local
invocation and the complete variable list are documented in `packages/control-center/README.md`.
The AWS role, CodeCommit repository, CodePipeline pipeline, and private artifact bucket are defined
in `infra/control-center-live-aws`. Its bootstrap publishes the four non-secret AWS environment
variables. The GitHub environment uses a custom deployment branch policy allowing only `main`, and
the AWS trust policy independently binds the OIDC subject to this exact repository and environment.

### Control Center Live AWS Probe (`control-center-live-aws-probe.yml`)

**Purpose**: Prove the GitHub OIDC trust and stable AWS fixtures independently of Atlassian
configuration.

This manual workflow first builds and uploads a one-day checksum-sealed Control Center runner in an
unprivileged `contents: read` job. The protected job contains no checkout, install, or build step;
it verifies the runner before assuming the same temporary read-only role. A bounded CLI probe
validates the role account, open CodeCommit pull request and exact diff, and successful CodePipeline
execution/action history. The sealed runner then invokes the production Control Center CodeCommit
and CodePipeline clients with profile `default` and independently proves both clients resolve the
expected account and fixtures. It emits only success markers, not account identifiers or raw
provider payloads.

## Dependency Install Protection

Dependency installs run through Socket Firewall in `.github/actions/setup`.
The setup action downloads one Socket Firewall binary per runner OS and
architecture (Linux x64/arm64, macOS x64/arm64, Windows x64), each pinned to the
release's sha256. A runner with no pinned binary fails the step.
The Socket action is pinned to an immutable commit SHA and kept current by
Dependabot. The setup action intentionally does not restore a pnpm dependency
cache, because Socket Firewall can only block package artifacts that are fetched
through the network.

Socket Firewall can crash mid-install and still exit 0, leaving a partial
`node_modules`. The install step therefore follows it with
`pnpm install --frozen-lockfile --offline`, which fails unless every locked
package is in place, and retries the firewall install up to three times before
failing the job. A firewall refusal fails every attempt. `scripts/check-setup-action.test.mjs`
runs the step's script against stand-in `sfw` and `pnpm` commands.

Socket for GitHub is configured by `socket.yml` at the repository root. The
Socket GitHub App still needs to be installed for the `knpkv` repository or
organization in GitHub, and its check should be added to branch protection once
it is reporting reliably.

## Customization Guide

### Disabling Specific Jobs

To disable a job, add a condition:

```yaml
jobs:
  job-name:
    if: false # Disables this job
    # ... rest of job config
```

### Adding New Checks

Add new jobs to `check.yml`:

```yaml
jobs:
  new-check:
    name: My Custom Check
    runs-on: ubuntu-latest
    permissions:
      contents: read
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v7
      - name: Install dependencies
        uses: ./.github/actions/setup
        with:
          node-version: 26.7.0
      - run: pnpm my-custom-command
```

## Node Version

- **Node.js**: 26.7.0

This can be updated in the workflow file as needed.

## Maintenance

- Review and update Node version periodically
- Monitor workflow execution times and adjust timeouts if needed
- Keep action versions up-to-date (`actions/checkout@v4`, etc.)
