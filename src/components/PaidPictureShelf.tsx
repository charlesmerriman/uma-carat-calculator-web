import { useId, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { ArrowUpRight, ChevronDown } from "lucide-react"
import { Fold } from "./Fold"
import type { BannerStepUp } from "../types"
import type { CalculationConstants } from "../types/constants"
import { useAdminTarget } from "../hooks/useAdminTarget"
import { useOshiIds } from "../hooks/useOshiIds"
import { useShelfColumns } from "../hooks/useShelfColumns"
import { useStageBanner } from "../hooks/useStageBanner"
import { useStageFlight } from "../motion/useStageFlight"
import { useCalculatorData } from "../services/CalculatorContext"
import { cardFrameArt } from "../utils/cardFrame"
import { formatDate } from "../utils/dateFormat"
import { guaranteedCardsText, isScout, paidKind, poolLabel } from "../utils/paidBanner"
import { shelfFolds, shelfItems, shelfRows } from "../utils/paidShelf"
import type { ShelfItem } from "../utils/paidShelf"
import { selectorsCampaignHref } from "../utils/selectorsFocus"
import { STAMP_SHEETS } from "../utils/stampBanner"
import { STEPS_PER_ROUND, cumulativeStepCost } from "../utils/stepUpLadder"
import { BannerTypeIcon } from "./carat-calculator/BannerTypeBadge"
import { FramedCard } from "./FramedCard"
import { FramedUma } from "./FramedUma"
import PredictedBadge from "./PredictedBadge"
import { getBannerStatusLabel } from "./timeline/bannerCardStatus"

/**
 * The paid banners by their own pictures from the game, umas on the left and
 * support cards on the right. Pressing one opens what it is under its row: the
 * price, every card a scout can give, and a Stage button. Past the first row
 * they wait behind "11 more". (notes/paid-pictures-plan.md; the owner's pick,
 * 2026-12-30.)
 *
 * On the Timeline it is the first row beneath a banner's card, and on the
 * Selectors page a campaign's scouts. Draws nothing for paid banners with no
 * pictures entered (`game_banners`): each page then keeps what it showed before.
 *
 * Needs the calculator's data around it. How the pictures fall into rows is
 * utils/paidShelf.ts; the sizes are `.tl-paid-*` in src/timeline.css.
 */
export function PaidPictureShelf({ banners, word = "banner", className = "", headingClassName = "text-sm font-semibold text-gray-100" }: {
	banners: BannerStepUp[]
	/** What the heading counts: "15 Paid Banners", "13 Paid Scouts". */
	word?: "banner" | "scout"
	className?: string
	/** The heading's look, for a page whose own headings are larger. */
	headingClassName?: string
}) {
	const columns = useShelfColumns()
	const [open, setOpen] = useState(false)
	const [pickedId, setPickedId] = useState<number | null>(null)
	const listId = useId()
	const panelId = useId()
	const items = useMemo(() => shelfItems(banners), [banners])
	if (items.length === 0) return null

	const rows = shelfRows(items, columns)
	const folds = shelfFolds(rows, columns)
	const more = items.length - rows[0].filter(Boolean).length
	const rowOf = (row: (typeof rows)[number], index: number) => <ShelfRow key={index} row={row} pickedId={pickedId} onPick={setPickedId} panelId={panelId} />
	const title = `${items.length} Paid ${word === "scout" ? "Scout" : "Banner"}${items.length === 1 ? "" : "s"}`
	return (
		<section aria-label={title} className={`px-2 py-3 sm:px-4 ${className}`}>
			<div className="mb-2 flex min-h-7 items-center justify-between gap-3 max-sm:px-1">
				<h4 className={headingClassName}>{title}</h4>
				{folds && (
					<button type="button" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)} className="btn btn-sm">
						{open ? "Show fewer" : `${more} more`}
						<ChevronDown aria-hidden="true" className={`fold-arrow ${open ? "rotate-180" : ""}`} />
					</button>
				)}
			</div>
			<div id={listId} className="flex flex-col gap-2 md:gap-3">
				{rows.slice(0, folds ? 1 : undefined).map(rowOf)}
				{folds && (
					<Fold isOpen={open} className="flex flex-col gap-2 md:gap-3">
						{() => rows.slice(1).map((row, index) => rowOf(row, index + 1))}
					</Fold>
				)}
			</div>
		</section>
	)
}

