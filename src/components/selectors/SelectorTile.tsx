import type { ReactNode } from "react"
import cardGlow from "../../assets/ssr-glow-card.webp"
import umaGlow from "../../assets/ssr-glow-uma.webp"
import type { EligibleCard } from "../../hooks/useEligibleCardCatalogue"
import type { SelectorCards, SelectorLine } from "../../hooks/useSelectorCards"
import { useOshiIds } from "../../hooks/useOshiIds"
import type { BannerStepUp, UserStepUpSelection } from "../../types"
import { formatTicketPrice } from "../../utils/formatCurrency"
import { poolFor, targetOf } from "../../utils/stepUpSelection"
import { EncyclopediaArt } from "../EncyclopediaLinks"
import { FramedCard } from "../FramedCard"
import { FramedUma } from "../FramedUma"

/**
 * A planned selector, and the ten cards picked for a step-up, as something to
 * look at: the Selectors page's share picture (share/SelectorsPicture) and an
 * opened Library post (shared-plan/PostedCampaign) both draw them. The page's
 * own tile is a control, SelectorTargetPicker.
 *
 * `onPage` is the post's: smaller art on a phone, picks that wrap, and each
 * card the way to its Encyclopedia page. Without it every size is fixed, since
 * a picture made on a phone has to be the desktop's.
 */

/** One card's art in its own frame, a link to its page when `onPage`. */
function CardArt({ card, onPage, umaClass, cardClass }: { card: EligibleCard; onPage: boolean; umaClass: string; cardClass: string }) {
	const oshiIds = useOshiIds()
	// The picture's art is decoration; a link's art is its name.
	const alt = onPage ? card.label : ""
	const isUma = card.portrait != null
	const art: ReactNode = card.portrait ? (
		<FramedUma src={card.portrait} layers={card.portrait_layers} alt={alt} oshi={oshiIds.has(card.value)} className={umaClass} />
	) : (
		card.frame && <FramedCard card={card.frame} alt={alt} className={cardClass} />
	)
	if (!onPage || !art) return art
	return (
		<EncyclopediaArt kind={isUma ? "uma" : "card"} id={card.value} gameId={card.pageId} name={card.label} className="block">
			{art}
		</EncyclopediaArt>
	)
}

/**
 * The ten cards picked for one Select Step-Up, small and unnamed: the names are
 * on the page, and ten of them would not fit. The one step 5 guarantees is named,
 * as the page's own row does, and wears the game's glow for an SSR pull.
 */
export function StepUpPicks({ stepUp, picks, catalogue, onPage = false }: {
	stepUp: BannerStepUp
	picks: UserStepUpSelection[]
	catalogue: SelectorCards["catalogue"]
	onPage?: boolean
}) {
	const cards = catalogue[poolFor(stepUp)]
	const guaranteed = targetOf(picks)
	const guaranteedName = guaranteed && cards.get(guaranteed.uma ?? guaranteed.support ?? -1)?.label

	return (
		<div className={`mt-3.5 ${onPage ? "w-fit max-w-full" : ""}`}>
			<p className={`flex items-baseline justify-between gap-4 ${onPage ? "flex-wrap gap-y-0.5" : ""} text-[13px] leading-tight text-gray-300`}>
				<span className="font-semibold text-gray-100">{stepUp.name}</span>
				{guaranteedName && <span className="min-w-0 truncate">Guaranteed: {guaranteedName}</span>}
			</p>
			{/* `isolate`: the glow goes behind every card of the row, its neighbours too. */}
			<div className={`isolate mt-2 flex gap-2 ${onPage ? "flex-wrap" : ""}`}>
				{picks.map((pick) => {
					const card = cards.get(pick.uma ?? pick.support ?? -1)
					if (!card) return null
					return (
						<div key={pick.slot} className="relative shrink-0">
							{pick === guaranteed && <Glow uma={card.portrait != null} />}
							<CardArt card={card} onPage={onPage} umaClass={onPage ? "h-11 sm:h-14" : "h-14"} cardClass={onPage ? "w-11 sm:w-14" : "w-14"} />
						</div>
					)
				})}
			</div>
		</div>
	)
}

/**
 * The game's glow behind an SSR pull. The card's edge sits on the brightest line
 * of its band, 15px in from each side of the 135 by 171 picture. The uma's band
 * is thinner and paler, so her edge sits just inside that line (11px in, of
 * 125): on it, the glow all but vanished on a light theme, and any further in,
 * the band's rounder corners leave a gap at hers. The insets below are those as
 * a share of the art inside them (105 by 141, 103 square).
 */
function Glow({ uma }: { uma: boolean }) {
	return (
		<img
			src={uma ? umaGlow : cardGlow}
			alt=""
			aria-hidden="true"
			className={`absolute -z-10 max-w-none ${
				uma ? "top-[-10.68%] left-[-10.68%] h-[121.36%] w-[121.36%]" : "top-[-10.64%] left-[-14.29%] h-[121.28%] w-[128.57%]"
			}`}
		/>
	)
}

/** One selector: its art as large as the page's tile, with its name on up to
 *  two lines. Only an empty one has a box, since it has no art to have a frame. */
export function SelectorTile({ line, pick, onPage = false }: { line: SelectorLine; pick: EligibleCard | null; onPage?: boolean }) {
	const isUma = line.product.product_type === "uma_selector"
	const width = onPage ? (isUma ? "w-24 sm:w-32" : "w-[4.5rem] sm:w-24") : isUma ? "w-32" : "w-24"
	const height = onPage ? "h-24 sm:h-32" : "h-32"

	return (
		<div className={`${width} shrink-0`}>
			<div className={`relative ${height} ${pick ? "" : "rounded-md border-2 border-dashed border-gray-500"}`}>
				{pick && <CardArt card={pick} onPage={onPage} umaClass={height} cardClass={height} />}
				<span className={`pointer-events-none absolute top-0 left-0 z-10 ${isUma ? "rounded-tl-xl" : "rounded-tl-md"} rounded-br-md bg-gray-950/85 px-2 py-0.5 text-xs font-bold tracking-wide text-gray-100 uppercase`}>
					{formatTicketPrice(line.product.usd_cost)}
				</span>
			</div>
			{/* A little wider than the tile: "Matikanetannhauser" is one word, and
			    longer than a support card is wide. */}
			<p className="-mx-2.5 mt-1.5 line-clamp-2 text-center text-balance wrap-break-word text-[11px] leading-tight tracking-tight font-semibold text-gray-100">{pick?.label ?? "Not picked yet"}</p>
		</div>
	)
}
