import { beforeEach, describe, expect, it, vi } from "vitest"
import { readGuestTrialsLineups, writeGuestTrialsLineups } from "../services/guestTeamTrialsStore"
import { importGuestTrialsLineups } from "../services/guestTrialsImport"
import type { TrialsLineupKind, TrialsLineupPayload, TrialsLineupsPayload, TrialsPlannedRunner, TrialsRaces } from "../types/teamTrials"
import { emptyRaces, newSlot } from "../utils/teamTrialsLineup"
import { newPlan, planSlot } from "../utils/teamTrialsPlans"

/**
 * A guest's Team Trials lineups on the device (services/guestTeamTrialsStore.ts)
 * and their hand-off to an account at sign-in (services/guestTrialsImport.ts).
 */

const KEY = "guestTeamTrials.v1"

function lineup(extra: Partial<TrialsRaces> = {}): TrialsRaces {
	return { ...emptyRaces(), ...extra }
}
const stored = (current: TrialsRaces, goal: TrialsRaces = emptyRaces(), declined: TrialsLineupKind[] = [], plans: TrialsPlannedRunner[] = []) => ({ current, goal, plans, declined })
const payload = (kind: TrialsLineupKind, races: TrialsRaces): TrialsLineupPayload => ({ kind, updated_at: "2026-12-15T00:00:00Z", races })
const NOTHING: TrialsLineupsPayload = { current: null, goal: null }
/** The import's two writers: `saveLineup` as given, and a plan PUT the server answers as sent. */
const savers = (saveLineup: (kind: TrialsLineupKind, races: TrialsRaces) => Promise<TrialsLineupPayload>, savePlan = vi.fn(async (plan: TrialsPlannedRunner) => plan)) => ({ saveLineup, savePlan })

beforeEach(() => localStorage.clear())

describe("a guest's lineups on the device", () => {
	it("round-trips both lineups, ids only", () => {
		const current = lineup({ mile: [newSlot(4, "front"), null, { ...newSlot(9, "late"), target_score: 19500 }] })
		const goal = lineup({ dirt: [newSlot(12, "end"), null, null] })
		expect(writeGuestTrialsLineups(stored(current, goal))).toBe(true)
		expect(readGuestTrialsLineups()).toEqual(stored(current, goal))
		// Nothing but ids, a strategy and the target is on the device.
		const slot = JSON.parse(localStorage.getItem(KEY)!).current.mile[0]
		expect(Object.keys(slot).sort()).toEqual(["planned_runner", "retrain", "style", "target_score", "trained_uma", "uma"])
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
		expect(await importGuestTrialsLineups(NOTHING, savers(save))).toEqual({ lineups: NOTHING, message: null })
		expect(save).not.toHaveBeenCalled()
	})

	it("adds a device lineup to an account that has none of that kind, and clears it from the device", async () => {
		writeGuestTrialsLineups(stored(device))
		const save = vi.fn(async (kind: TrialsLineupKind, races: TrialsRaces) => payload(kind, races))
		const result = await importGuestTrialsLineups(NOTHING, savers(save))
		expect(save).toHaveBeenCalledExactlyOnceWith("current", device)
		expect(result.lineups.current?.races).toEqual(device)
		expect(result.message).toBe("Your Current lineup from this device was added to your account.")
		expect(readGuestTrialsLineups()).toBeNull()
	})

	it("treats a saved lineup with nobody in it as empty", async () => {
		writeGuestTrialsLineups(stored(device))
		const save = vi.fn(async (kind: TrialsLineupKind, races: TrialsRaces) => payload(kind, races))
		await importGuestTrialsLineups({ current: payload("current", emptyRaces()), goal: null }, savers(save))
		expect(save).toHaveBeenCalledOnce()
	})

	it("never replaces a lineup the account already has: the device keeps its own, and it is offered once", async () => {
		const own = lineup({ long: [newSlot(8, "pace", 31), null, null] })
		const account: TrialsLineupsPayload = { current: payload("current", own), goal: null }
		const deviceGoal = lineup({ dirt: [newSlot(12, "end"), null, null] })
		writeGuestTrialsLineups(stored(device, deviceGoal))
		const save = vi.fn(async (kind: TrialsLineupKind, races: TrialsRaces) => payload(kind, races))

		const result = await importGuestTrialsLineups(account, savers(save))
		// The Goal the account lacked went in; its Current lineup was not touched.
		expect(save).toHaveBeenCalledExactlyOnceWith("goal", deviceGoal)
		expect(result.lineups.current?.races).toEqual(own)
		expect(result.message).toBe(
			"Your Goal lineup from this device was added to your account. Your account already has a Current lineup, so the one on this device stayed there. Sign out to see it."
		)
		expect(readGuestTrialsLineups()).toEqual(stored(device, emptyRaces(), ["current"]))

		// The next load neither sends it nor mentions it again.
		save.mockClear()
		expect(await importGuestTrialsLineups(account, savers(save))).toEqual({ lineups: account, message: null })
		expect(save).not.toHaveBeenCalled()
	})

	it("keeps a lineup the server refused on the device, to try again", async () => {
		writeGuestTrialsLineups(stored(device))
		const save = vi.fn(async () => {
			throw new Error("refused")
		})
		const result = await importGuestTrialsLineups(NOTHING, savers(save))
		expect(result).toEqual({ lineups: NOTHING, message: "Your Current lineup from this device wasn't added to your account." })
		expect(readGuestTrialsLineups()).toEqual(stored(device))
	})
})

