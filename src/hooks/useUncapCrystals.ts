import { useMemo } from "react"
import { useCalculatorData } from "../services/CalculatorContext"
import { comparePlannedBanners, plannedBannerKey } from "../utils/bannerHelpers"
import { createUncapCount, type UncapCrystals } from "../utils/uncapCrystals"
import { projectBannerResources, type BannerResourcesParams } from "./useBannerResources"
import type {
	BannerSupport,
	UserPlannedBanner,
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

/**
 * The SSR crystals left for one banner once the plan's other banners have taken
 * theirs. Null when no row asks for a copy, so a plan that uses no crystals
 * costs nothing here.
 *
 * Nothing is counted here. The engine is asked about the plan with one more row
 * in it, on this banner, that pulls nothing and reserves nothing, and what that
 * row has is the answer. So whatever decides what a row takes (selectors first,
 * rows left out of the projection, banners already over, the order rows are
 * charged in) is the rows' own rule. Taking nothing, the extra row moves no other.
 *
 * "By this banner" follows from where that row stands:
 * - Already in the plan: just before its first row. What the banner itself takes
 *   is not off, since this is what there is to use ON it, and a second row of
 *   the same banner is not another banner.
 * - Not in the plan: where adding it would put it.
 *
 * It is counted to the banner's end, like the panel's total, even when the
 * plan's own row is set to "Count to" an earlier date.
 *
 * Never below 0. A long banner around this one is charged first, and can take
 * crystals that only come after this one ends: there are none to use here then,
 * not fewer than none.
 */
export function ssrCrystalsLeft(banner: BannerSupport, plan: BannerResourcesParams): number | null {
	const planned = plan.userPlannedBannerData
	if (!plan.userStatsData || !planned.some((row) => row.reserved_copies > 0)) return null

	const asking: UserPlannedBanner = { tempId: -1, number_of_pulls: 0, reserved_copies: 0, banner_support: banner }
	const first = planned.findIndex((row) => plannedBannerKey(row) === plannedBannerKey(asking))
	const rows = first === -1
		? [...planned, asking].sort(comparePlannedBanners)
		: [...planned.slice(0, first), asking, ...planned.slice(first)]
	const { ssrCrystals } = projectBannerResources({ ...plan, userPlannedBannerData: rows }).rows[rows.indexOf(asking)]
	return Math.max(0, ssrCrystals)
}

/** ssrCrystalsLeft for the open plan. Null with no banner picked, too. */
export function useSsrCrystalsLeft(banner: BannerSupport | null): number | null {
	const {
		userStatsData, clubRankData, teamTrialsRankData, championsMeetingRankData, leagueOfHeroesRankData,
		userPlannedBannerData, anniversaryEventData, userPlannedPurchaseData, incomeLedger, careerPeriods,
		calculationConstants: constants, umaBannerData, supportBannerData, userStepUpSelectionData,
	} = useCalculatorData()
	return useMemo(
		() => banner && ssrCrystalsLeft(banner, {
			userStatsData, clubRankData, teamTrialsRankData, championsMeetingRankData, leagueOfHeroesRankData,
			userPlannedBannerData, anniversaryEventData, userPlannedPurchaseData, incomeLedger, careerPeriods,
			constants, umaBannerData, supportBannerData, userStepUpSelectionData,
		}),
		[
			banner,
			userStatsData, clubRankData, teamTrialsRankData, championsMeetingRankData, leagueOfHeroesRankData,
			userPlannedBannerData, anniversaryEventData, userPlannedPurchaseData, incomeLedger, careerPeriods,
			constants, umaBannerData, supportBannerData, userStepUpSelectionData,
		]
	)
}
