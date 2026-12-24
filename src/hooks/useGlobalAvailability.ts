/**
 * utils/globalAvailability.ts for a component: each uma's and card's standing
 * on Global today, from the banners and story events the /app load already
 * fetched. The rule is that file's; the dates are utils/cardRelease.ts's.
 *
 * The clock is read once, when the component mounts (the Rankings pattern):
 * a list open across midnight keeps the day it opened on. Only for code
 * behind the /app loading gate: it reads the clock, which a prerender never
 * may (frontend-ui.md).
 */

import { useMemo, useState } from "react"
import { useCalculatorData } from "../services/CalculatorContext"
import { cardReleases, type CardReleases } from "../utils/cardRelease"
import { globalAvailability, type GlobalAvailability } from "../utils/globalAvailability"
import type { CatalogueSupportCard, CatalogueUma } from "../types/pvpTeam"

export interface GlobalCheck {
	/** An uma outfit's standing on Global today. */
	uma: (uma: Pick<CatalogueUma, "id" | "on_global">) => GlobalAvailability
	/** A support card's. A placeholder stand-in ("your best SSR Speed card") is always out. */
	card: (card: Pick<CatalogueSupportCard, "id" | "on_global" | "placeholder">) => GlobalAvailability
	/** The first Global dates in ms, for a tag that says when a "soon" entry comes out. */
	releases: CardReleases
	/** The clock the answers were read at, in ms: a "soon" date before it is a predicted banner that has not come. */
	now: number
}

export function useGlobalAvailability(): GlobalCheck {
	const { umaBannerData, supportBannerData, storyEventData } = useCalculatorData()
	const [now] = useState(() => Date.now())
	return useMemo(() => {
		const releases = cardReleases(umaBannerData ?? [], supportBannerData ?? [], storyEventData ?? [])
		return {
			uma: (uma) => globalAvailability(releases.umas.get(uma.id), uma.on_global, now),
			card: (card) => (card.placeholder ? "global" : globalAvailability(releases.supports.get(card.id), card.on_global, now)),
			releases,
			now,
		}
	}, [umaBannerData, supportBannerData, storyEventData, now])
}
