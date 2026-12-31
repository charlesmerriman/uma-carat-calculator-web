/**
 * The course map's track bending from one drawing of its laps to the other,
 * laps pulled apart to one loop and back (components/course/CourseTrack.tsx).
 *
 * Both drawings are the same points of the same race in other places, so every
 * point has somewhere to go. The new drawing is on the page and in its final
 * size from the start: over it lies a picture of the track alone, which starts
 * where the old one was and ends where the new one is, and the words travel
 * with it. Then the picture goes. Cutting it short leaves the finished map.
 *
 * The frame that answers the press is the one with the new map in it, a big one
 * already, so all it gets here is the old track standing still: a picture made
 * while the browser was idle (`readyLaps`), and nothing measured.
 */
import type { Shape } from "../../utils/courseGeometry"
import { afterAnswer, canPlay, inWindow, whenIdle } from "../play"

/** What one drawing of the track is made of, in its own units. */
export interface LapDrawing {
	courseId: number
	laps: "rings" | "real"
	shape: Shape
	box: { x: number; y: number; width: number; height: number }
	/** The track's width. */
	track: number
	/** The coloured runs of the surface, by index into `shape`. */
	runs: { from: number; to: number; stroke: string }[]
	/** Where each callout's middle is, by its key. */
	chips: Record<string, [number, number]>
}

const DURATION = 850
const EASING = "cubic-bezier(0.65, 0, 0.35, 1)"
/** The hills, lines and leaders of the new drawing come up over the last stretch. */
const REST_FROM = 0.76

const eased = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)

interface Held {
	/** The old track, in its own units. */
	picture: SVGSVGElement
	/** The map's width on the page; 0 where it isn't drawn (the other screen size's copy). */
	width: number
}
const held = new WeakMap<LapDrawing, Held>()

/** The track alone: the kerb, then the surface over it, as CourseTrack draws them. */
function trackPicture(box: LapDrawing["box"], length: number, runs: LapDrawing["runs"]) {
	const picture = document.createElementNS("http://www.w3.org/2000/svg", "svg")
	picture.setAttribute("viewBox", `${box.x} ${box.y} ${box.width} ${box.height}`)
	picture.setAttribute("aria-hidden", "true")
	picture.setAttribute("class", "pointer-events-none absolute left-0 top-0 w-full overflow-visible")
	// Its own height, whatever the map's under it is by now.
	picture.style.aspectRatio = `${box.width} / ${box.height}`
	const lines = [{ from: 0, to: length, stroke: "var(--color-course-bed)", share: 1.55 }, ...runs.map((run) => ({ ...run, share: 1 }))].map(({ stroke, ...line }) => {
		const drawn = document.createElementNS("http://www.w3.org/2000/svg", "polyline")
		drawn.setAttribute("fill", "none")
		drawn.setAttribute("stroke-linejoin", "round")
		drawn.style.stroke = stroke
		picture.append(drawn)
		return { ...line, drawn }
	})
	const draw = (points: string[], width: number) => {
		for (const { drawn, from, to, share } of lines) {
			drawn.setAttribute("points", points.slice(from, to).join(" "))
			drawn.setAttribute("stroke-width", String(width * share))
		}
	}
	return { picture, draw }
}
const pointOf = (x: number, y: number) => `${x.toFixed(1)},${y.toFixed(1)}`

function hold(element: HTMLElement, drawing: LapDrawing): Held {
	const made = held.get(drawing)
	if (made) return made
	const { width } = element.getBoundingClientRect()
	const { picture, draw } = trackPicture(drawing.box, drawing.shape.length, drawing.runs)
	if (width > 0) draw(drawing.shape.map(([x, y]) => pointOf(x, y)), drawing.track)
	const now = { picture, width }
	held.set(drawing, now)
	return now
}

/** Have the drawing on screen ready to bend away from, once the page has been quiet for a moment. Returns how to call it off. */
export function readyLaps(element: HTMLElement, drawing: LapDrawing): () => void {
	let wanted = true
	const timer = setTimeout(() => whenIdle(() => { if (wanted && element.isConnected) hold(element, drawing) }), 1000)
	return () => {
		wanted = false
		clearTimeout(timer)
	}
}

/** Call it from the layout effect of the change. Returns how to end it at once. */
export function morphLaps(element: HTMLElement, before: LapDrawing, after: LapDrawing): (() => void) | undefined {
	if (before.laps === after.laps || before.courseId !== after.courseId || before.shape.length !== after.shape.length) return undefined
	const real = element.querySelector<SVGSVGElement>(":scope > svg")
	if (!real || !canPlay()) return undefined
	const { picture: old, width } = hold(element, before)
	if (width === 0) return undefined

	// Both boxes are drawn at one width on the page, so one scale turns the old units into the new.
	const { box } = after
	const scale = box.width / before.box.width
	const moved = ([x, y]: readonly [number, number]): [number, number] => [(x - before.box.x) * scale + box.x, (y - before.box.y) * scale + box.y]
	const pixels = width / box.width
	const words = [...element.querySelectorAll<HTMLElement>(":scope > [data-chip]")].map((chip) => {
		const key = chip.dataset.chip!
		const was = before.chips[key] && moved(before.chips[key])
		return { chip, from: was && `${(was[0] - after.chips[key][0]) * pixels}px ${(was[1] - after.chips[key][1]) * pixels}px` }
	})

	element.insertBefore(old, real)
	real.style.opacity = "0"
	for (const { chip, from } of words) {
		if (from) chip.style.translate = from
		else chip.style.opacity = "0"
	}
	const letGo = () => {
		old.remove()
		real.style.opacity = ""
		for (const { chip } of words) chip.style.translate = chip.style.opacity = ""
	}

	let animations: Animation[] = []
	let frame = 0
	let picture: SVGSVGElement | null = null
	const end = () => {
		callOff()
		cancelAnimationFrame(frame)
		letGo()
		picture?.remove()
		for (const animation of animations) animation.cancel()
	}
	const callOff = afterAnswer(() => {
		if (!inWindow(element.getBoundingClientRect())) return end()
		const start = before.shape.map(moved)
		const bending = trackPicture(box, after.shape.length, after.runs)
		picture = bending.picture
		const draw = (share: number) =>
			bending.draw(
				after.shape.map(([x, y], index) => pointOf(start[index][0] + (x - start[index][0]) * share, start[index][1] + (y - start[index][1]) * share)),
				before.track * scale + (after.track - before.track * scale) * share
			)
		draw(0)
		element.insertBefore(picture, real)
		letGo()

		const late = [{ opacity: 0 }, { opacity: 0, offset: REST_FROM }, { opacity: 1 }]
		// Its opacity is the clock the points are read off, so everything keeps one time.
		const clock = real.animate(late, { duration: DURATION, fill: "backwards" })
		animations = [clock, ...words.map(({ chip, from }) =>
			from
				? chip.animate([{ translate: from }, { translate: "0px 0px" }], { duration: DURATION, easing: EASING, fill: "backwards" })
				: chip.animate(late, { duration: DURATION, fill: "backwards" })
		)]
		frame = requestAnimationFrame(function next() {
			draw(eased(Math.min(1, Number(clock.currentTime ?? 0) / DURATION)))
			frame = requestAnimationFrame(next)
		})
		clock.finished.then(end, () => {})
	})
	return end
}
