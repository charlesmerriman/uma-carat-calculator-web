import { ArrowUpRight } from "lucide-react"
import { PATREON_URL } from "../../constants/links"
import { plansFullText, type PlansFull } from "../../utils/planLimit"

/**
 * Why another plan can't be made, wherever one is asked for: the plan bar, both
 * copy cards, and the toast when only the server knew. No link at the highest
 * number, where Patreon has nothing more to give.
 */
export const PlansFullText = ({ full, linkClassName = "text-brand" }: { full: PlansFull; linkClassName?: string }) => (
	<>
		{plansFullText(full)}
		{full.highest > full.limit && (
			<>
				{" "}
				<a
					href={PATREON_URL}
					target="_blank"
					rel="noopener noreferrer"
					className={`inline-flex items-center gap-1 whitespace-nowrap underline-offset-2 hover:underline ${linkClassName}`}
				>
					More plans on Patreon
					<ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
				</a>
			</>
		)}
	</>
)
