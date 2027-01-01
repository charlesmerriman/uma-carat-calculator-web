import { plannedBannerTarget } from "../../../utils/bannerHelpers"
import { copiesCame, type PlanRow, type RowPlay } from "../../../utils/planRun"
import { cardsOf, rowPlace, type PlanOdds, type PlanReading } from "../../../utils/planLuck"

/** A finished run and everything its result shows. */
export interface FinishedRun {
	plays: RowPlay[]
	reading: PlanReading
	/** Free carats after the last banner, or null when nothing is counted. */
	caratsLeft: number | null
}

/** Whether a row's cards are umas, square, or support cards, upright. */
export function isUmaRow({ banner }: PlanRow): boolean {
	const target = plannedBannerTarget(banner)
	return target.type === "StepUp" ? target.banner.card_type === "uma" : target.type === "Uma"
}

/** The rows that went best and worst against their own odds, by their place in the run. */
export interface RunExtremes {
	/** Null when no card came: the result then has no face to lead with. */
	best: number | null
	worst: number | null
}

export function extremesOf(plays: RowPlay[], odds: PlanOdds): RunExtremes {
	const ranked = plays
		.map((play, index) => ({ play, index, luck: rowPlace(play, odds.endings[index]).mid }))
		.filter(({ play }) => play.row.worth > 0)
		// Equal luck: the card that came in fewer pulls is the better story.
		.sort((a, b) => b.luck - a.luck || a.play.pulls.length - b.play.pulls.length)
	const best = ranked.find(({ play }) => cardsOf(play.finish).some((card) => copiesCame(card) > 0))
	const worst = ranked.at(-1)
	return { best: best?.index ?? null, worst: worst && worst !== best ? worst.index : null }
}

/** The card a row is shown by: the one its pulls gave, else the one the exchange did, else its first. */
export function faceOf({ row: { run }, finish }: RowPlay): RowPlay["row"]["run"]["first"] {
	const [first, second] = cardsOf(finish)
	if (!second || first.pulled > 0) return run.first
	if (second.pulled > 0) return run.second
	return copiesCame(first) > 0 || copiesCame(second) === 0 ? run.first : run.second
}

/** Pulls ahead of the average or behind it, at the start and after each banner. */
export function runTotals(plays: RowPlay[]): number[] {
	const totals = [0]
	for (const { score } of plays) totals.push(totals[totals.length - 1] + score)
	return totals
}

/** How many runs before this one keep their line: past that they are a grey block. */
export const MOST_PAST = 20
/** What a window holds on to: one more than it draws, to know the scale that one was drawn on. */
export const PAST_HELD = MOST_PAST + 1
