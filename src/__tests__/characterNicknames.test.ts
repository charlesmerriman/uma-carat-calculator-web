import { describe, expect, it } from "vitest"
import { nicknamesOf } from "../utils/characterNicknames"
import { filterCards, filterUmas, searchMatches } from "../utils/encyclopedia"
import { shownVeterans, NO_FILTER } from "../utils/veteranList"
import type { CatalogueSupportCard, CatalogueUma } from "../types/pvpTeam"
import type { TrainedUma } from "../types/trainedUma"

const MAP = { "1007": ["Golshi", "Gold Shit"] }

describe("nicknamesOf", () => {
	it("gives a character's nicknames by her id", () => {
		expect(nicknamesOf(1007, MAP)).toEqual(["Golshi", "Gold Shit"])
	})

	it("gives none with no id, no entry, or no map (an older API)", () => {
		expect(nicknamesOf(null, MAP)).toEqual([])
		expect(nicknamesOf(1001, MAP)).toEqual([])
		expect(nicknamesOf(1007, undefined)).toEqual([])
	})
})

describe("the Encyclopedia lists find a character by a nickname", () => {
	const umas = [
		{ id: 1, name: "Gold Ship", title: "[Red Strife]", game_id: 100701, character_id: 1007, on_global: true, rarity: 3 },
		{ id: 2, name: "Special Week", title: "", game_id: 100101, character_id: 1001, on_global: true, rarity: 3 },
	] as unknown as CatalogueUma[]
	const cards = [
		{ id: 9, name: "Gold Ship", title: "[Breakfast]", game_id: 30005, character_id: 1007, on_global: true, rarity: 3, card_type: "speed" },
	] as unknown as CatalogueSupportCard[]

	it("matches every outfit and card of hers, and nobody else", () => {
		expect(filterUmas(umas, "golshi", "all", [], MAP).map((uma) => uma.id)).toEqual([1])
		expect(filterCards(cards, "golshi", [], [], "all", MAP).map((card) => card.id)).toEqual([9])
	})

	it("matches names alone without the map", () => {
		expect(filterUmas(umas, "golshi", "all", [])).toEqual([])
		expect(searchMatches("gold", "Gold Ship", [100701])).toBe(true)
	})
})

describe("the veterans list finds an outfit's nickname", () => {
	it("reads the nicknames beside the name, label and memo", () => {
		const veterans = [{ id: 1, uma: 1, label: "", memo: "", apt: {}, rank_score: null }, { id: 2, uma: 2, label: "", memo: "", apt: {}, rank_score: null }] as unknown as TrainedUma[]
		const shown = shownVeterans(veterans, { ...NO_FILTER, query: "golshi" }, (uma) => (uma === 1 ? "Gold Ship" : "Special Week"), (uma) =>
			uma === 1 ? MAP["1007"] : [],
		)
		expect(shown.map((veteran) => veteran.id)).toEqual([1])
	})
})
