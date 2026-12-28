import { useMemo } from "react"
import { createUncapCount, type UncapCrystals } from "../utils/uncapCrystals"
import type {
	UserStats,
	ChampionsMeetingRank,
	LeagueOfHeroesRank,
} from "../types"
import type { CalculationConstants } from "../types/constants"
import type { IncomeLedgerRow } from "../types/ledger"

/**
 * The projected uncap crystals and shards at a banner's end date, for the Uncap
 * Crystals panel. The counting is utils/uncapCrystals, which the forecast's SR
 * chart reads too.
 */
export function useUncapCrystals(
	userStatsData: UserStats | null,
	incomeLedger: IncomeLedgerRow[],
	championsMeetingRankData: ChampionsMeetingRank[],
	leagueOfHeroesRankData: LeagueOfHeroesRank[],
	selectedEndDate: string | null,
	constants: CalculationConstants
): UncapCrystals {
	return useMemo(() => {
		if (!userStatsData || !selectedEndDate) return { ssrCrystals: 0, ssrShards: 0, srCrystals: 0, srShards: 0 }
		return createUncapCount({
			userStatsData, incomeLedger, championsMeetingRankData, leagueOfHeroesRankData, constants,
		}).uncapTo(new Date(selectedEndDate))
	}, [
		userStatsData,
		incomeLedger,
		championsMeetingRankData,
		leagueOfHeroesRankData,
		selectedEndDate,
		constants,
	])
}
