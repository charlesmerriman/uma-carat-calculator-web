import { describe, expect, it } from "vitest"
import { ALL_A, BLANK, RULES, makeBook, makeUma, makeVeteran } from "./fixtures/teamTrialsFixture"
import {
	emptyRaces, goalMode, isEmpty, makeAce, newSlot, normaliseRaces, placeRunner, placedCount, removeRunner, sameRaces, sameSlot,
	planLineages, plannedLetters, setStyle, setTargets, sharedStyles, slotRating, slotSubject, teamRating, whereOnTeam, withoutPlan,
} from "../utils/teamTrialsLineup"
import { newPlan, planSlot, plansByKey, settlePlans } from "../utils/teamTrialsPlans"
import { trialsRace } from "../utils/teamTrialsRating"

/**
 * A lineup's edits and what each kind of slot counts (utils/teamTrialsLineup.ts).
 * The hand-entry states are the plan's table, one test each
 * (notes/team-trials-plan.md, "A veteran typed in by hand, and an empty Collection").
 */

const medium = trialsRace("medium")
const dirt = trialsRace("dirt")

// Umas 1 and 2 are two outfits of one character; 3 and 4 stand alone.
const umas = [makeUma(1, { character_id: 1001 }), makeUma(2, { character_id: 1001 }), makeUma(3), makeUma(4, { apt: { ...ALL_A, dirt: 3, late: 8 } })]
const veterans = [
	makeVeteran(11, 1, { rank_score: 20000 }),
	makeVeteran(12, 2, { rank_score: 15000 }),
	makeVeteran(13, 3, { rank_score: 10000, apt: { ...ALL_A, turf: 6 } }),
]
const book = makeBook(umas, veterans)

describe("what a slot counts", () => {
	it("counts a linked veteran at her evaluation times the rates", () => {
		expect(slotRating(RULES, newSlot(3, "pace", 13), medium, book)).toBe(9000)
	})

	it("counts a plan as nothing on the current lineup, and her target on the goal", () => {
		const plan = { ...newSlot(4, "late"), target_score: 20000 }
		expect(slotSubject(plan, book).kind).toBe("plan")
		expect(slotRating(RULES, plan, dirt, book)).toBe(0)
		// Uma 4 starts with Dirt E (50%) and Late S (102%): 20,000 × 100% × 50% × 102%.
		expect(slotRating(RULES, plan, dirt, book, true)).toBe(10200)
	})

	it("counts a plan with no target as nothing, even on the goal", () => {
		expect(slotRating(RULES, newSlot(4, "late"), dirt, book, true)).toBe(0)
	})

	it("counts the same uma, stronger, at her target and her letters today, on the goal only", () => {
		const stronger = { ...newSlot(3, "pace", 13), target_score: 12000, retrain: true }
		expect(slotSubject(stronger, book).kind).toBe("stronger")
		expect(slotRating(RULES, stronger, medium, book)).toBe(9000)
		// Her Turf is still B (90%): 12,000 × 90%. No aimed letter lifts it any more.
		expect(slotRating(RULES, stronger, medium, book, true)).toBe(10800)
	})

	it("reads stronger from the tag: a target alone leaves a veteran a veteran", () => {
		const targetOnly = { ...newSlot(3, "pace", 13), target_score: 12000 }
		expect(slotSubject(targetOnly, book).kind).toBe("veteran")
		expect(slotRating(RULES, targetOnly, medium, book, true)).toBe(9000)
	})

	it("counts a stronger runner with no target at her evaluation today", () => {
		const stronger = { ...newSlot(3, "pace", 13), retrain: true }
		expect(slotSubject(stronger, book)).toMatchObject({ kind: "stronger", target: null, goalScore: 10000 })
		expect(slotRating(RULES, stronger, medium, book, true)).toBe(9000)
	})

	it("reads a stronger runner whose veteran is gone as a plan", () => {
		const gone = { ...newSlot(3, "pace", 999), target_score: 12000, retrain: true }
		expect(slotSubject(gone, book).kind).toBe("plan")
	})

	it("reads a veteran the Collection no longer has as a plan", () => {
		const gone = newSlot(3, "pace", 999)
		expect(slotSubject(gone, book).kind).toBe("plan")
		expect(slotRating(RULES, gone, medium, book)).toBe(0)
	})
})

