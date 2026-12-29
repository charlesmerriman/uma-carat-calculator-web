import type { PlanReading, PlanResult } from "../../../utils/planLuck"

/**
 * What each result is called, and its one line. Which run gets which is
 * planLuck.ts RESULT_RULES. The joke is on the luck, never on the player, the
 * words are the track's and nobody's brand, and a number in a line must be true
 * of the run it is under.
 */
export const PLAN_RESULTS: Record<PlanResult, { name: string; line: (run: PlanReading) => string }> = {
	protagonist: { name: "The Protagonist", line: () => "The story bends around you. One run in a hundred goes like this." },
	underdog: { name: "The Underdog", line: () => "One run in a hundred is this rough. The sequel is about you." },
	exchange: { name: "Regular at the Exchange", line: (run) => `${run.exchanged} cards over the counter. They know your order by now.` },
	popular: { name: "Popular With Everyone Else", line: (run) => `${run.others} other SSRs and ★3s came along. Nobody invited them.` },
	flying: { name: "Flying Start", line: () => "Ten lengths clear at the first turn. Then came the hill." },
	lateCharge: { name: "Late Charge", line: () => "Dead last on the far side. Somebody check the replay." },
	favorite: { name: "Crowd Favorite", line: () => "Nobody in the stands is surprised. Some of them are jealous." },
	good: { name: "Good Going", line: () => "Firm turf, light wind, no complaints." },
	average: { name: "Right on the Average", line: () => "A math teacher somewhere just smiled." },
	heavy: { name: "Heavy Going", line: () => "Mud up to the knees. Still finished." },
	rain: { name: "Caught in the Rain", line: () => "The umbrella was on the other banner." },
}
