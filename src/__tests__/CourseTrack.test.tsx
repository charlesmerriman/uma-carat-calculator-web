/**
 * The track view (components/course/CourseTrack.tsx) and the switches that
 * reach it (CourseSection): callouts in words beside the track, one per spot,
 * in the Layers menu Strip | Track | Both and Phase | Course, and on the map's
 * own row, for a course that runs over its own ground, Schematic | Real shape
 * with its lap buttons.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { CSSProperties } from "react"
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest"
import CourseSection from "../components/course/CourseSection"
import CourseTrack from "../components/course/CourseTrack"
import { setStickyMap, setStuckView } from "../services/courseMapStore"
import { setCourseLapsChoice } from "../services/courseShapeStore"
import { TestQueryProvider } from "../test/TestQueryProvider"
import { schematicShape } from "../utils/courseSchematic"
import { LANE_EDGE, layerLanes, shapeBounds, withLapRings } from "../utils/courseGeometry"
import { CHUKYO_1200, KYOTO_3200, NAKAYAMA_2000, NAKAYAMA_2500, NAKAYAMA_3600, TOKYO_DIRT_1600 } from "./courseFixtures"
import { KYOTO_3200_SHAPE } from "./courseShapeFixtures"
import { forgetMotionMode } from "../services/motionStore"

/** The shape endpoint answers with `shape` (null: a course with no path file). */
function serveShape(shape: readonly (readonly [number, number])[] | null) {
	const fetchMock = vi.fn(async () => new Response(JSON.stringify({ shape })))
	vi.stubGlobal("fetch", fetchMock)
	return fetchMock
}

afterEach(() => {
	vi.unstubAllGlobals()
	// The store keeps its pick for the page's life, so a test's would reach the next one.
	setCourseLapsChoice("apart")
	setStickyMap(false)
	setStuckView("strip")
})

// The mode nobody has to pick: the tests' own is None (test/setup.ts).
beforeEach(forgetMotionMode)

