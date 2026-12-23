/**
 * The words and numbers of the CM results picture (components/pvp/share/
 * RunsPicture.tsx), kept here so they can be tested without drawing it.
 *
 * Every figure comes from utils/pvpRuns.ts at the scope the CM Runs page uses
 * (the win rate, the umas and the places over the day tickets, the Finals on
 * its own), so the picture can't disagree with the page it was made from.
 */

import type { RaceEvent } from "../types"
import type { MemberStyle } from "../types/pvpTeam"
import type { PvpRun, PvpRunRunner } from "../types/pvpRun"
import type { TrainedUma } from "../types/trainedUma"
import {
	CM_DAYS_PER_ROUND,
	CM_RUN_DAYS,
	CM_RUN_TICKETS,
	RUN_RACES,
	bestText,
	finalsWin,
	findRun,
	ordinal,
	placeTallies,
	placesText,
	runStyles,
	runsOf,
	summarizeRuns,
	tallyRun,
	ticketState,
	type Tally,
	type UmaTally,
} from "./pvpRuns"
import { shareFileName } from "./shareFileName"
import { eventFileTag } from "./teamPicture"

/** One uma's card. */
export interface PictureUma extends UmaTally {
	key: string
	style: MemberStyle | null
	/** "Average place 2.4 · top 3 in 9 of 10", or null when she has no places logged. */
	places: string | null
	/** Her veteran, only when the player shows them. */
	veteran: TrainedUma | null
	/** She has another card because she also ran with a veteran: hers says she had none. */
	noVeteran: boolean
}

/**
 * One race's square. `won` holds the runner who won, `lost` is a loss, `never`
 * a race a stopped ticket didn't get to, `empty` a race not run (yet).
 */
export type PictureRace = { result: "won"; runner: PvpRunRunner | undefined } | { result: "lost" | "never" | "empty" }

export interface PictureTicket {
	ticket: number
	/** Skipped whole: it has no squares. */
	skipped: boolean
	races: PictureRace[]
	/** "4/5", or an en dash before its first race. */
	score: string
}

export interface PictureRound {
	round: number
	/** "4 of 5", or null when the whole round was skipped. */
	best: string | null
	days: Array<{ day: number; total: Tally; tickets: PictureTicket[] }>
}

export interface PictureFinals {
	/** "1st". A race logged without a placement says "Won" or "Lost". */
	result: string
	/** "Group A", or null when it was never set: the picture leaves it out. */
	group: string | null
	runners: PvpRunRunner[]
	/** The spot of the uma who won it, or null. */
	winner: number | null
}

export interface RunsFigures {
	/** Null when no day ticket was raced (only the Finals is logged): no win rate, no umas, no tickets. */
	days: { total: Tally; umas: PictureUma[]; rounds: PictureRound[] } | null
	finals: PictureFinals | null
}

/**
 * What the picture prints. `veterans` null: the player didn't tick "Show my
 * veterans".
 *
 * A tally is per uma AND veteran, so with the veterans hidden two veterans of
 * one uma would be two cards with nothing to tell them apart. Dropping the
 * link from the runners BEFORE counting adds them up into one. A link to a
 * veteran that isn't in the list any more (deleted) goes the same way.
 */
