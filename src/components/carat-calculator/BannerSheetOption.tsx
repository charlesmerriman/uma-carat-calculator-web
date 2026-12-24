import type { ReactNode } from "react"
import type { BannerStepUp, BannerSupport, BannerUma } from "../../types"
import type { BannerRowType, PlannableBanner } from "../../utils/bannerHelpers"
import { useOshiIds } from "../../hooks/useOshiIds"
import { cardFrameArt } from "../../utils/cardFrame"
import { formatDate } from "../../utils/dateFormat"
import { FramedCard } from "../FramedCard"
import { FramedUma } from "../FramedUma"
import { ExtraCardsBadge } from "./ExtraCardsBadge"

/** Each kind's list by name, for the sheet it opens in (PickerSelect's `sheetTitle`). */
// eslint-disable-next-line react-refresh/only-export-components
export const BANNER_SHEET_TITLES: Record<BannerRowType, string> = {
	Uma: "Uma banners",
	Support: "Support banners",
	StepUp: "Step-up campaigns",
}

/**
 * One banner in the touch sheet (PickerSelect's `sheetOption`): its art, its
 * name as the select writes it (`label`, star and "(in calculator)" included)
 * and its start date. The desktop menu has room for the name alone.
 *
 * Read by the row's kind, never by the banner's shape, like bannerSearchTerms.
 * The pictures carry no alt text: the name beside them says the same.
 */
export function BannerSheetOption({ banner, type, label, drawArt }: {
	banner: PlannableBanner
	type: BannerRowType
	label: ReactNode
	/** False while the row is far off screen: the art's space is kept, empty. */
	drawArt: boolean
}) {
	const oshiIds = useOshiIds()
	const name = (
		<span className="min-w-0 flex-1">
			<span className="block leading-snug">{label}</span>
			<span className="block text-xs font-normal text-gray-400">{formatDate(banner.banner_timeline.start_date)}</span>
		</span>
	)

	if (type === "StepUp") {
		const stepUp = banner as BannerStepUp
		return (
			<span className="flex items-center gap-3">
				<span className="flex h-11 w-11 shrink-0 items-center justify-center">
					{stepUp.image ? drawArt && (
						<img src={stepUp.image} alt="" loading="lazy" className="h-11 w-auto object-contain" />
					) : (
						<span className="step-up-pool-chip text-sm font-bold leading-none text-step-up">
							{stepUp.card_type === "support" ? "SSR" : "★3"}
						</span>
					)}
				</span>
				{name}
			</span>
		)
	}

	const umas = type === "Uma" ? (banner as BannerUma).umas : []
	const cards = type === "Support" ? (banner as BannerSupport).support_cards : []
	return (
		<span className="flex items-center gap-3">
			{/* Room for two whether or not there are two, so every name starts on
			    one line down the list. */}
			<span className={`relative flex h-11 shrink-0 items-center gap-1.5 ${type === "Uma" ? "w-[5.875rem]" : "w-[4.5rem]"}`}>
				{drawArt && umas.slice(0, 2).map((uma) => (
					<FramedUma
						key={uma.id}
						src={uma.portrait ?? uma.image}
						layers={uma.portrait_layers}
						oshi={oshiIds.has(uma.id)}
						className="w-11"
					/>
				))}
				{drawArt && cards.slice(0, 2).map((card) => (
					<FramedCard key={card.id} card={cardFrameArt(card)} className="h-11" />
				))}
				<ExtraCardsBadge hidden={umas.length + cards.length - 2} />
			</span>
			{name}
		</span>
	)
}
