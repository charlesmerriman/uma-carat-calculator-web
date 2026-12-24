import { describe, expect, it } from "vitest"
import { cardFacts, growthFact, umaFacts, type CardFactsContext, type TileFact } from "../utils/encyclopediaFacts"
import type { CardPicks, UmaPicks } from "../utils/encyclopediaFilters"
import type { ReleaseDates } from "../utils/encyclopedia"
import type { CardEffectsData } from "../types/encyclopedia"
import type { AptitudeKey } from "../types/pvpTeam"
import { parseApiDate } from "../utils/dateFormat"

/** What a list tile says under its name (utils/encyclopediaFacts.ts). */

const DATES = new Map<number, ReleaseDates>([[1, { global: parseApiDate("2026-03-05T12:00:00Z")!.getTime(), jp: null }]])

/** Each line as text; an effect as its name and value. */
const said = (facts: TileFact[]) => facts.map((fact) => ("text" in fact ? fact.text : `${fact.type.name} ${fact.reading.value}`))

describe("umaFacts", () => {
	const uma = {
		id: 1,
		game_id: 100101,
		apt: { turf: 7, dirt: 6, short: 1, mile: 7, medium: null, long: 2, front: 8, pace: 6, late: 3, end: 1 } as Record<AptitudeKey, number | null>,
		growth: { speed: 20, wit: 10 },
	}
	const picks = (some: Partial<UmaPicks> = {}): UmaPicks => ({ aptitudes: [], growth: [], growthMatch: "all", years: [], ...some })
	const apt = (...keys: AptitudeKey[]) => keys.map((key) => ({ key, min: "4" }))

	it("says her own value for every pick, in the filter rows' order whatever order they were picked in", () => {
		const all = picks({ aptitudes: apt("front", "mile", "dirt"), growth: ["wit", "speed"], years: ["2026"] })
		expect(said(umaFacts(uma, "name", all, DATES))).toEqual(["Dirt B", "Mile A", "Front S", "Speed +20%", "Wit +10%", "2026/3/5"])
	})

	it("says nothing with nothing picked, by name", () => {
		expect(umaFacts(uma, "name", picks(), DATES)).toEqual([])
	})

	it("puts the sort's fact first, and never says it twice", () => {
		expect(said(umaFacts(uma, "apt_front", picks({ aptitudes: apt("dirt", "front") }), DATES))).toEqual(["Front S", "Dirt B"])
		expect(said(umaFacts(uma, "release", picks({ aptitudes: apt("dirt"), years: ["2026"] }), DATES))).toEqual(["2026/3/5", "Dirt B"])
		expect(said(umaFacts(uma, "game_id", picks({ years: ["2026"] }), DATES))).toEqual(["ID 100101", "2026/3/5"])
	})

	it("leaves out a stat she has no growth in, as 'any' lets through", () => {
		expect(said(umaFacts(uma, "name", picks({ growth: ["speed", "guts"], growthMatch: "any" }), DATES))).toEqual(["Speed +20%"])
		expect(growthFact(null, "speed")).toBeNull()
		expect(growthFact({ speed: 0 }, "speed")).toBeNull()
	})
})

describe("cardFacts", () => {
	const type = (id: number, name: string) => ({ type: id, name, format: "number" })
	const flat = (value: number) => [value, value, value, value, value]
	const EFFECTS: CardEffectsData = {
		types: [type(1, "Friendship"), type(15, "Race"), type(16, "Fan"), type(19, "Specialty")],
		cards: {
			"1": { caps: [30, 35, 40, 45, 50], effects: { "1": [20, 22, 25, 30, 35], "15": [5, 5, 8, 10, 10], "16": flat(0) }, unique: null },
		},
	}
	const GOLDS = [{ value: "velocity", label: "Speed" }, { value: "recovery", label: "Recovery" }, { value: "stat", label: "Stat boost" }]
	const card = { id: 1, game_id: 30001, gold_types: ["stat_speed", "velocity"] }
	const picks = (some: Partial<CardPicks> = {}): CardPicks => ({ effects: [], effectMatch: "all", golds: [], years: [], ...some })
	const context = (some: Partial<CardFactsContext> = {}): CardFactsContext => ({
		sort: "name", sortedEffect: null, limitBreak: 4, effects: EFFECTS, golds: GOLDS, dates: DATES, ...some,
	})

	it("says each picked effect at max limit break, in the game's order, then the date", () => {
		expect(said(cardFacts(card, picks({ effects: ["15", "1"], years: ["2026"] }), context()))).toEqual(["Friendship 35", "Race 10", "2026/3/5"])
	})

	it("says only the picked effects the card gives", () => {
		// Fan is 0 and Specialty absent: neither counts as given, as in the filter.
		expect(said(cardFacts(card, picks({ effects: ["1", "16", "19"], effectMatch: "any" }), context()))).toEqual(["Friendship 35"])
	})

	it("lets the sort's reading stand for the effect it sorts by, at the player's own limit break", () => {
		const byFriendship = { sort: "effect" as const, sortedEffect: EFFECTS.types[0] }
		const both = picks({ effects: ["1", "15"] })
		expect(said(cardFacts(card, both, context({ ...byFriendship, limitBreak: 0 })))).toEqual(["Friendship 20", "Race 10"])
		// Not owned: the sort reads nothing, and a max value would pass for the player's own.
		expect(said(cardFacts(card, both, context({ ...byFriendship, limitBreak: null })))).toEqual(["Race 10"])
	})

	it("puts the sorted effect first, picked or not", () => {
		const byRace = { sort: "effect" as const, sortedEffect: EFFECTS.types[1] }
		expect(said(cardFacts(card, picks({ effects: ["1", "15"] }), context(byRace)))).toEqual(["Race 10", "Friendship 35"])
		expect(said(cardFacts(card, picks(), context(byRace)))).toEqual(["Race 10"])
	})

	it("says which of several gold kinds the card gives, and nothing for one, which every tile would share", () => {
		expect(said(cardFacts(card, picks({ golds: ["stat", "recovery", "velocity"] }), context()))).toEqual(["Gold: Speed, Stat boost"])
		expect(cardFacts(card, picks({ golds: ["velocity"] }), context())).toEqual([])
	})

	it("says nothing of the effects until they land, and the id or date the list is sorted by", () => {
		expect(cardFacts(card, picks({ effects: ["1"] }), context({ effects: null }))).toEqual([])
		expect(said(cardFacts(card, picks({ years: ["2026"] }), context({ sort: "release" })))).toEqual(["2026/3/5"])
		expect(said(cardFacts(card, picks(), context({ sort: "game_id" })))).toEqual(["ID 30001"])
	})
})
