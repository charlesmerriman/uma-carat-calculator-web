/**
 * The worked example of notes/run-carats-plan.md, Design 4: CM 23 (Pisces Cup)
 * and one player's CM Runs for it, for the tests that follow a logged result
 * from the ledger to a figure. Days 1 to 3 earned 120, 120 and 295, one of Day
 * 4's tickets isn't logged, and "Champion" was picked but the Finals were 2nd.
 */

import type { ChampionsMeetingRank } from "../types"
import type { IncomeLedgerRow } from "../types/ledger"
import type { PvpRun, PvpRunContent } from "../types/pvpRun"

export const MEETING_ID = 71

/** Each day's payout is the reset that opens it. */
export const PAYOUTS = [
	"2026-12-18T22:00:00Z", "2026-12-19T22:00:00Z", "2026-12-20T22:00:00Z", "2026-12-21T22:00:00Z", "2026-12-23T22:00:00Z",
]
export const PISCES_CUP: IncomeLedgerRow = {
	date: PAYOUTS[4], kind: "champions_meeting", source_id: MEETING_ID, name: "Pisces Cup", is_predicted: false, event_number: 23,
	payouts: PAYOUTS, tickets_at: PAYOUTS[4], shards_at: PAYOUTS[4],
	carats: 0, uma_tickets: 0, support_tickets: 0, ssr_shards: 0, ssr_crystals: 0, sr_shards: 0, sr_crystals: 0,
}

const rank = (id: number, name: string, days: number[], tickets: number, place: number | null): ChampionsMeetingRank => ({
	id, name, income_amount: days.reduce((sum, carats) => sum + carats, 0), day_amounts: days, rewards: [],
	uma_ticket_amount: tickets, support_ticket_amount: tickets, ssr_shard_amount: 0, sr_shard_amount: 0,
	finals_league: place === null ? "" : "graded", finals_group: place === null ? "" : "A", finals_place: place,
})
export const NONE = rank(1, "None", [0, 0, 0, 0, 0], 0, null)
export const CHAMPION = rank(2, "Champion", [130, 130, 270, 270, 2500], 5, 1)
export const SECOND = rank(3, "Second", [130, 130, 170, 170, 1800], 4, 2)
export const CM_RANKS = [NONE, CHAMPION, SECOND]

const run = (extra: Partial<PvpRunContent> & Pick<PvpRun, "stage" | "day" | "ticket">): PvpRun => ({
	kind: "cm", event: MEETING_ID, runners: [], races: [], finals_group: "", placement: null, note: "", skipped: false, team: null,
	updated_at: "2026-12-24T00:00:00Z", ...extra,
})
/** Its tickets by wins; null is one the player skipped. */
export const loggedDay = (day: number, wins: Array<number | null>): PvpRun[] =>
	wins.map((count, index) =>
		run({
			stage: "day", day, ticket: index + 1, skipped: count === null,
			races: count === null ? [] : [1, 2, 3, 4, 5].map((race) => ({ race, winner: race <= count ? 0 : null })),
		})
	)
/** The Finals row, which also holds the league and the Round 2 group. */
export const finalsRow = (extra: Partial<PvpRunContent> = {}): PvpRun =>
	run({ stage: "final", day: null, ticket: null, finals_league: "graded", round_two_group: "A", ...extra })

export const LOGGED_DAYS = [...loggedDay(1, [5, 4, 3, null]), ...loggedDay(2, [5, 4, 4, 2]), ...loggedDay(3, [4, 3, 3, 5]), ...loggedDay(4, [3, 4, 2])]
export const FINALS_SECOND = finalsRow({ finals_group: "A", placement: 2 })
export const FINALS_MISSED = finalsRow({ missed_finals: true })
