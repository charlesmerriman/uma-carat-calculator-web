import type { CardFinish } from "./pullSimulator"
import { copiesCame, finishOf, rowEndings, scoreOf, type PlanRow, type RowEnding, type RowPlay } from "./planRun"

/**
 * HOW LUCKY A RUN OF A WHOLE PLAN WAS (notes/simulate-plan-plan.md, "How luck is
 * measured"). "Luckier than 61% of runs" means exactly that: 61% of all the runs
 * this plan can have score lower. Nothing is sampled.
 *
 * Every row has a table of all its endings (planRun.ts rowEndings), each with a
 * chance and a score in whole pulls. Two rows together: every pair of endings, the
 * chances multiplied and the scores added. Adding the rows in one by one gives the
 * chance of every total score, and a run's place is the sum of the ones under it.
 *
 *   two rows, one run:  -100 (never came) + 93 (came on pull 34) = -7
 *   45.95% of runs score under -7, 2.63% exactly -7, 51.42% over
 *
 * planLuck.test.ts holds this to 50,000 played runs, and to that example.
 */

/** The chance of every whole score, from `low` up. */
export interface Spread {
	low: number
	chances: Float64Array
}

/** Where a score stands among all the plan's runs, as shares of 1. */
export interface Place {
	below: number
	same: number
	above: number
	/** `below` and half of `same`: 0.5 is the middle run whatever the plan's size. */
	mid: number
}

/** Everything about a plan's luck that is the same for every run of it. */
export interface PlanOdds {
	all: Spread
	/** After each row, the scores eight runs in ten are between. */
	band: { low: number; high: number }[]
	/** Each row's endings, for how a row went against its own odds. */
	endings: RowEnding[][]
	/** Cards that come in an average run, of `cardCount`. */
	averageCards: number
	cardCount: number
}

const NOTHING_YET: Spread = { low: 0, chances: new Float64Array([1]) }

/** The rows so far, and one more. */
function addRow({ low, chances }: Spread, row: PlanRow, endings: RowEnding[]): Spread {
	const scores = new Map<number, number>()
	for (const ending of endings) {
		const score = scoreOf(row, ending.pulls, ending)
		scores.set(score, (scores.get(score) ?? 0) + ending.chance)
	}
	let least = Infinity
	let most = -Infinity
	for (const score of scores.keys()) {
		least = Math.min(least, score)
		most = Math.max(most, score)
	}
	const next = new Float64Array(chances.length + most - least)
	for (const [score, chance] of scores) {
		const shift = score - least
		for (let i = 0; i < chances.length; i++) next[shift + i] += chances[i] * chance
	}
	// Ends too unlikely to matter go, or 60 rows would carry thousands of empty scores.
	let from = 0
	let to = next.length
	while (from < to - 1 && next[from] < 1e-15) from++
	while (to > from + 1 && next[to - 1] < 1e-15) to--
	return { low: low + least + from, chances: next.slice(from, to) }
}

/** The score a share of runs stay at or under. */
function scoreAt({ low, chances }: Spread, share: number): number {
	let sum = 0
	for (let i = 0; i < chances.length; i++) {
		sum += chances[i]
		if (sum >= share) return low + i
	}
	return low + chances.length - 1
}

const placed = (below: number, same: number, above: number): Place => ({ below, same, above, mid: below + same / 2 })

export function placeOf({ low, chances }: Spread, score: number): Place {
	let below = 0
	let same = 0
	let above = 0
	chances.forEach((chance, i) => {
		if (low + i < score) below += chance
		else if (low + i === score) same += chance
		else above += chance
	})
	return placed(below, same, above)
}

/** How one row went, among all the ways it could have. */
export function rowPlace(play: RowPlay, endings: RowEnding[]): Place {
	let below = 0
	let same = 0
	let above = 0
	for (const ending of endings) {
		const score = scoreOf(play.row, ending.pulls, ending)
		if (score < play.score) below += ending.chance
		else if (score === play.score) same += ending.chance
		else above += ending.chance
	}
	return placed(below, same, above)
}

/** A row's one or two cards as they ended, or none on a scout. */
export const cardsOf = (finish: RowPlay["finish"]): CardFinish[] =>
	finish ? (finish.second ? [finish.first, finish.second] : [finish.first]) : []

/** How long the work may hold the page before it lets it breathe: under a frame. */
const TURN_MS = 12

/** Lets the browser draw and answer a press. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve))

/**
 * Works a plan's luck out, once for all its runs. A 60-row plan is a few hundred
 * milliseconds of adding up, a second or more on a slow phone, so it stops for air
 * between rows and gives up when `signal` says the window has closed.
 */
export async function planOdds(rows: PlanRow[], signal?: AbortSignal): Promise<PlanOdds | null> {
	const endings: RowEnding[][] = []
	const band: PlanOdds["band"] = []
	let all = NOTHING_YET
	let averageCards = 0
	let cardCount = 0
	let since = performance.now()
	for (const row of rows) {
		const ways = rowEndings(row)
		endings.push(ways)
		for (const ending of ways) {
			const cards = cardsOf(finishOf(row, ending))
			averageCards += ending.chance * cards.filter((card) => copiesCame(card) > 0).length
		}
		cardCount += (row.run.first ? 1 : 0) + (row.run.second ? 1 : 0)
		all = addRow(all, row, ways)
		band.push({ low: scoreAt(all, 0.1), high: scoreAt(all, 0.9) })
		if (performance.now() - since > TURN_MS) {
			await breathe()
			if (signal?.aborted) return null
			since = performance.now()
		}
	}
	return { all, band, endings, averageCards, cardCount }
}

/** One run read against its plan's odds. */
export interface PlanReading {
	place: Place
	score: number
	/** Cards that came, of `PlanOdds.cardCount`. */
	came: number
	pulls: number
}

export function readRun(odds: PlanOdds, plays: RowPlay[]): PlanReading {
	const score = plays.reduce((sum, play) => sum + play.score, 0)
	return {
		place: placeOf(odds.all, score),
		score,
		came: plays.flatMap(({ finish }) => cardsOf(finish)).filter((card) => copiesCame(card) > 0).length,
		pulls: plays.reduce((sum, { pulls }) => sum + pulls.length, 0),
	}
}

/**
 * "Luckier than", "61%". The bigger side of the run, rounded down so it never
 * claims more than is so, with a decimal from 99% up. Equal scores are on neither
 * side; where they are the biggest group (a tiny plan) the text says that instead.
 */
export function percentText({ below, same, above }: Place): { lead: "Luckier than" | "Unluckier than" | "Same as"; percent: string } {
	const shown = (share: number) => {
		// The nudge is for sums like 0.28999999999999998, and no strict share is all of them.
		const percent = Math.min(share * 100 + 1e-9, 99.9)
		return `${percent >= 99 ? Math.floor(percent * 10) / 10 : Math.floor(percent)}%`
	}
	if (same > below && same > above) return { lead: "Same as", percent: shown(same) }
	return below >= above ? { lead: "Luckier than", percent: shown(below) } : { lead: "Unluckier than", percent: shown(above) }
}
