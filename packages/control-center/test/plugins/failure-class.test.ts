import { describe, expect, it } from "vitest"

import {
  isPluginFailure,
  PluginConfigurationFailure,
  type PluginFailure,
  pluginFailureClass,
  pluginFailureSafeMessage
} from "../../src/server/plugins/failures.js"

describe("plugin failure class", () => {
  // A missing resource is fixed by editing the connection; calling it unknown made the UI say "sync again".
  it("classifies a configuration failure as configuration and names a missing repository", () => {
    const missing = new PluginConfigurationFailure({ diagnosticCode: "codecommit-provider-object-not-found" })
    expect(pluginFailureClass(missing)).toBe("configuration")
    expect(pluginFailureSafeMessage(missing)).toBe(
      "The repository wasn’t found in this account and region. Check the repository name or region, then edit the connection."
    )
    expect(pluginFailureSafeMessage(new PluginConfigurationFailure({ diagnosticCode: "clockify-user-ids-invalid" })))
      .toBe(
        "This connection’s settings don’t match the provider. Check them, then edit the connection."
      )
  })
})

describe("isPluginFailure", () => {
  const everyTag = {
    PluginAuthenticationFailure: true,
    PluginAuthorizationFailure: true,
    PluginRateLimitFailure: true,
    PluginTimeoutFailure: true,
    PluginMalformedResponseFailure: true,
    PluginOutageFailure: true,
    PluginCancellationFailure: true,
    PluginConflictFailure: true,
    PluginUnsupportedCapabilityFailure: true,
    PluginConfigurationFailure: true,
    PluginUnknownOutcomeFailure: true
  } satisfies { readonly [Tag in PluginFailure["_tag"]]: true }

  it("recognises every plugin failure tag", () => {
    for (const tag of Object.keys(everyTag)) expect(isPluginFailure({ _tag: tag })).toBe(true)
    expect(isPluginFailure(new PluginConfigurationFailure({ diagnosticCode: "clockify-user-ids-invalid" }))).toBe(true)
  })

  // Synchronization maps these other tags itself; an inherited key such as toString is no tag at all.
  it("rejects other tags, inherited keys and untagged values", () => {
    for (
      const failure of [
        { _tag: "NormalizedPluginPageMaterializationError" },
        { _tag: "toString" },
        { _tag: 1 },
        {},
        null,
        "PluginOutageFailure"
      ]
    ) {
      expect(isPluginFailure(failure)).toBe(false)
    }
  })
})