export function runsFigures(runs: PvpRun[], veterans: TrainedUma[] | null): RunsFigures {
	const byId = new Map((veterans ?? []).map((veteran) => [veteran.id, veteran]))
	const dayRuns = runsOf(runs, {}).map((run) => ({
		...run,
		runners: run.runners.map((runner) => ({ ...runner, trained_uma: byId.has(runner.trained_uma ?? 0) ? runner.trained_uma : null })),
	}))
	const { total, umas } = summarizeRuns(dayRuns)
	if (total.raced === 0) return { days: null, finals: finalsFigures(runs) }

	const raced = umas.filter((tally) => tally.raced > 0)
	const styles = runStyles(dayRuns)
	const places = placeTallies(dayRuns)
	const rounds: PictureRound[] = []
	for (let round = 1; round <= CM_RUN_DAYS / CM_DAYS_PER_ROUND; round++) {
		// A round nobody has touched would be forty empty squares: left out until something is in it.
		const touched = runsOf(dayRuns, { round }).some((run) => run.races.length > 0 || run.skipped)
		if (touched) rounds.push(roundFigures(dayRuns, round))
	}
	return {
		days: {
			total,
			umas: raced.map((tally) => {
				const key = `${tally.uma}:${tally.trained_uma ?? ""}`
				const placed = places.get(key)
				return {
					...tally,
					key,
					style: styles.get(key) ?? null,
					places: placed ? placesText(placed) : null,
					veteran: byId.get(tally.trained_uma ?? 0) ?? null,
					noVeteran: tally.trained_uma === null && raced.some((other) => other.uma === tally.uma && other !== tally),
				}
			}),
			rounds,
		},
		finals: finalsFigures(runs),
	}
}

function roundFigures(dayRuns: PvpRun[], round: number): PictureRound {
	const first = (round - 1) * CM_DAYS_PER_ROUND + 1
	return {
		round,
		best: runsOf(dayRuns, { round }).some((run) => run.races.length > 0) ? bestText(dayRuns, round) : null,
		days: Array.from({ length: CM_DAYS_PER_ROUND }, (_, index) => {
			const day = first + index
			return {
				day,
				total: summarizeRuns(runsOf(dayRuns, { day })).total,
				tickets: Array.from({ length: CM_RUN_TICKETS }, (_, at) => ticketFigures(findRun(dayRuns, { stage: "day", day, ticket: at + 1 }), at + 1)),
			}
		}),
	}
}

function ticketFigures(run: PvpRun | undefined, ticket: number): PictureTicket {
	const { wins, raced } = run ? tallyRun(run) : { wins: 0, raced: 0 }
	return {
		ticket,
		skipped: ticketState(run) === "skipped",
		score: raced ? `${wins}/${raced}` : "–",
		races: Array.from({ length: RUN_RACES }, (_, index): PictureRace => {
			const entry = run?.races.find((candidate) => candidate.race === index + 1)
			// The page's Pip, square for square.
			if (!entry) return { result: run?.skipped ? "never" : "empty" }
			if (entry.winner === null) return { result: "lost" }
			return { result: "won", runner: run?.runners.find((runner) => runner.position === entry.winner) }
		}),
	}
}

/** The Finals once it has a race or a placement, else null: a lineup alone is no result. */
function finalsFigures(runs: PvpRun[]): PictureFinals | null {
	const final = findRun(runs, { stage: "final" })
	const race = final?.races.find((entry) => entry.race === 1)
	if (!final || (!race && final.placement === null)) return null
	return {
		result: final.placement !== null ? ordinal(final.placement) : race?.winner != null ? "Won" : "Lost",
		group: final.finals_group ? `Group ${final.finals_group}` : null,
		runners: [...final.runners].sort((a, b) => a.position - b.position),
		// finalsWin, so a winner logged beside "2nd" (which contradicts it) isn't ringed as one.
		winner: finalsWin(runs) ? (race?.winner ?? null) : null,
	}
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
			run.stage, run.day, run.ticket, run.skipped, run.placement, run.finals_group,
			run.runners.map((runner) => [runner.position, runner.uma, runner.style, runner.trained_uma ?? null]),
			run.races.map((race) => [race.race, race.winner, (race.places ?? []).map((place) => [place.position, place.place])]),
		])
	)
}

/** `uma-results-cm22-carrotrun-2026-12-23-1615.png`: the event, the player's name only when shown, the minute. */
export function runsPictureFilename(event: RaceEvent, stamp: string, name: string | null = null): string {
	return shareFileName("uma-results", [eventFileTag(event), name], stamp)
}
