import { EASE_OUT, canPlay, inWindow, onceShown } from "./play"

/**
 * WHERE YOU LANDED. Two lines leave one corner of what was meant, run round it
 * both ways and meet at the far corner.
 *
 *   landOn(box)         the card or row a link opened. It has a green edge of its own
 *                       (TIMELINE_FOCUS_HIGHLIGHT), which waits out of sight until
 *                       the lines have drawn it, and stays.
 *   markHeading(box)    the heading a jump went to. It has none: the lines go again.
 *
 * Both wait until the page has come to rest. The lines are drawn, not moved, so the
 * browser paints them for their whole run: on a layer of their own, with nothing of the
 * page in it.
 */

/** Longer than the site's own times: the way round a card is 2,000 to 4,000 pixels. */
const CARD_MS = 760
const CARD_EASE = "cubic-bezier(0.45, 0.05, 0.25, 1)"
/** The front of a line round a card is heavier, for the eye to follow. */
const FRONT = 46
const HEADING_MS = 520
const HEADING_STAYS_MS = 1200

/** Frames in one place that count as having come to rest, and how long to wait for them. */
const STILL = 4
const PATIENCE_MS = 1500

/**
 * Once the box stands still: is any of it in the window then? One that never does, isn't.
 * The first look waits until the page is on the screen: each one lays the page out.
 */
function onceStill(box: HTMLElement, then: (isSeen: boolean) => void): () => void {
	const end = performance.now() + PATIENCE_MS
	let last = Number.NaN
	let still = 0
	let frame = 0
	const look = () => {
		const at = box.getBoundingClientRect()
		still = Math.abs(at.top - last) < 0.5 ? still + 1 : 0
		last = at.top
		if (still >= STILL || performance.now() > end) return then(still >= STILL && inWindow(at))
		frame = requestAnimationFrame(look)
	}
	const callOff = onceShown(look)
	return () => {
		callOff()
		cancelAnimationFrame(frame)
	}
}

const svg = <Name extends "svg" | "path">(name: Name, attributes: Record<string, string | number>): SVGElementTagNameMap[Name] => {
	const made = document.createElementNS("http://www.w3.org/2000/svg", name)
	for (const [key, value] of Object.entries(attributes)) made.setAttribute(key, String(value))
	return made
}

type Corners = [topLeft: number, topRight: number, bottomRight: number, bottomLeft: number]

/** From the middle of the first corner to the middle of the third, one way round and the other. */
function waysRound(width: number, height: number, [a, b, c, d]: Corners): [string, string] {
	const half = 1 - Math.SQRT1_2
	const [from, to] = [`${a * half} ${a * half}`, `${width - c * half} ${height - c * half}`]
	return [
		`M${from}A${a} ${a} 0 0 1 ${a} 0H${width - b}A${b} ${b} 0 0 1 ${width} ${b}V${height - c}A${c} ${c} 0 0 1 ${to}`,
		`M${from}A${a} ${a} 0 0 0 0 ${a}V${height - d}A${d} ${d} 0 0 0 ${d} ${height}H${width - c}A${c} ${c} 0 0 0 ${to}`,
	]
}

/** Room round the lines for their own width. */
const ROOM = 6

/**
 * A layer for the lines round `wide`, standing `beside` and `over` pixels outside it. In the box itself, or beside
 * it in its parent where the box cuts off what reaches past it.
 */
function layerFor(box: HTMLElement, wide: { left: number; right: number }, beside: number, over: number): { layer: SVGSVGElement; size: [number, number]; host: HTMLElement } {
	const host = getComputedStyle(box).overflowX === "visible" ? box : (box.parentElement ?? box)
	const [at, home] = [box.getBoundingClientRect(), host.getBoundingClientRect()]
	const size: [number, number] = [wide.right - wide.left + 2 * beside, at.height + 2 * over]
	const [width, height] = size.map((length) => length + 2 * ROOM)
	const layer = svg("svg", { width, height, viewBox: `${-ROOM} ${-ROOM} ${width} ${height}`, fill: "none", "aria-hidden": "true" })
	Object.assign(layer.style, {
		position: "absolute",
		left: `${wide.left - home.left - host.clientLeft - beside - ROOM}px`,
		top: `${at.top - home.top - host.clientTop - over - ROOM}px`,
		maxWidth: "none",
		pointerEvents: "none",
		// Under whatever is pinned over the page.
		zIndex: "1",
		willChange: "transform",
	})
	return { layer, size, host }
}