describe("a guest's planned runners on the device", () => {
	const KEY_A = "0b8f6a52-6f1c-4f5e-9d3a-2c4b5e6f7a81"
	const KEY_B = "5d2e9c11-3a4b-4c5d-8e6f-7a8b9c0d1e2f"
	/** Gold Ship for the Mile, with a deck and a borrowed parent whose sparks were typed. */
	const goldShip: TrialsPlannedRunner = {
		...newPlan([], { key: KEY_A, race: "mile", uma: 2, style: "end", target_score: 19000 }),
		cards: [{ slot: 1, support_card: 901 }, { slot: 6, support_card: 902 }],
		parents: [{ position: 1, uma: 1, trained_uma: null, sparks: [203, 3203] }],
	}
	const falcon = newPlan([goldShip], { key: KEY_B, race: "mile", uma: 3, style: "front" })

	it("round-trips a plan with her deck, parents and typed sparks, and the slot that runs her", () => {
		const current = lineup({ mile: [planSlot(goldShip), null, null] })
		expect(writeGuestTrialsLineups(stored(current, emptyRaces(), [], [goldShip, falcon]))).toBe(true)
		expect(readGuestTrialsLineups()).toEqual(stored(current, emptyRaces(), [], [goldShip, { ...falcon, parents: [] }]))
	})

	it("keeps a plan's note, cut to what the API takes", () => {
		writeGuestTrialsLineups(stored(emptyRaces(), emptyRaces(), [], [{ ...goldShip, note: "wants a wit deck" }]))
		expect(readGuestTrialsLineups()?.plans[0].note).toBe("wants a wit deck")
		writeGuestTrialsLineups(stored(emptyRaces(), emptyRaces(), [], [{ ...goldShip, note: "a".repeat(1200) }]))
		expect(readGuestTrialsLineups()?.plans[0].note).toHaveLength(1000)
	})

	it("keeps plans alone, with both lineups empty", () => {
		writeGuestTrialsLineups(stored(emptyRaces(), emptyRaces(), [], [falcon]))
		expect(readGuestTrialsLineups()?.plans).toEqual([falcon])
	})

	it("never keeps a veteran as a parent, and drops what it cannot trust", () => {
		localStorage.setItem(KEY, JSON.stringify({
			version: 1, savedAt: 1, declined: [],
			current: {
				// A key the device holds no plan for, and one of another uma: each slot keeps her as a slot of her own.
				mile: [{ uma: 2, style: "end", planned_runner: "gone" }, { uma: 3, style: "pace", planned_runner: KEY_A, target_score: 15000 }, null],
			},
			goal: {},
			plans: [
				{
					key: KEY_A, race: "mile", uma: 2, style: "end", target_score: 19000, order: 0, updated_at: "2026-12-17T00:00:00Z",
					cards: [{ slot: 1, support_card: 901 }, { slot: 1, support_card: 903 }, { slot: 7, support_card: 904 }],
					parents: [{ position: 1, uma: 1, trained_uma: 77, sparks: [203, 203, -1] }, { position: 2, uma: 2 }],
				},
				// Not a key this page makes, not a race, the same key twice.
				{ key: "plan-1", race: "mile", uma: 4, style: "end" },
				{ key: KEY_B, race: "marathon", uma: 4, style: "end" },
				{ key: KEY_A, race: "dirt", uma: 5, style: "end" },
			],
		}))
		const read = readGuestTrialsLineups()!
		expect(read.plans).toEqual([{
			...goldShip,
			cards: [{ slot: 1, support_card: 901 }],
			// Her veteran is never read off a device; a parent of her own uma is left out.
			parents: [{ position: 1, uma: 1, trained_uma: null, sparks: [203] }],
		}])
		expect(read.current.mile[0]).toEqual(newSlot(2, "end"))
		expect(read.current.mile[1]).toEqual({ ...newSlot(3, "pace"), target_score: 15000 })
	})

	it("holds at most the API's 30 a race", () => {
		const many = Array.from({ length: 32 }, (_, index) => ({
			...newPlan([], { key: `${String(index).padStart(8, "0")}-0000-4000-8000-000000000000`, race: "mile", uma: index + 1, style: "end" }),
			order: index,
		}))
		writeGuestTrialsLineups(stored(emptyRaces(), emptyRaces(), [], many))
		expect(readGuestTrialsLineups()?.plans).toHaveLength(30)
	})
})

