import { useContext } from "react"
import { ChevronUp } from "lucide-react"
import { RowCollapseContext } from "./rowCollapseContext"

/**
 * "Show less", on a card opened from its compact row (CompactCard). Last in the
 * card's header, so it sits near where the row's own arrow was. Nothing in the
 * full view (see RowCollapseContext).
 */
export function CollapseRow({ className = "" }: { className?: string }) {
	const collapse = useContext(RowCollapseContext)
	if (collapse === null) return null
	return (
		<button
			type="button"
			// How the Timeline finds the control again to move the focus to it.
			data-row-toggle=""
			aria-expanded={true}
			onClick={collapse}
			data-size="md"
			className={`tl-pill gap-1.5 border-gray-600 bg-gray-700 font-semibold text-gray-100 transition hover:border-brand/60 hover:text-brand ${className}`}
		>
			Show less
			<ChevronUp aria-hidden="true" className="h-4 w-4 text-brand" />
		</button>
	)
}
