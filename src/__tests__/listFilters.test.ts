import { describe, expect, it, vi } from "vitest"
import type { CardEffectsRow } from "../types/encyclopedia"
import { effectsGiven, goldMatches, goldOptions, yearOptions } from "../utils/encyclopediaFilters"
import { releaseYear } from "../utils/encyclopediaGroups"
import { choiceTokens, holdsPicks, matchesPick, pickTokens, togglePick } from "../utils/listFilters"

/** The matching every list filter shares: any pick within one, a choice where an entry holds several. */

describe("matching", () => {
	it("passes any pick when an entry has one value, and everything when nothing is picked", () => {
		expect(matchesPick([], "speed")).toBe(true)
		expect(matchesPick(["speed", "wit"], "wit")).toBe(true)
		expect(matchesPick(["speed", "wit"], "guts")).toBe(false)
	})

	it("asks for every pick or any one when an entry holds several", () => {
		const held = ["race", "fan"]
		expect(holdsPicks([], held, "all")).toBe(true)
		expect(holdsPicks(["race", "fan"], held, "all")).toBe(true)
		expect(holdsPicks(["race", "hint"], held, "all")).toBe(false)
		expect(holdsPicks(["race", "hint"], held, "any")).toBe(true)
		// Nothing known about an entry never passes a filter on it.
		expect(holdsPicks(["race"], undefined, "any")).toBe(false)
		expect(holdsPicks(["race"], null, "all")).toBe(false)
	})

	it("turns a pick on and off", () => {
		expect(togglePick(["a"], "b")).toEqual(["a", "b"])
		expect(togglePick(["a", "b"], "a")).toEqual(["b"])
	})
})

describe("tokens", () => {
	const options = [{ value: "3", label: "SSR" }, { value: "2", label: "SR" }]

	it("gives each pick its own, in the filter's order, each taking off only itself", () => {
		const onChange = vi.fn()
		const tokens = pickTokens({ filter: "rarity", options, picks: ["2", "3", "gone"], onChange, word: (label) => `Only ${label}` })
		expect(tokens.map((token) => token.label)).toEqual(["Only SSR", "Only SR"])
		tokens[0].remove()
		expect(onChange).toHaveBeenCalledWith(["2", "gone"])
	})

	it("gives a single choice one, unless it is at its default", () => {
		const onChange = vi.fn()
		expect(choiceTokens({ filter: "where", options, value: "none", none: "none", onChange })).toEqual([])
		const [token] = choiceTokens({ filter: "where", options, value: "3", none: "none", onChange })
		expect(token.label).toBe("SSR")
		token.remove()
		expect(onChange).toHaveBeenCalledWith("none")
	})
})

describe("what a card gives", () => {
	const row = (effects: CardEffectsRow["effects"], unique: CardEffectsRow["unique"] = null): CardEffectsRow => ({
		caps: [30, 35, 40, 45, 50], effects, unique,
	})

	it("counts an effect it has at max limit break, its unique's known part too, and not one worth 0", () => {
		expect(effectsGiven(row({ 15: [null, null, null, null, 5], 16: [0, 0, 0, 0, 0] }))).toEqual(["15"])
		expect(effectsGiven(row({}, { level: 50, values: { 30: 2 }, conditional: false }))).toEqual(["30"])
		expect(effectsGiven(undefined)).toEqual([])
	})

	it("matches a gold skill by kind, a whole family by its parent", () => {
		expect(goldMatches(["stat_speed"], ["stat"])).toBe(true)
		expect(goldMatches(["velocity"], ["recovery", "velocity"])).toBe(true)
		expect(goldMatches(["velocity"], ["recovery"])).toBe(false)
		expect(goldMatches(undefined, ["recovery"])).toBe(false)
		expect(goldMatches(undefined, [])).toBe(true)
	})

	it("offers only the kinds and the years the list has", () => {
		expect(goldOptions([{ gold_types: ["recovery"] }, { gold_types: ["stat_guts"] }, {}]).map((option) => option.label)).toEqual(["Recovery", "Stat boost"])
		// An API that doesn't send them yet: no row at all.
		expect(goldOptions([{}, {}])).toEqual([])
		expect(yearOptions(["2027", null, "2026", "2027"]).map((option) => option.value)).toEqual(["2026", "2027"])
	})

	it("reads the year off the Global date alone", () => {
		expect(releaseYear({ global: Date.UTC(2026, 5, 15), jp: Date.UTC(2022, 5, 15) })).toBe("2026")
		expect(releaseYear({ global: null, jp: Date.UTC(2025, 5, 15) })).toBeNull()
		expect(releaseYear(undefined)).toBeNull()
	})
})
