import { useMemo, useState } from "react"
import { ChevronRight } from "lucide-react"
import { StepUpSelectionPicker } from "./StepUpSelectionPicker"
import { useEligibleCardCatalogue } from "../../hooks/useEligibleCardCatalogue"
import {
	SELECTION_SLOTS,
	cardIdOf,
	effectiveSelections,
	findStepFiveCards,
	hasCustomSelection,
	poolFor,
	replaceSelectionsFor,
	selectionsForStepUp,
	slotView,
	stepFivePicks,
} from "../../utils/stepUpSelection"
import type {
	BannerStepUp,
	BannerSupport,
	BannerUma,
	UserStepUpSelection,
} from "../../types"
import { FramedUma } from "../FramedUma"
import { useOshiIds } from "../../hooks/useOshiIds"
import { FramedCard } from "../FramedCard"
import { SsrGlow } from "../SsrGlow"

interface StepUpSelectionStripProps {
	/** This campaign's step-ups, already filtered by the caller. */
	stepUps: BannerStepUp[]
	/** Every selection the account holds; rows filter to their own banner. */
	selections: UserStepUpSelection[]
	umaBannerData: BannerUma[]
	supportBannerData: BannerSupport[]
	disabled: boolean
	onChange: (next: UserStepUpSelection[]) => void
}

interface StepUpTenProps {
	stepUp: BannerStepUp
	stored: UserStepUpSelection[]
	umaBannerData: BannerUma[]
	supportBannerData: BannerSupport[]
	disabled: boolean
	/** How wide each pick is drawn. */
	sizes: string
	onOpen: () => void
}

/** How wide a pick gets (.sel-ten__row): five to a line on a phone, ten from sm (utils/smallArt). */
const PICK_SIZES = "(min-width: 40rem) 10vw, calc(20vw - 1.25rem)"
/** And beside a second step-up, which shares the line from 72rem (.sel-tens). */
const PICK_SIZES_OF_TWO = `(min-width: 72rem) 5vw, ${PICK_SIZES}`

/**
 * One step-up with all ten of its cards in view. The whole box opens the picker.
 *
 * Its own component rather than inline JSX because it needs the eligible-card
 * catalogue to resolve the default selection, and a hook cannot be called inside
 * the parent's `.map`.
 */
const StepUpTen = ({
	stepUp,
	stored,
	umaBannerData,
	supportBannerData,
	disabled,
	sizes,
	onOpen,
}: StepUpTenProps) => {
	const pool = poolFor(stepUp)
	const catalogue = useEligibleCardCatalogue({
		pool,
		jpCutoffDate: stepUp.jp_cutoff_date,
		umaBannerData,
		supportBannerData,
	})
	const cardsById = useMemo(() => new Map(catalogue.map((card) => [card.value, card])), [catalogue])
	// The person's favorite umas get the rainbow frame (FramedUma).
	const oshiIds = useOshiIds()

	// Read through the same seam the picker uses, so this can never disagree
	// with what opening it shows.
	const selections = effectiveSelections(stored, stepUp, catalogue)
	// The step 5 picks: one for most people, one per climb for a player who chose
	// different ones. Each then carries its climb's number, on its face and by its name.
	const fives = stepFivePicks(selections, stepUp)
	const numbered = fives.length > 1
	// Named from every banner, not the eligible cards: a pick a later cutoff put out
	// of reach is still the one step 5 is set to.
	const names = findStepFiveCards(selections, stepUp, umaBannerData, supportBannerData).map(
		(card) => (numbered ? `${card.climbs.join(" and ")}. ${card.name}` : card.name)
	)

	return (
		<button type="button" disabled={disabled} aria-haspopup="dialog" className="sel-ten" onClick={onOpen}>
			<span className="flex items-center gap-2">
				<span className="min-w-0 flex-1 text-sm font-semibold text-gray-100">{stepUp.name}</span>
				<span className="shrink-0 text-xs tabular-nums text-gray-400">
					{selections.length}/{SELECTION_SLOTS}
					{!hasCustomSelection(stored) && " default"}
				</span>
				{!disabled && <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />}
			</span>

			<span className="sel-ten__row">
				{slotView(selections).map((pick, index) => {
					const card = pick ? cardsById.get(cardIdOf(pick) ?? -1) : undefined
					const climbs = fives.find((five) => five.pick === pick)?.climbs
					return (
						<span key={index} data-pool={pool} className="relative min-w-0">
							{climbs && card && <SsrGlow uma={pool === "uma"} />}
							{card?.portrait ? (
								<FramedUma src={card.portrait} layers={card.portrait_layers} small={card.portrait_layers_small} sizes={sizes} oshi={oshiIds.has(card.value)} className="w-full" />
							) : card?.frame ? (
								<FramedCard card={card.frame} className="w-full" />
							) : card ? (
								<img src={card.image} alt="" loading="lazy" decoding="async" className="w-full object-contain" />
							) : (
								// Empty, or a pick the cutoff no longer covers: flagged, never dropped.
								<span className={`sel-ten__empty ${pick ? "text-staging" : ""}`}>{pick && "stale"}</span>
							)}
							{climbs && numbered && <span className="sel-ten__round">{climbs.join(", ")}</span>}
						</span>
					)
				})}
			</span>

			<span className="mt-auto text-xs text-gray-300">
				{names.length > 0
					? `Guaranteed: ${names.join(", ")}`
					: selections.length > 0
						? "No step 5 pick chosen"
						: "No eligible cards yet"}
			</span>
		</button>
	)
}

/**
 * The campaign card's step-up band: one box per Select Step-Up the campaign
 * sells, each opening the ten-slot picker.
 *
 * It lives on the campaign card because a BannerStepUp already carries an
 * anniversary_event FK, so its step-ups belong next to its packs and its
 * selector tickets.
 *
 * Renders nothing when a campaign sells no step-ups, so the vast majority of
 * campaign cards are untouched by it.
 */
export const StepUpSelectionStrip = ({
	stepUps,
	selections,
	umaBannerData,
	supportBannerData,
	disabled,
	onChange,
}: StepUpSelectionStripProps) => {
	const [openStepUpId, setOpenStepUpId] = useState<number | null>(null)

	if (stepUps.length === 0) return null

	const openStepUp = stepUps.find((stepUp) => stepUp.id === openStepUpId) ?? null

	return (
		<div className="border-t border-gray-700 px-3 py-3 sm:px-4">
			<h4 className="card-heading mb-2">★3/SSR Select Step-Up Banners</h4>
			{/* Side by side only when there are two: a half-anniversary sells one, and
			    its box stops at the width ten faces look right at. */}
			<ul className="sel-tens" data-count={stepUps.length}>
				{stepUps.map((stepUp) => (
					<li key={stepUp.id} className="min-w-0">
						<StepUpTen
							sizes={stepUps.length === 2 ? PICK_SIZES_OF_TWO : PICK_SIZES}
							stepUp={stepUp}
							stored={selectionsForStepUp(selections, stepUp.id)}
							umaBannerData={umaBannerData}
							supportBannerData={supportBannerData}
							disabled={disabled}
							onOpen={() => setOpenStepUpId(stepUp.id)}
						/>
					</li>
				))}
			</ul>

			{openStepUp && (
				<StepUpSelectionPicker
					stepUp={openStepUp}
					selections={selectionsForStepUp(selections, openStepUp.id)}
					umaBannerData={umaBannerData}
					supportBannerData={supportBannerData}
					onClose={() => setOpenStepUpId(null)}
					onChange={(next) =>
						onChange(replaceSelectionsFor(selections, openStepUp.id, next))
					}
				/>
			)}
		</div>
	)
}
