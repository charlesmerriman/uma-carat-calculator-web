import { GOLD, PRISM, ceremonyBursts, type Burst } from "../sim-show/particles"

/** Rain that shows on a white window and on a dark one. */
const RAIN = ["#8ba6d0", "#a7bfe2", "#7690bd"] as const

const over = (kind: Burst["kind"], colors: readonly string[], count: number): Burst[] => [{ kind, at: 0, x: 0.5, y: 0.5, colors, count }]
/** Confetti from both sides of the window. */
const cannons = (colors: readonly string[], count: number): Burst[] =>
	[0.06, 0.94].map((x): Burst => ({ kind: "confetti", at: 0, x, y: 0.62, colors, count }))

/** `Place.mid` from which a run gets the ceremony a card gets: one in a hundred. */
export const RAREST = 0.99
/** And from which it wears the prize. */
export const PRIZED = 0.85

/**
 * What falls over the window with a result, by its luck alone (`Place.mid`).
 * Two seconds of it, over figures that are already there. A run that went as
 * runs go gets fair weather, which is nothing.
 *
 * Results had names until 2026-12-30, some for more than luck (a run that turned
 * round halfway, a run of other people's cards), each with weather to match. With
 * no name on screen, confetti over an unlucky run would only look like a mistake.
 */
export function weatherOf(luck: number): Burst[] {
	if (luck >= RAREST) return ceremonyBursts(0)
	if (luck >= PRIZED) return cannons([...PRISM, ...GOLD], 44)
	if (luck >= 0.6) return over("petals", ["#ffb3dc", "#ffd3ea", "#ff9ccf"], 34)
	if (luck >= 0.4) return []
	if (luck >= 0.15) return over("drizzle", RAIN, 60)
	return over("rain", RAIN, luck <= 0.01 ? 170 : 110)
}
