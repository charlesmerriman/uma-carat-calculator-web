import type { CalculationConstants } from "../types/constants"
import type { StepUpStrategyResult } from "./bannerHelpers"

/**
 * Stamp Banners: what a number of pulls costs, and what it is likely to finish.
 *
 *   A 5-pull costs 750 paid carats and rolls 1 to 5 stamps.
 *   Every 10 stamps unlocks a guaranteed 10-pull for 1,500: one SSR for certain,
 *   and one more roll of stamps.
 *   Stamps past ten count toward the next sheet. The banner closes after the
 *   third guaranteed 10-pull.
 *
 * Every pull costs the same (`stamp_pull_cost`, 150), so the plan is a number of
 * PULLS and the money is a multiplication. What luck decides is how much of it
 * is needed: 30 stamps take 16.84 rolls on average, 30 at the very worst.
 *
 * THE SHORT RULE, in units of five pulls. The k-th SSR comes from a guaranteed
 * 10-pull (2 units, one roll), and the k - 1 before it cost a unit more than a
 * roll each. So getting there costs `rolls + k + 1` units, where `rolls` is how
 * many it took to reach 10 x k stamps:
 *
 *   130 pulls are 26 units. All three SSR need 30 stamps from 26 - 4 = 22 rolls,
 *   which happens 99.66% of the time.
 *
 * It agrees with walking every path, which stampBanner.test.tsx does.
 */

/** A 5-pull: one roll of stamps, and the least a plan can buy. */
export const PULLS_PER_STAMP_ROLL = 5
/** A row that moves here from a step-up or a scout brings its number along: up to the next whole 5-pull. */
export const wholeStampPulls = (pulls: number): number => Math.ceil(pulls / PULLS_PER_STAMP_ROLL) * PULLS_PER_STAMP_ROLL
const STAMPS_PER_SHEET = 10
/** The sheets that end in a guaranteed 10-pull, so the SSRs a banner gives. */
export const STAMP_SHEETS = 3

/** What k guaranteed SSRs cost beyond their rolls, in units of five pulls. */
const unitsBeyondRolls = (ssrs: number): number => ssrs + 1

/** The most a banner can take: one stamp on every roll. 34 units, 170 pulls. */
export const STAMP_MOST_PULLS =
	(STAMPS_PER_SHEET * STAMP_SHEETS + unitsBeyondRolls(STAMP_SHEETS)) * PULLS_PER_STAMP_ROLL

/** Whole 5-pulls in a planned number, and no more than the banner takes. */
const unitsIn = (pulls: number): number =>
	pulls > 0 ? Math.floor(Math.min(pulls, STAMP_MOST_PULLS) / PULLS_PER_STAMP_ROLL) : 0

/**
 * The chance that `rolls` rolls give `needed` stamps or more. `odds` is the
 * chance of 1, 2, 3... stamps from one roll, as shares of their own sum (the
 * constants hold percents).
 *
 * A roll gives at least one stamp and at most `odds.length`, so both ends are
 * answered exactly: 1 is a promise and 0 is impossible, not a rounding.
 */
function chanceOfStamps(needed: number, rolls: number, odds: number[]): number {
	if (rolls >= needed) return 1
	if (rolls * odds.length < needed) return 0
	const total = odds.reduce((sum, odd) => sum + odd, 0)
	// still[s]: the chance of holding s stamps and not being there yet.
	let still = [1]
	for (let roll = 0; roll < rolls; roll++) {
		const next = Array<number>(needed).fill(0)
		still.forEach((chance, stamps) => {
			odds.forEach((odd, index) => {
				const after = stamps + index + 1
				if (after < needed) next[after] += (chance * odd) / total
			})
		})
		still = next
	}
	return 1 - still.reduce((sum, chance) => sum + chance, 0)
}

/** The chance that `units` buy at least `ssrs` guaranteed SSRs. */
const chanceOfSsrs = (ssrs: number, units: number, odds: number[]): number =>
	units <= unitsBeyondRolls(ssrs)
		? 0
		: chanceOfStamps(STAMPS_PER_SHEET * ssrs, units - unitsBeyondRolls(ssrs), odds)

