/** When the course map's track bends between its two drawings (motion/pvp/lapMorph.ts): a switch of the laps, and nothing else. */
import { render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import CourseTrack from "../components/course/CourseTrack"
import * as lapMorph from "../motion/pvp/lapMorph"
import { KYOTO_3200, NAKAYAMA_3600 } from "./courseFixtures"
import { KYOTO_3200_SHAPE } from "./courseShapeFixtures"

let cancelled = 0
beforeEach(() => {
	cancelled = 0
	vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] })
	Element.prototype.animate = function () {
		return { cancel: () => { cancelled += 1 }, currentTime: 0, finished: new Promise(() => {}) } as unknown as Animation
	}
	Element.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 500)
})
afterEach(() => {
	vi.useRealTimers()
	Reflect.deleteProperty(Element.prototype, "animate")
	Reflect.deleteProperty(Element.prototype, "getBoundingClientRect")
})

const track = (props: Partial<Parameters<typeof CourseTrack>[0]> = {}) => <CourseTrack course={KYOTO_3200} shape={KYOTO_3200_SHAPE} morph={lapMorph} {...props} />
/** The picture that bends lies under the real drawing. */
const bending = (container: HTMLElement) => container.querySelectorAll(":scope > div > svg").length === 2

describe("the track's bend", () => {
	it("starts on the laps' switch, from where the track was", () => {
		const { container, rerender } = render(track())
		expect(bending(container)).toBe(false)
		const kerb = () => container.querySelector("svg polyline")!.getAttribute("points")!.split(" ").length
		const points = kerb()
		rerender(track({ laps: "real" }))
		// The frame that answers has the old track standing still, and the new map waiting under it.
		expect(bending(container)).toBe(true)
		expect(kerb()).toBe(points)
		const real = () => container.querySelectorAll<SVGElement>(":scope > div > svg")[1]
		expect(real().style.opacity).toBe("0")
		vi.advanceTimersByTime(40)
		expect(bending(container)).toBe(true)
		expect(real().style.opacity).toBe("")
	})

	it("leaves nothing behind when it ends before it has begun", () => {
		const { container, rerender } = render(track())
		rerender(track({ laps: "real" }))
		rerender(track({ laps: "real", widthPx: 700 }))
		vi.advanceTimersByTime(40)
		expect(bending(container)).toBe(false)
		expect([...container.querySelectorAll<HTMLElement>("svg, [data-chip]")].every(({ style }) => !style.opacity && !style.translate)).toBe(true)
	})

	it.each([
		["the laps switched back", { laps: "rings" }],
		["one lap picked", { laps: "real", lap: 1 }],
		["another width", { laps: "real", widthPx: 700 }],
	] as const)("ends with %s", (_, change) => {
		const { container, rerender } = render(track())
		rerender(track({ laps: "real" }))
		vi.advanceTimersByTime(40)
		rerender(track(change))
		expect(cancelled).toBeGreaterThan(0)
		// Going back is a bend of its own.
		expect(bending(container)).toBe("laps" in change && change.laps === "rings")
	})

	it("doesn't play for another course, or without the code for it", () => {
		const { container, rerender } = render(track())
		rerender(track({ course: { ...NAKAYAMA_3600, id: KYOTO_3200.id + 1 }, laps: "real" }))
		expect(bending(container)).toBe(false)
		rerender(track({ morph: null }))
		rerender(track({ morph: null, laps: "real" }))
		expect(bending(container)).toBe(false)
	})
})
