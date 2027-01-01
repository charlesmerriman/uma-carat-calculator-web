import type { Corner } from "./bendLine"

/**
 * The forecast as its animations are told of it (ForecastPlot.tsx hands it over),
 * and the pieces of it they draw themselves, over Recharts' own.
 */

export interface ForecastDot {
	key: string
	t: number
	value: number
	fill: string
	ring: string
	/** Its banner can't be paid for. */
	short: boolean
}

/** One height across the plot: a gridline with its number, zero, or the pity line. */
export interface ForecastMark {
	value: number
	label: string
	kind: "grid" | "zero" | "pity"
}

/** The chart as it is drawn at one moment. */
export interface ForecastShape {
	start: number
	end: number
	/** The plot, in pixels. */
	area: { x: number; y: number; width: number; height: number }
	/** The foot and the top of its scale. */
	low: number
	high: number
	marks: readonly ForecastMark[]
	line: readonly Corner[]
	/** The paid band is on. */
	band: boolean
	dots: readonly ForecastDot[]
	/** Where the figure at the line's end is written; it says the line's last value. */
	figure: { x: number; y: number }
	say: (value: number) => string
}

const SVG = "http://www.w3.org/2000/svg"
export const create = <Tag extends keyof SVGElementTagNameMap>(tag: Tag, attributes: Record<string, string | number>, style = "") => {
	const element = document.createElementNS(SVG, tag)
	for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value))
	if (style) element.style.cssText = style
	return element
}
export const tenth = (pixels: number) => Math.round(pixels * 10) / 10

/** Which way a height or a date falls on the plot. */
export const heights = ({ area }: ForecastShape, low: number, high: number) => (value: number) => area.y + (1 - (value - low) / (high - low)) * area.height
export const dates = ({ area, start, end }: ForecastShape) => (t: number) => area.x + ((t - start) / (end - start)) * area.width

export const samePlot = (one: ForecastShape, other: ForecastShape) =>
	one.start === other.start && one.end === other.end && one.band === other.band &&
	one.area.x === other.area.x && one.area.y === other.area.y && one.area.width === other.area.width && one.area.height === other.area.height

export const paintDot = (circle: SVGCircleElement, { fill, ring }: Pick<ForecastDot, "fill" | "ring">) => {
	circle.style.cssText = `fill: ${fill}; stroke: ${ring}`
}

/** The figure at the line's end, one text node of its own. */
export function writeFigure(): SVGTextElement {
	const figure = create("text", { class: "forecast-bend__figure", "text-anchor": "end", "font-size": 11, "font-weight": 600 })
	figure.style.cssText = "fill: var(--color-gray-200); stroke: var(--card-fill); stroke-width: 3px; stroke-linejoin: round; paint-order: stroke; font-variant-numeric: tabular-nums"
	figure.append("")
	return figure
}

/** Between two counts, in ms: a figure is read, not watched, and writing one is the dearest thing a frame does. */
export const COUNT_MS = 50

let gradients = 0

/** The line and the wash under it, and the paid band over them; `draw` sets them to a row of points. */
export function createLine({ x, y, width, height }: ForecastShape["area"], band: boolean) {
	const foot = y + height
	// Green above zero, red below it, cut where zero is on the plot and not on the shape.
	const id = `forecast-line-${++gradients}`
	const ink = create("linearGradient", { id, x1: 0, x2: 0, y1: y, y2: foot, gradientUnits: "userSpaceOnUse" })
	const stops = [
		create("stop", {}, "stop-color: var(--color-brand)"),
		create("stop", {}, "stop-color: var(--color-pull-over)"),
	]
	ink.append(...stops)
	const wash = create("path", { fill: `url(#${id})`, "fill-opacity": 0.06 })
	const line = create("path", { fill: "none", stroke: `url(#${id})`, "stroke-width": 2 })
	const paidWash = create("path", { fill: "var(--color-gray-400)", "fill-opacity": 0.16 })
	const paidLine = create("path", { fill: "none", stroke: "var(--color-gray-400)", "stroke-width": 1.5 })
	let cut = -1
	return {
		parts: band ? [ink, wash, line, paidWash, paidLine] : [ink, wash, line],
		/** Each point is [across, the line's height, the band's top], and `zero` the height of zero, all in pixels. */
		draw(points: ReadonlyArray<readonly [number, number, number]>, zero: number) {
			let free = ""
			let paid = ""
			let under = ""
			for (const [across, down, top] of points) {
				free += `${free ? "L" : "M"}${across},${down}`
				if (!band) continue
				paid += `${paid ? "L" : "M"}${across},${top}`
				under = `L${across},${down}${under}`
			}
			const floor = Math.min(zero, foot)
			line.setAttribute("d", free)
			wash.setAttribute("d", `${free}L${x + width},${floor}L${x},${floor}Z`)
			if (band) {
				paidLine.setAttribute("d", paid)
				paidWash.setAttribute("d", `${paid}${under}Z`)
			}
			const share = Math.min(1, Math.max(0, (zero - y) / height))
			if (share === cut) return
			cut = share
			for (const stop of stops) stop.setAttribute("offset", String(share))
		},
	}
}
