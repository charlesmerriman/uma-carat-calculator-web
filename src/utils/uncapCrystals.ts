/**
 * Uncap crystals and shards by a date: what is held plus everything that pays
 * them by then, with nothing taken off for the plan's reserved copies.
 *
 * The Uncap Crystals panel asks about one banner's end (hooks/useUncapCrystals)
 * and the forecast's SR chart about every day it draws. Both ask this, so the
 * panel's number and the chart's cannot be two numbers.
 *
 * SSR HERE AND SSR IN THE ROWS are counted apart, and only the rows take
 * crystals off, so the forecast's SSR line is the rows' (utils/caratForecast)
 * and so is what the panel says is left (ssrCrystalsLeft, hooks/useUncapCrystals).
 * Both pay a race's shards on the ledger's `shards_at` (a League of Heroes' on
 * day 3), so before anything is taken off they agree on every date.
 */

import { SHARDS_PER_CRYSTAL } from "../constants/gameConstants"
import type { ChampionsMeetingRank, LeagueOfHeroesRank, UserStats } from "../types"
import type { CalculationConstants } from "../types/constants"
import type { IncomeLedgerRow, LedgerRowKind } from "../types/ledger"
import { cumulativeTrainingPassIncome } from "./cumulativeIncome"
import { sumUncapAccrual, type UncapAccrual } from "./incomeCalculationUtils"
import { projectionAnchor } from "./projectionAnchor"

export interface UncapCrystals {
	ssrCrystals: number
	ssrShards: number
	srCrystals: number
	srShards: number
}

/** One ledger row's SR shards and crystals. */
export interface SrPayment {
	row: IncomeLedgerRow
	srShards: number
	srCrystals: number
}

export interface UncapCount {
	/** Held plus earned by `end`, every 20 shards made into a crystal. */
	uncapTo: (end: Date) => UncapCrystals
	/** The rows that pay SR after `from` and by `to`, by the same rule. */
	srPaidBetween: (from: Date, to: Date) => SrPayment[]
}

interface UncapCountParams {
	userStatsData: UserStats
	incomeLedger: IncomeLedgerRow[]
	championsMeetingRankData: ChampionsMeetingRank[]
	leagueOfHeroesRankData: LeagueOfHeroesRank[]
	constants: CalculationConstants
	/** The instant to count from, for a caller that has one (BannerProjection.now). Else the clock. */
	now?: Date
}

/** Crystals and the shards towards the next one, as one number of crystals: 3 and 17 of 20 are 3.85. */
export const inCrystals = (crystals: number, shards: number): number => crystals + shards / SHARDS_PER_CRYSTAL

/**
 * The instants one kind of race pays its shards, taken from the ledger: the
 * row's `shards_at`, or its `date` where it has none, as the banner rows read it.
 *
 * Never `end_date` off the event lists: a Champions Meeting settles its
 * placements 24 hours before its window closes (`RACE_REWARD_LEAD_TIME` in
 * `backend/calculatorapi/ledger.py`), so the raw end date paid the shards a day
 * later here than the carats landed in the banner rows. The offset lives in the
 * ledger alone.
 *
 * Undated events are already dropped server-side, so there is no invalid date
 * to guard against.
 */
const raceShardDates = (ledger: IncomeLedgerRow[], kind: LedgerRowKind) =>
	ledger.filter((row) => row.kind === kind).map((row) => ({ parsedDate: new Date(row.shards_at ?? row.date) }))

/** Ledger rows as sumUncapAccrual reads them: the same rows the banner projection reads. */
const rewardsOf = (ledger: IncomeLedgerRow[]) => ({
	events: ledger
		.filter((row) => row.kind === "event")
		.map((row) => ({
			parsedStart: new Date(row.date),
			ssr_shard_amount: row.ssr_shards,
			sr_shard_amount: row.sr_shards,
			ssr_crystal_amount: row.ssr_crystals,
			sr_crystal_amount: row.sr_crystals,
		})),
	meetings: raceShardDates(ledger, "champions_meeting"),
	leagueEvents: raceShardDates(ledger, "league_of_heroes"),
})

/**
 * Four sources, each counted between now and the end date:
 *   1. The ledger's event rows (shards and crystals are a lump on its start)
 *   2. Champions Meeting payouts, at the player's rank
 *   3. League of Heroes payouts, at the player's rank
 *   4. The paid Training Pass's monthly SSR shard
 *
 * The pass does NOT go through sumUncapAccrual. It is monthly and has no reward
 * rows, so it comes from the engine's own helper, on the UTC-midnight anchor
 * the banner rows use. Counting its months here would be a second opinion about
 * the same reward.
 */
export function createUncapCount({
	userStatsData, incomeLedger, championsMeetingRankData, leagueOfHeroesRankData, constants, now: clock,
}: UncapCountParams): UncapCount {
	const { now, today } = projectionAnchor(userStatsData, clock)
	// Parsed once: the chart asks about hundreds of dates.
	const whole = rewardsOf(incomeLedger)
	const ranks = {
		championsMeetingRank: championsMeetingRankData.find((r) => r.id === userStatsData.champions_meeting_rank),
		leagueOfHeroesRank: leagueOfHeroesRankData.find((r) => r.id === userStatsData.league_of_heroes_rank),
	}
	const accrued = (rewards: ReturnType<typeof rewardsOf>, windowStart: Date, windowEnd: Date): UncapAccrual =>
		sumUncapAccrual({ windowStart, windowEnd, ...rewards, ...ranks })

	return {
		uncapTo: (end) => {
			const accrual = accrued(whole, now, end)
			// Paid tier only, and nothing before the pass launches: the helper
			// clamps the span to its launch date.
			const pass = cumulativeTrainingPassIncome(today, end, userStatsData.training_pass, constants)
			const ssrShards = userStatsData.ssr_shards + accrual.ssrShards + pass.ssrShards
			const srShards = userStatsData.sr_shards + accrual.srShards
			return {
				ssrCrystals: userStatsData.ssr_crystals + accrual.ssrCrystals + Math.floor(ssrShards / SHARDS_PER_CRYSTAL),
				ssrShards: ssrShards % SHARDS_PER_CRYSTAL,
				srCrystals: userStatsData.sr_crystals + accrual.srCrystals + Math.floor(srShards / SHARDS_PER_CRYSTAL),
				srShards: srShards % SHARDS_PER_CRYSTAL,
			}
		},
		srPaidBetween: (from, to) => {
			const start = from > now ? from : now
			return incomeLedger.flatMap((row) => {
				const { srShards, srCrystals } = accrued(rewardsOf([row]), start, to)
				return srShards || srCrystals ? [{ row, srShards, srCrystals }] : []
			})
		},
	}
}
