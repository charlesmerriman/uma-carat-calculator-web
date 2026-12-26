/**
 * "Compare" on a card's page: adds the card to the tab's comparison and opens
 * it (/app/compare), at the player's own limit break when they own it, else at
 * max. A card already there is not added again; with no place left the page
 * opens as it is and a toast says why.
 *
 * The card page is prerendered, outside the /app loading gate, so the tab's
 * memory is read in the press and never while rendering.
 */

import { Columns3 } from "lucide-react"
import { useNavigate } from "react-router-dom"
import { toast } from "sonner"
import { readRememberedFilter, setRememberedFilters } from "../../hooks/useRememberedFilter"
import { COMPARE_KEY, MAX_COMPARED, addCompared, readCompared, writeCompared } from "../../utils/compareCards"
import { COMPARE_PATH } from "../../utils/encyclopediaRoutes"

export function CompareButton({ gameId, limitBreak }: {
	gameId: number
	/** The player's own, 0 to 4, when they own the card. */
	limitBreak?: number
}) {
	const navigate = useNavigate()
	const open = () => {
		const compared = readCompared(readRememberedFilter(COMPARE_KEY) ?? "")
		if (!compared.some((card) => card.gameId === gameId)) {
			if (compared.length >= MAX_COMPARED) toast("Five cards is the most you can compare.")
			else setRememberedFilters({ [COMPARE_KEY]: writeCompared(addCompared(compared, gameId, limitBreak)) })
		}
		void navigate(COMPARE_PATH)
	}
	return (
		<button type="button" className="enc-chip" onClick={open}>
			<Columns3 size={14} aria-hidden="true" />
			Compare
		</button>
	)
}
