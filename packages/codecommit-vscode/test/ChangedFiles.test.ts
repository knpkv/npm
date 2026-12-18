import { assert, it } from "@effect/vitest"
import { AwsProfileName, PullRequestId, RepositoryName } from "@knpkv/codecommit-core/Domain.js"
import { CodeCommitCommitId } from "@knpkv/codecommit-core/ReadClient.js"
import { Effect } from "effect"

import { DiffSide, loadChangedFiles } from "../src/ChangedFiles.js"
import { ReviewMetadata } from "../src/ReviewMetadata.js"
import { clientLayer, provider, region, unused } from "./fixtures.js"

const metadata = new ReviewMetadata({
  profile: AwsProfileName.make("team-a.reviewer"),
  region,
  accountId: "111111111111",
  repositoryName: RepositoryName.make("payments-api"),
  pullRequestId: PullRequestId.make("42"),
  title: "Review in code-server",
  sourceReference: "refs/heads/feature/review",
  sourceCommit: CodeCommitCommitId.make("head-commit-42"),
  baseCommit: CodeCommitCommitId.make("merge-base-42")
})

const blob = (path: string) => ({ blobId: `blob-${path}`, path, mode: "100644" })

/** Answers only the merge-base..head comparison of payments-api; any other range is a stray read. */
const scripted = provider({
  getDifferencesPage: (request) =>
    request.repositoryName === "payments-api" && request.beforeCommitSpecifier === "merge-base-42" &&
      request.afterCommitSpecifier === "head-commit-42"
      ? Effect.succeed({
        differences: [
          { changeType: "M", beforeBlob: blob("src/z.ts"), afterBlob: blob("src/z.ts") },
          { changeType: "A", afterBlob: blob("src/added.ts") },
          { changeType: "D", beforeBlob: blob("docs/gone.md") },
          { changeType: "M", beforeBlob: blob("src/old.ts"), afterBlob: blob("src/new.ts") }
        ]
      })
      : unused("getDifferencesPage")()
})

it.layer(clientLayer(scripted))("loadChangedFiles", (it) => {
  it.effect("lists every change between the merge base and the head, sorted, with both diff sides", () =>
    Effect.gen(function*() {
      const entries = yield* loadChangedFiles(metadata)
      assert.deepStrictEqual(entries, [
        {
          status: "deleted",
          path: "docs/gone.md",
          left: DiffSide.AtBase({ path: "docs/gone.md" }),
          right: DiffSide.Absent()
        },
        {
          status: "added",
          path: "src/added.ts",
          left: DiffSide.Absent(),
          right: DiffSide.WorkingTree({ path: "src/added.ts" })
        },
        {
          status: "renamed",
          path: "src/new.ts",
          left: DiffSide.AtBase({ path: "src/old.ts" }),
          right: DiffSide.WorkingTree({ path: "src/new.ts" })
        },
        {
          status: "modified",
          path: "src/z.ts",
          left: DiffSide.AtBase({ path: "src/z.ts" }),
          right: DiffSide.WorkingTree({ path: "src/z.ts" })
        }
      ])
    }))
})
