import { afterAnswer, canPlay } from "../play"

/**
 * THE PICKER SHEET (components/PickerSheet.tsx) comes up from the bottom edge, goes back
 * up after a short pull and leaves with the speed it was let go at (hooks/useSheetPull.ts).
 * The sheet is the part inside the frame that follows the phone's keyboard, never the frame.
 * The dimming behind it is half of the same movement: both read how far down it is.
 */

/** The curve of a phone's own sheets. */
const LIKE_A_PHONE = "cubic-bezier(0.32, 0.72, 0, 1)"
const RISE_MS = 340
const BACK_MS = 280
const LEAVE_MS = 230

function go(dim: HTMLElement, sheet: HTMLElement, from: number, to: number, how: KeyframeAnimationOptions): Animation {
	const tall = sheet.offsetHeight || 1
	dim.animate([{ opacity: 1 - from / tall }, { opacity: 1 - to / tall }], how)
	return sheet.animate([{ transform: `translateY(${from}px)` }, { transform: `translateY(${to}px)` }], how)
}

/**
 * As it opens, in a layout effect. Neither is seen in the frame that answers the tap, and they set off
 * in the next: their own layers would hold that one up. Not seen, and not below the window: WebKit draws
 * a sheet that has only just come in where it will be, whatever `transform` says. By its own height and never
 * measured, which would lay the page out once more. Returns how to call it off.
 */
export function rise(dim: HTMLElement, sheet: HTMLElement): (() => void) | undefined {
	if (!canPlay()) return
	sheet.style.opacity = dim.style.opacity = "0"
	return afterAnswer(() => {
		sheet.style.opacity = dim.style.opacity = ""
		const how = { duration: RISE_MS, easing: LIKE_A_PHONE }
		dim.animate([{ opacity: 0 }, { opacity: 1 }], how)
		sheet.animate([{ transform: "translateY(100%)" }, { transform: "none" }], how)
	})
}

/** Let go too soon: back up from `from` pixels down. */
export function goBack(dim: HTMLElement, sheet: HTMLElement, from: number): void {
	if (canPlay()) go(dim, sheet, from, 0, { duration: BACK_MS, easing: LIKE_A_PHONE })
}

/** Pulled away: the rest of the way down, never slower than the finger was (pixels a millisecond). */
export function leave(dim: HTMLElement, sheet: HTMLElement, from: number, speed: number): Promise<unknown> {
	if (!canPlay()) return Promise.resolve()
	const rest = Math.max(0, sheet.offsetHeight - from)
	const duration = Math.min(LEAVE_MS, rest / Math.max(speed, 0.1))
	return go(dim, sheet, from, sheet.offsetHeight, { duration, easing: "cubic-bezier(0.25, 0.45, 0.6, 1)", fill: "forwards" }).finished.catch(() => {})
}