describe("handing a guest's plans to an account at sign-in", () => {
	const KEY_A = "0b8f6a52-6f1c-4f5e-9d3a-2c4b5e6f7a81"
	const KEY_B = "5d2e9c11-3a4b-4c5d-8e6f-7a8b9c0d1e2f"
	const goldShip: TrialsPlannedRunner = {
		...newPlan([], { key: KEY_A, race: "mile", uma: 2, style: "end", target_score: 19000 }),
		cards: [{ slot: 1, support_card: 901 }],
		parents: [{ position: 1, uma: 1, trained_uma: null, sparks: [203] }],
	}
	const falcon = newPlan([goldShip], { key: KEY_B, race: "mile", uma: 3, style: "front" })
	const device = lineup({ mile: [planSlot(goldShip), null, null] })

	it("sends a lineup's plans first, then the lineup, then the bench, and clears the device", async () => {
		writeGuestTrialsLineups(stored(device, emptyRaces(), [], [goldShip, falcon]))
		const order: string[] = []
		const saveLineup = vi.fn(async (kind: TrialsLineupKind, races: TrialsRaces) => {
			order.push(`lineup ${kind}`)
			return payload(kind, races)
		})
		const savePlan = vi.fn(async (plan: TrialsPlannedRunner) => {
			order.push(`plan ${plan.key}`)
			return { ...plan, updated_at: "2026-12-17T00:00:00Z" }
		})
		const result = await importGuestTrialsLineups(NOTHING, { saveLineup, savePlan })
		expect(order).toEqual([`plan ${KEY_A}`, "lineup current", `plan ${KEY_B}`])
		// Sent whole: her deck, parents and sparks go with her.
		expect(savePlan).toHaveBeenCalledWith(goldShip)
		expect(result.lineups.planned_runners?.map((plan) => plan.key)).toEqual([KEY_A, KEY_B])
		expect(result.message).toBe("Your Current lineup and planned runner from this device were added to your account.")
		expect(readGuestTrialsLineups()).toBeNull()
	})

	it("adds bench plans beside the account's own, and says so", async () => {
		writeGuestTrialsLineups(stored(emptyRaces(), emptyRaces(), [], [falcon]))
		const own = { ...newPlan([], { key: "c3d4e5f6-0000-4000-8000-000000000000", race: "sprint", uma: 9, style: "pace" }) }
		const result = await importGuestTrialsLineups({ current: null, goal: null, planned_runners: [own] }, savers(vi.fn()))
		expect(result.lineups.planned_runners?.map((plan) => plan.key)).toEqual([own.key, KEY_B])
		expect(result.message).toBe("Your planned runner from this device was added to your account.")
		expect(readGuestTrialsLineups()).toBeNull()
	})

	it("never sends a bench plan the account holds already: the account's copy stays, and the device lets go of it", async () => {
		writeGuestTrialsLineups(stored(emptyRaces(), emptyRaces(), [], [goldShip, falcon]))
		const theirs = { ...goldShip, target_score: 21000 }
		const savePlan = vi.fn(async (plan: TrialsPlannedRunner) => plan)
		const result = await importGuestTrialsLineups({ current: null, goal: null, planned_runners: [theirs] }, { saveLineup: vi.fn(), savePlan })
		expect(savePlan).toHaveBeenCalledExactlyOnceWith(falcon)
		expect(result.lineups.planned_runners).toEqual([theirs, falcon])
		expect(result.message).toBe("Your planned runner from this device was added to your account.")
		expect(readGuestTrialsLineups()).toBeNull()
	})

	it("hands back the plans the server took even when it refused their lineup", async () => {
		writeGuestTrialsLineups(stored(device, emptyRaces(), [], [goldShip]))
		const saveLineup = vi.fn(async () => {
			throw new Error("refused")
		})
		const result = await importGuestTrialsLineups(NOTHING, { saveLineup, savePlan: vi.fn(async (plan: TrialsPlannedRunner) => plan) })
		expect(result.message).toBe("Your Current lineup from this device wasn't added to your account.")
		expect(result.lineups).not.toBe(NOTHING)
		expect(result.lineups.planned_runners).toEqual([goldShip])
		// The lineup and her plan stay, to be tried again.
		expect(readGuestTrialsLineups()).toEqual(stored(device, emptyRaces(), [], [goldShip]))
	})

	it("keeps a lineup and her plans on the device when a plan is refused, and sends no lineup", async () => {
		writeGuestTrialsLineups(stored(device, emptyRaces(), [], [goldShip]))
		const saveLineup = vi.fn(async (kind: TrialsLineupKind, races: TrialsRaces) => payload(kind, races))
		const savePlan = vi.fn(async () => {
			throw new Error("refused")
		})
		const result = await importGuestTrialsLineups(NOTHING, { saveLineup, savePlan })
		expect(saveLineup).not.toHaveBeenCalled()
		expect(result).toEqual({ lineups: NOTHING, message: "Your Current lineup from this device wasn't added to your account." })
		expect(readGuestTrialsLineups()).toEqual(stored(device, emptyRaces(), [], [goldShip]))
	})

	it("leaves a declined lineup's plans on the device with it", async () => {
		writeGuestTrialsLineups(stored(device, emptyRaces(), [], [goldShip]))
		const account: TrialsLineupsPayload = { current: payload("current", lineup({ long: [newSlot(8, "pace"), null, null] })), goal: null }
		const savePlan = vi.fn(async (plan: TrialsPlannedRunner) => plan)
		await importGuestTrialsLineups(account, { saveLineup: vi.fn(), savePlan })
		expect(savePlan).not.toHaveBeenCalled()
		expect(readGuestTrialsLineups()).toEqual(stored(device, emptyRaces(), ["current"], [goldShip]))
	})
})
