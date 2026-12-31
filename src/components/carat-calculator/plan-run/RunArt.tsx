import { useCalculatorData } from "../../../services/CalculatorContext"
import { useOshiIds } from "../../../hooks/useOshiIds"
import { allRateUps, plannedBannerTarget } from "../../../utils/bannerHelpers"
import { cardFrameArt } from "../../../utils/cardFrame"
import { poolLabel } from "../../../utils/paidBanner"
import type { PlanRow } from "../../../utils/planRun"
import { FramedCard } from "../../FramedCard"
import { FramedUma } from "../../FramedUma"
import { isUmaRow } from "./planRunView"

/** One card of a run in the site's own frame, found by the id its row rolled. */
export function RunArt({ row, id, className = "w-full" }: { row: PlanRow; id: number; className?: string }) {
	const { umaBannerData, supportBannerData } = useCalculatorData()
	const oshiIds = useOshiIds()
	const target = plannedBannerTarget(row.banner)
	const isUma = isUmaRow(row)

	// A step-up's cards are the player's picks, from anywhere in the back catalogue.
	if (isUma) {
		const umas = target.type === "Uma" ? target.banner.umas : umaBannerData.flatMap((banner) => banner.umas)
		const uma = umas.find((one) => one.id === id)
		if (uma) {
			return (
				<FramedUma
					src={uma.portrait ?? uma.image}
					layers={uma.portrait_layers} small={uma.portrait_layers_small}
					alt={uma.name}
					oshi={oshiIds.has(uma.id)}
					className={className}
				/>
			)
		}
	} else {
		const cards = target.type === "Support" ? allRateUps(target.banner) : supportBannerData.flatMap((banner) => banner.support_cards)
		const card = cards.find((one) => one.id === id)
		if (card) return <FramedCard card={cardFrameArt(card)} alt={card.name} className={className} />
	}
	return (
		<span className={`flex items-center justify-center rounded-md border border-gray-600 bg-gray-900 text-sm font-semibold text-gray-100 ${className} ${isUma ? "aspect-square" : "aspect-3/4"}`}>
			{poolLabel(isUma ? "uma" : "support")}
		</span>
	)
}