describe("CourseTrack", () => {
	it("calls out the corners, the final straight, the markers, the hills, the start and the goal", () => {
		render(<CourseTrack course={CHUKYO_1200} shape={schematicShape(CHUKYO_1200)} />)
		for (const words of ["Corner 3", "Corner 4", "Final straight", "Spurt starts", "Position keep ends", "Halfway", "Downhill 1%", "Uphill 2%", "Start", "Goal"]) {
			expect(screen.getByText(words)).toBeInTheDocument()
		}
	})

	it("draws the direction arrow beside the gate and keeps the track clean of leader dots (the team, 2026-11-03)", () => {
		const { container } = render(<CourseTrack course={CHUKYO_1200} shape={schematicShape(CHUKYO_1200)} />)
		expect(container.querySelector('polygon[data-course="direction"]')).not.toBeNull()
		// Leaders used to put a dot on the track at each spot; now they start a
		// kerb's half-width out and nothing sits on the track.
		expect(container.querySelectorAll("g[stroke] > circle")).toHaveLength(0)
	})

	it("marks each lit skill with its icon at its arc's start and reports the arc under the pointer", () => {
		const onPreview = vi.fn()
		const overlays = {
			spans: [
				{ key: "a", start: 300, end: 500, kind: "fixed" as const, label: "Final Push", group: "lit", image: "/skills/push.png" },
				{ key: "b", start: 700, end: 900, kind: "random" as const, label: "No name chip", group: "lit" },
			],
			markers: [],
		}
		const { container } = render(<CourseTrack course={CHUKYO_1200} shape={schematicShape(CHUKYO_1200)} overlays={overlays} onPreview={onPreview} />)
		// An icon for the span with one; a name chip for the span without.
		expect(container.querySelector('[data-layer-icon="Final Push"] image')).toHaveAttribute("href", "/skills/push.png")
		expect(screen.queryByText("Final Push", { selector: "b" })).toBeNull()
		expect(screen.getByText("No name chip", { selector: "b" })).toBeInTheDocument()
		fireEvent.mouseEnter(container.querySelector('[data-layer-icon="Final Push"]') as Element)
		expect(onPreview).toHaveBeenLastCalledWith("a")
		fireEvent.mouseEnter(container.querySelectorAll("polyline[stroke]")[container.querySelectorAll("polyline[stroke]").length - 1] as Element)
		expect(onPreview).toHaveBeenLastCalledWith("b")
		fireEvent.mouseLeave(container.querySelector('[data-layer-icon="Final Push"]') as Element)
		expect(onPreview).toHaveBeenLastCalledWith(null)
	})

	it("ends a skill that lasts to the finish at the goal, its line's round end included", () => {
		const shape = schematicShape(CHUKYO_1200)
		const overlays = { spans: [{ key: "a", start: 900, end: 1200, kind: "fixed" as const, label: "A", group: "lit" }], markers: [] }
		const { container } = render(<CourseTrack course={CHUKYO_1200} shape={shape} overlays={overlays} preview="a" />)
		const lit = container.querySelector("polyline[data-preview]") as Element
		const [x, y] = (lit.getAttribute("points") as string).split(" ").at(-1)!.split(",").map(Number)
		// How far the line's last point is from the goal, along the final straight.
		const [gx, gy] = shape[shape.length - 1]
		const [bx, by] = shape[shape.length - 2]
		const run = Math.hypot(gx - bx, gy - by)
		const short = ((gx - x) * (gx - bx) + (gy - y) * (gy - by)) / run
		expect(short).toBeGreaterThanOrEqual(Number(lit.getAttribute("stroke-width")) / 2)
	})

	it("puts a skill that fires at one spot on its metre with its verdict to hover, two on one metre side by side", () => {
		const spot = (key: string, label: string, group: string) => ({ key, start: 800, end: 800, kind: "point" as const, label, group, image: `/skills/${key}.png`, detail: "Fires as the late race starts" })
		const overlays = { spans: [spot("a", "My True Strength", "lit"), spot("b", "Beast Mode", "lit-2")], markers: [] }
		const { container } = render(<CourseTrack course={CHUKYO_1200} shape={schematicShape(CHUKYO_1200)} overlays={overlays} />)
		const dots = [...container.querySelectorAll("svg > circle > title")]
		expect(dots.map((title) => title.textContent)).toEqual(["My True Strength. Fires as the late race starts", "Beast Mode. Fires as the late race starts"])
		const [a, b] = ["My True Strength", "Beast Mode"].map((label) => {
			const circle = [...container.querySelectorAll(`[data-layer-icon="${label}"] circle`)].at(-1) as Element
			return { x: Number(circle.getAttribute("cx")), y: Number(circle.getAttribute("cy")), r: Number(circle.getAttribute("r")) }
		})
		expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r)
	})

	it("draws the previewed layer span bolder and quietens the rest (the strip's hover, Both view)", () => {
		const overlays = {
			spans: [
				{ key: "a", start: 300, end: 500, kind: "fixed" as const, label: "A", group: "lit" },
				{ key: "b", start: 700, end: 900, kind: "random" as const, label: "B", group: "lit" },
			],
			markers: [],
		}
		const { container, rerender } = render(<CourseTrack course={CHUKYO_1200} shape={schematicShape(CHUKYO_1200)} overlays={overlays} preview="a" />)
		expect(container.querySelectorAll("polyline[data-preview]")).toHaveLength(1)
		expect(container.querySelectorAll('polyline:not([aria-hidden])[opacity="0.25"]')).toHaveLength(1)
		// A key the track doesn't hold (the strip's carry-over band, say) quietens nothing.
		rerender(<CourseTrack course={CHUKYO_1200} shape={schematicShape(CHUKYO_1200)} overlays={overlays} preview="elsewhere" />)
		expect(container.querySelectorAll('polyline:not([aria-hidden])[opacity="0.25"]')).toHaveLength(0)
	})

	it("leaves out where the ground changes, and keeps the spurt on a phone's compact track", () => {
		// The race counts as its own surface from the gate (a tester, 2026-11-09).
		const { unmount } = render(<CourseTrack course={TOKYO_DIRT_1600} shape={schematicShape(TOKYO_DIRT_1600)} />)
		expect(screen.queryByText("Dirt from here")).toBeNull()
		unmount()
		render(<CourseTrack course={CHUKYO_1200} shape={schematicShape(CHUKYO_1200)} widthPx={340} compact />)
		expect(screen.getByText("Spurt starts")).toBeInTheDocument()
		expect(screen.queryByText("Position keep ends")).toBeNull()
	})

	it("turns the corner and straight icons the way the track runs, snapped to 22.5 degrees, and keeps hills upright (the team, 2026-11-04)", () => {
		// One point per metre: heading left (-x) to 400 m, down (+y) to 700 m,
		// then right (+x) to the goal. Corner 3 starts at 300 m heading left; the
		// final straight starts at 788 m heading right.
		const shape: [number, number][] = []
		for (let metre = 0; metre <= 1200; metre++) {
			if (metre <= 400) shape.push([400 - metre, 0])
			else if (metre <= 700) shape.push([0, metre - 400])
			else shape.push([metre - 700, 300])
		}
		const { container } = render(<CourseTrack course={CHUKYO_1200} shape={shape} />)
		// Heading left is 180 degrees; the corner arrow starts heading up, so +90.
		expect(container.querySelector('[data-course-icon="cornerLeft"]')).toHaveStyle({ transform: "rotate(270deg)" })
		// The final straight points right already: no turn at all.
		expect(container.querySelector('[data-course-icon="finalStraight"]')).not.toHaveAttribute("style")
		for (const hill of container.querySelectorAll('[data-course-icon="uphill"], [data-course-icon="downhill"]')) {
			expect(hill).not.toHaveAttribute("style")
		}
	})

	it("gives a corner the course passes twice one callout with both laps' metres (Nakayama 3600)", () => {
		render(<CourseTrack course={NAKAYAMA_3600} shape={schematicShape(NAKAYAMA_3600)} />)
		expect(screen.getAllByText("Corner 1")).toHaveLength(1)
		expect(screen.getByText("290m, 1,975m")).toBeInTheDocument()
	})

	it("gives each straight one callout with every lap's start metres (Nakayama 3600)", () => {
		render(<CourseTrack course={NAKAYAMA_3600} shape={schematicShape(NAKAYAMA_3600)} />)
		// The back straight on both laps.
		expect(screen.getByText("790m, 2,475m")).toBeInTheDocument()
		// The first lap's home straight is the final straight's ground: one chip
		// for both (owner, 2026-11-06), not "Straight 1,615m" beside it.
		expect(screen.getByText("3,290m (1,615m a lap before)")).toBeInTheDocument()
		expect(screen.queryByText("1,615m")).not.toBeInTheDocument()
		expect(screen.getAllByText("Straight")).toHaveLength(1)
	})

	it("gives a hill run on all three passes of the home straight one chip and one bracket (Nakayama 3600)", () => {
		render(<CourseTrack course={NAKAYAMA_3600} shape={schematicShape(NAKAYAMA_3600)} />)
		// The gate's straight, lap one and the final straight each climb 2% at
		// one spot. The third pass sits two rings out, which used to split it off.
		expect(screen.getAllByText("Uphill 2%")).toHaveLength(1)
		expect(screen.getByText("40m, 1,740m, 3,425m")).toBeInTheDocument()
		// One merged hill is one bracket too: the third pass's own bracket and its
		// "3,425–3,535m" chip are gone.
		expect(screen.queryByText("3,425–3,535m")).not.toBeInTheDocument()
	})

	it("keeps a chip anchored on an inner pass clear of every pass (Nakayama 3600's Start)", () => {
		// Later laps run outside on Nakayama 3600, so the gate is on the
		// innermost of three passes along the bottom; its chip used to land on
		// the outermost (the red final straight). It then sat below all three,
		// its leader across the two outer passes; since the placer counts a
		// leader across the track (2026-11-27) it sits inside the loop, above
		// its own pass, with a leader that crosses nothing. Either side is clear.
		// The live course draws later laps outside (the fixture's default is inside).
		const course = { ...NAKAYAMA_3600, later_laps: "outside" as const }
		const base = schematicShape(course)
		render(<CourseTrack course={course} shape={base} />)
		// The box the component draws in, the same way it builds it.
		const bounds = shapeBounds(base)
		const size = Math.max(bounds.width, bounds.height)
		const ringed = withLapRings(base, course, size * 0.045)
		const ringedBox = shapeBounds(ringed)
		const pad = size * 0.17
		// The outermost pass under the gate: the lowest point of the final
		// straight (the race's last 300 m, all on the bottom), as a page %.
		const outerY = Math.max(...ringed.slice(920).map(([, y]) => y))
		const boxTop = ringedBox.minY - pad
		const boxHeight = ringedBox.height + 2 * pad
		const boxWidth = ringedBox.width + 2 * pad
		// The gate's own pass, the innermost: the race's first point.
		const innerY = ringed[0][1]
		// The chip's edges (its centre, half its 24 px either way, in a 1000 px
		// box) must clear a pass's edge (half the track, 2% of the box, out):
		// its top below the outermost pass, or its bottom above the gate's own.
		const chip = screen.getByText("Start").closest("div") as HTMLElement
		const centre = boxTop + (parseFloat(chip.style.top) / 100) * boxHeight
		const half = 12 * (boxWidth / 1000)
		const below = centre - half > outerY + boxWidth * 0.01
		const inside = centre + half < innerY - boxWidth * 0.01
		expect(below || inside).toBe(true)
	})
})

