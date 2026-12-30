import { describe, expect, it } from "vitest"
import type { BannerStepUp } from "../types"
import { shelfFolds, shelfItems, shelfRows } from "../utils/paidShelf"

/** A paid banner with `count` pictures, labelled by its name: "S1", "S2". */
const paid = (name: string, card_type: "uma" | "support", count: number, fields: Partial<BannerStepUp> = {}) =>
	({
		id: name.charCodeAt(0),
		name,
		kind: "scout",
		card_type,
		order: 0,
		game_banners: Array.from({ length: count }, (_, i) => ({ id: i, game_id: i, label: `${name}${i + 1}`, image: null, card_game_ids: [] })),
		...fields,
	}) as unknown as BannerStepUp

const draw = (banners: BannerStepUp[], columns: 2 | 4) =>
	shelfRows(shelfItems(banners), columns).map((row) => row.map((item) => item?.game.label ?? "·").join(" "))

describe("shelfItems", () => {
	it("puts the step-ups first, then the stamp, then the scouts", () => {
		const banners = [
			paid("C", "support", 1, { order: 3 }),
			paid("U", "uma", 1, { order: 2 }),
			paid("P", "support", 1, { kind: "stamp" }),
			paid("X", "support", 1, { kind: "step_up", order: 1 }),
		]
		expect(shelfItems(banners).map((item) => item.game.label)).toEqual(["X1", "P1", "U1", "C1"])
	})

	it("has nothing for banners with no pictures entered, or from an API that doesn't send them", () => {
		expect(shelfItems([paid("U", "uma", 0), paid("C", "support", 0, { game_banners: undefined })])).toEqual([])
	})
})

describe("shelfRows", () => {
	it("keeps umas on the left and cards on the right", () => {
		expect(draw([paid("U", "uma", 3), paid("C", "support", 5)], 4)).toEqual(["U1 U2 C1 C2", "U3 · C3 C4", "· · C5 ·"])
	})

	it("draws the 2.5th Anniversary's twenty in five rows, and ten on a phone", () => {
		const banners = [paid("U", "uma", 10), paid("C", "support", 10)]
		expect(draw(banners, 4)).toHaveLength(5)
		expect(draw(banners, 2)).toHaveLength(10)
		expect(draw(banners, 2)[0]).toBe("U1 C1")
	})

	it("draws up to a row's worth as pairs, with no gaps", () => {
		expect(draw([paid("U", "uma", 2), paid("C", "support", 2)], 4)).toEqual(["U1 C1 U2 C2"])
		expect(draw([paid("U", "uma", 1), paid("C", "support", 2)], 4)).toEqual(["U1 C1 C2"])
	})

	it("gives the full width to one kind alone", () => {
		expect(draw([paid("U", "uma", 5)], 4)).toEqual(["U1 U2 U3 U4", "U5"])
		expect(draw([paid("P", "support", 1)], 4)).toEqual(["P1"])
	})

	it("is empty for none", () => {
		expect(draw([], 4)).toEqual([])
	})
})

describe("shelfFolds", () => {
	const rows = (count: number) => Array.from({ length: count })
	it("folds from the second row on a wide screen and the third on a phone", () => {
		expect([1, 2].map((count) => shelfFolds(rows(count), 4))).toEqual([false, true])
		expect([1, 2, 3].map((count) => shelfFolds(rows(count), 2))).toEqual([false, false, true])
	})
})
