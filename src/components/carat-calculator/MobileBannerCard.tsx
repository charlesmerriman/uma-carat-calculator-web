import type { ReactNode } from "react"
import { Link } from "react-router-dom"
import { Trash2 } from "lucide-react"
import { BannerTypeIcon, rowLabel } from "./BannerTypeBadge"
import type { PaidKind, PaidPool } from "../../utils/paidBanner"
import type { BannerRowType } from "../../utils/bannerHelpers"
import { ReservedColumnIcons, RESERVED_COLUMN_TITLE } from "./ReservedColumnIcons"
import { ExtraCardsBadge } from "./ExtraCardsBadge"
import { FramedUma } from "../FramedUma"
import { useOshiIds } from "../../hooks/useOshiIds"
import type { PortraitLayers } from "../../types/portraitLayers"
import { FramedCard } from "../FramedCard"
import { cardFrameArt } from "../../utils/cardFrame"

/** An uma or a support card in the card's thumbnail strip. */
type ThumbnailCard = {
	id: number
	name: string
	image: string
	portrait?: string | null
	portrait_layers?: PortraitLayers | null
	portrait_layers_small?: PortraitLayers | null
	/** A support card's FramedCard inputs (utils/cardFrame.ts). */
	image_borderless?: string | null
	card_type?: string | null
	rarity?: number | null
}

interface MobileBannerCardProps {
	bannerType: BannerRowType
	images: ThumbnailCard[]
	/**
	 * Replaces the thumbnail strip entirely. A step-up row has no featured cards
	 * to thumbnail — the player picks their own from the back catalogue — so it
	 * supplies its own chip instead of an empty tile rail.
	 */
	imagesSlot?: ReactNode
	/**
	 * Where the thumbnail strip links to — this row's banner on the Timeline, or
	 * null on a row with no banner selected yet. Passed as a href rather than the
	 * caller wrapping `imagesSlot` itself, so the link wraps the strip on every
	 * row kind: the ordinary rows render their thumbnails HERE, from `images`,
	 * and never go through the slot.
	 */
	imagesHref?: string | null
	/**
	 * The strip holds two or three pictures (a banner's featured cards, or a
	 * step-up's pick per climb). Beside them the banner's name read "4th ...", so
	 * on a narrow card it takes a line of its own under them.
	 */
	nameBelow?: boolean
	bannerSelect: ReactNode
	/**
	 * A staged paid row's questions: uma or support beside the picture, then which
	 * kind, above the select. While `asking`, the first is all there is.
	 */
	paidChoice?: { pool: ReactNode; filter: ReactNode; asking: boolean }
	dates: ReactNode
	/**
	 * The row's pull ceiling ("Max Pulls", or "Max Steps" on a step-up), shown
	 * immediately LEFT of the pulls field. It is the bound the field is judged
	 * against, and reading it out of a stats strip further down the card meant
	 * looking away from the number you were editing to find out what the limit
	 * was.
	 *
	 * Optional because a staged row has no projection yet: `useBannerResources`
	 * hasn't run for it, so it has no ceiling to name and the band drops back to
	 * three columns.
	 */
	maxCount?: ReactNode
	/**
	 * The derived-stats boxes: a band of their own under the number row, or IN
	 * the number row once the card is wide enough for them (`@card-wide:`). One
	 * node either way, moved by the grid below, so nothing is drawn or read out
	 * twice. Edge to edge: it owns its own padding. A staged row passes none.
	 */
	stats?: ReactNode
	/**
	 * The block below the number row and the stats, rendered EDGE TO EDGE — it
	 * owns its own padding. The card used to wrap it in a p-3, which cost 24px of
	 * height on every row for a gutter the odds strip doesn't want (it reads as a
	 * band, like the number row above it) and only the staged row's button does.
	 */
	summary: ReactNode
	pullsInput: ReactNode
	reservedInput: ReactNode
	/**
	 * The row's note toggle, placed beside the remove button. A staged row passes
	 * none: a note belongs to a row that is on the sheet.
	 */
	noteButton?: ReactNode
	/**
	 * The open odds-card picker (which card the odds are for, and an optional
	 * second one), under the odds. Owns its own padding.
	 */
	oddsPanel?: ReactNode
	/**
	 * A line about the row's state that must show whether or not any panel is
	 * open (a row left out of the projection). Under the summary. Owns its own
	 * padding.
	 */
	notice?: ReactNode
	/** The open options panel (note included), under everything else. Owns its own padding. */
	noteEditor?: ReactNode
	onRemove: () => void
	removeLabel: string
	/**
	 * Marks the card as a STAGED row rather than one that counts. Swaps the
	 * card's neutral surface for the amber staging tint, matching
	 * .staged-surface on the desktop table so the two form factors carry the
	 * same signal.
	 *
	 * A boolean rather than the caller passing class names: the tint is one
	 * decision applied to two elements (shell and body), and a caller supplying
	 * only one of them would half-tint the card.
	 */
	staged?: boolean
	/** Which paid banner a StepUp row holds, which the tile names. */
	paid?: PaidKind
	/** Which cards an `unpicked` paid row is for, which its icon draws. Undefined until it is chosen. */
	paidPool?: PaidPool
	/** The steps planned on a step-up row, which its staircase shows. */
	steps?: number
	/** No banner picked yet: a paid row is then none of the three. */
	unpicked?: boolean
}

