import { useEffect, useRef } from "react"
import { createPortal } from "react-dom"
import { Search, Star, X } from "lucide-react"
import { useEligibleCardCatalogue } from "../../hooks/useEligibleCardCatalogue"
import { useSelectorFilters } from "../../hooks/useSelectorFilters"
import type { PickerEntry } from "../../utils/pickerFilters"
import { formatDate } from "../../utils/dateFormat"
import {
	SELECTION_SLOTS,
	cardIdOf,
	clearSlot,
	effectiveSelections,
	hasCustomSelection,
	pickClimbs,
	pickForClimb,
	poolFor,
	selectedCardIds,
	setTarget,
	slotView,
	toggleCard,
} from "../../utils/stepUpSelection"
import type { EligibleCard } from "../../hooks/useEligibleCardCatalogue"
import type {
	BannerStepUp,
	BannerSupport,
	BannerUma,
	UserStepUpSelection,
} from "../../types"
import { FramedUma } from "../FramedUma"
import { useOshiIds } from "../../hooks/useOshiIds"
import { useLandPick } from "../../motion/useLandPick"
import { useEncyclopediaHrefs } from "../../hooks/useEncyclopediaHrefs"
import { Link } from "react-router-dom"
import { FramedCard } from "../FramedCard"
import { PickerBar, PickerEmpty, PickerFact, PickerFiltersButton, PickerPanel } from "../filters/PickerFilters"
import { growWindow } from "../../utils/growFrom"

interface StepUpSelectionPickerProps {
	stepUp: BannerStepUp
	/**
	 * This step-up's STORED selections only — the caller splices them back.
	 * Empty means untouched, which renders the default; see `effectiveSelections`.
	 */
	selections: UserStepUpSelection[]
	umaBannerData: BannerUma[]
	supportBannerData: BannerSupport[]
	onClose: () => void
	onChange: (next: UserStepUpSelection[]) => void
}

/**
 * The ten-slot card picker for a Select Step-Up banner.
 *
 * Lays the source sheet's block out as a dialog: the ten Selection columns
 * across the top, the eligible candidate pool as a searchable grid beneath.
 * A dialog rather than an inline grid because the campaign card is already a
 * dense three-column layout and the 3rd Anniversary cutoff admits hundreds of
 * candidates.
 *
 * It records intent and nothing more — see utils/stepUpSelection.ts.
 */
