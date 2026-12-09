/**
 * The Rankings page's Guide rankings counting (notes/rankings-page-plan.md):
 * how often the PvP guides use each support card and uma, the source Google
 * Sheet's "Number of Times Each Card Appears in the PvP Recommendations"
 * table brought over with its filters one to one (Henry, 2026-10-27), plus
 * our event window. Pure, so the rules live here and nowhere else; the
 * server (GET /rankings/guides) sends rows and decides nothing.
 *
 * THE RULES
 *   - Which guides: the event window first (every guide, or the next N
 *     events with a guide from a picked one), then the sheet's tick boxes:
 *     CM / LoH, and scenario ("Not set" for a guide without one). The page
 *     opens on the next five events, every deck tier but Beginner and every
 *     scenario but the past ones (openingFilters); a token's x or Reset
 *     ticks every box.
 *   - Within a guide: strategy (running style) and deck tier (Beginner,
 *     Standard, Whale, Honorable Mentions, other one-off decks) pick the
 *     decks; card type picks the cards.
 *   - Score = times used (the sheet's "# of Use"). A card counts once per
 *     deck it is in, as the main pick or as the borrowed card (owner:
 *     borrows count, shown as "N borrowed"). An "or X" alternative never
 *     counts. An uma counts once per guide and style that recommends her,
 *     whatever her stars (owner, 2026-10-27: "times recommended", not summed
 *     stars).
 *   - Shares: a card's decks over every deck counted (any card type: "in 31%
 *     of decks"), an uma's picks over every guide-and-style counted.
 *   - Ties: more events first, then first seen (stable).
 */

import type { RaceEvent } from "../types"
import type { PvpStyle } from "../types/pvpGuide"
import type { GuideRankingsPayload, LimitedGuideRank, RankingGuide, RankingRole, RankingTier } from "../types/guideRankings"
import { formatPvpEvent, refForRaceEvent, sameEvent, type PvpEventKind } from "./pvpEvent"
import { defaultPvpEvent, hasEnded } from "./pvpGuide"

export const RANKING_TIERS: readonly RankingTier[] = ["beginner", "standard", "whale", "honorable", "other"]
/** The event window's sizes after "All guides". */
export const WINDOW_SIZES = [3, 5, 10] as const

/** The scenario tick box for a guide whose editor set none. */
export const NO_SCENARIO = null

export interface GuideFilters {
	kinds: ReadonlySet<PvpEventKind>
	/** Scenario ids, and NO_SCENARIO for "Not set". */
	scenarios: ReadonlySet<number | null>
	styles: ReadonlySet<PvpStyle>
	tiers: ReadonlySet<RankingTier>
	/** Catalogue card types ("speed", "friend", ...). Cards only. */
	cardTypes: ReadonlySet<string>
}

/** Every guide, or the next `size` events with a guide counted from `from` (included). */
export type EventWindow = { size: null } | { size: number; from: RaceEvent }

/** A guide paired with its event. */
export interface CountedGuide {
	event: RaceEvent
	guide: RankingGuide
}

/** Where a card or uma was counted: one row per deck (card) or per style (uma). */
export interface RankingAppearance {
	event: RaceEvent
	style: PvpStyle
	/** The deck's tier for a card; null for an uma. */
	tier: RankingTier | null
	role: RankingRole | null
}

/**
 * What an opened row draws: its count split by event, strategy and deck tier
 * (alternatives out), and its use per counted event. Built from appearances
 * for a supporter (rowTotals), sent as totals for a free reader (the server
 * never sends a free reader the decks behind them).
 */
export interface RowTotals {
	byEvent: Array<[RaceEvent, number]>
	byStyle: Array<[PvpStyle, number]>
	byTier: Array<[RankingTier, number]>
	usage: number[]
}

export interface CardRank {
	card: number
	/** Decks it is the main pick or the borrowed card in. */
	decks: number
	/** Of those, how many as the borrowed card. */
	borrows: number
	/** Decks that name it only as an "or X" alternative. Not counted. */
	alternatives: number
	/** decks / every deck counted, 0 to 1. */
	share: number
	events: RaceEvent[]
	appearances: RankingAppearance[]
	/** A free reader's rank: the server's totals, with no appearances behind them. */
	totals?: RowTotals
}

