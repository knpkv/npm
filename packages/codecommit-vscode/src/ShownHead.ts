import * as Option from "effect/Option"

/**
 * The head approval is pinned to, after the changed-files view lists the checkout again.
 *
 * The first listing pins its head. Later listings run whenever VS Code asks for the tree, including
 * after another open moved the checkout to a newer head: those keep the old pin (`Held`), so approve
 * is refused with `ReviewedHeadChangedError` until the reviewer acknowledges the new head. The
 * refusal itself relists with `acknowledged: true`, which moves the pin.
 */
export type PinAfterListing =
  | { readonly _tag: "Pinned"; readonly head: string }
  | { readonly _tag: "Held"; readonly pinned: string; readonly listed: string }

export const pinAfterListing = (input: {
  readonly pinned: Option.Option<string>
  readonly listed: string
  readonly acknowledged: boolean
}): PinAfterListing =>
  Option.match(input.pinned, {
    onNone: () => ({ _tag: "Pinned", head: input.listed }),
    onSome: (pinned) =>
      pinned === input.listed || input.acknowledged
        ? { _tag: "Pinned", head: input.listed }
        : { _tag: "Held", pinned, listed: input.listed }
  })
