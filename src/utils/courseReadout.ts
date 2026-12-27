/**
 * Where the course map's readout chip goes (components/course/CourseCursor.tsx):
 * near the spot pointed at, inside the map's box, never over the spot. Pure
 * arithmetic in px; the component measures and hands the sizes in.
 */

/** Centred on `at`, slid just enough to stay between `from` and `to`. The near edge back. */
export function slideInside(at: number, size: number, from: number, to: number): number {
	return Math.max(from, Math.min(at - size / 2, to - size))
}

export interface ReadoutBox {
	/** The middle of the box, and its size. */
	x: number
	y: number
	width: number
	height: number
}

// The eight ways out from the spot, in the order they win a tie: above, the
// sides, below. Right and below are where a mouse arrow's own body is drawn.
const SIDES: readonly (readonly [number, number])[] = [[0, -1], [-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1], [0, 1]]
// How far out it may sit, in clearances: beside the spot, else a step further.
const REACHES = [1, 2]
// What a place costs. Hiding the spot is never worth it. Then the track, one for
// every point of it covered (a chip along the track covers ten or so): the
// stretch just ahead of the spot is what the pointer goes to next. Then a
// callout. A step further out costs a little, and a place keeps the chip until
// another is better by STAY, or it would hop about as the pointer moves.
const HIDES_SPOT = 1000
const ON_CHIP = 3
const FURTHER = 1
const STAY = 3

/**
 * The chip's place beside a spot on the track. `clear` is the air kept round
 * the spot, `path` the track as points and `half` its half-width, `chips` the
 * callouts already drawn, and `was` the place it has now (null for its first).
 */
export function placeReadout({ spot: [x, y], width, height, boxWidth, boxHeight, clear, path, half, chips, was }: {
	spot: readonly [number, number]
	width: number
	height: number
	boxWidth: number
	boxHeight: number
	clear: number
	path: readonly (readonly [number, number])[]
	half: number
	chips: readonly ReadoutBox[]
	was: number | null
}): { left: number; top: number; place: number } {
	let best = { left: 0, top: 0, place: 0, cost: Infinity }
	REACHES.flatMap((reach) => SIDES.map(([dx, dy]) => ({ dx, dy, air: clear * reach, further: reach > 1 }))).forEach(({ dx, dy, air, further }, place) => {
		const left = slideInside(x + dx * (air + width / 2), width, 0, boxWidth)
		const top = slideInside(y + dy * (air + height / 2), height, 0, boxHeight)
		const covers = (px: number, py: number, by: number) => px > left - by && px < left + width + by && py > top - by && py < top + height + by
		let cost = (place === was ? -STAY : 0) + (further ? FURTHER : 0)
		// Slid back from the box's edge, it may have come back over the spot.
		if (covers(x, y, clear * 0.6)) cost += HIDES_SPOT
		for (const [px, py] of path) if (covers(px, py, half)) cost += 1
		for (const chip of chips) {
			if (Math.abs(chip.x - left - width / 2) < (chip.width + width) / 2 && Math.abs(chip.y - top - height / 2) < (chip.height + height) / 2) cost += ON_CHIP
		}
		if (cost < best.cost) best = { left, top, place, cost }
	})
	return { left: best.left, top: best.top, place: best.place }
}
