import { canPlay } from "../play"
import { between, firstChange, heightAt, pairLines, reached, type PairedCorner } from "./bendLine"
import { COUNT_MS, createLine, create, dates, heights, paintDot, samePlot, tenth, writeFigure, type ForecastDot, type ForecastMark, type ForecastShape } from "./shape"
import "./bend.css"

/**
 * THE FORECAST BENDS TO ITS NEW SHAPE. After an edit the line goes from
 * the shape it had to the new one, from the banner that was changed on to the
 * right, and the dots of banners that are covered again turn from red to green
 * as it passes them, then each gives one small pop.
 *
 * Recharts has drawn the new chart already. This draws over it, in a <g> of its
 * own that React never writes in, and hides what it stands in for (bend.css);
 * taking both away is all there is to stopping it. A second edit halfway starts
 * from what is showing.
 *
 * IT REDRAWS, once a frame, the one thing here `transform` can't do: a line whose
 * every point goes another way. So it is one path and a handful of attributes a
 * frame, no layout is read, and it never plays with the chart off screen.
 */

const BEND_MS = 650
const POP_MS = 300
/** Between one dot's pop and the next one's. */
const POP_STEP_MS = 80
/** Past this many the rest pop with the last. */
const MOST_POPS = 10
/** A change the eye can't see, in pixels. */
const LEAST_MOVE = 0.5

const sameScale = (one: ForecastShape, other: ForecastShape) =>
	one.low === other.low && one.high === other.high && one.marks.length === other.marks.length &&
	one.marks.every((mark, index) => mark.value === other.marks[index].value)

interface Drawing {
	from: ForecastShape
	/** Its figure's place may still settle: Recharts works its scales out a moment after the data lands. */
	to: ForecastShape
	pairs: PairedCorner[]
	/** The edited banner's date. */
	edited: number
	/** No keyframes: it moves nothing itself, and keeps the time for the frames below. */
	clock: Animation
	frame: number
	draw: (progress: number) => void
}

/** The bend of one chart, drawn in `host`, a <g> inside the chart's own SVG. */
export function createBend(host: SVGGElement) {
	const chart = host.ownerSVGElement!
	let shown: ForecastShape | null = null
	let playing: Drawing | null = null
	let onScreen = false
	const watcher = new IntersectionObserver((entries) => {
		onScreen = entries[entries.length - 1].isIntersecting
	})
	watcher.observe(chart)

	const land = () => {
		if (!playing) return
		cancelAnimationFrame(playing.frame)
		playing.clock.cancel()
		playing = null
		host.replaceChildren()
		delete chart.dataset.bending
	}

	const progress = ({ clock }: Drawing) => Math.min(1, Number(clock.currentTime ?? 0) / BEND_MS)

	/** The shape on screen right now, for an edit that lands in the middle of a bend. */
	const halfway = (drawing: Drawing): ForecastShape => {
		const { from, to, pairs, edited } = drawing
		const now = progress(drawing)
		const share = (t: number) => reached(now, (t - edited) / (to.end - edited || 1))
		const all = reached(now, 0)
		return {
			...to,
			low: between(from.low, to.low, all),
			high: between(from.high, to.high, all),
			line: pairs.map((pair) => ({
				t: pair.t,
				value: between(pair.from.value, pair.to.value, share(pair.t)),
				top: between(pair.from.top, pair.to.top, share(pair.t)),
			})),
			dots: to.dots.map((dot) => {
				const was = dotBefore(from, dot)
				return { ...(share(dot.t) > 0.5 ? dot : was), value: between(was.value, dot.value, share(dot.t)) }
			}),
			figure: { x: between(from.figure.x, to.figure.x, share(to.end)), y: between(from.figure.y, to.figure.y, share(to.end)) },
		}
	}

	const play = (from: ForecastShape, to: ForecastShape, pairs: PairedCorner[], edited: number) => {
		const parts = build(host, from, to, pairs, edited)
		chart.dataset.bending = parts.scale ? "scale" : ""
		const clock = host.animate(null, { duration: BEND_MS })
		const drawing: Drawing = { from, to, pairs, edited, clock, frame: 0, draw: (now) => parts.draw(now, drawing.to.figure) }
		playing = drawing
		drawing.draw(0)
		const step = () => {
			const now = progress(drawing)
			drawing.draw(now)
			if (now < 1) {
				drawing.frame = requestAnimationFrame(step)
				return
			}
			const pops = parts.covered.map((dot, position) => dot.animate(
				{ transform: ["scale(1)", "scale(1.8)", "scale(1)"] },
				{ duration: POP_MS, delay: Math.min(position, MOST_POPS) * POP_STEP_MS, easing: "ease-out" }
			).finished)
			void Promise.allSettled(pops).then(() => {
				if (playing === drawing) land()
			})
		}
		drawing.frame = requestAnimationFrame(step)
	}

	return {
		/** The chart shows this now. `plays` is false while it is drawing itself in. */
		to(shape: ForecastShape, plays = true): void {
			if (playing && samePlot(playing.to, shape) && playing.to.line === shape.line && playing.to.dots === shape.dots) {
				shown = playing.to = shape
				return
			}
			const was = playing ? halfway(playing) : shown
			land()
			shown = shape
			if (!plays || !was || !onScreen || !canPlay() || !samePlot(was, shape) || was.line === shape.line) return
			const pairs = pairLines(was.line, shape.line)
			const edited = firstChange(pairs)
			if (edited === null) return
			const [before, after] = [heights(was, was.low, was.high), heights(shape, shape.low, shape.high)]
			const seen = pairs.some(({ from, to }) => Math.abs(before(from.value) - after(to.value)) >= LEAST_MOVE || Math.abs(before(from.top) - after(to.top)) >= LEAST_MOVE)
			if (seen) play(was, shape, pairs, edited)
		},
		stop(): void {
			watcher.disconnect()
			land()
		},
	}
}

