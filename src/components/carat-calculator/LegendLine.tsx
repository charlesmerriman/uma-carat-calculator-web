import { ChevronDown } from "lucide-react"
import { useOshiIds } from "../../hooks/useOshiIds"
import type { ReadyLine } from "../../hooks/useLegendLines"
import type { SheetLayouts } from "../../hooks/useSheetLayouts"
import { setLegendLinesShown } from "../../services/legendLinesStore"
import { formatDate } from "../../utils/dateFormat"
import { splitOutfit } from "../../utils/umaName"
import { MarkFlag } from "../legend-races/MarkFlag"
import { Face } from "../legend-races/parts"

/**
 * An uma marked on Legend Races, as a thin line between the planner's rows on the
 * day she has her Star Pieces. Where it goes is utils/legendLines.ts.
 *
 * On the table it takes the sheet's own columns, so her face is under the faces
 * and her day under the days. On a phone it is one line across.
 */
export const LegendLine = ({ line: { uma, row, goal, at }, isLast, layouts }: {
	line: ReadyLine
	/** The last of the lines that stand together, with no button under it: on a phone it closes their box. */
	isLast: boolean
	layouts: SheetLayouts
}) => {
	const oshiIds = useOshiIds()
	const { base, outfit } = splitOutfit(uma.name)
	const day = formatDate(new Date(at).toISOString())
	const flag = <MarkFlag count={1} showCount={false} />
	const face = <Face uma={uma} oshiIds={oshiIds} className="mt-1 w-7 shrink-0" />
	const name = (
		<>
			<span className="block truncate">{base}</span>
			{outfit && <span className="block truncate text-[11px] font-normal text-gray-400">{outfit}</span>}
		</>
	)
	// Null when the goal is a number of the player's own, which says it all.
	const step = row.goal_kind === "unlock" ? "Unlock" : row.goal_kind === "star" ? `★${row.goal}` : null

	return (
		// The table's own rules are the list's (`divide-y`); a phone's list has none.
		<div className={`border-t border-gray-700 bg-gray-800 text-xs text-gray-300 @banner-table:border-y-0 ${isLast ? "border-b" : ""}`}>
			{layouts.table && (
				<div className="banner-grid hidden h-10 items-center @banner-table:grid">
					<span className="flex justify-center">{flag}</span>
					<span className="flex justify-center">{face}</span>
					<span title={uma.name} className="min-w-0 px-2 text-center text-sm leading-tight font-semibold text-gray-100">{name}</span>
					<span className="px-1 text-gray-100">{day}</span>
					<span className="px-2">{step && `${step}, `}<b className="text-gray-100">{goal}</b> Star Pieces</span>
				</div>
			)}
			{layouts.card && (
				<div className="flex min-h-10 items-center gap-2 px-2 py-1 @banner-table:hidden">
					{flag}
					{face}
					<span title={uma.name} className="min-w-0 flex-1 text-sm leading-tight font-semibold text-gray-100">{name}</span>
					<span className="whitespace-nowrap">{step ?? `${goal} pieces`}</span>
					<span className="w-[4.5rem] text-right whitespace-nowrap text-gray-100 tabular-nums">{day}</span>
				</div>
			)}
		</div>
	)
}

/** Under the first of more than three lines in one place: the rest, and back. */
export const LegendMore = ({ hidden, isOpen, onToggle }: { hidden: number; isOpen: boolean; onToggle: () => void }) => (
	<button
		type="button"
		onClick={onToggle}
		aria-expanded={isOpen}
		className="flex min-h-8 w-full items-center justify-center gap-1.5 border-y border-gray-700 bg-gray-800 px-4 py-1 text-xs font-medium text-gray-400 transition-colors hover:text-gray-100 @banner-table:border-y-0"
	>
		{isOpen ? "Show fewer" : `Show ${hidden} more umas`}
		<ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden="true" />
	</button>
)

/** Over the rows, for somebody with a line to show: the lines on or off, on this device. */
export const LegendLinesSwitch = ({ isShown }: { isShown: boolean }) => (
	<div className="flex justify-end pb-1">
		<label className="inline-flex cursor-pointer items-center gap-1.5 px-1 py-1.5 text-xs text-gray-400 hover:text-gray-200">
			<input
				type="checkbox"
				checked={isShown}
				onChange={(event) => setLegendLinesShown(event.target.checked)}
				className="h-3.5 w-3.5 accent-(--color-brand)"
			/>
			Marked umas
		</label>
	</div>
)
