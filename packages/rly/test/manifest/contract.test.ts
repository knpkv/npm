import * as Predicate from "effect/Predicate"
import * as EffectRecord from "effect/Record"
import type * as Schema from "effect/Schema"
import * as TypeScript from "typescript"
import { describe, expect, it } from "vitest"
import {
  type ComponentManifest,
  componentManifest,
  type ComponentRecord,
  type ModuleEntry
} from "../../component-manifest.js"
import {
  componentStyleSources,
  findSourceDrift,
  packageExportsMatch,
  renderContract,
  renderPackageJson,
  renderVisualCatalog,
  validateManifest
} from "../../scripts/contract.js"

const manifestWithEntries = (entries: ReadonlyArray<ModuleEntry>): ComponentManifest => ({
  ...componentManifest,
  entries
})

const isRecord = <UnparsedInput>(
  value: UnparsedInput
): value is UnparsedInput & Readonly<Record<string, Schema.Json>> => Predicate.isObjectOrArray(value) && value !== null

const designExportInventory = (source: string): ReadonlyArray<string> => {
  const inventory = source
    .split("\n")
    .find((line) => line.startsWith("**rly**, published as `@knpkv/rly`, exports only"))
  if (inventory === undefined) throw new Error("Approved rly export inventory is missing")

  return [...inventory.matchAll(/`(\.[^`]*)`/g)]
    .flatMap((match) => (match[1] === undefined ? [] : [match[1]]))
    .sort()
}

const generatedPackageExports = (): ReadonlyArray<string> => {
  const rendered: unknown = JSON.parse(renderPackageJson(componentManifest, {}))
  if (!isRecord(rendered) || !isRecord(rendered.exports)) {
    throw new Error("Generated rly package exports are missing")
  }

  return Object.keys(rendered.exports).sort()
}

const approvedDesignSource = TypeScript.sys.readFile(
  new URL("../../../../.specs/control-center/design.md", import.meta.url).pathname
)
if (approvedDesignSource === undefined) throw new Error("Approved Control Center design is missing")

const exportInventoryDrift = (
  approved: ReadonlyArray<string>,
  generated: ReadonlyArray<string>
) => ({
  missing: generated.filter((entry) => !approved.includes(entry)),
  unexpected: approved.filter((entry) => !generated.includes(entry))
})

const buttonRegistryMetadata = componentManifest.registryMetadata.Button
if (buttonRegistryMetadata === undefined) throw new Error("Button registry metadata is missing")

describe("component manifest contract", () => {
  it("names EntityTable presentation axes after their public props", () => {
    expect(componentManifest.components.find((component) => component.name === "EntityTable")?.variants).toEqual([
      { defaultValue: "default", name: "density", values: ["default", "compact"] },
      { defaultValue: "section", name: "headingSize", values: ["section", "card"] }
    ])
  })
  it("keeps the approved design export inventory aligned with generated package exports", () => {
    expect(exportInventoryDrift(designExportInventory(approvedDesignSource), generatedPackageExports())).toEqual({
      missing: [],
      unexpected: []
    })
  })

  it("detects a missing design export while accepting inventory reordering", () => {
    const generated = generatedPackageExports()
    const withoutSearch = designExportInventory(approvedDesignSource).filter(
      (entry) => entry !== "./registry/search.json"
    )

    expect(exportInventoryDrift(withoutSearch, generated)).toEqual({
      missing: ["./registry/search.json"],
      unexpected: []
    })
    expect(exportInventoryDrift([...generated].reverse(), generated)).toEqual({
      missing: [],
      unexpected: []
    })
  })

  it("renders deterministically when entries and components are reordered", () => {
    const reordered: ComponentManifest = {
      ...manifestWithEntries([...componentManifest.entries].reverse()),
      components: [...componentManifest.components].reverse()
    }

    expect([...renderContract(reordered)]).toEqual([...renderContract(componentManifest)])
  })

  it("projects manifest-owned component styles in deterministic build order", () => {
    const manifest: ComponentManifest = {
      ...componentManifest,
      components: componentManifest.components.map((component): ComponentRecord => {
        if (component.name === "GlobalStyles") {
          return { ...component, styles: ["src/foundations/Zebra.module.css"] }
        }
        if (component.name === "Icon") {
          return { ...component, styles: ["src/foundations/Alpha.module.css"] }
        }
        return component
      })
    }

    expect(componentStyleSources(manifest)).toEqual([
      "src/diff/bounded/BoundedDiffCodeView.module.css",
      "src/diff/DiffCodeView.module.css",
      "src/diff/DiffFileTree.module.css",
      "src/diff/DiffFinding.module.css",
      "src/diff/DiffHeader.module.css",
      "src/diff/DiffWorkbench.module.css",
      "src/foundations/Alpha.module.css",
      "src/foundations/Zebra.module.css",
      "src/patterns/AgentContextButton.module.css",
      "src/patterns/AgentDrawer.module.css",
      "src/patterns/AgentJob.module.css",
      "src/patterns/AgentProposal.module.css",
      "src/patterns/AgentThread.module.css",
      "src/patterns/CollaboratorGroup.module.css",
      "src/patterns/DecisionBar.module.css",
      "src/patterns/EntityShell.module.css",
      "src/patterns/EntityTable.module.css",
      "src/patterns/EvidenceStamp.module.css",
      "src/patterns/FreshnessStamp.module.css",
      "src/patterns/GovernedActionReview.module.css",
      "src/patterns/Hero.module.css",
      "src/patterns/PeopleStrip.module.css",
      "src/patterns/Person.module.css",
      "src/patterns/Region.module.css",
      "src/patterns/RelationshipChain.module.css",
      "src/patterns/RelationshipTable.module.css",
      "src/patterns/RelayComposer.module.css",
      "src/patterns/RelayDecision.module.css",
      "src/patterns/RelayDock.module.css",
      "src/patterns/RelayFindings.module.css",
      "src/patterns/RelayLauncher.module.css",
      "src/patterns/RelayMark.module.css",
      "src/patterns/RelayPanel.module.css",
      "src/patterns/RelaySetup.module.css",
      "src/patterns/RelayTranscript.module.css",
      "src/patterns/ReleasePreview.module.css",
      "src/patterns/ReleaseRelay.module.css",
      "src/patterns/ReleaseRow.module.css",
      "src/patterns/ServiceMark.module.css",
      "src/patterns/StageRail.module.css",
      "src/patterns/TimelineRow.module.css",
      "src/patterns/Verdict.module.css",
      "src/patterns/WorksetCard.module.css",
      "src/primitives/Avatar.module.css",
      "src/primitives/Button.module.css",
      "src/primitives/ChartLegend.module.css",
      "src/primitives/Dialog.module.css",
      "src/primitives/Divider.module.css",
      "src/primitives/Field.module.css",
      "src/primitives/IconButton.module.css",
      "src/primitives/LimitTrack.module.css",
      "src/primitives/Notice.module.css",
      "src/primitives/Select.module.css",
      "src/primitives/Sheet.module.css",
      "src/primitives/Skeleton.module.css",
      "src/primitives/StackedBars.module.css",
      "src/primitives/StateLabel.module.css",
      "src/primitives/StatePanel.module.css",
      "src/primitives/Surface.module.css",
      "src/primitives/Tabs.module.css",
      "src/primitives/Text.module.css",
      "src/primitives/ThemeSelect.module.css",
      "src/primitives/ToggleGroup.module.css",
      "src/primitives/TrackKey.module.css"
    ])
  })

  it("projects every component stylesheet from the checked-in manifest", () => {
    expect(componentStyleSources(componentManifest)).toEqual([
      "src/diff/bounded/BoundedDiffCodeView.module.css",
      "src/diff/DiffCodeView.module.css",
      "src/diff/DiffFileTree.module.css",
      "src/diff/DiffFinding.module.css",
      "src/diff/DiffHeader.module.css",
      "src/diff/DiffWorkbench.module.css",
      "src/patterns/AgentContextButton.module.css",
      "src/patterns/AgentDrawer.module.css",
      "src/patterns/AgentJob.module.css",
      "src/patterns/AgentProposal.module.css",
      "src/patterns/AgentThread.module.css",
      "src/patterns/CollaboratorGroup.module.css",
      "src/patterns/DecisionBar.module.css",
      "src/patterns/EntityShell.module.css",
      "src/patterns/EntityTable.module.css",
      "src/patterns/EvidenceStamp.module.css",
      "src/patterns/FreshnessStamp.module.css",
      "src/patterns/GovernedActionReview.module.css",
      "src/patterns/Hero.module.css",
      "src/patterns/PeopleStrip.module.css",
      "src/patterns/Person.module.css",
      "src/patterns/Region.module.css",
      "src/patterns/RelationshipChain.module.css",
      "src/patterns/RelationshipTable.module.css",
      "src/patterns/RelayComposer.module.css",
      "src/patterns/RelayDecision.module.css",
      "src/patterns/RelayDock.module.css",
      "src/patterns/RelayFindings.module.css",
      "src/patterns/RelayLauncher.module.css",
      "src/patterns/RelayMark.module.css",
      "src/patterns/RelayPanel.module.css",
      "src/patterns/RelaySetup.module.css",
      "src/patterns/RelayTranscript.module.css",
      "src/patterns/ReleasePreview.module.css",
      "src/patterns/ReleaseRelay.module.css",
      "src/patterns/ReleaseRow.module.css",
      "src/patterns/ServiceMark.module.css",
      "src/patterns/StageRail.module.css",
      "src/patterns/TimelineRow.module.css",
      "src/patterns/Verdict.module.css",
      "src/patterns/WorksetCard.module.css",
      "src/primitives/Avatar.module.css",
      "src/primitives/Button.module.css",
      "src/primitives/ChartLegend.module.css",
      "src/primitives/Dialog.module.css",
      "src/primitives/Divider.module.css",
      "src/primitives/Field.module.css",
      "src/primitives/IconButton.module.css",
      "src/primitives/LimitTrack.module.css",
      "src/primitives/Notice.module.css",
      "src/primitives/Select.module.css",
      "src/primitives/Sheet.module.css",
      "src/primitives/Skeleton.module.css",
      "src/primitives/StackedBars.module.css",
      "src/primitives/StateLabel.module.css",
      "src/primitives/StatePanel.module.css",
      "src/primitives/Surface.module.css",
      "src/primitives/Tabs.module.css",
      "src/primitives/Text.module.css",
      "src/primitives/ThemeSelect.module.css",
      "src/primitives/ToggleGroup.module.css",
      "src/primitives/TrackKey.module.css"
    ])
  })

  it("rejects component styles owned by more than one manifest record", () => {
    const manifest: ComponentManifest = {
      ...componentManifest,
      components: componentManifest.components.map((component): ComponentRecord =>
        component.name === "GlobalStyles" || component.name === "Icon"
          ? { ...component, styles: ["src/foundations/Shared.module.css"] }
          : component
      )
    }

    expect(() => componentStyleSources(manifest)).toThrow("Duplicate component style")
  })

  it("rejects duplicate entry identities", () => {
    const root = componentManifest.entries.find(({ id }) => id === "root")
    if (root === undefined) throw new Error("Fixture root entry is missing")

    expect(() => validateManifest(manifestWithEntries([...componentManifest.entries, root]))).toThrow(
      "Duplicate entry id"
    )
  })

  it("rejects identities shared by module and asset entries", () => {
    expect(() =>
      validateManifest({
        ...componentManifest,
        assets: componentManifest.assets.map((asset) => ({ ...asset, id: "tokens" }))
      })
    ).toThrow("Duplicate entry id")
  })

  it("rejects aggregate cycles", () => {
    const entries = componentManifest.entries.map((entry) =>
      entry.id === "root" ? ({ ...entry, aggregates: ["root"] } satisfies ModuleEntry) : entry
    )

    expect(() => validateManifest(manifestWithEntries(entries))).toThrow("Aggregate cycle")
  })

  it("rejects variant defaults outside their values", () => {
    const manifest: ComponentManifest = {
      ...componentManifest,
      registryMetadata: { Button: buttonRegistryMetadata },
      components: [
        {
          category: "primitive",
          exports: [{ kind: "value", name: "Button" }],
          name: "Button",
          publicEntry: "primitives",
          registry: true,
          source: "src/primitives/button.tsx",
          status: "stable",
          styles: [],
          variants: [{ defaultValue: "quiet", name: "tone", values: ["strong"] }],
          visual: {
            story: "stories/primitives/Button.stories.tsx",
            storyId: "primitives-button",
            tests: ["test/primitives/Button.test.tsx"]
          }
        }
      ]
    }

    expect(() => validateManifest(manifest)).toThrow("Invalid default")
  })

  it("generates named value and type exports from component records", () => {
    const manifest: ComponentManifest = {
      ...componentManifest,
      registryMetadata: { Button: buttonRegistryMetadata },
      components: [
        {
          category: "primitive",
          exports: [
            { kind: "type", name: "ButtonProps" },
            { kind: "value", name: "Button" }
          ],
          name: "Button",
          publicEntry: "primitives",
          registry: true,
          source: "src/primitives/button.tsx",
          status: "stable",
          styles: ["src/primitives/button.css"],
          variants: [],
          visual: {
            story: "stories/primitives/Button.stories.tsx",
            storyId: "primitives-button",
            tests: ["test/primitives/Button.test.tsx"]
          }
        }
      ]
    }

    expect(renderContract(manifest).get("src/primitives/index.ts")).toContain(
      "export { Button } from \"./button.js\"\nexport type { ButtonProps } from \"./button.js\""
    )
  })

  it("detects missing records and undeclared component sources", () => {
    const files = [
      ...componentManifest.entries.map(({ source }) => source),
      ...componentManifest.assets.map(({ source }) => source),
      ...componentManifest.components.flatMap(({ source, styles }) => [source, ...styles])
    ]

    expect(
      findSourceDrift(componentManifest, [...files, "src/primitives/undeclared.tsx", "src/primitives/undeclared.css"])
    ).toEqual({
      missing: [],
      unexpected: ["src/primitives/undeclared.css", "src/primitives/undeclared.tsx"]
    })
    expect(
      findSourceDrift(
        componentManifest,
        files.filter((file) => file !== "src/primitives/index.ts")
      )
    ).toEqual({
      missing: ["src/primitives/index.ts"],
      unexpected: []
    })
  })

  it("replaces handwritten package exports with the manifest projection", () => {
    const rendered: unknown = JSON.parse(
      renderPackageJson(componentManifest, { name: "@knpkv/rly", exports: { ".": "stale" } })
    )

    expect(rendered).toMatchObject({
      name: "@knpkv/rly",
      exports: {
        ".": {
          import: "./dist/index.js",
          types: "./dist/dts/index.d.ts"
        },
        "./styles.css": "./dist/styles.css"
      }
    })
  })

  it("accepts publisher rewrites outside the manifest-owned exports", () => {
    const generated: unknown = JSON.parse(renderPackageJson(componentManifest, { name: "@knpkv/rly" }))
    if (!isRecord(generated)) throw new Error("Generated rly package manifest is missing")

    const publisherSource = JSON.stringify({
      ...generated,
      dependencies: { react: "https://pkg.pr.new/react@preview" },
      version: "0.0.0-preview-deadbeef"
    })
    const publisherManifest: unknown = JSON.parse(publisherSource)
    if (!isRecord(publisherManifest)) throw new Error("Publisher package manifest is missing")

    expect(publisherSource.endsWith("\n")).toBe(false)
    expect(packageExportsMatch(componentManifest, publisherManifest)).toBe(true)

    if (!isRecord(generated.exports)) throw new Error("Generated rly exports are missing")
    const reorderedExports = EffectRecord.fromEntries(Object.entries(generated.exports).reverse())
    expect(packageExportsMatch(componentManifest, { ...generated, exports: reorderedExports })).toBe(true)
    expect(packageExportsMatch(componentManifest, { ...generated, exports: { ".": "stale" } })).toBe(false)
  })

  it("projects exact repository paths for the fail-safe visual classifier", () => {
    const manifest: ComponentManifest = {
      ...componentManifest,
      registryMetadata: { Button: buttonRegistryMetadata },
      components: [
        {
          category: "primitive",
          exports: [{ kind: "value", name: "Button" }],
          name: "Button",
          publicEntry: "primitives",
          registry: true,
          source: "src/primitives/Button.tsx",
          status: "stable",
          styles: ["src/primitives/Button.module.css"],
          variants: [],
          visual: {
            coverageStoryIds: ["primitives-button--states"],
            story: "stories/primitives/Button.stories.tsx",
            storyId: "primitives-button",
            tests: ["test/primitives/Button.test.tsx"]
          }
        }
      ]
    }

    expect(JSON.parse(renderVisualCatalog(manifest))).toEqual({
      components: [
        {
          name: "Button",
          paths: {
            source: "packages/rly/src/primitives/Button.tsx",
            story: "packages/rly/stories/primitives/Button.stories.tsx",
            styles: ["packages/rly/src/primitives/Button.module.css"],
            tests: ["packages/rly/test/primitives/Button.test.tsx"]
          },
          storyId: "primitives-button",
          storyIds: ["primitives-button", "primitives-button--states"]
        }
      ],
      schemaVersion: 1
    })
  })
})