export const StepUpSelectionPicker = ({
	stepUp,
	selections: storedSelections,
	umaBannerData,
	supportBannerData,
	onClose,
	onChange,
}: StepUpSelectionPickerProps) => {
	const isUma = poolFor(stepUp) === "uma"
	// The person's favorite umas get the rainbow frame (FramedUma).
	const oshiIds = useOshiIds()
	const hrefs = useEncyclopediaHrefs()
	// The window stays open, so what flies to a slot flies in it.
	const host = useRef<HTMLDivElement>(null)
	const lift = useLandPick()

	const options = useEligibleCardCatalogue({
		pool: poolFor(stepUp),
		jpCutoffDate: stepUp.jp_cutoff_date,
		umaBannerData,
		supportBannerData,
	})

	// The candidate grid alone. The slots, the stale picks and the default ten
	// below read `options`, the full list in its own order.
	const { search, setSearch, filters, matching, count } = useSelectorFilters(poolFor(stepUp), options)

	// What the user is actually looking at: their own picks, or the ten newest
	// eligible cards if they have not touched this step-up yet. Every edit below
	// is applied to THIS array, so the first one materialises the default and
	// their choice stops tracking new releases from that point on.
	const isDefault = !hasCustomSelection(storedSelections)
	const selections = effectiveSelections(storedSelections, stepUp, options)

	useEffect(() => {
		const closeOnEscape = (event: KeyboardEvent) => {
			if (event.key === "Escape") onClose()
		}
		window.addEventListener("keydown", closeOnEscape)
		return () => window.removeEventListener("keydown", closeOnEscape)
	}, [onClose])

	const slots = slotView(selections)
	const chosenIds = selectedCardIds(selections)
	const isFull = selections.length >= SELECTION_SLOTS
	// The rounds this step-up is sold for, each with a step 5 pick of its own.
	// Sold once, there is one marker and it is the star; sold more than once,
	// a slot has one numbered marker per round.
	const rounds = pickClimbs(stepUp)
	const severalRounds = rounds.length > 1

	// Cards resolved by id so a slot can show its art. The catalogue is already
	// filtered to the cutoff, so anything missing here is a STALE pick — one an
	// admin's cutoff correction has since put out of reach. Flagged rather than
	// dropped: silently deleting someone's choice because shared reference data
	// moved is worse than showing them it needs revisiting.
	const cardsById = new Map(options.map((option) => [option.value, option]))
	const staleCount = selections.filter(
		(selection) => !cardsById.has(cardIdOf(selection) ?? -1)
	).length

	const cardSizeClass = isUma ? "h-24 w-24" : "h-24 w-[4.5rem]"
	const slotSizeClass = isUma ? "h-16 w-16" : "h-16 w-12"

	const renderSlot = (selection: UserStepUpSelection | null, index: number) => {
		const slotNumber = index + 1
		const card = selection ? cardsById.get(cardIdOf(selection) ?? -1) : undefined
		const slotRounds = selection ? rounds.filter((round) => pickForClimb(selections, round) === selection) : []
		const isTargetSlot = slotRounds.length > 0
		// A chosen slot's art opens the card's Encyclopedia page (early access).
		// The candidates below stay pick-only: there a click chooses.
		const page = card ? (isUma ? hrefs.uma(card.value) : hrefs.card(card.value)) : null
		const art = card?.portrait ? (
			<FramedUma src={card.portrait} layers={card.portrait_layers} small={card.portrait_layers_small} sizes={64} alt={card.label} oshi={oshiIds.has(card.value)} className="h-full" />
		) : card?.frame ? (
			<FramedCard card={card.frame} alt={card.label} className="h-full" />
		) : card ? (
			<img
				src={card.image}
				alt={card.label}
				loading="lazy"
				decoding="async"
				className="h-full w-full object-contain"
			/>
		) : null

		return (
			<div key={slotNumber} className={`flex min-w-0 flex-col items-center ${card?.portrait ? "gap-3" : "gap-1"}`}>
				<span className="flex items-center gap-0.5 text-[0.65rem] font-semibold uppercase tracking-wide text-gray-500">
					{slotNumber}
					{isTargetSlot && !severalRounds && <Star className="h-3 w-3 fill-brand text-brand" />}
				</span>
				<div
					data-slot-card={card?.value}
					// A framed uma or card draws its own corners, and clipping would
					// cut the card's type icon in its corner.
					className={`flex ${slotSizeClass} items-center justify-center ${card?.portrait || card?.frame ? "" : "overflow-hidden"} rounded border ${
						isTargetSlot
							? "border-brand bg-brand/10"
							: "border-gray-600 bg-gray-900/50"
					}`}
				>
					{art && page ? (
						<Link to={page} title="Open in the Encyclopedia" className="flex h-full w-full items-center justify-center transition hover:brightness-110">
							{art}
						</Link>
					) : art ? (
						art
					) : selection ? (
						// Chosen, but no longer in the eligible catalogue.
						<span className="px-1 text-center text-[0.6rem] leading-tight text-staging">
							stale
						</span>
					) : (
						<span className="text-xs text-gray-600">–</span>
					)}
				</div>
				{selection ? (
					// Three buttons to a line, so a third round's marker sends the X
					// under them instead of widening all ten slots.
					<div className="flex max-w-19 flex-wrap justify-center gap-0.5">
						{rounds.map((round) => {
							const isMarked = slotRounds.includes(round)
							return (
								<button
									key={round}
									type="button"
									aria-label={`Guarantee slot ${slotNumber} at step 5${severalRounds ? `, round ${round}` : ""}`}
									aria-pressed={isMarked}
									title={`Guarantee this one at step 5${severalRounds ? `, round ${round}` : ""}`}
									className={`flex h-6 w-6 items-center justify-center rounded-md border text-xs transition ${
										isMarked
											? "border-brand bg-brand/20 text-brand"
											: "border-gray-600 text-gray-400 hover:border-gray-500 hover:text-gray-200"
									} ${severalRounds ? "font-bold tabular-nums" : ""}`}
									onClick={() => onChange(setTarget(selections, slotNumber, round))}
								>
									{severalRounds ? round : <Star className={`h-3 w-3 ${isMarked ? "fill-brand" : ""}`} />}
								</button>
							)
						})}
						<button
							type="button"
							aria-label={`Clear slot ${slotNumber}`}
							className="flex h-6 w-6 items-center justify-center rounded-md border border-gray-600 text-gray-400 transition hover:border-gray-500 hover:text-gray-200"
							onClick={() => onChange(clearSlot(selections, slotNumber))}
						>
							<X className="h-3 w-3" />
						</button>
					</div>
				) : (
					<div className="h-6" />
				)}
			</div>
		)
	}

	const renderCandidate = (entry: PickerEntry & { option: EligibleCard }) => {
		const { option } = entry
		const isChosen = chosenIds.has(option.value)
		// No slot left for it: its picture goes gray and its name stays readable.
		const isOff = !isChosen && isFull
		const grayed = isOff ? "grayscale" : ""
		return (
			<button
				key={option.value}
				type="button"
				aria-pressed={isChosen}
				disabled={isOff}
				// The default fills all ten slots, so "full" is now the state a
				// first-time user meets — the tile being inert needs a reason.
				title={
					isOff
						? `All ${SELECTION_SLOTS} slots are taken. Clear one to pick ${option.label}`
						: undefined
				}
				className={`press group flex min-w-0 flex-col items-center rounded-lg border p-2 text-center transition ${
					isChosen
						? "border-brand bg-brand/10"
						: isOff
						? "cursor-not-allowed border-gray-700 bg-gray-800"
						: "border-gray-600 bg-gray-700/50 hover:border-gray-500 hover:bg-gray-700"
				}`}
				onClick={(event) => {
					lift(event.currentTarget, () => host.current?.querySelector<HTMLElement>(`[data-slot-card="${option.value}"]`) ?? null, () => host.current)
					onChange(toggleCard(selections, stepUp, option.value))
				}}
			>
				{option.portrait ? (
					<FramedUma src={option.portrait} layers={option.portrait_layers} small={option.portrait_layers_small} oshi={oshiIds.has(option.value)} className={`w-24 ${grayed}`} />
				) : option.frame ? (
					<FramedCard card={option.frame} className={`${cardSizeClass} ${grayed}`} />
				) : (
					<img
						src={option.image}
						alt=""
						loading="lazy"
						decoding="async"
						className={`${cardSizeClass} object-contain ${grayed}`}
					/>
				)}
				<span className="mt-2 line-clamp-2 min-h-9 text-xs font-medium leading-tight text-gray-100">
					{option.label}
				</span>
				<PickerFact fact={filters.fact(entry)} />
			</button>
		)
	}

	return createPortal(
		<div
			ref={host}
			className="popup-backdrop fixed inset-0 z-[10000] flex items-center justify-center p-4"
			onMouseDown={(event) => {
				if (event.target === event.currentTarget) onClose()
			}}
		>
			{/* One height whatever the filters leave, so the bar never moves under the finger. */}
			<section
				ref={growWindow}
				role="dialog"
				aria-modal="true"
				aria-label={`Choose cards for ${stepUp.name}`}
				className="popup flex h-[min(48rem,calc(100vh-2rem))] w-full max-w-5xl flex-col"
			>
				<header className="popup__head flex-wrap gap-3">
					<div className="min-w-0 flex-1">
						<h5 className="popup__title truncate">
							{stepUp.name}
						</h5>
						<p className="text-xs text-gray-400" aria-live="polite">
							{selections.length}/{SELECTION_SLOTS}{" "}
							{isDefault ? "(default)" : "chosen"} · {count}
							{stepUp.jp_cutoff_date &&
								` · JP cutoff ${formatDate(stepUp.jp_cutoff_date)}`}
						</p>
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

				{/* On a phone the slots alone fill the window, so there they scroll
				    away with the list and the filter bar stays under the header. */}
				<div className="flex min-h-0 flex-col overflow-y-auto sm:overflow-visible">
					{/* The sheet's Selection 1..10 columns. */}
					<div className="border-b border-gray-700 bg-gray-900/35 px-4 py-3">
						<div className="flex flex-wrap justify-center gap-2 sm:justify-start">
							{slots.map(renderSlot)}
						</div>
						{severalRounds && (
							// What the numbers under the slots are, by showing what they hold.
							<ul aria-label="Step 5 picks" className="mt-2 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-gray-300">
								{rounds.map((round) => {
									const pick = pickForClimb(selections, round)
									const label = pick && cardsById.get(cardIdOf(pick) ?? -1)?.label
									return (
										<li key={round}>
											Step 5, round {round}: <span className="font-semibold text-gray-100">{label ?? "–"}</span>
										</li>
									)
								})}
							</ul>
						)}
						<p className="mt-2 text-xs text-gray-500">
							Steps 3 and 4 guarantee a random one of these.
							{!severalRounds && (
								<>
									{" "}The <Star className="inline h-3 w-3 fill-brand text-brand" /> marks the
									one you'd take at step 5.
								</>
							)}
						</p>
						{isDefault && (
							<p className="mt-1 text-xs text-gray-500">
								Starting with the {selections.length} most recently available{" "}
								{isUma ? "umas" : "support cards"}. Change anything here and it
								becomes your own selection.
							</p>
						)}
						{staleCount > 0 && (
							<p className="mt-1 text-xs text-staging">
								{staleCount} pick{staleCount === 1 ? "" : "s"} no longer eligible
								under this campaign's cutoff. Clear and re-pick{" "}
								{staleCount === 1 ? "it" : "them"}.
							</p>
						)}
					</div>

					{options.length > 0 && (
						<div className="sticky top-0 z-10 border-b border-gray-700 bg-gray-800 px-4 py-2 sm:static">
							<PickerBar filters={filters} />
						</div>
					)}

					<div className="p-4 max-sm:[&>.pick-panel]:scroll-mt-32 sm:min-h-0 sm:overflow-y-auto">
						<PickerPanel filters={filters} />
						{options.length === 0 ? (
							<p className="py-12 text-center text-sm text-gray-400">
								No cards are eligible under this campaign's JP cutoff yet.
							</p>
						) : matching.length === 0 ? (
							<PickerEmpty searching={!filters.filtering} onReset={filters.filtering ? filters.clear : undefined} />
						) : (
							<div className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-3">
								{matching.map(renderCandidate)}
							</div>
						)}
					</div>
				</div>
			</section>
		</div>,
		document.body
	)
}
