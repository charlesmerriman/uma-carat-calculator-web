/**
 * GET /rankings/guides (backend views/rankings.py): every pick in the
 * published guides, as rows, built at most once every half day.
 * utils/guideRankings.ts does the counting.
 */

import type { PvpStyle } from "./pvpGuide"
import type { PvpEventKind } from "../utils/pvpEvent"
import { isLimited, type LimitedTag } from "./rankingsTabs"

/**
 * A deck's tier, from its label: the three every guide keeps, the honorable
 * mention deck most guides add, and "other" for one-off decks named for
 * their idea ("Xoguri pace").
 */
export type RankingTier = "beginner" | "standard" | "whale" | "honorable" | "other"

/** A slot's part in its deck: the card, the borrowed card (counted like it), or an "or X" alternative (not counted). */
export type RankingRole = "main" | "borrow" | "alt"

export interface RankingCardRow {
	card: number
	/** The deck's id: what a card's share counts decks by. */
	deck: number
	style: PvpStyle
	tier: RankingTier
	role: RankingRole
}

export interface RankingUmaRow {
	uma: number
	style: PvpStyle
	stars: number
}

export interface RankingGuide {
	kind: PvpEventKind
	/** The event's id, as in champions_meeting_data / league_of_heroes_event_data. */
	event: number
	/** The training scenario the guide's builds are for; null when the editor hasn't set one. */
	scenario: number | null
	cards: RankingCardRow[]
	umas: RankingUmaRow[]
}

export interface RankingScenario {
	id: number
	name: string
}

/**
 * A pick as the server counted it for a free reader (backend
 * rankings_guides.py `_sent`): its figures, and an opened row's totals as
 * [key, count] in the order first seen, never the decks themselves.
 * Events are refs ("cm-21").
 */
export interface LimitedGuideRank {
	decks?: number
	borrows?: number
	alternatives?: number
	/** An uma's score. Absent from an api older than 2026-12-27, which ranks by `picks` (umaScore). */
	stars?: number
	picks?: number
	share: number
	events: string[]
	by_event: Array<[string, number]>
	by_style: Array<[PvpStyle, number]>
	by_tier: Array<[RankingTier, number]>
	/** Decks (a card) or stars (an uma) per counted event, in `counted_events`' order, 0 where unused. */
	usage: number[]
}

/**
 * GET /rankings/guides for a reader without early access (backend
 * rankings_guides.py): the server's count under the reader's filters, sent
 * in the query string, the top ten of each list, never the rows. Under 30
 * counted decks it is `too_narrow` and sends no rows (one strategy, one tier
 * and one guide is a single deck).
 */
export interface LimitedGuideRankings {
	generated_at: string
	limited: true
	scenarios: RankingScenario[]
	/** Event refs with a guide, and those whose guide names no scenario. */
	guided: string[]
	unset: string[]
	/**
	 * Each guided event's scenario (null when unset), for the opening scenario
	 * boxes. Optional: an api deployed before it sends none, and then every
	 * scenario opens ticked.
	 */
	guide_scenarios?: Record<string, number | null>
	/** The filter menus' counts over every guide ("none": no scenario). */
	menu_counts: {
		kinds: Partial<Record<PvpEventKind, number>>
		scenarios: Record<string, number>
		tiers: Partial<Record<RankingTier, number>>
		styles: Partial<Record<PvpStyle, number>>
	}
	counted_events: string[]
	decks: number
	scenario_count: number
	too_narrow: boolean
	/** How many picks each lens holds (the lens buttons' counts). */
	lens_counts: Record<string, number>
	/** The overall ten (the search's "#N overall"), the lens's ten, the umas' ten. */
	cards: Array<LimitedGuideRank & { card: number }>
	lens_cards: Array<LimitedGuideRank & { card: number }>
	umas: Array<LimitedGuideRank & { uma: number }>
	/** Last week's order under the same filters, the sent rows only (null elsewhere). */
	previous: { generated_at: string; cards: (number | null)[]; umas: (number | null)[] } | null
}

/** GET /rankings/guides narrowed by the server's tag (rankingsTabs.ts isLimited), never by shape. */
export function isLimitedGuides(answer: GuideRankingsPayload | LimitedGuideRankings): answer is LimitedGuideRankings {
	return isLimited(answer)
}

/** Early access's answer: never tagged `limited` (types/rankingsTabs.ts isLimited). */
export interface GuideRankingsPayload extends LimitedTag {
	/** When the server built this payload (ISO 8601). It rebuilds at most once every half day. */
	generated_at: string
	/** The scenarios some guide names, in release order. */
	scenarios: RankingScenario[]
	guides: RankingGuide[]
	/**
	 * The guide rows as they stood at the start of the week (the server's
	 * RankingsSnapshot), counted with the filters on screen for rank
	 * movement. Null before a first snapshot; absent before api #193.
	 */
	previous?: { generated_at: string; guides: RankingGuide[] } | null
}
