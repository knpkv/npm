import { describe, expect, it } from "@effect/vitest"

import { hasPullRequestCoordinates } from "../src/client/codecommit-route.js"

const complete = {
  awsAccountId: "111122223333",
  pullRequestId: "42",
  repositoryName: "example-repo",
  accountRegion: "eu-west-1"
}

describe("hasPullRequestCoordinates", () => {
  it("links a notification that names account, pull request, repository and region", () => {
    expect(hasPullRequestCoordinates(complete)).toBe(true)
  })

  it.each(
    ["awsAccountId", "pullRequestId", "repositoryName", "accountRegion"] satisfies ReadonlyArray<
      keyof typeof complete
    >
  )("falls back to the notifications page when %s is empty", (field) => {
    expect(hasPullRequestCoordinates({ ...complete, [field]: "" })).toBe(false)
  })
})