/** The chance (0 to 1) of at least one, two and all three guaranteed SSRs. */
export function stampChances(pulls: number, constants: CalculationConstants): number[] {
	const units = unitsIn(pulls)
	return Array.from({ length: STAMP_SHEETS }, (_, index) => chanceOfSsrs(index + 1, units, constants.stamp_odds))
}

/**
 * The paid carats a plan really uses, on average: all of them until the banner
 * is finished, and nothing after. 130 pulls set 19,500 aside and use 15,630.
 *
 * Each unit is bought only if the ones before it didn't finish the banner.
 */
export function averageStampCost(pulls: number, constants: CalculationConstants): number {
	let bought = 0
	for (let before = 0; before < unitsIn(pulls); before++) {
		bought += 1 - chanceOfSsrs(STAMP_SHEETS, before, constants.stamp_odds)
	}
	return bought * PULLS_PER_STAMP_ROLL * constants.stamp_pull_cost
}

/** The fewest pulls that finish the banner at least this often: 130 for 0.99. */
export function pullsToFinish(chance: number, constants: CalculationConstants): number {
	for (let pulls = PULLS_PER_STAMP_ROLL; pulls < STAMP_MOST_PULLS; pulls += PULLS_PER_STAMP_ROLL) {
		if (stampChances(pulls, constants)[STAMP_SHEETS - 1] >= chance) return pulls
	}
	return STAMP_MOST_PULLS
}

/**
 * A chance as a cell writes it. Near the top the second decimal is the news
 * (99.66%), and only a certain one may say 100%. "–" is impossible, as on the
 * other odds strip.
 */
export function stampChanceText(chance: number): string {
	if (chance <= 0) return "–"
	if (chance >= 1) return "100%"
	const percent = chance * 100
	return percent < 99 ? `${percent.toFixed(1)}%` : `${Math.min(percent, 99.99).toFixed(2)}%`
}

/** A number of pulls worth planning, and its chance of all three SSRs as the odds strip writes it. */
export interface StampGoal {
	pulls: number
	chance: string
}

/**
 * What the pad offers: the first number of pulls that finishes the banner more
 * often than not (105, 63.0%; 100 is 44.0%), and the first that nearly always
 * does (130, 99.66%). Never the banner's limit: 170 is one stamp on every roll,
 * and nobody should set carats aside for that (the team, 2026-12-30).
 */
export const stampGoals = (constants: CalculationConstants): StampGoal[] =>
	[0.5, 0.99].map((chance) => {
		const pulls = pullsToFinish(chance, constants)
		return { pulls, chance: stampChanceText(stampChances(pulls, constants)[STAMP_SHEETS - 1]) }
	})

export interface StampStrategyInput {
	/** Pulls the user planned. Not clamped by the caller. */
	plannedPulls: number
	/** Purchased carats available before this banner. It takes NOTHING else. */
	paidCarats: number
	constants: CalculationConstants
}

/**
 * The payment strategy for one Stamp Banner, in the shape applyStepUpStrategy
 * returns, so the engine reads all three paid banners the same way.
 *
 * Charged in FULL, though good luck stops early: a later banner must not be
 * promised carats that bad luck would take. The same two clamps as the others,
 * so 130 pulls with 15,000 paid carats:
 *
 *   cost 26 x 750 = 19,500, balance after -4,500 (the shortfall is the message)
 *   most possible: 100
 */
export function applyStampStrategy(input: StampStrategyInput): StepUpStrategyResult {
	const { plannedPulls, paidCarats, constants } = input
	const unitCost = constants.stamp_pull_cost * PULLS_PER_STAMP_ROLL
	const units = unitsIn(plannedPulls)
	// `!(x > 0)` also catches NaN, and a price of 0 would divide by zero.
	const affordable = !(paidCarats > 0) ? 0 : unitCost > 0 ? Math.floor(paidCarats / unitCost) * PULLS_PER_STAMP_ROLL : STAMP_MOST_PULLS
	return {
		paidCarats: paidCarats - units * unitCost,
		caratsSpent: units * unitCost,
		maxPossibleSteps: Math.min(STAMP_MOST_PULLS, affordable),
		chargeableSteps: units * PULLS_PER_STAMP_ROLL,
		stepLabel: String(units * PULLS_PER_STAMP_ROLL),
	}
}
