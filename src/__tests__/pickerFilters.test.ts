import { describe, expect, it } from "vitest"
import type { CardEffectsData } from "../types/encyclopedia"
import type { ReleaseDates } from "../utils/encyclopedia"
import {
	NO_PICKS, entryPasses, pickerSorts, pickerTokens, sortEntries, withoutFilters,
	type PickerEntry, type PickerOffer, type PickerPicks, type PickerSort,
} from "../utils/pickerFilters"

/** What the card and uma pickers filter and sort by. The dialogs' own tests are PvpCardPicker and SelectorTargetPicker. */

const card = (id: number, name: string, more: Partial<PickerEntry> = {}): PickerEntry => ({
	id, name, cardType: "speed", rarity: 3, apt: null, ...more,
})
const dated = (global: string): ReleaseDates => ({ global: Date.parse(global), jp: null })
const row = (effects: Record<string, number>) => ({
	caps: [30, 35, 40, 45, 50], unique: null,
	effects: Object.fromEntries(Object.entries(effects).map(([type, value]) => [type, [1, 1, 1, 1, value]])),
})
const EFFECTS: CardEffectsData = {
	types: [{ type: 1, name: "Friendship Bonus", format: "percent" }, { type: 15, name: "Race Bonus", format: "percent" }],
	cards: { "1": row({ 1: 20, 15: 5 }), "2": row({ 1: 35 }) },
}
const OFFER: PickerOffer = {
	effects: [{ value: "1", label: "Friendship Bonus" }, { value: "15", label: "Race Bonus" }],
	golds: [{ value: "recovery", label: "Recovery" }],
	growth: [], years: [{ value: "2025", label: "2025" }],
}
const A = card(1, "Agnes Tachyon", { gold_types: ["recovery"] })
const B = card(2, "Biko Pegasus", { cardType: "wit", rarity: 2 })
const C = card(3, "Curren Chan", { cardType: null, rarity: null })
const ALL = [A, B, C]

const left = (picks: Partial<PickerPicks>, owned: { has: (id: number) => boolean } | null = null) =>
	ALL.filter((entry) => entryPasses("support", entry, { ...NO_PICKS, ...picks }, {
		offer: OFFER, dates: new Map([[1, dated("2025-07-01T22:00:00Z")]]), effects: EFFECTS, owned,
	})).map((entry) => entry.id)

describe("entryPasses", () => {
	it("passes everything while nothing is picked", () => {
		expect(left({})).toEqual([1, 2, 3])
	})

	it("takes any of one filter's picks, and all of the filters", () => {
		expect(left({ types: ["speed", "wit"] })).toEqual([1, 2])
		expect(left({ types: ["speed", "wit"], rarities: ["2"] })).toEqual([2])
	})

	it("reads a blank rarity as SSR", () => {
		expect(left({ rarities: ["3"] })).toEqual([1, 3])
	})

	it("combines effects as asked: all of them, or any", () => {
		expect(left({ effects: ["1", "15"] })).toEqual([1])
		expect(left({ effects: ["1", "15"], effectMatch: "any" })).toEqual([1, 2])
	})

	it("filters by gold skill and by release year", () => {
		expect(left({ golds: ["recovery"] })).toEqual([1])
		expect(left({ years: ["2025"] })).toEqual([1])
	})

	it("ignores a remembered pick the list doesn't offer", () => {
		expect(left({ golds: ["gone"], years: ["1999"] })).toEqual([1, 2, 3])
	})

	it("filters by the Collection only when there is one", () => {
		expect(left({ owned: "owned" }, new Set([2]))).toEqual([2])
		expect(left({ owned: "missing" }, new Set([2]))).toEqual([1, 3])
		expect(left({ owned: "owned" })).toEqual([1, 2, 3])
	})
})

describe("sortEntries", () => {
	const order = (sort: PickerSort, reversed = false, arrivesBy: "name" | "release" = "name", list = ALL) =>
		sortEntries(list, {
			sort, reversed, arrivesBy, recommended: new Set([2]), dates: new Map(), effects: EFFECTS, effectType: 1,
		}).map((entry) => entry.id)

	it("leaves the order the list arrived in alone, or turns it round", () => {
		const arrived = [C, A, B]
		expect(order("release", false, "release", arrived)).toEqual([3, 1, 2])
		expect(order("release", true, "release", arrived)).toEqual([2, 1, 3])
		expect(order("name", false, "release", arrived)).toEqual([1, 2, 3])
	})

	it("keeps the picks first both ways round", () => {
		expect(order("recommended")).toEqual([2, 1, 3])
		expect(order("recommended", true)).toEqual([2, 3, 1])
	})

	it("reads an effect at max limit break, a card without it last both ways", () => {
		expect(order("effect")).toEqual([2, 1, 3])
		expect(order("effect", true)).toEqual([1, 2, 3])
	})

	it("never changes the list it was given", () => {
		const list = [...ALL]
		order("name", true, "name", list)
		expect(list).toEqual(ALL)
	})
})

describe("the menu and the tokens", () => {
	it("offers Recommended only with picks, and an effect only for cards that have them", () => {
		const values = (...args: Parameters<typeof pickerSorts>) => pickerSorts(...args).map((option) => option.value)
		expect(values("support", { recommended: true, effects: true, aptitudes: false })).toEqual(["recommended", "name", "release", "effect"])
		expect(values("support", { recommended: false, effects: false, aptitudes: false })).toEqual(["name", "release"])
		expect(values("uma", { recommended: false, effects: true, aptitudes: true })).toContain("apt_mile")
		expect(values("uma", { recommended: false, effects: true, aptitudes: false })).toEqual(["name", "release"])
	})

	it("counts only what is behind the Filters button", () => {
		const count = (pool: "uma" | "support", picks: Partial<PickerPicks>) => pickerTokens(pool, { ...NO_PICKS, ...picks }, OFFER, () => {}, false)
		expect(count("support", { types: ["speed"], golds: ["recovery"], effects: ["1"] })).toMatchObject({ folded: 2 })
		const uma = count("uma", { aptitudes: ["mile", "turf"], stars: ["3"] })
		expect(uma.tokens).toHaveLength(3)
		expect(uma.folded).toBe(2)
	})

	it("keeps the order when the filters are reset", () => {
		expect(withoutFilters({ ...NO_PICKS, types: ["wit"], sort: "effect", effect: "15", reversed: true })).toEqual({
			...NO_PICKS, sort: "effect", effect: "15", reversed: true,
		})
	})
})
