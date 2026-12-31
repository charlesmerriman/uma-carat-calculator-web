/**
 * The arithmetic of the forecast's bend (bend.ts draws it): two lines paired up
 * point by point, and how far along each point is at a moment.
 */

/** A corner of the line: the free carats, and the paid band's top over them (the same without a band). */
export interface Corner {
	t: number
	value: number
	top: number
}

/** A corner both lines have, where it was and where it goes. */
export interface PairedCorner {
	t: number
	from: Pick<Corner, "value" | "top">
	to: Pick<Corner, "value" | "top">
}

/** A line's height at a date it may have no corner on; at a drop, the height it arrives at. */
export function heightAt(line: readonly Corner[], t: number): Pick<Corner, "value" | "top"> {
	const next = line.findIndex((corner) => corner.t >= t)
	if (next === -1) return line[line.length - 1]
	if (next === 0 || line[next].t === t) return line[next]
	const [a, b] = [line[next - 1], line[next]]
	const share = (t - a.t) / (b.t - a.t)
	return { value: a.value + (b.value - a.value) * share, top: a.top + (b.top - a.top) * share }
}

/**
 * Every date either line has a corner on. A drop is several corners on one date;
 * the line with fewer of them there holds its last one, so a drop that wasn't
 * there grows out of a level line.
 */
export function pairLines(from: readonly Corner[], to: readonly Corner[]): PairedCorner[] {
	const pairs: PairedCorner[] = []
	let i = 0
	let j = 0
	while (i < from.length || j < to.length) {
		const t = Math.min(from[i]?.t ?? Infinity, to[j]?.t ?? Infinity)
		const [a, b] = [i, j]
		while (from[i]?.t === t) i++
		while (to[j]?.t === t) j++
		const was = i > a ? from.slice(a, i) : [heightAt(from, t)]
		const goes = j > b ? to.slice(b, j) : [heightAt(to, t)]
		for (let k = 0; k < Math.max(was.length, goes.length); k++) {
			pairs.push({ t, from: was[Math.min(k, was.length - 1)], to: goes[Math.min(k, goes.length - 1)] })
		}
	}
	return pairs
}

/** The date the change starts at; null when the two lines are one. */
export function firstChange(pairs: readonly PairedCorner[]): number | null {
	return pairs.find(({ from, to }) => from.value !== to.value || from.top !== to.top)?.t ?? null
}

/** The share of the bend the plan's last day waits before it sets off. */
const LATEST_START = 0.21

const easeOut = (progress: number) => 1 - (1 - Math.min(1, Math.max(0, progress))) ** 3

/**
 * How far a point is, 0 to 1, `progress` into the bend. The change sets off at
 * the banner that was edited and runs on to the right, `after` being how far
 * past it the point is, as a share of the way to the end.
 */
export const reached = (progress: number, after: number): number =>
	easeOut((progress - Math.max(0, after) * LATEST_START) / (1 - LATEST_START))

export const between = (from: number, to: number, share: number): number => from + (to - from) * share
