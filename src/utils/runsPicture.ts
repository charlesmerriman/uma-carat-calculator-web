/**
 * The words and numbers of the results picture (components/pvp/share/
 * RunsPicture.tsx), kept here so they can be tested without drawing it: a
 * Champions Meeting's (runsFigures) and a League of Heroes' (lohFigures).
 *
 * Every figure comes from utils/pvpRuns.ts at the scope the Runs page uses
 * (the win rate or the points, the umas and the places over the day tickets,
 * the Finals on its own), so the picture can't disagree with the page it was
 * made from.
 */

import type { RaceEvent } from "../types"
import type { MemberStyle } from "../types/pvpTeam"
import type { PvpFinalsGroup, PvpFinalsLeague, PvpRun, PvpRunRunner } from "../types/pvpRun"
import type { TrainedUma } from "../types/trainedUma"
import {
	CM_DAYS_PER_ROUND,
	CM_RUN_DAYS,
	CM_SHAPE,
	LOH_SHAPE,
	RUN_RACES,
	WINNER_NOT_SAID,
	bestText,
	bestTicketPoints,
	dayLabel,
	eventPoints,
	finalsWin,
	findRun,
	formatPoints,
	formatRate,
	ordinal,
	perRaceText,
	perTicketText,
	placeTallies,
	placesText,
	pointsText,
	racePoints,
	runStyles,
	runsOf,
	summarizeRuns,
	tallyPoints,
	tallyRun,
	ticketNumber,
	ticketState,
	umaRate,
	umaWins,
	type PlaceTally,
	type RunShape,
	type Tally,
	type UmaTally,
} from "./pvpRuns"
import { shareFileName } from "./shareFileName"
import { eventFileTag } from "./teamPicture"

/** One uma's card. */
export interface PictureUma {
	key: string
	uma: number
	style: MemberStyle | null
	/** Her biggest number and what's beside it: "38%" and "28 of 73 won", or a LoH's "6,040" and "41 a race". */
	figure: string
	detail: string
	/** "Average place 2.4 · top 3 in 9 of 10", or null when she has no places logged. */
	places: string | null
	/** Her veteran, only when the player shows them. */
	veteran: TrainedUma | null
	/** She has another card because she also ran with a veteran: hers says she had none. */
	noVeteran: boolean
}

/**
 * One race's square. `won` holds the runner who won, `unnamed` is a win nobody
 * was named for, `lost` is a loss, `scored`
 * a LoH race none of yours won, with the points it earned anyway, `never` a
 * race a stopped ticket didn't get to, `empty` a race not run (yet).
 */
export type PictureRace =
	| { result: "won"; runner: PvpRunRunner | undefined }
	| { result: "scored"; points: number }
	| { result: "unnamed" | "lost" | "never" | "empty" }

export interface PictureTicket {
	/** The number on it: 1 to 4 a day in a CM, 1 to 30 in a LoH. */
	ticket: number
	/** Skipped whole: it has no squares. */
	skipped: boolean
	races: PictureRace[]
	/** "4/5", or a LoH ticket's "660"; an en dash before there is one. */
	score: string
}

/** One box of tickets: a CM's day, or five of a LoH's thirty. */
export interface PictureTickets {
	/** "Day 2", or "Tickets 6-10". */
	label: string
	/** "13 of 20 won", or a LoH's bare points, "2,940"; an en dash before there is one. */
	total: string
	tickets: PictureTicket[]
}

export interface PictureRound {
	round: number
	/** "4 of 5", or null when the whole round was skipped. */
	best: string | null
	days: PictureTickets[]
}

/** The metals of the Finals titles (App.css, "The Finals box"). */
export type TitleMetal = "platinum" | "gold" | "silver" | "bronze"

export interface PictureFinals {
	/** "1st", or "Did not qualify". A race logged without a placement says "Won" or "Lost". */
	result: string
	/** "" when it was never set: the picture leaves it out. */
	group: PvpFinalsGroup
	/** The metal of the title it earned, or null for a plain box (titleMetal). */
	metal: TitleMetal | null
	runners: PvpRunRunner[]
	/** The spot of the uma who won it, or null. */
	winner: number | null
}

