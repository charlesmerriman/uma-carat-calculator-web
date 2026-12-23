/**
 * A skill's mini bar against the race (components/course/CourseVerdictCard.tsx,
 * ZoneBar): its stretch filled, or, for a skill that can't be delayed, only the
 * tick where it fires.
 */
import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { ZoneBar } from "../components/course/CourseVerdictCard"
import type { SkillZoneEntry } from "../utils/courseLayers"

const ENTRY: SkillZoneEntry = { kind: "place", zones: [{ start: 2133.3, end: 2666.7, kind: "fixed" }], styles: null, fires_at: 2133 }

/** The parts drawn in the lit colour: the stretch, the tick. */
function lit(entry: SkillZoneEntry) {
	const { container } = render(<ZoneBar entry={entry} distance={3200} />)
	return [...container.querySelectorAll("span > span")].filter((part) => (part as HTMLElement).style.background.includes("--color-course-lit")) as HTMLElement[]
}

describe("ZoneBar", () => {
	it("fills the stretch and ticks its start", () => {
		const parts = lit(ENTRY)
		expect(parts).toHaveLength(2)
		expect(parseFloat(parts[0].style.width)).toBeCloseTo(16.67, 1)
	})

	it("draws only a wider tick for a skill that can't be delayed", () => {
		const parts = lit({ ...ENTRY, instant: true })
		expect(parts).toHaveLength(1)
		expect(parts[0].style.width).toBe("")
		expect(parts[0]).toHaveClass("w-2")
		expect(parseFloat(parts[0].style.left)).toBeCloseTo(66.67, 1)
	})
})
