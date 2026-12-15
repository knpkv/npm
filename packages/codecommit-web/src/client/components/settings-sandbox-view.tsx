import { defaultSandboxConfig, type SandboxConfig } from "@knpkv/codecommit-core/ConfigService/internal.js"
import { Data, Predicate } from "effect"
import type * as Atom from "effect/reactivity/Atom"
import * as AsyncResult from "effect/reactivity/AsyncResult"
import { BoxIcon, CheckIcon, PlusIcon, TrashIcon, XIcon } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import type { configQueryAtom, configSaveAtom } from "../atoms/app.js"
import { COMMAND_PRESETS, MOUNT_PRESETS } from "../sandbox-presets.js"
import { Button } from "./ui/button.js"
import { Input } from "./ui/input.js"
import { Separator } from "./ui/separator.js"

type SandboxSettings = SandboxConfig

// Used when the config response carries no `sandbox`: the same values core decodes for a config without one.
const DEFAULTS: SandboxSettings = defaultSandboxConfig

type ConfigState = Atom.Type<typeof configQueryAtom>
type ConfigSaveInput = typeof configSaveAtom extends Atom.Writable<infer _Result, infer Input> ? Input : never

export interface SettingsSandboxViewProps {
  readonly config: ConfigState
  readonly renderConfigUnavailable: () => ReactNode
  readonly saveConfig: (input: ConfigSaveInput) => Promise<string>
}

/** Where the last save stands: nothing to show, in flight, just saved, or refused with the server's reason. */
type SaveState = Data.TaggedEnum<{
  Idle: {}
  Saving: {}
  Saved: {}
  Failed: { readonly message: string }
}>

/** Constructors and guards for {@link SaveState}. */
const SaveState = Data.taggedEnum<SaveState>()
const isSaving = SaveState.$is("Saving")
const isSaved = SaveState.$is("Saved")

/** Sandbox settings editor with its query and mutation boundaries made explicit. */
export function SettingsSandboxView({ config, renderConfigUnavailable, saveConfig }: SettingsSandboxViewProps) {
  type ConfigValue = Extract<typeof config, { readonly _tag: "Success" }>["value"]
  const configRef = useRef<ConfigValue | null>(null)
  const [local, setLocal] = useState<SandboxSettings | null>(null)
  const [saved, setSaved] = useState<SandboxSettings | null>(null)
  const [save, setSave] = useState<SaveState>(SaveState.Idle())
  const savedNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (savedNoticeTimer.current !== null) clearTimeout(savedNoticeTimer.current)
    },
    []
  )

  useEffect(() => {
    if (AsyncResult.isSuccess(config)) {
      configRef.current = config.value
      if (local === null) {
        const initial = config.value.sandbox ?? DEFAULTS
        setLocal(initial)
        setSaved(initial)
      }
    }
  }, [config, local])

  const dirty = useMemo(
    () => local !== null && saved !== null && JSON.stringify(local) !== JSON.stringify(saved),
    [local, saved]
  )

  const update = useCallback((patch: Partial<SandboxSettings>) => {
    // An edit clears a finished save's notice; a save still in flight keeps showing until it ends.
    setSave((current) => (isSaving(current) ? current : SaveState.Idle()))
    setLocal((prev) => (prev !== null ? { ...prev, ...patch } : prev))
  }, [])

  const handleSave = useCallback(async () => {
    const data = configRef.current
    if (data === null || local === null) return
    setSave(SaveState.Saving())
    try {
      await saveConfig({
        payload: {
          accounts: data.accounts.map((a) => ({
            profile: a.profile,
            regions: [...a.regions],
            enabled: a.enabled
          })),
          autoDetect: data.autoDetect,
          autoRefresh: data.autoRefresh,
          refreshIntervalSeconds: data.refreshIntervalSeconds,
          sandbox: local
        }
      })
      setSaved(local)
      setSave(SaveState.Saved())
      if (savedNoticeTimer.current !== null) clearTimeout(savedNoticeTimer.current)
      // The notice fades only if nothing replaced it: a save started meanwhile keeps showing as saving.
      savedNoticeTimer.current = setTimeout(
        () => setSave((current) => (isSaved(current) ? SaveState.Idle() : current)),
        600
      )
    } catch (error) {
      setSave(
        SaveState.Failed({ message: Predicate.isError(error) ? error.message : "Failed to save sandbox settings" })
      )
    }
  }, [saveConfig, local])

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Sandbox</h1>
          <p className="text-sm text-muted-foreground">Docker sandbox defaults for code review environments</p>
        </div>
        {local && (
          <Button size="sm" className="h-8 gap-1.5 px-3" disabled={!dirty || isSaving(save)} onClick={handleSave}>
            {SaveState.$match(save, {
              Idle: () => "Save",
              Saving: () => "Saving…",
              Saved: () => (
                <>
                  <CheckIcon className="size-3.5" /> Saved
                </>
              ),
              Failed: () => "Save"
            })}
          </Button>
        )}
      </div>
      {SaveState.$match(save, {
        Idle: () => null,
        Saving: () => null,
        Saved: () => null,
        Failed: ({ message }) => (
          <p role="alert" className="text-sm text-destructive">
            {message}
          </p>
        )
      })}
      <Separator />
      {AsyncResult.builder(config)
        .onInitialOrWaiting(() => <p className="text-sm text-muted-foreground">Loading...</p>)
        .onFailure(renderConfigUnavailable)
        .onSuccess(() => (local === null ? null : <SandboxForm settings={local} onChange={update} />))
        .exhaustive()}
    </div>
  )
}

