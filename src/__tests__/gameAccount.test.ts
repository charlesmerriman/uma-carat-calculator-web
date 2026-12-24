import { describe, expect, it } from "vitest"
import type { TrainedUma } from "../types/trainedUma"
import { accountInHead, accountKey, accountsIn, saysAnother, umasFit } from "../utils/gameImport/gameAccount"
import { runnerKeyOf, veteransByNumber, veteransByRunner } from "../utils/trainedUmaKeys"
import { makeUma, makeVeteran } from "./fixtures/teamTrialsFixture"

/** Whose a umadump file is (utils/gameImport/gameAccount.ts), and a veteran by her number (utils/trainedUmaKeys.ts). */

describe("the account a file names", () => {
	it("is read from the head of the file, by the exact key", () => {
		expect(accountInHead('[\r\n  {\r\n    "viewer_id": 123456789012,\r\n    "owner_viewer_id": 5')).toBe(123456789012)
		// Hers is somebody else's, and 0 is nobody.
		expect(accountInHead('[{"owner_viewer_id": 5, "viewer_id": 0}, {"viewer_id": 7}]')).toBe(7)
		expect(accountInHead('[{"card_id": 100601}]')).toBeNull()
		// Cut in the middle of the number: half an id is no id.
		expect(accountInHead('[{"viewer_id": 3119')).toBeNull()
	})

	it("says another only when every id does, and nothing without an id or a known account", () => {
		expect([accountsIn([7, 0, null, "7", 7, 8])]).toEqual([[7, 8]])
		expect([saysAnother([7, 7], 7), saysAnother([7, 8], 7), saysAnother([8], 7)]).toEqual([false, false, true])
		expect([saysAnother([8], null), saysAnother([0, undefined], 7), saysAnother([], 7)]).toEqual([false, false, false])
	})

	it("is kept as a hash, another for each site account", async () => {
		const [one, two] = [await accountKey("ann", 311943848596), await accountKey("bob", 311943848596)]
		expect(one).toMatch(/^[0-9a-f]{64}$/)
		expect(one).not.toBe(two)
		expect(await accountKey("ann", 311943848596)).toBe(one)
	})

	it("fits a uma file that has every outfit the player trained", () => {
		expect(umasFit({ outfits: [1, 2] }, { outfits: [2, 3, 1] })).toBe(true)
		expect(umasFit({ outfits: [1, 4] }, { outfits: [2, 3, 1] })).toBe(false)
		expect(umasFit(undefined, { outfits: [] })).toBe(true)
	})
})

describe("a veteran by the game's number", () => {
	const kept = (id: number, uma: number, extra: Partial<TrainedUma> = {}) => makeVeteran(id, uma, { import_key: 12, missing_from_import: true, ...extra })
	const current = makeVeteran(3, 41, { import_key: 12 })
	const umasById = new Map([[41, makeUma(41, { game_id: 100601 })], [42, makeUma(42, { game_id: 100401 })], [43, makeUma(43, { game_id: null })]])

	it("is the current one, wherever a kept one stands in the list", () => {
		expect(veteransByNumber([kept(1, 42), current, kept(5, 42)]).get(12)?.id).toBe(3)
		expect(veteransByNumber([kept(1, 42)]).get(12)?.id).toBe(1)
		expect(veteransByNumber([makeVeteran(9, 41, { import_key: null })]).size).toBe(0)
	})

	it("is told from another account's by her outfit, and has no key where the site lacks its game id", () => {
		expect([...veteransByRunner([kept(1, 42), current, kept(5, 41)], umasById)].map(([key, veteran]) => [key, veteran.id])).toEqual([["12:100401", 1], ["12:100601", 3]])
		expect(runnerKeyOf(makeVeteran(9, 43, { import_key: 12 }), umasById)).toBeNull()
		expect(runnerKeyOf(makeVeteran(9, 99, { import_key: 12 }), umasById)).toBeNull()
		expect(runnerKeyOf(makeVeteran(9, 41, { import_key: null }), umasById)).toBeNull()
	})
})
