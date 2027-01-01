import { landMark, readRow, slideMark } from "../marks"

/**
 * THE LINE OVER THE OPEN PLAN'S TAB slides to the tab that was opened: marks.ts,
 * told by the plan that opened, which is a while after the press. Only the line
 * travels. The open tab is a box that joins the sheet under it, and changes at once.
 */

/** Before another plan opens; call what it returns once its tab is drawn as the open one. */
export function beforeOpen(tabs: HTMLElement): () => void {
	const before = readRow(tabs)
	return () => {
		const after = readRow(tabs)
		// On a phone there is one dropdown in the place of the tabs.
		if (!before || !after?.lit) return landMark(tabs)
		const line = document.createElement("span")
		line.className = "pointer-events-none absolute origin-top-left rounded-t-lg border border-transparent border-t-brand"
		slideMark(before, after.lit, {
			mark: line,
			to: after.spots.get(after.lit),
			hide: (_, tab) => [tab.animate([{ borderTopColor: "transparent" }, { borderTopColor: "transparent" }], { duration: 0, fill: "forwards" })],
		})
	}
}
