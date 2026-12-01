/**
 * Admin mode's "where a number comes from" on the Calculator
 * (notes/admin-mode-plan.md, PR 16). When a planner row is picked in Admin
 * view (its target is `trace:<row index>`), this works out the row's income
 * breakdown from the SAME engine the rows read (createIncomeProjection, with
 * the same inputs useBannerProjection takes) and hands it to the editor card
 * (components/admin/traceStore.ts). It draws nothing. A player never has a
 * selection, so it does nothing for them.
 */

import { useEffect } from "react"
import { useCalculatorData } from "../../services/CalculatorContext"
import { plannedBannerTimeline } from "../../utils/bannerHelpers"
import { createIncomeProjection } from "../../utils/incomeProjection"
import { useAdminSelection } from "../admin/adminSelection"
import { publishTrace } from "../admin/traceStore"

export const TraceBridge = () => {
	const selection = useAdminSelection()
	const {
		userStatsData, clubRankData, teamTrialsRankData, championsMeetingRankData, leagueOfHeroesRankData,
		anniversaryEventData, userPlannedPurchaseData, incomeLedger, calculationConstants, userPlannedBannerData,
	} = useCalculatorData()
	const id = selection?.kind === "record" && selection.resource === "trace" ? selection.id : null

	useEffect(() => {
		if (id === null || !userStatsData) return
		const banner = userPlannedBannerData[Number(id)]
		const timeline = banner ? plannedBannerTimeline(banner) : null
		if (!timeline?.end_date) {
			publishTrace(null)
			return
		}
		const projection = createIncomeProjection({
			userStatsData, clubRankData, teamTrialsRankData, championsMeetingRankData, leagueOfHeroesRankData,
			anniversaryEventData, userPlannedPurchaseData, incomeLedger, constants: calculationConstants,
		})
		publishTrace({
			id,
			title: timeline.name,
			end: timeline.end_date,
			breakdown: projection.incomeBreakdownTo(new Date(timeline.end_date)),
			clubRankId: userStatsData.club_rank ?? null,
			teamTrialsRankId: userStatsData.team_trials_rank ?? null,
		})
	}, [
		id, userStatsData, clubRankData, teamTrialsRankData, championsMeetingRankData, leagueOfHeroesRankData,
		anniversaryEventData, userPlannedPurchaseData, incomeLedger, calculationConstants, userPlannedBannerData,
	])
	useEffect(() => () => publishTrace(null), [])
	return null
}
