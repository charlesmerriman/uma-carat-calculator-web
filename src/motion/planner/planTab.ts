import { EASE_OUT, canPlay } from "../play"
import { onceAnswered } from "../timeline/onceAnswered"

/**
 * THE LINE OVER THE OPEN PLAN'S TAB slides to the tab that was opened (Full only).
 * The tabs are right already: a line of its own travels over them, and the open
 * tab's stays out of sight until it lands.
 */

const SLIDE_MS = 320

const openTab = (tabs: HTMLElement): HTMLElement | null => {
	const tab = tabs.querySelector<HTMLElement>("[aria-current=true]")
	// On a phone there is one dropdown in the place of the tabs.
	return tab && tab.offsetWidth > 0 ? tab : null
}

let landLast = () => {}

/** Before another plan opens; call what it returns once its tab is drawn as the open one. */
export function beforeOpen(tabs: HTMLElement): () => void {
	const from = openTab(tabs)?.getBoundingClientRect()
	return () => {
		landLast()
		const tab = openTab(tabs)
		if (!from || !tab || !canPlay()) return
		const [to, row] = [tab.getBoundingClientRect(), tabs.getBoundingClientRect()]
		const line = document.createElement("span")
		line.className = "pointer-events-none absolute rounded-t-lg border border-transparent border-t-brand"
		line.setAttribute("aria-hidden", "true")
		const start = `translateX(${from.left - to.left}px) scaleX(${from.width / to.width})`
		Object.assign(line.style, {
			left: `${to.left - row.left}px`, top: `${to.top - row.top}px`, width: `${to.width}px`, height: `${to.height}px`,
			transformOrigin: "0 0", transform: start,
		})
		// Over at once and held, so it costs no frames, and taking it back starts no transition.
		const bare = tab.animate([{ borderTopColor: "transparent" }, { borderTopColor: "transparent" }], { duration: 0, fill: "forwards" })
		tabs.append(line)
		let isOver = false
		const land = () => {
			isOver = true
			bare.cancel()
			line.remove()
		}
		landLast = land
		onceAnswered(() => {
			if (isOver) return
			line.animate([{ transform: start }, { transform: "none" }], { duration: SLIDE_MS, easing: EASE_OUT, fill: "forwards" }).finished.then(land, () => {})
		})
	}
}