/**
 * Per-kind presentation, in ONE place rather than three parallel ternaries down
 * the component. Three separate `=== "Uma" ? … : …` expressions all had to be
 * found and widened together whenever a kind was added, and a missed one failed
 * silently by rendering the other kind's treatment.
 *
 * The thumbnails need nothing per kind any more: umas are FramedUma and support
 * cards FramedCard, each drawing its own corners. (A `thumbTileRadius` once
 * rounded a clipping tile around a support card's bordered picture.)
 */
const TYPE_TILE: Record<BannerRowType, string> = {
	// Fill and ink come from .banner-type-tile--* in App.css (theme tokens), not a
	// stock bg-* class here: a stock class can't change with the light themes.
	Uma: "banner-type-tile banner-type-tile--uma",
	Support: "banner-type-tile banner-type-tile--support",
	StepUp: "banner-type-tile banner-type-tile--step-up",
}

/**
 * The card's thumbnail strip, wrapped in a link to the Timeline when there is a
 * banner to link to.
 *
 * Split out only so the link doesn't have to be threaded through the JSX twice
 * — the wrapper is the single branch, and what it contains is identical either
 * way. The `<Link>` carries the same flex box the strip's parent already
 * establishes, so wrapping changes no layout.
 */
const Thumbnails = ({
	href,
	slot,
	images,
	framed,
}: {
	href?: string | null
	slot?: ReactNode
	images: ThumbnailCard[]
	/** An uma row: the borderless art in the site's frame (FramedUma). */
	framed: boolean
}) => {
	const oshiIds = useOshiIds()
	const strip = slot ?? (
		<>
			{images.length > 0
				? images.slice(0, 2).map((img) =>
						framed ? (
							<FramedUma
								key={img.id}
								src={img.portrait ?? img.image} layers={img.portrait_layers} small={img.portrait_layers_small}
								alt={img.name}
								oshi={oshiIds.has(img.id)}
								className="w-12"
							/>
						) : (
							// A support card, in the game's frame (FramedCard).
							<FramedCard key={img.id} card={cardFrameArt(img)} alt={img.name} className="h-12" />
						)
					)
				: null}
			<ExtraCardsBadge hidden={images.length - 2} />
		</>
	)

	if (!href) return strip

	return (
		<Link
			to={href}
			title="View this banner on the timeline"
			className="flex min-w-0 shrink-0 items-center gap-1"
		>
			{strip}
		</Link>
	)
}