describe("a veteran typed in by hand", () => {
	it("with a score and no grade counts her score times the rates", () => {
		const hand = makeBook(umas, [makeVeteran(21, 3, { source: "manual", rank_grade: null, rank_score: 12345 })])
		expect(slotRating(RULES, newSlot(3, "pace", 21), medium, hand)).toBe(12345)
	})

	it("with no score counts 0, like a plan", () => {
		const hand = makeBook(umas, [makeVeteran(21, 3, { source: "manual", rank_grade: null, rank_score: null })])
		const slot = newSlot(3, "pace", 21)
		expect(slotSubject(slot, hand).kind).toBe("veteran")
		expect(slotSubject(slot, hand).score).toBeNull()
		expect(slotRating(RULES, slot, medium, hand)).toBe(0)
	})

	it("with a blank aptitude leaves that rate out of the sum", () => {
		const hand = makeBook(umas, [makeVeteran(21, 3, { source: "manual", rank_score: 10000, apt: { ...BLANK, turf: 6, pace: 7 } })])
		// Medium is blank, Turf B is 90%, Pace A is 100%.
		expect(slotRating(RULES, newSlot(3, "pace", 21), medium, hand)).toBe(9000)
	})
})

describe("an empty Collection", () => {
	it("still plans a full team that counts nothing yet", () => {
		const nobody = makeBook(umas, [])
		let races = emptyRaces()
		races = placeRunner(races, { race: "medium", index: 0 }, newSlot(3, "pace"), nobody)
		races = placeRunner(races, { race: "dirt", index: 0 }, newSlot(4, "late"), nobody)
		expect(placedCount(races, 3)).toBe(2)
		expect(teamRating(RULES, races, 3, nobody)).toBe(0)
	})
})

describe("placeRunner", () => {
	const at = (race: "medium" | "dirt" | "long", index: number) => ({ race, index })

	it("fills an empty place", () => {
		const races = placeRunner(emptyRaces(), at("medium", 1), newSlot(3, "pace", 13), book)
		expect(races.medium[1]?.trained_uma).toBe(13)
		expect(placedCount(races, 3)).toBe(1)
	})

	it("moves a runner who is already on the team, and the two trade places", () => {
		let races = emptyRaces()
		races = placeRunner(races, at("medium", 0), newSlot(1, "front", 11), book)
		races = placeRunner(races, at("dirt", 0), newSlot(3, "pace", 13), book)
		races = placeRunner(races, at("dirt", 0), newSlot(1, "front", 11), book)
		expect(races.dirt[0]?.uma).toBe(1)
		expect(races.medium[0]?.uma).toBe(3)
		expect(placedCount(races, 3)).toBe(2)
	})

	it("treats another outfit of the same character as the same runner", () => {
		let races = placeRunner(emptyRaces(), at("medium", 0), newSlot(1, "front", 11), book)
		races = placeRunner(races, at("long", 2), newSlot(2, "pace", 12), book)
		expect(races.medium[0]).toBeNull()
		expect(races.long[2]?.uma).toBe(2)
		expect(whereOnTeam(races, 1, book)).toEqual(at("long", 2))
	})

	it("replaces the runner in the place when the newcomer was not on the team", () => {
		let races = placeRunner(emptyRaces(), at("medium", 0), newSlot(3, "pace", 13), book)
		races = placeRunner(races, at("medium", 0), newSlot(4, "late"), book)
		expect(races.medium[0]?.uma).toBe(4)
		expect(placedCount(races, 3)).toBe(1)
	})

	it("never mutates the lineup it was given", () => {
		const before = emptyRaces()
		placeRunner(before, at("medium", 0), newSlot(3, "pace", 13), book)
		expect(isEmpty(before)).toBe(true)
	})
})

