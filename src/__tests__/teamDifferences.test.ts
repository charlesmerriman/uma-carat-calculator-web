import { describe, expect, it } from "vitest"
import type { PvpGuide, PvpSkillRef, PvpStyle } from "../types/pvpGuide"
import type { CatalogueSkillLink, MemberStyle, PvpTeamMember } from "../types/pvpTeam"
import type { PlannedParent } from "../types/parents"
import type { VeteranGame } from "../utils/veteranGameData"
import { cardDifferences, differentParents, pairMembers, sameTeam, skillDifferences } from "../utils/teamDifferences"

/** What differs between two teams for one event (notes/compare-teams-plan.md). */

const UMAS = new Map([
	[1, { name: "Sweep Tosho", character_id: 1044, skills: [{ skill: 900, source: "unique" }] as CatalogueSkillLink[] }],
	[2, { name: "Oguri Cap", character_id: 1006, skills: [] }],
	[3, { name: "Oguri Cap (Christmas)", character_id: 1006, skills: [] }],
	[4, { name: "Maruzensky", character_id: 1004, skills: [] }],
	[5, { name: "Unnumbered A", character_id: null, skills: [] }],
	[6, { name: "Unnumbered B", character_id: null, skills: [] }],
])
const hint = (...ids: number[]): CatalogueSkillLink[] => ids.map((skill) => ({ skill, source: "hint" }))
const CARDS = new Map([
	[10, { name: "Kitasan Black", skills: hint(100) }],
	[11, { name: "Mr. C.B.", skills: hint(101, 102) }],
	[12, { name: "Agnes Tachyon", skills: hint(103) }],
	[13, { name: "Gold teacher", skills: hint(111) }],
	[14, { name: "White teacher", skills: hint(110) }],
	[90, { name: "Your best SSR Speed card", skills: [] }],
])
const index = { umasById: UMAS, cardsById: CARDS }

const member = (position: number, uma: number, style: MemberStyle, cards: number[] = [], more: Partial<PvpTeamMember> = {}): PvpTeamMember => ({
	position, uma, style, cards: cards.map((support_card, at) => ({ slot: at + 1, support_card })), ...more,
})

const skill = (id: number, name: string, more: Partial<PvpSkillRef> = {}): PvpSkillRef =>
	({ id, name, description: "", image: null, rarity: 1, unique_of: null, version: "○ white", tier: 1, is_evolved: false, versions: [], ...more }) as PvpSkillRef
const row = (ref: PvpSkillRef, style: PvpStyle, tier: number | null, category = "speed") => ({ style, category, tier, order: 0, note: "", skill: ref })
const guideOf = (...rows: ReturnType<typeof row>[]) => ({ skill_recommendations: rows }) as unknown as PvpGuide
const names = (found: { skill: PvpSkillRef }[]) => found.map((each) => each.skill.name)

describe("pairMembers", () => {
	const pairs = (left: PvpTeamMember[], right: PvpTeamMember[]) => pairMembers(left, right, UMAS).map((pair) => [pair.left?.uma ?? null, pair.right?.uma ?? null])

	it("finds the same character first, in any outfit and any order", () => {
		expect(pairs([member(0, 1, "end"), member(1, 2, "late"), member(2, 4, "front")], [member(0, 4, "front"), member(1, 3, "pace"), member(2, 1, "end")])).toEqual([[1, 1], [2, 3], [4, 4]])
	})

	it("then the same style, then team order", () => {
		expect(pairs([member(0, 1, "end"), member(1, 2, "late")], [member(0, 4, "front"), member(1, 5, "end")])).toEqual([[1, 5], [2, 4]])
	})

	it("never takes two umas without a character number for one character", () => {
		expect(pairs([member(0, 5, "end"), member(1, 1, "late")], [member(0, 6, "late"), member(1, 4, "end")])).toEqual([[5, 4], [1, 6]])
	})

	it("leaves an empty spot beside whoever is left over, on either side", () => {
		expect(pairs([member(0, 1, "end")], [member(0, 4, "front"), member(2, 1, "end")])).toEqual([[1, 1], [null, 4]])
		expect(pairs([member(0, 1, "end"), member(1, 4, "front")], [member(0, 4, "front")])).toEqual([[1, null], [4, 4]])
	})
})