export const MobileBannerCard = ({
	bannerType,
	images,
	imagesSlot,
	imagesHref,
	nameBelow = false,
	bannerSelect,
	paidChoice,
	dates,
	maxCount,
	stats,
	summary,
	pullsInput,
	reservedInput,
	noteButton,
	oddsPanel,
	notice,
	noteEditor,
	onRemove,
	removeLabel,
	staged = false,
	paid = "step_up",
	paidPool,
	steps,
	unpicked = false,
}: MobileBannerCardProps) => {
	return (
		<div
			data-plan-row=""
			className={`card-panel @banner-table:hidden overflow-hidden ${
				staged ? "staged-surface border-staging/45" : ""
			}`}
		>
			<div className={`flex min-h-[64px] items-stretch ${TYPE_TILE[bannerType]}`}>
				<div className="flex w-16 shrink-0 flex-col items-center justify-center gap-0.5 bg-black/15 px-1">
					{/* No text colour: both inherit the kind's ink from the tile. */}
					<span className="text-xs font-bold tracking-wide">
						{rowLabel(bannerType, paid, unpicked)}
					</span>
					<BannerTypeIcon type={bannerType} paid={paid} unpicked={unpicked} paidPool={paidPool} steps={steps} className="h-5 w-5 opacity-90" />
				</div>

				{/* What is right of the kind. `nameBelow` wraps it on a narrow card: the
				    pictures and the two buttons, then the select from the pictures' left
				    edge to the buttons' right one. From @xl it all fits on one line. */}
				<div className={`flex min-w-0 flex-1 ${paidChoice ? "flex-wrap" : nameBelow ? "@max-xl:flex-wrap" : ""}`}>
					{/* Tight gutters: every pixel here comes off the banner name, which is
					    the row's primary identifier and the first thing to ellipsis. */}
					<div className={`relative flex min-w-0 shrink-0 items-center gap-0.5 overflow-hidden px-1 py-2 ${nameBelow ? "@max-xl:mr-auto" : ""} ${paidChoice ? "empty:pr-0" : ""}`}>
						<Thumbnails
							href={imagesHref}
							slot={imagesSlot}
							images={images}
							framed={bannerType === "Uma"}
						/>
					</div>

					{paidChoice ? (
						<>
							<div className="flex min-w-0 flex-1 items-center py-2 pr-1">{paidChoice.pool}</div>
							{/* Under both: the kind, then the select. Side by side once there is room. */}
							{!paidChoice.asking && (
								<div className="order-last flex min-w-0 basis-full flex-col gap-1.5 px-1 pb-2 @xl:flex-row @xl:items-center">
									{paidChoice.filter}
									<div className="min-w-0 flex-1">{bannerSelect}</div>
								</div>
							)}
						</>
					) : (
						<div className={`flex min-w-0 flex-1 items-center py-2 pr-1 ${nameBelow ? "@max-xl:order-last @max-xl:basis-full @max-xl:pt-0 @max-xl:pl-1" : ""}`}>
							{bannerSelect}
						</div>
					)}

					{noteButton}

					<button
						onClick={onRemove}
						aria-label={removeLabel}
						title={removeLabel}
						className="my-auto mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-(--tile-danger)/40 bg-black/10 text-(--tile-danger) transition hover:bg-black/25"
					>
						{/* The trashcan on staged cards too: the X they used to show
						    read as "close" rather than "delete". */}
						<Trash2 className="h-5 w-5" />
					</button>
				</div>
			</div>

			<div className="bg-gray-900/35">
				{/* Tracks are narrow and there is no "Dates" caps label, both to buy
				    width for the dates — the flexible track, and the one that used to
				    lose: `Start:` and `End:` side by side want ~234px and a 390px
				    viewport can only spare ~150 here, so "End: …" slid underneath the
				    pulls field. They stack instead (see BannerRow's dateDisplay) and
				    label the column well enough on their own.

				    Fixed tracks on the right, flexible date track on the left.

				    A WIDE card (`@card-wide:`, a container query like the card/table
				    switch) has more room than the dates can use, so the stats leave
				    their band and take it: the dates get a fixed track and the stats
				    the flexible one. Every track but that one is fixed and every card
				    in a list is equally wide, so the boxes sit in the same place on
				    each row, whatever the row holds.

				    With stats there is no border under this grid: the stats carry the
				    rule above them while they are a band, and the odds' own top border
				    closes the row once they are not. */}
				<div
					className={`grid ${stats ? "" : "border-b border-gray-700"} ${
						maxCount
							? "grid-cols-[minmax(0,1fr)_3.5rem_4.25rem_4.25rem]"
							: "grid-cols-[minmax(0,1fr)_4.25rem_4.25rem]"
					} ${stats ? "@card-wide:grid-cols-[9rem_minmax(0,1fr)_3.5rem_4.25rem_4.25rem]" : ""}`}
				>
					<div className="min-w-0 self-center px-2 py-2">
						{dates}
					</div>
					{maxCount && (
						<div className="flex min-w-0 flex-col items-center justify-center border-l border-gray-700 px-1 py-2">
							{maxCount}
						</div>
					)}
					<div className="flex min-w-0 flex-col items-center justify-center border-l border-gray-700 px-1 py-2">
						{/* Title case, not uppercase: it now sits directly beside the
						    "Max Pulls" stat label, and it matches the desktop table's own
						    "# Pulls" header. */}
						<div className="mb-0.5 text-[10px] font-medium text-gray-500">Pulls</div>
						{pullsInput}
					</div>
					<div className="flex min-w-0 flex-col items-center justify-center border-l border-gray-700 px-1 py-2">
						{/* Icons rather than the word, matching the desktop table header.
						    w-4 here, not the header's w-5: these sit beside a 10px caps
						    label ("Pulls") and 20px would tower over it. */}
						<div
							className="mb-0.5 flex items-center justify-center gap-1"
							title={RESERVED_COLUMN_TITLE}
						>
							<ReservedColumnIcons size="w-4 h-4" />
						</div>
						{reservedInput}
					</div>
					{stats && (
						// Last in the DOM, so a phone reads the card top to bottom. On a
						// wide card only THIS cell is placed by hand (column 2 of the first
						// row); the grid flows the others around it, in order. The inner
						// grid stretches the boxes to the row's full height, so the rules
						// between them run edge to edge like the row's own.
						<div className="col-span-full grid min-w-0 grid-cols-1 border-t border-gray-700 @card-wide:col-span-1 @card-wide:col-start-2 @card-wide:row-start-1 @card-wide:border-t-0 @card-wide:border-l">
							{stats}
						</div>
					)}
				</div>

				{summary}
				{notice}
				{oddsPanel}
				{noteEditor}
			</div>
		</div>
	)
}
