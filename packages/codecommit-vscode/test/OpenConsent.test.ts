import { assert, describe, it } from "@effect/vitest"

import { openPrompt } from "../src/OpenConsent.js"

const named = { repositoryName: "payments-api", pullRequestId: "42", region: "eu-west-1" }

describe("openPrompt", () => {
  it("offers Open, not Clone, when the review clone is already there", () => {
    assert.deepStrictEqual(openPrompt({ ...named, checkout: "existing" }), {
      message: "Open payments-api PR 42?",
      detail:
        "Opens the existing review clone (eu-west-1), updated to the PR head with the account that holds it, and reopens this window on it.",
      action: "Open"
    })
  })

  it("says it will look the PR up and clone when nothing is on disk", () => {
    assert.deepStrictEqual(openPrompt({ ...named, checkout: "new" }), {
      message: "Open payments-api PR 42?",
      detail:
        "Looks the PR up in your enabled accounts for eu-west-1, clones the repository with the account that holds it, and reopens this window on the clone.",
      action: "Clone and open"
    })
  })
})
