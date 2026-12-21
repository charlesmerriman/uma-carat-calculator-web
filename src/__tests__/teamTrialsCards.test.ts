import { describe, expect, it } from "vitest"
import type { CatalogueSkill, CatalogueSkillLink } from "../types/pvpTeam"
import { CARD_RELEASE_OPTIONS, cardGolds, cardPasses, umaReadyAt } from "../utils/teamTrialsCards"

const skill = (id: number, name: string, rarity: number): CatalogueSkill => ({
	id, name, rarity, description: "", image: null, tier: null, group_id: null, cost: null,
})
const skillsById = new Map([
	skill(1, "Corner Adept ○", 1),
	skill(2, "Professor of Curvature", 2),
	skill(3, "Unyielding", 2),
	skill(4, "Mile Corners ○", 1),
].map((each) => [each.id, each]))
const link = (id: number, source: string): CatalogueSkillLink => ({ skill: id, source })

describe("a card's gold skills (plan-3 item 5)", () => {
	it("are the gold ones among its hints and events, each once, in the catalogue's order", () => {
		const card = { skills: [link(1, "hint"), link(2, "hint"), link(4, "event"), link(3, "event"), link(2, "event")] }
		expect(cardGolds(card, skillsById).map((each) => each.name)).toEqual(["Professor of Curvature", "Unyielding"])
	})

	it("are none for a card with no links (not out on Global) and never a guess", () => {
		expect(cardGolds({ skills: [] }, skillsById)).toEqual([])
		// A link to a skill the catalogue doesn't send (not on Global) is not read as anything.
		expect(cardGolds({ skills: [link(99, "event")] }, skillsById)).toEqual([])
	})
})

describe("which cards the picker lists (plan-3 item 4)", () => {
	const day = 24 * 60 * 60 * 1000
	const now = Date.UTC(2026, 11, 19)

	it("names Global only and All the way the uma list does", () => {
		expect(CARD_RELEASE_OPTIONS.map((option) => option.label)).toEqual(["Global only", "By her release", "All"])
	})

	it("reads her date as now when she is out, her first Global date when it is ahead, nothing when there is none", () => {
		expect(umaReadyAt("global", undefined, now)).toBe("out")
		// A launch-roster outfit that reruns later is out now, whatever her banner's date.
		expect(umaReadyAt("global", now + 30 * day, now)).toBe("out")
		expect(umaReadyAt("soon", now + 30 * day, now)).toBe(now + 30 * day)
		// Further off than the uma list's six months still reads her date.
		expect(umaReadyAt("jp", now + 300 * day, now)).toBe(now + 300 * day)
		// A predicted banner whose day has passed without her: she is ready no earlier than today.
		expect(umaReadyAt("soon", now - 3 * day, now)).toBe(now)
		expect(umaReadyAt("jp", undefined, now)).toBeNull()
	})

	it("Global only lists what is out on Global now", () => {
		expect(cardPasses("global", "global", undefined, now)).toBe(true)
		expect(cardPasses("global", "soon", now + day, now + 30 * day)).toBe(false)
	})

	it("By her release adds the cards out by her date, the same day included", () => {
		const hers = now + 30 * day
		expect(cardPasses("hers", "soon", now + 10 * day, hers)).toBe(true)
		expect(cardPasses("hers", "soon", hers, hers)).toBe(true)
		expect(cardPasses("hers", "soon", hers + day, hers)).toBe(false)
		// Past the uma list's six months, but out before her: in.
		expect(cardPasses("hers", "jp", now + 250 * day, now + 300 * day)).toBe(true)
		// No date for the card, or none for her: never guessed in.
		expect(cardPasses("hers", "jp", undefined, hers)).toBe(false)
		expect(cardPasses("hers", "soon", now + day, null)).toBe(false)
		expect(cardPasses("hers", "global", undefined, null)).toBe(true)
		// A card whose predicted date passed without it: by a coming uma's date, yes.
		expect(cardPasses("hers", "soon", now - 3 * day, hers)).toBe(true)
	})

	it("By her release, for an uma out now, is Global only", () => {
		expect(cardPasses("hers", "global", undefined, "out")).toBe(true)
		// A predicted date already past is not a release, so not a card she can use now.
		expect(cardPasses("hers", "soon", now - 3 * day, "out")).toBe(false)
		expect(cardPasses("hers", "soon", now + day, "out")).toBe(false)
	})

	it("All lists every card", () => {
		expect(cardPasses("all", "jp", undefined, null)).toBe(true)
	})
})
