import { useState } from "react"
import { ChevronDown, NotebookPen } from "lucide-react"
import type { RefObject } from "react"
import { Fold } from "../Fold"
import { FOCUS_SCROLL_MARGIN } from "../../hooks/useFocusScroll"
import { useRememberedOpen } from "../../hooks/useRememberedOpen"
import type { PastCampaign, PlannedCampaign, PlannedProduct } from "../../hooks/useSelectorPlanner"
import type {
	BannerUma,
	BannerSupport,
	BannerStepUp,
	UserStepUpSelection
} from "../../types"
import { formatDate } from "../../utils/dateFormat"
import { formatUsd } from "../../utils/formatCurrency"
import type { CampaignPicture } from "../../utils/campaignArt"
import { paidKind } from "../../utils/paidBanner"
import { Figure } from "../Figure"
import { BannerNoteEditor } from "../carat-calculator/BannerNote"
import { NoteMentions, PlayerNote } from "../notes/PlayerNote"
import PredictedBadge from "../PredictedBadge"
import { CampaignArt } from "./CampaignArt"
import { CaratPacks } from "./CaratPacks"
import { ScoutList } from "./ScoutList"
import { SelectorTicket } from "./SelectorTicket"
import { StampList } from "./StampList"
import { StepUpSelectionStrip } from "./StepUpSelectionStrip"

interface CampaignCardProps {
	campaign: PlannedCampaign | PastCampaign
	/** Its picture (utils/campaignArt); null when it has none. */
	art: CampaignPicture | null
	umaBannerData: BannerUma[]
	supportBannerData: BannerSupport[]
	/** Every step-up in the catalogue; the card filters to its own campaign. */
	stepUpBannerData: BannerStepUp[]
	stepUpSelections: UserStepUpSelection[]
	onQuantityChange: (line: PlannedProduct, quantity: number) => void
	onTargetChange: (
		line: PlannedProduct,
		target: { uma: number | null; support: number | null }
	) => void
	onStepUpSelectionChange: (next: UserStepUpSelection[]) => void
	/** What the player wrote on this campaign; "" for nothing. */
	note: string
	/** Null when the API can't keep notes: the card then offers none. */
	onNoteChange: ((note: string) => void) | null
	/**
	 * Set on the ONE card a `?campaign=` deep link named, and absent on every
	 * other — the page holds a single ref and hands it to whichever card
	 * matches, so no card can claim it twice. See utils/selectorsFocus.
	 */
	focusRef?: RefObject<HTMLElement | null>
	/**
	 * Open regardless of the screen: the list's first campaign, and the one a deep
	 * link names. Every other card starts open only from lg; below that it starts
	 * folded. See the state below.
	 */
	defaultOpen?: boolean
}

/** "9,000 paid carats + 900 free, not counted": the last part only on a folded card, whose lines can't say it. */
function PlannedCarats({ campaign, open }: { campaign: PlannedCampaign | PastCampaign; open: boolean }) {
	const { paidCarats, freeCarats, paidOutCarats } = campaign
	return (
		<>
			<Figure>{paidCarats.toLocaleString()}</Figure> paid carats
			{freeCarats > 0 && <> + <Figure>{freeCarats.toLocaleString()}</Figure> free</>}
			{!open && !campaign.hasEnded && paidOutCarats > 0 &&
				(paidOutCarats === paidCarats ? ", not counted" : `, ${paidOutCarats.toLocaleString()} not counted`)}
		</>
	)
}

/** How wide the open card's picture is (.sel-art): its column's 22rem from lg, the whole card below. */
const OPEN_SIZES = "(min-width: 64rem) 352px, 100vw"

