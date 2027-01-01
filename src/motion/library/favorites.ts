import silver from "../../assets/uma-frame.svg"
import rainbow from "../../assets/uma-frame-oshi.svg"
import { beforeGlide } from "../glide"
import { canPlay, inWindow, onceShown } from "../play"
import "./favorites.css"

/**
 * YOUR FAVORITES, on the Account page (useFavorites.ts). One just picked is there at
 * once in the silver frame every uma has, and the rainbow is drawn round it from the
 * top left corner, with a short gleam where the line closes. One made the picture goes
 * to the front and the ones before her move back a place. Never both for one change.
 *
 * Her real frame is the rainbow one all along and is not touched: a silver one lies
 * over it and is what goes, along the line. So cut off halfway it is simply finished.
 */

const ROUND: KeyframeAnimationOptions = { duration: 780, easing: "cubic-bezier(0.5, 0, 0.25, 1)", fill: "both" }
const GLEAM: KeyframeAnimationOptions = { duration: 420, easing: "ease-out" }
const GLIDE_MS = 340

const SVG = "http://www.w3.org/2000/svg"
function make(tag: string, attributes: Record<string, string | number>, ...inside: Element[]): SVGElement {
	const element = document.createElementNS(SVG, tag)
	for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value))
	element.append(...inside)
	return element
}
/** The frames' own 762 square, and the middle of their 24 unit band. */
const SIDE = { width: 762, height: 762, preserveAspectRatio: "none" }
const BAND = { x: 12, y: 12, width: 738, height: 738, rx: 72, fill: "none", stroke: "#fff", pathLength: 1000 }

let made = 0
/** The one on her way to the front, back to how every tile is. */
let putDown = () => {}

function drawRainbow(frame: HTMLElement): void {
	const id = `favorite-line-${++made}`
	const line = make("rect", { ...BAND, "stroke-width": 40, "stroke-dasharray": "1000 1100" })
	const mask = make("mask", { id, maskUnits: "userSpaceOnUse", x: -20, y: -20, width: 802, height: 802 }, line)
	const cover = make("image", { ...SIDE, href: silver, mask: `url(#${id})` })
	const head = make("rect", { ...BAND, "stroke-width": 20, "stroke-linecap": "round", "stroke-dasharray": "26 2000", "stroke-dashoffset": 26, opacity: 0 })
	const gleam = make("image", { ...SIDE, href: rainbow, class: "favorite-frame__gleam" })
	const box = make("svg", { viewBox: "0 0 762 762", class: "favorite-frame", "aria-hidden": "true" }, mask, cover, head, gleam)
	// Over the frame and under her ears.
	frame.insertBefore(box, frame.querySelector(".uma-frame__over"))
	onceShown(() => {
		// The dash moves off along the frame, and the silver with it.
		const drawn = line.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -1000 }], ROUND)
		head.animate([{ strokeDashoffset: 26, opacity: 1 }, { opacity: 1, offset: 0.93 }, { strokeDashoffset: -974, opacity: 0 }], ROUND)
		drawn.finished.then(() => {
			cover.remove()
			frame.animate([{ transform: "none" }, { transform: "scale(1.06)", offset: 0.35 }, { transform: "none" }], { duration: 320, easing: "ease-out" })
			return gleam.animate([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], GLEAM).finished
		}).finally(() => box.remove()).catch(() => {})
	})
}

/** Before the favorites change; call what it returns once the new ones are drawn, before the browser paints. */
export function beforeFavorites(list: HTMLElement): () => void {
	// A tile keeps its element wherever it goes, so its element is its name.
	const was = [...list.children] as HTMLElement[]
	const names = new Map(was.map((tile, at) => [tile, String(at)]))
	const named = (tiles: HTMLElement[]) => tiles.flatMap((tile) => { const name = names.get(tile); return name ? [[name, tile] as const] : [] })
	const glide = beforeGlide(named(was))
	return () => {
		putDown()
		if (!canPlay()) return
		const now = [...list.children] as HTMLElement[]
		const picked = now.find((tile) => !names.has(tile) && tile.querySelector(".uma-frame[data-oshi]"))
		const frame = picked?.querySelector<HTMLElement>(".uma-frame[data-oshi]")
		if (frame) {
			if (inWindow(frame.getBoundingClientRect())) drawRainbow(frame)
			return
		}
		const first = now[0]
		const isNew = first && was[0] !== first
		// In front of the ones she passes, who'd show through her tile: it stands on the card's own colour meanwhile.
		// Read before anything moves, or the page would be styled twice.
		const card = list.closest("section")
		const under = isNew && card ? `linear-gradient(${getComputedStyle(first).backgroundColor} 0 0), ${getComputedStyle(card).backgroundColor}` : ""
		glide(named(now), { duration: GLIDE_MS })
		if (!isNew) return
		const down = () => { first.style.zIndex = first.style.background = "" }
		putDown = down
		first.style.zIndex = "1"
		first.style.background = under
		// Asked a few frames later: the question alone styles the page again, in the frame that answers the press.
		onceShown(() => void Promise.allSettled(first.getAnimations().map(({ finished }) => finished)).then(down))
	}
}