export interface UmaRank {
	uma: number
	/** Guides and styles that recommend her. */
	picks: number
	/** picks / every guide-and-style counted, 0 to 1. */
	share: number
	events: RaceEvent[]
	appearances: RankingAppearance[]
	/** A free reader's rank: the server's totals, with no appearances behind them. */
	totals?: RowTotals
}

/** Every box ticked: what "absent" means on the wire, and what a token's x and Reset go back to. */
export function allFilters(payload: Pick<GuideRankingsPayload, "scenarios">, styles: readonly PvpStyle[], cardTypes: readonly string[]): GuideFilters {
	return {
		kinds: new Set<PvpEventKind>(["cm", "loh"]),
		scenarios: new Set<number | null>([...payload.scenarios.map((scenario) => scenario.id), NO_SCENARIO]),
		styles: new Set(styles),
		tiers: new Set(RANKING_TIERS),
		cardTypes: new Set(cardTypes),
	}
}

/** The window the page opens on: the next five events from the running or next one (Henry, board, 2026-11-30). */
export const OPENING_WINDOW = 5
/** The deck tiers the page opens on: Beginner decks left out (Henry, board, 2026-11-30). */
export const OPENING_TIERS: readonly RankingTier[] = RANKING_TIERS.filter((tier) => tier !== "beginner")

/** A guided event and its guide's scenario (NO_SCENARIO when unset). */
export interface GuidedScenario {
	event: RaceEvent
	scenario: number | null
}

/**
 * The filters the page opens on, before the reader changes anything (Henry,
 * board, 2026-11-30): every box, less Beginner decks and the past scenarios.
 * A past scenario is one with guides, every one of them for an event that
 * has ended: Pisces Cup's builds stop counting once it's over. A scenario no
 * guide names stays ticked (nothing about it is past). With no guide ahead at
 * all, every scenario stays ticked: nothing is current to keep.
 *
 * Past events themselves need no box: the opening window starts at the
 * running or next event (OPENING_WINDOW), so an ended event's guide is out of
 * it, and "All" or an earlier start is the reader's own choice.
 */
export function openingFilters(all: GuideFilters, guided: readonly GuidedScenario[], now: Date): GuideFilters {
	const named = new Set<number | null>()
	const live = new Set<number | null>()
	for (const { event, scenario } of guided) {
		named.add(scenario)
		if (!hasEnded(event, now)) live.add(scenario)
	}
	const current = [...all.scenarios].filter((scenario) => !named.has(scenario) || live.has(scenario))
	return {
		...all,
		scenarios: live.size > 0 ? new Set(current) : all.scenarios,
		tiers: new Set([...all.tiers].filter((tier) => OPENING_TIERS.includes(tier))),
	}
}

/**
 * A free reader's first request (before any answer says which scenarios are
 * past): the opening window from the calendar's running or next event, and
 * the opening tiers. The page then sends its scenarios too, once it knows
 * them (openingFilters), as one more request with the same counts.
 */
export function openingQuery(events: RaceEvent[], now: Date, lens: string): string {
	const from = defaultPvpEvent(events, now)
	return guideQuery({
		events,
		filters: { tiers: new Set(OPENING_TIERS) },
		defaults: { tiers: new Set(RANKING_TIERS) },
		window: from === null ? { size: null } : { size: OPENING_WINDOW, from },
		lens,
	})
}

/** Whether any guide has no scenario, so "Not set" is worth a box. */
export function hasUnsetScenario(payload: GuideRankingsPayload): boolean {
	return payload.guides.some((guide) => guide.scenario === NO_SCENARIO)
}

/** The events that have a guide, in `events`' (date) order: what the window's picker offers. */
export function eventsWithGuide(events: RaceEvent[], payload: GuideRankingsPayload): RaceEvent[] {
	return events.filter((event) => payload.guides.some((guide) => guideIsFor(guide, event)))
}

function guideIsFor(guide: RankingGuide, event: RaceEvent): boolean {
	return sameEvent({ kind: guide.kind, id: guide.event }, refForRaceEvent(event))
}

/**
 * The guides counted, in event order: those that pass the event-level boxes
 * (CM / LoH, scenario), cut to the window. The window counts events that
 * pass, so "Next 5" with LoH unticked is the next five CMs. A guide whose
 * event the calendar doesn't list (no dates yet) can't be placed, so it is
 * left out.
 */