describe("the course as one loop (laps=\"real\")", () => {
	const kerb = (container: HTMLElement) => container.querySelector("svg polyline")!.getAttribute("points")!.split(" ").map((pair) => pair.split(",").map(Number))
	const words = (container: HTMLElement) => [...container.querySelectorAll("b")].map((label) => label.textContent)

	it("runs the finish back over the gate's straight, where the default still draws rings (Nakayama 2000)", () => {
		const shape = schematicShape(NAKAYAMA_2000)
		// The gap between the gate and the line the race finishes along.
		const apart = (container: HTMLElement) => Math.abs(kerb(container)[0][1] - kerb(container).at(-1)![1])
		const rings = render(<CourseTrack course={NAKAYAMA_2000} shape={shape} />)
		expect(apart(rings.container)).toBeGreaterThan(30)
		rings.unmount()
		const loop = render(<CourseTrack course={NAKAYAMA_2000} shape={shape} laps="real" />)
		expect(apart(loop.container)).toBeLessThan(1)
		expect(words(loop.container)).toEqual(expect.arrayContaining(["Start", "Goal"]))
	})

	it("draws a course that never repeats itself the same either way", () => {
		const html = (laps: "rings" | "real") => {
			const { container, unmount } = render(<CourseTrack course={CHUKYO_1200} shape={schematicShape(CHUKYO_1200)} laps={laps} />)
			const drawn = container.innerHTML
			unmount()
			return drawn
		}
		expect(html("real")).toBe(html("rings"))
	})

	it("shows one lap with only what it runs, on the whole course's bed", () => {
		const draw = (lap: number | null) => {
			const { container, unmount } = render(<CourseTrack course={KYOTO_3200} shape={KYOTO_3200_SHAPE} laps="real" lap={lap} />)
			const drawn = { words: words(container), text: container.textContent, bed: kerb(container), gate: container.querySelectorAll('line[stroke="var(--color-course-gate)"]').length, arrow: container.querySelector('[data-course="direction"]') }
			unmount()
			return drawn
		}
		const [all, one, two] = [draw(null), draw(0), draw(1)]
		// The footprint never changes.
		expect(one.bed).toEqual(all.bed)
		expect(two.bed).toEqual(all.bed)
		expect(one.words).toContain("Start")
		expect(one.words).not.toContain("Goal")
		expect(one.words).not.toContain("Spurt starts")
		expect(one.gate).toBe(1)
		expect(two.words).toEqual(expect.arrayContaining(["Goal", "Spurt starts", "Final straight"]))
		expect(two.words).not.toContain("Start")
		expect(two.gate).toBe(0)
		expect(two.arrow).toBeNull()
		// Corner 3 is run on both laps: each names its own metre, the whole race both.
		expect(all.text).toContain("458m, 2,300m")
		expect(one.text).toContain("Corner 3458m")
		expect(one.text).not.toContain("2,300m")
		expect(two.text).toContain("Corner 32,300m")
		// Corners 1 and 2 are lap one's alone.
		expect(two.words).not.toContain("Corner 1")
	})

	it("ticks a phase change only where its colours show", () => {
		const ticks = (lap: number | null) => {
			const { container, unmount } = render(<CourseTrack course={KYOTO_3200} shape={KYOTO_3200_SHAPE} laps="real" lap={lap} />)
			const count = container.querySelectorAll('line[stroke="var(--color-course-tick)"]').length
			unmount()
			return count
		}
		// Mid-race starts at 533 m, under lap two's late race; the last spurt at 2,667 m.
		expect(ticks(null)).toBe(1)
		expect(ticks(0)).toBe(1)
		expect(ticks(1)).toBe(1)
	})

	it("names a corner a lap begins inside, without a metre it doesn't start on (Nakayama 2500)", () => {
		// The gate's chute joins the loop inside corner 3, and so does lap two.
		const { container } = render(<CourseTrack course={NAKAYAMA_2500} shape={schematicShape(NAKAYAMA_2500)} laps="real" lap={1} />)
		const corner = [...container.querySelectorAll("b")].find((label) => label.textContent === "Corner 3")!.closest("div")!
		expect(corner.textContent).toBe("Corner 3")
		expect(container.textContent).toContain("Corner 41,950m")
	})

	it("cuts a skill's zone to the lap, and keeps a spot off the lap that doesn't run it", () => {
		const overlays = {
			spans: [
				{ key: "zone", start: 1500, end: 2400, kind: "fixed" as const, label: "Long zone", group: "a", image: "/a.png" },
				{ key: "spot", start: 2133, end: 2133, kind: "point" as const, label: "One spot", group: "b", image: "/b.png" },
			],
			markers: [],
		}
		const icons = (lap: number | null) => {
			const { container, unmount } = render(<CourseTrack course={KYOTO_3200} shape={KYOTO_3200_SHAPE} overlays={overlays} laps="real" lap={lap} />)
			const drawn = [...container.querySelectorAll("[data-layer-icon]")].map((icon) => icon.getAttribute("data-layer-icon"))
			unmount()
			return drawn.sort()
		}
		expect(icons(null)).toEqual(["Long zone", "One spot"])
		expect(icons(0)).toEqual(["Long zone"])
		expect(icons(1)).toEqual(["Long zone", "One spot"])
	})
})