describe("the other edits", () => {
	const start = placeRunner(
		placeRunner(emptyRaces(), { race: "medium", index: 0 }, newSlot(3, "pace", 13), book),
		{ race: "medium", index: 2 }, newSlot(4, "late"), book
	)

	it("makes a runner the Ace by trading with the Ace", () => {
		const races = makeAce(start, { race: "medium", index: 2 })
		expect(races.medium.map((slot) => slot?.uma ?? null)).toEqual([4, null, 3])
		expect(makeAce(start, { race: "medium", index: 0 })).toBe(start)
	})

	it("removes a runner and leaves the places after her where they are", () => {
		const races = removeRunner(start, { race: "medium", index: 0 })
		expect(races.medium.map((slot) => slot?.uma ?? null)).toEqual([null, null, 4])
	})

	it("changes a strategy and keeps the target", () => {
		const aimed = setTargets(start, { race: "medium", index: 2 }, { target_score: 19000 })
		const races = setStyle(aimed, { race: "medium", index: 2 }, "end")
		expect(races.medium[2]).toMatchObject({ style: "end", target_score: 19000 })
	})

	it("says which strategies a race's runners share", () => {
		const shared = sharedStyles([newSlot(1, "end"), newSlot(3, "end"), newSlot(4, "pace")])
		expect([...shared]).toEqual([["end", 2]])
		expect(sharedStyles([newSlot(1, "end"), null, newSlot(4, "pace")]).size).toBe(0)
	})

	it("counts only the rows the class fields", () => {
		expect(placedCount(start, 3)).toBe(2)
		expect(placedCount(start, 1)).toBe(1)
		expect(teamRating(RULES, start, 1, book)).toBe(9000)
	})
})

describe("withoutPlan: a plan deleted from the other lineup's bench", () => {
	// Uma 4 planned for Medium, beside uma 3's veteran; uma 1's veteran runs Sprint.
	const plan = newPlan([], { key: "p-medium", race: "medium", uma: 4, style: "late", target_score: 16000 })
	const races = { ...emptyRaces(), sprint: [newSlot(1, "front", 11), null, null], medium: [newSlot(3, "pace", 13), planSlot(plan), null] }

	it("empties the slot that runs her and leaves every other one as it was", () => {
		const out = withoutPlan(races, "p-medium")
		expect(out.medium).toEqual([newSlot(3, "pace", 13), null, null])
		// The races she isn't in are the same lists: nothing else is rewritten.
		expect(out.sprint).toBe(races.sprint)
		expect(out.mile).toBe(races.mile)
	})

	it("never touches a bare plan of her outfit or another plan's slot", () => {
		const other = newPlan([], { key: "p-other", race: "dirt", uma: 4, style: "late" })
		const lineup = { ...emptyRaces(), medium: [newSlot(4, "late"), null, null], dirt: [planSlot(other), null, null] }
		// Nobody runs her: the same object back, so the caller writes nothing.
		expect(withoutPlan(lineup, "p-medium")).toBe(lineup)
	})

	it("empties a Goal 'same uma, stronger' slot whose new deck is the plan, veteran and all", () => {
		const stronger = newPlan([], { key: "p-stronger", race: "medium", uma: 3, style: "pace", target_score: 12000 })
		const goal = { ...emptyRaces(), medium: [{ ...planSlot(stronger), trained_uma: 13, retrain: true }, newSlot(4, "late"), null] }
		expect(withoutPlan(goal, "p-stronger").medium).toEqual([null, newSlot(4, "late"), null])
	})
})

