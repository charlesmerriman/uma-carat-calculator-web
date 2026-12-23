import { useMemo } from "react"
import type { AnniversaryEventProduct, BannerSupport, BannerUma } from "../types"
import { isCardEligible } from "../utils/selectorTickets"
import { buildEligibleCardCatalogue } from "./useEligibleCardCatalogue"
import type { CardPool, EligibleCard } from "./useEligibleCardCatalogue"

/** One selector as a list holds it: the ticket, and the row that names its card. */
export interface SelectorLine {
	product: AnniversaryEventProduct
	purchase?: { target_uma?: number | null; target_support?: number | null }
}

export interface SelectorCards {
	/** Every card a selector could ever take, by id, once per pool. */
	catalogue: Record<CardPool, Map<number, EligibleCard>>
	/** The card a selector is planned for, or null with none it can take. */
	pickOf: (line: SelectorLine) => EligibleCard | null
}

/**
 * The cards behind a list of planned selectors, for the share picture and a
 * Library post. Each selector applies its own cutoff here, on the list the
 * page's tile reads, so a pick its cutoff no longer covers is empty everywhere.
 */
export function useSelectorCards(umaBannerData: BannerUma[], supportBannerData: BannerSupport[]): SelectorCards {
	return useMemo(() => {
		const byId = (pool: CardPool) =>
			new Map(
				buildEligibleCardCatalogue({ pool, jpCutoffDate: null, umaBannerData, supportBannerData }).map((card) => [card.value, card])
			)
		const catalogue = { uma: byId("uma"), support: byId("support") }
		const pickOf = ({ product, purchase }: SelectorLine): EligibleCard | null => {
			const card =
				product.product_type === "uma_selector"
					? catalogue.uma.get(purchase?.target_uma ?? -1)
					: catalogue.support.get(purchase?.target_support ?? -1)
			return card && isCardEligible(card.firstJpDate, product.jp_cutoff_date) ? card : null
		}
		return { catalogue, pickOf }
	}, [umaBannerData, supportBannerData])
}
