/**
 * What a player's logged Champions Meeting tickets and Finals earned
 * (notes/run-carats-plan.md). No React, no fetches: the CM Runs view reads its
 * answers here, and so does the projection's ledger (utils/raceResults), which
 * the planner and the Timeline's "Your rewards" panel share
 * (src/__tests__/runCarats.test.ts).
 *
 * THE RULES
 * ---------
 * A ticket pays by league, round (in Round 2 the group too) and wins. The first
 * three used each day are free, and the fourth one USED costs 30, whichever
 * number it has. Graded League, Group A in Round 2:
 *
 *   Day 1  5, 4, 3 wins, one skipped   50 + 40 + 30             = 120
 *   Day 2  5, 4, 4, 2 wins             50 + 40 + 40 + 20 - 30   = 120
 *   Day 3  4, 3, 3, 5 wins             75 + 50 + 50 + 150 - 30  = 295
 *   Day 4  3, 4, 2 wins, one not logged                         no total
 *   Finals Group A, 2nd                                         = 1,800
 *
 * NOTHING IS GUESSED. A day has a total only once all four tickets are finished
 * or skipped, and no carats show until the player has said their league (and,
 * for Round 2, their group). null means "not known", never 0.
 *
 * A Finals result pays what its rank row's Finals pays (found by league, group
 * and place, never by name). The Open League's Group B has no such row, since
 * a row is also a choice in the planner's finish picker, so its three results
 * are constants. A missed Finals earned 0, and that is known.
 *
 * CM 1 to 4 paid less, and the site has no amounts for them: caratContext is
 * null there, and for a League of Heroes, whose tickets aren't tied to a day.
 */

import { raceDayAmounts } from "./incomeLedger"
import { CM_RUN_DAYS, CM_RUN_TICKETS, findRun, roundOfDay, tallyRun, ticketState } from "./pvpRuns"
import type { CalculationConstants, ChampionsMeetingRank, RaceEvent } from "../types"
import type { PvpFinalsGroup, PvpFinalsLeague, PvpRun } from "../types/pvpRun"

/** The first Champions Meeting that paid the amounts the site has. */
export const FIRST_CM = 5
/** A meeting's payouts: Days 1 to 4, then the Finals (backend race_payouts.py). */
const CM_PAYOUTS = CM_RUN_DAYS + 1

/** What the amounts depend on, for one Champions Meeting. */
export interface CaratContext {
	cmNumber: number
	constants: CalculationConstants
	ranks: readonly ChampionsMeetingRank[]
	/** "" until the player says. */
	league: PvpFinalsLeague
	roundTwoGroup: PvpFinalsGroup
}

/** null for an event the site has no ticket amounts for. A ledger row names its meeting by number alone. */
export function caratContext(
	event: RaceEvent | { event_type: "champions_meeting"; cm_number: number },
	runs: PvpRun[],
	constants: CalculationConstants,
	ranks: readonly ChampionsMeetingRank[]
): CaratContext | null {
	if (event.event_type !== "champions_meeting" || event.cm_number < FIRST_CM) return null
	const final = findRun(runs, { stage: "final" })
	return { cmNumber: event.cm_number, constants, ranks, league: final?.finals_league ?? "", roundTwoGroup: final?.round_two_group ?? "" }
}

/** Carats for 0 to 5 wins on `day`, or null while the league or the group isn't said. */
function dayTable(day: number, { constants, league, roundTwoGroup }: CaratContext): readonly number[] | null {
	if (league === "") return null
	if (roundOfDay(day) === 1) return constants[`cm_carats_${league}_round1`]
	if (roundTwoGroup === "") return null
	return constants[`cm_carats_${league}_round2_${roundTwoGroup === "A" ? "a" : "b"}`]
}

/** The tickets of a day used past the free ones, in ticket order: each costs carats. */
function paidTickets(runs: PvpRun[], day: number, constants: CalculationConstants): Set<number> {
	const used: number[] = []
	for (let ticket = 1; ticket <= CM_RUN_TICKETS; ticket++) {
		if (findRun(runs, { stage: "day", day, ticket })?.races.length) used.push(ticket)
	}
	return new Set(used.slice(constants.cm_free_tickets_a_day))
}

export interface TicketCarats {
	carats: number
	/** What using it cost: 0 on a free ticket. */
	cost: number
}

