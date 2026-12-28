import { toast } from "sonner"
import { PlansFullText } from "../components/shared-plan/PlansFullText"
import type { PlansFull } from "../utils/planLimit"

/** The refusal as a toast. It holds a link, so it stays up long enough to be read and clicked. */
export function toastPlansFull(full: PlansFull, after = ""): void {
	toast.error(
		<span>
			<PlansFullText full={full} linkClassName="font-semibold underline" />
			{/* Its own line: after a link, a second sentence reads as part of it. */}
			{after && <> <span className="block">{after}</span></>}
		</span>,
		{ duration: 12_000 }
	)
}