/** One campaign, drawn as the Timeline draws a banner: its picture, dates and what it sells. */
export const CampaignCard = ({
	campaign,
	art,
	umaBannerData,
	supportBannerData,
	stepUpBannerData,
	stepUpSelections,
	onQuantityChange,
	onTargetChange,
	onStepUpSelectionChange,
	note,
	onNoteChange,
	focusRef,
	defaultOpen = false,
}: CampaignCardProps) => {
	const { event, lines, isUndated, hasEnded } = campaign
	// FOLDED BELOW lg (design polish item 24). Stacked into one column, every
	// campaign open ran the page to about 11,000px on a phone. A folded card is
	// its header alone, and opens on tap. The breakpoint is read once, as
	// IncomeForm does: the default is a first-paint question, and a listener
	// would undo the reader's own toggling on every resize. This page only
	// renders behind /app's loading gate, so `window` is always there.
	//
	// What the reader opened or hid is remembered per campaign until a reload,
	// as on the planner (a tester, 2026-11-04: changing pages unhid
	// everything). The card a deep link names is the exception: the link asked
	// for it, so it opens whatever was remembered, and is not remembered itself.
	const [open, setOpen] = useRememberedOpen(
		focusRef ? null : `campaign-${event.id}`,
		() => defaultOpen || (typeof window !== "undefined" && window.matchMedia("(min-width: 64rem)").matches)
	)
	// Not remembered like the card itself: the note reads without it.
	const [editingNote, setEditingNote] = useState(false)
	// An undated campaign stays visible but can't be projected, and an ended one
	// sells nothing any more: its packs and picks are only read. Its selector
	// tickets are the exception, since one can still be unspent (SelectorTicket).
	const locked = isUndated || hasEnded

	// A paid banner belongs to the campaign selling it, so this is a plain filter
	// rather than anything the planner hook has to know about. Only a step-up has
	// picks; the other two are only listed.
	const paidBanners = stepUpBannerData.filter((banner) => banner.anniversary_event === event.id)
	const stepUps = paidBanners.filter((banner) => paidKind(banner) === "step_up")
	const scouts = paidBanners.filter((banner) => paidKind(banner) === "scout")
	const stamps = paidBanners.filter((banner) => paidKind(banner) === "stamp")
	const packs = lines.filter((line) => line.product.product_type === "carat_pack")
	const tickets = lines.filter((line) => line.product.product_type !== "carat_pack")

	// The purchase window, not the whole campaign: an anniversary's Part 1 is a
	// run-up of login rewards that sells nothing, and the paid packs and
	// selectors open with the main part (our game-data expert, 2026-11-04). It starts where
	// the projection credits the purchases, `main_start_date`
	// (predictions._main_part), which is `start_date` for every other campaign.
	const firstDay = event.main_start_date ?? event.start_date
	const dates = isUndated ? "Dates unknown" : `${formatDate(firstDay)} – ${formatDate(event.end_date)}`

	// The picture is large beside what the campaign sells, else a small one in the header.
	const showsBody = open && lines.length > 0

	return (
		<section ref={focusRef} className={`card-panel ${FOCUS_SCROLL_MARGIN}`}>
			<header className="sel-head" data-folded={!open || undefined}>
				{!showsBody && <CampaignArt picture={art} sizes="(min-width: 40rem) 128px, 96px" className="w-24 sm:w-32" />}
				<div className="min-w-0 flex-1 gap-x-6 sm:flex sm:items-center">
					<div className="min-w-0 flex-1">
						<h3 className="card-heading text-lg leading-snug">{event.name}</h3>
						<p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-gray-300">
							{dates}
							{event.is_predicted && <PredictedBadge />}
							{hasEnded && <span className="tag">Ended</span>}
							{!open && note && <NotebookPen role="img" aria-label="Has a note" className="h-4 w-4 text-gray-300" />}
						</p>
					</div>
					{(open || campaign.usd > 0) && (
						<p className="text-sm text-gray-300 [--roll-at:start] max-sm:mt-1 sm:text-right sm:[--roll-at:end]">
							<span className="font-display text-base font-bold tabular-nums text-gray-50"><Figure>{formatUsd(campaign.usd)}</Figure></span>
							<span className="tabular-nums sm:block">
								<span className="sm:hidden"> · </span>
								<PlannedCarats campaign={campaign} open={open} />
							</span>
						</p>
					)}
				</div>
				{/* Opening and hiding happen in one spot, the card's top right (the
				    team, 2026-11-04). On a folded card the button's reach is the whole
				    header (`.sel-head`), so a tap anywhere on it opens the card. */}
				<button
					type="button"
					aria-expanded={open}
					aria-label={`${open ? "Hide" : "Open"} ${event.name}`}
					onClick={() => setOpen(!open)}
					className="btn btn-sm btn-icon self-start"
				>
					<ChevronDown aria-hidden="true" className={`fold-arrow ${open ? "rotate-180" : ""}`} />
				</button>
			</header>

			<Fold isOpen={showsBody} className="sel-body" data-both={(packs.length > 0 && tickets.length > 0) || undefined}>
				<CampaignArt picture={art} sizes={OPEN_SIZES} />
				{packs.length > 0 && (
					<div className="min-w-0">
						<h4 className="card-heading mb-1">Discounted Carat Packs</h4>
						<CaratPacks packs={packs} firstDay={firstDay} locked={locked} hasEnded={hasEnded} onQuantityChange={onQuantityChange} />
					</div>
				)}
				{tickets.length > 0 && (
					<div className="min-w-0">
						<h4 className="card-heading mb-1">Selectors</h4>
						<ul className="sel-tickets">
							{tickets.map((line) => (
								<SelectorTicket
									key={line.product.id}
									line={line}
									umaBannerData={umaBannerData}
									supportBannerData={supportBannerData}
									isUndated={isUndated}
									hasEnded={hasEnded}
									onQuantityChange={onQuantityChange}
									onTargetChange={onTargetChange}
								/>
							))}
						</ul>
					</div>
				)}
			</Fold>
			{open && lines.length === 0 && paidBanners.length === 0 && (
				<p className="border-t border-gray-700 px-3 py-3 text-sm text-gray-400 sm:px-4">No packs or selectors recorded for this campaign yet.</p>
			)}

			{/* A campaign's paid banners stay in view when it is folded: they are the
			    page's rarest content, and a folded header gave no sign of them. */}
			<StepUpSelectionStrip
				stepUps={stepUps}
				selections={stepUpSelections}
				umaBannerData={umaBannerData}
				supportBannerData={supportBannerData}
				disabled={locked}
				onChange={onStepUpSelectionChange}
			/>
			<ScoutList scouts={scouts} />
			<StampList stamps={stamps} />

			<Fold isOpen={open && Boolean(onNoteChange || note || !campaign.hasEnded)}>
				<footer className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-gray-700 px-3 py-2 sm:px-4">
					{onNoteChange && (
						<button type="button" aria-expanded={editingNote} onClick={() => setEditingNote((editing) => !editing)} className="btn btn-sm">
							<NotebookPen aria-hidden="true" />
							{editingNote ? "Done" : note ? "Edit note" : "Add note"}
						</button>
					)}
					{!campaign.hasEnded && (
						<span className="ml-auto text-xs tabular-nums text-gray-400 [--roll-at:end]">
							Running total: <Figure>{campaign.cumulativePaidCarats.toLocaleString()}</Figure> paid
							{campaign.cumulativeFreeCarats > 0 && <> + <Figure>{campaign.cumulativeFreeCarats.toLocaleString()}</Figure> free</>} · <Figure>{formatUsd(campaign.cumulativeUsd)}</Figure>
						</span>
					)}
					{/* A note is the player's own text, so it can be a long word or many
					    short lines: both wrap here, and nothing is cut. An undated campaign
					    can have one too. */}
					{editingNote && onNoteChange ? (
						<BannerNoteEditor standalone note={note} bannerName={event.name} onCommit={onNoteChange} className="w-full pb-1" />
					) : (
						note && (
							<p className="w-full pb-1 text-sm whitespace-pre-line wrap-anywhere text-gray-200">
								<NoteMentions texts={[note]}><PlayerNote text={note} /></NoteMentions>
							</p>
						)
					)}
				</footer>
			</Fold>
		</section>
	)
}
