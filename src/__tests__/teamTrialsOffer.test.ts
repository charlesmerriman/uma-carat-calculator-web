import { describe, expect, it } from "vitest"
import { RULES, makeVeteran } from "./fixtures/teamTrialsFixture"
import type { CatalogueSkill } from "../types/pvpTeam"
import { aceBonus, asksFor, baseScore, firesIn, goldLine, ifAllActivate, offerBonuses, skillPoints, slotOffer, startAndPosition, type SkillGates } from "../utils/teamTrialsOffer"
import { trialsRace } from "../utils/teamTrialsRating"
import { scoreTable } from "../utils/teamTrialsScoreTable"

/**
 * Points on offer in a slot (utils/teamTrialsOffer.ts) and the score table's
 * plain lines (utils/teamTrialsScoreTable.ts), against the game's own tables.
 * The worked example is the plan's (notes/team-trials-plan.md, "The Score check").
 */

const skill = (id: number, rarity: number, extra: Partial<CatalogueSkill> = {}): CatalogueSkill => ({
	id, name: `Skill ${id}`, description: "", image: null, rarity, tier: 1, group_id: null, cost: null, ...extra,
})

// 1: a 3★ uma's unique. 2..5: gold. 6..21: white. 30: evolved. 40: a negative skill. 50: a 1-2★ uma's unique.
const SKILLS = new Map<number, CatalogueSkill>([
	[1, skill(1, 4, { name: "Triumphant Pulse" })],
	...[2, 3, 4, 5].map((id) => [id, skill(id, 2)] as [number, CatalogueSkill]),
	...Array.from({ length: 16 }, (_, index) => [6 + index, skill(6 + index, 1)] as [number, CatalogueSkill]),
	[30, skill(30, 6)],
	[40, skill(40, 1, { tier: -1, name: "Wallflower" })],
	[50, skill(50, 3)],
])
const medium = trialsRace("medium")
const dirt = trialsRace("dirt")

const owns = (ids: number[], uniqueLevel = 1) => makeVeteran(1, 1, { skills: ids.map((id) => ({ skill: id, level: id === 1 || id === 50 ? uniqueLevel : 1 })) })

describe("skillPoints", () => {
	it("reads each rarity's line from the game's table", () => {
		expect(skillPoints(RULES, 1, 1)).toBe(500)
		expect(skillPoints(RULES, 2, 1)).toBe(1200)
		expect(skillPoints(RULES, 6, 1)).toBe(1200)
	})

	it("prices a unique by her stars and its level", () => {
		expect(skillPoints(RULES, 3, 1)).toBe(1500)
		expect(skillPoints(RULES, 4, 1)).toBe(2000)
		expect(skillPoints(RULES, 4, 5)).toBe(2500)
		expect(skillPoints(RULES, 5, 10)).toBe(3000)
		expect(skillPoints(RULES, 3, 6)).toBe(2100)
	})

	it("reads the start, position and Ace lines", () => {
		expect(startAndPosition(RULES)).toEqual({ start: 1000, position: 2000 })
		expect(aceBonus(RULES)).toBe(0.1)
	})
})

describe("slotOffer", () => {
	it("adds up the plan's worked example", () => {
		const offer = slotOffer(RULES, owns([1, 2, 3, 4, 5, ...Array.from({ length: 16 }, (_, index) => 6 + index)], 5), medium, "pace", SKILLS)
		if (offer === "unknown") throw new Error("expected an offer")
		expect(offer.unique).toEqual({ name: "Triumphant Pulse", level: 5, points: 2500 })
		expect([offer.gold, offer.white, offer.evolved]).toEqual([4, 16, 0])
		// 2,500 + 4,800 + 8,000. The plan's 18,300 added Strong Start and the two Good
		// Positioning lines; the total leaves them out now (the team, 2026-12-19), see baseScore.
		expect(offer.skillPoints).toBe(15300)
		expect([offer.start, offer.position]).toEqual([1000, 2000])
		expect(offer.total).toBe(15300)
		expect(offer.counted).toBe(21)
	})

	it("is unknown, never 0, for a veteran with no skills on record", () => {
		expect(slotOffer(RULES, owns([]), medium, "pace", SKILLS)).toBe("unknown")
	})

	it("leaves a negative skill out, as the game's own line does", () => {
		const offer = slotOffer(RULES, owns([6, 40]), medium, "pace", SKILLS)
		if (offer === "unknown") throw new Error("expected an offer")
		expect(offer.white).toBe(1)
		expect(offer.owned).toBe(1)
		expect(offer.skillPoints).toBe(500)
	})

	it("counts every skill when the API sends no per-slot masks", () => {
		const offer = slotOffer(RULES, owns([2, 30, 50]), dirt, "end", SKILLS)
		if (offer === "unknown") throw new Error("expected an offer")
		expect(offer.locked).toEqual([])
		expect(offer.skillPoints).toBe(1200 + 1200 + 1500)
	})
})