describe("normaliseRaces", () => {
	it("pads a short or missing race to three places", () => {
		const races = normaliseRaces({ medium: [newSlot(3, "pace", 13)] })
		expect(races.medium).toHaveLength(3)
		expect(races.sprint).toEqual([null, null, null])
		expect(sameRaces(normaliseRaces(null), emptyRaces())).toBe(true)
	})

	it("keeps only the fields a save sends: the server's old target letters are dropped", () => {
		const wire = { uma: 3, style: "pace" as const, trained_uma: 13, target_score: 12000, retrain: true, target_distance: 8, target_surface: 7, target_style: null }
		// A slot from before plans has no planned_runner: it reads as none.
		expect(normaliseRaces({ medium: [wire] }).medium[0]).toEqual({ uma: 3, style: "pace", trained_uma: 13, target_score: 12000, retrain: true, planned_runner: null })
	})

	it("reads a slot with no retrain the old way: a veteran with a target is her stronger self", () => {
		const old = { uma: 3, style: "pace" as const, trained_uma: 13, target_score: 12000 }
		const races = normaliseRaces({ medium: [old, { ...old, target_score: null }, { ...old, trained_uma: null }] })
		expect(races.medium.map((slot) => slot?.retrain)).toEqual([true, false, false])
	})
})

