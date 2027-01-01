import { fetchMotionCode } from "../../motion/play"
import { loadRoll } from "../../motion/useRollingFigure"
import { motionMode } from "../../services/motionStore"

/**
 * What the planner plays, each in a file None never downloads, and one
 * early start for all of it. AppShell calls it while the calculator's data is still
 * on its way, as it does the forecast's (loadForecastPlot.ts): code that arrives
 * after the rows are drawn has all of them drawn a second time.
 */
export const loadPlanRipple = () => import("./planRipple")
export const loadRowsMove = () => import("../../motion/planner")
export const loadPlanTab = () => import("../../motion/planner/planTab")

export function fetchPlannerMotion(): void {
	if (motionMode() === "none") return
	// One that fails is asked for again by whoever uses it (useMotionCode).
	for (const load of [loadPlanRipple, loadRowsMove, loadPlanTab, loadRoll]) fetchMotionCode<unknown>(load).catch(() => {})
}

/** A plan was just copied, and the sheet it opens on deals it out (planSwitch.ts, dealPlan). */
let isCopied = false

/** Call it once a copy is there, in the press's own handler, just before the calculator opens on it. */
export const openCopied = (): void => {
	isCopied = true
}

/** Whether the sheet opens on a copy. Only its first drawing may ask: a moment later, no more. */
export const opensCopied = (): boolean => {
	if (isCopied) setTimeout(() => { isCopied = false })
	return isCopied
}