describe("a skill against a slot", () => {
	// Bit (distance - 1) * 8 + (surface - 1) * 4 + (strategy - 1).
	const everySlot = 0xffffffff
	const frontOnly = [0, 4, 8, 12, 16, 20, 24, 28].reduce((mask, bit) => mask | (1 << bit), 0)
	const mediumTurf = 0b1111 << 16
	const gates: SkillGates = new Map([
		[2, { can: frontOnly, day: 0 }],
		[3, { can: mediumTurf | (0b1111 << 20), day: 0 }],
		[4, { can: everySlot, day: everySlot }],
	])

	it("says whether it fires, needs the right day, or never can", () => {
		expect(firesIn(gates.get(2), "medium", "front")).toBe("yes")
		expect(firesIn(gates.get(2), "medium", "pace")).toBe("no")
		expect(firesIn(gates.get(3), "dirt", "pace")).toBe("no")
		expect(firesIn(gates.get(4), "long", "end")).toBe("day")
		expect(firesIn(undefined, "long", "end")).toBe("yes")
	})

	it("words what a skill asks for", () => {
		expect(asksFor({ can: frontOnly })).toBe("Front only")
		expect(asksFor({ can: mediumTurf | (0b1111 << 20) })).toBe("Medium only")
		expect(asksFor({ can: (1 << 17) | (1 << 18) })).toBe("Pace or Late, Medium, Turf only")
	})

	it("leaves a skill that cannot fire out of the offer and lists it, and lists one that needs the day", () => {
		const offer = slotOffer(RULES, owns([2, 3, 4, 5]), dirt, "pace", SKILLS, gates)
		if (offer === "unknown") throw new Error("expected an offer")
		// Skill 2 is Front only and skill 3 Medium only: neither fires for a Pace runner on Dirt.
		expect(offer.locked.map((locked) => locked.why)).toEqual(["Front only", "Medium only"])
		expect(offer.lockedPoints).toBe(2400)
		expect(offer.gold).toBe(2)
		expect(offer.day).toEqual(["Skill 4"])
		expect(offer.skillPoints).toBe(2400)
	})
})

/**
 * What an offer counts (the team, 2026-12-19; notes/team-trials-plan-3.md, item 12): Strong
 * Start and Good Positioning are not listed on the race page, and by default leave every total
 * too, so a total is what the list adds up. One switch puts them back; both settings are pinned
 * here. Every figure reads `total` (owner, 2026-12-20: one figure everywhere).
 */
describe("baseScore", () => {
	const offer = slotOffer(RULES, owns([1, 2, 3, 4, 5, ...Array.from({ length: 16 }, (_, index) => 6 + index)], 5), medium, "pace", SKILLS)
	if (offer === "unknown") throw new Error("expected an offer")

	it("is her skills alone by default, what the list shows, and the offer's total", () => {
		// 2,500 + 4 x 1,200 + 16 x 500.
		expect(baseScore(offer)).toBe(15300)
		expect(offer.total).toBe(baseScore(offer))
		// The Ace's 10% is taken on it: 1,530.
		expect(offerBonuses(RULES, offer.total, { ace: true, support: null, teamRank: null }).ace).toBe(1530)
	})

	it("adds the start and position lines back when the switch says", () => {
		expect(baseScore(offer, true)).toBe(18300)
		expect(offerBonuses(RULES, baseScore(offer, true), { ace: true, support: null, teamRank: null }).ace).toBe(1830)
	})
})

/**
 * The one "If all activate" the race page, the picker and the Compare window all show. Since
 * 2026-12-20 it is the base before any bonus, so it is one figure in every slot, and the Ace's
 * 10% is a bonus counted under "With bonuses" instead.
 */
describe("ifAllActivate", () => {
	const offer = slotOffer(RULES, owns([1, 2, 3, 4, 5, ...Array.from({ length: 16 }, (_, index) => 6 + index)], 5), medium, "pace", SKILLS)
	if (offer === "unknown") throw new Error("expected an offer")

	it("is her total, the same in the Ace's slot as in any other", () => {
		expect(ifAllActivate(offer)).toBe(15300)
		expect(ifAllActivate(offer)).toBe(offer.total)
	})

	it("leaves the Ace's 10% to the bonuses, where it is listed and nothing is lost", () => {
		const ace = offerBonuses(RULES, ifAllActivate(offer), { ace: true, support: null, teamRank: null })
		expect(ace.ace).toBe(1530)
		// "With bonuses" in the Ace's slot is what the old "If all activate" held: 15,300 + 1,530.
		expect(ace.total).toBe(16830)
		// Out of the Ace's slot, no share at all.
		expect(offerBonuses(RULES, ifAllActivate(offer), { ace: false, support: null, teamRank: null }).total).toBe(15300)
	})
})

