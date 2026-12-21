import { describe, expect, it } from "vitest"
import type { TrialsWeek } from "../types/teamTrials"
import { addMatch, classNumber, recentWeeks, weekEndChoices, weekEndText, weekInput, weekStart, withWeek } from "../utils/teamTrialsWeeks"

const at = (iso: string) => new Date(iso)

const week = (over: Partial<TrialsWeek> = {}): TrialsWeek => ({
	week_start: "2026-12-07",
	class_name: "Class 6",
	best_score: 500000,
	races_won: 4,
	matches: 2,
	top_uma: 1,
	top_score: 40000,
	ended: "",
	updated_at: "2026-12-08T00:00:00Z",
	...over,
})

describe("weekStart", () => {
	// The same worked examples the API's helper is tested with.
	it("names a week by the Monday whose 15:00 UTC reset opened it", () => {
		expect(weekStart(at("2026-12-16T12:00:00Z"))).toBe("2026-12-14")
		expect(weekStart(at("2026-12-20T23:00:00Z"))).toBe("2026-12-14")
	})

	it("turns at the reset itself, not at midnight", () => {
		expect(weekStart(at("2026-12-14T15:00:00Z"))).toBe("2026-12-14")
		expect(weekStart(at("2026-12-14T14:59:59Z"))).toBe("2026-12-07")
		// Monday morning UTC is still the week before.
		expect(weekStart(at("2026-12-14T00:30:00Z"))).toBe("2026-12-07")
	})

	it("crosses a month and a year", () => {
		expect(weekStart(at("2026-12-01T10:00:00Z"))).toBe("2026-11-30")
		expect(weekStart(at("2027-01-02T10:00:00Z"))).toBe("2026-12-28")
	})
})

describe("recentWeeks", () => {
	it("counts back a week at a time from this one", () => {
		expect(recentWeeks("2026-12-14", 4)).toEqual(["2026-12-14", "2026-12-07", "2026-11-30", "2026-11-23"])
	})
})

describe("addMatch", () => {
	const match = { score: 512640, racesWon: 5, topUma: 2, topScore: 43110, className: "Class 5" }

	it("starts a week with its first match", () => {
		expect(addMatch(null, match)).toEqual({
			class_name: "Class 5", best_score: 512640, races_won: 5, matches: 1, top_uma: 2, top_score: 43110, ended: "",
		})
	})

	it("counts a higher match and takes its figures, keeping the week's class", () => {
		expect(addMatch(week(), match)).toEqual({
			class_name: "Class 6", best_score: 512640, races_won: 5, matches: 3, top_uma: 2, top_score: 43110, ended: "",
		})
	})

	it("counts a lower match and keeps the week's best as it was", () => {
		expect(addMatch(week(), { ...match, score: 480000 })).toEqual({
			class_name: "Class 6", best_score: 500000, races_won: 4, matches: 3, top_uma: 1, top_score: 40000, ended: "",
		})
	})

	it("keeps the first match to reach a score when another ties it", () => {
		expect(addMatch(week(), { ...match, score: 500000 })).toMatchObject({ best_score: 500000, top_uma: 1, matches: 3 })
	})

	it("gives a week with no class the match's class, and keeps how the week ended", () => {
		expect(addMatch(week({ class_name: "", ended: "stayed" }), match)).toMatchObject({ class_name: "Class 5", ended: "stayed" })
	})
})

describe("how a week ended", () => {
	it("reads the class's number, the calculator's Class 5.5 included", () => {
		expect(classNumber("Class 6")).toBe(6)
		expect(classNumber("Class 5.5")).toBe(5)
		expect(classNumber("")).toBeNull()
		expect(classNumber(null)).toBeNull()
	})

	it("names the class a move went to", () => {
		expect(weekEndText("stayed", "Class 6")).toBe("Stayed in Class 6")
		expect(weekEndText("up", "Class 5")).toBe("Up to Class 6")
		expect(weekEndText("down", "Class 6")).toBe("Down to Class 5")
	})

	it("tells the move alone when the week has no class", () => {
		expect(weekEndText("up", "")).toBe("Moved up")
		expect(weekEndText("stayed", "")).toBe("Stayed")
		expect(weekEndText("down", "")).toBe("Moved down")
	})

	it("offers no way up from the top class or down from the bottom one", () => {
		expect(weekEndChoices("Class 6", 6)).toEqual(["stayed", "down"])
		expect(weekEndChoices("Class 1", 6)).toEqual(["up", "stayed"])
		expect(weekEndChoices("Class 3", 6)).toEqual(["up", "stayed", "down"])
		expect(weekEndChoices("", 6)).toEqual(["up", "stayed", "down"])
	})
})

describe("the cached list", () => {
	it("replaces a saved week in place and keeps newest first", () => {
		const weeks = [week({ week_start: "2026-12-07" }), week({ week_start: "2026-11-23" })]
		const saved = withWeek(weeks, week({ week_start: "2026-11-30", best_score: 1 }))
		expect(saved.map((entry) => entry.week_start)).toEqual(["2026-12-07", "2026-11-30", "2026-11-23"])
		expect(withWeek(weeks, week({ week_start: "2026-12-07", matches: 9 }))).toHaveLength(2)
	})

	it("sends a row back whole, bar the fields the server owns and the note", () => {
		// The note goes only with its own save: one without it keeps the stored note.
		expect(weekInput(week({ note: "Pace Chasers everywhere" }))).toEqual({
			class_name: "Class 6", best_score: 500000, races_won: 4, matches: 2, top_uma: 1, top_score: 40000, ended: "",
		})
	})
})