export function countedGuides(
	events: RaceEvent[],
	payload: GuideRankingsPayload,
	filters: Pick<GuideFilters, "kinds" | "scenarios">,
	window: EventWindow
): CountedGuide[] {
	const start = window.size === null ? 0 : events.indexOf(window.from)
	if (start === -1) return []
	const counted = events.slice(start).flatMap((event) => {
		const guide = payload.guides.find((candidate) => guideIsFor(candidate, event))
		if (!guide || !filters.kinds.has(guide.kind) || !filters.scenarios.has(guide.scenario)) return []
		return [{ event, guide }]
	})
	return window.size === null ? counted : counted.slice(0, window.size)
}

/** The decks counted: those whose style and tier pass, whatever their cards. A card's share is out of this. */
export function countedDecks(guides: CountedGuide[], filters: Pick<GuideFilters, "styles" | "tiers">): number {
	const decks = new Set<number>()
	for (const { guide } of guides) {
		for (const row of guide.cards) {
			if (filters.styles.has(row.style) && filters.tiers.has(row.tier)) decks.add(row.deck)
		}
	}
	return decks.size
}

/**
 * Support cards, most decks first. `typeOf` is the catalogue's card type,
 * undefined for a card it doesn't list (dropped).
 */
export function rankCards(
	guides: CountedGuide[],
	filters: Pick<GuideFilters, "styles" | "tiers" | "cardTypes">,
	typeOf: (card: number) => string | null | undefined
): CardRank[] {
	const ranks = new Map<number, CardRank>()
	for (const { event, guide } of guides) {
		for (const row of guide.cards) {
			if (!filters.styles.has(row.style) || !filters.tiers.has(row.tier)) continue
			const type = typeOf(row.card)
			if (type === undefined || type === null || !filters.cardTypes.has(type)) continue
			let rank = ranks.get(row.card)
			if (!rank) {
				rank = { card: row.card, decks: 0, borrows: 0, alternatives: 0, share: 0, events: [], appearances: [] }
				ranks.set(row.card, rank)
			}
			if (row.role === "alt") rank.alternatives += 1
			else {
				rank.decks += 1
				if (row.role === "borrow") rank.borrows += 1
				if (!rank.events.includes(event)) rank.events.push(event)
			}
			rank.appearances.push({ event, style: row.style, tier: row.tier, role: row.role })
		}
	}
	// An alternative alone doesn't put a card on the list.
	const decks = countedDecks(guides, filters)
	return [...ranks.values()]
		.filter((rank) => rank.decks > 0)
		.map((rank) => ({ ...rank, share: rank.decks / decks }))
		.sort((a, b) => b.decks - a.decks || b.events.length - a.events.length)
}

/** Umas, most picks first. `known` drops one the catalogue doesn't list. */
export function rankUmas(
	guides: CountedGuide[],
	filters: Pick<GuideFilters, "styles">,
	known: (uma: number) => boolean = () => true
): UmaRank[] {
	const ranks = new Map<number, UmaRank>()
	// "guide index:style", each a list of recommended umas: the share's denominator.
	const sections = new Set<string>()
	guides.forEach(({ event, guide }, index) => {
		for (const row of guide.umas) {
			if (!filters.styles.has(row.style)) continue
			sections.add(`${index}:${row.style}`)
			if (!known(row.uma)) continue
			let rank = ranks.get(row.uma)
			if (!rank) {
				rank = { uma: row.uma, picks: 0, share: 0, events: [], appearances: [] }
				ranks.set(row.uma, rank)
			}
			rank.picks += 1
			if (!rank.events.includes(event)) rank.events.push(event)
			rank.appearances.push({ event, style: row.style, tier: null, role: null })
		}
	})
	return [...ranks.values()]
		.map((rank) => ({ ...rank, share: rank.picks / sections.size }))
		.sort((a, b) => b.picks - a.picks || b.events.length - a.events.length)
}

/**
 * How a pick's count splits by event, style or tier, as [key, count] in the
 * order first seen, alternatives left out like the count. What an opened row
 * shows in place of every deck listed (owner, 2026-10-27: "how many times,
 * not every single one").
 */
export function breakdown<K>(appearances: RankingAppearance[], keyOf: (appearance: RankingAppearance) => K): Array<[K, number]> {
	const totals = new Map<K, number>()
	for (const appearance of appearances) {
		if (appearance.role === "alt") continue
		const key = keyOf(appearance)
		totals.set(key, (totals.get(key) ?? 0) + 1)
	}
	return [...totals.entries()]
}

