import { useMemo, useState } from "react"
import { useCalculatorData } from "../../../services/CalculatorContext"
import type { GameGacha, PullRecord } from "../../../types/pullRecord"
import type { CatalogueSupportCard, CatalogueUma } from "../../../types/pvpTeam"
import { pullBanners, pullCards, type PullBanner, type PullCard, type SiteBanner } from "../../../utils/pullHistory"

/** The site's banners by id, as utils/pullHistory.ts reads them. */
function siteBanners<Card extends { game_id?: number | null }>(banners: Array<{ id: number; name: string; cards: Card[] }>): Map<number, SiteBanner> {
	return new Map(banners.map((banner) => [banner.id, { name: banner.name, cards: banner.cards.flatMap((card) => card.game_id ?? []) }]))
}

/** Every banner and selector, newest first, named as the site names it, and the catalogue by game id: for the Pulls tab and the import's preview of a gacha history. */
export function usePullRows({ umas, cards, gachas, records }: {
	umas: readonly CatalogueUma[]
	cards: readonly CatalogueSupportCard[]
	gachas: readonly GameGacha[]
	records: readonly PullRecord[]
}): { rows: PullBanner[]; cardsById: Map<number, PullCard> } {
	const { umaBannerData, supportBannerData, anniversaryEventData } = useCalculatorData()
	// Which banners have started, as of when this opened.
	const [now] = useState(() => Date.now())
	const cardsById = useMemo(() => pullCards(umas, cards), [umas, cards])
	const rows = useMemo(
		() =>
			pullBanners({
				gachas,
				campaigns: anniversaryEventData ?? [],
				records,
				siteUmas: siteBanners((umaBannerData ?? []).map((banner) => ({ ...banner, cards: banner.umas }))),
				siteCards: siteBanners((supportBannerData ?? []).map((banner) => ({ ...banner, cards: banner.support_cards }))),
				now,
			}),
		[gachas, anniversaryEventData, records, umaBannerData, supportBannerData, now]
	)
	return { rows, cardsById }
}
