import { useState } from "react"
import { Dices } from "lucide-react"
import { toast } from "sonner"
import type { BannerResources } from "../../../hooks/bannerResources"
import type { OwnedCopies } from "../../../hooks/useOwnedCopies"
import type { UserPlannedBanner } from "../../../types"
import type { CalculationConstants } from "../../../types/constants"
import { canSimulatePlan } from "../../../utils/canSimulatePlan"
import { loadPlanRun } from "./loadPlanRun"
import type { PlanRunWindow } from "./PlanRunWindow"

/**
 * "Simulate" beside "Share picture": opens one made-up run of the whole plan
 * (PlanRunWindow, fetched on the press). Not there on a plan with nothing to
 * roll. The two buttons share one look, so they are dressed the same way.
 */
export function SimulatePlanButton({ userPlannedBannerData, constants, resources, now, ownedCopies, planName = null, inBar = false }: {
	userPlannedBannerData: UserPlannedBanner[]
	constants: CalculationConstants
	resources: BannerResources[]
	now: Date
	ownedCopies: OwnedCopies
	/** The open plan's name; a guest's plan has none. */
	planName?: string | null
	/** On the PLANS bar; otherwise in the add-banner row, the guest's only toolbar. */
	inBar?: boolean
}) {
	// Loaded by hand on the press, not with lazy(): a file that doesn't arrive
	// must leave the page standing.
	const [open, setOpen] = useState<{ Window: typeof PlanRunWindow } | null>(null)
	if (!canSimulatePlan(userPlannedBannerData, resources, constants, now)) return null

	const press = () => {
		loadPlanRun().then(
			(module) => setOpen({ Window: module.PlanRunWindow }),
			() => toast.error("The simulator didn't load. Try again.")
		)
	}

	return (
		<>
			<button
				type="button"
				title="Simulate this plan"
				onClick={press}
				className={`flex shrink-0 items-center gap-1.5 rounded-md border border-gray-600 font-medium transition ${
					inBar
						? "h-8 self-center px-2 text-sm text-gray-300 hover:border-gray-400 hover:bg-gray-800 hover:text-gray-100"
						: "px-3 text-gray-200 hover:border-brand hover:text-brand"
				}`}
			>
				<Dices className="h-4 w-4" aria-hidden="true" />
				<span className="sr-only sm:not-sr-only">Simulate</span>
			</button>
			{open && (
				<open.Window
					resources={resources}
					now={now}
					ownedCopies={ownedCopies}
					planName={planName ?? "Your plan"}
					onClose={() => setOpen(null)}
				/>
			)}
		</>
	)
}