export interface RunsFigures {
	/** Null when no day ticket was raced (only the Finals is logged): no win rate, no umas, no tickets. */
	days: {
		total: Tally
		umas: PictureUma[]
		/** The "Not sure who" card, or null when every win names its uma. */
		unnamed: Pick<PictureUma, "figure" | "detail"> | null
		rounds: PictureRound[]
	} | null
	finals: PictureFinals | null
}

export interface LohFigures {
	/** "20,360": every scored race and the starting points, the page's total. */
	points: string
	/** "545 per ticket", or "No places yet" when nothing has been scored. */
	perTicket: string
	/** "770", or null before any race has points. */
	best: string | null
	/** "214th", or null before it's logged. */
	placement: string | null
	umas: PictureUma[]
	/** The fives with something in them. */
	groups: PictureTickets[]
}

/** What the page says of an uma or a five with races and no places (RunsView's Summary). */
const NO_PLACES = "No places yet"

/**
 * What a Champions Meeting's picture prints. `veterans` null: the player
 * didn't tick "Show my veterans".
 */
export function runsFigures(runs: PvpRun[], veterans: TrainedUma[] | null): RunsFigures {
	const dayRuns = ticketsWith(runs, veterans)
	const { total, unnamed } = summarizeRuns(dayRuns)
	const finals = finalsFigures(runs)
	if (total.raced === 0) return { days: null, finals }

	const rounds: PictureRound[] = []
	for (let round = 1; round <= CM_RUN_DAYS / CM_DAYS_PER_ROUND; round++) {
		// A round nobody has touched would be forty empty squares: left out until something is in it.
		if (touched(runsOf(dayRuns, { round }))) rounds.push(roundFigures(dayRuns, round))
	}
	const umas = umaFigures(dayRuns, veterans, (tally) => ({ figure: umaRate(tally), detail: umaWins(tally) }))
	return {
		days: {
			total,
			umas,
			unnamed: unnamed.wins ? { figure: formatRate(unnamed), detail: `${unnamed.wins} of ${unnamed.raced} won` } : null,
			rounds,
		},
		finals,
	}
}

/**
 * What a League of Heroes' picture prints: points where a Champions Meeting's
 * has wins, as on its page (utils/pvpRuns.ts, "A LoH RACE IS SCORED").
 *
 * Places are optional, and a race without all three has no points. Such a race
 * reads as the page draws it: the winner's face, or a cross for a loss, and
 * nothing toward any total. With no places anywhere the total is the points
 * every player starts with, and says "No places yet" under it.
 *
 * The umas go most points first. The page orders them by races and wins, which
 * is nearly always the same, but a picture led by points can't list 5,670
 * over 6,040.
 */
export function lohFigures(runs: PvpRun[], veterans: TrainedUma[] | null): LohFigures {
	const dayRuns = ticketsWith(runs, veterans)
	const points = tallyPoints(dayRuns)
	const best = bestTicketPoints(dayRuns)
	const placement = findRun(runs, { stage: "final" })?.placement ?? null
	const placed = placeTallies(dayRuns)
	const pointsOf = (uma: PictureUma) => placed.get(uma.key)?.points ?? 0
	const groups: PictureTickets[] = []
	for (let day = 1; day <= LOH_SHAPE.days; day++) {
		const five = runsOf(dayRuns, { day })
		if (touched(five)) groups.push(ticketsFigures(dayRuns, day, LOH_SHAPE, pointsText(tallyPoints(five))))
	}
	return {
		points: formatPoints(eventPoints(points)),
		perTicket: perTicketText(points) ?? NO_PLACES,
		best: best === null ? null : formatPoints(best),
		placement: placement === null ? null : ordinal(placement),
		umas: umaFigures(dayRuns, veterans, (_, places) =>
			// With no places at all the line under the points says so, and once is enough.
			places ? { figure: formatPoints(places.points), detail: perRaceText(places) } : { figure: "–", detail: placed.size ? NO_PLACES : "" }
		).sort((a, b) => pointsOf(b) - pointsOf(a)),
		groups,
	}
}

