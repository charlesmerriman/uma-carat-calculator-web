/**
 * What a Timeline card reads from the calculator besides its own row.
 *
 * The calculator's context is one object, made again whenever anything in it
 * changes, so a card that reads it draws again on every press of any Stage
 * button: a hundred cards for one (notes/code-improvements-plan.md, C13). The
 * Timeline reads it once and hands its cards this part, which changes only when
 * something in it did.
 *
 * WHAT A CARD READS MUST BE LISTED HERE, or it won't type-check. Leave the
 * staged banners out: a card gets its own marks as a prop (bannerCardStatus.ts).
 *
 * Outside the Timeline (a card drawn on its own) it falls back to the
 * calculator, and is null with neither.
 */

import { createContext, use } from "react"
import { CalculatorContext } from "../services/CalculatorContext"
import type { CalculatorContextType } from "../types"

export type TimelineCardData = Pick<
	CalculatorContextType,
	| "stepUpBannerData"
	| "supportBannerData"
	| "calculationConstants"
	| "characterNicknames"
	| "userStatsData"
	| "setUserStatsData"
	| "incomeLedger"
	| "fullIncomeLedger"
	| "championsMeetingRankData"
	| "leagueOfHeroesRankData"
>

export const TimelineCardDataContext = createContext<TimelineCardData | null>(null)

export function useTimelineCardData(): TimelineCardData | null {
	// `use` may stop at the first answer, where useContext would listen to both.
	return use(TimelineCardDataContext) ?? use(CalculatorContext) ?? null
}
