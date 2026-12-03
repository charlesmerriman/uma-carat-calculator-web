/**
 * Admin mode's "where a number comes from" on the Calculator
 * (notes/admin-mode-plan.md, PR 16). When a planner row is picked in Admin
 * view (its target is `trace:<row index>`), this works out the row's income
 * breakdown from the SAME engine the rows read (createIncomeProjection, with
 * the same inputs useBannerProjection takes) and hands it to the editor card
 * (components/admin/traceStore.ts). It draws nothing. A player never has a
 * selection, so it does nothing for them.
 *
 * THE MONTHLY TILES (`trace:monthly`, notes/data-lab-plan.md PR 7). The tiles
 * are `averageMonthlyIncome`: its own sum over the engine's primitives, to a
 * date five months out, with campaign purchases left out, divided by five.
 * The breakdown set beside them is the engine's (`incomeBreakdownTo` that
 * same date, the same `now`, no purchases). Two sums, so this checks that the
 * breakdown divides down to the tiles' own figures and says whether it does
 * (`monthly.agrees`); the card shows the parts only when they agree, and the
 * tiles' figures either way. It never replaces the tiles' sum.
 */

import { useEffect } from "react"
import { MONTHLY_WINDOW_MONTHS, averageMonthlyIncome, monthlyWindowEnd } from "../../hooks/useAverageMonthlyIncome"
import { useCalculatorData } from "../../services/CalculatorContext"
import { plannedBannerTimeline } from "../../utils/bannerHelpers"
import { createIncomeProjection } from "../../utils/incomeProjection"
import { startOfUtcDay } from "../../utils/utcDates"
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
		if (id === "monthly") {
			// One clock for both sums: a reward that lands between two reads of it would split them.
			const now = new Date()
			const end = monthlyWindowEnd(now)
			const tiles = averageMonthlyIncome({
				userStatsData, clubRankData, teamTrialsRankData, championsMeetingRankData, leagueOfHeroesRankData,
				incomeLedger, constants: calculationConstants,
			}, now)
			const breakdown = createIncomeProjection({
				userStatsData, clubRankData, teamTrialsRankData, championsMeetingRankData, leagueOfHeroesRankData,
				// The tiles leave campaign purchases out: one-off, not a monthly income.
				anniversaryEventData, userPlannedPurchaseData: [], incomeLedger, constants: calculationConstants, now,
			}).incomeBreakdownTo(end)
			const monthly = (total: number) => Math.round(total / MONTHLY_WINDOW_MONTHS)
			const { totals } = breakdown
			publishTrace({
				id,
				title: "Average monthly income",
				end: end.toISOString(),
				utcDay: true,
				breakdown,
				monthly: {
					months: MONTHLY_WINDOW_MONTHS,
					...tiles,
					agrees:
						monthly(totals.freeCarats + totals.paidCarats) === tiles.carats &&
						monthly(totals.umaTickets) === tiles.umaTickets &&
						monthly(totals.supportTickets) === tiles.supportTickets &&
						monthly(totals.ssrShards) === tiles.ssrShards,
				},
				clubRankId: userStatsData.club_rank ?? null,
				teamTrialsRankId: userStatsData.team_trials_rank ?? null,
			})
			return
		}
		// A day on the forecast chart (`day-<instant>`): the same projection the rows read, to that instant.
		const day = id.startsWith("day-") ? new Date(Number(id.slice(4))) : null
		const banner = day ? undefined : userPlannedBannerData[Number(id)]
		const timeline = banner ? plannedBannerTimeline(banner) : null
		const end = day && !Number.isNaN(day.getTime()) ? day.toISOString() : timeline?.end_date
		if (!end) {
			publishTrace(null)
			return
		}
		const projection = createIncomeProjection({
			userStatsData, clubRankData, teamTrialsRankData, championsMeetingRankData, leagueOfHeroesRankData,
			anniversaryEventData, userPlannedPurchaseData, incomeLedger, constants: calculationConstants,
		})
		publishTrace({
			id,
			title: timeline?.name ?? "A day on the forecast",
			end,
			// A daily sample sits on a UTC midnight and is that UTC day's (ForecastPlot `vertexDate`).
			utcDay: day !== null && startOfUtcDay(day).getTime() === day.getTime(),
			breakdown: projection.incomeBreakdownTo(new Date(end)),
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
