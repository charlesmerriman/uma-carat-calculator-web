import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { ImagePlus, Images, Pencil, Search, X } from "lucide-react"
import { useEligibleCardCatalogue } from "../../hooks/useEligibleCardCatalogue"
import { useSelectorFilters } from "../../hooks/useSelectorFilters"
import { formatTicketPrice } from "../../utils/formatCurrency"
import type { EligibleCard } from "../../hooks/useEligibleCardCatalogue"
import type {
	AnniversaryEventProduct,
	BannerUma,
	BannerSupport
} from "../../types"
import { FramedUma } from "../FramedUma"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useEncyclopediaHrefs } from "../../hooks/useEncyclopediaHrefs"
import { EncyclopediaIconLink } from "../EncyclopediaLinks"
import { FramedCard } from "../FramedCard"
import { PickerBar, PickerEmpty, PickerFact, PickerFiltersButton, PickerPanel } from "../filters/PickerFilters"

interface SelectorTargetPickerProps {
	product: AnniversaryEventProduct
	umaBannerData: BannerUma[]
	supportBannerData: BannerSupport[]
	targetUma: number | null
	targetSupport: number | null
	disabled: boolean
	/** Null for a ticket nobody claimed at an ended campaign: its cards can be seen, none picked. */
	onChange: ((target: { uma: number | null; support: number | null }) => void) | null
}

/**
 * An image-library picker for selector tickets. It deliberately mirrors the
 * admin's browse-and-search flow. Its catalogue is limited to cards on the
 * calculator's real gacha banners (past and upcoming), then filtered to this
 * ticket's JP cutoff.
 *
 * THE TILE *IS* THE CONTROL. There is no name dropdown beside it any more: a
 * button repeating the card's name cost a whole row of width per ticket for
 * information the art already carries, and on a phone that row was most of the
 * screen. Everything that used to justify the text button now hangs off the
 * tile — the price chip says which ticket it is, the caption says which card,
 * the pencil says it can be changed.
 *
 * The affordance is therefore drawn, never hovered: a dashed frame while empty,
 * a persistent pencil badge once filled. Hover-only cues would leave a touch
 * user with no way to tell a picture from a button.
 */