describe("goldLine", () => {
	it("counts evolved skills with the gold ones, at one price when the table gives both the same", () => {
		const offer = slotOffer(RULES, owns([2, 3, 30]), medium, "pace", SKILLS)
		if (offer === "unknown") throw new Error("expected an offer")
		expect(goldLine(offer)).toEqual({ count: 3, evolved: 1, points: 3600, each: 1200 })
	})

	it("adds each at its own price, and names no single price, when the table prices them apart", () => {
		const rules = { ...RULES, scores: RULES.scores.map((line) => (line.condition_type === 8 && line.condition_value_1 === 6 ? { ...line, score: 1500 } : line)) }
		const offer = slotOffer(rules, owns([2, 3, 30]), medium, "pace", SKILLS)
		if (offer === "unknown") throw new Error("expected an offer")
		expect(goldLine(offer)).toEqual({ count: 3, evolved: 1, points: 2 * 1200 + 1500, each: null })
		// Evolved alone: their own price.
		const only = slotOffer(rules, owns([30]), medium, "pace", SKILLS)
		if (only === "unknown") throw new Error("expected an offer")
		expect(goldLine(only)).toEqual({ count: 1, evolved: 1, points: 1500, each: 1500 })
	})
})

describe("scoreTable", () => {
	const table = new Map(scoreTable(RULES))

	it("writes each line from the game's figures", () => {
		expect(table.get("Finishing place")).toBe("1st 10,000 · 2nd 8,000 · 3rd 7,000 · 4th 6,000 · 5th 5,000")
		expect(table.get("Winning margin")).toBe("Nose 5,000 · Head 3,000 · Neck 2,000 · longer margins 1,000 to 3,000")
		expect(table.get("Her unique skill")).toBe("1,500 to 3,000 by her stars and its level")
		expect(table.get("A gold skill")).toBe("1,200 each time one fires")
		expect(table.get("A white skill")).toBe("500 each time one fires")
		expect(table.get("Good Positioning")).toBe("1,000 mid-race and 1,000 late, ahead of everyone on her strategy")
		expect(table.get("Strong Start")).toBe("1,000")
		expect(table.get("Beat the target time")).toBe("100 per 0.1 s, up to 2,000")
		expect(table.get("Rushed")).toBe("Loses 500, and 100 a second")
		expect(table.get("The Ace")).toBe("Her own points count 10% more")
		expect(table.get("Placing as a team")).toBe("5,000 for 1st, 2nd and 3rd · 4,000 when all three are 5th or better")
	})

	it("drops a line the table no longer has, and never guesses one", () => {
		const without = scoreTable({ ...RULES, scores: RULES.scores.filter((line) => line.condition_type !== 7), bonuses: [] })
		expect(without.map(([label]) => label)).not.toContain("Strong Start")
		expect(without.map(([label]) => label)).not.toContain("The Ace")
	})
})

/**
 * The match's bonuses on a slot's offer (owner, 2026-12-16; notes/team-trials-plan-2.md,
 * PR 6). The worked example is a tester's Ace from their screenshot of the release: 19,200
 * on offer, their match file's support bonus (2941) and their Team Rank worked back from that
 * match (about 323,170).
 */
describe("offerBonuses", () => {
	it("adds the Ace, Support and Opponent Rating bonuses as shares of the base, each rounded up", () => {
		const bonuses = offerBonuses(RULES, 19200, { ace: true, support: 2941, teamRank: 323170 })
		expect(bonuses).toEqual({
			ace: 1920,
			supportRate: 0.2941,
			// 19,200 x 0.2941 = 5,646.72, up.
			support: 5647,
			opponentRate: 323170 / 200000,
			// 19,200 x 1.61585 = 31,024.32, up.
			opponent: 31025,
			total: 19200 + 1920 + 5647 + 31025,
		})
	})

	it("rounds a share that divides evenly to itself, not one point up", () => {
		// 10,000 x 0.0061 is 61.00000000000001 in floating point: rate first, then up, gives 62.
		expect(10000 * (61 / 10000)).toBeGreaterThan(61)
		expect(offerBonuses(RULES, 10000, { ace: false, support: 61, teamRank: null }).support).toBe(61)
		expect(offerBonuses(RULES, 19200, { ace: true, support: null, teamRank: null }).ace).toBe(1920)
	})

	it("reads the opponent formula's 200,000 from the bonus table", () => {
		// Against an opponent rated the same as you: yours / (yours + 200,000 - yours).
		const rules = { ...RULES, bonuses: RULES.bonuses.map((bonus) => (bonus.condition_type === 3 ? { ...bonus, score_rate: 100000 } : bonus)) }
		expect(offerBonuses(rules, 10000, { ace: false, support: null, teamRank: 150000 }).opponent).toBe(15000)
	})

	it("leaves out what is not known: no Ace bonus off the Ace, no match read, no Team Rank", () => {
		expect(offerBonuses(RULES, 10000, { ace: false, support: null, teamRank: 0 })).toEqual({
			ace: 0, supportRate: null, support: null, opponentRate: null, opponent: null, total: 10000,
		})
	})
})
