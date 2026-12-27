/**
 * The axes the forecast's charts share: the carats and pulls views
 * (ForecastPlot) and the ticket charts under them (ForecastTickets), which
 * stand on the same dates and must line up with them.
 */

import type { MouseEvent } from "react"

/** The x axis's own text. */
export const AXIS_TICK = { fill: "var(--color-gray-400)", fontSize: 11 }

/** Room for the y axis's numbers, the same on every chart so their left edges meet. */
export const Y_AXIS_WIDTH = 44

/** The plot's margins, the same on every chart so their right edges meet. */
export const PLOT_MARGIN = { top: 16, right: 20, bottom: 4, left: 4 }

/**
 * The vertex nearest a click, by the same measure the readout uses, so a click
 * picks the date on screen. Worked out from the pointer and not read off
 * Recharts' `activeLabel`: a mouse move sets that, and a finger's tap makes its
 * move and its click at once, so a tap got the place tapped before it.
 */
export function vertexUnderPointer(vertices: readonly { t: number }[], event: MouseEvent<Element>, start: number, end: number): number {
	const box = event.currentTarget.getBoundingClientRect()
	const left = box.left + PLOT_MARGIN.left + Y_AXIS_WIDTH
	const width = box.right - PLOT_MARGIN.right - left
	const at = start + ((event.clientX - left) / width) * (end - start)
	return vertices.reduce((nearest, { t }) => (Math.abs(t - at) < Math.abs(nearest - at) ? t : nearest), start)
}

/**
 * Round ticks (1, 2, 5 x 10^n) covering [min, max] in about `count` steps,
 * outward on both ends so nothing runs off the plot. Ours rather than
 * Recharts': its own rounding picked 12.5K steps, which nobody counts in.
 */
export function niceTicks(min: number, max: number, count: number): number[] {
	const span = Math.max(1, max - min)
	const raw = span / count
	const magnitude = 10 ** Math.floor(Math.log10(raw))
	const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? 10 * magnitude
	const first = Math.floor(min / step)
	const last = Math.max(first + 1, Math.ceil(max / step))
	const ticks: number[] = []
	for (let i = first; i <= last; i++) ticks.push(Math.round(i * step))
	return ticks
}

/** First-of-month UTC instants inside [start, end]. */
export function monthStarts(start: number, end: number): number[] {
	const out: number[] = []
	const d = new Date(start)
	let cursor = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)
	while (cursor <= end) {
		out.push(cursor)
		const c = new Date(cursor)
		cursor = Date.UTC(c.getUTCFullYear(), c.getUTCMonth() + 1, 1)
	}
	return out
}