describe("the spurt chip on a phone", () => {
	const stacked = (props: object) => {
		const { unmount } = render(<CourseTrack course={KYOTO_3200} shape={KYOTO_3200_SHAPE} widthPx={358} compact {...props} />)
		const metre = screen.getByText("Spurt starts").nextElementSibling
		const isStacked = metre?.parentElement?.className.includes("flex-col") ?? false
		expect(metre).toHaveTextContent("2,133m")
		unmount()
		return isStacked
	}

	it("puts its metre on a second line, to fit inside the loop", () => {
		expect(stacked({ laps: "real" })).toBe(true)
		expect(stacked({ laps: "real", lap: 1 })).toBe(true)
	})

	it("takes a second line on the rings too, where one line covered the inner lap", () => {
		expect(stacked({})).toBe(true)
	})

	it("stays on one line where that covers none of the track", () => {
		expect(stacked({ compact: false, widthPx: 1000 })).toBe(false)
		expect(stacked({ laps: "real", widthPx: 1000, compact: false })).toBe(false)
	})
})

describe("the desktop track's layout", () => {
	/** The guide's map with its box `width` px wide: the width its track is laid out for. */
	const laidOutFor = async (width: number) => {
		serveShape(KYOTO_3200_SHAPE)
		vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} })
		const box = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width, height: 300, top: 0, left: 0, right: width, bottom: 300, x: 0, y: 0 } as DOMRect)
		const { container, unmount } = render(<CourseSection course={KYOTO_3200} />, { wrapper: TestQueryProvider })
		await waitFor(() => expect(container.querySelector('polygon[data-course="direction"]')).not.toBeNull())
		const px = container.querySelector('polygon[data-course="direction"]')!.closest("svg")!.parentElement!.style.maxWidth
		unmount()
		box.mockRestore()
		return px
	}

	it("is made for the width it gets, up to 1,000px", async () => {
		expect(await laidOutFor(574)).toBe("574px")
		expect(await laidOutFor(1374)).toBe("1000px")
	})

	it("is not made again for a phone, which hides it", async () => {
		expect(await laidOutFor(358)).toBe("1000px")
	})
})

