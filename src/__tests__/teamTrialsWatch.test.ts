import { describe, expect, it } from "vitest"
import { MATCHES_LISTED, namesToOpen, storedMoments } from "../utils/teamTrialsWatch"

/**
 * utils/teamTrialsWatch.ts: which files in the watched folder a poll opens,
 * from their names alone.
 */

/** A stamped name and the moment it stands for, on the player's own clock (as matchFileTime reads it). */
const at = (day: number, hour: number) => ({
	name: `TT-202612${String(day).padStart(2, "0")}_${String(hour).padStart(2, "0")}0000_123.json`,
	time: new Date(2026, 11, day, hour, 0, 0).getTime(),
})

describe("namesToOpen", () => {
	it("opens only stamped files", () => {
		const a = at(11, 1)
		expect(namesToOpen([a.name, "notes.json", "TT-latest.json"], new Set(), -Infinity, new Set())).toEqual([a.name])
	})

	it("skips a match the account has, by its stamp's moment", () => {
		const a = at(11, 1)
		const b = at(11, 2)
		expect(namesToOpen([a.name, b.name], new Set([a.time]), -Infinity, new Set())).toEqual([b.name])
	})

	it("skips what this visit has settled", () => {
		const a = at(11, 1)
		const b = at(11, 2)
		expect(namesToOpen([a.name, b.name], new Set(), -Infinity, new Set([b.name]))).toEqual([a.name])
	})

	it("puts the oldest match first, whatever order the folder lists them in", () => {
		const names = [at(12, 9), at(10, 23), at(11, 5)].map((each) => each.name)
		expect(namesToOpen(names, new Set(), -Infinity, new Set())).toEqual([at(10, 23).name, at(11, 5).name, at(12, 9).name])
	})

	it("opens one file per match, the original over its copy", () => {
		const a = at(11, 1)
		const copy = a.name.replace(".json", " (1).json")
		expect(namesToOpen([copy, a.name], new Set(), -Infinity, new Set())).toEqual([a.name])
	})

	it("takes a file no newer than the floor as stored", () => {
		const old = at(10, 1)
		const floor = at(10, 5)
		const fresh = at(11, 1)
		expect(namesToOpen([old.name, floor.name, fresh.name], new Set(), floor.time, new Set())).toEqual([fresh.name])
	})
})

describe("storedMoments", () => {
	it("keeps every played_at as a moment, with no floor while the list is whole", () => {
		const { saved, floor } = storedMoments([{ played_at: "2026-12-11T01:35:07Z" }, { played_at: "2026-12-12T08:00:00.000Z" }])
		expect(saved).toEqual(new Set([Date.UTC(2026, 11, 11, 1, 35, 7), Date.UTC(2026, 11, 12, 8)]))
		expect(floor).toBe(-Infinity)
	})

	it("puts the floor at the oldest match once the list is at the API's cap", () => {
		const list = Array.from({ length: MATCHES_LISTED }, (_, index) => ({ played_at: new Date(Date.UTC(2026, 0, 1) + index * 60_000).toISOString() }))
		expect(storedMoments(list).floor).toBe(Date.UTC(2026, 0, 1))
	})
})
