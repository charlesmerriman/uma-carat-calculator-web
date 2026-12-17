import { beforeEach, describe, expect, it, vi } from "vitest"
import { readGuestTrialsLineups, writeGuestTrialsLineups } from "../services/guestTeamTrialsStore"
import { importGuestTrialsLineups } from "../services/guestTrialsImport"
import type { TrialsLineupKind, TrialsLineupPayload, TrialsLineupsPayload, TrialsRaces } from "../types/teamTrials"
import { emptyRaces, newSlot } from "../utils/teamTrialsLineup"

/**
 * A guest's Team Trials lineups on the device (services/guestTeamTrialsStore.ts)
 * and their hand-off to an account at sign-in (services/guestTrialsImport.ts).
 */

const KEY = "guestTeamTrials.v1"

function lineup(extra: Partial<TrialsRaces> = {}): TrialsRaces {
	return { ...emptyRaces(), ...extra }
}
const stored = (current: TrialsRaces, goal: TrialsRaces = emptyRaces(), declined: TrialsLineupKind[] = []) => ({ current, goal, declined })
const payload = (kind: TrialsLineupKind, races: TrialsRaces): TrialsLineupPayload => ({ kind, updated_at: "2026-12-15T00:00:00Z", races })
const NOTHING: TrialsLineupsPayload = { current: null, goal: null }

beforeEach(() => localStorage.clear())

describe("a guest's lineups on the device", () => {
	it("round-trips both lineups, ids only", () => {
		const current = lineup({ mile: [newSlot(4, "front"), null, { ...newSlot(9, "late"), target_score: 19500 }] })
		const goal = lineup({ dirt: [newSlot(12, "end"), null, null] })
		expect(writeGuestTrialsLineups(stored(current, goal))).toBe(true)
		expect(readGuestTrialsLineups()).toEqual(stored(current, goal))
		// Nothing but ids, a strategy and the target is on the device.
		const slot = JSON.parse(localStorage.getItem(KEY)!).current.mile[0]
		expect(Object.keys(slot).sort()).toEqual(["retrain", "style", "target_score", "trained_uma", "uma"])
	})

	it("never keeps a veteran: a guest's slot is always a plan", () => {
		writeGuestTrialsLineups(stored(lineup({ mile: [{ ...newSlot(4, "front", 77), retrain: true }, null, null] })))
		expect(JSON.parse(localStorage.getItem(KEY)!).current.mile[0]).toMatchObject({ trained_uma: null, retrain: false })
		// And one put there by hand is not read back.
		localStorage.setItem(KEY, JSON.stringify({ version: 1, savedAt: 1, current: { mile: [{ uma: 4, style: "front", trained_uma: 77, retrain: true }] }, goal: {}, declined: [] }))
		expect(readGuestTrialsLineups()?.current.mile[0]).toEqual(newSlot(4, "front"))
	})

	it("drops what it cannot trust, slot by slot, and keeps the rest", () => {
		localStorage.setItem(KEY, JSON.stringify({
			version: 1, savedAt: 1, declined: ["goal", "weekly"],
			current: {
				sprint: [{ uma: 1, style: "front", target_score: 5_000_000, target_distance: 9, extra: "x" }, { uma: -2, style: "pace" }, { uma: 3, style: "runaway" }],
				// The same uma twice: the first place keeps her. A fourth place is never read.
				mile: [{ uma: 1, style: "late" }, { uma: 5, style: "end" }, null, { uma: 6, style: "pace" }],
				turf: [{ uma: 7, style: "pace" }],
			},
			goal: "not a lineup",
		}))
		const read = readGuestTrialsLineups()!
		expect(read.current.sprint).toEqual([newSlot(1, "front"), null, null])
		expect(read.current.mile).toEqual([null, newSlot(5, "end"), null])
		expect(read.goal).toEqual(emptyRaces())
		expect(read.declined).toEqual(["goal"])
	})

	it("reads nothing from a damaged entry or a newer version, and stores no empty envelope", () => {
		localStorage.setItem(KEY, "{not json")
		expect(readGuestTrialsLineups()).toBeNull()
		localStorage.setItem(KEY, JSON.stringify({ version: 2, current: {} }))
		expect(readGuestTrialsLineups()).toBeNull()
		expect(writeGuestTrialsLineups(stored(emptyRaces()))).toBe(true)
		expect(localStorage.getItem(KEY)).toBeNull()
	})

	it("says when the browser would not keep the write", () => {
		const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
			throw new Error("QuotaExceededError")
		})
		expect(writeGuestTrialsLineups(stored(lineup({ mile: [newSlot(4, "front"), null, null] })))).toBe(false)
		setItem.mockRestore()
	})
})

