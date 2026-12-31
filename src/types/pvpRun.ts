/**
 * A player's logged results for one CM / LoH event (the PvP page's CM Runs view).
 *
 * Mirrors backend/calculatorapi/views/pvp_run.py; shapes and refusals in
 * backend/docs/api-reference.md ("/pvp-runs"). Account only: a guest has no
 * device copy, so there is no local form of a run.
 */

import type { MemberStyle } from "./pvpTeam"
import type { PvpEventKind } from "../utils/pvpEvent"

/** One of the three umas that ran a ticket, copied from a team when logged. */
export interface PvpRunRunner {
	/** 0..2. */
	position: number
	uma: number
	style: MemberStyle
	/** Ran as the team's debuffer, copied from the team like the style. Absent means no. */
	is_debuffer?: boolean
	/** The veteran that ran (the Collection page), or null/absent. */
	trained_uma?: number | null
}

/**
 * One race and who won it. `winner` is the spot (a runner's position) of the
 * player's uma that finished first, WINNER_NOT_SAID (utils/pvpRuns.ts) when one
 * of theirs did and they didn't say which, or null for a loss. A race that is
 * not in a run's list has not been run yet, which is not the same as a loss.
 */
export interface PvpRunRace {
	/** 1..5 on a day's ticket, 1 in the final. */
	race: number
	winner: number | null
	/**
	 * Where the player's umas finished, 1st to 9th, each optional (CM only;
	 * notes/cm-runs-plan-2.md). The winner is 1st when placed; a loss has none
	 * of them 1st. Left out of a PUT, the server keeps what it has, so an
	 * older build never wipes them.
	 */
	places?: PvpRunPlace[]
	/** On a loss, the uma that won it (catalogue id), or null. Left out of a PUT: kept. */
	lost_to?: number | null
	/** Its style, from a replay import later; "" until then. */
	lost_to_style?: string
}

/** One of the player's umas' finishing place in a race. */
export interface PvpRunPlace {
	/** The runner's spot, 0..2. */
	position: number
	/** 1..9. */
	place: number
	/** The game's code for why she lost, from a replay; "" by hand. */
	loss_reason?: string
}

export type PvpFinalsGroup = "" | "A" | "B"

/** The league the Finals were run in: "" until the player says. */
export type PvpFinalsLeague = "" | "graded" | "open"

/** What a PUT sends: the whole ticket as it should be. */
export interface PvpRunContent {
	runners: PvpRunRunner[]
	races: PvpRunRace[]
	/** The final only. */
	finals_group: PvpFinalsGroup
	/**
	 * A Champions Meeting final only. The Finals title depends on it with the
	 * group and the place. Optional because an API from before the field
	 * doesn't send it: read it with `?? ""`.
	 */
	finals_league?: PvpFinalsLeague
	/**
	 * The Champions Meeting's Round 2 group, and "did not qualify" for its
	 * Finals. Like the league they are about the whole event, live on the
	 * final's row and outlast clearing it (pvpRuns.clearedContent). Optional
	 * for the same reason.
	 */
	round_two_group?: PvpFinalsGroup
	missed_finals?: boolean
	/** The final only: 1..3, or null when not entered. */
	placement: number | null
	note: string
	/**
	 * A day's ticket only: the player says the races not in `races` never ran
	 * (none listed = the ticket went unused, some = they stopped after those).
	 * Only the player sets it, never the clock. ticketState() reads it.
	 */
	skipped: boolean
	/**
	 * The My team team (its id) the ticket was filled from. While nothing is
	 * raced it follows that team: a team edit rewrites its lineup on the
	 * server (backend models/pvp_run.py). Null: no team, or it was deleted.
	 */
	team: number | null
}

/** One run as the server sends it. */
export interface PvpRun extends PvpRunContent {
	kind: PvpEventKind
	event: number
	stage: "day" | "final"
	/** Set for a day's ticket, null for the final. */
	day: number | null
	ticket: number | null
	updated_at: string
}

/** Where a run lives in its event: a day's ticket, or the final. */
export type PvpRunSlot = { stage: "day"; day: number; ticket: number } | { stage: "final" }