describe("CourseSection's switches", () => {
	it("opens on both, and Track drops the strip", () => {
		serveShape(null)
		const { container } = render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		fireEvent.click(screen.getByRole("button", { name: "Layers" }))
		const bar = within(screen.getByRole("group", { name: "Map view" }))
		expect(bar.getByRole("button", { name: "Both" })).toHaveAttribute("aria-pressed", "true")
		expect(container.querySelector('[data-band="track"]')).not.toBeNull()
		fireEvent.click(bar.getByRole("button", { name: "Track" }))
		expect(bar.getByRole("button", { name: "Track" })).toHaveAttribute("aria-pressed", "true")
	})

	it("fetches the real shape as the map opens, and offers it on the map's own row (owner, 2026-12-27)", async () => {
		const fetchMock = serveShape(KYOTO_3200_SHAPE)
		render(<CourseSection course={KYOTO_3200} />, { wrapper: TestQueryProvider })
		const shapes = within(await screen.findByRole("group", { name: "Track shape" }))
		expect(shapes.getByRole("button", { name: "Schematic" })).toHaveAttribute("aria-pressed", "true")
		expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining(`/race-courses/${KYOTO_3200.id}/shape`), expect.anything())
	})

	it("offers no shape and no laps on a course that never runs its own ground twice", async () => {
		serveShape(schematicShape(CHUKYO_1200))
		setCourseLapsChoice("loop")
		const { container } = render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		fireEvent.click(screen.getByRole("button", { name: "Layers" }))
		await waitFor(() => expect(container.querySelector("svg polyline")).not.toBeNull())
		expect(screen.queryByRole("group", { name: "Track shape" })).toBeNull()
		expect(screen.queryByRole("group", { name: "Lap" })).toBeNull()
	})

	it("has a button per lap on Real shape alone, and draws the one picked", async () => {
		serveShape(KYOTO_3200_SHAPE)
		const { container } = render(<CourseSection course={KYOTO_3200} />, { wrapper: TestQueryProvider })
		const shapes = within(await screen.findByRole("group", { name: "Track shape" }))
		// Out of reach on Schematic, their room kept: the row and the map stay put.
		expect(screen.queryByRole("group", { name: "Lap" })).toBeNull()
		expect(container.querySelector('[role="group"][aria-label="Lap"]')).not.toBeNull()
		fireEvent.click(shapes.getByRole("button", { name: "Real shape" }))
		const laps = within(screen.getByRole("group", { name: "Lap" }))
		expect(laps.getAllByRole("button").map((button) => button.textContent)).toEqual(["All laps", "Lap 1", "Lap 2"])
		expect(laps.getByRole("button", { name: "All laps" })).toHaveAttribute("aria-pressed", "true")
		// The spurt starts on lap 2 (2,133 m), so lap 1's track has no chip for it.
		// The strips name it on every lap, so it is the count that drops.
		await waitFor(() => expect(screen.getByText("Goal")).toBeInTheDocument())
		const spurts = screen.getAllByText("Spurt starts").length
		fireEvent.click(laps.getByRole("button", { name: "Lap 1" }))
		expect(screen.getAllByText("Spurt starts")).toHaveLength(spurts - 1)
		expect(screen.queryByText("Goal")).toBeNull()
		expect(screen.getByText("Start")).toBeInTheDocument()
		// The strip alone has no track to shape, or to show a lap of.
		fireEvent.click(screen.getByRole("button", { name: "Layers" }))
		fireEvent.click(screen.getByRole("button", { name: "Strip" }))
		expect(screen.queryByRole("group", { name: "Track shape" })).toBeNull()
		expect(screen.queryByRole("group", { name: "Lap" })).toBeNull()
	})

	it("has the switch on the bar stuck to the top as well, both on the one choice", async () => {
		serveShape(KYOTO_3200_SHAPE)
		setStickyMap(true)
		setStuckView("track")
		// jsdom lays nothing out: every box is at 0, which is on the line, so the bar docks.
		render(<div style={{ "--pvp-stick-line": "120px" } as CSSProperties}><CourseSection course={KYOTO_3200} /></div>, { wrapper: TestQueryProvider })
		const bar = within(await screen.findByRole("region", { name: "Course Map, stuck to the top" }))
		fireEvent.click(within(await bar.findByRole("group", { name: "Track shape" })).getByRole("button", { name: "Real shape" }))
		expect(bar.getByRole("group", { name: "Lap" })).toBeInTheDocument()
		// The row's switch and the bar's.
		for (const button of screen.getAllByRole("button", { name: "Real shape" })) expect(button).toHaveAttribute("aria-pressed", "true")
		expect(screen.getAllByRole("button", { name: "Real shape" })).toHaveLength(2)
	})

	it("has it under a phone's track, with the laps on a line under it", async () => {
		serveShape(KYOTO_3200_SHAPE)
		vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("max-width"), media: query, addEventListener: () => {}, removeEventListener: () => {} }))
		render(<CourseSection course={KYOTO_3200} />, { wrapper: TestQueryProvider })
		// The computer's row is in the page too (CSS hides it), so the phone's is the last.
		await waitFor(() => expect(screen.getAllByRole("group", { name: "Track shape" })).toHaveLength(2))
		const shapes = screen.getAllByRole("group", { name: "Track shape" }).at(-1)!
		expect(screen.getByRole("button", { name: "Show the track's labels" }).compareDocumentPosition(shapes)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
		expect(screen.queryByRole("group", { name: "Lap" })).toBeNull()
		fireEvent.click(within(shapes).getByRole("button", { name: "Real shape" }))
		const laps = screen.getAllByRole("group", { name: "Lap" }).at(-1)!
		expect(shapes.compareDocumentPosition(laps)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
	})

	it("opens another course on All laps", async () => {
		serveShape(KYOTO_3200_SHAPE)
		setCourseLapsChoice("loop")
		const { rerender } = render(<CourseSection course={KYOTO_3200} />, { wrapper: TestQueryProvider })
		fireEvent.click(within(await screen.findByRole("group", { name: "Lap" })).getByRole("button", { name: "Lap 2" }))
		expect(screen.getByRole("button", { name: "Lap 2" })).toHaveAttribute("aria-pressed", "true")
		rerender(<CourseSection course={{ ...KYOTO_3200, id: KYOTO_3200.id + 1 }} />)
		expect(within(await screen.findByRole("group", { name: "Lap" })).getByRole("button", { name: "All laps" })).toHaveAttribute("aria-pressed", "true")
	})

	it("offers no Schematic | Real shape for a course with no path file", async () => {
		const fetchMock = serveShape(null)
		const { container } = render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		fireEvent.click(screen.getByRole("button", { name: "Layers" }))
		fireEvent.click(screen.getByRole("button", { name: "Track" }))
		// The answer comes back empty, and the track is drawn as the schematic, with no toggle.
		await waitFor(() => expect(fetchMock).toHaveBeenCalled())
		await waitFor(() => expect(container.querySelector("svg polyline")).not.toBeNull())
		expect(screen.queryByRole("group", { name: "Track shape" })).toBeNull()
	})

	it("shows the track and the strip together under Both", async () => {
		serveShape(null)
		const { container } = render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		const strips = () => container.querySelectorAll('[data-band="track"]').length
		// The phone's strip is always in the page (CSS hides it), so the
		// desktop strip makes it two.
		expect(strips()).toBe(2)
		fireEvent.click(screen.getByRole("button", { name: "Layers" }))
		fireEvent.click(screen.getByRole("button", { name: "Track" }))
		await waitFor(() => expect(strips()).toBe(1))
		// The track alone brings its legend (owner, 2026-11-03); with the strip
		// under it, the strip's words name every colour.
		expect(screen.getByRole("list", { name: "Track legend" })).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Both" }))
		await waitFor(() => expect(container.querySelector("svg polyline")).not.toBeNull())
		await waitFor(() => expect(strips()).toBe(2))
		expect(screen.queryByRole("list", { name: "Track legend" })).toBeNull()
		fireEvent.click(screen.getByRole("button", { name: "Strip" }))
		await waitFor(() => expect(strips()).toBe(2))
		expect(screen.queryByRole("list", { name: "Track legend" })).toBeNull()
	})

	it("keeps the view and the colors in the Layers menu, open while the reader picks (owner, 2026-12-22)", async () => {
		serveShape(KYOTO_3200_SHAPE)
		// The old choice, which meant another drawing: nothing reads it.
		localStorage.setItem("uma-course-map-shape", "schematic")
		render(<CourseSection course={KYOTO_3200} />, { wrapper: TestQueryProvider })
		// The row itself carries neither.
		const layers = screen.getByRole("button", { name: "Layers" })
		expect(screen.queryByRole("group", { name: "Map view" })).toBeNull()
		fireEvent.click(layers)
		const views = within(screen.getByRole("group", { name: "Map view" }))
		// The strip has no track to color, so the menu doesn't offer it.
		fireEvent.click(views.getByRole("button", { name: "Strip" }))
		expect(screen.queryByRole("group", { name: "Track colors" })).toBeNull()
		expect(screen.queryByRole("group", { name: "Track shape" })).toBeNull()

		fireEvent.mouseDown(views.getByRole("button", { name: "Track" }))
		fireEvent.click(views.getByRole("button", { name: "Track" }))
		expect(layers).toHaveAttribute("aria-expanded", "true")
		// The shape is the row's alone: one switch, and not in the menu.
		const shapes = within(await screen.findByRole("group", { name: "Track shape" }))
		expect(within(screen.getByRole("group", { name: "Map view" }).parentElement!.parentElement!).queryByText("Schematic")).toBeNull()
		expect(shapes.getByRole("button", { name: "Schematic" })).toHaveAttribute("aria-pressed", "true")
		fireEvent.click(shapes.getByRole("button", { name: "Real shape" }))
		expect(shapes.getByRole("button", { name: "Real shape" })).toHaveAttribute("aria-pressed", "true")
		const colours = within(screen.getByRole("group", { name: "Track colors" }))
		fireEvent.click(colours.getByRole("button", { name: "Course" }))
		expect(colours.getByRole("button", { name: "Course" })).toHaveAttribute("aria-pressed", "true")
		// Remembered on the device.
		expect(localStorage.getItem("uma-course-map-laps")).toBe("loop")
		expect(localStorage.getItem("uma-course-map-colours")).toBe("course")
		fireEvent.click(shapes.getByRole("button", { name: "Schematic" }))
		fireEvent.click(colours.getByRole("button", { name: "Phase" }))

		fireEvent.click(views.getByRole("button", { name: "Strip" }))
		expect(screen.queryByRole("group", { name: "Track colors" })).toBeNull()
		expect(screen.queryByRole("group", { name: "Track shape" })).toBeNull()
		// Escape closes it, and hands the keyboard back to its button.
		views.getByRole("button", { name: "Strip" }).focus()
		fireEvent.keyDown(document, { key: "Escape" })
		expect(screen.queryByRole("group", { name: "Map view" })).toBeNull()
		expect(layers).toHaveFocus()
	})

	it("has no Walk the course button (shelved, owner 2026-11-03)", () => {
		serveShape(null)
		render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		expect(screen.queryByRole("button", { name: "Walk the course" })).toBeNull()
	})

	it("keeps the hills on a phone's compact track, as their triangle and percent, bare or with words (the team, 2026-11-06)", () => {
		// Chukyo 1200: Downhill 1% from 100 m, Uphill 2% from 875 m.
		const { container, unmount } = render(<CourseTrack course={CHUKYO_1200} shape={schematicShape(CHUKYO_1200)} widthPx={340} compact />)
		expect(screen.getByText("1%")).toBeInTheDocument()
		expect(screen.getByText("2%")).toBeInTheDocument()
		expect(screen.queryByText("Downhill 1%")).toBeNull()
		expect(container.querySelector('[data-course-icon="downhill"]')).not.toBeNull()
		unmount()
		const bare = render(<CourseTrack course={CHUKYO_1200} shape={schematicShape(CHUKYO_1200)} widthPx={340} compact showWords={false} />)
		expect(bare.container.querySelector('[data-course-icon="uphill"]')).not.toBeNull()
		expect(bare.container.querySelector('[data-course-icon="downhill"]')).not.toBeNull()
		expect(screen.queryByText("2%")).toBeNull()
	})

	it("gives a corner number met at two different spots two callouts (Nakayama 2500's chute, 2026-11-06)", () => {
		// The race starts on a chute that joins corner 3 partway round (100 m);
		// the next lap's corner 3 starts at its own entry (1,700 m), elsewhere.
		render(<CourseTrack course={NAKAYAMA_2500} shape={schematicShape(NAKAYAMA_2500)} />)
		expect(screen.getAllByText("Corner 3")).toHaveLength(2)
		expect(screen.getByText("100m")).toBeInTheDocument()
		expect(screen.getByText("1,700m")).toBeInTheDocument()
	})

	it("colours the track by corners and straights on request (the team, 2026-11-06)", () => {
		const strokes = (container: HTMLElement) => [...container.querySelectorAll("polyline")].map((line) => line.getAttribute("stroke"))
		const { container, unmount } = render(<CourseTrack course={CHUKYO_1200} shape={schematicShape(CHUKYO_1200)} />)
		expect(strokes(container)).toContain("var(--color-course-early)")
		expect(strokes(container)).not.toContain("var(--color-course-corner)")
		unmount()
		const byCourse = render(<CourseTrack course={CHUKYO_1200} shape={schematicShape(CHUKYO_1200)} colours="course" />)
		expect(strokes(byCourse.container)).toContain("var(--color-course-corner)")
		expect(strokes(byCourse.container)).toContain("var(--color-course-straight-final)")
		expect(strokes(byCourse.container)).not.toContain("var(--color-course-early)")
	})

	it("drops the corner chips from a two-lap course's compact track (Nakayama 3600)", () => {
		render(<CourseTrack course={NAKAYAMA_3600} shape={schematicShape(NAKAYAMA_3600)} widthPx={340} compact />)
		expect(screen.getByText("Spurt starts")).toBeInTheDocument()
		expect(screen.getByText("Final straight")).toBeInTheDocument()
		expect(screen.queryByText("Corner 1")).toBeNull()
	})

	it("draws the compact track over the strip on a phone, fetching the shape right away", async () => {
		// A phone-wide screen, read in an effect (owner, 2026-11-03). Its width only: yes to
		// everything would also ask for no motion, and the desktop track arrives sooner then.
		vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: query.includes("max-width"), addEventListener: vi.fn(), removeEventListener: vi.fn() })))
		const fetchMock = serveShape(schematicShape(CHUKYO_1200))
		render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		await waitFor(() => expect(fetchMock).toHaveBeenCalled())
		// Each strip has a "Spurt starts" mark, the desktop one and the phone
		// one both being in the page. The compact track is bare until tapped
		// (the team, 2026-11-04); its chip then makes three. The phase band is the
		// other name, "Last spurt".
		const tap = await screen.findByRole("button", { name: "Show the track's labels" })
		expect(screen.getAllByText("Spurt starts")).toHaveLength(2)
		fireEvent.click(tap)
		await waitFor(() => expect(screen.getAllByText("Spurt starts")).toHaveLength(3))
		expect(screen.getAllByText("Last spurt")).toHaveLength(2)
		expect(screen.queryByText("Position keep ends", { selector: "b" })).toBeNull()
	})

	it("switches a phone's track between phase and course colours, outside the track's tap target", async () => {
		vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
		serveShape(schematicShape(CHUKYO_1200))
		render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		const colours = await screen.findByRole("group", { name: "Track colors" })
		fireEvent.click(within(colours).getByRole("button", { name: "Course" }))
		expect(within(colours).getByRole("button", { name: "Course" })).toHaveAttribute("aria-pressed", "true")
		// Choosing colours didn't also show the track's labels.
		expect(screen.getByRole("button", { name: "Show the track's labels" })).toBeInTheDocument()
		expect(localStorage.getItem("uma-course-map-colours")).toBe("course")
		fireEvent.click(within(colours).getByRole("button", { name: "Phase" }))
	})
})

