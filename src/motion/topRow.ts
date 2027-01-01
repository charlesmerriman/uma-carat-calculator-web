import { MOVE_MS } from "./play"

/**
 * ON A PHONE THE NAVBAR'S TOP ROW FOLLOWS THE THUMB: it comes down as far as the
 * page is pulled, goes up the same way, and let go halfway it finishes to the
 * nearer end (hooks/useNavbarReveal.ts, which without this has it there or gone).
 *
 * WHAT MOVES. The navbar's box and the few bars pinned under it, each by
 * `translate`, in whole pixels: a part of one would let the page show through
 * between two of them. `--navbar-reveal`, which every one of them reads for its
 * place, is on <html>, and writing it styles the whole page again. So it stays 0
 * while the row is between its ends and is written once the page has come to rest.
 *
 * A bar that isn't pinned yet stands in the page, and only has to give way when
 * the row above reaches it: see `place`.
 */

/** Everything whose sticky `top` reads --navbar-reveal. The PvP page's bars are measured in pixels instead, and its row jumps as it always has. */
const PINNED = "[data-navbar-box], [data-screen-anchor], .enc-head--mast, .enc-finder, .enc-jump, .cmp-anchor, [data-trials-band]"
/** The page has come to rest when it hasn't moved for this long and no finger is on it. */
const REST_MS = 100

interface Bar {
	element: HTMLElement
	/** Where it sticks with the row tucked away. */
	line: number
	/** How far it is moved now. */
	by: number
}

export interface TopRow {
	/** The page moved this far, down being more than 0. */
	moved: (by: number) => void
	/** It is at whichever end is nearer, now. */
	land: () => void
	stop: () => void
}

/** `height` is the row's. `isShown` and `set` are the settled state, which writes the variable. */
export function followTopRow(height: number, isShown: () => boolean, set: (shown: boolean) => void): TopRow {
	/** Null at rest, with every bar where its stylesheet puts it. */
	let bars: Bar[] | null = null
	let shown = 0
	let fingers = 0
	let rest = 0
	let frame = 0

	const place = (next: number) => {
		shown = next
		// All of it read before any of it is written. Nothing here lays the page out again: `translate` doesn't.
		const spots = bars!.map(({ element, line, by }) => {
			const top = element.getBoundingClientRect().top - by
			return Math.round(Math.min(next, Math.max(0, line + next - top)))
		})
		for (const [index, bar] of bars!.entries()) {
			if (spots[index] === bar.by) continue
			bar.by = spots[index]
			bar.element.style.translate = `0 ${bar.by}px`
		}
	}
	const begin = () => {
		shown = isShown() ? height : 0
		// From here on the bars are moved by hand, from where they stick without the row.
		set(false)
		bars = [...document.querySelectorAll<HTMLElement>(PINNED)].flatMap((element) => {
			const { position, top } = getComputedStyle(element)
			return position === "sticky" ? [{ element, line: parseFloat(top), by: 0 }] : []
		})
	}
	const settle = (isOpen: boolean) => {
		cancelAnimationFrame(frame)
		clearTimeout(rest)
		if (!bars) return
		for (const { element } of bars) element.style.translate = ""
		bars = null
		set(isOpen)
	}
	const finish = () => {
		if (!bars || fingers > 0) return
		const [from, to] = [shown, shown * 2 >= height ? height : 0]
		if (from === to) return settle(to > 0)
		let start = 0
		const step = (now: number) => {
			start ||= now
			const left = (1 - Math.min(1, (now - start) / MOVE_MS)) ** 3
			place(Math.round(to + (from - to) * left))
			if (left > 0) frame = requestAnimationFrame(step)
			else settle(to > 0)
		}
		frame = requestAnimationFrame(step)
	}
	const waitForRest = () => {
		clearTimeout(rest)
		rest = window.setTimeout(finish, REST_MS)
	}

	const touch = ({ touches }: TouchEvent) => {
		const had = fingers
		fingers = touches.length
		// Taken again halfway through finishing: it stays where it is, for the thumb to go on with.
		if (fingers > had) cancelAnimationFrame(frame)
		if (fingers === 0) waitForRest()
	}
	const listening = new AbortController()
	for (const type of ["touchstart", "touchend", "touchcancel"] as const) window.addEventListener(type, touch, { passive: true, signal: listening.signal })

	return {
		moved: (by) => {
			cancelAnimationFrame(frame)
			// Another page was opened meanwhile, with bars of its own.
			if (bars?.some(({ element }) => !element.isConnected)) settle(shown * 2 >= height)
			const from = bars ? shown : isShown() ? height : 0
			const next = Math.min(height, Math.max(0, from - by))
			if (next !== from) {
				if (!bars) begin()
				place(next)
			} else if (bars) place(next) // a bar may only just have reached its line
			if (bars) waitForRest()
		},
		land: () => settle(shown * 2 >= height),
		stop: () => {
			listening.abort()
			settle(false)
		},
	}
}
