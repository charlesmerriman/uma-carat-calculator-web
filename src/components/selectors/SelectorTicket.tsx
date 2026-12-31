import { useId, useState } from "react"
import { Check, ImagePlus, Images, Pencil, X } from "lucide-react"
import { useEligibleCardCatalogue } from "../../hooks/useEligibleCardCatalogue"
import { useEncyclopediaHrefs } from "../../hooks/useEncyclopediaHrefs"
import { useOshiIds } from "../../hooks/useOshiIds"
import type { PlannedProduct } from "../../hooks/useSelectorPlanner"
import type { BannerSupport, BannerUma } from "../../types"
import { BannerTypeIcon } from "../carat-calculator/BannerTypeBadge"
import { EncyclopediaIconLink } from "../EncyclopediaLinks"
import { FramedCard } from "../FramedCard"
import { FramedUma } from "../FramedUma"
import { SelectorPickerDialog } from "./SelectorPickerDialog"

interface SelectorTicketProps {
	line: PlannedProduct
	umaBannerData: BannerUma[]
	supportBannerData: BannerSupport[]
	isUndated: boolean
	hasEnded: boolean
	onQuantityChange: (line: PlannedProduct, quantity: number) => void
	onTargetChange: (line: PlannedProduct, target: { uma: number | null; support: number | null }) => void
}

/**
 * One selector ticket: its checkbox and name, the card it takes, and that
 * card's name. The card's box is there whether the ticket is ticked or not, so
 * ticking one moves nothing.
 *
 * THE BOX IS THE CONTROL, and it is drawn as one, never on hover alone: off, it
 * ticks the ticket; ticked, a dashed frame and a plus; picked, the card with a
 * pencil. A touch reader couldn't otherwise tell a picture from a button.
 *
 * At an ended campaign the ticks are settled but a claimed ticket's card can
 * still be changed: the ticket outlives its campaign, and the planner counts it
 * whatever the date (useBannerResources banks it up front). One nobody claimed
 * only shows which cards it could take.
 */
