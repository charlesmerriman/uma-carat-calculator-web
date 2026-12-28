import { describe, expect, it } from "vitest"
import type { TrainedUma } from "../types/trainedUma"
import {
	NO_VETERAN_PICKS, knownVeteranPicks, onlyFavorites, sortVeterans, veteranOffer, veteranPasses,
	type VeteranOrder, type VeteranPicks,
} from "../utils/veteranFilters"
import { ALL_A, BLANK, makeVeteran } from "./fixtures/teamTrialsFixture"

/** What the windows that pick a veteran filter and sort by (utils/veteranFilters.ts). */

const picks = (next: Partial<VeteranPicks>): VeteranPicks => ({ ...NO_VETERAN_PICKS, ...next })

describe("sorting veterans", () => {
	const row = (name: string, extra: Partial<TrainedUma>) => ({ uma: { name }, veteran: makeVeteran(1, 1, extra) })
	// As the API sends them: newest first, an undated one by the day she was added.
	const ROWS = [
		row("Rice Shower", { trained_at: "2026-12-20T10:00:00Z", rank_score: 14102 }),
		row("Typed by hand", { trained_at: null, created_at: "2026-12-15T10:00:00Z", rank_score: null }),
		row("Agnes Digital", { trained_at: "2026-12-10T10:00:00Z", created_at: "2026-12-26T10:00:00Z", rank_score: 16240 }),
		row("Oguri Cap", { trained_at: "2026-12-01T10:00:00Z", rank_score: 15820 }),
	]
	const names = (order: VeteranOrder, reversed = false, rows = ROWS) => sortVeterans(rows, order, reversed).map(({ uma }) => uma.name)

	it("goes by date, one with no training date by the day she was added", () => {
		expect(names("trained")).toEqual(["Rice Shower", "Typed by hand", "Agnes Digital", "Oguri Cap"])
		expect(names("trained", true)).toEqual(["Oguri Cap", "Agnes Digital", "Typed by hand", "Rice Shower"])
	})

	it("goes by rating, one with none last both ways round", () => {
		expect(names("score")).toEqual(["Agnes Digital", "Oguri Cap", "Rice Shower", "Typed by hand"])
		expect(names("score", true)).toEqual(["Rice Shower", "Oguri Cap", "Agnes Digital", "Typed by hand"])
	})

	it("goes by name", () => {
		expect(names("name")).toEqual(["Agnes Digital", "Oguri Cap", "Rice Shower", "Typed by hand"])
		expect(names("name", true)).toEqual(["Typed by hand", "Rice Shower", "Oguri Cap", "Agnes Digital"])
	})

	it("leaves equal ones in the order they came, both ways round, and the list it was given alone", () => {
		const same = [row("B", { trained_at: null, created_at: "" }), row("A", { trained_at: null, created_at: "" })]
		for (const order of ["trained", "score"] as const) {
			expect(names(order, false, same)).toEqual(["B", "A"])
			expect(names(order, true, same)).toEqual(["B", "A"])
		}
		expect(same.map(({ uma }) => uma.name)).toEqual(["B", "A"])
	})
})

describe("filtering veterans", () => {
	it("holds every letter asked for, each at its own lowest grade, and never passes one that isn't known", () => {
		const mile = makeVeteran(1, 1, { apt: { ...ALL_A, dirt: 5 } })
		expect(veteranPasses(mile, NO_VETERAN_PICKS)).toBe(true)
		expect(veteranPasses(mile, picks({ aptitudes: ["mile"] }))).toBe(true)
		expect(veteranPasses(mile, picks({ aptitudes: ["mile"], mins: { mile: "8" } }))).toBe(false)
		expect(veteranPasses(mile, picks({ aptitudes: ["mile", "dirt"] }))).toBe(false)
		expect(veteranPasses(mile, picks({ aptitudes: ["mile", "dirt"], mins: { dirt: "5" } }))).toBe(true)
		expect(veteranPasses(makeVeteran(2, 1, { apt: BLANK }), picks({ aptitudes: ["mile"], mins: { mile: "1" } }))).toBe(false)
	})

	const carrot = makeVeteran(1, 1, { is_locked: true, favorite_icon: 1 })
	const heart = makeVeteran(2, 1, { is_locked: true, favorite_icon: 2 })
	const noIcon = makeVeteran(3, 1, { is_locked: true, favorite_icon: null })
	const plain = makeVeteran(4, 1, { is_locked: false, favorite_icon: null })
	const older = makeVeteran(5, 1)
	const ALL = [carrot, heart, noIcon, plain, older]
	const kept = (...favorites: VeteranPicks["favorites"]) => ALL.filter((veteran) => veteranPasses(veteran, picks({ favorites }))).map(({ id }) => id)

	it("reads the lock for the switch and the icon for the chips", () => {
		expect(kept("any")).toEqual([1, 2, 3])
		expect(kept("1")).toEqual([1])
		expect(kept("1", "2")).toEqual([1, 2])
		// A favorite with no icon we can read is both a favorite and without an icon.
		expect(kept("none")).toEqual([3, 4, 5])
		expect(kept("1", "none")).toEqual([1, 3, 4, 5])
	})

	it("lights the switch while only favorites are listed", () => {
		expect(onlyFavorites([])).toBe(false)
		expect(onlyFavorites(["any"])).toBe(true)
		expect(onlyFavorites(["1", "2"])).toBe(true)
		expect(onlyFavorites(["1", "none"])).toBe(false)
	})

	it("offers the icons in use, and drops a remembered pick nobody has any more", () => {
		const offer = veteranOffer([heart, plain, carrot, heart])
		expect(offer).toEqual({ favorites: true, icons: [1, 2] })
		expect(knownVeteranPicks(picks({ favorites: ["1", "7", "none"] }), offer).favorites).toEqual(["1", "none"])
		expect(knownVeteranPicks(picks({ favorites: ["any"] }), offer).favorites).toEqual(["any"])
		const nobody = veteranOffer([plain, older])
		expect(nobody).toEqual({ favorites: false, icons: [] })
		expect(knownVeteranPicks(picks({ aptitudes: ["mile"], favorites: ["any", "none", "1"] }), nobody)).toEqual(picks({ aptitudes: ["mile"] }))
	})
})
