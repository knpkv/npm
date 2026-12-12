import assert from "node:assert/strict"
import test, { after } from "node:test"
import { createServer } from "node:http"
import { fileURLToPath, URL } from "node:url"

import { NodeServices } from "@effect/platform-node"
import * as Config from "effect/Config"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as ManagedRuntime from "effect/ManagedRuntime"
import * as Path from "effect/Path"
import * as Stream from "effect/Stream"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

import {
  changelogHasVersion,
  changesetPackages,
  compareVersions,
  extractChangelogSection,
  formatReleasePrBody,
  isReleasePullRequest,
  planRelease,
  introducedHeadings,
  isChangesetFile,
  releaseBranch
} from "./check-version-bumps.mjs"

const manifest = (version, extra = {}) => ({ name: "@knpkv/demo", version, ...extra })
const at = (file, value) => ({ file, manifest: value })
const demo = (value) => at("packages/demo/package.json", value)

test("an existing package's version may not move, matched by name even when it moved directory", () => {
  assert.deepEqual(compareVersions([demo(manifest("1.0.0"))], [demo(manifest("1.1.0"))]).changes, [
    { file: "packages/demo/package.json", name: "@knpkv/demo", from: "1.0.0", to: "1.1.0" }
  ])
  const moved = compareVersions([demo(manifest("1.0.0"))], [at("packages/renamed/package.json", manifest("2.0.0"))])
  assert.deepEqual(moved, {
    added: [],
    changes: [{ file: "packages/renamed/package.json", name: "@knpkv/demo", from: "1.0.0", to: "2.0.0" }]
  })
})

test("going private in the same change still counts the bump; private on both sides and unchanged do not", () => {
  assert.equal(
    compareVersions([demo(manifest("1.0.0"))], [demo(manifest("2.0.0", { private: true }))]).changes.length,
    1
  )
  assert.deepEqual(
    compareVersions([demo(manifest("1.0.0", { private: true }))], [demo(manifest("2.0.0", { private: true }))]).changes,
    []
  )
  assert.deepEqual(compareVersions([demo(manifest("1.0.0"))], [demo(manifest("1.0.0"))]).changes, [])
})

test("a new publishable package is allowed and reported; a new private one is not reported", () => {
  assert.deepEqual(compareVersions([], [demo(manifest("0.1.0"))]), {
    added: [{ file: "packages/demo/package.json", name: "@knpkv/demo", version: "0.1.0" }],
    changes: []
  })
  assert.deepEqual(compareVersions([], [demo(manifest("0.1.0", { private: true }))]).added, [])
})

test("only this repository's own Version Packages branch is exempt", () => {
  const repository = "knpkv/npm"
  assert.equal(isReleasePullRequest({ headRef: releaseBranch, headRepository: repository, repository }), true)
  assert.equal(isReleasePullRequest({ headRef: releaseBranch, headRepository: "fork/npm", repository }), false)
  assert.equal(isReleasePullRequest({ headRef: "feat/x", headRepository: repository, repository }), false)
})

const at2 = (name, version, extra = {}) => ({
  file: `packages/${name}/package.json`,
  manifest: { name: `@knpkv/${name}`, version, ...extra }
})

test("a version npm lacks is ready when Version Packages produced it, whatever is pending", () => {
  const manifests = [
    at2("released", "1.1.0"), // Version Packages moved it; its own run was skipped or failed
    at2("current", "2.0.0"),
    at2("first", "0.1.0"), // a first release Version Packages made; a newer changeset may name it again
    at2("placeholder", "0.0.0"), // a new package whose changeset is still pending
    at2("internal", "9.9.9", { private: true })
  ]
  const published = new Map([
    ["@knpkv/released", new Set(["1.0.0"])],
    ["@knpkv/current", new Set(["2.0.0"])],
    ["@knpkv/first", undefined],
    ["@knpkv/placeholder", undefined]
  ])
  const versioned = new Set(["@knpkv/released", "@knpkv/current", "@knpkv/first"])
  const plan = planRelease(manifests, published, ({ manifest }) => versioned.has(manifest.name))
  assert.deepEqual(
    plan.ready.map(({ name, version }) => `${name}@${version}`),
    ["@knpkv/released@1.1.0", "@knpkv/first@0.1.0"]
  )
  assert.deepEqual(
    plan.unversioned.map(({ name }) => name),
    ["@knpkv/placeholder"]
  )
})

