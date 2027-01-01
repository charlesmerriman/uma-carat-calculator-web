import { copyOf } from "../copy"
import { beforeGlide } from "../glide"
import { EASE_OUT, afterAnswer, canPlay, inWindow } from "../play"

/**
 * A COMPACT ROW GROWS INTO ITS CARD, and folds back (Timeline.tsx, setRowOpen).
 *
 * The new card is in its place from the first frame, buttons and all. What
 * moves is laid over it, inside the card's own wrapper so it scrolls with the
 * page, and is gone when it lands:
 *
 *   the plate      an empty card behind it all, from the size the row had to the
 *                  size it has now, strips and all
 *   the pictures   each one both shapes have, from its old place and size to its
 *                  new one. What travels is the picture of the shape that left: it
 *                  is off the page already and drawn already, where a copy starts
 *                  empty. On the way up to the larger size the card's own file is
 *                  laid over it once it can be shown. The real one under it is
 *                  hidden for as long
 *   the arrow      a still copy while a card folds: the real one is inside the
 *                  row, which is fading in
 *
 * The rows below travel with the plate's edge (glide), the rest of the card
 * fades in. Nothing here scales the card itself, so no words are stretched.
 *
 * The frame that answers the press is the first picture of all this, standing
 * still, and it sets off in the next. Everything that moves gets a layer of its
 * own, and making a dozen of those held the answer up.
 *
 * Pictures are matched by what they already carry: `data-hover-card` names the
 * uma or the card on both shapes, and a banner's art by its section's place.
 */

const OPEN_MS = 380
/** Past this many the pictures fade in with the rest. */
const MOST_PICTURES = 12

const FRAME = ".uma-frame, .card-frame"

/** The parts of a card, top to bottom: a campaign strip, the panel, the strips of events. The arrow and our own copies are not. */
const partsOf = (anchor: HTMLElement) => [...anchor.children].filter((part) => !part.hasAttribute("inert") && !part.hasAttribute("data-row-toggle"))

/** The one box round all of them. */
function boxOf(anchor: HTMLElement): DOMRect {
	const boxes = partsOf(anchor).map((part) => part.getBoundingClientRect()).filter(({ height }) => height > 0)
	if (boxes.length === 0) return anchor.getBoundingClientRect()
	const top = Math.min(...boxes.map((box) => box.top))
	return new DOMRect(boxes[0].left, top, boxes[0].width, Math.max(...boxes.map((box) => box.bottom)) - top)
}

interface Shape {
	/** The card's wrapper. It never moves: the arrow hangs on it. */
	anchor: HTMLElement
	panel: HTMLElement
	pictures: Map<string, HTMLElement>
}

interface Opening {
	/** What is drawn over the row, by the picture it stands for. */
	pictures: Map<string, HTMLElement>
	plate: HTMLElement
	clear: () => void
}

const running = new WeakMap<HTMLElement, Opening>()

function shapeOf(row: HTMLElement): Shape | null {
	const anchor = row.querySelector<HTMLElement>(".tl-mini-anchor")
	// A card still opening has its plate in front of it, which is a copy of a panel.
	const panel = anchor?.querySelector<HTMLElement>(":scope > .tl-card:not([inert])")
	if (!anchor || !panel) return null
	const pictures = new Map<string, HTMLElement>()
	panel.querySelectorAll<HTMLElement>("img.tl-mini-art, img.tl-art").forEach((art, place) => pictures.set(`art:${place}`, art))
	for (const holder of panel.querySelectorAll<HTMLElement>("[data-hover-card]")) {
		const picture = holder.matches(FRAME) ? holder : holder.querySelector<HTMLElement>(FRAME)
		const key = holder.dataset.hoverCard ?? ""
		if (picture && !pictures.has(key)) pictures.set(key, picture)
	}
	return { anchor, panel, pictures }
}