describe("the layer arcs run on the track (the team, 2026-11-25)", () => {
	// Half the track band, in track widths: every stroke stays inside it, so
	// none reaches a hill's bracket (1.25 out) or folds in a tight corner.
	const BAND = 0.5

	it("keeps every lane's stroke on the track, on one lap and on rings", () => {
		for (const ringed of [false, true]) {
			for (const groups of [1, 2, 3, 4]) {
				const { offset, stroke } = layerLanes(ringed, groups)
				for (let lane = 0; lane < groups; lane++) {
					expect(Math.abs(offset(lane)) + stroke / 2).toBeLessThan(BAND)
				}
			}
		}
	})

	it("leaves a strip of track between two neighbouring lanes, edges included (owner, 2026-11-29)", () => {
		// Two lit skills over the same metres must read as two ribbons, not one band.
		for (const groups of [2, 3]) {
			const { offset, stroke } = layerLanes(false, groups)
			const gap = offset(1) - offset(0) - stroke - LANE_EDGE * 2
			expect(gap).toBeGreaterThan(0)
		}
		expect(layerLanes(false, 2).offset(1) - layerLanes(false, 2).offset(0) - layerLanes(false, 2).stroke - LANE_EDGE * 2).toBeGreaterThanOrEqual(0.15)
	})

	it("puts one group on the centre line", () => {
		expect(layerLanes(false, 1).offset(0)).toBe(0)
		expect(layerLanes(true, 1).offset(0)).toBe(0)
	})
})
