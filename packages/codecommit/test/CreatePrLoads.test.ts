import { describe, expect, it } from "@effect/vitest"
import * as AsyncResult from "effect/reactivity/AsyncResult"
import {
  BranchList,
  listedBranches,
  scannedTemplates,
  settleBranchList,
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

  it("loads the branches a refetching request still holds", () => {
    expect(settleBranchList(BranchList.Loading(), AsyncResult.success(["previous"], { waiting: true }))).toEqual(
      BranchList.Loaded({ branches: ["previous"] })
    )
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

  it("offers the scanned templates", () => {
    expect(scannedTemplates(TemplateScan.Scanned({ templates: [template] }))).toEqual([template])
  })
})
