/**
 * The gallery's own looks that the shared pieces (pieces.css) don't cover.
 */

import type { GalleryPoster } from "../../../types/gallery"

/**
 * Team Trials' own buttons (it keeps its look, so not the shared .btn). Also
 * drawn on links, hence `not-disabled:` rather than `enabled:`, which only
 * matches form controls.
 */
export const ACTION_BUTTON =
	"flex items-center gap-1.5 rounded-md border border-gray-600 px-3 py-1.5 text-sm font-medium text-gray-100 transition not-disabled:hover:border-brand not-disabled:hover:text-brand disabled:cursor-not-allowed disabled:opacity-50"

/** A choice in a filter's dialog: the applied one wears the brand border, the way OshiPicker marks the uma already in a slot. */
export function choiceClass(current: boolean): string {
	return `min-w-0 rounded-lg border transition ${
		current ? "border-brand bg-brand/10" : "border-gray-600 bg-gray-700/50 hover:border-gray-500 hover:bg-gray-700"
	}`
}

/** A post's panel, in a list and opened: a supporter's quiet foil, or the plain card. Its other looks are the `data-gallery-style` edge beside it. */
export function postPanel(look: GalleryPoster["gallery_style"]): string {
	return look === "ssr" ? "ssr-panel ssr-panel--quiet rounded-xl border" : "card-panel"
}