/** One row of pictures, and under it the part of the pressed one. */
function ShelfRow({ row, pickedId, onPick, panelId }: {
	row: Array<ShelfItem | null>
	pickedId: number | null
	onPick: (id: number | null) => void
	panelId: string
}) {
	const picked = row.find((item) => item?.game.id === pickedId) ?? null
	// Folding away, the part still says what it said.
	const [lastPicked, setLastPicked] = useState(picked)
	if (picked && picked !== lastPicked) setLastPicked(picked)
	const shown = picked ?? lastPicked
	return (
		<div data-stages="">
			<ul className="tl-paid-row" data-columns={row.length}>
				{row.map((item, place) =>
					item ? (
						<PictureTile
							key={item.game.id}
							item={item}
							picked={item === picked}
							panelId={panelId}
							onPick={() => onPick(item === picked ? null : item.game.id)}
						/>
					) : (
						// An empty place, so the cards keep to the right half.
						<li key={`empty-${place}`} role="presentation" />
					)
				)}
			</ul>
			<Fold isOpen={picked !== null}>{() => shown && <PicturePanel key={shown.game.id} id={panelId} item={shown} />}</Fold>
		</div>
	)
}

/** The uma or support mark of a paid row, as the calculator draws it. */
const PoolIcon = ({ banner }: { banner: BannerStepUp }) => (
	<>
		<BannerTypeIcon type="StepUp" unpicked paidPool={banner.card_type} className="h-4 w-4 shrink-0 text-step-up" />
		{/* "Speed" alone doesn't say it, and two step-ups are both "Step-Up". */}
		<span className="sr-only">{poolLabel(banner.card_type)}</span>
	</>
)

/** "15 umas", "1 card", or nothing for a banner with no list of its own. */
const cardCount = ({ banner, game }: ShelfItem): string => {
	const count = game.card_game_ids.length
	if (count === 0) return ""
	const word = banner.card_type === "uma" ? "uma" : "card"
	return `${count} ${word}${count === 1 ? "" : "s"}`
}

function PictureTile({ item, picked, panelId, onPick }: {
	item: ShelfItem
	picked: boolean
	panelId: string
	onPick: () => void
}) {
	const { banner, game } = item
	const adminTarget = useAdminTarget("bannerstepup", banner.id)
	const count = cardCount(item)
	return (
		<li {...adminTarget} className="min-w-0">
			<button
				type="button"
				aria-expanded={picked}
				aria-controls={picked ? panelId : undefined}
				onClick={onPick}
				className="tl-paid"
			>
				<span data-stage-art={picked ? "" : undefined} className="tl-paid-art">
					{game.image ? (
						// The ratio is declared, so a card never grows as its pictures land.
						<img src={game.image} alt="" width={696} height={256} loading="lazy" decoding="async" />
					) : (
						<span className="flex h-full items-center justify-center">
							<BannerTypeIcon type="StepUp" unpicked paidPool={banner.card_type} className="h-8 w-8 text-step-up" />
						</span>
					)}
				</span>
				<span className="flex items-center gap-1.5 border-t border-gray-700 px-2 py-1.5 text-xs leading-tight font-semibold text-gray-100 md:px-3 md:text-sm md:leading-tight">
					<PoolIcon banner={banner} />
					<span className="min-w-0 truncate">{game.label}</span>
					{/* On a phone there is no room beside the label; the panel says it. */}
					{count && <span className="ml-auto text-xs font-normal whitespace-nowrap text-gray-400 max-md:hidden">{count}</span>}
					<ChevronDown
						aria-hidden="true"
						className={`h-4 w-4 shrink-0 text-step-up fold-arrow ${count ? "max-md:ml-auto" : "ml-auto"} ${picked ? "rotate-180" : ""}`}
					/>
				</span>
			</button>
		</li>
	)
}

/** What it costs, and what for. Prices are the game's, from the API's constants. */
function priceLine(item: ShelfItem, constants: CalculationConstants): string {
	const { banner } = item
	const carats = (amount: number) => `${amount.toLocaleString()} paid carats`
	switch (paidKind(banner)) {
		case "scout":
			return [cardCount(item), carats(constants.paid_scout_cost)].filter(Boolean).join(", ")
		case "stamp":
			return `${guaranteedCardsText(STAMP_SHEETS, banner.card_type)}, ${carats(constants.stamp_pull_cost)} a pull`
		case "step_up": {
			const sold = banner.banner_count === 1 ? "sold once" : `sold ${banner.banner_count} times`
			return `${STEPS_PER_ROUND} steps, ${carats(cumulativeStepCost(STEPS_PER_ROUND, constants))}, ${sold}`
		}
	}
}

/**
 * "Until 2028/12/16", for a banner that stays open after the one it opened with:
 * the dates above it on the page are that one's.
 */
function OwnEnd({ banner: { own_end, banner_timeline: dates } }: { banner: BannerStepUp }) {
	if (!own_end) return null
	return (
		<span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-400">
			Until {formatDate(dates.end_date)}
			{/* The page already marks an estimated window. This is the end that is still
			    estimated after the window's dates were confirmed. */}
			{dates.is_predicted && dates.global_start_date !== null && <PredictedBadge />}
		</span>
	)
}

