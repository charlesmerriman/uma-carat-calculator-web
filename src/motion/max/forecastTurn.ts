import { create, createLine, paintDot, tenth } from "../forecast"
import { EASE_OUT, afterAnswer, canPlay } from "../play"
import "./forecastTurn.css"

/**
 * CARATS TURN INTO PULLS. A pull is so many carats, so the two views are one chart
 * on two scales: the marks slide to their new places, and the one line parts into
 * the two kinds of pulls it pays for. Back, the two close into one.
 *
 * The chart has changed already. This lies over it, in an <svg> nobody can press,
 * and hides what it stands in for (forecastTurn.css), so taking both away is all there is
 * to ending it. In the frame that answers the press it shows the view that was
 * left; the new one is read in the frame after, when Recharts has drawn it.
 *
 * It redraws the lines once a frame, as the bend does (forecast/bend.ts): a line whose
 * every point goes another way is the one thing `transform` can't do. With a long plan
 * on a wide screen that is more than a frame's time on a slow device, so it is Max's.
 */

const TURN_MS = 520
const RUNNER_MS = 160
/** The colour of the one line is off the two by this share of the way. */
const COAT = 0.7

/** What a view's scale runs from and to, in carats, whatever it counts in. */
export interface TurnScale {
	low: number
	high: number
}

type Point = readonly [x: number, y: number]

interface View {
	area: { x: number; y: number; width: number; height: number }
	/** The one line, or the two. */
	lines: Point[][]
	colors: string[]
	/** Gridlines, their numbers, zero and the pity line: each at its height. */
	marks: Array<{ nodes: Element[]; y: number; kind: string }>
	dots: Array<{ key: string; x: number; y: number; circle: SVGCircleElement }>
	/** Written beside a line, and gone or there at once with it: figures, leaders, the paid band. */
	rest: Element[]
	/** What is left at the end, which the uma who ran the line says herself. */
	end: Element[]
}

const pointsOf = (path: Element): Point[] =>
	(path.getAttribute("d") ?? "").split(/[MLZ]/).filter(Boolean).map((point) => point.split(",").map(Number) as unknown as Point)
const numberOf = (element: Element, ...names: string[]) => Number(names.map((name) => element.getAttribute(name)).find((value) => value !== null) ?? 0)

/** A view as Recharts drew it, off its attributes: nothing here has the page laid out. Null when a piece of it isn't there. */
function read(chart: SVGSVGElement): View | null {
	const all = (css: string) => [...chart.querySelectorAll(css)]
	const plot = chart.querySelector("clipPath rect")
	const isCarats = chart.querySelector(".recharts-area") !== null
	const curves = all(isCarats ? ".recharts-area-curve" : ".recharts-line-curve").filter((path) => path.getAttribute("d") && path.getAttribute("stroke") !== "none")
	const lines = curves.slice(0, isCarats ? 1 : 2)
	if (!plot || lines.length !== (isCarats ? 1 : 2)) return null
	const marks: View["marks"] = []
	for (const line of all(".recharts-cartesian-grid-horizontal line")) marks.push({ nodes: [line], y: numberOf(line, "y1"), kind: "grid" })
	for (const text of all(".recharts-yAxis-tick-labels text")) marks.push({ nodes: [text], y: numberOf(text, "y"), kind: "grid" })
	const labels = all("text.recharts-label, .recharts-label text")
	const pity = labels.find((text) => text.textContent?.includes("pity"))
	for (const line of all(".forecast-height line, line.forecast-height")) {
		const isPity = line.getAttribute("stroke") !== "var(--color-gray-500)"
		marks.push({ nodes: isPity && pity ? [line, pity] : [line], y: numberOf(line, "y1"), kind: isPity ? "pity" : "zero" })
	}
	return {
		area: { x: numberOf(plot, "x"), y: numberOf(plot, "y"), width: numberOf(plot, "width"), height: numberOf(plot, "height") },
		lines: lines.map(pointsOf),
		colors: lines.map((line) => line.getAttribute("stroke") ?? ""),
		marks,
		dots: all("[data-forecast-dot]").map((dot) => {
			const circle = dot.lastElementChild as SVGCircleElement
			return { key: dot.getAttribute("data-forecast-dot") ?? "", x: numberOf(circle, "cx"), y: numberOf(circle, "cy"), circle }
		}),
		rest: [
			...all(".forecast-counts, .recharts-reference-line line[stroke-dasharray]"),
			...labels.filter((text) => text !== pity),
			...(isCarats ? all(".recharts-area").slice(1) : []),
		].map((element) => element.cloneNode(true) as Element),
		end: chart.closest("[data-runner]") ? [] : all(".forecast-end").map((element) => element.cloneNode(true) as Element),
	}
}