/**
 * The day tickets, their runners linked only to the veterans the picture shows.
 *
 * A tally is per uma AND veteran, so with the veterans hidden two veterans of
 * one uma would be two cards with nothing to tell them apart. Dropping the
 * link from the runners BEFORE counting adds them up into one. A link to a
 * veteran that isn't in the list any more (deleted) goes the same way.
 */
function ticketsWith(runs: PvpRun[], veterans: TrainedUma[] | null): PvpRun[] {
	const ids = new Set((veterans ?? []).map((veteran) => veteran.id))
	return runsOf(runs, {}).map((run) => ({
		...run,
		runners: run.runners.map((runner) => ({ ...runner, trained_uma: ids.has(runner.trained_uma ?? 0) ? runner.trained_uma : null })),
	}))
}

/** Something was raced or skipped on these tickets: a lineup alone is nothing to show. */
function touched(runs: PvpRun[]): boolean {
	return runs.some((run) => run.races.length > 0 || run.skipped)
}

/** A card per uma that raced, in the page's order. `words` is what the event counts: wins, or points. */
function umaFigures(
	dayRuns: PvpRun[],
	veterans: TrainedUma[] | null,
	words: (tally: UmaTally, places: PlaceTally | undefined) => Pick<PictureUma, "figure" | "detail">
): PictureUma[] {
	const raced = summarizeRuns(dayRuns).umas.filter((tally) => tally.raced > 0)
	const styles = runStyles(dayRuns)
	const places = placeTallies(dayRuns)
	return raced.map((tally) => {
		const key = `${tally.uma}:${tally.trained_uma ?? ""}`
		const placed = places.get(key)
		return {
			key,
			uma: tally.uma,
			style: styles.get(key) ?? null,
			...words(tally, placed),
			places: placed ? placesText(placed) : null,
			veteran: veterans?.find((veteran) => veteran.id === tally.trained_uma) ?? null,
			noVeteran: tally.trained_uma === null && raced.some((other) => other.uma === tally.uma && other !== tally),
		}
	})
}

function roundFigures(dayRuns: PvpRun[], round: number): PictureRound {
	const first = (round - 1) * CM_DAYS_PER_ROUND + 1
	return {
		round,
		best: runsOf(dayRuns, { round }).some((run) => run.races.length > 0) ? bestText(dayRuns, round) : null,
		days: Array.from({ length: CM_DAYS_PER_ROUND }, (_, index) => {
			const day = first + index
			const { wins, raced } = summarizeRuns(runsOf(dayRuns, { day })).total
			return ticketsFigures(dayRuns, day, CM_SHAPE, raced ? `${wins} of ${raced} won` : "–")
		}),
	}
}

/** Every ticket of a CM day or a LoH five, logged or not. */
function ticketsFigures(dayRuns: PvpRun[], day: number, shape: RunShape, total: string): PictureTickets {
	return {
		label: dayLabel(day, shape),
		total,
		tickets: Array.from({ length: shape.tickets }, (_, index) => {
			const ticket = index + 1
			return ticketFigures(findRun(dayRuns, { stage: "day", day, ticket }), ticketNumber(day, ticket, shape), shape)
		}),
	}
}