/** The pressed picture's own part: its price, the cards a scout can give, Stage. */
function PicturePanel({ id, item }: { id: string; item: ShelfItem }) {
	const { calculationConstants } = useCalculatorData()
	const { banner, game } = item
	return (
		<div id={id} role="group" aria-label={`${poolLabel(banner.card_type)} ${game.label}`} className="tl-paid-panel">
			<div className="flex min-w-0 flex-1 flex-col md:flex-none">
				<span className="text-sm leading-tight font-semibold text-gray-100">{game.label}</span>
				<span className="text-xs text-gray-400">{priceLine(item, calculationConstants)}</span>
				<OwnEnd banner={banner} />
				{paidKind(banner) === "step_up" && banner.anniversary_event !== null && (
					<Link
						to={selectorsCampaignHref(banner.anniversary_event)}
						className="mt-1 inline-flex items-center gap-1 self-start text-xs font-semibold text-step-up underline-offset-2 hover:underline"
					>
						Choose your ten cards
						<ArrowUpRight aria-hidden="true" className="h-3 w-3 shrink-0" />
					</Link>
				)}
			</div>
			<ScoutFaces item={item} />
			<StageButton banner={banner} label={game.label} />
		</div>
	)
}

/** Every uma or card a scout can give. An id the site has no card for is left out. */
function ScoutFaces({ item: { banner, game } }: { item: ShelfItem }) {
	const { umaBannerData, supportBannerData } = useCalculatorData()
	const oshiIds = useOshiIds()
	const isUma = banner.card_type === "uma"
	const umas = useMemo(
		() => (isUma ? byGameId(umaBannerData.flatMap((row) => row.umas), game.card_game_ids) : []),
		[isUma, umaBannerData, game]
	)
	const cards = useMemo(
		() => (isUma ? [] : byGameId(supportBannerData.flatMap((row) => row.support_cards), game.card_game_ids)),
		[isUma, supportBannerData, game]
	)
	// A step-up and a stamp have none, and the gap still pushes Stage to the end.
	if (umas.length + cards.length === 0) return <span className="hidden flex-1 md:block" />
	return (
		<ul aria-label={isUma ? "Umas it can give" : "Cards it can give"} className="tl-paid-faces">
			{umas.map((uma) => (
				<li key={uma.id}>
					<FramedUma
						src={uma.portrait ?? uma.image}
						layers={uma.portrait_layers} small={uma.portrait_layers_small} sizes={64}
						oshi={oshiIds.has(uma.id)}
						alt={uma.name}
						title={uma.name}
						className="tl-paid-uma"
					/>
				</li>
			))}
			{cards.map((card) => (
				<li key={card.id} title={card.name}>
					<FramedCard card={cardFrameArt(card)} alt={card.name} className="tl-paid-card" />
				</li>
			))}
		</ul>
	)
}

/** The cards with these game ids, in the ids' order, each once. */
function byGameId<Card extends { game_id?: number | null }>(all: Card[], ids: number[]): Card[] {
	const wanted = new Set(ids)
	const found = new Map<number, Card>()
	for (const card of all) if (card.game_id && wanted.has(card.game_id)) found.set(card.game_id, card)
	return ids.flatMap((id) => found.get(id) ?? [])
}

/**
 * Stages the row this banner is planned as. A batch of scouts is ONE row that
 * counts how many, so Stage on "Mile" and then on "Long" makes one row with 2
 * scouts, up to what the batch sells. The row doesn't remember which.
 */
function StageButton({ banner, label }: { banner: BannerStepUp; label: string }) {
	const { status, stage, stagedCount, stageOneMore } = useStageBanner()
	const row = { banner_step_up: banner, initialBannerType: "StepUp" as const }
	const standing = status(row, banner.banner_timeline.end_date, new Date())
	const scouts = isScout(banner) && standing === "staged" ? stagedCount(row) : 0
	const canStage = standing === "available" || (standing === "staged" && isScout(banner) && scouts < banner.banner_count)
	const fly = useStageFlight()
	const press = (button: HTMLElement) => {
		fly(button)
		if (isScout(banner)) stageOneMore(row, banner.banner_count, banner.name)
		else stage({ ...row, number_of_pulls: 0, reserved_copies: 0 }, banner.name)
	}
	return (
		<span className="flex shrink-0 items-center gap-2 max-md:flex-col max-md:items-end max-md:gap-1">
			{scouts > 0 && <span className="text-xs whitespace-nowrap text-gray-400">{`${scouts} of ${banner.banner_count} staged`}</span>}
			<button type="button" disabled={!canStage} onClick={(event) => press(event.currentTarget)} className="btn btn-sm">
				{canStage ? (
					<>
						Stage <span className="sr-only">{label}</span>
					</>
				) : (
					getBannerStatusLabel(standing === "ended" ? "expired" : standing)
				)}
			</button>
		</span>
	)
}
