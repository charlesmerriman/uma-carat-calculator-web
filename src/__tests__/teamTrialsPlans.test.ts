import { describe, expect, it } from "vitest"
import type { TrialsPlannedRunner } from "../types/teamTrials"
import { emptyRaces, newSlot } from "../utils/teamTrialsLineup"
import {
	PLANS_PER_RACE, addPlan, benchFull, heldBy, newPlan, planSlot, plansOf, removePlan, settlePlans, slotToPlan, updatePlan, withPlanStyle,
} from "../utils/teamTrialsPlans"

/**
 * The planned runners' list edits and the rules that keep slots in step with
 * them (utils/teamTrialsPlans.ts; notes/team-trials-plan-2.md, PR 5.4).
 */

/** Keys as a test names them: "k1", "k2", ... in the order asked for. */
function keys() {
	let next = 0
	return () => `k${++next}`
}

const mile = (plans: readonly TrialsPlannedRunner[], uma: number, key: string, target: number | null = null) =>
	addPlan(plans, newPlan(plans, { key, race: "mile", uma, style: "pace", target_score: target }))

describe("the list", () => {
	it("adds a plan at the foot of its race's bench, with no deck or parents yet", () => {
		let plans = mile([], 1, "a")
		plans = addPlan(plans, newPlan(plans, { key: "b", race: "long", uma: 2, style: "end" }))
		plans = mile(plans, 3, "c", 18000)
		expect(plansOf(plans, "mile").map((plan) => [plan.key, plan.order])).toEqual([["a", 0], ["c", 1]])
		// Long has its own order.
		expect(plansOf(plans, "long")[0].order).toBe(0)
		expect(plans[2]).toMatchObject({ race: "mile", uma: 3, style: "pace", target_score: 18000, cards: [], parents: [] })
	})

	it("lists a bench in the server's order, not the order the list holds them", () => {
		const plans = [{ ...newPlan([], { key: "late", race: "mile", uma: 1, style: "pace" }), order: 4 }, { ...newPlan([], { key: "early", race: "mile", uma: 2, style: "pace" }), order: 1 }]
		expect(plansOf(plans, "mile").map((plan) => plan.key)).toEqual(["early", "late"])
	})

	it("allows the same uma twice in one race (two plans to compare)", () => {
		const plans = mile(mile([], 1, "a"), 1, "b")
		expect(plansOf(plans, "mile")).toHaveLength(2)
	})

	it("changes a plan's strategy and target, and nothing else of hers", () => {
		const plans = mile([], 1, "a", 17000)
		const next = updatePlan(plans, "a", { style: "late", target_score: null })
		expect(next[0]).toMatchObject({ key: "a", race: "mile", uma: 1, style: "late", target_score: null })
		// A new object, so the saver sees it changed; the old list is untouched.
		expect(next[0]).not.toBe(plans[0])
		expect(plans[0].style).toBe("pace")
	})

	it("removes a plan by key", () => {
		const plans = mile(mile([], 1, "a"), 2, "b")
		expect(removePlan(plans, "a").map((plan) => plan.key)).toEqual(["b"])
	})

	it("is full at the API's cap of 30 a race", () => {
		let plans: readonly TrialsPlannedRunner[] = []
		for (let index = 0; index < PLANS_PER_RACE - 1; index++) plans = mile(plans, 1, `p${index}`)
		expect(benchFull(plans, "mile")).toBe(false)
		plans = mile(plans, 1, "last")
		expect(benchFull(plans, "mile")).toBe(true)
		expect(benchFull(plans, "long")).toBe(false)
	})
})

describe("a plan on the lineup", () => {
	it("stands in a slot as her uma and strategy, with no veteran and no target of the slot's own", () => {
		const [plan] = mile([], 1, "a", 17000)
		expect(planSlot(plan)).toEqual({ uma: 1, style: "pace", trained_uma: null, target_score: null, retrain: false, planned_runner: "a" })
	})

	it("says where a lineup holds her, or null on the bench", () => {
		const [plan] = mile([], 1, "a")
		const races = { ...emptyRaces(), mile: [null, planSlot(plan), null] }
		expect(heldBy(races, "a")).toEqual({ race: "mile", index: 1 })
		expect(heldBy(races, "b")).toBeNull()
	})

	it("carries a new strategy onto the slot holding her, and leaves a lineup without her as it was", () => {
		const [plan] = mile([], 1, "a")
		const races = { ...emptyRaces(), mile: [planSlot(plan), null, null] }
		expect(withPlanStyle(races, "a", "end").mile[0]?.style).toBe("end")
		const without = emptyRaces()
		expect(withPlanStyle(without, "a", "end")).toBe(without)
	})
})

