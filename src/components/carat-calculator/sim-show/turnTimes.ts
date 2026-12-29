/**
 * How long each banner's turn in a whole plan's run lasts, in ms. A banner that
 * gave something gets longer than one that didn't, and the luckiest the longest,
 * so the run has a beat to it and still ends when it always did: the finish
 * comes out of the same six seconds.
 */

/** A turn on average, and the most every turn together may take. */
const TURN_MS = 420
const TURNS_MS = 5200
/** The name, and the percentage counting up. */
export const FINISH_MS = 750

const WEIGHTS = { best: 1.8, came: 1.2, none: 0.8 } as const
export type TurnKind = keyof typeof WEIGHTS

export function turnTimes(kinds: TurnKind[]): number[] {
	const total = Math.min(TURN_MS * kinds.length, TURNS_MS)
	const weight = kinds.reduce((sum, kind) => sum + WEIGHTS[kind], 0)
	return kinds.map((kind) => (WEIGHTS[kind] / weight) * total)
}