/** A picture scrolled out of its band's side is not on screen, whatever its own box says. */
function isInItsBand(picture: HTMLElement, box: DOMRect): boolean {
	const band = picture.closest(".tl-band")?.getBoundingClientRect()
	return !band || (box.right > band.left && box.left < band.right)
}

/** Put something that is only drawn at `at` on the screen, inside `anchor`. */
function lay(drawn: HTMLElement, at: DOMRect, anchor: DOMRect): HTMLElement {
	drawn.setAttribute("inert", "")
	drawn.setAttribute("aria-hidden", "true")
	drawn.removeAttribute("id")
	Object.assign(drawn.style, {
		position: "absolute", margin: "0", maxWidth: "none", minHeight: "0", pointerEvents: "none", transformOrigin: "0 0",
		left: `${at.left - anchor.left}px`, top: `${at.top - anchor.top}px`, width: `${at.width}px`, height: `${at.height}px`,
	})
	return drawn
}

/** A picture as large as the box it travels in, whatever its own rules say. */
function fill(box: HTMLElement, picture: HTMLElement): void {
	Object.assign(picture.style, { position: "absolute", inset: "0", width: "100%", height: "100%", margin: "0", maxWidth: "none", minHeight: "0" })
	box.append(picture)
}

/** The transform that draws a box at `at` where `there` is. */
const over = (there: DOMRect, at: DOMRect) =>
	`translate(${there.left - at.left}px, ${there.top - at.top}px) scale(${there.width / at.width}, ${there.height / at.height})`

/** Keep parts of a card out of sight for a frame; call what it returns to show them. */
function hideUntil(parts: HTMLElement[]): () => void {
	const had = parts.map(({ style }) => style.opacity)
	for (const part of parts) part.style.opacity = "0"
	let isHidden = true
	return () => {
		if (isHidden) parts.forEach((part, place) => { part.style.opacity = had[place] })
		isHidden = false
	}
}

const isMoving = (element: HTMLElement) => element.getAnimations?.().some(({ playState }) => playState === "running") ?? false

