import { canPlay } from "./play"
import "./placeKey.css"

/**
 * THE KEY BETWEEN PLACES. The navbar's lit key slides from the place that was
 * open to the one that is. The bar is already right when this starts: a copy of
 * the key travels under the names, and the two tabs' own keys stay out of sight
 * until it lands. Pressed again halfway, it sets off from where it is.
 *
 * The copy wears the open tab's classes, so every theme's key is its own shape
 * and colour here without a second set of rules. It is stretched to the first
 * tab's width with `transform` alone, so its corners are a little off while it
 * moves: correcting them would repaint the bar on every frame, while the page
 * behind it is still being built.
 */

const SLIDE_MS = 300
/** Goes a touch past the tab and settles back. */
const EASE = "cubic-bezier(0.3, 1.25, 0.5, 1)"

interface Spot {
	left: number
	width: number
}

interface Slide {
	row: Element
	from: Spot
	to: Spot
	travel: Animation
	stop: () => void
}

let running: Slide | null = null

/** Where the key is now, from the timing alone: asking the page would lay it out. */
function spotNow({ from, to, travel }: Slide): Spot {
	const progress = travel.effect?.getComputedTiming().progress ?? 1
	return { left: from.left + (to.left - from.left) * progress, width: from.width + (to.width - from.width) * progress }
}

/** A tab without its key. It ends at once and holds, so it costs no frames, and taking it back starts no transition. */
const bare = (tab: HTMLElement) =>
	tab.animate(
		{ backgroundColor: ["transparent", "transparent"], backgroundImage: ["none", "none"], borderColor: ["transparent", "transparent"], boxShadow: ["none", "none"] },
		{ duration: 0, fill: "forwards" }
	)

/** Every tab on the screen, by its place, and the corner its key is placed from. */
export interface Places {
	tabs: Map<string, { tab: HTMLElement; box: DOMRect }>
	corner: DOMRect
}

/** Read before the page changes, while its layout is still good: read after, it would lay the new page out twice. */
export function readPlaces(bar: HTMLElement): Places | null {
	const drawn = [...bar.querySelectorAll<HTMLElement>("[data-nav-place]")].filter((tab) => tab.offsetWidth > 0)
	const frame = drawn[0]?.offsetParent
	if (!frame) return null
	return {
		tabs: new Map(drawn.map((tab) => [tab.dataset.navPlace ?? "", { tab, box: tab.getBoundingClientRect() }])),
		corner: frame.getBoundingClientRect(),
	}
}

export function slidePlaceKey({ tabs, corner }: Places, from: string, to: string): void {
	const last = running
	const was = last && spotNow(last)
	last?.stop()
	const [left, opened] = [tabs.get(from), tabs.get(to)]
	const row = opened?.tab.parentElement
	if (!canPlay() || !left || !opened || !row) return
	const end = opened.box
	const sets = last?.row === row && was ? was : { left: left.box.left, width: left.box.width }

	const key = document.createElement("span")
	key.className = `${opened.tab.className} place-key`
	key.setAttribute("aria-hidden", "true")
	Object.assign(key.style, {
		left: `${end.left - corner.left}px`,
		top: `${end.top - corner.top}px`,
		width: `${end.width}px`,
		height: `${end.height}px`,
	})
	row.append(key)
	const hidden = [bare(left.tab), bare(opened.tab)]
	const travel = key.animate(
		[{ transform: `translateX(${sets.left - end.left}px) scaleX(${sets.width / end.width})` }, { transform: "none" }],
		{ duration: SLIDE_MS, easing: EASE }
	)
	const slide: Slide = {
		row,
		from: sets,
		to: { left: end.left, width: end.width },
		travel,
		stop: () => {
			if (running === slide) running = null
			for (const one of [...hidden, travel]) one.cancel()
			key.remove()
		},
	}
	running = slide
	travel.finished.then(slide.stop, () => {})
}