function SandboxForm({
  onChange,
  settings
}: {
  readonly settings: SandboxSettings
  readonly onChange: (patch: Partial<SandboxSettings>) => void
}) {
  const [newExt, setNewExt] = useState("")
  const [newCmd, setNewCmd] = useState("")
  const [newEnvKey, setNewEnvKey] = useState("")
  const [newEnvVal, setNewEnvVal] = useState("")
  const [newMountHost, setNewMountHost] = useState("")
  const [newMountContainer, setNewMountContainer] = useState("")
  const [newMountRo, setNewMountRo] = useState(false)

  return (
    <div className="space-y-6">
      {/* Image */}
      <div className="space-y-2">
        <label className="text-sm font-medium">Docker Image</label>
        <Input
          value={settings.image}
          placeholder="codercom/code-server@sha256:…"
          onChange={(e) => onChange({ image: e.target.value })}
          className="h-8 text-sm"
        />
        <p className="text-xs text-muted-foreground">
          Digest-pinned base image for sandboxes. Must have code-server or install via setup commands.
        </p>
      </div>

      {/* Clone Depth */}
      <div className="space-y-2">
        <label className="text-sm font-medium">Clone Depth</label>
        <div className="flex gap-1.5">
          {[
            { label: "Full", value: 0 },
            { label: "1", value: 1 },
            { label: "10", value: 10 },
            { label: "50", value: 50 },
            { label: "100", value: 100 }
          ].map((opt) => (
            <Button
              key={opt.value}
              variant={settings.cloneDepth === opt.value ? "default" : "outline"}
              size="sm"
              className="h-7 px-3 text-xs"
              onClick={() => onChange({ cloneDepth: opt.value })}
            >
              {opt.label}
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          0 = full history. Higher values speed up clone but limit git log.
        </p>
      </div>

      <Separator />

      {/* Extensions */}
      <div className="space-y-2">
        <label className="text-sm font-medium">VS Code Extensions</label>
        <p className="text-xs text-muted-foreground">Installed via code-server --install-extension</p>
        <ExtensionPresets settings={settings} onChange={onChange} />
        <div className="flex flex-wrap gap-1.5">
          {settings.extensions.map((ext) => (
            <span key={ext} className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs">
              <BoxIcon className="size-3 text-muted-foreground" />
              {ext}
              <button
                className="ml-0.5 text-muted-foreground hover:text-foreground"
                onClick={() => onChange({ extensions: settings.extensions.filter((e) => e !== ext) })}
              >
                <XIcon className="size-3" />
              </button>
            </span>
          ))}
        </div>
        <div className="flex gap-1.5">
          <Input
            value={newExt}
            placeholder="publisher.extension-id"
            onChange={(e) => setNewExt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newExt.trim() !== "") {
                onChange({ extensions: [...settings.extensions, newExt.trim()] })
                setNewExt("")
              }
            }}
            className="h-8 text-sm flex-1"
          />
          <Button
            variant="outline"
            size="sm"
            className="h-8"
            disabled={newExt.trim() === ""}
            onClick={() => {
              onChange({ extensions: [...settings.extensions, newExt.trim()] })
              setNewExt("")
            }}
          >
            <PlusIcon className="size-3.5" />
          </Button>
        </div>
      </div>

      <Separator />

      {/* Setup Commands */}
      <div className="space-y-2">
        <label className="text-sm font-medium">Setup Commands</label>
        <p className="text-xs text-muted-foreground">Shell commands run in container after ready</p>
        <CommandPresets settings={settings} onChange={onChange} />
        <div className="space-y-1.5">
          {settings.setupCommands.map((cmd, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <code className="flex-1 rounded-md bg-muted px-2 py-1 text-xs font-mono truncate">{cmd}</code>
              <button
                className="text-muted-foreground hover:text-destructive shrink-0"
                onClick={() => onChange({ setupCommands: settings.setupCommands.filter((_, j) => j !== i) })}
              >
                <TrashIcon className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
        <div className="flex gap-1.5">
          <Input
            value={newCmd}
            placeholder="npm i -g tsx"
            onChange={(e) => setNewCmd(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newCmd.trim() !== "") {
                onChange({ setupCommands: [...settings.setupCommands, newCmd.trim()] })
                setNewCmd("")
              }
            }}
            className="h-8 text-sm font-mono flex-1"
          />
          <Button
            variant="outline"
            size="sm"
            className="h-8"
            disabled={newCmd.trim() === ""}
            onClick={() => {
              onChange({ setupCommands: [...settings.setupCommands, newCmd.trim()] })
              setNewCmd("")
            }}
          >
            <PlusIcon className="size-3.5" />
          </Button>
        </div>
      </div>

      <Separator />

      {/* Environment Variables */}
      <div className="space-y-2">
        <label className="text-sm font-medium">Environment Variables</label>
        <p className="text-xs text-muted-foreground">Extra env vars injected into sandbox container</p>
        <div className="space-y-1.5">
          {Object.entries(settings.env).map(([key, val]) => (
            <div key={key} className="flex items-center gap-1.5">
              <code className="rounded-md bg-muted px-2 py-1 text-xs font-mono">{key}</code>
              <span className="text-xs text-muted-foreground">=</span>
              <code className="flex-1 rounded-md bg-muted px-2 py-1 text-xs font-mono truncate">{val}</code>
              <button
                className="text-muted-foreground hover:text-destructive shrink-0"
                onClick={() => {
                  const next = { ...settings.env }
                  delete next[key]
                  onChange({ env: next })
                }}
              >
                <TrashIcon className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
        <div className="flex gap-1.5">
          <Input
            value={newEnvKey}
            placeholder="KEY"
            onChange={(e) => setNewEnvKey(e.target.value)}
            className="h-8 text-sm font-mono w-32"
          />
          <span className="flex items-center text-xs text-muted-foreground">=</span>
          <Input
            value={newEnvVal}
            placeholder="value"
            onChange={(e) => setNewEnvVal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newEnvKey.trim() !== "") {
                onChange({ env: { ...settings.env, [newEnvKey.trim()]: newEnvVal } })
                setNewEnvKey("")
                setNewEnvVal("")
              }
            }}
            className="h-8 text-sm font-mono flex-1"
          />
          <Button
            variant="outline"
            size="sm"
            className="h-8"
            disabled={newEnvKey.trim() === ""}
            onClick={() => {
              onChange({ env: { ...settings.env, [newEnvKey.trim()]: newEnvVal } })
              setNewEnvKey("")
              setNewEnvVal("")
            }}
          >
            <PlusIcon className="size-3.5" />
          </Button>
        </div>
      </div>

      <Separator />

      {/* Volume Mounts */}
      <div className="space-y-2">
        <label className="text-sm font-medium">Volume Mounts</label>
        <p className="text-xs text-muted-foreground">Map host paths into the container</p>
        <MountPresets settings={settings} onChange={onChange} />
        <div className="space-y-1.5">
          {settings.volumeMounts.map((mount, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <code className="rounded-md bg-muted px-2 py-1 text-xs font-mono truncate">{mount.hostPath}</code>
              <span className="text-xs text-muted-foreground shrink-0">:</span>
              <code className="flex-1 rounded-md bg-muted px-2 py-1 text-xs font-mono truncate">
                {mount.containerPath}
              </code>
              {mount.readonly && <span className="text-xs text-muted-foreground shrink-0">(ro)</span>}
              <button
                className="text-muted-foreground hover:text-destructive shrink-0"
                onClick={() => onChange({ volumeMounts: settings.volumeMounts.filter((_, j) => j !== i) })}
              >
                <TrashIcon className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
        <div className="flex gap-1.5 items-center">
          <Input
            value={newMountHost}
            placeholder="/host/path"
            onChange={(e) => setNewMountHost(e.target.value)}
            className="h-8 text-sm font-mono flex-1"
          />
          <span className="text-xs text-muted-foreground shrink-0">:</span>
          <Input
            value={newMountContainer}
            placeholder="/container/path"
            onChange={(e) => setNewMountContainer(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newMountHost.trim() !== "" && newMountContainer.trim() !== "") {
                onChange({
                  volumeMounts: [
                    ...settings.volumeMounts,
                    { hostPath: newMountHost.trim(), containerPath: newMountContainer.trim(), readonly: newMountRo }
                  ]
                })
                setNewMountHost("")
                setNewMountContainer("")
                setNewMountRo(false)
              }
            }}
            className="h-8 text-sm font-mono flex-1"
          />
          <Button
            variant={newMountRo ? "default" : "outline"}
            size="sm"
            className="h-8 px-2 text-xs shrink-0"
            onClick={() => setNewMountRo(!newMountRo)}
            title="Read-only"
          >
            RO
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8"
            disabled={newMountHost.trim() === "" || newMountContainer.trim() === ""}
            onClick={() => {
              onChange({
                volumeMounts: [
                  ...settings.volumeMounts,
                  { hostPath: newMountHost.trim(), containerPath: newMountContainer.trim(), readonly: newMountRo }
                ]
              })
              setNewMountHost("")
              setNewMountContainer("")
              setNewMountRo(false)
            }}
          >
            <PlusIcon className="size-3.5" />
          </Button>
        </div>
      </div>
    </div>
  )
}

const EXTENSION_PRESETS: ReadonlyArray<{ label: string; id: string }> = [
  { label: "ESLint", id: "dbaeumer.vscode-eslint" },
  { label: "Prettier", id: "esbenp.prettier-vscode" },
  { label: "GitLens", id: "eamodio.gitlens" },
  { label: "Error Lens", id: "usernamehw.errorlens" }
]

function ExtensionPresets({
  onChange,
  settings
}: {
  readonly settings: SandboxSettings
  readonly onChange: (patch: Partial<SandboxSettings>) => void
}) {
  const available = useMemo(
    () => EXTENSION_PRESETS.filter((p) => !settings.extensions.includes(p.id)),
    [settings.extensions]
  )

  if (available.length === 0) return null

  return (
    <div className="flex flex-wrap gap-1.5">
      {available.map((preset) => (
        <Button
          key={preset.id}
          variant="outline"
          size="sm"
          className="h-7 gap-1 px-2 text-xs"
          onClick={() => onChange({ extensions: [...settings.extensions, preset.id] })}
        >
          <PlusIcon className="size-3" />
          {preset.label}
        </Button>
      ))}
    </div>
  )
}

function CommandPresets({
  onChange,
  settings
}: {
  readonly settings: SandboxSettings
  readonly onChange: (patch: Partial<SandboxSettings>) => void
}) {
  const available = useMemo(
    () => COMMAND_PRESETS.filter((p) => !settings.setupCommands.some((c) => c === p.cmd)),
    [settings.setupCommands]
  )

  if (available.length === 0) return null

  return (
    <div className="flex flex-wrap gap-1.5">
      {available.map((preset) => (
        <Button
          key={preset.label}
          variant="outline"
          size="sm"
          className="h-7 gap-1 px-2 text-xs"
          onClick={() => onChange({ setupCommands: [...settings.setupCommands, preset.cmd] })}
        >
          <PlusIcon className="size-3" />
          {preset.label}
        </Button>
      ))}
    </div>
  )
}

function MountPresets({
  onChange,
  settings
}: {
  readonly settings: SandboxSettings
  readonly onChange: (patch: Partial<SandboxSettings>) => void
}) {
  const available = useMemo(
    () => MOUNT_PRESETS.filter((p) => !settings.volumeMounts.some((m) => m.hostPath === p.mount.hostPath)),
    [settings.volumeMounts]
  )

  if (available.length === 0) return null

  return (
    <div className="flex flex-wrap gap-1.5">
      {available.map((preset) => (
        <Button
          key={preset.label}
          variant="outline"
          size="sm"
          className="h-7 gap-1 px-2 text-xs"
          onClick={() => onChange({ volumeMounts: [...settings.volumeMounts, preset.mount] })}
        >
          <PlusIcon className="size-3" />
          {preset.label}
        </Button>
      ))}
    </div>
  )
}
