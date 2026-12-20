/**
 * Team Rank: what each runner adds, the team's sum, and the step it lands on.
 *
 * THE FORMULA (notes/team-trials-plan.md, "The Team Rank sum, to the point"):
 *
 *   one runner = floor(evaluation × distance rate × surface rate × strategy rate)
 *   the team   = the sum over its runners
 *
 * The three rates come from the game's `team_stadium_evaluation_rate` table by
 * her aptitude LETTER for the race she is placed in. The floor is PER RUNNER:
 * the owner's fifteen runners give 284,204, the game's own figure, to the
 * point. Rounding each gives 284,206 and flooring the sum gives 284,206 too,
 * so the test in teamTrialsRating.test.ts is what holds this.
 *
 * Worked example (Oguri Cap on Dirt, evaluation 17,611, Mile A, Dirt B, Pace A):
 *
 *   17,611 × 100% × 90% × 100% = 15,849.9  →  15,849
 *
 * THE RULES ARE A PARAMETER. Every function takes the tables the API sent
 * (GET /team-trials/rules), never a module-scope copy: a game update changes
 * them without a web build (the income engine's rule, for the same reason).
 * What IS a constant here is the shape of the mode: five races, four
 * strategies, and which aptitude each one reads.
 *
 * Pure: no React, no fetch, no clock.
 */

import type { AptitudeKey } from "../types/pvpTeam"
import type { TeamTrialsRules, TrialsRaceKey, TrialsRankStep, TrialsStyle } from "../types/teamTrials"

export type Aptitudes = Record<AptitudeKey, number | null>

export interface TrialsRace {
	key: TrialsRaceKey
	label: string
	/** The aptitude the race's distance reads. The Dirt race is a Mile. */
	distance: AptitudeKey
	distanceName: string
	surface: AptitudeKey
	surfaceName: string
}

/** The five races, in the game's order. */
export const TRIALS_RACES: readonly TrialsRace[] = [
	{ key: "sprint", label: "Sprint", distance: "short", distanceName: "Sprint", surface: "turf", surfaceName: "Turf" },
	{ key: "mile", label: "Mile", distance: "mile", distanceName: "Mile", surface: "turf", surfaceName: "Turf" },
	{ key: "medium", label: "Medium", distance: "medium", distanceName: "Medium", surface: "turf", surfaceName: "Turf" },
	{ key: "long", label: "Long", distance: "long", distanceName: "Long", surface: "turf", surfaceName: "Turf" },
	{ key: "dirt", label: "Dirt", distance: "mile", distanceName: "Mile", surface: "dirt", surfaceName: "Dirt" },
]

export function trialsRace(key: TrialsRaceKey): TrialsRace {
	return TRIALS_RACES.find((race) => race.key === key) ?? TRIALS_RACES[0]
}

/**
 * The race's two letters, the one it is named for first: Sprint then Turf,
 * and on the Dirt race (a Mile) Dirt then Mile. A list that sorts or filters
 * by a letter takes ONE of them, never both (Daptrius, 2026-12-18: surface and
 * distance "should be separate", the player's call): the uma picker's sort and
 * switches (TrialsPicker.tsx) and Train next's umas (TrainNext.tsx).
 */
export function raceLetters(race: TrialsRace): { key: AptitudeKey; name: string }[] {
	const distance = { key: race.distance, name: race.distanceName }
	const surface = { key: race.surface, name: race.surfaceName }
	return race.key === "dirt" ? [surface, distance] : [distance, surface]
}

/** The four strategies in the game's order, which is also `running_style` 1..4. */
export const TRIALS_STYLES: ReadonlyArray<{ key: TrialsStyle; label: string }> = [
	{ key: "front", label: "Front" },
	{ key: "pace", label: "Pace" },
	{ key: "late", label: "Late" },
	{ key: "end", label: "End" },
]

export function styleLabel(style: TrialsStyle): string {
	return TRIALS_STYLES.find((entry) => entry.key === style)?.label ?? style
}

const LETTERS = ["G", "F", "E", "D", "C", "B", "A", "S"]

/** 1..8 as G..S, or null for a blank or unknown aptitude. */
export function aptitudeLetter(value: number | null | undefined): string | null {
	return value != null && value >= 1 && value <= 8 ? LETTERS[value - 1] : null
}

// The game's `proper_type` numbers in the rate table.
const RATE_DISTANCE = 1
const RATE_SURFACE = 2
const RATE_STYLE = 3
/** A rate is in ten-thousandths: 10000 is the whole evaluation. */
const RATE_WHOLE = 10000

/**
 * The rate for one letter, in ten-thousandths, or null when the letter is
 * blank (a hand entry) or the table has no row for it. Null means "left out
 * of the sum", never zero.
 */
function rateFor(rules: TeamTrialsRules, properType: number, letter: number | null | undefined): number | null {
	if (letter == null) return null
	const row = rules.evaluation_rates.find((entry) => entry.proper_type === properType && entry.proper_rank === letter)
	return row ? row.rate : null
}