/** What a layer is placed from, for as long as it is there. */
function place(host: HTMLElement, layer: SVGElement): () => void {
	if (getComputedStyle(host).position === "static") host.style.position = "relative"
	host.append(layer)
	return () => {
		layer.remove()
		host.style.position = ""
	}
}

/** Two pixels further back than its length: a round end shows before its line does. */
const draws = (line: SVGPathElement, length: number, how: KeyframeAnimationOptions) => {
	const strokeDasharray = `${length} ${length + 20}`
	return line.animate([{ strokeDasharray, strokeDashoffset: length + 2 }, { strokeDasharray, strokeDashoffset: 0 }], { fill: "both", ...how })
}

/** Call it before the first frame that shows the box: its own edge goes out of sight here. Returns how to end it at once. */
export function landOn(box: HTMLElement): () => void {
	if (!canPlay()) return () => {}
	// Written on the box, not an animation: one handed over here makes the page itself late.
	box.style.outlineColor = "transparent"
	let lift = () => {}
	const callOff = onceStill(box, (isSeen) => {
		if (!isSeen) return stop()
		const style = getComputedStyle(box)
		const thick = Number.parseFloat(style.outlineWidth)
		const out = Number.parseFloat(style.outlineOffset) + thick / 2
		const { layer, size, host } = layerFor(box, box.getBoundingClientRect(), out, out)
		const corners = (["TopLeft", "TopRight", "BottomRight", "BottomLeft"] as const).map((corner) => {
			const radius = Number.parseFloat(style[`border${corner}Radius`])
			return radius > 0 ? Math.max(0, radius + out) : 0
		}) as Corners
		const how = { duration: CARD_MS, easing: CARD_EASE }
		const lines = waysRound(...size, corners).map((d) => {
			const line = svg("path", { d, stroke: "var(--color-brand)", "stroke-width": thick, "stroke-linecap": "round" })
			const front = svg("path", { d, stroke: "var(--color-brand)", "stroke-width": thick + 3, "stroke-linecap": "round" })
			layer.append(line, front)
			return { line, front, length: line.getTotalLength() }
		})
		lift = place(host, layer)
		const runs = lines.map(({ line, front, length }) => {
			const dash = `${FRONT} ${length + FRONT + 20}`
			front.animate([{ strokeDasharray: dash, strokeDashoffset: FRONT }, { strokeDasharray: dash, strokeDashoffset: FRONT - length }], { ...how, fill: "both" })
			front.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: CARD_MS, fill: "both" })
			return draws(line, length, how)
		})
		runs[0].finished.then(stop, () => {})
	})
	// The box's own edge takes over from the drawing, in the same place.
	const stop = () => {
		callOff()
		box.style.outlineColor = ""
		lift()
	}
	return stop
}

let standing = () => {}

/** One heading at a time: the next jump takes the last one's away. */
export function markHeading(heading: HTMLElement): void {
	standing()
	if (!canPlay()) return
	let lift = () => {}
	const callOff = onceStill(heading, (isSeen) => {
		if (!isSeen) return
		const words = document.createRange()
		words.selectNodeContents(heading)
		// From the mark before the words, which is the heading's left edge, to where they end.
		const wide = { left: heading.getBoundingClientRect().left, right: words.getBoundingClientRect().right }
		const { layer, size, host } = layerFor(heading, wide, 9, 5)
		const lines = waysRound(...size, [7, 7, 7, 7]).map((d) => svg("path", { d, stroke: "var(--color-brand)", "stroke-width": 2, "stroke-linecap": "round" }))
		layer.append(...lines)
		lift = place(host, layer)
		for (const line of lines) draws(line, line.getTotalLength(), { duration: HEADING_MS, easing: EASE_OUT })
		layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, delay: HEADING_STAYS_MS, easing: "ease-in", fill: "forwards" }).finished.then(stop, () => {})
	})
	const stop = () => {
		callOff()
		lift()
	}
	standing = stop
}
