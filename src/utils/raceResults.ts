/**
 * Logged CM Runs results on the ledger: what a Champions Meeting really paid a
 * player takes the place of what the finish they picked pays
 * (notes/run-carats-plan.md, Design 4 and PR 5).
 *
 * THE RULE: a logged result changes the AMOUNT of a payout the ledger already
 * lists. It never adds a payout, and never changes which payouts count. Every
 * payout is dated at the reset that opens its day, before any of that day's
 * tickets can be raced, so a day is wholly in the balance the player typed or
 * wholly after it.
 *
 * Balances from Dec 19, 12:00 UTC, "Champion" picked:
 *
 *   payout   pays at        typical  logged            counts
 *   Day 1    Dec 18, 22:00      130  120                    0  already in the balance
 *   Day 2    Dec 19, 22:00      130  120                  120
 *   Day 3    Dec 20, 22:00      270  295                  295
 *   Day 4    Dec 21, 22:00      270  a ticket missing     270  not known, so typical
 *   Finals   Dec 23, 22:00    2,500  1,800              1,800
 *   total                     3,170                     2,485
 *
 * Applied in ONE place, hooks/useProjectionLedger, so the rows, the tiles, the
 * chart, the breakdown and the Timeline's "Your rewards" panel read the same
 * rows. Where a logged amount is read is utils/incomeLedger.
 */

import { caratContext, eventCarats, FIRST_CM } from "./runCarats"
import type { CalculationConstants, ChampionsMeetingRank } from "../types"
import type { IncomeLedgerRow } from "../types/ledger"
import type { PvpRun } from "../types/pvpRun"

/** A meeting the site has ticket amounts for, and that has started: nothing is logged about one that hasn't. */
function canBeLogged(row: IncomeLedgerRow, now: Date): boolean {
	return (
		row.kind === "champions_meeting" &&
		(row.event_number ?? 0) >= FIRST_CM &&
		!!row.payouts?.length &&
		new Date(row.payouts[0]) <= now
	)
}

/**
 * Whether the projection counts any payout a logged result could change: a
 * meeting that has started and still pays on or after `racesFrom`. False on
 * most days, and then nobody's runs are asked for.
 */
export function countsStartedMeeting(ledger: readonly IncomeLedgerRow[], racesFrom: Date, now: Date): boolean {
	return ledger.some((row) => canBeLogged(row, now) && new Date(row.date) >= racesFrom)
}

/**
 * The ledger with the player's logged results on its rows (`logged_carats`,
 * `logged_tickets`). `runs` is everything they logged, in any event. Returns the
 * SAME array when there is nothing to add, so every memo after it keeps its cache.
 */
export function withLoggedResults(
	ledger: IncomeLedgerRow[],
	runs: readonly PvpRun[],
	constants: CalculationConstants,
	ranks: readonly ChampionsMeetingRank[],
	now: Date
): IncomeLedgerRow[] {
	const byMeeting = new Map<number, PvpRun[]>()
	for (const run of runs) {
		if (run.kind !== "cm") continue
		const others = byMeeting.get(run.event)
		if (others) others.push(run)
		else byMeeting.set(run.event, [run])
	}
	let changed = false
	const rows = ledger.map((row) => {
		const logged = canBeLogged(row, now) ? byMeeting.get(row.source_id) : undefined
		if (!logged || row.event_number == null) return row
		const context = caratContext({ event_type: "champions_meeting", cm_number: row.event_number }, logged, constants, ranks)
		if (!context) return row
		const { payouts, finals, total } = eventCarats(logged, context)
		// Nothing whole yet, or a ledger that doesn't pay this event on the same days.
		if (total === null || payouts.length !== row.payouts?.length) return row
		changed = true
		return {
			...row,
			logged_carats: payouts,
			logged_tickets: finals && { uma: finals.umaTickets, support: finals.supportTickets },
		}
	})
	return changed ? rows : ledger
}
