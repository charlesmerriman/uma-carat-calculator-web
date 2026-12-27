import { useContext } from "react"
import { AuthContext } from "../services/AuthContext"
import { useCalculatorDataSafe } from "../services/CalculatorContext"
import { usePvpRunHistory } from "../services/pvpRunQueries"
import { parseApiDate } from "../utils/dateFormat"
import { raceRewardSchedule, type RaceRewardSchedule } from "../utils/incomeLedger"
import { projectionAnchor } from "../utils/projectionAnchor"
import { isRaceSkipped, racePayoutAhead } from "../utils/raceParticipation"
import { caratContext, eventCarats, type EventCarats } from "../utils/runCarats"
import type { RaceEvent } from "../types"
import type { IncomeLedgerRow } from "../types/ledger"

export interface RaceRewardDay {
	at: string
	/** Null on a finished event's day the player didn't log in full. */
	carats: number | null
	/** Behind the projection, so it's in the balance the player entered. */
	paid: boolean
	/** The number is what the player's own CM Runs earned, not the typical one. */
	logged: boolean
}

export interface RaceRewards extends Omit<RaceRewardSchedule, "days"> {
	days: RaceRewardDay[]
	/** The finish the player picked in the planner's income form, or null on a finished event, which shows only what they logged. */
	rankName: string | null
	/** False once the player has said they're skipping this event. */
	counted: boolean
}

/**
 * What one race event pays the player, payout by payout, for the Timeline
 * card's "Your rewards" panel. Null when there is nothing to show: outside the
 * calculator's provider (a test, a prerender), before stats exist, and with no
 * finish picked for this kind of event (or one that pays nothing).
 *
 * WHILE A PAYOUT IS STILL AHEAD the numbers are the typical ones for that
 * finish, and a day that has already paid shows what the player's CM Runs
 * earned once all four of its tickets are logged (utils/runCarats). Never a day
 * the planner still counts, which must read the same here and in its rows, and
 * those don't read the log yet (notes/run-carats-plan.md, Design 6 and PR 5).
 * That is every day ahead, and with a balance date set every day since it: the
 * projection's own bound, `racesFrom`.
 * "Not taking part" wins over anything logged.
 *
 * ONCE THEY ARE ALL BEHIND, the bound the "Taking part" switch goes away on
 * (racePayoutAhead), the panel stays only for a player who logged that event,
 * once the planner counts none of it: what they earned, and null for a day that
 * isn't fully logged.
 *
 * Reads the UNFILTERED ledger, like the switch: a skipped event is missing from
 * the projection's one, and the panel still shows what skipping gives up.
 * Like useRaceParticipation, this is where `event_type` is read, so the card
 * itself never looks at which race type it is drawing.
 */
export function useRaceRewards(event: RaceEvent): RaceRewards | null {
	const calculator = useCalculatorDataSafe()
	const logged = useLoggedCarats(event)
	const kind = event.event_type
	const stats = calculator?.userStatsData
	const ledger = calculator?.fullIncomeLedger
	const row = ledger?.find((r) => r.kind === kind && r.source_id === event.id)
	if (!stats || !ledger || !row) return null

	const now = new Date()
	const { racesFrom } = projectionAnchor(stats, now)
	const plannerCounts = (at: string) => new Date(at) >= racesFrom
	if (!racePayoutAhead(ledger, kind, event.id, now)) {
		return logged && !row.payouts?.some(plannerCounts) ? finishedRewards(row, logged) : null
	}

	const ranks =
		kind === "champions_meeting"
			? calculator?.championsMeetingRankData
			: calculator?.leagueOfHeroesRankData
	// `champions_meeting_rank` / `league_of_heroes_rank`: the ledger kinds and
	// the stats fields share their stems.
	const rankId = stats[`${kind}_rank`]
	const rank = rankId == null ? undefined : ranks?.find((r) => r.id === rankId)
	if (!rank) return null
	const schedule = raceRewardSchedule(row, rank, now)
	if (schedule.total === 0 && !schedule.tickets && !schedule.shards) return null
	const counted = !isRaceSkipped(stats.skipped_race_events, kind, event.id)
	const days = schedule.days.map((day, index) => {
		const earned = day.paid && counted && !plannerCounts(day.at) ? payoutOf(logged, schedule.days.length, index) : null
		return earned === null ? { ...day, logged: false } : { ...day, carats: earned, logged: true }
	})
	return {
		...schedule,
		days,
		// The boxes under it, added up.
		total: days.reduce((sum, day) => sum + day.carats, 0),
		rankName: rank.name,
		counted,
	}
}

/** What the player's CM Runs say this event paid, or null: a guest, a League of Heroes, not started, nothing logged. */
function useLoggedCarats(event: RaceEvent): EventCarats | null {
	const calculator = useCalculatorDataSafe()
	const signedIn = useContext(AuthContext)?.isLoggedIn ?? false
	const start = parseApiDate(event.start_date)
	const started = start !== null && start <= new Date()
	// One request for every card on the page, and none until one has started.
	const history = usePvpRunHistory(calculator !== null && signedIn && started && event.event_type === "champions_meeting")
	if (!calculator || !signedIn || !history.data) return null
	const runs = history.data.filter((run) => run.kind === "cm" && run.event === event.id)
	const context = caratContext(event, runs, calculator.calculationConstants, calculator.championsMeetingRankData)
	if (!context) return null
	const earned = eventCarats(runs, context)
	return earned.total === null ? null : earned
}

/** One payout of the log, when the ledger pays this event on the same days (an older API has one row for all of it). */
function payoutOf(logged: EventCarats | null, payouts: number, index: number): number | null {
	return logged && logged.payouts.length === payouts ? logged.payouts[index] : null
}

/** A finished event the player logged: what they earned, never a typical amount. */
function finishedRewards(row: IncomeLedgerRow, logged: EventCarats): RaceRewards | null {
	const { finals, payouts, total } = logged
	if (total === null || row.payouts?.length !== payouts.length) return null
	return {
		days: row.payouts.map((at, index) => ({ at, carats: payouts[index], paid: true, logged: payouts[index] !== null })),
		total,
		tickets:
			finals && finals.umaTickets + finals.supportTickets > 0
				? { uma: finals.umaTickets, support: finals.supportTickets, at: row.tickets_at ?? row.date }
				: null,
		shards: null,
		rankName: null,
		counted: true,
	}
}