test("a changelog records a version only as its own heading", () => {
  const changelog = "# @knpkv/demo\n\n## 1.1.0\n\n### Minor Changes\n\n- mentions 2.0.0\n\n## 1.0.0\n"
  assert.equal(changelogHasVersion(changelog, "1.1.0"), true)
  assert.equal(changelogHasVersion(changelog, "1.0.0"), true)
  assert.equal(changelogHasVersion(changelog, "2.0.0"), false)
  assert.equal(changelogHasVersion("", "0.1.0"), false)
})

test("a heading for a package's current version may only appear through Version Packages", () => {
  const entry = (name, version, base, head) => ({ file: `packages/${name}/package.json`, name, version, base, head })
  const introduced = introducedHeadings([
    entry("copied-new", "0.0.0", "", "## 0.0.0\n"), // a new package with a copied changelog
    entry("added-later", "0.0.0", "# x\n", "# x\n\n## 0.0.0\n"), // an existing package gains the heading
    entry("went-public", "0.0.0", "", "## 0.0.0\n"), // was private (no base entry) and now public
    entry("history", "1.1.0", "## 1.1.0\n", "## 1.1.0\n"), // already there: unchanged history
    entry("none", "0.0.0", "", "")
  ])
  assert.deepEqual(
    introduced.map(({ name }) => name),
    ["copied-new", "added-later", "went-public"]
  )
})

test("pending changesets are read like @changesets/read: metadata files and dotfiles are not changesets", () => {
  assert.deepEqual(
    ["a.md", "README.md", "readme.md", "AGENTS.md", "CLAUDE.md", "GEMINI.md", ".hidden.md", "config.json"].filter(
      isChangesetFile
    ),
    ["a.md"]
  )
})

test("a changeset's packages come from its front matter, and a malformed one fails", async () => {
  const read = (text) => Effect.runPromise(Effect.result(changesetPackages(".changeset/a.md", text)))
  assert.deepEqual((await read('---\n"@knpkv/a": minor\n"@knpkv/b": patch\n---\n\nWhy.\n')).success, [
    "@knpkv/a",
    "@knpkv/b"
  ])
  assert.deepEqual((await read("---\n---\n\nEmpty.\n")).success, [])
  assert.equal((await read("no front matter")).failure?._tag, "VersionBumpError")
})

const runtime = ManagedRuntime.make(NodeServices.layer)
after(() => runtime.dispose())
const script = fileURLToPath(new URL("./check-version-bumps.mjs", import.meta.url))
const repositoryRoot = fileURLToPath(new URL("..", import.meta.url))

// Runs a command in `cwd` with only the given environment; git identity and PATH come from `env`.
const run = (command, args, cwd, env) =>
  Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const handle = yield* spawner.spawn(ChildProcess.make(command, args, { cwd, env, extendEnv: false }))
    const [output, exitCode] = yield* Effect.all(
      [Stream.mkString(Stream.decodeText(Stream.merge(handle.stdout, handle.stderr))), handle.exitCode],
      { concurrency: 2 }
    )
    return { exitCode, output }
  }).pipe(Effect.scoped)

