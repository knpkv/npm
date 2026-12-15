// @vitest-environment happy-dom

import { describe, expect, it } from "@effect/vitest"
import { defaultReviewConfig, defaultSandboxConfig, defaultSandboxImage } from "@knpkv/codecommit-core/ConfigService.js"
import * as Cause from "effect/Cause"
import * as AsyncResult from "effect/reactivity/AsyncResult"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"

import { ConfigUnavailableView } from "../src/client/components/config-unavailable-view.js"
import { SettingsSandboxView, type SettingsSandboxViewProps } from "../src/client/components/settings-sandbox-view.js"
import { InvalidSettingsApiError } from "../src/server/Api.js"

const digestImage = "codercom/code-server@sha256:b88ed46a6ace76a0294a17a24f39aa88032ed0a3692c3d8ab5433b47ab57ccbf"
const alternateDigestImage = `codercom/code-server@sha256:${"a".repeat(64)}`
const thirdDigestImage = `codercom/code-server@sha256:${"b".repeat(64)}`
Object.assign(window, { IS_REACT_ACT_ENVIRONMENT: true })
const config = {
  accounts: [],
  autoDetect: false,
  autoRefresh: true,
  refreshIntervalSeconds: 300,
  review: defaultReviewConfig,
  sandbox: {
    image: digestImage,
    extensions: [],
    setupCommands: [],
    env: {},
    volumeMounts: [],
    cloneDepth: 0
  }
}

let root: ReturnType<typeof createRoot> | undefined

afterEach(async () => {
  if (root !== undefined) await act(async () => root?.unmount())
  root = undefined
  vi.clearAllMocks()
})

const changeInput = (input: HTMLInputElement, value: string) =>
  act(async () => {
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set
    valueSetter?.call(input, value)
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })

describe("SettingsSandbox", () => {
  it("renders the caller's failure panel and delegates retry without reading application atoms", async () => {
    const onRetry = vi.fn<() => void>()
    const renderConfigUnavailable = vi.fn(() =>
      createElement(ConfigUnavailableView, {
        connectionDetail: null,
        onRetry,
        path: "fixture-config.json"
      })
    )
    const unavailable: SettingsSandboxViewProps["config"] = AsyncResult.failure(Cause.die("Config unavailable"))
    const host = document.createElement("div")
    root = createRoot(host)
    await act(async () =>
      root?.render(createElement(SettingsSandboxView, {
        config: unavailable,
        renderConfigUnavailable,
        saveConfig: vi.fn<Parameters<typeof SettingsSandboxView>[0]["saveConfig"]>()
      }))
    )

    expect(renderConfigUnavailable).toHaveBeenCalled()
    expect(host.textContent).toContain("Settings unavailable")
    expect(host.textContent).toContain("fixture-config.json")
    await act(async () => host.querySelector<HTMLButtonElement>("button")?.click())
    expect(onRetry).toHaveBeenCalledOnce()
  })

  it("shows session guidance instead of a config path or retry when the caller has no session", async () => {
    const host = document.createElement("div")
    root = createRoot(host)
    await act(async () =>
      root?.render(createElement(ConfigUnavailableView, {
        connectionDetail: "Open a fresh owner sign-in link.",
        onRetry: vi.fn<() => void>(),
        path: "fixture-config.json"
      }))
    )
    expect(host.textContent).toContain("This browser isn't signed in")
    expect(host.textContent).toContain("Open a fresh owner sign-in link.")
    expect(host.textContent).not.toContain("fixture-config.json")
    expect(host.querySelector("button")).toBeNull()
  })

  // A config response without sandbox settings starts the form from core's defaults, not a copy of them.
  it("starts from core's default sandbox config when the config has no sandbox settings", async () => {
    const saveConfig = vi.fn<Parameters<typeof SettingsSandboxView>[0]["saveConfig"]>()
    const withoutSandbox = {
      accounts: config.accounts,
      autoDetect: config.autoDetect,
      autoRefresh: config.autoRefresh,
      refreshIntervalSeconds: config.refreshIntervalSeconds,
      review: config.review
    }
    const host = document.createElement("div")
    root = createRoot(host)
    await act(async () =>
      root?.render(createElement(SettingsSandboxView, {
        config: AsyncResult.success(withoutSandbox),
        renderConfigUnavailable: () => null,
        saveConfig
      }))
    )

    const imageInput = host.querySelector<HTMLInputElement>("input[placeholder=\"codercom/code-server@sha256:…\"]")
    expect(imageInput?.value).toBe(defaultSandboxImage)

    // Every other default reaches the saved payload too, not only the image.
    const buttons = Array.from(host.querySelectorAll<HTMLButtonElement>("button"))
    const depthOne = buttons.find((button) => button.textContent === "1")
    const saveButton = buttons.find((button) => button.textContent === "Save")
    expect(depthOne).toBeDefined()
    expect(saveButton).toBeDefined()
    await act(async () => depthOne?.click())
    saveConfig.mockResolvedValueOnce("saved")
    await act(async () => {
      saveButton?.click()
      await Promise.resolve()
    })
    expect(saveConfig).toHaveBeenCalledWith({
      payload: expect.objectContaining({ sandbox: { ...defaultSandboxConfig, cloneDepth: 1 } })
    })
  })

  it("keeps rejected settings dirty and only shows Saved after persistence succeeds", async () => {
    const saveConfig = vi.fn<Parameters<typeof SettingsSandboxView>[0]["saveConfig"]>()
    const host = document.createElement("div")
    root = createRoot(host)
    await act(async () =>
      root?.render(createElement(SettingsSandboxView, {
        config: AsyncResult.success(config),
        renderConfigUnavailable: () => null,
        saveConfig
      }))
    )

    const imageInput = host.querySelector<HTMLInputElement>("input[placeholder=\"codercom/code-server@sha256:…\"]")
    const saveButton = host.querySelector<HTMLButtonElement>("button")
    expect(imageInput).not.toBeNull()
    expect(saveButton).not.toBeNull()
    if (imageInput === null || saveButton === null) return

    await changeInput(imageInput, "codercom/code-server:latest")
    expect(saveButton.disabled).toBe(false)
    saveConfig.mockRejectedValueOnce(new Error("Sandbox image must be pinned"))
    await act(async () => {
      saveButton.click()
      await Promise.resolve()
    })

    expect(host.querySelector("[role=\"alert\"]")?.textContent).toContain("Sandbox image must be pinned")
    expect(saveButton.disabled).toBe(false)
    expect(saveButton.textContent).toContain("Save")

    await changeInput(imageInput, alternateDigestImage)
    saveConfig.mockResolvedValueOnce("saved")
    await act(async () => {
      saveButton.click()
      await Promise.resolve()
    })

    expect(host.querySelector("[role=\"alert\"]")).toBeNull()
    expect(saveButton.disabled).toBe(true)
    expect(saveButton.textContent).toContain("Saved")
  })

  // One save at a time: it shows until it ends, an edit meanwhile does not hide it, and only a finished
  // save's notice fades.
  it("shows a save in flight until it ends and fades only a finished save's notice", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    try {
      const saveConfig = vi.fn<Parameters<typeof SettingsSandboxView>[0]["saveConfig"]>()
      const host = document.createElement("div")
      root = createRoot(host)
      await act(async () =>
        root?.render(createElement(SettingsSandboxView, {
          config: AsyncResult.success(config),
          renderConfigUnavailable: () => null,
          saveConfig
        }))
      )
      const imageInput = host.querySelector<HTMLInputElement>("input[placeholder=\"codercom/code-server@sha256:…\"]")
      const saveButton = host.querySelector<HTMLButtonElement>("button")
      expect(imageInput).not.toBeNull()
      expect(saveButton).not.toBeNull()
      if (imageInput === null || saveButton === null) return
      // Makes the next save wait until `finish` is called.
      const armSave = () => {
        let resolve: (value: "saved") => void = () => undefined
        saveConfig.mockReturnValueOnce(
          new Promise((done) => {
            resolve = done
          })
        )
        return {
          finish: () =>
            act(async () => {
              resolve("saved")
              await Promise.resolve()
            })
        }
      }
      const fade = () => act(async () => vi.advanceTimersByTime(600))

      await changeInput(imageInput, alternateDigestImage)
      const first = armSave()
      await act(async () => saveButton.click())
      expect(saveButton.textContent).toBe("Saving…")
      expect(saveButton.disabled).toBe(true)

      // A third image keeps the form dirty, so only the save in flight disables the button.
      await changeInput(imageInput, thirdDigestImage)
      expect(saveButton.textContent).toBe("Saving…")
      expect(saveButton.disabled).toBe(true)

      await first.finish()
      expect(saveButton.textContent).toContain("Saved")
      // An edit clears the notice; the first fade is still pending.
      await changeInput(imageInput, `codercom/code-server@sha256:${"c".repeat(64)}`)
      expect(saveButton.textContent).toBe("Save")

      // A second save started before the first notice fades is still in flight when the timer fires.
      const second = armSave()
      await act(async () => saveButton.click())
      await fade()
      expect(saveButton.textContent).toBe("Saving…")

      await second.finish()
      expect(saveButton.textContent).toContain("Saved")
      await fade()
      expect(saveButton.textContent).toBe("Save")
    } finally {
      vi.useRealTimers()
    }
  })

  it("clears a refused save's message once the settings are edited", async () => {
    const saveConfig = vi.fn<Parameters<typeof SettingsSandboxView>[0]["saveConfig"]>()
    const host = document.createElement("div")
    root = createRoot(host)
    await act(async () =>
      root?.render(createElement(SettingsSandboxView, {
        config: AsyncResult.success(config),
        renderConfigUnavailable: () => null,
        saveConfig
      }))
    )
    const imageInput = host.querySelector<HTMLInputElement>("input[placeholder=\"codercom/code-server@sha256:…\"]")
    const saveButton = host.querySelector<HTMLButtonElement>("button")
    expect(imageInput).not.toBeNull()
    expect(saveButton).not.toBeNull()
    if (imageInput === null || saveButton === null) return

    await changeInput(imageInput, "codercom/code-server:latest")
    saveConfig.mockRejectedValueOnce(new Error("Sandbox image must be pinned"))
    await act(async () => {
      saveButton.click()
      await Promise.resolve()
    })
    expect(host.querySelector("[role=\"alert\"]")).not.toBeNull()

    await changeInput(imageInput, alternateDigestImage)
    expect(host.querySelector("[role=\"alert\"]")).toBeNull()
    expect(saveButton.textContent).toBe("Save")
  })

  // The server names the refused field; the view shows that text rather than a generic failure.
  it("shows the field the server refused", async () => {
    const saveConfig = vi.fn<Parameters<typeof SettingsSandboxView>[0]["saveConfig"]>()
    const host = document.createElement("div")
    root = createRoot(host)
    await act(async () =>
      root?.render(createElement(SettingsSandboxView, {
        config: AsyncResult.success(config),
        renderConfigUnavailable: () => null,
        saveConfig
      }))
    )
    const imageInput = host.querySelector<HTMLInputElement>("input[placeholder=\"codercom/code-server@sha256:…\"]")
    const saveButton = host.querySelector<HTMLButtonElement>("button")
    expect(imageInput).not.toBeNull()
    expect(saveButton).not.toBeNull()
    if (imageInput === null || saveButton === null) return

    await changeInput(imageInput, alternateDigestImage)
    saveConfig.mockRejectedValueOnce(
      new InvalidSettingsApiError({ message: "The settings were not saved: cloneDepth must be a whole number" })
    )
    await act(async () => {
      saveButton.click()
      await Promise.resolve()
    })

    expect(host.querySelector("[role=\"alert\"]")?.textContent).toContain(
      "The settings were not saved: cloneDepth must be a whole number"
    )
  })
})
