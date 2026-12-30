import type { BannerResources } from "../hooks/bannerResources"
import type { UserPlannedBanner } from "../types"
import { plannedBannerTarget } from "./bannerHelpers"
import { shownCarats } from "./bannerRowFigures"
import { isCharged, projectionWalkOrder } from "./incomeProjection"
import { oddsTarget } from "./oddsDisplay"
import { isScout } from "./paidBanner"
import { MAX_COPIES, pityExchanges } from "./probabilityCalculations"
import { finishRun, rollPulls, type CardFinish, type PullOutcome, type PullResult, type RunFinish } from "./pullSimulator"
import { endRun, rowRun, type RowRun, type RowRunInput } from "./simulateRow"

/**
 * One made-up run of a WHOLE PLAN (notes/simulate-plan-plan.md): every counted
 * row once, in date order, each through simulateRow.ts, which holds the odds.
 * How lucky the run was is planLuck.ts, worked out from `rowEndings` here.
 *
 * WHAT A ROW DOES. An ordinary banner pulls ten at a time and stops after the
 * ten that reaches its goal, or at the planned number. A step-up and a batch of
 * scouts make every one planned: a step-up's certain pick is on step 5, so
 * stopping earlier would throw it away.
 *
 * THE ROWS DON'T TOUCH EACH OTHER. Carats a row saves buy nothing on a later one:
 * each keeps its planned number and its own projection's ten-pulls, so its
 * chances stay its strip's, and the plan's exact luck can be worked out by
 * adding the rows up. What was saved shows once, in `freeCaratsAtEnd`.
 *
 * Pure, and `random` is passed in. Nothing here is saved or sent, and nothing
 * writes to the plan.
 */

/** The copies a row pulls for, owned and free ones included. `second` is 0 on a one-card row. */
export interface RowGoal {
	first: number
	second: number
}

export interface PlanRow {
	/** The row's place in `userPlannedBannerData`. */
	index: number
	banner: UserPlannedBanner
	run: RowRun
	/** Null on a row that makes every planned pull. */
	goal: RowGoal | null
	/**
	 * What one copy is worth, in pulls: how many the row takes on average to give one
	 * (133 at 0.75%). 0 on a row with nothing to be lucky about, a scout.
	 */
	worth: number
}

/** A row's run: its results up to where it stopped. */
export interface RowPlay {
	row: PlanRow
	pulls: PullResult[]
	/** Null on a scout, which names no card. */
	finish: RunFinish | null
	/** Copies the pulls gave by chance: a step 5 pick was certain, so it isn't one. */
	rolled: RowCopies
	/** Pulls ahead of the average run of this row, or behind it. */
	score: number
}

export interface RowCopies {
	first: number
	second: number
}

/** One way a row can end, and its chance. */
export interface RowEnding extends RowCopies {
	pulls: number
	chance: number
}

const TEN = 10

/** A pull that can only give one thing: a step 5 pick, a scout's last pull. No luck is in it. */
const isCertain = (outcomes: PullOutcome[]): boolean => outcomes.length === 1

const chanceOf = (outcomes: PullOutcome[], id: number | undefined): number =>
	id === undefined || isCertain(outcomes)
		? 0
		: outcomes.reduce((sum, outcome) => sum + (outcome.result === id ? outcome.chance : 0), 0)

export interface PlanRowsInput extends Omit<RowRunInput, "plannedBanner" | "resources" | "fundedReservedCopies" | "pool"> {
	userPlannedBannerData: UserPlannedBanner[]
	/** The projection's rows, and the instant they were worked out from. */
	resources: BannerResources[]
	now: Date
}

/** The rows a run makes, in the order the projection charges them. */
export function planRows({ userPlannedBannerData, resources, now, ...shared }: PlanRowsInput): PlanRow[] {
	return projectionWalkOrder(userPlannedBannerData, now).flatMap((entry): PlanRow[] => {
		const { banner, index } = entry
		const row = resources[index]
		if (!row || !isCharged(entry, now)) return []
		const run = rowRun({
			...shared,
			plannedBanner: banner,
			resources: row,
			// bannerRowFigures' sum: a charged row's banner is never over.
			fundedReservedCopies: row.reservedFunding.selectors + row.reservedFunding.crystals,
		})
		return run ? [{ index, banner, run, goal: rowGoal(banner, run), worth: copyWorth(run) }] : []
	})
}

