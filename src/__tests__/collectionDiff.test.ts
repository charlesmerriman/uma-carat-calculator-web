import { describe, expect, it } from "vitest"
import type { TrainedUma } from "../types/trainedUma"
import { cardsKey, compareCards, compareUmas, compareVeterans, describeChanges, isNews, sharesVeteran, umasKey, veteransKey } from "../utils/gameImport/collectionDiff"
import { makeCollectionWork } from "../utils/gameImport/collectionWork"
import { readOwnedCards, readOwnedUmas } from "../utils/gameImport/umadumpRoster"
import { readVeteranFile } from "../utils/gameImport/umadumpVeterans"

/**
 * What the umadump files change in the Collection
 * (utils/gameImport/collectionDiff.ts), and the worker's guards against a file
 * that would empty it (collectionWork.ts). Every row here is made up.
 */

const UMAS = new Map([[100601, 41], [100401, 42]])
const CARDS = new Map([[30028, 9], [30034, 10]])
const SKILLS = new Map([[100061, 7], [200331, 9]])

const row = (trained_chara_id: number, extra: Record<string, unknown> = {}) => ({
	viewer_id: 1, trained_chara_id, card_id: 100601, speed: 1200, stamina: 800, power: 1000, guts: 400, wiz: 900, rank_score: 15210, rank: 12,
	proper_ground_turf: 8, running_style: 3, memo: "Ace", is_locked: 1, icon_type: 4, create_time: "2026-10-01 12:00:00",
	skill_array: [{ skill_id: 200331, level: 1 }, { skill_id: 100061, level: 4 }, { skill_id: 999, level: 1 }],
	...extra,
})
const file = (...rows: Array<Record<string, unknown>>) => {
	const result = readVeteranFile(rows, UMAS, SKILLS)
	if (!result.ok) throw new Error(result.error)
	return result.veterans
}
const NO_APT = { turf: 8, dirt: null, short: null, mile: null, medium: null, long: null, front: null, pace: null, late: null, end: null }
/** `row(import_key)` as GET /trained-umas serves her after an import. */
const held = (import_key: number, extra: Partial<TrainedUma> = {}): TrainedUma => ({
	id: import_key + 500, uma: 41, label: "", note: "", speed: 1200, stamina: 800, power: 1000, guts: 400, wit: 900, apt: NO_APT,
	skills: [{ skill: 7, level: 4 }, { skill: 9, level: 1 }], rank_score: 15210, rank_grade: 12, source: "import", import_key,
	missing_from_import: false, memo: "Ace", is_locked: true, favorite_icon: 5, is_borrowed: false, running_style: 3, spark_upgrades: 0,
	trained_at: "2026-10-01T12:00:00Z", has_game_data: true, created_at: "", updated_at: "", ...extra,
})
const compare = (rows: Array<Record<string, unknown>>, account: TrainedUma[], unticked: number[] = []) => {
	const { tickedSince, ...changes } = compareVeterans(file(...rows), account, new Set(unticked))
	return { ...changes, tickedSince }
}
const none = { added: 0, gone: 0, changed: 0, tickedSince: [] }

