import type { BannerResources } from "../hooks/bannerResources"
import type { UserPlannedBanner } from "../types"
import type { CalculationConstants } from "../types/constants"
import { plannedBannerTarget } from "./bannerHelpers"
import { isCharged, projectionWalkOrder } from "./incomeProjection"
import { simulatedKind } from "./paidBanner"
import { oddsCards } from "./rateUpRates"

/**
 * Whether a plan has a row to be lucky on, so the Simulate button has something
 * to do. A file of its own because the planner asks on every draw, while the run
 * itself (planRun.ts) is only fetched on the press; planRun.test.ts holds the two
 * to one answer. Scouts alone are no: their cards are certain and have no names.
 */
export function canSimulatePlan(
	userPlannedBannerData: UserPlannedBanner[],
	resources: BannerResources[],
	constants: CalculationConstants,
	now: Date
): boolean {
	return projectionWalkOrder(userPlannedBannerData, now).some((entry) => {
		if (!isCharged(entry, now)) return false
		const target = plannedBannerTarget(entry.banner)
		if (target.type === "Empty") return false
		if (target.type === "StepUp") {
			return simulatedKind(target.banner) === "step_up" && (resources[entry.index]?.chargeableSteps ?? 0) > 0
		}
		return entry.banner.number_of_pulls > 0 && oddsCards(target, entry.banner, constants).primary !== null
	})
}
