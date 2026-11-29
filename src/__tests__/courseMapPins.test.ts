/**
 * Pinned skills on the course map (services/courseMapStore.ts, "PINS AND WHAT
 * IS LIT"): a click keeps a skill lit, two pins are the comparison, and the
 * map never draws more than two skills.
 */
import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { clearCoursePins, setCourseFocus, setCourseMapOnPage, toggleCoursePin, unpinCourseSkill, useLitSkills, usePinSlot } from "../services/courseMapStore"

const A = { skillId: 1, name: "Angling and Scheming" }
const B = { skillId: 2, name: "Final Push" }
const C = { skillId: 3, name: "Moxie" }

beforeEach(() => act(() => setCourseMapOnPage(true)))

afterEach(() => {
	act(() => {
		clearCoursePins()
		setCourseFocus(null)
		setCourseMapOnPage(false)
	})
})

/** What the map would draw, as "slot:id" with a * on a pinned one. */
function lit() {
	const { result } = renderHook(() => useLitSkills())
	return result.current.map((entry) => `${entry.slot}:${entry.skill.skillId}${entry.pinned ? "*" : ""}`)
}

describe("pinning a skill on the course map", () => {
	it("keeps a pinned skill lit after its hover ends, and unpins on a second click", () => {
		act(() => {
			setCourseFocus(A)
			toggleCoursePin(A)
			setCourseFocus(null)
		})
		expect(lit()).toEqual(["0:1*"])
		act(() => toggleCoursePin(A))
		expect(lit()).toEqual([])
	})

	it("draws a hovered skill beside the pinned one, in the free slot", () => {
		act(() => {
			toggleCoursePin(A)
			setCourseFocus(B)
		})
		expect(lit()).toEqual(["0:1*", "1:2"])
		// Hovering the pinned skill itself adds nothing.
		act(() => setCourseFocus(A))
		expect(lit()).toEqual(["0:1*"])
	})

	it("keeps a pin's slot (its colour) when the other one goes", () => {
		act(() => {
			toggleCoursePin(A)
			toggleCoursePin(B)
			unpinCourseSkill(A.skillId)
		})
		expect(lit()).toEqual(["1:2*"])
		// A hover takes the slot that was freed.
		act(() => setCourseFocus(C))
		expect(lit()).toEqual(["1:2*", "0:3"])
	})

	it("gives a third pin the older pin's slot", () => {
		act(() => {
			toggleCoursePin(A)
			toggleCoursePin(B)
			toggleCoursePin(C)
		})
		expect(lit()).toEqual(["1:2*", "0:3*"])
	})

	it("draws no third skill: with two pinned, a hover lights nothing more", () => {
		act(() => {
			toggleCoursePin(A)
			toggleCoursePin(B)
			setCourseFocus(C)
		})
		expect(lit()).toEqual(["0:1*", "1:2*"])
	})

	it("pins nothing while no map is on the page", () => {
		act(() => {
			setCourseMapOnPage(false)
			toggleCoursePin(A)
		})
		expect(lit()).toEqual([])
	})

	it("answers each chip with its own slot", () => {
		act(() => {
			toggleCoursePin(A)
			toggleCoursePin(B)
		})
		expect(renderHook(() => usePinSlot(2)).result.current).toBe(1)
		expect(renderHook(() => usePinSlot(3)).result.current).toBe(-1)
	})
})
