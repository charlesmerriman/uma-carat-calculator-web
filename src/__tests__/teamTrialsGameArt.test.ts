import { describe, expect, it } from "vitest"
import { favoriteIconSrc } from "../components/team-trials/gameArt"

describe("favoriteIconSrc", () => {
	it("names the game's file for each of the fifteen favorite icons", () => {
		expect(favoriteIconSrc(1)).toBe("/team-trials/favorite/01.webp")
		expect(favoriteIconSrc(15)).toBe("/team-trials/favorite/15.webp")
	})

	it("draws nothing for no icon, the game's 'no favorite' 0, or a number with no file", () => {
		for (const icon of [null, undefined, 0, 16, -1, 2.5]) expect(favoriteIconSrc(icon)).toBeNull()
	})
})