/** Before a row opens or folds. Call what it returns once the new shape is drawn, before the browser paints. */
export function beforeRowOpens(list: HTMLElement, rowKey: string): () => void {
	const rows = [...list.querySelectorAll<HTMLElement>(":scope > [data-row-key]")]
	const row = rows.find((one) => one.dataset.rowKey === rowKey)
	const old = row && shapeOf(row)
	if (!old) return () => {}

	// Pressed again halfway, everything sets off from where it is showing.
	const halfway = running.get(row)
	const from = new Map([...old.pictures].map(([key, picture]) => [key, (halfway?.pictures.get(key) ?? picture).getBoundingClientRect()]))
	const plateFrom = halfway?.plate.getBoundingClientRect() ?? boxOf(old.anchor)
	const others = rows.filter((one) => one !== row)
	const pieces = others.map((one) => [one.dataset.rowKey ?? "", one] as const)
	// Pressed while a row still moves, they have their layers already, and go on at once.
	const isBusy = Boolean(halfway) || others.some((one) => isMoving(one) && inWindow(one.getBoundingClientRect()))
	// Only the rows near the window: 250 measured twice would be felt.
	const glide = beforeGlide(pieces, { near: window.innerHeight })

	return () => {
		halfway?.clear()
		const now = shapeOf(row)
		if (!now || !canPlay()) return
		const anchor = now.anchor.getBoundingClientRect()
		const plateTo = boxOf(now.anchor)
		const travelling = [...now.pictures].flatMap(([key, picture]) => {
			const [was, is] = [from.get(key), picture.getBoundingClientRect()]
			const seen = was && was.width > 0 && is.width > 0 && (inWindow(was) || inWindow(is))
			return seen && isInItsBand(picture, is) ? [{ key, picture, was, is }] : []
		}).slice(0, MOST_PICTURES)
		const arrow = now.panel.querySelector<HTMLElement>("[data-row-toggle]")
		const arrowAt = arrow?.getBoundingClientRect()

		const parts = partsOf(now.anchor) as HTMLElement[]

		// The last to read, and each row then stands where it was until it is told to go. From here on it only writes.
		let rowsGo = () => {}
		glide(pieces, { duration: OPEN_MS, reach: window.innerHeight, start: (run) => { rowsGo = run } })
		const opens = plateTo.height >= plateFrom.height
		const timing: KeyframeAnimationOptions = { duration: OPEN_MS, easing: EASE_OUT, fill: "both" }
		// Drawn at the larger of the two sizes and made smaller at the other end: a small one
		// drawn large would show its border and its pixels. The row's box and not the card's,
		// which squares its corners off where a strip is attached.
		const plate = lay((opens ? old : now).panel.cloneNode(false) as HTMLElement, opens ? plateTo : plateFrom, anchor)
		now.anchor.prepend(plate)
		const pictures = new Map<string, HTMLElement>()
		const copies = [plate]
		const travels = [{ copy: plate, was: plateFrom, is: plateTo }]
		const later: Array<() => void> = []
		const drawn = document.createDocumentFragment()
		for (const { key, picture, was, is } of travelling) {
			const copy = lay(document.createElement("div"), opens ? is : was, anchor)
			const left = old.pictures.get(key)
			const isFree = left !== undefined && !left.isConnected
			if (isFree) fill(copy, left)
			// A folded card's own are the larger ones already.
			if (opens || !isFree) later.push(() => {
				const own = copyOf(picture)
				if (!own.ready) fill(copy, own.copy)
				else void own.ready.then((isReady) => { if (isReady) fill(copy, own.copy) })
			})
			copy.style.zIndex = "1"
			drawn.append(copy)
			copies.push(copy)
			pictures.set(key, copy)
			travels.push({ copy, was, is })
		}
		if (arrow && arrowAt) {
			const still = lay(arrow.cloneNode(true) as HTMLElement, arrowAt, anchor)
			still.style.zIndex = "1"
			still.removeAttribute("data-row-toggle")
			drawn.append(still)
			copies.push(still)
		}
		now.anchor.append(drawn)
		// Where each copy sets off, the larger of its two places being where it was laid.
		const first = ({ was, is }: { was: DOMRect; is: DOMRect }) => (opens ? over(was, is) : "none")
		const last = ({ was, is }: { was: DOMRect; is: DOMRect }) => (opens ? "none" : over(is, was))
		for (const travel of travels) travel.copy.style.transform = first(travel)

		const letGo = isBusy ? () => {} : hideUntil(parts)

		let callOff = () => {}
		let animations: Animation[] = []
		// As long as the rest, though it is all there halfway: while its opacity plays, the
		// panel stays in front of the plate.
		const appear: Keyframe[] = [
			{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 0, transform: "translateY(-6px)", offset: 0.2, easing: "ease-out" },
			{ opacity: 1, transform: "none", offset: 0.7 }, { opacity: 1, transform: "none" },
		]
		const setOff = () => {
			letGo()
			rowsGo()
			animations = [
				...travels.map((travel) => travel.copy.animate([{ transform: first(travel) }, { transform: last(travel) }], timing)),
				// Not `opacity`, which would give each hidden picture a layer of its own.
				...travelling.map(({ picture }) => picture.animate([{ visibility: "hidden" }, { visibility: "hidden" }], OPEN_MS)),
				...parts.map((part) => part.animate(appear, OPEN_MS)),
			]
			for (const add of later) add()
			animations[0].finished.then(() => opening.clear(), () => {})
		}
		const opening: Opening = {
			pictures,
			plate,
			clear: () => {
				callOff()
				letGo()
				if (running.get(row) === opening) running.delete(row)
				for (const animation of animations) animation.cancel()
				for (const copy of copies) copy.remove()
			},
		}
		running.set(row, opening)
		if (isBusy) setOff()
		else callOff = afterAnswer(setOff)
	}
}