test("the script fails a feature branch or a fork that bumps a version, and passes the release branch", async () => {
  const outcome = await runtime.runPromise(
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fileSystem.makeTempDirectoryScoped({ prefix: "version-bumps-" })
      // A scratch repository: none of the caller's GIT_* (a hook's GIT_DIR) may leak in.
      const env = {
        GIT_AUTHOR_NAME: "test",
        GIT_AUTHOR_EMAIL: "test@example.test",
        GIT_COMMITTER_NAME: "test",
        GIT_COMMITTER_EMAIL: "test@example.test",
        GIT_CONFIG_NOSYSTEM: "1",
        HOME: directory,
        NODE_PATH: path.join(repositoryRoot, "node_modules"),
        PATH: yield* Config.String("PATH")
      }
      const git = (...args) => run("git", args, directory, env)
      const write = (version) =>
        fileSystem.writeFileString(
          path.join(directory, "packages/demo/package.json"),
          JSON.stringify(manifest(version))
        )
      yield* git("init", "-q", "-b", "main")
      yield* fileSystem.makeDirectory(path.join(directory, "packages/demo"), { recursive: true })
      yield* write("1.0.0")
      yield* git("add", ".")
      yield* git("commit", "-q", "-m", "base")
      yield* git("update-ref", "refs/remotes/origin/main", "HEAD")
      yield* git("switch", "-q", "-c", "feat/x")
      yield* write("1.1.0")
      yield* git("commit", "-q", "-am", "bump")
      const check = (branch, headRepository) =>
        Effect.gen(function* () {
          const eventPath = path.join(directory, "event.json")
          yield* fileSystem.writeFileString(
            eventPath,
            JSON.stringify({ pull_request: { head: { repo: { full_name: headRepository } } } })
          )
          return yield* run("node", [script], directory, {
            ...env,
            GITHUB_BASE_REF: "main",
            GITHUB_EVENT_NAME: "pull_request",
            GITHUB_EVENT_PATH: eventPath,
            GITHUB_HEAD_REF: branch,
            GITHUB_REPOSITORY: "knpkv/npm"
          })
        })
      const feature = yield* check("feat/x", "knpkv/npm")
      const fork = yield* check(releaseBranch, "fork/npm")
      const release = yield* check(releaseBranch, "knpkv/npm")
      // A branch that keeps the version but adds its changelog heading.
      yield* git("switch", "-q", "-c", "feat/heading", "main")
      yield* fileSystem.writeFileString(
        path.join(directory, "packages/demo/CHANGELOG.md"),
        "# @knpkv/demo\n\n## 1.0.0\n"
      )
      yield* git("add", ".")
      yield* git("commit", "-q", "-m", "heading")
      const heading = yield* check("feat/heading", "knpkv/npm")
      // A private package already carrying its version heading goes public without moving its version.
      yield* git("switch", "-q", "main")
      yield* fileSystem.makeDirectory(path.join(directory, "packages/internal"), { recursive: true })
      yield* fileSystem.writeFileString(
        path.join(directory, "packages/internal/package.json"),
        JSON.stringify({ name: "@knpkv/internal", version: "0.0.0", private: true })
      )
      yield* fileSystem.writeFileString(path.join(directory, "packages/internal/CHANGELOG.md"), "## 0.0.0\n")
      yield* git("add", ".")
      yield* git("commit", "-q", "-m", "private internal")
      yield* git("update-ref", "refs/remotes/origin/main", "HEAD")
      yield* git("switch", "-q", "-c", "feat/public")
      yield* fileSystem.writeFileString(
        path.join(directory, "packages/internal/package.json"),
        JSON.stringify({ name: "@knpkv/internal", version: "0.0.0" })
      )
      yield* git("commit", "-q", "-am", "go public")
      return {
        heading,
        wentPublic: yield* check("feat/public", "knpkv/npm"),
        feature,
        fork,
        release
      }
    }).pipe(Effect.scoped)
  )
  assert.notEqual(outcome.feature.exitCode, ChildProcessSpawner.ExitCode(0), outcome.feature.output)
  assert.match(outcome.feature.output, /@knpkv\/demo \(packages\/demo\/package\.json\): 1\.0\.0 -> 1\.1\.0/u)
  assert.notEqual(outcome.fork.exitCode, ChildProcessSpawner.ExitCode(0), outcome.fork.output)
  assert.equal(outcome.release.exitCode, ChildProcessSpawner.ExitCode(0), outcome.release.output)
  assert.notEqual(outcome.heading.exitCode, ChildProcessSpawner.ExitCode(0), outcome.heading.output)
  assert.match(outcome.heading.output, /@knpkv\/demo \(packages\/demo\/package\.json\): ## 1\.0\.0/u)
  assert.notEqual(outcome.wentPublic.exitCode, ChildProcessSpawner.ExitCode(0), outcome.wentPublic.output)
  assert.match(outcome.wentPublic.output, /@knpkv\/internal \(packages\/internal\/package\.json\): ## 0\.0\.0/u)
})

// A registry whose metadata knows `@knpkv/released` at 1.0.0 only; `tarballs` lists the tarball paths it
// serves, so a test can model npm serving a tarball before its metadata lists the version.
const tarballs = new Set(["/@knpkv/released/-/released-1.0.0.tgz"])
const fakeRegistry = Effect.acquireRelease(
  Effect.callback((resume) => {
    const server = createServer((request, response) => {
      if (request.url?.endsWith(".tgz")) {
        response.writeHead(tarballs.has(request.url) ? 200 : 404)
        response.end()
        return
      }
      const known = request.url === "/@knpkv%2Freleased"
      response.writeHead(known ? 200 : 404, { "content-type": "application/json" })
      response.end(known ? JSON.stringify({ versions: { "1.0.0": {} } }) : "{}")
    })
    server.listen(0, "127.0.0.1", () => resume(Effect.succeed(server)))
  }),
  (server) => Effect.callback((resume) => server.close(() => resume(Effect.void)))
)

