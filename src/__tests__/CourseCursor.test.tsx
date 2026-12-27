/**
 * Pointing at the course map (components/course/useCourseCursor.ts,
 * CourseCursor.tsx): the strip and the track mark one metre whichever of them
 * is pointed at, a skill's own hover carries on under it, a moving pointer
 * redraws neither drawing, and a finger marks with a tap and never a scroll.
 *
 * jsdom lays nothing out, so every box here is a stub: the strip's bands are
 * 1,000 px of race from x = 100, and a track's box is its viewBox, one px a unit.
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import CourseSection from "../components/course/CourseSection"
import CourseStrip from "../components/course/CourseStrip"
import CourseTrack from "../components/course/CourseTrack"
import { createCourseCursor } from "../components/course/useCourseCursor"
import { TestQueryProvider } from "../test/TestQueryProvider"
import { schematicShape } from "../utils/courseSchematic"
import { placeReadout, slideInside } from "../utils/courseReadout"
import { CHUKYO_1200, KYOTO_3200, NAKAYAMA_3600 } from "./courseFixtures"
import { KYOTO_3200_SHAPE } from "./courseShapeFixtures"
import type { RaceCourse } from "../types"

// Both drawings are full of these, so counting them counts the drawings' renders.
const iconRenders = vi.hoisted(() => ({ count: 0 }))
vi.mock("../components/course/CourseIcon", () => ({
	default: () => {
		iconRenders.count += 1
		return null
	},
}))

const viewBox = (box: Element) => box.querySelector("svg")!.getAttribute("viewBox")!.split(" ").map(Number)

beforeEach(() => {
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
		if (this.hasAttribute("data-band")) return new DOMRect(100, 50, 1000, 24)
		if (this.querySelector(":scope > svg")) {
			const [, , width, height] = viewBox(this)
			return new DOMRect(0, 0, width, height)
		}
		return new DOMRect(0, 0, 0, 0)
	})
})
afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

function drawBoth(course: RaceCourse, extra: { overlays?: Parameters<typeof CourseStrip>[0]["overlays"]; onPreview?: (key: string | null) => void; tapReads?: boolean } = {}) {
	const cursor = createCourseCursor()
	const { tapReads, ...shared } = extra
	const { container, unmount } = render(
		<>
			<CourseTrack course={course} shape={schematicShape(course)} cursor={cursor} tapReads={tapReads} {...shared} />
			<CourseStrip course={course} cursor={cursor} {...shared} />
			<p>The page</p>
		</>,
	)
	const [track, strip] = [...container.querySelectorAll<HTMLElement>("[data-course-reader]")]
	const kerb = () => track.querySelector("polyline")!.getAttribute("points")!.split(" ").map((pair) => pair.split(",").map(Number))
	return {
		cursor, container, track, strip, unmount,
		mark: (kind: string, within: Element = container) => within.querySelector<HTMLElement>(`[data-cursor="${kind}"]`),
		/** Where a share of the race is drawn, on the screen. */
		onTrack: (share: number) => {
			const [x, y] = kerb()[Math.round(share * 1000)]
			const [left, top] = viewBox(track)
			return { clientX: x - left, clientY: y - top }
		},
		onStrip: (share: number) => ({ clientX: 100 + share * 1000, clientY: 60 }),
	}
}

