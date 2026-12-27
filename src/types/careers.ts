/**
 * A stretch of days when a training career costs less TP or its races pay more,
 * or a change that starts one day and never ends: one row of `career_periods`
 * in /calculator-data.
 *
 * Read from the game's own files and dated by the API
 * (backend `calculatorapi/career_periods.py`). No carats here: what a day costs
 * or pays is the player's own numbers, worked out in utils/careerExpenses.ts.
 */
export interface CareerPeriod {
	/**
	 * "tp": `value` is what starting a career costs. "rewards": a percentage of the usual race carats.
	 *
	 * The three that never end. "max_rerolls": the most rerolls in one career. "reroll_pack": what a
	 * reroll costs whoever buys the pack, 0. "daily_pack_rewards": the percentage points the Daily
	 * Carat Pack adds to what a race pays that day.
	 */
	kind: "tp" | "rewards" | "max_rerolls" | "reroll_pack" | "daily_pack_rewards"
	value: number
	/** ISO instants. A daily reset between the two is a day of the period. */
	start: string
	/** Null: it never ends. */
	end: string | null
}
