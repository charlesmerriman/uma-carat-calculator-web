/**
 * Which monthly shops the player buys every hint book from: a button saying how
 * many, and one switch per shop in a small window over the page. A window
 * because the panel's height is the income tiles' beside it, with room left for
 * one line (EstimatePanel).
 */

import { useId, useState } from "react"
import {
	flip,
	FloatingFocusManager,
	FloatingPortal,
	offset,
	shift,
	useClick,
	useDismiss,
	useFloating,
	useInteractions,
	useRole,
} from "@floating-ui/react"
import { ChevronDown } from "lucide-react"
import type { UserStats } from "../../types"
import { HINT_BOOK_SHOPS, clearsShop } from "../../utils/hintBooks"
import { autoUpdateClearOfAds, popupEdges } from "../pvp/hoverPopup"
import { ToggleSwitch } from "../ToggleSwitch"

export function HintBookShops({ stats, onChange }: { stats: UserStats; onChange: (change: Partial<UserStats>) => void }) {
	const [open, setOpen] = useState(false)
	const heading = useId()
	// Elements as state, not refs, so render never reads a ref (react-hooks/refs).
	const [button, setButton] = useState<HTMLButtonElement | null>(null)
	const [panel, setPanel] = useState<HTMLDivElement | null>(null)
	const { floatingStyles, context } = useFloating({
		elements: { reference: button, floating: panel },
		open,
		onOpenChange: setOpen,
		placement: "bottom-end",
		whileElementsMounted: autoUpdateClearOfAds,
		middleware: [offset(6), flip(() => ({ padding: popupEdges() })), shift(() => ({ padding: popupEdges() }))],
	})
	const { getReferenceProps, getFloatingProps } = useInteractions([
		useClick(context),
		useDismiss(context),
		useRole(context, { role: "dialog" }),
	])
	const cleared = HINT_BOOK_SHOPS.filter((shop) => clearsShop(stats, shop)).length

	return (
		<>
			<span className="text-xs text-gray-300" title="The monthly shops you buy every hint book from">Shops cleared</span>
			<button
				ref={setButton}
				type="button"
				aria-label={`Shops cleared: ${cleared} of ${HINT_BOOK_SHOPS.length}`}
				className="flex shrink-0 items-center gap-1 rounded-md border border-gray-600 bg-gray-700 py-1 pl-2 pr-1 text-xs tabular-nums text-gray-100 outline-none hover:border-gray-500 focus-visible:border-gray-400"
				{...getReferenceProps()}
			>
				{cleared} of {HINT_BOOK_SHOPS.length}
				<ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
			</button>
			{open && (
				<FloatingPortal>
					<FloatingFocusManager context={context} modal={false} initialFocus={-1}>
						<div
							ref={setPanel}
							style={floatingStyles}
							aria-labelledby={heading}
							className="z-50 rounded-lg border border-gray-600 bg-gray-800 p-3 text-sm text-gray-200 shadow-xl"
							{...getFloatingProps()}
						>
							<p id={heading} className="mb-1 text-xs font-semibold text-gray-300">Shops cleared</p>
							{HINT_BOOK_SHOPS.map((shop) => (
								<label key={shop.stat} className="flex cursor-pointer items-center justify-between gap-6 py-1.5">
									{shop.label}
									<ToggleSwitch
										ariaLabel={shop.label}
										checked={clearsShop(stats, shop)}
										onChange={(checked) => onChange({ [shop.stat]: checked })}
									/>
								</label>
							))}
						</div>
					</FloatingFocusManager>
				</FloatingPortal>
			)}
		</>
	)
}
