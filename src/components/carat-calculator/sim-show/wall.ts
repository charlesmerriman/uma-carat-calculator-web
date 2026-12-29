/**
 * The wall of a "Pull all": every pull of the run as one small tile, in order,
 * left to right and down. Where a tile is, shared by the canvas that draws it
 * (PullWall) and by the top cards that rise out of it (PullStage).
 */
export interface WallShape {
	columns: number
	/** One tile and the gap after it, in px. */
	cell: number
	left: number
	top: number
}

/** A tile is never wider than this, so forty pulls are a neat block and not forty slabs. */
const WIDEST = 34

export function wallShape(count: number, width: number, height: number): WallShape {
	let cell = Math.min(WIDEST, Math.floor(Math.sqrt((width * height) / Math.max(count, 1))))
	// The square root ignores the last row's empty end, so it can come out a row too tall.
	while (cell > 3 && Math.ceil(count / Math.floor(width / cell)) * cell > height) cell--
	const columns = Math.min(count, Math.max(1, Math.floor(width / cell)))
	const rows = Math.ceil(count / columns)
	return { columns, cell, left: (width - columns * cell) / 2, top: (height - rows * cell) / 2 }
}

/** The middle of one pull's tile. */
export const tileMiddle = ({ columns, cell, left, top }: WallShape, index: number) => ({
	x: left + ((index % columns) + 0.5) * cell,
	y: top + (Math.floor(index / columns) + 0.5) * cell,
})
