/**
 * Keep what the reader is looking at where it is while the Timeline's rows
 * change height (AdminJpDates.tsx: on a narrow screen a JP line makes a row a
 * line taller, and a hundred rows above the reader add up to screens).
 *
 * Some browsers do this themselves (scroll anchoring); Safari doesn't. So the
 * row at the top of the screen is measured before the change, and any distance
 * it has moved is scrolled away before the next paint. Checked on a second
 * frame too: a browser that also corrected would otherwise leave it moved twice.
 */

const FRAMES = 2

/** What scrolls `element`: the app shell's own box on a computer, the document on a phone. */
function scrollerOf(element: Element): Element {
	for (let box = element.parentElement; box; box = box.parentElement) {
		if (box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY)) return box
	}
	return document.scrollingElement ?? document.documentElement
}

/** Runs `change`, which redraws the Timeline, without moving the row at the top of the screen. */
export function holdPlace(change: () => void): void {
	// Half a screen down is clear of the navbar and the pinned controls, whatever their height.
	const line = window.innerHeight / 2
	const row = [...document.querySelectorAll("[data-row-key] .tl-anchor")]
		.find((element) => element.getBoundingClientRect().bottom > line)
	const scroller = row && scrollerOf(row)
	const top = row?.getBoundingClientRect().top ?? 0
	// At the very top nothing is above the reader to hold still, and the page must not open scrolled.
	const atTop = !scroller || scroller.scrollTop <= 0
	change()
	if (!row || atTop) return
	let left = FRAMES
	const correct = () => {
		if (!row.isConnected) return
		scroller.scrollTop += row.getBoundingClientRect().top - top
		if (--left > 0) requestAnimationFrame(correct)
	}
	requestAnimationFrame(correct)
}