describe("a slot that runs a planned runner", () => {
	// Uma 4 planned for Medium with a target of 16,000; her slot's own target is null, as the server saves it.
	const plan = newPlan([], { key: "p-medium", race: "medium", uma: 4, style: "late", target_score: 16000 })
	const withPlans = { ...book, plansByKey: plansByKey([plan]) }

	it("reads the plan's target, not the slot's", () => {
		const subject = slotSubject(planSlot(plan), withPlans)
		expect(subject.kind).toBe("plan")
		expect(subject.plan?.key).toBe("p-medium")
		expect(subject.target).toBe(16000)
		// On the Goal she counts her plan's target: Medium A, Turf A, Late S 102%.
		expect(slotRating(RULES, planSlot(plan), medium, withPlans, true)).toBe(16320)
	})

	it("counts the letters she starts with once her parents are picked, on the slot and the board", () => {
		// Uma 4's Dirt E, raised to C by her parents' pinks (the page's book carries the letters: hooks/usePlanLetters.ts).
		const dirtPlan = newPlan([], { key: "p-dirt", race: "dirt", uma: 4, style: "late", target_score: 20000 })
		const raised = { ...book, plansByKey: plansByKey([dirtPlan]), lettersByPlan: new Map([["p-dirt", { ...ALL_A, dirt: 5, late: 8 }]]) }
		const races = { ...emptyRaces(), dirt: [planSlot(dirtPlan), null, null] }
		expect(slotSubject(planSlot(dirtPlan), raised).apt.dirt).toBe(5)
		// Dirt C is 70%: 20,000 × 100% × 70% × 102%, where her own Dirt E (50%) gave 10,200.
		expect(slotRating(RULES, planSlot(dirtPlan), dirt, raised, true)).toBe(14280)
		expect(teamRating(RULES, races, 3, raised, true)).toBe(14280)
		expect(teamRating(RULES, races, 3, { ...raised, lettersByPlan: undefined }, true)).toBe(10200)
	})

	describe("a Stronger runner whose slot runs a plan (the owner, 2026-12-17)", () => {
		const strongerPlan = newPlan([], { key: "p-stronger", race: "medium", uma: 3, style: "pace", target_score: 12000 })
		const slot = { ...planSlot(strongerPlan), trained_uma: 13, retrain: true }
		const withPlan = { ...book, plansByKey: plansByKey([strongerPlan]), lineageByPlan: planLineages([{ ...emptyRaces(), medium: [slot, null, null] }], book) }

		it("counts the letters her new career starts with once a parent is picked", () => {
			// Her copied parents' pinks start her at Turf C (her veteran finished at B): 12,000 × 70%.
			const started = { ...withPlan, lettersByPlan: new Map([["p-stronger", { ...ALL_A, turf: 5 }]]) }
			expect(slotSubject(slot, started).apt.turf).toBe(5)
			expect(slotRating(RULES, slot, medium, started, true)).toBe(8400)
			expect(teamRating(RULES, { ...emptyRaces(), medium: [slot, null, null] }, 3, started, true)).toBe(8400)
			// The bench and the picker read the same helper.
			expect(plannedLetters(strongerPlan, started).turf).toBe(5)
		})

		it("counts her evaluation today at her veteran's letters when her plan has no target", () => {
			// "No weaker than now": 10,000 today at Turf B, never 10,000 at the new career's Turf C.
			const untargeted = { ...strongerPlan, target_score: null }
			const book2 = { ...withPlan, plansByKey: plansByKey([untargeted]), lettersByPlan: new Map([["p-stronger", { ...ALL_A, turf: 5 }]]) }
			expect(slotSubject(slot, book2).apt.turf).toBe(6)
			expect(slotRating(RULES, slot, medium, book2, true)).toBe(9000)
			// Off the Goal she is her veteran today whatever her plan says.
			const started = { ...withPlan, lettersByPlan: new Map([["p-stronger", { ...ALL_A, turf: 5 }]]) }
			expect(slotRating(RULES, slot, medium, started)).toBe(9000)
		})

		it("keeps her veteran's letters with no parent (her plan isn't in the letters)", () => {
			// Her Turf B stands: 12,000 × 90%.
			expect(slotSubject(slot, withPlan).apt.turf).toBe(6)
			expect(slotRating(RULES, slot, medium, withPlan, true)).toBe(10800)
			expect(plannedLetters(strongerPlan, withPlan).turf).toBe(6)
		})

		it("links a plan to the veteran of the Stronger slot that holds her, and nothing else", () => {
			expect(withPlan.lineageByPlan).toEqual(new Map([["p-stronger", 13]]))
			// A plain plan slot, a veteran slot without the tag, and a veteran the Collection lost: no link.
			const plain = { ...planSlot(strongerPlan), planned_runner: "p-plain" }
			const untagged = { ...slot, retrain: false, planned_runner: "p-untagged" }
			const lost = { ...slot, trained_uma: 99, planned_runner: "p-lost" }
			expect(planLineages([{ ...emptyRaces(), medium: [plain, untagged, lost] }], book).size).toBe(0)
		})
	})

	it("reads its own target when the book doesn't know the plan", () => {
		const slot = { ...planSlot(plan), target_score: 9000 }
		expect(slotSubject(slot, book).target).toBe(9000)
	})

	it("is a different slot from the same uma with no plan, so the Goal reads it as someone else", () => {
		const bare = newSlot(4, "late")
		expect(sameSlot(planSlot(plan), bare)).toBe(false)
		expect(sameSlot(planSlot(plan), { ...planSlot(plan) })).toBe(true)
		const current = { ...emptyRaces(), medium: [bare, null, null] }
		const goal = { ...emptyRaces(), medium: [planSlot(plan), null, null] }
		expect(goalMode(goal.medium[0], current.medium[0])).toBe("else")
	})

	it("is copied into the new race when a trade carries her there, and the copy is slotted", () => {
		// Uma 4 runs Medium on her plan; uma 1 runs Dirt. Putting uma 1 in Medium's place sends uma 4 to Dirt.
		let races = { ...emptyRaces(), medium: [planSlot(plan), null, null] }
		races = placeRunner(races, { race: "dirt", index: 0 }, newSlot(1, "front", 11), book)
		races = placeRunner(races, { race: "medium", index: 0 }, newSlot(1, "front", 11), book)
		// placeRunner itself only trades: she is in Dirt still pointing at her Medium plan.
		expect(races.dirt[0]?.planned_runner).toBe("p-medium")
		const settled = settlePlans(races, [plan], () => "p-dirt")
		expect(settled.races.dirt[0]?.planned_runner).toBe("p-dirt")
		expect(settled.plans.map((each) => [each.key, each.race, each.target_score])).toEqual([
			["p-medium", "medium", 16000],
			["p-dirt", "dirt", 16000],
		])
	})
})
