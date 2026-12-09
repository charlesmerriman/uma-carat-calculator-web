/**
 * The Guides tab's counting rules, one fixture for two implementations
 * (notes/rankings-public-plan.md): utils/guideRankings.ts here, and the api's
 * calculatorapi/rankings_guides.py, which counts for a free reader. The file
 * is the api's tests/fixtures/guide_rankings_parity.json, copied. When this
 * fails, the two have drifted: a free reader's ten would differ from a
 * supporter's under the same filters. Change a rule on both sides and both
 * copies together.
 */

import { describe, expect, it } from "vitest"
import type { RaceEvent } from "../types"
import type { PvpStyle } from "../types/pvpGuide"
import type { RankingGuide, RankingTier } from "../types/guideRankings"
import {
	RANKING_TIERS,
	countedDecks,
	countedGuides,
	guideQuery,
	openingQuery,
	rankCards,
	rankUmas,
	rowTotals,
	type GuideFilters,
} from "../utils/guideRankings"
import { formatPvpEvent, parsePvpEvent, refForRaceEvent } from "../utils/pvpEvent"
import FIXTURE from "./fixtures/guideRankingsParity.json"

const STYLES: PvpStyle[] = ["runaway", "front", "pace", "late", "end"]
const ref = (event: RaceEvent) => formatPvpEvent(refForRaceEvent(event))

// The calendar in date order: only an event's kind and id matter to the count.
const EVENTS = FIXTURE.events.map((value) => {
	const parsed = parsePvpEvent(value)!
	return { id: parsed.id, event_type: parsed.kind === "cm" ? "champions_meeting" : "league_of_heroes" } as RaceEvent
})
const eventOf = (value: string) => EVENTS.find((event) => ref(event) === value)!
const GUIDES = FIXTURE.guides as RankingGuide[]
const TYPES = new Map(Object.entries(FIXTURE.types).map(([card, type]) => [Number(card), type]))
const KNOWN = new Set(FIXTURE.known_umas)

type Case = (typeof FIXTURE.cases)[number]

/** A case's boxes, every box ticked where it says null. */
function filtersOf(fixtureCase: Case): GuideFilters {
	const every = {
		kinds: ["cm", "loh"],
		scenarios: [...new Set(GUIDES.map((guide) => guide.scenario))],
		styles: STYLES,
		tiers: RANKING_TIERS,
		cardTypes: [...new Set(TYPES.values())],
	}
	return {
		kinds: new Set((fixtureCase.kinds ?? every.kinds) as GuideFilters["kinds"] extends ReadonlySet<infer V> ? V[] : never),
		scenarios: new Set(fixtureCase.scenarios ?? every.scenarios),
		styles: new Set((fixtureCase.styles ?? every.styles) as PvpStyle[]),
		tiers: new Set((fixtureCase.tiers ?? every.tiers) as RankingTier[]),
		cardTypes: new Set(fixtureCase.types ?? every.cardTypes),
	}
}

describe("Guides counting parity with the server (fixtures/guideRankingsParity.json)", () => {
	it.each(FIXTURE.cases)("$name", (fixtureCase) => {
		const filters = filtersOf(fixtureCase)
		const window = fixtureCase.size === null ? { size: null } : { size: fixtureCase.size, from: eventOf(fixtureCase.from!) }
		const counted = countedGuides(EVENTS, { guides: GUIDES } as never, filters, window)
		const events = counted.map((entry) => entry.event)
		const expected = fixtureCase.expected
		expect(events.map(ref)).toEqual(expected.counted_events)
		expect(countedDecks(counted, filters)).toBe(expected.decks)

		const cards = rankCards(counted, filters, (card) => TYPES.get(card))
		expect(
			cards.map((rank) => {
				const totals = rowTotals(rank.appearances, events)
				return {
					card: rank.card, decks: rank.decks, borrows: rank.borrows, alternatives: rank.alternatives,
					share: Math.round(rank.share * 1e6) / 1e6, events: rank.events.map(ref),
					by_event: totals.byEvent.map(([event, count]) => [ref(event), count]),
					by_style: totals.byStyle, by_tier: totals.byTier, usage: totals.usage,
				}
			})
		).toEqual(expected.cards)

		const umas = rankUmas(counted, filters, (uma) => KNOWN.has(uma))
		expect(
			umas.map((rank) => {
				const totals = rowTotals(rank.appearances, events)
				return {
					uma: rank.uma, picks: rank.picks, share: Math.round(rank.share * 1e6) / 1e6, events: rank.events.map(ref),
					by_event: totals.byEvent.map(([event, count]) => [ref(event), count]),
					by_style: totals.byStyle, usage: totals.usage,
				}
			})
		).toEqual(expected.umas)
	})
})

describe("guideQuery", () => {
	const all: GuideFilters = filtersOf(FIXTURE.cases[0])

	it("sends only what differs from every box ticked, the window and the lens", () => {
		expect(guideQuery({ events: EVENTS, window: { size: null }, lens: "overall" })).toBe("events=cm-1%2Cloh-1%2Ccm-2%2Ccm-3")
		const query = new URLSearchParams(
			guideQuery({
				events: EVENTS,
				filters: { ...all, styles: new Set<PvpStyle>(["front"]), scenarios: new Set([11, null]) },
				defaults: all,
				window: { size: 3, from: EVENTS[1] },
				lens: "speed",
			})
		)
		expect(Object.fromEntries(query)).toEqual({
			events: "cm-1,loh-1,cm-2,cm-3", styles: "front", scenarios: "11,none", window: "3", from: "loh-1", lens: "speed",
		})
	})

	it("opens a free reader on the next five events from the running or next one, Beginner left out", () => {
		// A week apart from Nov 1; on Nov 5, cm-1 is over and loh-1 (Nov 8) is next.
		const dated = EVENTS.map((event, index) => {
			const start = Date.UTC(2026, 10, 1 + 7 * index)
			return { ...event, start_date: new Date(start).toISOString(), end_date: new Date(start + 2 * 86_400_000).toISOString() }
		})
		const now = new Date(Date.UTC(2026, 10, 5))
		expect(Object.fromEntries(new URLSearchParams(openingQuery(dated, now, "overall")))).toEqual({
			events: "cm-1,loh-1,cm-2,cm-3", tiers: "standard,whale,honorable,other", window: "5", from: "loh-1",
		})
		// No calendar at all: every guide, still without Beginner.
		expect(openingQuery([], now, "speed")).toBe("events=&tiers=standard%2Cwhale%2Chonorable%2Cother&lens=speed")
	})

	it("is the first request's query when nothing is changed", () => {
		const first = guideQuery({ events: EVENTS, window: { size: null }, lens: "overall" })
		expect(guideQuery({ events: EVENTS, filters: all, defaults: all, window: { size: null }, lens: "overall" })).toBe(first)
	})
})
