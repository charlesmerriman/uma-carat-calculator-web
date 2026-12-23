/**
 * When each uma or support card came out, for sorting by release date and the
 * Released filter: the Encyclopedia's lists and the card and uma pickers. From
 * the banners the calculator already loaded, else the first event that gives it
 * (a story chapter's reward uma, an event's free SSR), else, for a card, the
 * game's own date (an SR, an R: on no banner). None yet means undated.
 *
 * Never a rule about what may be picked: utils/encyclopedia.ts withGameDates.
 */

import { useMemo } from "react"
import { useCalculatorDataSafe } from "../services/CalculatorContext"
import type { CatalogueSupportCard } from "../types/pvpTeam"
import { allRateUps } from "../utils/bannerHelpers"
import { releaseDates, withEventDates, withGameDates, type ReleaseDates } from "../utils/encyclopedia"

const NO_CARDS: CatalogueSupportCard[] = []

/** `cards` is the catalogue's, for the game's own dates; it must be a stable array, and an uma list leaves it out. */
export function useEntryDates(pool: "uma" | "support", cards: readonly CatalogueSupportCard[] = NO_CARDS): Map<number, ReleaseDates> {
	const calculator = useCalculatorDataSafe()
	const umaBanners = calculator?.umaBannerData
	const cardBanners = calculator?.supportBannerData
	const storyEvents = calculator?.storyEventData
	return useMemo(
		() => pool === "uma"
			? withEventDates(releaseDates(umaBanners ?? [], (banner) => banner.umas), storyEvents ?? [])
			: withGameDates(withEventDates(releaseDates(cardBanners ?? [], allRateUps), storyEvents ?? [], (event) => event.cards), cards),
		[pool, umaBanners, cardBanners, storyEvents, cards]
	)
}
