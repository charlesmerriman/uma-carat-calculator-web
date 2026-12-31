import { afterAnswer, canPlay, inWindow } from "../play"
import "./colourIn.css"

/**
 * THE COLLECTION FILLS WITH COLOUR (useColourIn.ts). A tile pressed by hand
 * takes its colour from the finger outwards; an import's new ones do it one
 * after another, down the window.
 *
 * React has drawn the tile in colour already. Its picture is laid open from a
 * point, with a copy of it in grey behind, so a tile cut off halfway is simply
 * the finished one. All of it is made once the frame that answers the press is on
 * screen: until then the tile is only marked `data-fresh`, which keeps it grey
 * (colourIn.css), and nothing on the page is measured.
 *
 * The opening circle is a clip-path, the one part here that isn't `transform`
 * or `opacity`: the browser paints the tile again in each frame, so it is kept
 * to tiles on screen and to MOST of them.
 */

const OPEN_MS = 480
const LIGHT_MS = 420
const LIGHT_AT = 300
const MARKS_MS = 260
const MARKS_AT = 420
const STEP_MS = 70
/** Past this many on screen the rest are in colour at once. */
const MOST = 24
/** On a slow device several come due while the page is busy: a few a frame, never all in one lump. */
const BUILT_A_FRAME = 2

const EASE = "cubic-bezier(0.3, 0, 0.2, 1)"
/** The "+" in the corner: where the colour comes from when no finger says. */
const CORNER = { x: 80, y: 88 }
/** Past the far corner of an uma whose ears reach out of her frame, from any point of it. */
const WHOLE = 170

interface Point { x: number; y: number }

/** A tile on screen, waiting to open. */
interface Turn {
	id: number
	tile: HTMLElement
	frame: HTMLElement
	/** How faint it is: less so under a mouse. */
	opacity: string
	/** When its turn comes, on the page's clock. */
	due: number
}

const FRAME = ".card-frame, .uma-frame"
/** An uma's stars and potential, a card's spare copies. */
const MARKS = ":scope > .art-badge"

/** What the tile was a moment ago: the same picture, grey and without its diamonds. */
function greyOf(frame: HTMLElement, diamonds: Element | null, opacity: string): HTMLElement {
	const grey = frame.cloneNode(true) as HTMLElement
	grey.style.opacity = opacity
	if (diamonds) grey.lastElementChild?.remove()
	grey.classList.add("colour-grey")
	grey.setAttribute("aria-hidden", "true")
	const [from, copies] = [frame.querySelectorAll("img"), grey.querySelectorAll("img")]
	copies.forEach((copy, index) => {
		// The file on screen, there from the first frame: a copy that picks its own is blank for one.
		copy.removeAttribute("srcset")
		copy.loading = "eager"
		copy.decoding = "sync"
		copy.src = from[index].currentSrc || from[index].src
	})
	return grey
}

function light(): { box: HTMLElement; streak: HTMLElement } {
	const [box, streak] = [document.createElement("span"), document.createElement("span")]
	box.className = "colour-light"
	box.setAttribute("aria-hidden", "true")
	box.append(streak)
	return { box, streak }
}

