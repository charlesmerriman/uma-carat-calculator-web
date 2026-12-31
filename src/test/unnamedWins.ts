/**
 * The worked example of notes/runs-without-winners-plan.md: one Champions
 * Meeting day in the Graded League, the same three on every ticket. 9 is a win
 * nobody was named for (WINNER_NOT_SAID, written as it travels). The API's tests
 * hold the same day (tests/factories.py, UNNAMED_WINS_DAY).
 *
 *   Ticket 1  Oguri, Loss, Oguri, Maruzensky, Loss   3 of 5    30 carats
 *   Ticket 2  9, 9, 9, Loss, Loss                    3 of 5    30
 *   Ticket 3  Oguri, 9, Gold Ship, Loss, Loss        3 of 5    30
 *   Ticket 4  Loss, Maruzensky, Loss, then stopped   1 of 3    15 - 30
 *   Day                                              10 of 18  75
 */

import type { PvpRun, PvpRunRunner } from "../types/pvpRun"

export const OGURI = 41
export const MARUZENSKY = 42
export const GOLD_SHIP = 43

const RUNNERS: PvpRunRunner[] = [
	{ position: 0, uma: OGURI, style: "pace", trained_uma: 1 },
	{ position: 1, uma: MARUZENSKY, style: "front", trained_uma: 2 },
	{ position: 2, uma: GOLD_SHIP, style: "end", trained_uma: 3 },
]

/** A ticket by its races' winners; one with fewer than five was stopped there. */
export const ticketWon = (ticket: number, winners: Array<number | null>, extra: Partial<PvpRun> = {}): PvpRun => ({
	kind: "cm", event: 10, stage: "day", day: 1, ticket, runners: RUNNERS,
	races: winners.map((winner, index) => ({ race: index + 1, winner })),
	finals_group: "", placement: null, note: "", skipped: winners.length < 5, team: null, updated_at: "", ...extra,
})

const LEAGUE: PvpRun = { ...ticketWon(1, []), stage: "final", day: null, ticket: null, runners: [], skipped: false, finals_league: "graded" }

export const UNNAMED_WINS_DAY: PvpRun[] = [
	ticketWon(1, [0, null, 0, 1, null]),
	ticketWon(2, [9, 9, 9, null, null]),
	ticketWon(3, [0, 9, 2, null, null]),
	ticketWon(4, [null, 1, null]),
	LEAGUE,
]
