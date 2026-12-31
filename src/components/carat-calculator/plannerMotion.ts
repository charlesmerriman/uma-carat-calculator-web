import { fetchFull } from "../../motion/play"
import { loadRoll } from "../../motion/useRollingFigure"
import { motionMode } from "../../services/motionStore"

/**
 * What the planner plays on Full, each in a file nobody else downloads, and one
 * early start for all of it. AppShell calls it while the calculator's data is still
 * on its way, as it does the forecast's (loadForecastPlot.ts): code that arrives
 * after the rows are drawn has all of them drawn a second time.
 */
export const loadPlanRipple = () => import("./planRipple")
export const loadRowsMove = () => import("../../motion/planner")
export const loadPlanTab = () => import("../../motion/planner/planTab")

export function fetchPlannerMotion(): void {
	if (motionMode() !== "full") return
	// One that fails is asked for again by whoever uses it (useFullOnly).
	for (const load of [loadPlanRipple, loadRowsMove, loadPlanTab, loadRoll]) fetchFull<unknown>(load).catch(() => {})
}