/**
 * What a row stops at. The odds' own target (one uma, MLB of a support, or the
 * row's saved choice), but never less than the plan is sure to give, and always at
 * least one copy more than is in hand before the first pull.
 *
 *   uma, 200 pulls, none owned:  1          uma, 400 pulls (2 exchanges):  2
 *   uma, one owned:              2          a card that is already MLB:    no goal, every pull is made
 */
function rowGoal(banner: UserPlannedBanner, run: RowRun): RowGoal | null {
	const { first, second, rules } = run
	if (!first || plannedBannerTarget(banner).type === "StepUp") return null
	const target = oddsTarget(banner).copies
	const inHand = rules.ownedFirst + rules.reservedCopies
	const goalFrom = (held: number, sure: number) =>
		held >= MAX_COPIES ? null : Math.min(MAX_COPIES, Math.max(target, sure, held + 1))
	if (!second) {
		const goal = goalFrom(inHand, inHand + pityExchanges(run.pulls.length, rules.alreadyMade))
		return goal === null ? null : { first: goal, second: 0 }
	}
	// The free copies are one pot for both cards, so neither is sure of any.
	const firstGoal = goalFrom(inHand, 0)
	const secondGoal = goalFrom(rules.ownedSecond, 0)
	return firstGoal === null && secondGoal === null ? null : { first: firstGoal ?? 0, second: secondGoal ?? 0 }
}

/** Pulls to a copy, on average, of the row's own cards. A whole number, so the scores are too. */
function copyWorth({ pulls, first, second }: RowRun): number {
	const copies = pulls.reduce((sum, outcomes) => sum + chanceOf(outcomes, first?.id) + chanceOf(outcomes, second?.id), 0)
	return copies > 0 ? Math.round(pulls.length / copies) : 0
}

/** Pulls ahead of average: what the copies that came are worth, less the pulls made. About 0 on an average run. */
export const scoreOf = (row: PlanRow, pulls: number, copies: RowCopies): number =>
	row.worth === 0 ? 0 : (copies.first + copies.second) * row.worth - pulls

/** Whether the goal is reached after this many pulls, the free copies due by then counted. */
function goalReached({ run, goal }: PlanRow, copies: RowCopies, pulls: number): boolean {
	if (!goal) return false
	const { rules } = run
	const free = pityExchanges(pulls, rules.alreadyMade) + rules.reservedCopies
	const short = (wanted: number, held: number) => Math.max(wanted - held, 0)
	return short(goal.first, rules.ownedFirst + copies.first) + short(goal.second, rules.ownedSecond + copies.second) <= free
}

/**
 * Plays one row. Every planned pull is rolled and the run is then cut after the
 * ten that reached the goal, which is the same as stopping there.
 */
export function playRow(row: PlanRow, random: () => number): RowPlay {
	const { run } = row
	const all = rollPulls(run.pulls, random)
	const rolled: RowCopies = { first: 0, second: 0 }
	let made = 0
	while (made < all.length) {
		const result = all[made]
		const outcomes = run.pulls[made]
		made++
		if (typeof result === "number" && !isCertain(outcomes)) {
			if (result === run.first?.id) rolled.first++
			else if (result === run.second?.id) rolled.second++
		}
		if (made % TEN === 0 && goalReached(row, rolled, made)) break
	}
	const pulls = all.slice(0, made)
	return { row, pulls, finish: endRun(run, pulls), rolled, score: scoreOf(row, made, rolled) }
}

/** The copies this run itself gave of one card: pulled or exchanged, never one owned or reserved before it. */
export const copiesCame = (card: CardFinish | null): number => (card ? card.pulled + card.fromExchange : 0)

/**
 * EVERY way a row can end, with its chance: the exact table its strip and a
 * run's luck are both sums of. It walks the row ten pulls at a time, keeping the
 * chance of each number of copies so far, and closes the ones that stop there.
 *
 * The chances are read off `run.pulls`, so they are the ones playRow rolls.
 */
