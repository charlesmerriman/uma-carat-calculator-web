import { describe, expect, it } from "vitest"
import type { CatalogueSupportCard, CatalogueUma } from "../types/pvpTeam"
import type { TrialsPlannedRunner, TrialsRaces } from "../types/teamTrials"
import { emptyRaces, newSlot, setStyle, type TrialsBook } from "../utils/teamTrialsLineup"
import { makeUma } from "./fixtures/teamTrialsFixture"
import {
	PLANS_PER_RACE, addPlan, benchFull, editPlan, heldBy, inheritedStars, newPlan, planFromVeteran, planSlot, plansOf, putInSlot, removePlan,
	settlePlans, slotToPlan, takeBack, updatePlan, withCard, withParent, withParentSparks, withPlanStyle,
} from "../utils/teamTrialsPlans"
import { canBeParent, sameCharacter } from "../utils/parents"
import type { GameIdIndex } from "../utils/veteranGameData"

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

describe("a plan's deck and parents (PR 5.5)", () => {
	const plan = newPlan([], { key: "a", race: "mile", uma: 1, style: "pace" })

	it("puts a card in a slot, replaces it, and empties it, in slot order", () => {
		let next = withCard(plan, 6, 77)
		next = withCard(next, 1, 501)
		expect(next.cards).toEqual([{ slot: 1, support_card: 501 }, { slot: 6, support_card: 77 }])
		next = withCard(next, 1, 502)
		expect(next.cards).toEqual([{ slot: 1, support_card: 502 }, { slot: 6, support_card: 77 }])
		expect(withCard(next, 6, null).cards).toEqual([{ slot: 1, support_card: 502 }])
		// Nothing mutated: the saver tells a changed plan by a new object.
		expect(plan.cards).toEqual([])
	})

	it("sets a parent, links or unlinks her veteran, and empties the place", () => {
		let next = withParent(plan, 2, { uma: 8, trained_uma: null })
		next = withParent(next, 1, { uma: 31, trained_uma: 340 })
		expect(next.parents).toEqual([{ position: 1, uma: 31, trained_uma: 340 }, { position: 2, uma: 8, trained_uma: null }])
		expect(withParent(next, 1, null).parents).toEqual([{ position: 2, uma: 8, trained_uma: null }])
	})

	it("keeps a borrowed parent's typed sparks only for the same outfit with no veteran", () => {
		const typed = withParentSparks(withParent(plan, 2, { uma: 8, trained_uma: null }), 2, [103, 3202])
		expect(typed.parents).toEqual([{ position: 2, uma: 8, trained_uma: null, sparks: [103, 3202] }])
		// Picked again: still hers.
		expect(withParent(typed, 2, { uma: 8, trained_uma: null }).parents[0].sparks).toEqual([103, 3202])
		// Another outfit, or her as the player's veteran: none carried over.
		expect(withParent(typed, 2, { uma: 9, trained_uma: null }).parents).toEqual([{ position: 2, uma: 9, trained_uma: null }])
		expect(withParent(typed, 2, { uma: 8, trained_uma: 340 }).parents).toEqual([{ position: 2, uma: 8, trained_uma: 340 }])
	})

	it("types sparks on a borrowed parent only", () => {
		const both = withParent(withParent(plan, 1, { uma: 31, trained_uma: 340 }), 2, { uma: 8, trained_uma: null })
		const next = withParentSparks(withParentSparks(both, 1, [101]), 2, [202])
		expect(next.parents).toEqual([{ position: 1, uma: 31, trained_uma: 340 }, { position: 2, uma: 8, trained_uma: null, sparks: [202] }])
		expect(withParentSparks(plan, 1, [101])).toEqual(plan)
	})

	it("edits one plan of the list, by key", () => {
		const plans = mile(mile([], 1, "a"), 2, "b")
		const next = editPlan(plans, "b", (each) => withCard(each, 1, 9))
		expect(next[0]).toBe(plans[0])
		expect(next[1].cards).toEqual([{ slot: 1, support_card: 9 }])
	})

	it("matches a character the server's way: the same outfit, or the same character id", () => {
		const oguri = { id: 1, character_id: 1006 }
		expect(sameCharacter(oguri, { id: 1, character_id: 1006 })).toBe(true)
		// Oguri Cap (Christmas): another outfit of her.
		expect(sameCharacter(oguri, { id: 40, character_id: 1006 })).toBe(true)
		expect(sameCharacter(oguri, { id: 2, character_id: 1001 })).toBe(false)
		// No character id: matched by herself alone.
		expect(sameCharacter({ id: 5, character_id: null }, { id: 6, character_id: null })).toBe(false)
	})

	it("never offers a parent of the runner's character or of the other parent's", () => {
		const oguri = { id: 1, character_id: 1006 }
		const maruzensky = { id: 2, character_id: 1004 }
		const maruSummer = { id: 20, character_id: 1004 }
		const goldShip = { id: 3, character_id: 1007 }
		expect(canBeParent(maruzensky, oguri, undefined)).toBe(true)
		expect(canBeParent({ id: 40, character_id: 1006 }, oguri, undefined)).toBe(false)
		// Beside Maruzensky: not her again, not her Summer outfit, anyone else.
		expect(canBeParent(maruzensky, oguri, maruzensky)).toBe(false)
		expect(canBeParent(maruSummer, oguri, maruzensky)).toBe(false)
		expect(canBeParent(goldShip, oguri, maruzensky)).toBe(true)
		// No character id: matched by herself alone.
		expect(canBeParent({ id: 5, character_id: null }, oguri, { id: 6, character_id: null })).toBe(true)
	})

	describe("a stronger runner's plan, from her veteran", () => {
		const uma = (id: number, gameId: number, character: number) => ({ id, game_id: gameId, character_id: character }) as CatalogueUma
		const card = (id: number, gameId: number) => ({ id, game_id: gameId }) as CatalogueSupportCard
		const byGameId: GameIdIndex = {
			umas: new Map([[102301, uma(23, 102301, 1023)], [101401, uma(14, 101401, 1014)], [100601, uma(6, 100601, 1006)]]),
			cards: new Map([[30036, card(501, 30036)], [30074, card(502, 30074)], [30078, card(506, 30078)]]),
		}
		const runner = { id: 1, character_id: 1006 }
		const relative = (position: number, cardId: number | null) => ({ position, cardId, grade: null, sparks: [], saddles: null, grandparents: [] })

		it("copies her deck by slot and her parents as bare outfits, through the game's ids", () => {
			const game = {
				deck: [
					{ position: 1, cardId: 30036, limitBreak: 4 },
					{ position: 2, cardId: 30074, limitBreak: 2 },
					// A card the site doesn't have yet: left out.
					{ position: 3, cardId: 39999, limitBreak: 4 },
					{ position: 6, cardId: 30078, limitBreak: 4 },
				],
				parents: [relative(10, 102301), relative(20, 101401)],
			}
			expect(planFromVeteran(game, byGameId, runner)).toEqual({
				cards: [{ slot: 1, support_card: 501 }, { slot: 2, support_card: 502 }, { slot: 6, support_card: 506 }],
				parents: [{ position: 1, uma: 23, trained_uma: null }, { position: 2, uma: 14, trained_uma: null }],
			})
		})

		it("leaves out a parent the server would refuse, and an outfit the site doesn't have", () => {
			const game = { deck: [], parents: [relative(10, 100601), relative(20, null)] }
			expect(planFromVeteran(game, byGameId, runner)).toEqual({ cards: [], parents: [] })
		})

		it("leaves out a second parent of the first one's character", () => {
			const game = { deck: [], parents: [relative(10, 102301), relative(20, 102301)] }
			expect(planFromVeteran(game, byGameId, runner)).toEqual({ cards: [], parents: [{ position: 1, uma: 23, trained_uma: null }] })
		})

		it("starts empty with no game data on record", () => {
			expect(planFromVeteran(null, byGameId, runner)).toEqual({ cards: [], parents: [] })
		})

		it("becomes her plan, holding her target; her slot keeps its veteran and stays stronger", () => {
			const goal = { ...emptyRaces(), mile: [{ ...newSlot(1, "late", 340), retrain: true, target_score: 21000 }, null, null] }
			const start = { cards: [{ slot: 1, support_card: 501 }], parents: [{ position: 1 as const, uma: 23, trained_uma: null }] }
			const made = slotToPlan(goal, { race: "mile", index: 0 }, [], "p2", 21000, start)
			expect(made?.plans).toEqual([expect.objectContaining({ key: "p2", uma: 1, style: "late", target_score: 21000, ...start })])
			expect(made?.races.mile[0]).toEqual({ uma: 1, style: "late", trained_uma: 340, target_score: null, retrain: true, planned_runner: "p2" })
		})
	})

	describe("the stars she inherits", () => {
		const total = (kind: "stat" | "aptitude", name: string, stars: number) => ({ kind, name, stars })

		it("sums both parents' legacies by name, blue first, most stars first", () => {
			const first = { totals: [total("stat", "Speed", 7), total("aptitude", "Turf", 3), total("stat", "Power", 2)] }
			const second = { totals: [total("aptitude", "Mile", 6), total("stat", "Speed", 2), total("aptitude", "Turf", 2)] }
			expect(inheritedStars([first, second])).toEqual([
				total("stat", "Speed", 9),
				total("stat", "Power", 2),
				total("aptitude", "Mile", 6),
				total("aptitude", "Turf", 5),
			])
		})

		it("is empty with no linked parent", () => {
			expect(inheritedStars([])).toEqual([])
		})
	})
})

