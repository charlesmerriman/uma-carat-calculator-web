/**
 * What Admin mode's trace card shows for a figure on the Calculator, worked
 * out as a plain function of the calculator's data and the clock
 * (TraceBridge.tsx publishes the answer; components/admin/TraceCard.tsx draws
 * it). Apart from the bridge so the tests call the very code that ships.
 *
 * Three kinds of figure, by the selection's id:
 *
 *   "<row index>"    a planner row: the engine's breakdown to the date the row is counted to,
 *                    from the same inputs the rows read
 *   "day-<ms>"       a day on the forecast chart: the same, to that instant
 *   "monthly"        the Average Monthly Income tiles (below)
 *
 * THE MONTHLY TILES. The tiles are `averageMonthlyIncome`: its own sum over
 * the engine's primitives, to a date five months out, with campaign purchases
 * left out, divided by five. The breakdown set beside them is the engine's
 * (`incomeBreakdownTo` that same date, the same `now`, no purchases). Two
 * sums, so this checks that the breakdown divides down to the tiles' own
 * figures and says whether it does (`monthly.agrees`); the card lists the
 * parts only when they agree, and the tiles' figures either way. It never
 * replaces the tiles' sum.
 */

import { MONTHLY_WINDOW_MONTHS, averageMonthlyIncome, monthlyWindowEnd } from "../../hooks/useAverageMonthlyIncome"
import type { UserPlannedBanner } from "../../types"
import { plannedBannerTimeline } from "../../utils/bannerHelpers"
import { countedAt, createIncomeProjection, projectionWalkOrder, type IncomeProjectionParams } from "../../utils/incomeProjection"
import { projectionAnchor } from "../../utils/projectionAnchor"
import { standsForUtcDay } from "../../utils/utcDates"
import type { EventKindNames } from "../../utils/incomeLabels"
import type { IncomeTrace } from "../admin/traceStore"

/** The projection's inputs, as the calculator's context holds them, and the plan's rows. */
export type TraceInputs = Omit<IncomeProjectionParams, "now"> & { userPlannedBannerData: UserPlannedBanner[]; eventKinds?: EventKindNames }

function monthlyTrace(inputs: TraceInputs, now: Date): IncomeTrace {
	const { userPlannedBannerData: _rows, eventKinds, ...projection } = inputs
	const end = monthlyWindowEnd(now)
	// One clock for both sums: a reward that lands between two reads of it would split them.
	const tiles = averageMonthlyIncome(projection, now)
	// The tiles leave campaign purchases out: one-off, not a monthly income.
	const breakdown = createIncomeProjection({ ...projection, userPlannedPurchaseData: [], now }).incomeBreakdownTo(end)
	const monthly = (total: number) => Math.round(total / MONTHLY_WINDOW_MONTHS)
	const { totals } = breakdown
	return {
		id: "monthly",
		title: "Average monthly income",
		end: end.toISOString(),
		utcDay: true,
		breakdown,
		eventKinds,
		monthly: {
			months: MONTHLY_WINDOW_MONTHS,
			...tiles,
			agrees:
				monthly(totals.freeCarats + totals.paidCarats) === tiles.carats &&
				monthly(totals.umaTickets) === tiles.umaTickets &&
				monthly(totals.supportTickets) === tiles.supportTickets &&
				monthly(totals.ssrShards) === tiles.ssrShards,
		},
		clubRankId: inputs.userStatsData.club_rank ?? null,
		teamTrialsRankId: inputs.userStatsData.team_trials_rank ?? null,
	}
}

/** The trace a selection id asks for, or null when it names nothing (a row with no end date, a bad instant). */
export function traceFor(id: string, inputs: TraceInputs, clock?: Date): IncomeTrace | null {
	const { now } = projectionAnchor(inputs.userStatsData, clock)
	if (id === "monthly") return monthlyTrace(inputs, now)
	const { userPlannedBannerData, eventKinds, ...projection } = inputs
	const day = id.startsWith("day-") ? new Date(Number(id.slice(4))) : null
	if (day && Number.isNaN(day.getTime())) return null
	const banner = day ? undefined : userPlannedBannerData[Number(id)]
	const timeline = banner ? plannedBannerTimeline(banner) : null
	// The row's own place in the walk, so its date is worked out where every other reader's is.
	const entry = banner ? projectionWalkOrder([banner], now)[0] : undefined
	const end = day ? day.toISOString() : entry?.counted ? countedAt(entry).toISOString() : timeline?.end_date
	if (!end) return null
	return {
		id,
		title: timeline?.name ?? "A day on the forecast",
		end,
		// A daily point is a whole UTC day's (ForecastPlot `vertexDate`).
		utcDay: day !== null && standsForUtcDay(day),
		breakdown: createIncomeProjection({ ...projection, now }).incomeBreakdownTo(new Date(end)),
		eventKinds,
		clubRankId: inputs.userStatsData.club_rank ?? null,
		teamTrialsRankId: inputs.userStatsData.team_trials_rank ?? null,
	}
}
