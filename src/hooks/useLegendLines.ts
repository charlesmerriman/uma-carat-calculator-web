import { useMemo } from "react"
import { useCalculatorData } from "../services/CalculatorContext"
import { useLegendLinesShown } from "../services/legendLinesStore"
import { raceBatches } from "../utils/dailyLegendRaces"
import { withLegendLines } from "../utils/legendLines"
import type { PlannerRow } from "../utils/plannerSections"
import { useNow } from "./useNow"
import { useRememberedOpens } from "./useRememberedOpen"
import { useStarPieces, type MarkedLine } from "./useStarPieces"

/** A marked uma whose day is still ahead. */
export interface ReadyLine extends MarkedLine {
	at: number
}

/**
 * The calculator's rows with the marked umas' lines among them.
 *
 * The days are the Legend Races page's own (`useStarPieces`), told by the same
 * clock: never the projection's instant, which "Balances as of" can move, or the
 * two pages would give one uma two days. An uma who is ready already, or has no
 * day (no count typed, no date for her race), has no line.
 */
export function useLegendLines(plannerRows: PlannerRow[]) {
	const { dailyLegendRaceData } = useCalculatorData()
	const [now, refresh] = useNow()
	const batches = useMemo(() => raceBatches(dailyLegendRaceData, now), [dailyLegendRaceData, now])
	const { lines } = useStarPieces(batches, now, refresh)
	const isShown = useLegendLinesShown()
	const [openGroups, toggleGroup] = useRememberedOpens()

	const ready = useMemo(
		() => lines
			.flatMap((line): ReadyLine[] => (line.estimate.done && line.estimate.done > now ? [{ ...line, at: line.estimate.done.getTime() }] : []))
			.sort((a, b) => a.at - b.at),
		[lines, now]
	)
	const rows = useMemo(
		() => withLegendLines(plannerRows, isShown ? ready : [], openGroups),
		[plannerRows, isShown, ready, openGroups]
	)
	/** `hasLines`: there is something for the switch to show or hide. */
	return { rows, isShown, hasLines: ready.length > 0 && plannerRows.length > 0, toggleGroup }
}
