import type { PlanResult } from "../../../utils/planLuck"
import { GOLD, PRISM, ceremonyBursts, type Burst } from "../sim-show/particles"

/** Rain that shows on a white window and on a dark one. */
const RAIN = ["#8ba6d0", "#a7bfe2", "#7690bd"] as const

const over = (kind: Burst["kind"], colors: readonly string[], count: number): Burst[] => [{ kind, at: 0, x: 0.5, y: 0.5, colors, count }]
/** Confetti from both sides of the window. */
const cannons = (colors: readonly string[], count: number): Burst[] =>
	[0.06, 0.94].map((x): Burst => ({ kind: "confetti", at: 0, x, y: 0.62, colors, count }))

/**
 * What falls over the window as a result is named: the racing day its name
 * speaks of. Two seconds of it, over figures that are already there. A run that
 * went as runs go gets fair weather, which is nothing.
 */
export const RESULT_WEATHER: Record<PlanResult, Burst[]> = {
	// One run in a hundred: the ceremony a card gets (PlanRunWindow).
	protagonist: ceremonyBursts(0),
	favorite: cannons([...PRISM, ...GOLD], 44),
	good: over("petals", ["#ffb3dc", "#ffd3ea", "#ff9ccf"], 34),
	flying: over("streaks", [...GOLD, PRISM[2]], 30),
	lateCharge: over("streaks", [...GOLD, PRISM[2]], 30),
	exchange: over("petals", GOLD, 36),
	popular: cannons(PRISM, 26),
	average: [],
	heavy: over("drizzle", RAIN, 60),
	rain: over("rain", RAIN, 110),
	underdog: over("rain", RAIN, 170),
}