describe("veterans", () => {
	it("finds nothing when the account holds what the file says", () => {
		expect(compare([row(12)], [held(12, { label: "Mine", note: "kept" })])).toEqual(none)
	})

	it("counts the new, the gone and the changed", () => {
		expect(compare([row(12), row(13), row(14, { memo: "Now 2nd" })], [held(12), held(14), held(15)])).toEqual({ ...none, added: 1, gone: 1, changed: 1 })
	})

	it.each([
		["a lock", { is_locked: 0 }],
		["another favorite icon", { icon_type: 5 }],
		["a skill level", { skill_array: [{ skill_id: 100061, level: 5 }, { skill_id: 200331, level: 1 }] }],
		["an aptitude", { proper_ground_dirt: 3 }],
		["an upgraded spark", { factor_extend_array: [{ position_id: 1, base_factor_id: 201, factor_id: 203 }] }],
	])("sees %s", (_what, extra) => {
		expect(compare([row(12, extra)], [held(12)])).toEqual({ ...none, changed: 1 })
	})

	it("looks only at imported veterans, never at one from anywhere else", () => {
		const manual = held(12, { source: "manual", import_key: null })
		// A source to come, with no number of the game's.
		const lookup = held(13, { source: "lookup" as TrainedUma["source"], import_key: null })
		expect(compare([row(12)], [manual, lookup])).toEqual({ ...none, added: 1 })
		expect(compare([row(12)], [held(12), manual, lookup])).toEqual(none)
	})

	it("doesn't count one kept for a logged run as gone again, and has her new when she is back", () => {
		const kept = held(12, { missing_from_import: true })
		expect(compare([row(13)], [held(13), kept])).toEqual(none)
		expect(compare([row(12), row(13)], [held(13), kept])).toEqual({ ...none, added: 1 })
	})

	it("takes a number under another outfit or training time for another veteran", () => {
		expect(compare([row(12)], [held(12, { uma: 42 })])).toEqual({ ...none, added: 1, gone: 1 })
		expect(compare([row(12)], [held(12, { trained_at: "2025-01-01T00:00:00Z" })])).toEqual({ ...none, added: 1, gone: 1 })
	})

	it("agrees with a training time it doesn't know, and an import would fill it in", () => {
		expect(compare([row(12)], [held(12, { trained_at: null })])).toEqual({ ...none, changed: 1 })
		expect(compare([row(12, { create_time: "" })], [held(12)])).toEqual(none)
	})

	it("prefers the current one when two share a number", () => {
		const kept = held(12, { id: 900, missing_from_import: true, trained_at: null })
		expect(compare([row(12)], [kept, held(12)])).toEqual(none)
		expect(compare([row(12)], [held(12), kept])).toEqual(none)
	})

	it("passes over one left unticked, until the account holds her", () => {
		expect(compare([row(12), row(13)], [held(12)], [13])).toEqual(none)
		expect(compare([row(12), row(13)], [held(12), held(13, { missing_from_import: true })], [13])).toEqual(none)
		expect(compare([row(12), row(13)], [held(12), held(13)], [13])).toEqual({ ...none, tickedSince: [13] })
	})
})

describe("whose veterans, without an id", () => {
	const old = (extra: Partial<TrainedUma> = {}) => held(12, { trained_at: null, ...extra })
	it("one shared veteran is enough, and a number is never enough alone", () => {
		expect(sharesVeteran(file(row(12), row(13)), [held(99), old()])).toBe(true)
		expect(sharesVeteran(file(row(12)), [old({ uma: 42 })])).toBe(false)
		expect(sharesVeteran(file(row(12)), [old({ speed: 1100 })])).toBe(false)
		expect(sharesVeteran(file(row(12)), [held(12, { trained_at: "2026-10-02T12:00:00Z" })])).toBe(false)
	})
})