describe("handing a guest's lineups to an account at sign-in", () => {
	const device = lineup({ mile: [newSlot(4, "front"), null, null] })

	it("does nothing, and says nothing, when the device holds no lineup", async () => {
		const save = vi.fn()
		expect(await importGuestTrialsLineups(NOTHING, save)).toEqual({ lineups: NOTHING, message: null })
		expect(save).not.toHaveBeenCalled()
	})

	it("adds a device lineup to an account that has none of that kind, and clears it from the device", async () => {
		writeGuestTrialsLineups(stored(device))
		const save = vi.fn(async (kind: TrialsLineupKind, races: TrialsRaces) => payload(kind, races))
		const result = await importGuestTrialsLineups(NOTHING, save)
		expect(save).toHaveBeenCalledExactlyOnceWith("current", device)
		expect(result.lineups.current?.races).toEqual(device)
		expect(result.message).toBe("Your Current lineup from this device was added to your account.")
		expect(readGuestTrialsLineups()).toBeNull()
	})

	it("treats a saved lineup with nobody in it as empty", async () => {
		writeGuestTrialsLineups(stored(device))
		const save = vi.fn(async (kind: TrialsLineupKind, races: TrialsRaces) => payload(kind, races))
		await importGuestTrialsLineups({ current: payload("current", emptyRaces()), goal: null }, save)
		expect(save).toHaveBeenCalledOnce()
	})

	it("never replaces a lineup the account already has: the device keeps its own, and it is offered once", async () => {
		const own = lineup({ long: [newSlot(8, "pace", 31), null, null] })
		const account: TrialsLineupsPayload = { current: payload("current", own), goal: null }
		const deviceGoal = lineup({ dirt: [newSlot(12, "end"), null, null] })
		writeGuestTrialsLineups(stored(device, deviceGoal))
		const save = vi.fn(async (kind: TrialsLineupKind, races: TrialsRaces) => payload(kind, races))

		const result = await importGuestTrialsLineups(account, save)
		// The Goal the account lacked went in; its Current lineup was not touched.
		expect(save).toHaveBeenCalledExactlyOnceWith("goal", deviceGoal)
		expect(result.lineups.current?.races).toEqual(own)
		expect(result.message).toBe(
			"Your Goal lineup from this device was added to your account. Your account already has a Current lineup, so the one on this device stayed there. Sign out to see it."
		)
		expect(readGuestTrialsLineups()).toEqual(stored(device, emptyRaces(), ["current"]))

		// The next load neither sends it nor mentions it again.
		save.mockClear()
		expect(await importGuestTrialsLineups(account, save)).toEqual({ lineups: account, message: null })
		expect(save).not.toHaveBeenCalled()
	})

	it("keeps a lineup the server refused on the device, to try again", async () => {
		writeGuestTrialsLineups(stored(device))
		const save = vi.fn(async () => {
			throw new Error("refused")
		})
		const result = await importGuestTrialsLineups(NOTHING, save)
		expect(result).toEqual({ lineups: NOTHING, message: null })
		expect(readGuestTrialsLineups()).toEqual(stored(device))
	})
})