describe("cardDifferences", () => {
	it("lists only the cards one deck has, and a move to the borrow slot is no difference", () => {
		const right = { ...member(0, 1, "end"), cards: [{ slot: 1, support_card: 12 }, { slot: 6, support_card: 10 }] }
		expect(cardDifferences(member(0, 1, "end", [10, 11]), right)).toEqual({ left: [11], right: [12] })
	})

	it("counts a doubled placeholder", () => {
		expect(cardDifferences(member(0, 1, "end", [90, 10, 90]), member(0, 1, "end", [90, 10]))).toEqual({ left: [90], right: [] })
	})

	it("lists a whole deck beside an empty spot", () => {
		expect(cardDifferences(null, member(0, 1, "end", [10, 11]))).toEqual({ left: [], right: [10, 11] })
	})
})

describe("skillDifferences", () => {
	it("says what one swapped card gave up and what it brought, best tier first, with where from", () => {
		const guide = guideOf(
			row(skill(102, "Corner Acceleration ○"), "end", 4), row(skill(101, "Daring Strike"), "everyone", 0), row(skill(103, "Unstoppable"), "end", 1),
			row(skill(100, "On both"), "end", 0), row(skill(104, "On neither"), "end", 0)
		)
		const found = skillDifferences(guide, [member(0, 1, "end", [10, 11])], [member(0, 1, "end", [10, 12])], index)
		expect(found.left.map((each) => [each.skill.name, each.tier, each.sources])).toEqual([
			["Daring Strike", 0, ["Mr. C.B. (hint)"]],
			["Corner Acceleration ○", 4, ["Mr. C.B. (hint)"]],
		])
		expect(found.right.map((each) => [each.skill.name, each.tier, each.sources])).toEqual([["Unstoppable", 1, ["Agnes Tachyon (hint)"]]])
	})

	it("lets a gold cover a white pick, and not the other way round, as the skills panel does", () => {
		const version = (id: number, rarity: number, name: string) => ({ id, name, description: "", image: null, rarity, tier: rarity, version: rarity === 2 ? "◎ gold" : "○ white", is_evolved: false })
		const white = skill(110, "White pick", { versions: [version(111, 2, "Gold")] })
		const gold = skill(111, "Gold pick", { rarity: 2, versions: [version(110, 1, "White")] })
		const found = skillDifferences(guideOf(row(white, "end", 1), row(gold, "end", 1)), [member(0, 1, "end", [13])], [member(0, 1, "end", [14])], index)
		expect(names(found.left)).toEqual(["Gold pick"])
		expect(found.right).toEqual([])
	})

	it("reads the skills for everyone and for the styles either team runs, a runaway Front's too, with those styles' tiers", () => {
		const guide = guideOf(
			row(skill(101, "Late skill"), "late", 0), row(skill(102, "Shared"), "late", 0), row(skill(102, "Shared"), "front", 3), row(skill(103, "Untiered"), "everyone", null)
		)
		const found = skillDifferences(guide, [member(0, 4, "runaway", [11, 12])], [member(0, 4, "runaway")], index)
		expect(found.left.map((each) => [each.skill.name, each.tier])).toEqual([["Shared", 3], ["Untiered", null]])
	})

	it("counts an uma's own skills", () => {
		const found = skillDifferences(guideOf(row(skill(900, "Her unique"), "end", 0)), [member(0, 1, "end")], [member(0, 2, "end")], index)
		expect(found.left[0].sources).toEqual(["Sweep Tosho (unique)"])
	})
})