/** Nothing of a copy is found as the chart's own, nor hidden as it. */
const bare = (node: Element): Element => {
	const copy = node.cloneNode(true) as Element
	for (const one of [copy, ...copy.querySelectorAll("[class]")]) one.removeAttribute("class")
	return copy
}

/** Every piece that stands in, made once; what it returns puts them where they are at a share of the way. */
function build(root: SVGElement, was: View, now: View, scales: { was: TurnScale; now: TurnScale }, isSaid: () => boolean): (share: number) => void {
	const { area } = now
	const foot = area.y + area.height
	const moves: Array<(share: number) => void> = []
	const height = ({ low, high }: TurnScale) => (carats: number) => area.y + (1 - (carats - low) / (high - low)) * area.height
	const [on, back] = [height(scales.now), height(scales.was)]
	const caratsAt = ({ low, high }: TurnScale, y: number) => low + (1 - (y - area.y) / area.height) * (high - low)

	// A mark of the one scale, at its place on the other before or after.
	const mark = ({ nodes, y }: View["marks"][number], from: number, to: number, way: "goes" | "comes" | "stays") => {
		const group = create("g", {})
		group.append(...nodes.map(bare))
		root.append(group)
		moves.push((share) => {
			const at = from + (to - from) * share
			const shows = way === "stays" ? 1 : way === "goes" ? 1 - share * 1.6 : (share - 0.35) / 0.65
			group.setAttribute("transform", `translate(0 ${tenth(at - y)})`)
			group.setAttribute("opacity", String(at < area.y - 8 || at > foot + 2 ? 0 : Math.min(1, Math.max(0, shows))))
		})
	}
	const pityWas = was.marks.find(({ kind }) => kind === "pity")
	for (const one of was.marks) {
		if (one.kind === "pity" && now.marks.some(({ kind }) => kind === "pity")) continue
		mark(one, one.y, on(caratsAt(scales.was, one.y)), "goes")
	}
	for (const one of now.marks) {
		if (one.kind === "pity" && pityWas) mark(one, pityWas.y, one.y, "stays")
		else mark(one, back(caratsAt(scales.now, one.y)), one.y, "comes")
	}

	const isParting = was.lines.length === 1
	const [carats, pulls] = isParting ? [was, now] : [now, was]
	const [one] = carats.lines
	for (const [view, goes] of [[was, true], [now, false]] as const) {
		const group = create("g", {})
		group.append(...view.rest.map(bare))
		root.append(group)
		const end = create("g", {})
		end.append(...view.end.map(bare))
		group.append(end)
		moves.push((share) => {
			group.setAttribute("opacity", String(Math.max(0, goes ? 1 - share * 2.5 : (share - 0.7) / 0.3)))
			if (!goes && isSaid()) end.remove()
		})
	}

	const kinds = pulls.colors.map((stroke) => create("path", { fill: "none", stroke, "stroke-width": 2 }))
	// The one line's own colours, split at zero, over each of the two until they are apart. One wash under both, as deep as the chart's own.
	const coats = pulls.lines.map(() => createLine(area, false))
	const coat = create("g", {})
	for (const [index, { parts: [ink, wash, line] }] of coats.entries()) coat.append(ink, ...(index === 0 ? [wash] : []), line)
	root.append(...kinds, coat)
	moves.push((share) => {
		const apart = isParting ? share : 1 - share
		const zero = back(0) + (on(0) - back(0)) * share
		pulls.lines.forEach((line, index) => {
			const points = one.map(([x, y], at) => [x, tenth(y + (line[at][1] - y) * apart), 0] as const)
			if (apart < COAT) coats[index].draw(points, tenth(zero))
			kinds[index].setAttribute("d", `M${points.map(([x, y]) => `${x},${y}`).join("L")}`)
		})
		coat.setAttribute("opacity", String(Math.max(0, 1 - apart / COAT)))
	})

	// A banner's dot is on the one line and then on its own kind's; a skipped event's is on both.
	const dot = ({ x, circle }: View["dots"][number]) => {
		const copy = create("circle", { r: 4.5, "stroke-width": 2, cx: x })
		paintDot(copy, { fill: circle.style.fill, ring: circle.style.stroke })
		root.append(copy)
		return copy
	}
	const left = new Set(was.dots)
	for (const to of now.dots) {
		const from = was.dots.find(({ key }) => key === to.key)
		const [after, before] = [dot(to), from && dot(from)]
		if (from) left.delete(from)
		moves.push((share) => {
			const y = String(tenth(from ? from.y + (to.y - from.y) * share : to.y))
			after.setAttribute("cy", y)
			before?.setAttribute("cy", y)
			before?.setAttribute("opacity", String(Math.max(0, 1 - share / COAT)))
			if (!from) after.setAttribute("opacity", String(Math.max(0, (share - 0.35) / 0.65)))
		})
	}
	for (const gone of left) {
		const copy = dot(gone)
		// Two that close into one, or one the other view has no dot for.
		const to = now.dots.find(({ key }) => key === gone.key)
		moves.push((share) => {
			copy.setAttribute("cy", String(tenth(to ? gone.y + (to.y - gone.y) * share : gone.y)))
			copy.setAttribute("opacity", String(Math.max(0, 1 - share * 1.6)))
		})
	}
	return (share) => { for (const move of moves) move(share) }
}

