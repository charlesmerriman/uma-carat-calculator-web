/**
 * A stretch of days when a training career costs half the TP, or its races pay
 * more: one row of `career_periods` in /calculator-data.
 *
 * Read from the game's own files and dated by the API
 * (backend `calculatorapi/career_periods.py`). No carats here: what a day costs
 * or pays is the player's own numbers, worked out in utils/careerExpenses.ts.
 */
export interface CareerPeriod {
	/** "tp": `value` is what starting a career costs. "rewards": a percentage of the usual race carats. */
	kind: "tp" | "rewards"
	value: number
	/** ISO instants. A daily reset between the two is a day of the period. */
	start: string
	end: string
}