export function rowEndings(row: PlanRow): RowEnding[] {
	const { run } = row
	// Alike pulls share one list, so its two chances are read once.
	const read = new Map<PullOutcome[], [number, number]>()
	const chancesOf = (outcomes: PullOutcome[]): [number, number] => {
		const known = read.get(outcomes) ?? [chanceOf(outcomes, run.first?.id), chanceOf(outcomes, run.second?.id)]
		read.set(outcomes, known)
		return known
	}
	const tens = new Map<string, RowEnding[]>()
	const endings: RowEnding[] = []
	let open = [{ first: 0, second: 0, pulls: 0, chance: 1 }]
	for (let made = 0; made < run.pulls.length; made += TEN) {
		const each = run.pulls.slice(made, made + TEN).map(chancesOf)
		const key = each.join("|")
		const ten = tens.get(key) ?? copiesInOneGo(each)
		tens.set(key, ten)
		const pulls = made + each.length
		const last = pulls === run.pulls.length

		const reached = new Map<string, RowEnding>()
		for (const before of open) {
			for (const add of ten) {
				const first = before.first + add.first
				const second = before.second + add.second
				const chance = before.chance * add.chance
				const at = `${first},${second}`
				const same = reached.get(at)
				if (same) same.chance += chance
				else reached.set(at, { first, second, pulls, chance })
			}
		}
		open = []
		for (const ending of reached.values()) {
			if (last || goalReached(row, ending, pulls)) endings.push(ending)
			// A path of copies less likely than this is no part of any answer shown.
			else if (ending.chance > 1e-15) open.push(ending)
		}
	}
	return endings
}

/** The chance of each number of copies in these pulls: at most one copy a pull, of one card or the other. */
function copiesInOneGo(chances: [number, number][]): RowEnding[] {
	let table: RowEnding[] = [{ first: 0, second: 0, pulls: chances.length, chance: 1 }]
	for (const [toFirst, toSecond] of chances) {
		const next = new Map<string, RowEnding>()
		const add = (from: RowEnding, first: number, second: number, chance: number) => {
			if (chance <= 0) return
			const at = `${from.first + first},${from.second + second}`
			const same = next.get(at)
			if (same) same.chance += from.chance * chance
			else next.set(at, { ...from, first: from.first + first, second: from.second + second, chance: from.chance * chance })
		}
		for (const from of table) {
			add(from, 0, 0, 1 - toFirst - toSecond)
			add(from, 1, 0, toFirst)
			add(from, 0, 1, toSecond)
		}
		table = [...next.values()]
	}
	return table.filter(({ chance }) => chance > 1e-16)
}

/** How an ending finishes: `endRun` from its counts alone, the certain copies added back. */
export function finishOf({ run }: PlanRow, ending: RowEnding): RunFinish | null {
	if (!run.first) return null
	// Only a step-up has any, and it makes every step it planned.
	const sure = run.rules.exchanges === false
		? run.pulls.filter((outcomes) => isCertain(outcomes) && outcomes[0].result === run.first?.id).length
		: 0
	return finishRun(ending.first + sure, ending.second, { ...run.rules, planned: ending.pulls })
}

/** The plan as this run made it: the real rows, with the pulls an ordinary banner took. */
export function plannedAsPlayed(userPlannedBannerData: UserPlannedBanner[], plays: RowPlay[]): UserPlannedBanner[] {
	const played = new Map(plays.filter(({ row }) => row.goal).map((play) => [play.row.index, play.pulls.length]))
	return userPlannedBannerData.map((banner, index) => {
		const made = played.get(index)
		return made === undefined ? banner : { ...banner, number_of_pulls: made }
	})
}

/** Free carats once the last counted row is paid for, floored like the row's own box. Negative when the plan runs short. */
export function freeCaratsAtEnd(userPlannedBannerData: UserPlannedBanner[], resources: BannerResources[], now: Date): number | null {
	const last = projectionWalkOrder(userPlannedBannerData, now).filter((entry) => isCharged(entry, now)).at(-1)
	const row = last && resources[last.index]
	return row ? shownCarats(row.freeCarats - row.freeCaratsSpent) : null
}

/** The ★3s or SSRs a batch of scouts gave, its certain ones included. */
export const scoutCards = (play: RowPlay): number => play.pulls.filter((result) => result === "other").length

export const isScoutRow = ({ banner }: PlanRow): boolean => isScout(banner.banner_step_up)
