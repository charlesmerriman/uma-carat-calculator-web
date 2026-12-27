import { useContext } from "react"
import { AuthContext } from "../services/AuthContext"
import { useCalculatorDataSafe } from "../services/CalculatorContext"
import { usePvpRunHistory } from "../services/pvpRunQueries"
import { parseApiDate } from "../utils/dateFormat"
import { raceRewardSchedule, type RacePayoutDay, type RaceRank, type RaceRewardSchedule } from "../utils/incomeLedger"
import { projectionAnchor } from "../utils/projectionAnchor"
import { isRaceSkipped, racePayoutAhead } from "../utils/raceParticipation"
import type { RaceEvent } from "../types"

export interface RaceRewardDay extends Omit<RacePayoutDay, "carats"> {
	/** Null where nobody can say: not logged in full, and no picked finish counts there. */
	carats: number | null
	/**
	 * Behind the projection, so it's in the balance the player entered. The same
	 * as `paid` until they set the date their balances are from.
	 */
	inBalance: boolean
	/** The number is what the player's own CM Runs earned, not the typical one. */
	logged: boolean
}

export interface RaceRewards extends Omit<RaceRewardSchedule, "days"> {
	days: RaceRewardDay[]
	/** The finish picked in the planner's income form, or null when every number is one the player logged. */
	rankName: string | null
	/** The Finals' own number is a logged one, so the finish the player picked isn't how it ended. */
	finalsLogged: boolean
	/** False once the player has said they're skipping this event. */
	counted: boolean
}

/**
 * What one race event pays the player, payout by payout, for the Timeline
 * card's "Your rewards" panel. Null when there is nothing to show: outside the
 * calculator's provider (a test, a prerender), before stats exist, and with
 * nothing logged for an event that is over or that no picked finish prices.
 *
 * THE PLANNER'S OWN ROW. It reads the ledger the projection does, with the
 * player's CM Runs already on it (hooks/useProjectionLedger), through the same
 * amounts (racePayoutCarats in utils/incomeLedger). So every box that isn't in
 * the balance is what the planner counts for that payout: what they logged, else
 * the typical amount.
 *
 * A DASH is for a day the planner counts nothing for and nobody can price: a
 * finished event's day that is in the balance and wasn't logged in full, or any
 * day not logged when no finish is picked.
 *
 * ONCE THE PAYOUTS ARE ALL BEHIND, the bound the "Taking part" switch goes away
 * on (racePayoutAhead), the panel stays only for a player who logged that event.
 *
 * A skipped event is missing from the projection's ledger, so it is read from
 * the full one: the panel shows the typical amounts skipping gives up, whatever
 * was logged. Like useRaceParticipation, this is where `event_type` is read, so
 * the card itself never looks at which race type it is drawing.
 */
export function useRaceRewards(event: RaceEvent): RaceRewards | null {
	const calculator = useCalculatorDataSafe()
	useLoggedRuns(event, calculator !== null)
	const kind = event.event_type
	const stats = calculator?.userStatsData
	if (!calculator || !stats) return null
	const counted = !isRaceSkipped(stats.skipped_race_events, kind, event.id)
	const ledger = counted ? calculator.incomeLedger : calculator.fullIncomeLedger
	const row = ledger.find((r) => r.kind === kind && r.source_id === event.id)
	if (!row) return null

	const now = new Date()
	const { racesFrom } = projectionAnchor(stats, now)
	const ahead = racePayoutAhead(ledger, kind, event.id, now)
	const logged = row.logged_carats
	if (!ahead && !logged) return null

	const ranks =
		kind === "champions_meeting"
			? calculator.championsMeetingRankData
			: calculator.leagueOfHeroesRankData
	// `champions_meeting_rank` / `league_of_heroes_rank`: the ledger kinds and
	// the stats fields share their stems.
	const rankId = stats[`${kind}_rank`]
	const picked = rankId == null ? undefined : ranks.find((r) => r.id === rankId)
	// "None" is a finish too, one that pays nothing: the same as none picked.
	const rank = picked && paysAnything(picked) ? picked : undefined
	const schedule = raceRewardSchedule(row, rank, now)
	if (!logged && schedule.total === 0 && !schedule.tickets && !schedule.shards) return null

	const inBalance = (at: string) => new Date(at) < racesFrom
	/** Whether the picked finish says what a payout pays, where nothing was logged. */
	const typical = (at: string) => rank !== undefined && (ahead || !inBalance(at))
	const days = schedule.days.map((day, index): RaceRewardDay => {
		const isLogged = logged?.[index] != null
		return { ...day, carats: isLogged || typical(day.at) ? day.carats : null, inBalance: inBalance(day.at), logged: isLogged }
	})
	const { tickets, shards } = schedule
	return {
		days,
		// The boxes under it, added up.
		total: days.reduce((sum, day) => sum + (day.carats ?? 0), 0),
		tickets: tickets && (row.logged_tickets || typical(tickets.at)) ? tickets : null,
		shards: shards && typical(shards.at) ? shards : null,
		rankName: rank && days.some((day) => !day.logged && day.carats !== null) ? rank.name : null,
		// The Finals pay last, and a skipped event's row has nothing logged on it.
		finalsLogged: days[days.length - 1]?.logged ?? false,
		counted,
	}
}

const paysAnything = (rank: RaceRank): boolean =>
	rank.income_amount + rank.uma_ticket_amount + rank.support_ticket_amount + rank.ssr_shard_amount + rank.sr_shard_amount > 0

/**
 * Asks for the player's CM Runs once a card whose meeting has started is on
 * screen: one request for every card on the page. The projection asks by itself
 * only while it still counts such a meeting, and picks this answer up too.
 */
function useLoggedRuns(event: RaceEvent, inCalculator: boolean): void {
	const signedIn = useContext(AuthContext)?.isLoggedIn ?? false
	const start = parseApiDate(event.start_date)
	const started = start !== null && start <= new Date()
	usePvpRunHistory(inCalculator && signedIn && started && event.event_type === "champions_meeting")
}
