import { useCallback, useState } from "react"
import type { RefCallback } from "react"
import { flushSync } from "react-dom"

/** Which of a planner row's two layouts are in the page: the card, the table row, or both. */
export interface SheetLayouts {
	card: boolean
	table: boolean
}

export const BOTH_LAYOUTS: SheetLayouts = { card: true, table: true }

/**
 * Which layout the stylesheet is showing. The answer is read off two empty
 * elements in the sheet's container, one shown only with the cards and one only
 * with the table (LayoutProbe), so the width where they trade places keeps its
 * one owner, `@banner-table:`. Working it out here from pixels would need that
 * width, the root font size and the container's padding all over again.
 *
 * Null when they say nothing: jsdom has no stylesheet, so both read as shown.
 */
function shownLayout(probe: HTMLElement): keyof SheetLayouts | null {
	const [card, table] = [...probe.children].map((mark) => getComputedStyle(mark).display !== "none")
	return card === table ? null : card ? "card" : "table"
}

/**
 * Builds a planner row once instead of twice: the layout on show, and not the
 * one the stylesheet hides.
 *
 * The CSS still does the switching. This only decides what is there to be
 * switched to, so the two can't disagree:
 *
 * - When the sheet appears, before its first paint, the hidden layout is taken
 *   out of the page. Where there is nothing to measure (tests), both stay.
 * - When the sheet crosses to the other layout, that one is ADDED and the first
 *   one stays, hidden, as both always were. A tablet turned with a list open or a
 *   note half typed therefore keeps it: taking the old layout out would close
 *   the list, and a field that is taken away never saves (it gets no blur).
 *   Most visits never cross, so most never pay for the second one.
 *
 * The probe's marks go from nothing to 1px wide as they trade places, so the
 * observer runs on a crossing and on no other resize. It runs after layout and
 * before paint, and `flushSync` draws the new rows inside it: without that the
 * sheet would be blank for a frame.
 */
export function useSheetLayouts(): { layouts: SheetLayouts; probeRef: RefCallback<HTMLElement> } {
	const [layouts, setLayouts] = useState(BOTH_LAYOUTS)

	const probeRef = useCallback((probe: HTMLElement | null) => {
		if (!probe) return
		const first = shownLayout(probe)
		// A sheet that has only just appeared: nothing in it has been touched yet.
		setLayouts(first ? { card: first === "card", table: first === "table" } : BOTH_LAYOUTS)
		if (typeof ResizeObserver === "undefined") return

		const observer = new ResizeObserver(() => {
			const now = shownLayout(probe)
			if (!now) return
			flushSync(() => setLayouts((drawn) => (drawn[now] ? drawn : { ...drawn, [now]: true })))
		})
		for (const mark of probe.children) observer.observe(mark)
		return () => observer.disconnect()
	}, [])

	return { layouts, probeRef }
}
