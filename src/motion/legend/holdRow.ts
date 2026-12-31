/**
 * On a phone the marked umas are a row to swipe. Whoever was just marked or
 * moved comes into view there, with the row moved no further than that takes.
 *
 * Browsers disagree on what such a row does when its cards change: Chrome snaps
 * it again at once and Safari a frame later, under an animation already on its way.
 * So the row doesn't snap until `letGo`, and stands at the start of a card,
 * where it would snap to anyway.
 *
 * Call this BEFORE the cards change: written after, it has the browser lay the page
 * out a second time in the frame that answers the press.
 */
export interface HeldRow {
	/** Once the cards have changed. Gives back how far the row moved for her. */
	show: (card: HTMLElement) => number
	letGo: () => void
}

/** Null when it isn't a row to swipe: the Marked chart's list never scrolls sideways itself. */
export function holdRow(row: HTMLElement | null | undefined): HeldRow | null {
	if (!row || !/auto|scroll/.test(getComputedStyle(row).overflowX)) return null
	const leftBefore = row.scrollLeft
	row.style.scrollSnapType = "none"
	return {
		show: (card) => {
			const cards = [...row.children] as HTMLElement[]
			const last = row.scrollWidth - row.clientWidth
			const startOf = (one: HTMLElement) => Math.min(one.offsetLeft - cards[0].offsetLeft, last)
			const shows = (left: number) => card.offsetLeft - cards[0].offsetLeft + card.offsetWidth <= left + row.clientWidth + 1 && startOf(card) >= left
			const off = (left: number) => Math.abs(left - leftBefore)
			row.scrollLeft = cards.map(startOf).filter(shows).reduce((best, left) => (off(left) < off(best) ? left : best), startOf(card))
			return row.scrollLeft - leftBefore
		},
		letGo: () => { row.style.scrollSnapType = "" },
	}
}
