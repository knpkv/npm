import * as Data from "effect/Data"
import * as Exit from "effect/Exit"
import * as AsyncResult from "effect/reactivity/AsyncResult"
import type { PRTemplate } from "./utils/prTemplates.js"

/**
 * The create-PR dialog's branch list: loading after a repository is picked,
 * loaded once the branch request settles. The dialog starts as an empty
 * loaded list.
 */
export type BranchList = Data.TaggedEnum<{
  Loading: {}
  Loaded: { readonly branches: ReadonlyArray<string> }
}>

export const BranchList = Data.taggedEnum<BranchList>()

/** One empty list, so a loading dialog hands its memos the same value every render. */
const noBranches: ReadonlyArray<string> = []

/** The branches to list and count: none while loading. */
export const listedBranches = (list: BranchList): ReadonlyArray<string> =>
  BranchList.$is("Loaded")(list) ? list.branches : noBranches

/**
 * Applies a branch request result to the list. An initial or waiting result
 * keeps the list as it is: a new request first reports the previous
 * repository's branches as waiting, and those must not be offered for the
 * repository just picked. A settled success loads its branches. A failure
 * loads none: it still carries the last success, and that may be another
 * repository's.
 */
export const settleBranchList = <E>(
  list: BranchList,
  result: AsyncResult.AsyncResult<ReadonlyArray<string>, E>
): BranchList =>
  AsyncResult.isInitial(result) || AsyncResult.isWaiting(result)
    ? list
    : BranchList.Loaded({ branches: AsyncResult.isSuccess(result) ? result.value : noBranches })

/**
 * The create-PR dialog's `.prs/*.md` templates: scanning on open, then
 * scanned. A failed scan counts as scanned with no templates.
 */
export type TemplateScan = Data.TaggedEnum<{
  Scanning: {}
  Scanned: { readonly templates: ReadonlyArray<PRTemplate> }
}>

export const TemplateScan = Data.taggedEnum<TemplateScan>()

const noTemplates: ReadonlyArray<PRTemplate> = []

/** The templates to offer: none while scanning. */
/** Applies a finished scan: its templates, or none when the scan failed. */
export const settleTemplateScan = <E>(exit: Exit.Exit<ReadonlyArray<PRTemplate>, E>): TemplateScan =>
  TemplateScan.Scanned({ templates: Exit.isSuccess(exit) ? exit.value : noTemplates })

export const scannedTemplates = (scan: TemplateScan): ReadonlyArray<PRTemplate> =>
  TemplateScan.$is("Scanned")(scan) ? scan.templates : noTemplates