export const SelectorTargetPicker = ({
	product,
	umaBannerData,
	supportBannerData,
	targetUma,
	targetSupport,
	disabled,
	onChange,
}: SelectorTargetPickerProps) => {
	const [isOpen, setIsOpen] = useState(false)
	const isUma = product.product_type === "uma_selector"
	// The person's favorite umas get the rainbow frame (FramedUma).
	const oshiIds = useOshiIds()

	// The catalogue rules — "(All)" exclusion, inclusive cutoff, newest-first
	// ordering — live in the hook, shared with the step-up selection picker.
	const options = useEligibleCardCatalogue({
		pool: isUma ? "uma" : "support",
		jpCutoffDate: product.jp_cutoff_date,
		umaBannerData,
		supportBannerData,
	})

	const selectedId = isUma ? targetUma : targetSupport
	const selected = options.find((option) => option.value === selectedId) ?? null
	// The pick's page link is all this uses the catalogue for, so it is asked
	// for only once there is a pick (or the picker is open): a 106 KB download
	// the Selectors page otherwise never makes (utils/hoverCards.ts,
	// pageDrawsHoverCards, has the numbers).
	const hrefs = useEncyclopediaHrefs({ load: isOpen || selected !== null })

	const choose = (option: EligibleCard) => {
		onChange?.({
			uma: isUma ? option.value : null,
			support: isUma ? null : option.value,
		})
		setIsOpen(false)
	}

	const clear = () =>
		onChange?.({ uma: null, support: null })

	const canOpen = !disabled && options.length > 0
	const viewOnly = onChange === null

	// The two pools keep their own aspect ratios at a shared height, and the
	// width is on the WRAPPER so the caption can never widen the tile past its
	// art. Fixed, and shrink-0: five tickets in one strip must look exactly like
	// one ticket in one strip — squeezing five cards to fit the row is the thing
	// this layout exists to avoid. They wrap instead.
	const tileWidthClass = isUma ? "w-32" : "w-24"
	const poolNoun = isUma ? "an uma" : "a support card"
	const label = selected
		? `${product.name}: ${selected.label}. Choose a different card.`
		: options.length === 0
			? `${product.name}: no eligible cards`
			: viewOnly
			? `See the cards for ${product.name}`
			: `Choose ${poolNoun} for ${product.name}`

	return (
		<div className={`relative ${tileWidthClass} shrink-0`}>
			<button
				type="button"
				disabled={!canOpen}
				aria-haspopup="dialog"
				aria-expanded={isOpen}
				aria-label={label}
				title={label}
				className="group block w-full disabled:cursor-not-allowed"
				onClick={() => setIsOpen(true)}
			>
				<span
					className={`relative flex h-32 w-full items-center justify-center ${selected?.portrait ? "" : "overflow-hidden"} rounded-md border-2 bg-gray-900/40 transition ${
						selected
							? "border-gray-600"
							: viewOnly
							? "border-gray-600 text-gray-400"
							: "border-dashed border-gray-500 text-gray-500"
					} ${canOpen ? "group-hover:border-brand group-hover:bg-gray-900/70" : ""}`}
				>
					{selected?.portrait ? (
						<FramedUma src={selected.portrait} layers={selected.portrait_layers} oshi={oshiIds.has(selected.value)} className="h-28" />
					) : selected?.frame ? (
						<FramedCard card={selected.frame} className="h-full" />
					) : selected ? (
						<img
							src={selected.image}
							alt=""
							loading="lazy"
							decoding="async"
							className="h-full w-full object-contain"
						/>
					) : viewOnly ? (
						<Images className="h-7 w-7" />
					) : (
						<ImagePlus className="h-7 w-7" />
					)}

					{/* Which ticket this tile belongs to. Overlaid rather than given
					    its own line: the tiles sit in the same order as the checkbox
					    column beside them, so this is a confirmation, not the label. */}
					<span className="pointer-events-none absolute left-0 top-0 z-10 rounded-tl-[4px] rounded-br-md bg-gray-950/85 px-1.5 py-0.5 text-xs font-semibold text-gray-200">
						{formatTicketPrice(product.usd_cost)}
					</span>

					{/* The "this is a button" cue for anyone who cannot hover. Only
					    on a filled tile — an empty one already says so with its
					    dashed frame and its plus. */}
					{selected && canOpen && (
						<span className="pointer-events-none absolute bottom-0 right-0 flex h-5 w-5 items-center justify-center rounded-tl-md bg-gray-950/85 text-gray-300 group-hover:text-brand">
							<Pencil className="h-3 w-3" />
						</span>
					)}
				</span>

				<span
					className={`mt-1 block truncate text-center text-[0.65rem] leading-tight ${
						selected || viewOnly ? "text-gray-300" : "text-gray-500"
					}`}
				>
					{selected?.label ??
						(options.length === 0 ? "No eligible cards" : viewOnly ? "See cards" : `Choose ${poolNoun}`)}
				</span>
			</button>

			{/* The pick's Encyclopedia page, in the art's one free
			    corner, bottom left: the price has the top left, the pencil the
			    bottom right. A sibling of the tile for the same reason as the
			    clear button below. top-[6.25rem] is the h-32 art box less the
			    icon and a 4px inset. */}
			{selected && (
				<EncyclopediaIconLink
					href={isUma ? hrefs.uma(selected.value) : hrefs.card(selected.value)}
					name={selected.label}
					className="absolute left-1 top-[6.25rem]"
				/>
			)}

			{/* A sibling of the tile, not a child — a button inside a button is
			    invalid, and the tile is the button now. */}
			{selected && !disabled && (
				<button
					type="button"
					aria-label={`Clear ${selected.label}`}
					className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-gray-600 bg-gray-800 text-gray-400 transition hover:border-gray-500 hover:text-gray-100"
					onClick={clear}
				>
					<X className="h-3 w-3" />
				</button>
			)}

			{isOpen && (
				<SelectorPickerDialog
					isUma={isUma}
					options={options}
					selectedId={selectedId}
					title={viewOnly ? product.name : `Choose ${isUma ? "an Uma" : "a support card"}`}
					onChoose={viewOnly ? null : choose}
					onClose={() => setIsOpen(false)}
				/>
			)}
		</div>
	)
}

/**
 * The picker itself, there only while it is open: it starts with a clean
 * search and filters each time, and the catalogue its filters read is asked for
 * only then (hooks/useSelectorFilters.ts).
 */
function SelectorPickerDialog({ title, isUma, options, selectedId, onChoose, onClose }: {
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
											<FramedUma src={option.portrait} layers={option.portrait_layers} oshi={oshiIds.has(option.value)} className="w-28" />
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
