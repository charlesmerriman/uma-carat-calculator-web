import type { ReactNode } from "react"
import type { EligibleCard } from "../../hooks/useEligibleCardCatalogue"
import type { SelectorCards, SelectorLine } from "../../hooks/useSelectorCards"
import { useOshiIds } from "../../hooks/useOshiIds"
import type { BannerStepUp, UserStepUpSelection } from "../../types"
import { formatTicketPrice } from "../../utils/formatCurrency"
import { poolFor, stepFivePicks } from "../../utils/stepUpSelection"
import { EncyclopediaArt } from "../EncyclopediaLinks"
import { FramedCard } from "../FramedCard"
import { FramedUma } from "../FramedUma"
import { SsrGlow } from "../SsrGlow"

/**
 * A planned selector, and the ten cards picked for a step-up, as something to
 * look at: the Selectors page's share picture (share/SelectorsPicture) and an
 * opened Library post (shared-plan/PostedCampaign) both draw them. The page's
 * own tile is a control, SelectorTicket.
 *
 * `onPage` is the post's: smaller art on a phone, picks that wrap, and each
 * card the way to its Encyclopedia page. Without it every size is fixed, since
 * a picture made on a phone has to be the desktop's, and the text is a step
 * larger: a posted picture is seen at half its size or less.
 */

/** One card's art in its own frame, a link to its page when `onPage`. */
function CardArt({ card, onPage, umaClass, cardClass }: { card: EligibleCard; onPage: boolean; umaClass: string; cardClass: string }) {
	const oshiIds = useOshiIds()
	// The picture's art is decoration; a link's art is its name.
	const alt = onPage ? card.label : ""
	const isUma = card.portrait != null
	const art: ReactNode = card.portrait ? (
		<FramedUma src={card.portrait} layers={card.portrait_layers} small={card.portrait_layers_small} alt={alt} oshi={oshiIds.has(card.value)} className={umaClass} />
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
 * as the page's own row does, and wears the game's glow for an SSR pull. With a
 * different pick for each climb there are two or three: each glows, and carries
 * its climb's number here and beside its name, on a line of their own.
 */
export function StepUpPicks({ stepUp, picks, catalogue, onPage = false }: {
	stepUp: BannerStepUp
	picks: UserStepUpSelection[]
	catalogue: SelectorCards["catalogue"]
	onPage?: boolean
}) {
	const cards = catalogue[poolFor(stepUp)]
	const guaranteed = stepFivePicks(picks, stepUp)
	const numbered = guaranteed.length > 1
	const names = guaranteed.flatMap(({ pick, climbs }) => {
		const label = cards.get(pick.uma ?? pick.support ?? -1)?.label
		return label ? [numbered ? `${climbs.join(" and ")}. ${label}` : label] : []
	})
	const guaranteedText = names.length > 0 && `Guaranteed: ${names.join(", ")}`

	return (
		<div className={`mt-3.5 ${onPage ? "w-fit max-w-full" : ""}`}>
			<p className={`flex items-baseline justify-between gap-4 ${onPage ? "flex-wrap gap-y-0.5 text-[13px]" : "text-[14.5px]"} leading-tight text-gray-300`}>
				<span className="font-semibold text-gray-100">{stepUp.name}</span>
				{!numbered && guaranteedText && <span className={`min-w-0 truncate ${onPage ? "" : "text-right"}`}>{guaranteedText}</span>}
			</p>
			{numbered && guaranteedText && <p className={`mt-0.5 leading-tight text-gray-300 ${onPage ? "text-[13px]" : "text-[14.5px]"}`}>{guaranteedText}</p>}
			{/* `isolate`: the glow goes behind every card of the row, its neighbours too. */}
			<div className={`isolate mt-2 flex gap-2 ${onPage ? "flex-wrap" : ""}`}>
				{picks.map((pick) => {
					const card = cards.get(pick.uma ?? pick.support ?? -1)
					if (!card) return null
					const climbs = guaranteed.find((entry) => entry.pick === pick)?.climbs
					return (
						<div key={pick.slot} className="relative shrink-0">
							{climbs && <SsrGlow uma={card.portrait != null} />}
							<CardArt card={card} onPage={onPage} umaClass={onPage ? "h-11 sm:h-14" : "h-14"} cardClass={onPage ? "w-11 sm:w-14" : "w-14"} />
							{numbered && climbs && (
								<span className="pointer-events-none absolute bottom-0 left-0 z-10 rounded-tr-md rounded-bl-md bg-gray-950/85 px-1.5 text-xs font-bold text-gray-100 tabular-nums">
									{climbs.join(", ")}
								</span>
							)}
						</div>
					)
				})}
			</div>
		</div>
	)
}

/**
 * One selector: its art as large as the page's tile, with its name on up to two
 * lines. Only an empty one has a box, since it has no art to have a frame.
 *
 * What it costs is under the name in the picture (owner, 2026-12-23), where it
 * covers no ear and a row of prices reads straight across. A post keeps the
 * page's own tag, over the corner of the art.
 */
export function SelectorTile({ line, pick, onPage = false }: { line: SelectorLine; pick: EligibleCard | null; onPage?: boolean }) {
	const isUma = line.product.product_type === "uma_selector"
	const width = onPage ? (isUma ? "w-24 sm:w-32" : "w-[4.5rem] sm:w-24") : isUma ? "w-32" : "w-24"
	const height = onPage ? "h-24 sm:h-32" : "h-32"
	const price = formatTicketPrice(line.product.usd_cost)

	return (
		// In the picture the name takes the spare height, so a row's prices share one line beside a two-line name.
		<div className={`${width} shrink-0 ${onPage ? "" : "flex flex-col"}`}>
			<div className={`relative ${height} ${onPage ? "" : "shrink-0"} ${pick ? "" : "rounded-md border-2 border-dashed border-gray-500"}`}>
				{pick && <CardArt card={pick} onPage={onPage} umaClass={height} cardClass={height} />}
				{onPage && (
					<span className={`pointer-events-none absolute top-0 left-0 z-10 ${isUma ? "rounded-tl-xl" : "rounded-tl-md"} rounded-br-md bg-gray-950/85 px-2 py-0.5 text-xs font-bold tracking-wide text-gray-100 uppercase`}>
						{price}
					</span>
				)}
			</div>
			{/* A little wider than the tile: "Matikanetannhauser" is one word, and
			    longer than a support card is wide. In the picture a card's name is
			    12px for the same reason: at 13 that word broke. */}
			<p className={`-mx-2.5 mt-1.5 line-clamp-2 text-center text-balance wrap-break-word ${onPage ? "text-[11px] leading-tight" : `grow ${isUma ? "text-[13px]" : "text-[12px]"} leading-4`} tracking-tight font-semibold text-gray-100`}>{pick?.label ?? "Not picked yet"}</p>
			{!onPage && <p className="mt-0.5 text-center text-[14.5px] leading-tight font-bold text-brand tabular-nums">{price}</p>}
		</div>
	)
}