describe("a bare plan slot's first edit", () => {
	const races = { ...emptyRaces(), mile: [newSlot(1, "late"), newSlot(2, "end", 12), null] }

	it("makes her a planned runner holding the target, and points the slot at it with its own target cleared", () => {
		const made = slotToPlan(races, { race: "mile", index: 0 }, [], "new", 19500)
		expect(made?.plans).toEqual([expect.objectContaining({ key: "new", race: "mile", uma: 1, style: "late", target_score: 19500 })])
		expect(made?.races.mile[0]).toEqual({ uma: 1, style: "late", trained_uma: null, target_score: null, retrain: false, planned_runner: "new" })
	})

	it("makes nothing for an empty place, a slot that has a plan, or a full bench", () => {
		expect(slotToPlan(races, { race: "mile", index: 2 }, [], "new", 1)).toBeNull()
		const linked = { ...emptyRaces(), mile: [{ ...newSlot(1, "late"), planned_runner: "old" }, null, null] }
		expect(slotToPlan(linked, { race: "mile", index: 0 }, [], "new", 1)).toBeNull()
		let full: readonly TrialsPlannedRunner[] = []
		for (let index = 0; index < PLANS_PER_RACE; index++) full = mile(full, 3, `p${index}`)
		expect(slotToPlan(races, { race: "mile", index: 0 }, full, "new", 1)).toBeNull()
	})
})

describe("settling a lineup's plans before it is saved", () => {
	it("leaves a lineup whose plans are all in place as the same object", () => {
		const plans = mile([], 1, "a")
		const races = { ...emptyRaces(), mile: [planSlot(plans[0]), null, null] }
		const settled = settlePlans(races, plans, keys())
		expect(settled.races).toBe(races)
		expect(settled.plans).toBe(plans)
	})

	it("drops a key the list doesn't hold, or a plan of another uma", () => {
		const plans = mile([], 1, "a")
		const races = { ...emptyRaces(), mile: [{ ...newSlot(2, "pace"), planned_runner: "a" }, { ...newSlot(3, "end"), planned_runner: "gone" }, null] }
		const settled = settlePlans(races, plans, keys())
		expect(settled.races.mile.map((slot) => slot?.planned_runner)).toEqual([null, null, undefined])
		expect(settled.plans).toBe(plans)
	})

	it("copies a plan a slot carried into another race, deck and parents too, and slots the copy", () => {
		const plans = [{ ...mile([], 1, "a", 18000)[0], cards: [{ slot: 1, support_card: 501 }], parents: [{ position: 1 as const, uma: 9, trained_uma: null }] }]
		// Uma 1's Mile plan is now in Long's first place.
		const races = { ...emptyRaces(), long: [{ ...newSlot(1, "pace"), planned_runner: "a" }, null, null] }
		const settled = settlePlans(races, plans, keys())
		expect(settled.races.long[0]?.planned_runner).toBe("k1")
		expect(settled.plans).toHaveLength(2)
		expect(settled.plans[1]).toMatchObject({ key: "k1", race: "long", uma: 1, style: "pace", target_score: 18000, order: 0, cards: plans[0].cards, parents: plans[0].parents })
		// The original stays in Mile for the other lineup's slot.
		expect(settled.plans[0]).toBe(plans[0])
	})

	it("keeps her as a slot of its own, with the plan's target, when the new race's bench is full", () => {
		let plans = mile([], 1, "a", 18000)
		for (let index = 0; index < PLANS_PER_RACE; index++) plans = addPlan(plans, newPlan(plans, { key: `l${index}`, race: "long", uma: 3, style: "end" }))
		const races = { ...emptyRaces(), long: [{ ...newSlot(1, "pace"), planned_runner: "a" }, null, null] }
		const settled = settlePlans(races, plans, keys())
		expect(settled.races.long[0]).toMatchObject({ planned_runner: null, target_score: 18000 })
		expect(settled.plans).toBe(plans)
	})
})
