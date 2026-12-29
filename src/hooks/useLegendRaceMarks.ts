/**
 * The umas a player marked on Legend Races, and the tap that marks one.
 *
 * A mark is one uma, the exact outfit (`Uma.id`), and not one race of hers: her
 * pieces come from her daily race and from the limited event before it, and both
 * name her by that id. Why, and what else was decided:
 * notes/legend-race-marks-plan.md.
 */

import { useCallback, useMemo } from "react"
import { useCalculatorData } from "../services/CalculatorContext"

export interface LegendRaceMarks {
	marked: ReadonlySet<number>
	/** Mark her, or take the mark off. Null when the API can't keep marks: offer no flag. */
	toggle: ((umaId: number) => void) | null
}

export function useLegendRaceMarks(): LegendRaceMarks {
	const { userLegendRaceMarkData, setUserLegendRaceMarkData } = useCalculatorData()
	const marked = useMemo(() => new Set(userLegendRaceMarkData ?? []), [userLegendRaceMarkData])
	const toggle = useCallback(
		(umaId: number) =>
			setUserLegendRaceMarkData?.((ids) =>
				ids === null || !ids.includes(umaId) ? [...(ids ?? []), umaId] : ids.filter((id) => id !== umaId)
			),
		[setUserLegendRaceMarkData]
	)
	return { marked, toggle: userLegendRaceMarkData ? toggle : null }
}