/** The three rates for one place, each a fraction (0.9) or null when her letter is blank. */
export interface SlotRates {
	distance: number | null
	surface: number | null
	style: number | null
}

export function slotRates(rules: TeamTrialsRules, apt: Aptitudes, race: TrialsRace, style: TrialsStyle): SlotRates {
	const fraction = (rate: number | null) => (rate === null ? null : rate / RATE_WHOLE)
	return {
		distance: fraction(rateFor(rules, RATE_DISTANCE, apt[race.distance])),
		surface: fraction(rateFor(rules, RATE_SURFACE, apt[race.surface])),
		style: fraction(rateFor(rules, RATE_STYLE, apt[style])),
	}
}

/**
 * What an evaluation adds to Team Rank in `race` on `style`.
 *
 * A blank letter leaves its rate out (the plan's "A veteran typed in by
 * hand": her rating is then a ceiling, which `ratingIsCeiling` reports).
 *
 * Whole numbers all the way: the rates are ten-thousandths, so the product is
 * exact in BigInt and the division floors it. Floats would be right almost
 * always and wrong by one on a product like 0.7 × 3.
 */
export function ratingOf(rules: TeamTrialsRules, score: number | null | undefined, apt: Aptitudes, race: TrialsRace, style: TrialsStyle): number {
	if (score == null || !Number.isFinite(score) || score <= 0) return 0
	const rates = [
		rateFor(rules, RATE_DISTANCE, apt[race.distance]),
		rateFor(rules, RATE_SURFACE, apt[race.surface]),
		rateFor(rules, RATE_STYLE, apt[style]),
	]
	let product = BigInt(Math.floor(score))
	let whole = 1n
	for (const rate of rates) {
		if (rate === null) continue
		product *= BigInt(rate)
		whole *= BigInt(RATE_WHOLE)
	}
	return Number(product / whole)
}

/** Whether a letter this place reads is blank, so her rating is an upper bound. */
export function ratingIsCeiling(apt: Aptitudes, race: TrialsRace, style: TrialsStyle): boolean {
	return apt[race.distance] == null || apt[race.surface] == null || apt[style] == null
}

/**
 * The strategy a veteran starts on in the picker: the one she was trained on
 * (`running_style` 1..4, from an import) when it is at least as good as her
 * best letter, else her best strategy letter, Front first on a tie. All four
 * blank (a hand entry with no aptitudes) falls back to `fallback`, her uma's
 * own letters.
 */
export function bestStyle(apt: Aptitudes, trained?: number | null, fallback?: Aptitudes): TrialsStyle {
	const blank = TRIALS_STYLES.every((style) => apt[style.key] == null)
	const letters = blank && fallback ? fallback : apt
	let best = TRIALS_STYLES[0]
	for (const style of TRIALS_STYLES) {
		if ((letters[style.key] ?? 0) > (letters[best.key] ?? 0)) best = style
	}
	const trainedStyle = trained != null ? TRIALS_STYLES[trained - 1] : undefined
	if (trainedStyle && (letters[trainedStyle.key] ?? 0) >= (letters[best.key] ?? 0)) return trainedStyle.key
	return best.key
}

/** Where a Team Rank figure sits on the ladder. */
export interface TeamRank {
	/** The step it has reached, or null under the first step. */
	step: TrialsRankStep | null
	/** The step after it, or null at the top. */
	next: TrialsRankStep | null
	/** Points still needed for `next`, 0 at the top. */
	toNext: number
	/** 0..1 through the current step, for the bar. */
	progress: number
}

export function rankOf(rules: TeamTrialsRules, value: number): TeamRank {
	const steps = [...rules.rank_steps].sort((a, b) => a.min - b.min)
	let step: TrialsRankStep | null = null
	let next: TrialsRankStep | null = null
	for (const candidate of steps) {
		if (value >= candidate.min) step = candidate
		else {
			next = candidate
			break
		}
	}
	const from = step?.min ?? 0
	const span = next ? next.min - from : 1
	return {
		step,
		next,
		toNext: next ? next.min - value : 0,
		progress: next ? Math.max(0, Math.min(1, (value - from) / span)) : 1,
	}
}

/**
 * How many runners a race fields for the account's class. The account holds a
 * class NAME ("Class 6", "Class 5.5": TeamTrialsRank has no number), so the
 * number is read from the name and looked up in the game's class table.
 * Anything unreadable, and a guest with no class, gives three.
 */
export function runnersPerRace(rules: TeamTrialsRules, className: string | null | undefined): number {
	const FULL = 3
	const match = className ? /(\d+)/.exec(className) : null
	if (!match) return FULL
	const row = rules.classes.find((entry) => entry.team_class === Number(match[1]))
	if (!row || row.runners_per_race < 1 || row.runners_per_race > FULL) return FULL
	return row.runners_per_race
}

/** "three runners a race", for the bar. */
export function runnersText(count: number): string {
	return `${["", "one runner", "two runners", "three runners"][count] ?? `${count} runners`} a race`
}

/** "15,849". */
export function formatPoints(value: number): string {
	return Math.round(value).toLocaleString("en-US")
}