describe("pointing at the course map", () => {
	it("marks the strip's metre on the track, and says what is there", () => {
		const { strip, track, mark, onStrip } = drawBoth(CHUKYO_1200)
		expect(mark("line")).toBeNull()
		fireEvent.pointerMove(strip, { pointerType: "mouse", ...onStrip(0.75) })
		expect(mark("readout", strip)).toHaveTextContent("900mLate-race · Final straight · Uphill 2%")
		expect(mark("line", strip)!.style.left).toBe("calc(75% - 1px)")
		expect(mark("dot", track)).not.toBeNull()
		// The words are said once, where the pointer is.
		expect(mark("readout", track)).toBeNull()
		// The phase is lit on both, and nothing beside it changes.
		expect(mark("phase", strip)!.style.left).toBe(`${(800 / 1200) * 100}%`)
		expect(mark("phase", track)).not.toBeNull()
		fireEvent.pointerLeave(strip, { pointerType: "mouse" })
		expect(mark("line") ?? mark("dot") ?? mark("phase") ?? mark("readout")).toBeNull()
	})

	it("marks the track's metre on the strip, on the pass being pointed at", () => {
		const { track, strip, mark, onTrack } = drawBoth(NAKAYAMA_3600)
		// Corner 1 of the first lap, and the same corner a lap later, a ring out.
		fireEvent.pointerMove(track, { pointerType: "mouse", ...onTrack(0.1) })
		expect(mark("readout", track)).toHaveTextContent("360mEarly-race · Corner 1")
		expect(mark("line", strip)!.style.left).toBe("calc(10% - 1px)")
		fireEvent.pointerMove(track, { pointerType: "mouse", ...onTrack(0.57) })
		expect(mark("readout", track)).toHaveTextContent("2,052mMid-race · Corner 1")
		// Well off the track there is nothing to read.
		fireEvent.pointerMove(track, { pointerType: "mouse", clientX: 0, clientY: 0 })
		expect(mark("dot")).toBeNull()
	})

	it("reads nothing over the rows' names", () => {
		const { strip, mark } = drawBoth(CHUKYO_1200)
		fireEvent.pointerMove(strip, { pointerType: "mouse", clientX: 40, clientY: 60 })
		expect(mark("line")).toBeNull()
	})

	it("leaves a skill's own hover working under it", () => {
		const onPreview = vi.fn()
		const overlays = { spans: [{ key: "a", start: 800, end: 1200, kind: "fixed" as const, label: "Final Push", lane: 0 }], markers: [] }
		const { strip, mark, onStrip } = drawBoth(CHUKYO_1200, { overlays, onPreview })
		const bar = strip.querySelector('[data-band="layer-0"] > div')!
		fireEvent.mouseEnter(bar)
		fireEvent.pointerMove(bar, { pointerType: "mouse", ...onStrip(0.75) })
		expect(onPreview).toHaveBeenLastCalledWith("a")
		expect(mark("line")).not.toBeNull()
		// None of the marks may take the pointer from what is under them.
		for (const kind of ["line", "phase", "readout"]) expect(mark(kind, strip)).toHaveClass("pointer-events-none")
	})

	it("redraws neither the strip nor the track as the pointer moves", () => {
		iconRenders.count = 0
		const { strip, track, mark, onStrip, onTrack } = drawBoth(CHUKYO_1200)
		expect(iconRenders.count).toBeGreaterThan(0)
		iconRenders.count = 0
		for (let i = 0; i <= 50; i++) fireEvent.pointerMove(strip, { pointerType: "mouse", ...onStrip(i / 50) })
		for (let i = 0; i <= 50; i++) fireEvent.pointerMove(track, { pointerType: "mouse", ...onTrack(i / 50) })
		expect(mark("readout", track)).toHaveTextContent("1,200m")
		expect(iconRenders.count).toBe(0)
	})

	it("redraws nothing of the whole block either, strip and track in step", async () => {
		// No path file for this course: the schematic, on Both, as the map opens.
		vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ shape: null }))))
		const { container } = render(<TestQueryProvider><CourseSection course={CHUKYO_1200} /></TestQueryProvider>)
		await waitFor(() => expect(container.querySelector("[data-course-reader] > svg")).not.toBeNull())
		const strip = container.querySelector("[data-strip-anchor] + [data-course-reader]")!
		iconRenders.count = 0
		for (let i = 0; i <= 50; i++) fireEvent.pointerMove(strip, { pointerType: "mouse", clientX: 100 + i * 20, clientY: 60 })
		expect(strip.querySelector('[data-cursor="readout"]')).toHaveTextContent("1,200m")
		expect(container.querySelector('[data-cursor="dot"]')).not.toBeNull()
		expect(iconRenders.count).toBe(0)
	})

	it("takes the mark away with a drawing that goes while pointed at (the stuck bar leaving)", () => {
		const { strip, cursor, unmount, onStrip } = drawBoth(CHUKYO_1200)
		fireEvent.pointerMove(strip, { pointerType: "mouse", ...onStrip(0.5) })
		expect(cursor.get()?.metre).toBe(600)
		unmount()
		expect(cursor.get()).toBeNull()
	})
})

describe("pointing at the course drawn as one loop", () => {
	function drawLoop(lap: number | null) {
		const cursor = createCourseCursor()
		const { container, unmount } = render(<CourseTrack course={KYOTO_3200} shape={KYOTO_3200_SHAPE} cursor={cursor} laps="real" lap={lap} />)
		const track = container.querySelector<HTMLElement>("[data-course-reader]")!
		const kerb = track.querySelector("polyline")!.getAttribute("points")!.split(" ").map((pair) => pair.split(",").map(Number))
		const [left, top] = viewBox(track)
		return {
			cursor, unmount, mark: (kind: string) => track.querySelector(`[data-cursor="${kind}"]`),
			point: (metre: number) => {
				const [x, y] = kerb[Math.round((metre / 3200) * 1000)]
				fireEvent.pointerMove(track, { pointerType: "mouse", clientX: x - left, clientY: y - top })
				return cursor.get()?.metre ?? null
			},
		}
	}

	it("reads the later pass where the whole race shares ground, the one drawn on top", () => {
		const { point, mark } = drawLoop(null)
		// 499 m is corner 3 of lap one; lap two passes the same spot at about 2,337 m.
		expect(point(499)).toBeGreaterThan(2300)
		expect(mark("readout")).toHaveTextContent("Corner 3")
		expect(mark("dot")).not.toBeNull()
		// Corner 1 is run once.
		expect(point(1501)).toBe(1501)
	})

	it("reads the shown lap's own metre, and nothing on ground it doesn't run", () => {
		const first = drawLoop(0)
		expect(first.point(499)).toBe(499)
		// The gate, with the lap's own end 9 m short of it.
		expect(first.point(0)).toBe(0)
		expect(first.mark("dot")).not.toBeNull()
		first.unmount()
		const second = drawLoop(1)
		expect(second.point(499)).toBeGreaterThan(2300)
		expect(second.point(1501)).toBeNull()
	})

	it("puts no dot on a lap that doesn't run the metre pointed at on the strip", () => {
		const { cursor, mark } = drawLoop(1)
		act(() => cursor.set({ metre: 1501, by: "the strip" }))
		expect(mark("dot")).toBeNull()
		act(() => cursor.set({ metre: 2500, by: "the strip" }))
		expect(mark("dot")).not.toBeNull()
	})
})

