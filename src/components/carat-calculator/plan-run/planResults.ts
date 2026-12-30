import type { PlanResult } from "../../../utils/planLuck"

/**
 * What each result is called. Which run gets which is planLuck.ts RESULT_RULES.
 * The words are the track's and nobody's brand, and the joke is on the luck,
 * never on the player. A name is ALL a result says: each had a line of its own
 * until 2026-12-30, and players found them forced.
 */
export const PLAN_RESULTS: Record<PlanResult, string> = {
	protagonist: "The Protagonist",
	underdog: "The Underdog",
	exchange: "Regular at the Exchange",
	popular: "Popular With Everyone Else",
	flying: "Flying Start",
	lateCharge: "Late Charge",
	favorite: "Crowd Favorite",
	good: "Good Going",
	average: "Right on the Average",
	heavy: "Heavy Going",
	rain: "Caught in the Rain",
}