/**
 * What one finished ticket paid and cost, or null: still being raced, not
 * logged, or the league or group isn't said. A ticket stopped early pays for
 * the wins it has; one skipped whole paid nothing and cost nothing.
 */
export function ticketCarats(runs: PvpRun[], day: number, ticket: number, context: CaratContext): TicketCarats | null {
	const run = findRun(runs, { stage: "day", day, ticket })
	const state = ticketState(run)
	if (state === "skipped") return { carats: 0, cost: 0 }
	if (!run || (state !== "done" && state !== "stopped")) return null
	const carats = dayTable(day, context)?.[tallyRun(run).wins]
	if (carats === undefined) return null
	return { carats, cost: paidTickets(runs, day, context.constants).has(ticket) ? context.constants.cm_extra_ticket_carats : 0 }
}

/** What a day earned after its costs, or null unless all four tickets are finished or skipped. */
export function dayCarats(runs: PvpRun[], day: number, context: CaratContext): number | null {
	let total = 0
	for (let ticket = 1; ticket <= CM_RUN_TICKETS; ticket++) {
		const earned = ticketCarats(runs, day, ticket, context)
		if (!earned) return null
		total += earned.carats - earned.cost
	}
	return total
}

export interface FinalsCarats {
	carats: number
	umaTickets: number
	supportTickets: number
}

/** What the Finals paid, or null until the league, the group and the placement are all in. */
export function finalsCarats(runs: PvpRun[], { cmNumber, constants, ranks, league }: CaratContext): FinalsCarats | null {
	const final = findRun(runs, { stage: "final" })
	if (!final) return null
	if (final.missed_finals) return { carats: 0, umaTickets: 0, supportTickets: 0 }
	const { finals_group: group, placement } = final
	if (league === "" || group === "" || placement === null) return null
	if (league === "open" && group === "B") {
		const table = cmNumber >= constants.cm_finals_open_b_later_from ? constants.cm_finals_open_b_later_carats : constants.cm_finals_open_b_carats
		const carats = table[placement - 1]
		return carats === undefined
			? null
			: {
					carats,
					umaTickets: constants.cm_finals_open_b_uma_tickets[placement - 1] ?? 0,
					supportTickets: constants.cm_finals_open_b_support_tickets[placement - 1] ?? 0,
				}
	}
	const rank = ranks.find((each) => each.finals_league === league && each.finals_group === group && each.finals_place === placement)
	// With no split by day the row says only the event's total, and calling
	// that the Finals' would count Days 1 to 4 twice.
	if (!rank || rank.day_amounts?.length !== CM_PAYOUTS) return null
	return {
		carats: raceDayAmounts(rank, cmNumber, CM_PAYOUTS)[CM_PAYOUTS - 1],
		umaTickets: rank.uma_ticket_amount,
		supportTickets: rank.support_ticket_amount,
	}
}

export interface EventCarats {
	/** Days 1 to 4 and then the Finals, in the order they pay; null where it isn't known. */
	payouts: Array<number | null>
	finals: FinalsCarats | null
	/** The known ones added up, or null when none is. */
	total: number | null
}

export function eventCarats(runs: PvpRun[], context: CaratContext): EventCarats {
	const finals = finalsCarats(runs, context)
	const payouts = [
		...Array.from({ length: CM_RUN_DAYS }, (_, index) => dayCarats(runs, index + 1, context)),
		finals?.carats ?? null,
	]
	const known = payouts.filter((carats) => carats !== null)
	return { payouts, finals, total: known.length ? known.reduce((sum, carats) => sum + carats, 0) : null }
}

/** "1,800 carats", with a real minus sign for a day that cost more than it paid. */
export function caratsText(carats: number): string {
	return `${carats < 0 ? "−" : ""}${Math.abs(carats).toLocaleString("en-US")} carats`
}

/** "50 carats", or "20 − 30 carats" for a ticket that cost carats to use. */
export function ticketCaratsText({ carats, cost }: TicketCarats): string {
	return cost ? `${carats} − ${caratsText(cost)}` : caratsText(carats)
}

/** "4 uma, 4 support tickets", "2 uma tickets", or null when it paid none. */
export function finalsTicketsText({ umaTickets, supportTickets }: FinalsCarats): string | null {
	const parts = [umaTickets && `${umaTickets} uma`, supportTickets && `${supportTickets} support`].filter(Boolean)
	return parts.length ? `${parts.join(", ")} tickets` : null
}
