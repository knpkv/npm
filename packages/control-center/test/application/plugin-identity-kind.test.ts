import { assert, describe, it } from "@effect/vitest"

import { ProviderId } from "../../src/domain/sourceRevision.js"
import { identityKind } from "../../src/server/application/pluginAdministration.js"

describe("plugin connection identity kind", () => {
  it("is the workspace when the provider named no account", () => {
    for (const providerId of ProviderId.literals) {
      assert.strictEqual(identityKind({ providerId, accountDiscovered: false }), "workspace")
    }
  })

  it("is a signed-in user for Atlassian and Clockify, and an account for AWS", () => {
    assert.strictEqual(identityKind({ providerId: "jira", accountDiscovered: true }), "user")
    assert.strictEqual(identityKind({ providerId: "confluence", accountDiscovered: true }), "user")
    assert.strictEqual(identityKind({ providerId: "clockify", accountDiscovered: true }), "user")
    assert.strictEqual(identityKind({ providerId: "codecommit", accountDiscovered: true }), "account")
    assert.strictEqual(identityKind({ providerId: "codepipeline", accountDiscovered: true }), "account")
  })
})