/** The view that was left, as it stood: a still of it in the frame that answers. */
function still(root: SVGElement, { area, lines, colors, marks, dots, rest, end }: View, zero: number): void {
	for (const { nodes } of marks) root.append(...nodes.map(bare))
	root.append(...[...rest, ...end].map(bare))
	if (lines.length === 1) {
		const line = createLine(area, false)
		root.append(...line.parts)
		line.draw(lines[0].map(([x, y]) => [x, y, 0] as const), tenth(zero))
	} else lines.forEach((points, index) => root.append(create("path", { fill: "none", stroke: colors[index], "stroke-width": 2, d: `M${points.join("L")}` })))
	for (const { circle } of dots) root.append(circle.cloneNode())
}

let landLast = () => {}

/** Before the chart in `box` changes its view; call what it returns once it has, before the browser paints. */
export function beforeTurn(box: HTMLElement, scales: { was: TurnScale; now: TurnScale }): () => void {
	landLast()
	const chart = box.querySelector<SVGSVGElement>("svg.recharts-surface")
	const was = chart && canPlay() ? read(chart) : null
	const host = box.querySelector<HTMLElement>(".forecast-turn")
	if (!chart || !was || !host) return () => {}
	const over = create("svg", { viewBox: chart.getAttribute("viewBox") ?? "", width: numberOf(chart, "width"), height: numberOf(chart, "height") })
	still(over, was, was.area.y + (1 + scales.was.low / (scales.was.high - scales.was.low)) * was.area.height)

	return () => {
		box.dataset.turning = ""
		host.replaceChildren(over)
		let frame = 0
		let clock: Animation | null = null
		let runner: Animation | undefined
		const uma = () => box.querySelector(".forecast-runner")
		const land = () => {
			callOff()
			cancelAnimationFrame(frame)
			clock?.cancel()
			runner?.cancel()
			over.remove()
			delete box.dataset.turning
			landLast = () => {}
		}
		landLast = land
		const callOff = afterAnswer(() => {
			const now = box.isConnected ? read(chart.isConnected ? chart : box.querySelector<SVGSVGElement>("svg.recharts-surface") ?? chart) : null
			const isOther = now && now.lines.length !== was.lines.length && now.area.width === was.area.width && now.area.height === was.area.height
			if (!isOther || [...now.lines, ...was.lines].some(({ length }) => length !== now.lines[0].length)) return land()
			const root = create("g", {})
			const draw = build(root, was, now, scales, () => uma() !== null)
			draw(0)
			over.replaceChildren(root)
			// It moves nothing itself, and keeps the time for the frames below.
			clock = over.animate(null, { duration: TURN_MS, easing: EASE_OUT })
			const step = () => {
				const share = clock?.effect?.getComputedTiming().progress
				if (share === null || share === undefined) return land()
				draw(share)
				// The uma on the carats' line comes up once it is under her feet. She is on the page a moment after the chart.
				if (Number(clock?.currentTime) > TURN_MS - RUNNER_MS) runner ??= uma()?.animate([{ opacity: 0 }, { opacity: 1 }], RUNNER_MS)
				frame = requestAnimationFrame(step)
			}
			frame = requestAnimationFrame(step)
		})
	}
}

/** The turn ends where it was going: the chart's own drawing is there already. */
export const landTurn = (): void => landLast()