describe("putInSlot and its Undo", () => {
	const book: TrialsBook = { umasById: new Map([1, 2, 3, 4, 5].map((id) => [id, makeUma(id)])), veteransById: new Map() }
	/** A plans for the Mile, B too, C for the Long. */
	const A = { ...newPlan([], { key: "a", race: "mile", uma: 1, style: "pace" }) }
	const B = { ...newPlan([A], { key: "b", race: "mile", uma: 2, style: "end" }) }
	const C = { ...newPlan([], { key: "c", race: "long", uma: 3, style: "late" }) }
	const plans = [A, B, C]
	const at = (index: number) => ({ race: "mile" as const, index })
	/** Press, then Undo at once: the lineup saved before comes back, the same object. */
	const press = (races: TrialsRaces, index: number, slot = planSlot(A)) => {
		const put = putInSlot({ saved: races, races, plans }, at(index), slot, book, keys())
		return { put, back: takeBack(put.move, { races: put.races, other: emptyRaces(), plans: put.plans }, book) }
	}

	it("fills an empty place, and Undo empties it", () => {
		const races = { ...emptyRaces(), mile: [newSlot(4, "front", 40), null, null] }
		const { put, back } = press(races, 1)
		expect(put.races.mile).toEqual([newSlot(4, "front", 40), planSlot(A), null])
		// Nothing about the plans changes, so the saver sends only the lineup.
		expect(put.plans).toBe(plans)
		expect(back).toEqual({ races, plans })
		expect(back.races).toBe(races)
	})

	it("takes a veteran's place, and Undo puts her back as she was", () => {
		const stronger = { ...newSlot(4, "front", 40), retrain: true, target_score: 21000 }
		const races = { ...emptyRaces(), mile: [stronger, newSlot(5, "late", 50), null] }
		const { put, back } = press(races, 0)
		expect(put.races.mile).toEqual([planSlot(A), newSlot(5, "late", 50), null])
		expect(back.races.mile).toEqual([stronger, newSlot(5, "late", 50), null])
	})

	it("sends the plan she replaces to the bench, and Undo swaps the two again", () => {
		const races = { ...emptyRaces(), mile: [planSlot(B), null, null] }
		const { put, back } = press(races, 0)
		expect(put.races.mile[0]).toEqual(planSlot(A))
		expect(heldBy(put.races, "b")).toBeNull()
		expect(put.plans).toContain(B)
		expect(back.races.mile[0]).toEqual(planSlot(B))
		expect(heldBy(back.races, "a")).toBeNull()
	})

	it("moves her from another race, copying the plan that trades with her, and Undo leaves no copy behind", () => {
		// Her own veteran runs the Long; B's plan stands in the Mile place pressed.
		const races = { ...emptyRaces(), mile: [planSlot(B), null, null], long: [newSlot(1, "late", 10), null, null] }
		const { put, back } = press(races, 0)
		expect(put.races.mile[0]).toEqual(planSlot(A))
		expect(put.races.long[0]).toEqual({ ...planSlot(B), planned_runner: "k1" })
		expect(put.move.copies).toEqual(["k1"])
		expect(back.races).toBe(races)
		expect(back.plans.map((plan) => plan.key)).toEqual(["a", "b", "c"])
	})

	it("gives back a Goal that held nothing as empty, not as the Current lineup it read as", () => {
		const current = { ...emptyRaces(), mile: [newSlot(4, "front", 40), null, null] }
		const goal = emptyRaces()
		const put = putInSlot({ saved: goal, races: current, plans }, at(0), planSlot(A), book, keys())
		expect(takeBack(put.move, { races: put.races, other: current, plans }, book).races).toBe(goal)
	})

	it("keeps an edit made before Undo: only the places the press changed go back", () => {
		const races = { ...emptyRaces(), mile: [planSlot(B), newSlot(4, "front", 40), null], long: [newSlot(1, "late", 10), null, null] }
		const put = putInSlot({ saved: races, races, plans }, at(0), planSlot(A), book, keys())
		// Meanwhile the other runner's strategy changes, and so does B's, on the bench.
		const now = setStyle(put.races, at(1), "pace")
		const later = updatePlan(put.plans, "b", { style: "late" })
		const back = takeBack(put.move, { races: now, other: emptyRaces(), plans: later }, book)
		expect(back.races.mile).toEqual([{ ...planSlot(B), style: "late" }, newSlot(4, "pace", 40), null])
		expect(back.races.long).toEqual([newSlot(1, "late", 10), null, null])
		expect(back.plans.map((plan) => plan.key)).toEqual(["a", "b", "c"])
	})

	/** A veteran (id 10) from "Ran it before", in place of a bench plan. */
	const past = newSlot(1, "pace", 10)

	it("puts a veteran over a plan, who goes to the bench, and Undo swaps them back", () => {
		const races = { ...emptyRaces(), mile: [planSlot(B), null, null] }
		const { put, back } = press(races, 0, past)
		expect(put.races.mile[0]).toEqual(past)
		expect(heldBy(put.races, "b")).toBeNull()
		expect(put.plans).toBe(plans)
		expect(back.races).toBe(races)
	})

	it("moves a veteran out of another race, and Undo gives back her target there and leaves no plan copy", () => {
		// She runs the Long as her stronger self; B's plan, in the Mile place pressed, trades into the Long.
		const stronger = { ...newSlot(1, "late", 10), retrain: true, target_score: 21000 }
		const races = { ...emptyRaces(), mile: [planSlot(B), null, null], long: [null, stronger, null] }
		const put = putInSlot({ saved: races, races, plans }, at(0), past, book, keys())
		expect(put.races.mile[0]).toEqual(past)
		expect(put.races.long[1]).toEqual({ ...planSlot(B), planned_runner: "k1" })
		// Something else changed first, so Undo works place by place, not from the saved copy.
		const now = { ...put.races, dirt: [newSlot(4, "front", 40), null, null] }
		const back = takeBack(put.move, { races: now, other: emptyRaces(), plans: put.plans }, book)
		expect(back.races).toEqual({ ...races, dirt: [newSlot(4, "front", 40), null, null] })
		expect(back.plans.map((plan) => plan.key)).toEqual(["a", "b", "c"])
	})
})
