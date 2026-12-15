import { describe, expect, it } from "@effect/vitest"
import * as Cause from "effect/Cause"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Option from "effect/Option"
import * as AsyncResult from "effect/reactivity/AsyncResult"
import * as Atom from "effect/reactivity/Atom"
import * as AtomRegistry from "effect/reactivity/AtomRegistry"
import {
  BranchList,
  listedBranches,
  scannedTemplates,
  settleBranchList,
  settleTemplateScan,
  TemplateScan
} from "../src/tui/create-pr-loads.js"

const template = { filename: "feature.md", title: "feature", content: "## Why" }

describe("create-PR branch list", () => {
  it("lists no branches while loading", () => {
    expect(listedBranches(BranchList.Loading())).toEqual([])
  })

  it("lists the same empty value on every loading render", () => {
    expect(listedBranches(BranchList.Loading())).toBe(listedBranches(BranchList.Loading()))
  })

  it("keeps the list while the request has not started", () => {
    const loading = BranchList.Loading()
    expect(settleBranchList(loading, AsyncResult.initial())).toBe(loading)
  })

  it("loads the branches of a settled request", () => {
    const list = settleBranchList(BranchList.Loading(), AsyncResult.success(["main", "feature"]))
    expect(list).toEqual(BranchList.Loaded({ branches: ["main", "feature"] }))
    expect(listedBranches(list)).toEqual(["main", "feature"])
  })

  it("keeps loading while a new repository's request still holds the previous repository's branches", () => {
    const loading = BranchList.Loading()
    expect(settleBranchList(loading, AsyncResult.success(["previous"], { waiting: true }))).toBe(loading)
  })

  it("keeps loading while the first request is in flight", () => {
    const loading = BranchList.Loading()
    expect(settleBranchList(loading, AsyncResult.initial(true))).toBe(loading)
  })

  it("keeps a loaded list while a request has not settled", () => {
    const loaded = BranchList.Loaded({ branches: ["main"] })
    expect(settleBranchList(loaded, AsyncResult.initial(true))).toBe(loaded)
  })

  it("replaces a loaded list with a newer request's branches", () => {
    expect(settleBranchList(BranchList.Loaded({ branches: ["main"] }), AsyncResult.success(["develop"]))).toEqual(
      BranchList.Loaded({ branches: ["develop"] })
    )
  })

  it("loads no branches from a failed request that still holds another repository's branches", () => {
    const failed = AsyncResult.failure<ReadonlyArray<string>, string>(Cause.fail("boom"), {
      previousSuccess: Option.some(AsyncResult.success(["previous"]))
    })
    expect(settleBranchList(BranchList.Loading(), failed)).toEqual(BranchList.Loaded({ branches: [] }))
  })

  it("keeps loading while a failed request retries", () => {
    const loading = BranchList.Loading()
    expect(settleBranchList(loading, AsyncResult.fail("boom", { waiting: true }))).toBe(loading)
  })

  it("keeps a loaded list while a new request refetches", () => {
    const loaded = BranchList.Loaded({ branches: ["main"] })
    expect(settleBranchList(loaded, AsyncResult.success(["previous"], { waiting: true }))).toBe(loaded)
  })

  it("keeps loading through a real branch atom's second call", () => {
    // listBranchesAtom is an atom fn: a new call first reports the last call's value, marked waiting.
    const branchesOf = Atom.fn((repository: string) =>
      repository === "first" ? Effect.succeed<ReadonlyArray<string>>(["first-main"]) : Effect.never
    )
    const registry = AtomRegistry.make()
    registry.mount(branchesOf)
    registry.set(branchesOf, "first")
    expect(settleBranchList(BranchList.Loading(), registry.get(branchesOf))).toEqual(
      BranchList.Loaded({ branches: ["first-main"] })
    )
    registry.set(branchesOf, "second")
    const loading = BranchList.Loading()
    expect(settleBranchList(loading, registry.get(branchesOf))).toBe(loading)
  })

  it("loads no branches from a failed request", () => {
    expect(settleBranchList(BranchList.Loading(), AsyncResult.fail("boom"))).toEqual(
      BranchList.Loaded({ branches: [] })
    )
  })
})

describe("create-PR template scan", () => {
  it("offers no templates while scanning", () => {
    expect(scannedTemplates(TemplateScan.Scanning())).toEqual([])
  })

  it("settles a finished scan to its templates", () => {
    expect(settleTemplateScan(Exit.succeed([template]))).toEqual(TemplateScan.Scanned({ templates: [template] }))
  })

  it("settles a failed scan as scanned with no templates", () => {
    expect(settleTemplateScan(Exit.fail("unreadable"))).toEqual(TemplateScan.Scanned({ templates: [] }))
    expect(settleTemplateScan(Exit.die("crashed"))).toEqual(TemplateScan.Scanned({ templates: [] }))
  })

  it("offers the scanned templates", () => {
    expect(scannedTemplates(TemplateScan.Scanned({ templates: [template] }))).toEqual([template])
  })
})