test("preparing a release sets changesets aside only when every unpublished version is versioned", async () => {
  const outcome = await runtime.runPromise(
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const server = yield* fakeRegistry
      const directory = yield* fileSystem.makeTempDirectoryScoped({ prefix: "prepare-release-" })
      const env = {
        GIT_AUTHOR_NAME: "test",
        GIT_AUTHOR_EMAIL: "test@example.test",
        GIT_COMMITTER_NAME: "test",
        GIT_COMMITTER_EMAIL: "test@example.test",
        GIT_CONFIG_NOSYSTEM: "1",
        HOME: directory,
        NPM_REGISTRY_URL: `http://127.0.0.1:${server.address().port}`,
        PATH: yield* Config.String("PATH")
      }
      const write = (file, text) =>
        fileSystem
          .makeDirectory(path.dirname(path.join(directory, file)), { recursive: true })
          .pipe(Effect.andThen(fileSystem.writeFileString(path.join(directory, file), text)))
      const manifest = (name, version) => JSON.stringify({ name: `@knpkv/${name}`, version })
      const commit = (message) =>
        run("git", ["add", "-A"], directory, env).pipe(
          Effect.andThen(run("git", ["commit", "-q", "-m", message], directory, env))
        )
      const prepare = Effect.gen(function* () {
        const output = path.join(directory, "github-output")
        yield* fileSystem.writeFileString(output, "")
        const result = yield* run("node", [script, "--prepare-release"], directory, { ...env, GITHUB_OUTPUT: output })
        assert.equal(result.exitCode, ChildProcessSpawner.ExitCode(0), result.output)
        return {
          changesets: (yield* fileSystem.readDirectory(path.join(directory, ".changeset"))).sort(),
          log: result.output,
          written: yield* fileSystem.readFileString(output)
        }
      })
      yield* run("git", ["init", "-q", "-b", "main"], directory, env)
      yield* write("packages/released/package.json", manifest("released", "1.0.0"))
      yield* write("packages/released/CHANGELOG.md", "# @knpkv/released\n\n## 1.0.0\n")
      yield* write(".changeset/README.md", "# Changesets\n")
      yield* write(".changeset/AGENTS.md", "Notes for agents, not a changeset.\n")
      yield* write(".changeset/later.md", '---\n"@knpkv/released": patch\n---\n\nLater fix.\n')
      yield* commit("base")
      const idle = yield* prepare
      // Version Packages moves released to 1.1.0; a later changeset is still pending.
      yield* write("packages/released/package.json", manifest("released", "1.1.0"))
      yield* write("packages/released/CHANGELOG.md", "# @knpkv/released\n\n## 1.1.0\n\n## 1.0.0\n")
      yield* commit("Version Packages")
      // npm already serves the 1.1.0 tarball but its metadata does not list it yet: nothing is published.
      tarballs.add("/@knpkv/released/-/released-1.1.0.tgz")
      const propagating = yield* prepare
      tarballs.delete("/@knpkv/released/-/released-1.1.0.tgz")
      const ready = yield* prepare
      yield* run("git", ["checkout", "-q", "HEAD", "--", ".changeset"], directory, env)
      // A new package arrives with its changeset before the release is published: publishing now would
      // release its placeholder, so nothing is set aside and the run warns.
      yield* write("packages/fresh/package.json", manifest("fresh", "0.0.0"))
      yield* write(".changeset/fresh.md", '---\n"@knpkv/fresh": minor\n---\n\nAdds fresh.\n')
      yield* commit("add fresh")
      const waiting = yield* prepare
      // Its changeset disappears before anything versions it: the usual publish would release the
      // placeholder, so preparation fails instead.
      yield* fileSystem.remove(path.join(directory, ".changeset/fresh.md"))
      yield* commit("drop fresh's changeset")
      const output = path.join(directory, "github-output")
      const orphaned = yield* run("node", [script, "--prepare-release"], directory, { ...env, GITHUB_OUTPUT: output })
      return { idle, orphaned, propagating, ready, waiting }
    }).pipe(Effect.scoped)
  )
  assert.equal(outcome.idle.written, "outstanding=false\npending=true\npropagating=false\n")
  assert.deepEqual(outcome.idle.changesets, ["AGENTS.md", "README.md", "later.md"])
  assert.equal(outcome.ready.written, "outstanding=true\npending=true\npropagating=false\n")
  assert.equal(outcome.propagating.written, "outstanding=false\npending=true\npropagating=true\n")
  assert.deepEqual(outcome.propagating.changesets, ["AGENTS.md", "README.md", "later.md"])
  assert.match(outcome.propagating.log, /Published, npm metadata still catching up: @knpkv\/released@1\.1\.0/u)
  assert.deepEqual(outcome.ready.changesets, ["AGENTS.md", "README.md"])
  assert.equal(outcome.waiting.written, "outstanding=false\npending=true\npropagating=false\n")
  assert.deepEqual(outcome.waiting.changesets, ["AGENTS.md", "README.md", "fresh.md", "later.md"])
  assert.match(outcome.waiting.log, /::warning title=Release waits::@knpkv\/released@1\.1\.0 stay unpublished/u)
  assert.notEqual(outcome.orphaned.exitCode, ChildProcessSpawner.ExitCode(0), outcome.orphaned.output)
  assert.match(outcome.orphaned.output, /no pending changeset will version it:\n- @knpkv\/fresh@0\.0\.0/u)
})

