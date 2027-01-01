import { readRow, slideMark, type Row } from "./marks"

/**
 * THE KEY BETWEEN PLACES. The navbar's lit key slides from the place that was
 * open to the one that is: marks.ts, told by the address and not by a press, for
 * a link anywhere on a page can open another place.
 *
 * The copy wears the open tab's classes, so every theme's key is its own shape
 * and colour here without a second set of rules. It sets off in the frame that
 * answers: the next one may be a while, with a whole page being built.
 */

const placeOf = (tab: Element) => (tab as HTMLElement).dataset.navPlace

/** Read before the page changes, while its layout is still good: read after, it would lay the new page out twice. */
export function readPlaces(bar: HTMLElement, open: string): Row | null {
	// Two rows of places, a phone's and a desktop's, one of them hidden.
	const row = [...bar.querySelectorAll<HTMLElement>("[data-nav-row]")].find((one) => one.offsetWidth > 0)
	if (!row) return null
	return readRow(row, [...row.children].find((tab) => placeOf(tab) === open) as HTMLElement | undefined)
}

export function slidePlaceKey(before: Row, to: string): void {
	const opened = [...before.row.children].find((tab) => placeOf(tab) === to)
	if (opened) slideMark(before, opened as HTMLElement, { start: (go) => go() })
}