/** Where a dot starts: its own old place, or for a banner that wasn't there, the old line. */
const dotBefore = (from: ForecastShape, dot: ForecastDot): ForecastDot =>
	from.dots.find(({ key }) => key === dot.key) ?? { ...dot, value: heightAt(from.line, dot.t).value }

/** Everything the bend draws, made once; `draw` then only moves it. */
function build(host: SVGGElement, from: ForecastShape, to: ForecastShape, pairs: PairedCorner[], edited: number) {
	const { area, end, band } = to
	const x = dates(to)
	const foot = area.y + area.height
	const scale = !sameScale(from, to)
	const root = create("g", { class: "forecast-bend" })

	// The scale's own lines and numbers: the old ones leave as the new ones come.
	const among = (marks: readonly ForecastMark[], { value, kind }: ForecastMark) => marks.some((one) => one.value === value && one.kind === kind)
	const marks = !scale ? [] : [
		...from.marks.filter((mark) => !among(to.marks, mark)).map((mark) => ({ mark, way: "goes" })),
		...to.marks.map((mark) => ({ mark, way: among(from.marks, mark) ? "stays" : "comes" })),
	].map(({ mark, way }) => {
		const group = create("g", {})
		group.append(create("line", {
			x1: area.x, x2: area.x + area.width,
			stroke: `var(--color-gray-${mark.kind === "grid" ? 700 : mark.kind === "zero" ? 500 : 400})`,
		}))
		if (mark.label) {
			const text = create("text", mark.kind === "pity"
				? { x: area.x + 5, y: -5, "font-size": 11 }
				: { x: area.x - 8, y: 4, "font-size": 11, "text-anchor": "end" }, "fill: var(--color-gray-400)")
			text.textContent = mark.label
			group.append(text)
		}
		root.append(group)
		return { group, value: mark.value, way }
	})

	const line = createLine(area, band)
	root.append(...line.parts)

	const dots = to.dots.map((dot) => {
		const was = dotBefore(from, dot)
		// Moved by its place and not by a `transform`: thirty of those are thirty layers for the browser to sort, each frame.
		const circle = create("circle", { r: 4.5, "stroke-width": 2, cx: tenth(x(dot.t)) })
		paintDot(circle, was)
		root.append(circle)
		return { dot, was, circle, turned: was.fill === dot.fill && was.ring === dot.ring }
	})

	const figure = writeFigure()
	root.append(figure)

	const across = pairs.map(({ t }) => tenth(x(t)))
	const span = end - edited || 1
	const after = pairs.map(({ t }) => (t - edited) / span)
	const last = pairs[pairs.length - 1]
	const chart = host.ownerSVGElement!
	let written = 0
	host.replaceChildren(root)

	return {
		scale,
		/** The dots of banners that couldn't be paid for and now can, in date order. */
		covered: dots.filter(({ dot, was }) => was.short && !dot.short).sort((one, other) => one.dot.t - other.dot.t).map(({ circle }) => circle),
		draw(now: number, place: ForecastShape["figure"]) {
			const all = reached(now, 0)
			const y = heights(to, between(from.low, to.low, all), between(from.high, to.high, all))
			const zero = tenth(y(0))

			line.draw(pairs.map((pair, index) => {
				const share = reached(now, after[index])
				return [across[index], tenth(y(between(pair.from.value, pair.to.value, share))), tenth(y(between(pair.from.top, pair.to.top, share)))]
			}), zero)
			for (const { group, value, way } of marks) {
				const top = tenth(y(value))
				group.setAttribute("transform", `translate(0 ${top})`)
				// One that would be off the plot isn't there.
				group.setAttribute("opacity", String(top < area.y - 1 || top > foot + 1 ? 0 : way === "stays" ? 1 : way === "goes" ? 1 - all : all))
			}
			for (const part of dots) {
				const { dot, was, circle } = part
				const share = reached(now, (dot.t - edited) / span)
				circle.setAttribute("cy", String(tenth(y(between(was.value, dot.value, share)))))
				if (part.turned || share <= 0.5) continue
				part.turned = true
				paintDot(circle, dot)
			}
			// On Max her own count stands in for it (motion/max/runner.ts).
			if (chart.dataset.runner === "end") return
			if (now < 1 && now > 0 && (now - written) * BEND_MS < COUNT_MS) return
			written = now
			const share = reached(now, 1)
			figure.firstChild!.nodeValue = to.say(between(last.from.value, last.to.value, share))
			figure.setAttribute("x", String(tenth(between(from.figure.x, place.x, share))))
			figure.setAttribute("y", String(tenth(between(from.figure.y, place.y, share))))
		},
	}
}

export type ForecastBend = ReturnType<typeof createBend>
