/**
 * The search in "Skills on this course" (utils/courseSkillSearch.ts): what it
 * finds and in which order, and how many rows it draws. The column's own tests
 * are in CourseLayers.test.tsx; the wide search is here because the catalogue
 * is kept for the life of a test file, and it needs a big one.
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import CourseSection from "../components/course/CourseSection"
import { setAccelsOpen } from "../services/courseMapStore"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { CatalogueSkill } from "../types/pvpTeam"
import { accelRows, type SkillZoneEntry, type SkillZoneMap } from "../utils/courseLayers"
import { searchCourseSkills } from "../utils/courseSkillSearch"
import { CHUKYO_1200 } from "./courseFixtures"

afterEach(() => {
	act(() => setAccelsOpen(false))
	vi.restoreAllMocks()
})

describe("searching the course's skills", () => {
	const skill = (id: number, name: string, extra: Partial<CatalogueSkill> = {}): CatalogueSkill =>
		({ id, name, description: "", image: null, rarity: 1, tier: 1, group_id: id, cost: 100, availability: "global", ...extra })
	const anywhere: SkillZoneEntry = { kind: "anywhere", zones: [], styles: null }
	const never: SkillZoneEntry = { kind: "never", zones: [], styles: null }
	const accel = (useful: number): SkillZoneEntry => ({ kind: "place", zones: [], styles: null, effects: ["accel"], spurt: { from: 0, to: 0, useful } })
	const find = (query: string, skills: CatalogueSkill[], zones: SkillZoneMap, owners: Record<number, string[]> = {}) => {
		const { rows, unreleased } = searchCourseSkills(query, { zones, skills, listed: accelRows(zones, "all"), ownerNames: (id) => owners[id] ?? [] })
		return { ids: rows.map((row) => row.skillId), unreleased }
	}

	it("puts the listed ones first, then the better name match, then the ones that can't fire here", () => {
		const skills = [
			skill(1, "Corner"), skill(2, "Late Corner"), skill(3, "Corner Adept ○"), skill(4, "Cornering"), skill(5, "Unicorner"),
			skill(6, "Final Bend", { other_names: ["Last Corner"] }), skill(7, "Her Unique"), skill(8, "Corner"), skill(9, "Nothing Like It"),
			skill(10, "Weak Corner"), skill(11, "Strong Corner"),
		]
		const zones: SkillZoneMap = Object.fromEntries(skills.map(({ id }) => [id, anywhere]))
		Object.assign(zones, { "8": never, "10": accel(0.2), "11": accel(0.9) })
		// 11 and 10 by the list's score; the whole name; a name it begins; a word
		// it begins; part of one; another name; her uma's name; then "never".
		expect(find("corner", skills, zones, { 7: ["Corner Queen"] }).ids).toEqual([11, 10, 1, 3, 4, 2, 5, 6, 7, 8])
		expect(find("CORNER adept", skills, zones).ids).toEqual([3])
	})

	it("leaves out a skill not out on Global yet, unless the list has it", () => {
		const skills = [skill(1, "Soon One", { availability: "announced" }), skill(2, "Soon Two", { availability: "announced" }), skill(3, "Old Row", { availability: undefined })]
		const zones: SkillZoneMap = { "1": anywhere, "2": accel(0.5), "3": anywhere }
		expect(find("soon", skills, zones)).toEqual({ ids: [2], unreleased: true })
		expect(find("soon one", skills, zones)).toEqual({ ids: [], unreleased: true })
		// An API older than the field can't say, so nothing is hidden.
		expect(find("old", skills, zones)).toEqual({ ids: [3], unreleased: false })
	})

	it("draws a wide search a hundred rows at a time", async () => {
		const ids = Array.from({ length: 150 }, (_, index) => index + 1)
		vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => new Response(JSON.stringify(
			String(input).includes("/skill-zones") ? Object.fromEntries(ids.map((id) => [id, { kind: "anywhere", zones: [], styles: null }]))
				: { umas: [], support_cards: [], skills: ids.map((id) => ({ id, name: `Skill no ${id}`, description: "", image: null, rarity: 1, tier: 1, group_id: id, cost: 100 })), shape: null })))
		render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		// Everything here is found by its text, never by its role. A role query
		// works out the role and the name of every element on the page, and with
		// 150 rows those were most of this test's time: enough to run past the
		// limit on a busy machine.
		const press = (label: string) => fireEvent.click(screen.getAllByText(label, { selector: "button" })[0])
		press("Skills")
		const search = await screen.findByLabelText("Search skills")
		await screen.findByText("0 here")
		fireEvent.change(search, { target: { value: "skill" } })
		const list = within(await screen.findByLabelText("Matching skills"))
		const rows = () => list.getAllByText(/^Skill no \d+$/, { selector: "li > button *" })
		expect(rows()).toHaveLength(8)
		press("Show more")
		expect(rows()).toHaveLength(100)
		press("Show 50 more")
		expect(rows()).toHaveLength(150)
	})
})