export const SelectorTicket = ({
	line,
	umaBannerData,
	supportBannerData,
	isUndated,
	hasEnded,
	onQuantityChange,
	onTargetChange,
}: SelectorTicketProps) => {
	const { product, purchase } = line
	const [isOpen, setIsOpen] = useState(false)
	const checkboxId = useId()
	// The person's favorite umas get the rainbow frame (FramedUma).
	const oshiIds = useOshiIds()
	const isUma = product.product_type === "uma_selector"

	// The catalogue rules ("(All)" exclusion, inclusive cutoff, newest-first
	// ordering) live in the hook, shared with the step-up selection picker.
	const options = useEligibleCardCatalogue({
		pool: isUma ? "uma" : "support",
		jpCutoffDate: product.jp_cutoff_date,
		umaBannerData,
		supportBannerData,
	})

	const isClaimed = line.quantity > 0
	const pickedId = (isUma ? purchase?.target_uma : purchase?.target_support) ?? null
	const picked = isClaimed ? options.find((option) => option.value === pickedId) ?? null : null
	const viewOnly = hasEnded && !isClaimed
	const canOpen = !isUndated && options.length > 0
	// The pick's page link is all this uses the catalogue for, so it is asked
	// for only once there is a pick (or the picker is open): a 106 KB download
	// the Selectors page otherwise never makes (utils/hoverCards.ts,
	// pageDrawsHoverCards, has the numbers).
	const hrefs = useEncyclopediaHrefs({ load: isOpen || picked !== null })

	const noun = isUma ? "an uma" : "a support card"
	const label = picked
		? `${product.name}: ${picked.label}. Choose a different card.`
		: options.length === 0
			? `${product.name}: no eligible cards`
			: viewOnly
				? `See the cards for ${product.name}`
				: `Choose ${noun} for ${product.name}`
	const caption =
		picked?.label ??
		(options.length === 0 ? "No eligible cards" : viewOnly ? "See cards" : isClaimed ? `Choose ${noun}` : "")
	// "$21 SSR": the heading above already says they are selectors.
	const name = <span title={product.name}>{product.name.replace(/ Selector$/, "")}</span>

	return (
		<li className="sel-ticket" data-pool={isUma ? "uma" : "support"}>
			{hasEnded ? (
				<span className="sel-ticket__name">
					{isClaimed && <Check role="img" aria-label="Planned" className="h-4 w-4 shrink-0 text-brand" />}
					{name}
				</span>
			) : (
				<label className="sel-ticket__name" data-locked={isUndated || undefined}>
					<input
						id={checkboxId}
						type="checkbox"
						checked={isClaimed}
						disabled={isUndated}
						aria-label={`Claim ${product.name}`}
						className="h-4 w-4 shrink-0 accent-[var(--color-brand)]"
						onChange={(event) => onQuantityChange(line, event.target.checked ? 1 : 0)}
					/>
					{name}
				</label>
			)}

			<div className="relative">
				{isClaimed || viewOnly ? (
					<button
						type="button"
						disabled={!canOpen}
						aria-haspopup="dialog"
						aria-expanded={isOpen}
						aria-label={label}
						title={label}
						className="sel-ticket__art"
						data-state={picked ? "picked" : viewOnly ? "view" : "empty"}
						onClick={() => setIsOpen(true)}
					>
						{picked?.portrait ? (
							<FramedUma src={picked.portrait} layers={picked.portrait_layers} small={picked.portrait_layers_small} sizes={128} oshi={oshiIds.has(picked.value)} className="h-full" />
						) : picked?.frame ? (
							<FramedCard card={picked.frame} className="h-full" />
						) : picked ? (
							<img src={picked.image} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain" />
						) : viewOnly ? (
							<Images aria-hidden="true" className="h-7 w-7" />
						) : (
							<ImagePlus aria-hidden="true" className="h-7 w-7" />
						)}
						{picked && canOpen && (
							<span className="sel-ticket__pencil">
								<Pencil aria-hidden="true" className="h-3 w-3" />
							</span>
						)}
					</button>
				) : (
					// Off: the whole box is the checkbox's own label, so it ticks it.
					// Nothing more for a screen reader or the keyboard, which have the
					// checkbox.
					<label htmlFor={checkboxId} aria-hidden="true" className="sel-ticket__art" data-state="off" data-locked={isUndated || undefined}>
						<BannerTypeIcon type={isUma ? "Uma" : "Support"} className="h-8 w-8" />
					</label>
				)}
				{/* Siblings of the box, not children: a button or a link inside a
				    button is invalid. */}
				{picked && (
					<EncyclopediaIconLink
						href={isUma ? hrefs.uma(picked.value) : hrefs.card(picked.value)}
						name={picked.label}
						className="absolute bottom-1 left-1"
					/>
				)}
				{picked && !isUndated && (
					<button
						type="button"
						aria-label={`Clear ${picked.label}`}
						className="sel-ticket__clear"
						onClick={() => onTargetChange(line, { uma: null, support: null })}
					>
						<X aria-hidden="true" className="h-3 w-3" />
					</button>
				)}
			</div>

			<span className="sel-ticket__caption">
				{caption}
				{!hasEnded && line.isPaidOut && <span className="block font-normal text-gray-400">Carats not counted</span>}
			</span>

			{isOpen && (
				<SelectorPickerDialog
					isUma={isUma}
					options={options}
					selectedId={pickedId}
					title={viewOnly ? product.name : `Choose ${isUma ? "an Uma" : "a Support Card"}`}
					onChoose={
						viewOnly
							? null
							: (option) => {
									onTargetChange(line, { uma: isUma ? option.value : null, support: isUma ? null : option.value })
									setIsOpen(false)
								}
					}
					onClose={() => setIsOpen(false)}
				/>
			)}
		</li>
	)
}
