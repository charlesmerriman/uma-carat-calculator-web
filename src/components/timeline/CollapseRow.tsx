import { useContext } from "react"
import { ChevronUp } from "lucide-react"
import { RowCollapseContext } from "./rowCollapseContext"

/**
 * "Show less", on a card opened from its compact row (CompactCard): the row's
 * own arrow, turned up, AT THE SAME PLACE ON SCREEN, so a second tap without
 * moving the thumb folds the card again.
 *
 * It is the first thing in the card's wrapper (`tl-mini-anchor`) and is placed
 * against that, never against the panel: a campaign strip pushes the panel
 * down, and a compact row has no strip. Where it sits is timeline.css's
 * (`.tl-mini-toggle`); the parts of the card under that corner make room
 * through useToggleRoom. Nothing in the full view (see RowCollapseContext).
 */
export function CollapseRow() {
	const collapse = useContext(RowCollapseContext)
	if (collapse === null) return null
	return (
		<button
			type="button"
			// How the Timeline finds the control again to move the focus to it.
			data-row-toggle=""
			aria-expanded={true}
			aria-label="Show less"
			title="Show less"
			onClick={collapse}
			className="tl-mini-toggle rounded-md text-brand transition hover:bg-brand/10"
		>
			<ChevronUp aria-hidden="true" className="h-5 w-5" />
		</button>
	)
}