describe("umas and cards", () => {
	const umas = (...rows: Array<Record<string, unknown>>) => readOwnedUmas(rows, UMAS).items
	const cards = (...rows: Array<Record<string, unknown>>) => readOwnedCards(rows, CARDS).items
	const uma = { card_id: 100601, rarity: 3, talent_level: 2, skill_data_array: [{ skill_id: 5, level: 3 }, { skill_id: 6, level: 0 }] }
	const card = { support_card_id: 30028, limit_break_count: 2, stock: 1 }
	const mine = { uma: 41, stars: 3, talent_level: 2, source: "import" as const, obtained_at: null, hint_levels: { 5: 3 } }
	const myCard = { support_card: 9, limit_break: 2, spare_copies: 1, source: "import" as const, obtained_at: null }
	const same = { added: 0, gone: 0, changed: 0 }

	it("finds nothing when they agree, and counts the raised, the new and the gone", () => {
		expect(compareUmas(umas(uma), [mine])).toEqual(same)
		expect(compareUmas(umas({ ...uma, rarity: 4 }), [mine])).toEqual({ ...same, changed: 1 })
		expect(compareUmas(umas({ ...uma, skill_data_array: [{ skill_id: 5, level: 4 }] }), [mine])).toEqual({ ...same, changed: 1 })
		expect(compareUmas(umas({ ...uma, card_id: 100401 }), [mine])).toEqual({ ...same, added: 1, gone: 1 })
		expect(compareCards(cards(card), [myCard])).toEqual(same)
		expect(compareCards(cards({ ...card, limit_break_count: 3, stock: 0 }), [myCard])).toEqual({ ...same, changed: 1 })
		expect(compareCards(cards({ ...card, support_card_id: 30034 }), [myCard])).toEqual({ ...same, added: 1, gone: 1 })
	})

	it("takes the file over what was set by hand", () => {
		expect(isNews(compareUmas(umas(uma), [{ ...mine, stars: 5, source: "manual" }]))).toBe(true)
	})

	it("names the same contents the same, in any order", () => {
		const other = { ...uma, card_id: 100401 }
		expect(umasKey(umas(uma, other))).toBe(umasKey(umas(other, uma)))
		expect(umasKey(umas(uma))).not.toBe(umasKey(umas({ ...uma, rarity: 4 })))
		expect(cardsKey(cards(card))).not.toBe(cardsKey(cards({ ...card, stock: 2 })))
		expect(veteransKey(file(row(12), row(13)))).toBe(veteransKey(file(row(13), row(12))))
		// A field the site doesn't show is no news either.
		expect(veteransKey(file(row(12)))).toBe(veteransKey(file(row(12, { fans: 9 }))))
		expect(veteransKey(file(row(12)))).not.toBe(veteransKey(file(row(12, { memo: "x" }))))
	})
})

describe("the line", () => {
	it("names each list once", () => {
		expect(describeChanges({ veterans: { added: 3, gone: 1, changed: 0 } })).toBe("3 new veterans, 1 gone")
		expect(describeChanges({ veterans: { added: 0, gone: 1, changed: 2 }, umas: { added: 1, gone: 0, changed: 0 }, support_cards: { added: 0, gone: 0, changed: 1 } }))
			.toBe("1 veteran gone, 2 updated, 1 new uma, 1 card updated")
		expect(describeChanges({})).toBe("")
	})
})

describe("a file nobody looks at before it is saved", () => {
	const jsonFile = (text: string) => new File([text], "card_data.json")
	const work = async () => {
		const made = makeCollectionWork()
		await made.know({ umas: [...UMAS], cards: [...CARDS], skills: [...SKILLS] })
		return made
	}
	const good = JSON.stringify([{ card_id: 100601, rarity: 3, talent_level: 2 }])

	it.each([
		["empty", "", false],
		["half written", good.slice(0, -4), false],
		["an empty list", "[]", true],
		["only umas the site doesn't know", JSON.stringify([{ card_id: 1, rarity: 3, talent_level: 2 }]), true],
		["another list's rows", JSON.stringify([{ support_card_id: 30028, limit_break_count: 1 }]), true],
		["no list at all", "{}", true],
	])("is not taken when it is %s, and what was read before it goes too", async (_what, text, whole) => {
		const made = await work()
		expect(await made.read(jsonFile(good), "umas")).toMatchObject({ kind: "umas", count: 1 })
		expect(await made.read(jsonFile(text), "umas")).toEqual({ kind: null, whole })
		expect(await made.packRoster()).toBeNull()
	})

	it("is not taken before the site's ids are known", async () => {
		expect(await makeCollectionWork().read(jsonFile(good), "umas")).toEqual({ kind: null, whole: true })
	})
})