describe("differentParents", () => {
	const GAME_IDS = new Map([[2, { game_id: 100601 }], [3, { game_id: 100602 }], [4, { game_id: 100401 }], [5, { game_id: null }]])
	const parent = (position: PlannedParent["position"], uma: number, sparks: number[] = [], trained_uma: number | null = null): PlannedParent => ({ position, uma, trained_uma, sparks })
	const relative = (position: number, cardId: number, sparks: number[] = []) => ({ position, cardId, grade: null, saddles: null, sparks: sparks.map((id) => ({ id })) })
	const file = (...parents: [cardId: number, sparks: number[], grandparent: number][]) =>
		({ parents: parents.map(([cardId, sparks, under], at) => ({ ...relative(at, cardId, sparks), grandparents: [relative(11, under)] })) }) as unknown as VeteranGame
	const FILES = new Map<number, VeteranGame | null>([
		[70, file([100601, [1, 2], 100401], [100401, [3], 100601])],
		// The same two, saved the other way round.
		[71, file([100401, [3], 100601], [100601, [2, 1], 100401])],
		[72, file([100601, [1, 2], 100401], [100401, [9], 100601])],
		// A file with nobody in it.
		[73, file()],
	])
	const differ = (left: Partial<PvpTeamMember>, right: Partial<PvpTeamMember>) =>
		differentParents({ left: member(0, 1, "end", [], left), right: member(0, 1, "end", [], right) }, FILES, GAME_IDS)
	const plan = [parent(1, 2, [5, 6]), parent(2, 4), parent(11, 3)]

	it("compares the planned ones: who, whose veteran, what sparks, and who is under them", () => {
		expect(differ({ parents: plan }, { parents: [...plan] })).toBe(false)
		expect(differ({}, { parents: [] })).toBe(false)
		expect(differ({ parents: plan }, {})).toBe(true)
		for (const changed of [parent(1, 3, [5, 6]), parent(1, 2, [5]), parent(1, 2, [5, 6], 70)]) {
			expect(differ({ parents: plan }, { parents: [changed, plan[1], plan[2]] })).toBe(true)
		}
		expect(differ({ parents: plan }, { parents: [plan[0], plan[1], parent(11, 4)] })).toBe(true)
	})

	it("takes parents who traded places, and sparks typed in another order, for the same", () => {
		expect(differ({ parents: plan }, { parents: [parent(1, 4), parent(2, 2, [6, 5]), parent(22, 3)] })).toBe(false)
	})

	it("reads a linked veteran's own from her file, never the ones planned before", () => {
		expect(differ({ trained_uma: 70, parents: plan }, { trained_uma: 70 })).toBe(false)
		expect(differ({ trained_uma: 70 }, { trained_uma: 71 })).toBe(false)
		expect(differ({ trained_uma: 70 }, { trained_uma: 72 })).toBe(true)
	})

	it("says nothing it doesn't know: a file not in, or with no parents on record", () => {
		for (const unknown of [99, 73]) {
			expect(differ({ trained_uma: 70 }, { trained_uma: unknown })).toBe(false)
			expect(differ({ parents: plan }, { trained_uma: unknown })).toBe(false)
		}
	})

	it("compares a plan with a file by the two outfits alone", () => {
		expect(differ({ parents: plan }, { trained_uma: 70 })).toBe(false)
		expect(differ({ parents: [parent(1, 2), parent(2, 3)] }, { trained_uma: 70 })).toBe(true)
		expect(differ({}, { trained_uma: 70 })).toBe(true)
		// An outfit the site has no game id for could be anyone.
		expect(differ({ parents: [parent(1, 2), parent(2, 5)] }, { trained_uma: 70 })).toBe(false)
	})

	it("is never said of an empty spot", () => {
		expect(differentParents({ left: member(0, 1, "end", [], { parents: plan }), right: null }, FILES, GAME_IDS)).toBe(false)
	})
})

describe("sameTeam", () => {
	const same = (left: PvpTeamMember[], right: PvpTeamMember[]) => sameTeam(pairMembers(left, right, UMAS))
	const base = member(0, 1, "end", [10, 11])

	it("is true of a duplicate, a reordered team and a card moved to the borrow slot", () => {
		const second = member(1, 4, "front", [12])
		expect(same([base, second], [base, second])).toBe(true)
		expect(same([base, second], [{ ...second, position: 0 }, { ...base, position: 1 }])).toBe(true)
		expect(same([base], [{ ...base, cards: [{ slot: 1, support_card: 10 }, { slot: 6, support_card: 11 }] }])).toBe(true)
		// A team from before parents and debuffers, against one saved since.
		expect(same([base], [{ ...base, parents: [], is_debuffer: false, trained_uma: null }])).toBe(true)
		// Parents who traded places.
		const planned = (first: number, second: number) => ({ ...base, parents: [{ position: 1 as const, uma: first, trained_uma: null }, { position: 2 as const, uma: second, trained_uma: null }] })
		expect(same([planned(2, 4)], [planned(4, 2)])).toBe(true)
	})

	it("is false of anything that isn't", () => {
		const parents = [{ position: 1 as const, uma: 4, trained_uma: null }]
		for (const other of [{ ...base, style: "late" as const }, { ...base, is_debuffer: true }, { ...base, trained_uma: 5 }, { ...base, parents }, { ...base, uma: 2 }, member(0, 1, "end", [10])]) {
			expect(same([base], [other])).toBe(false)
		}
		expect(same([base], [base, member(1, 4, "front")])).toBe(false)
	})
})