test("extractChangelogSection returns only the matching version section", () => {
  const changelog = [
    "# @knpkv/demo",
    "",
    "## 1.2.0",
    "",
    "### Minor Changes",
    "",
    "- Add thing",
    "",
    "## 1.1.0",
    "",
    "### Patch Changes",
    "",
    "- Older fix",
    ""
  ].join("\n")
  assert.equal(extractChangelogSection(changelog, "1.2.0"), "### Minor Changes\n\n- Add thing")
  assert.equal(extractChangelogSection(changelog, "1.1.0"), "### Patch Changes\n\n- Older fix")
  assert.equal(extractChangelogSection(changelog, "2.0.0"), "")
})

test("formatReleasePrBody sorts releases by package name and renders their changelog sections", () => {
  const body = formatReleasePrBody([
    { changelog: "### Patch Changes\n\n- Fix b", name: "@knpkv/b", version: "0.2.1" },
    { changelog: "### Minor Changes\n\n- Add a", name: "@knpkv/a", version: "1.1.0" }
  ])
  assert.match(body, /# Releases\n\n## @knpkv\/a@1\.1\.0\n\n### Minor Changes\n\n- Add a\n\n## @knpkv\/b@0\.2\.1/u)
  assert.doesNotMatch(formatReleasePrBody([]), /# Releases/u)
})

// A plain file in packages/ (packages/effect-explainer.md on main) is not a package directory.
test("--format-release-pr-body summarizes working-tree version bumps against HEAD", async () => {
  const output = await runtime.runPromise(
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fileSystem.makeTempDirectoryScoped({ prefix: "release-pr-body-" })
      const env = {
        GIT_AUTHOR_NAME: "test",
        GIT_AUTHOR_EMAIL: "test@example.test",
        GIT_COMMITTER_NAME: "test",
        GIT_COMMITTER_EMAIL: "test@example.test",
        GIT_CONFIG_NOSYSTEM: "1",
        HOME: directory,
        PATH: yield* Config.String("PATH")
      }
      const write = (file, text) =>
        fileSystem
          .makeDirectory(path.dirname(path.join(directory, file)), { recursive: true })
          .pipe(Effect.andThen(fileSystem.writeFileString(path.join(directory, file), text)))
      yield* run("git", ["init", "-q", "-b", "main"], directory, env)
      yield* write("packages/a/package.json", JSON.stringify({ name: "@knpkv/a", version: "1.0.0" }))
      yield* write("packages/a/CHANGELOG.md", "# @knpkv/a\n\n## 1.0.0\n\n- Initial\n")
      yield* write("packages/b/package.json", JSON.stringify({ name: "@knpkv/b", version: "2.0.0" }))
      yield* write(
        "packages/private/package.json",
        JSON.stringify({ name: "@knpkv/private", private: true, version: "0.0.1" })
      )
      yield* write("packages/notes.md", "# Notes\n")
      yield* run("git", ["add", "-A"], directory, env)
      yield* run("git", ["commit", "-q", "-m", "base"], directory, env)
      yield* write("packages/a/package.json", JSON.stringify({ name: "@knpkv/a", version: "1.0.1" }))
      yield* write(
        "packages/a/CHANGELOG.md",
        "# @knpkv/a\n\n## 1.0.1\n\n### Patch Changes\n\n- Fix a\n\n## 1.0.0\n\n- Initial\n"
      )
      yield* write(
        "packages/private/package.json",
        JSON.stringify({ name: "@knpkv/private", private: true, version: "0.0.2" })
      )
      const result = yield* run("node", [script, "--format-release-pr-body"], directory, env)
      assert.equal(result.exitCode, ChildProcessSpawner.ExitCode(0), result.output)
      return result.output
    }).pipe(Effect.scoped)
  )
  assert.match(output, /## @knpkv\/a@1\.0\.1\n\n### Patch Changes\n\n- Fix a/u)
  assert.doesNotMatch(output, /@knpkv\/b|@knpkv\/private|Initial/u)
})
