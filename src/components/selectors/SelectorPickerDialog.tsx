import { useEffect } from "react"
import { createPortal } from "react-dom"
import { Search, X } from "lucide-react"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useSelectorFilters } from "../../hooks/useSelectorFilters"
import type { EligibleCard } from "../../hooks/useEligibleCardCatalogue"
import { PickerBar, PickerEmpty, PickerFact, PickerFiltersButton, PickerPanel } from "../filters/PickerFilters"
import { FramedCard } from "../FramedCard"
import { FramedUma } from "../FramedUma"

/**
 * A selector ticket's picker, there only while it is open: it starts with a clean
 * search and filters each time, and the catalogue its filters read is asked for
 * only then (hooks/useSelectorFilters.ts).
 */
export function SelectorPickerDialog({ title, isUma, options, selectedId, onChoose, onClose }: {
	title: string
	isUma: boolean
	options: EligibleCard[]
	selectedId: number | null
	/** Null when the cards are only there to be seen. */
	onChoose: ((option: EligibleCard) => void) | null
	onClose: () => void
}) {
	const { search, setSearch, filters, matching, count } = useSelectorFilters(isUma ? "uma" : "support", options)
	// The person's favorite umas get the rainbow frame (FramedUma).
	const oshiIds = useOshiIds()

	useEffect(() => {
		const closeOnEscape = (event: KeyboardEvent) => {
			if (event.key === "Escape") onClose()
		}
		window.addEventListener("keydown", closeOnEscape)
		return () => window.removeEventListener("keydown", closeOnEscape)
	}, [onClose])

	// Grid tile size inside the modal.
	const cardSizeClass = isUma ? "h-28 w-28" : "h-28 w-[5.25rem]"

	return createPortal(
		<div
			className="popup-backdrop fixed inset-0 z-[10000] flex items-center justify-center p-4"
			onMouseDown={(event) => {
				if (event.target === event.currentTarget) onClose()
			}}
		>
			{/* One height whatever the filters leave, so the bar never moves under the finger. */}
			<section
				role="dialog"
				aria-modal="true"
				aria-label={title}
				className="popup flex h-[min(44rem,calc(100vh-2rem))] w-full max-w-4xl flex-col"
			>
				<header className="popup__head flex-wrap gap-3">
					<div className="min-w-0 flex-1">
						<h5 className="popup__title">
							{title}
						</h5>
						<p className="text-xs text-gray-400" aria-live="polite">{count}</p>
					</div>
					{/* On a phone, a row of its own under the title and the button. */}
					<div className="order-last flex w-full items-center gap-2 sm:order-none sm:w-auto">
						<label className="field-search min-w-0 flex-1 sm:w-64 sm:flex-none">
							<Search aria-hidden="true" />
							<input
								autoFocus
								type="search"
								value={search}
								onChange={(event) => setSearch(event.target.value)}
								placeholder={isUma ? "Search umas…" : "Search cards…"}
								className="field"
							/>
						</label>
						<PickerFiltersButton filters={filters} />
					</div>
					<button
						type="button"
						aria-label="Close card picker"
						className="btn btn-icon"
						onClick={onClose}
					>
						<X aria-hidden="true" />
					</button>
				</header>

				<div className="border-b border-gray-700 bg-gray-900/35 px-4 py-2">
					<PickerBar filters={filters} />
				</div>

				<div className="min-h-0 overflow-y-auto p-4">
					<PickerPanel filters={filters} />
					{matching.length === 0 ? (
						<PickerEmpty searching={!filters.filtering} onReset={filters.filtering ? filters.clear : undefined} />
					) : (
						<div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3">
							{matching.map((entry) => {
								const { option } = entry
								const isSelected = option.value === selectedId
								const tile = "group flex min-w-0 flex-col items-center rounded-lg border p-2 text-center"
								const card = (
									<>
										{option.portrait ? (
											<FramedUma src={option.portrait} layers={option.portrait_layers} small={option.portrait_layers_small} oshi={oshiIds.has(option.value)} className="w-28" />
										) : option.frame ? (
											<FramedCard card={option.frame} className={cardSizeClass} />
										) : (
											<img
												src={option.image}
												alt=""
												loading="lazy"
												decoding="async"
												className={`${cardSizeClass} object-contain`}
											/>
										)}
										<span className="mt-2 line-clamp-2 min-h-9 text-xs font-medium leading-tight text-gray-100">
											{option.label}
										</span>
										<PickerFact fact={filters.fact(entry)} />
									</>
								)
								// Nothing to press, so no button and no hover.
								if (!onChoose) {
									return <div key={option.value} className={`${tile} border-gray-600 bg-gray-700/50`}>{card}</div>
								}
								return (
									<button
										key={option.value}
										type="button"
										aria-pressed={isSelected}
										className={`${tile} transition ${
											isSelected
												? "border-brand bg-brand/10"
												: "border-gray-600 bg-gray-700/50 hover:border-gray-500 hover:bg-gray-700"
										}`}
										onClick={() => onChoose(option)}
									>
										{card}
									</button>
								)
							})}
						</div>
					)}
				</div>
			</section>
		</div>,
		document.body
	)
}