function ticketFigures(run: PvpRun | undefined, ticket: number, shape: RunShape): PictureTicket {
	const { wins, raced } = run ? tallyRun(run) : { wins: 0, raced: 0 }
	return {
		ticket,
		skipped: ticketState(run) === "skipped",
		score: shape.points ? pointsText(tallyPoints(run ? [run] : [])) : raced ? `${wins}/${raced}` : "–",
		races: Array.from({ length: RUN_RACES }, (_, index): PictureRace => {
			const entry = run?.races.find((candidate) => candidate.race === index + 1)
			// The page's Pip, square for square, but for the points of a LoH race none of yours won.
			if (!entry) return { result: run?.skipped ? "never" : "empty" }
			if (entry.winner === WINNER_NOT_SAID) return { result: "unnamed" }
			if (entry.winner !== null) return { result: "won", runner: run?.runners.find((runner) => runner.position === entry.winner) }
			const points = shape.points ? racePoints(entry, run?.runners ?? []) : null
			return points === null ? { result: "lost" } : { result: "scored", points }
		}),
	}
}

/** The Finals once it has a race or a placement, or was missed, else null: a lineup alone is no result. */
function finalsFigures(runs: PvpRun[]): PictureFinals | null {
	const final = findRun(runs, { stage: "final" })
	// Nobody ran it, so a lineup put on for it isn't drawn.
	if (final?.missed_finals) return { result: "Did not qualify", group: "", metal: null, runners: [], winner: null }
	const race = final?.races.find((entry) => entry.race === 1)
	if (!final || (!race && final.placement === null)) return null
	return {
		result: final.placement !== null ? ordinal(final.placement) : race?.winner != null ? "Won" : "Lost",
		group: final.finals_group,
		metal: titleMetal(final.finals_league ?? "", final.finals_group, final.placement),
		runners: [...final.runners].sort((a, b) => a.position - b.position),
		// finalsWin, so a winner logged beside "2nd" (which contradicts it) isn't crowned as one.
		winner: finalsWin(runs) ? (race?.winner ?? null) : null,
	}
}

/** The Group A titles' metals, 1st to 3rd, as the game colors them. */
const GROUP_A_METALS: Record<Exclude<PvpFinalsLeague, "">, readonly TitleMetal[]> = {
	graded: ["platinum", "gold", "gold"],
	open: ["gold", "silver", "bronze"],
}

/**
 * The metal of the title a Finals result earns, which the Finals box wears.
 *
 * GROUP A ONLY (the team, 2026-12-23): Group B has titles too, but its box
 * stays plain. So does one with no league, group or placement chosen (every
 * Finals logged before the league could be): the site never guesses a title.
 */
export function titleMetal(league: PvpFinalsLeague, group: PvpFinalsGroup, placement: number | null): TitleMetal | null {
	if (league === "" || group !== "A" || placement === null) return null
	return GROUP_A_METALS[league][placement - 1] ?? null
}

/** The veterans that raced a day ticket: with none, "Show my veterans" would change nothing. */
export function racedVeterans(runs: PvpRun[], veterans: TrainedUma[]): TrainedUma[] {
	const raced = new Set(runsOf(runs, {}).filter((run) => run.races.length > 0).flatMap((run) => run.runners.map((runner) => runner.trained_uma)))
	return veterans.filter((veteran) => raced.has(veteran.id))
}

/**
 * Everything the picture reads from the log, as one string: a save landing
 * while the panel is open redraws it. Never `updated_at`: a save in progress
 * keeps the old one (services/pvpRunQueries.ts). Notes aren't in the picture,
 * so typing one redraws nothing.
 */
export function runsKey(runs: PvpRun[]): string {
	return JSON.stringify(
		runs.map((run) => [
			run.stage, run.day, run.ticket, run.skipped, run.placement, run.finals_group, run.finals_league ?? "", run.missed_finals ?? false,
			run.runners.map((runner) => [runner.position, runner.uma, runner.style, runner.trained_uma ?? null]),
			run.races.map((race) => [race.race, race.winner, (race.places ?? []).map((place) => [place.position, place.place])]),
		])
	)
}

/** `uma-results-cm22-carrotrun-2026-12-23-1615.png` (`loh1` for a League of Heroes): the event, the player's name only when shown, the minute. */
export function runsPictureFilename(event: RaceEvent, stamp: string, name: string | null = null): string {
	return shareFileName("uma-results", [eventFileTag(event), name], stamp)
}