/**
 * A pick's use across every counted event, oldest first: what an opened
 * row's sparkline draws (owner, 2026-10-28: the whole window, so the Events
 * filter decides the span; "the last ten" showed only far-future guides).
 * `events` is the counted guides' events in event order (countedGuides), so
 * the window and the tick boxes apply; an event where the pick isn't used is
 * a 0, never skipped. A card counts its decks there (alternatives out, like
 * the count); an uma her picks.
 */
export function usageByEvent(appearances: RankingAppearance[], events: RaceEvent[]): number[] {
	return events.map((event) => appearances.filter((appearance) => appearance.event === event && appearance.role !== "alt").length)
}

/** An opened row's totals from its appearances (the supporter's path; RowTotals). */
export function rowTotals(appearances: RankingAppearance[], events: RaceEvent[]): RowTotals {
	return {
		byEvent: breakdown(appearances, (appearance) => appearance.event),
		byStyle: breakdown(appearances, (appearance) => appearance.style),
		byTier: breakdown(appearances, (appearance) => appearance.tier ?? "other"),
		usage: usageByEvent(appearances, events),
	}
}

/**
 * A free reader's rank as the page's own (backend rankings_guides.py `_sent`),
 * its event refs read against the calendar. An event the calendar doesn't
 * list is dropped, as countedGuides drops its guide.
 */
function limitedTotals(rank: LimitedGuideRank, eventOf: (ref: string) => RaceEvent | undefined): Pick<CardRank, "events" | "appearances" | "totals"> {
	const known = <T,>(pairs: Array<[string, T]>) =>
		pairs.flatMap(([ref, value]): Array<[RaceEvent, T]> => {
			const event = eventOf(ref)
			return event ? [[event, value]] : []
		})
	return {
		events: rank.events.flatMap((ref) => eventOf(ref) ?? []),
		appearances: [],
		totals: { byEvent: known(rank.by_event), byStyle: rank.by_style, byTier: rank.by_tier, usage: rank.usage },
	}
}

export function limitedCardRank(rank: LimitedGuideRank & { card: number }, eventOf: (ref: string) => RaceEvent | undefined): CardRank {
	return {
		card: rank.card,
		decks: rank.decks ?? 0,
		borrows: rank.borrows ?? 0,
		alternatives: rank.alternatives ?? 0,
		share: rank.share,
		...limitedTotals(rank, eventOf),
	}
}

export function limitedUmaRank(rank: LimitedGuideRank & { uma: number }, eventOf: (ref: string) => RaceEvent | undefined): UmaRank {
	return { uma: rank.uma, picks: rank.picks ?? 0, share: rank.share, ...limitedTotals(rank, eventOf) }
}

const FILTER_PARAMS: Array<[keyof GuideFilters, string]> = [
	["kinds", "kinds"],
	["scenarios", "scenarios"],
	["styles", "styles"],
	["tiers", "tiers"],
	["cardTypes", "types"],
]

/**
 * A free reader's Guides request (backend rankings_guides.parse): the
 * calendar's order as `events`, and each filter only when it differs from
 * every box ticked (absent means all), the window, the lens. Without
 * `filters` every box is ticked; a filter left out of a partial `filters`
 * is too (openingQuery's tiers alone).
 */
export function guideQuery({ events, filters, defaults, window, lens }: {
	events: RaceEvent[]
	filters?: Partial<GuideFilters>
	defaults?: Partial<GuideFilters>
	window: EventWindow
	lens: string
}): string {
	const params = new URLSearchParams()
	params.set("events", events.map((event) => formatPvpEvent(refForRaceEvent(event))).join(","))
	if (filters && defaults) {
		for (const [key, param] of FILTER_PARAMS) {
			const now = filters[key] as ReadonlySet<string | number | null> | undefined
			const all = defaults[key] as ReadonlySet<string | number | null> | undefined
			if (!now || !all) continue
			if (now.size === all.size && [...now].every((value) => all.has(value))) continue
			params.set(param, [...now].map((value) => (value === NO_SCENARIO ? "none" : String(value))).join(","))
		}
	}
	if (window.size !== null) {
		params.set("window", String(window.size))
		params.set("from", formatPvpEvent(refForRaceEvent(window.from)))
	}
	if (lens !== "overall") params.set("lens", lens)
	return params.toString()
}

/** "29%": a share for the tables, whole percent, "<1%" rather than a misleading 0. */
export function formatShare(share: number): string {
	if (share > 0 && share < 0.005) return "<1%"
	return `${Math.round(share * 100)}%`
}