describe("a finger on the course map", () => {
	const touch = { pointerType: "touch" }

	it("marks with a tap, keeps the mark, and drops it on a tap elsewhere", () => {
		const { strip, mark, onStrip } = drawBoth(CHUKYO_1200)
		const at = { ...touch, ...onStrip(0.25) }
		fireEvent.pointerDown(strip, at)
		fireEvent.pointerUp(strip, at)
		fireEvent.pointerLeave(strip, touch)
		expect(mark("readout")).toHaveTextContent("300m")
		fireEvent.pointerDown(screen.getByText("The page"), touch)
		expect(mark("readout")).toBeNull()
	})

	it("never reads a scroll", () => {
		const { strip, mark, onStrip } = drawBoth(CHUKYO_1200)
		fireEvent.pointerDown(strip, { ...touch, ...onStrip(0.6) })
		fireEvent.pointerMove(strip, { ...touch, ...onStrip(0.5) })
		// The browser takes the drag over; where it doesn't, the finger has moved too far for a tap.
		fireEvent.pointerCancel(strip, touch)
		expect(mark("line")).toBeNull()
		fireEvent.pointerDown(strip, { ...touch, ...onStrip(0.6) })
		fireEvent.pointerUp(strip, { ...touch, ...onStrip(0.4) })
		expect(mark("line")).toBeNull()
	})

	it("leaves the tap alone where the track's own tap shows its labels", () => {
		const { track, mark, onTrack } = drawBoth(CHUKYO_1200, { tapReads: false })
		const at = { ...touch, ...onTrack(0.5) }
		fireEvent.pointerDown(track, at)
		fireEvent.pointerUp(track, at)
		expect(mark("dot")).toBeNull()
	})
})

describe("a map given no cursor", () => {
	it("keeps one of its own (the Timeline's drawer)", () => {
		const { container } = render(
			<>
				<CourseTrack course={CHUKYO_1200} shape={schematicShape(CHUKYO_1200)} />
				<CourseTrack course={CHUKYO_1200} shape={schematicShape(CHUKYO_1200)} />
			</>,
		)
		const [first, second] = [...container.querySelectorAll("[data-course-reader]")]
		const [x, y] = first.querySelector("polyline")!.getAttribute("points")!.split(" ")[500].split(",").map(Number)
		const [left, top] = viewBox(first)
		act(() => void fireEvent.pointerMove(first, { pointerType: "mouse", clientX: x - left, clientY: y - top }))
		expect(first.querySelector('[data-cursor="readout"]')).toHaveTextContent("600m")
		expect(second.querySelector("[data-cursor]")).toBeNull()
	})
})

describe("where the readout goes", () => {
	const room = { width: 180, height: 24, boxWidth: 1000, boxHeight: 500, clear: 20, half: 10, chips: [], was: null }
	/** Is any of the chip within `air` of the point? */
	const near = ({ left, top }: { left: number; top: number }, [x, y]: readonly [number, number], air: number) =>
		x > left - air && x < left + room.width + air && y > top - air && y < top + room.height + air

	it("stays in the box and off the spot everywhere on it, corners included", () => {
		for (let x = 0; x <= 1000; x += 50) {
			for (let y = 0; y <= 500; y += 50) {
				const at = placeReadout({ ...room, spot: [x, y], path: [] })
				expect(at.left).toBeGreaterThanOrEqual(0)
				expect(at.top).toBeGreaterThanOrEqual(0)
				expect(at.left + room.width).toBeLessThanOrEqual(1000)
				expect(at.top + room.height).toBeLessThanOrEqual(500)
				expect(near(at, [x, y], 11)).toBe(false)
			}
		}
	})

	it("keeps off the track, whichever way it runs, and holds its place while that is no worse", () => {
		const across = Array.from({ length: 101 }, (_, i) => [i * 10, 250] as const)
		const down = Array.from({ length: 51 }, (_, i) => [500, i * 10] as const)
		for (const path of [across, down]) {
			const at = placeReadout({ ...room, spot: [500, 250], path })
			expect(path.some((point) => near(at, point, room.half))).toBe(false)
		}
		const below = placeReadout({ ...room, spot: [500, 250], path: across, was: 7 })
		expect(below.place).toBe(7)
	})

	it("slides a strip's chip along to stay on the screen", () => {
		expect(slideInside(500, 200, 0, 1000)).toBe(400)
		expect(slideInside(20, 200, 0, 1000)).toBe(0)
		expect(slideInside(990, 200, 300, 700)).toBe(500)
	})
})
