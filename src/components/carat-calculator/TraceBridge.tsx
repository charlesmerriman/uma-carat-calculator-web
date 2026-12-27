/**
 * Admin mode's "where a number comes from" on the Calculator
 * (notes/admin-mode-plan.md, PR 16). When a planner row is picked in Admin
 * view (its target is `trace:<row index>`), this works out the row's income
 * breakdown from the SAME engine the rows read (createIncomeProjection, with
 * the same inputs useBannerProjection takes) and hands it to the editor card
 * (components/admin/traceStore.ts). It draws nothing. A player never has a
 * selection, so it does nothing for them.
 * What it works out is incomeTraces.ts (`traceFor`), a plain function, so the
 * tests run the code that ships.
 */

import { useEffect, useMemo } from "react"
import { useCalculatorData } from "../../services/CalculatorContext"
import { eventKindNames } from "../../utils/incomeLabels"
import { useAdminSelection } from "../admin/adminSelection"
import { publishTrace } from "../admin/traceStore"
import { traceFor } from "./incomeTraces"

/** `now` is the instant the rows were worked out from, so a trace adds up to the figure it was opened on. */
export const TraceBridge = ({ now }: { now: Date }) => {
	const selection = useAdminSelection()
	const {
		userStatsData, clubRankData, teamTrialsRankData, championsMeetingRankData, leagueOfHeroesRankData,
		anniversaryEventData, userPlannedPurchaseData, incomeLedger, careerPeriods, calculationConstants, userPlannedBannerData,
		storyEventData, optionalStoryEventData,
	} = useCalculatorData()
	const eventKinds = useMemo(() => eventKindNames([...(storyEventData ?? []), ...(optionalStoryEventData ?? [])]), [storyEventData, optionalStoryEventData])
	const id = selection?.kind === "record" && selection.resource === "trace" ? selection.id : null

	useEffect(() => {
		if (id === null || !userStatsData) return
		publishTrace(traceFor(id, {
			userStatsData, clubRankData, teamTrialsRankData, championsMeetingRankData, leagueOfHeroesRankData,
			anniversaryEventData, userPlannedPurchaseData, incomeLedger, careerPeriods, constants: calculationConstants, userPlannedBannerData, eventKinds,
		}, now))
	}, [
		id, now, userStatsData, clubRankData, teamTrialsRankData, championsMeetingRankData, leagueOfHeroesRankData,
		anniversaryEventData, userPlannedPurchaseData, incomeLedger, careerPeriods, calculationConstants, userPlannedBannerData, eventKinds,
	])
	useEffect(() => () => publishTrace(null), [])
	return null
}