export function createColouring(list: HTMLElement) {
	let owned: ReadonlySet<number> | null = null
	let isPanelOpen = false
	/** The last press on a tile, until the tile is in colour. */
	let press: { id: number; at: Point } | null = null
	/** New and still grey, and where each one's colour comes from: until its turn comes. */
	const fresh = new Map<number, Point>()
	/** In colour at once, with no fade to pay for: until the last turn is over. */
	const landed: HTMLElement[] = []
	/** An import's that weren't in the window: the panel it came from can be in front of them. */
	const unseen = new Set<number>()
	const running = new Map<number, () => void>()
	let callOff: (() => void) | null = null

	const tilesOf = (ids: { has: (id: number) => boolean }) =>
		[...list.querySelectorAll<HTMLElement>("[data-tile]")].map((tile) => ({ id: Number(tile.dataset.tile), tile })).filter(({ id }) => ids.has(id))

	const onClick = (event: MouseEvent) => {
		const tile = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-tile]") : null
		if (!tile) return
		const box = tile.getBoundingClientRect()
		// A key press has no place.
		const at = event.detail > 0 ? { x: ((event.clientX - box.left) / box.width) * 100, y: ((event.clientY - box.top) / box.height) * 100 } : CORNER
		press = { id: Number(tile.dataset.tile), at }
	}
	list.addEventListener("click", onClick, true)

	const open = ({ id, tile, frame, opacity }: Turn) => {
		const at = fresh.get(id) ?? CORNER
		fresh.delete(id)
		const diamonds = frame.matches(".card-frame") ? frame.lastElementChild : null
		const grey = greyOf(frame, diamonds, opacity)
		const { box, streak } = light()
		const marks = [...(diamonds ? [diamonds] : []), ...tile.querySelectorAll(MARKS)]
		tile.dataset.fresh = "opens"
		tile.prepend(grey)
		tile.append(box)
		const circle = (size: number) => ({ clipPath: `circle(${size}% at ${at.x}% ${at.y}%)` })
		const animations = [
			frame.animate([circle(0), circle(WHOLE)], { duration: OPEN_MS, easing: EASE }),
			// Over as it leaves the picture: further on, it would play where nobody sees it.
			streak.animate([{ transform: "none" }, { transform: "translateX(310%)" }], { duration: LIGHT_MS, delay: LIGHT_AT }),
			...marks.map((mark) => mark.animate(
				[{ transform: "scale(0.6)", opacity: 0 }, { transform: "scale(1.08)", opacity: 1, offset: 0.7 }, { transform: "none", opacity: 1 }],
				{ duration: MARKS_MS, delay: MARKS_AT, easing: "ease-out", fill: "backwards" }
			)),
		]
		const stop = () => {
			if (running.get(id) !== stop) return
			running.delete(id)
			for (const animation of animations) animation.cancel()
			for (const drawn of [grey, box]) drawn.remove()
			delete tile.dataset.fresh
		}
		running.set(id, stop)
		Promise.all(animations.map((animation) => animation.finished)).then(stop, () => {})
	}

	const land = () => {
		for (const tile of landed.splice(0)) if (tile.dataset.fresh === "lands") delete tile.dataset.fresh
	}

	/** Every frame until the last has opened: the ones whose turn it is. */
	const openDue = (turns: Turn[], now: number) => {
		const left = turns.filter(({ id }) => fresh.has(id))
		for (const turn of left.splice(0, Math.min(BUILT_A_FRAME, left.filter(({ due }) => due <= now).length))) open(turn)
		callOff = null
		if (left.length === 0) return land()
		const next = requestAnimationFrame((then) => openDue(left, then))
		callOff = () => cancelAnimationFrame(next)
	}

	/** The answer is on screen: a turn for each one in the window, and the rest are in colour. */
	const start = (now: number) => {
		// Read everything, then start everything: a read after a start would lay the page out again.
		const all = tilesOf(fresh).map(({ id, tile }) => {
			const frame = inWindow(tile.getBoundingClientRect()) ? tile.querySelector<HTMLElement>(FRAME) : null
			return { id, tile, frame, opacity: frame ? getComputedStyle(frame).opacity : "" }
		})
		const turns: Turn[] = []
		for (const { id, tile, frame, opacity } of all) {
			if (frame && turns.length < MOST) {
				turns.push({ id, tile, frame, opacity, due: now + turns.length * STEP_MS })
				continue
			}
			fresh.delete(id)
			if (!frame && isPanelOpen) unseen.add(id)
			tile.dataset.fresh = "lands"
			landed.push(tile)
		}
		openDue(turns, now)
	}

	return {
		/** In a layout effect, whenever what the player owns has changed or the import panel has closed. */
		follow(now: ReadonlyMap<number, { source: string }>, isImporting: boolean): void {
			const before = owned
			owned = new Set(now.keys())
			isPanelOpen = isImporting
			// Taken away again halfway: it is grey, and nothing may lie over it.
			for (const { id, tile } of tilesOf({ has: (id) => fresh.has(id) && !now.has(id) })) {
				fresh.delete(id)
				delete tile.dataset.fresh
			}
			for (const [id, stop] of running) if (!now.has(id)) stop()
			if (!before || !canPlay()) return

			for (const [id, { source }] of now) {
				if (before.has(id)) continue
				if (press?.id === id) {
					fresh.set(id, press.at)
					press = null
				} else if (source === "import") fresh.set(id, CORNER)
			}
			// Once an import: what it brought off screen is in colour when it is scrolled to.
			if (!isImporting) {
				for (const id of unseen) if (now.has(id)) fresh.set(id, CORNER)
				unseen.clear()
			}
			if (fresh.size === 0) return
			for (const { tile } of tilesOf(fresh)) tile.dataset.fresh = "waits"
			callOff?.()
			callOff = afterAnswer(start)
		},

		stop(): void {
			list.removeEventListener("click", onClick, true)
			callOff?.()
			for (const { tile } of tilesOf(fresh)) delete tile.dataset.fresh
			fresh.clear()
			land()
			for (const stop of running.values()) stop()
		},
	}
}
