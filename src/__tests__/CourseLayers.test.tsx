/**
 * The course map's layers in the block (CourseSection, CourseLayersMenu):
 * the open skill row lights its zones, the zones are fetched only once a layer
 * needs them, the Layers menu is off by default and asks a guest to sign in.
 */
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { MemoryRouter } from "react-router-dom"
import CourseLayersMenu from "../components/course/CourseLayersMenu"
import CourseSection from "../components/course/CourseSection"
import { clearCoursePins, setAccelsOpen, setCourseFocus, toggleCoursePin, unpinCourseSkill, setCourseLayers, setStickyMap, setStuckView, setPhoneStuckView, useVeteranPicks, setUmaSkillsShown } from "../services/courseMapStore"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { SkillZoneMap } from "../utils/courseLayers"
import { CHUKYO_1200 } from "./courseFixtures"

const ZONES: SkillZoneMap = {
	"88": { kind: "place", zones: [{ start: 550, end: 788, kind: "random" }], styles: ["front"] },
}

afterEach(() => {
	act(() => {
		setCourseFocus(null)
		clearCoursePins()
		setAccelsOpen(false)
		setStickyMap(false)
		setStuckView("strip")
		setPhoneStuckView("track")
	})
	vi.restoreAllMocks()
})

/**
 * The accels column's two fetches: the course's skill zones (three accels
 * listed, one too early to list; on the Speed list 89 and three speed skills,
 * one worth nothing here) and the catalogue, where 89 is Seiun Sky's unique
 * and 90 its inherited white, and 94 her evolved skill.
 */
function mockAccelFetch() {
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
		if (String(input).includes("/skill-zones")) {
			return new Response(JSON.stringify({
				"88": { kind: "place", zones: [{ start: 550, end: 788, kind: "random" }], styles: ["front"],
					effects: ["accel"], spread: [550, 788], spurt: { from: -250, to: -12, useful: 0.096 } },
				"89": { kind: "place", zones: [{ start: 800, end: 1200, kind: "fixed" }], styles: null,
					effects: ["accel", "speed"], fires_at: 800, spurt: { from: 0, to: 0, useful: 1.2, accel: 0.85, carry: 0.35 },
					effect_words: ["Acceleration +0.4", "Target speed +0.35"],
					carry_window: [740, 791], carry_speed: 0.35, carry_seconds: 3.2,
					speed_kind: "target", speed_rank: { useful: 0.35, speed: 0, carry: 0.35, accelerating: 1 } },
				"90": { kind: "place", zones: [{ start: 800, end: 1200, kind: "fixed" }], styles: null,
					effects: ["accel"], fires_at: 800, spurt: { from: 0, to: 0, useful: 0.6 } },
				// Fires 250 m early: no use at the spurt start, so not listed.
				"91": { kind: "place", zones: [{ start: 550, end: 1200, kind: "fixed" }], styles: null,
					effects: ["accel"], fires_at: 550, spurt: { from: -250, to: -250, useful: 0 } },
				// Speed skills: the final straight, a quarter of it while speeding up...
				"92": { kind: "place", zones: [{ start: 788, end: 1200, kind: "random" }], styles: null, effects: ["speed"],
					spread: [788, 1200], spurt: { from: -12, to: 400 }, speed_kind: "target",
					speed_rank: { useful: 0.26, speed: 0.26, carry: 0, accelerating: 0.25 } },
				// ...Uma Stan, with no place on the course, at full strength...
				"93": { kind: "anywhere", zones: [], styles: null, effects: ["speed"], speed_kind: "target",
					speed_rank: { useful: 0.15, speed: 0.15, carry: 0 } },
				// ...one raising current speed at the late-race start, uncut...
				"94": { kind: "place", zones: [{ start: 800, end: 1200, kind: "fixed" }], styles: null, effects: ["speed"],
					fires_at: 800, spurt: { from: 0, to: 0 }, speed_kind: "current", speed_rank: { useful: 0.55, speed: 0.55, carry: 0 }, effect_words: ["Current speed +0.55"] },
				// ...and a target-speed one there, worth nothing: not listed.
				"95": { kind: "place", zones: [{ start: 800, end: 1200, kind: "fixed" }], styles: null, effects: ["speed"],
					fires_at: 800, spurt: { from: 0, to: 0 }, speed_kind: "target",
					speed_rank: { useful: 0, speed: 0, carry: 0, accelerating: 1 } },
				// No list ranks these: one that can't fire here, a passive, and one not out on Global.
				"96": { kind: "never", zones: [], styles: null, effects: ["speed"], effect_words: ["Velocity +0.15"] },
				"97": { kind: "passive", zones: [], styles: null },
				"98": { kind: "never", zones: [], styles: null, effects: ["accel"] },
			}))
		}
		const skill = (id: number, name: string, rarity = 1, availability = "global") => ({ id, name, description: "", image: null, rarity, tier: 1, group_id: id, cost: 100, availability })
		return new Response(JSON.stringify({
			umas: [{ id: 1, name: "Seiun Sky", portrait: null, skills: [{ skill: 89, source: "unique", level: 1 }, { skill: 94, source: "evolved" }] }],
			support_cards: [],
			// 90 is the unique's inherited white: the same name.
			skills: [skill(88, "Final Push"), skill(89, "Angling and Scheming", 5), skill(90, "Angling and Scheming"), skill(91, "Red Shift"),
				skill(92, "Homestretch Haste"), skill(93, "Uma Stan"), skill(94, "Sublimated Thunder", 6), skill(95, "Late Charger"),
				skill(96, "Downhill Speedster"), skill(97, "Firm Conditions"), skill(98, "Coming Soon", 1, "announced")],
		}))
	})
}

/**
 * The course's skill zones, and no real shape: the map opens on Both, so its
 * shape is fetched too. A new Response each time, since a body reads only once.
 */
function serveZones(zones: SkillZoneMap) {
	return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
		new Response(JSON.stringify(String(input).includes("/skill-zones") ? zones : { shape: null })))
}

describe("the course map's layers", () => {
	it("fetches only the map's own shape until a layer needs the zones", () => {
		const fetchSpy = serveZones(ZONES)
		render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		expect(fetchSpy.mock.calls.map(([input]) => String(input)).filter((url) => !url.endsWith("/shape"))).toEqual([])
	})

	it("lights the open skill row's zones, with the legend", async () => {
		serveZones(ZONES)
		const { container } = render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		act(() => setCourseFocus({ skillId: 88, name: "Final Push" }))
		await waitFor(() => expect(container.querySelector('[data-band="layers"]')).not.toBeNull())
		const layers = within(container.querySelector('[data-band="layers"]') as HTMLElement)
		expect(layers.getAllByText("Final Push").length).toBeGreaterThan(0)
		expect(screen.getByRole("list", { name: "Layer legend" })).toBeInTheDocument()
	})

	it("draws a pinned skill and a hovered one together, the second in its own colour and rows", async () => {
		const two: SkillZoneMap = { ...ZONES, "89": { kind: "place", zones: [{ start: 100, end: 300, kind: "fixed" }], styles: null } }
		serveZones(two)
		const { container } = render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		act(() => toggleCoursePin({ skillId: 88, name: "Final Push" }))
		act(() => setCourseFocus({ skillId: 89, name: "Early Lead" }))
		await waitFor(() => expect(container.querySelector('[data-band="layers"]')).not.toBeNull())
		const layers = within(container.querySelector('[data-band="layers"]') as HTMLElement)
		expect(layers.getAllByText("Final Push").length).toBeGreaterThan(0)
		expect(layers.getAllByText("Early Lead").length).toBeGreaterThan(0)
		// The pinned skill's rows first (0), the second skill two rows down.
		expect(container.querySelector('[data-band="layer-0"]')).toHaveTextContent("Final Push")
		expect(container.querySelector('[data-band="layer-2"]')).toHaveTextContent("Early Lead")
		// The hover ends: the pinned one stays.
		act(() => setCourseFocus(null))
		await waitFor(() => expect(layers.queryByText("Early Lead")).toBeNull())
		expect(layers.getAllByText("Final Push").length).toBeGreaterThan(0)
	})

	it("holds room for one skill, grows only for a second, and shrinks back (owner, 2026-11-29)", async () => {
		const two: SkillZoneMap = { ...ZONES, "89": { kind: "place", zones: [{ start: 100, end: 300, kind: "fixed" }], styles: null } }
		serveZones(two)
		const guide = { skill_recommendations: [] } as unknown as Parameters<typeof CourseSection>[0]["guide"]
		const { container } = render(<CourseSection course={CHUKYO_1200} guide={guide} />, { wrapper: TestQueryProvider })
		// The desktop strip's rows (the phone's strip is in the DOM too, after it).
		const rows = () => container.querySelector('[data-band="layers"]')?.querySelectorAll('[data-band^="layer-"]').length ?? 0
		// Nothing lit: the one skill's two rows are already there.
		expect(rows()).toBe(2)
		// One pinned: no change.
		act(() => toggleCoursePin({ skillId: 88, name: "Final Push" }))
		await waitFor(() => expect(container.querySelector('[data-band="layer-0"]')).toHaveTextContent("Final Push"))
		expect(rows()).toBe(2)
		// A second skill (no carry-over window) adds its one row.
		act(() => toggleCoursePin({ skillId: 89, name: "Early Lead" }))
		await waitFor(() => expect(container.querySelector('[data-band="layer-2"]')).toHaveTextContent("Early Lead"))
		expect(rows()).toBe(3)
		// The first one unpinned: the other moves up into the held rows, and the map is back to two.
		act(() => unpinCourseSkill(88))
		await waitFor(() => expect(container.querySelector('[data-band="layer-0"]')).toHaveTextContent("Early Lead"))
		expect(rows()).toBe(2)
	})

	it("names each lit skill under the track, a hover target that lights its bar on the strip", async () => {
		vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
			new Response(JSON.stringify(String(input).includes("/skill-zones") ? ZONES : { shape: null })))
		const { container } = render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		fireEvent.click(screen.getByRole("button", { name: "Layers" }))
		fireEvent.click(screen.getByRole("button", { name: "Both" }))
		act(() => setCourseFocus({ skillId: 88, name: "Final Push", image: "/skills/push.png" }))
		const legend = within(await screen.findByRole("list", { name: "Lit skills" }))
		const item = legend.getByText("Final Push")
		expect(item.querySelector("img")).toHaveAttribute("src", "/skills/push.png")
		fireEvent.mouseEnter(item)
		await waitFor(() => expect(container.querySelectorAll('[data-band="layers"] [data-previewed="true"]')).toHaveLength(1))
		fireEvent.mouseLeave(item)
		await waitFor(() => expect(container.querySelectorAll('[data-band="layers"] [data-previewed]')).toHaveLength(0))
	})

	it("keeps what the pointer is on in place when lighting from below grows the block (the hover loop, 2026-11-04)", async () => {
		serveZones(ZONES)
		// The block's bottom: 300 when the store changes, 400 once the lit rows are in.
		let measured = 0
		const rect = (bottom: number) => ({ x: 0, y: 0, top: 0, left: 0, right: 0, width: 0, height: bottom, bottom, toJSON: () => ({}) }) as DOMRect
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
			if (this.id !== "course-map") return rect(0)
			measured += 1
			return rect(measured === 1 ? 300 : 400)
		})
		const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {})
		render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		// A chip under the block: the pointer sits below its bottom.
		fireEvent.mouseMove(window, { clientY: 800 })
		act(() => setCourseFocus({ skillId: 88, name: "Final Push" }))
		await waitFor(() => expect(scrollBy).toHaveBeenCalledWith(0, 100))
		// Nothing moves for a pointer above the block (the accels column, the menu).
		scrollBy.mockClear()
		measured = 0
		fireEvent.mouseMove(window, { clientY: 100 })
		act(() => setCourseFocus(null))
		await waitFor(() => expect(screen.queryByRole("list", { name: "Layer legend" })).toBeNull())
		expect(scrollBy).not.toHaveBeenCalled()
		// Nor for one in the open Layers menu, which can hang below the block's
		// bottom: a scroll would pull the menu out from under the pointer.
		measured = 0
		fireEvent.click(screen.getByRole("button", { name: "Layers" }))
		fireEvent.mouseMove(screen.getByRole("group", { name: "Map view" }), { clientY: 800 })
		act(() => setCourseFocus({ skillId: 88, name: "Final Push" }))
		await screen.findByRole("list", { name: "Layer legend" })
		expect(scrollBy).not.toHaveBeenCalled()
	})

	it("keeps a pressed skill row in place when the map above it grows, as it does on a phone", async () => {
		mockAccelFetch()
		render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		fireEvent.click(screen.getAllByRole("button", { name: "Skills" })[0])
		const list = within(await screen.findByRole("list", { name: "Accels on this course" }))
		const row = list.getAllByRole("button")[0]
		// The row's top: 500 while nothing is lit, 535 with the lit rows above it.
		vi.spyOn(row, "getBoundingClientRect").mockImplementation(() => ({ top: screen.queryByRole("list", { name: "Layer legend" }) ? 535 : 500, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }))
		const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {})
		fireEvent.click(row)
		await waitFor(() => expect(scrollBy).toHaveBeenCalledWith(0, 35))
		fireEvent.click(row)
		await waitFor(() => expect(scrollBy).toHaveBeenLastCalledWith(0, -35))
		// Lit from somewhere else, no row was pressed: the page is left alone.
		scrollBy.mockClear()
		act(() => setCourseFocus({ skillId: 88, name: "Final Push" }))
		await screen.findByRole("list", { name: "Layer legend" })
		expect(scrollBy).not.toHaveBeenCalled()
	})

	it("lists the accels useful at the spurt start, most useful first, and lights one on a tap", async () => {
		mockAccelFetch()
		const { container } = render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		// The Skills button is in the bar and, for a phone, under the headline: one column either way.
		fireEvent.click(screen.getAllByRole("button", { name: "Skills" })[0])
		expect(screen.getAllByRole("complementary", { name: "Skills on This Course" })).toHaveLength(1)
		const list = within(await screen.findByRole("list", { name: "Accels on this course" }))
		const rows = list.getAllByRole("button")
		expect(rows).toHaveLength(3)
		expect(screen.getByText("3 here")).toBeInTheDocument()
		expect(rows[0]).toHaveTextContent("Angling and Scheming")
		expect(rows[0]).toHaveTextContent("unique Seiun Sky")
		expect(rows[0]).toHaveTextContent("Fires as the late race starts")
		// The skill's own effect in its card's words, and the carry in the game's
		// terms; the rank's computed parts are not shown (the team, 2026-11-20).
		expect(rows[0]).toHaveTextContent("Acceleration +0.4")
		expect(rows[0]).toHaveTextContent("Target speed +0.35")
		expect(rows[0]).not.toHaveTextContent("Accel 0.85")
		expect(rows[0]).toHaveTextContent("+0.35 m/s into the late race for 3.2 s")
		expect(rows[1]).not.toHaveTextContent("into the late race")
		expect(rows[1]).toHaveTextContent("inherited Seiun Sky")
		// "All" says whose style a style-gated accel is.
		expect(rows[2]).toHaveTextContent("Final Push · Front")
		expect(rows[2]).toHaveTextContent("At a random point 12m to 250m before the late race starts")
		fireEvent.click(screen.getByRole("button", { name: "Pace" }))
		await waitFor(() => expect(list.getAllByRole("button")).toHaveLength(2))
		fireEvent.click(screen.getByRole("button", { name: "All" }))
		await waitFor(() => expect(list.getAllByRole("button")).toHaveLength(3))
		fireEvent.click(list.getAllByRole("button")[2])
		await waitFor(() => expect(container.querySelector('[data-band="layers"]')).not.toBeNull())
		expect(within(container.querySelector('[data-band="layers"]') as HTMLElement).getAllByText("Final Push").length).toBeGreaterThan(0)
		// The lit skill's verdict card beside the headline, with its first line.
		const card = within(screen.getByLabelText("Final Push on this course"))
		expect(card.getByText("At a random point 12m to 250m before the late race starts")).toBeInTheDocument()
		fireEvent.click(card.getByRole("button", { name: "Unlight this skill" }))
		await waitFor(() => expect(screen.queryByLabelText("Final Push on this course")).toBeNull())
	})

	it("opens on the Front pill from the guide's Runaway tab, which has no pill of its own", async () => {
		mockAccelFetch()
		window.history.replaceState(null, "", "/app/pvp?style=runaway")
		try {
			render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
			fireEvent.click(screen.getAllByRole("button", { name: "Skills" })[0])
			await screen.findByRole("list", { name: "Accels on this course" })
			expect(screen.getByRole("button", { name: "Front" })).toHaveAttribute("aria-pressed", "true")
			expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "false")
		} finally {
			window.history.replaceState(null, "", "/")
		}
	})

	it("finds every skill out on Global by its name or its owner uma's, the listed ones first", async () => {
		mockAccelFetch()
		render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		fireEvent.click(screen.getAllByRole("button", { name: "Skills" })[0])
		const list = within(await screen.findByRole("list", { name: "Accels on this course" }))
		const search = screen.getByRole("searchbox", { name: "Search skills" })
		// Her name finds her unique and its inherited white, in rank order, then
		// her evolved skill, which this list doesn't rank.
		fireEvent.change(search, { target: { value: "SEIUN" } })
		await waitFor(() => expect(list.getAllByRole("button")).toHaveLength(3))
		expect(screen.getByText("3 found")).toBeInTheDocument()
		expect(list.getAllByRole("button")[1]).toHaveTextContent("inherited Seiun Sky")
		expect(list.getAllByRole("button")[2]).toHaveTextContent("Sublimated Thunderevolved Seiun Sky")
		fireEvent.change(search, { target: { value: "push" } })
		await waitFor(() => expect(list.getAllByRole("button")).toHaveLength(1))
		expect(list.getByRole("button")).toHaveTextContent("Final Push")
		// Red Shift fires too early to be listed; the search finds it and says when.
		fireEvent.change(search, { target: { value: "red shift" } })
		await waitFor(() => expect(list.getByRole("button")).toHaveTextContent("Red Shift"))
		expect(list.getByRole("button")).toHaveTextContent("Fires 250m before the late race starts")
		// A style pill hides nothing from a search; the row says whose it is.
		fireEvent.change(search, { target: { value: "push" } })
		fireEvent.click(screen.getByRole("button", { name: "Pace" }))
		await waitFor(() => expect(list.getByRole("button")).toHaveTextContent("Final Push · Front"))
		// "s": the Pace accels first, then everything else by name, what can't fire here last.
		fireEvent.change(search, { target: { value: "s" } })
		await waitFor(() => expect(list.getAllByRole("button").length).toBeGreaterThan(3))
		fireEvent.click(screen.getByRole("button", { name: /^Show all/ }))
		const names = list.getAllByRole("button").map((row) => row.textContent)
		expect(names[0]).toContain("Angling and Scheming")
		expect(names[1]).toContain("Angling and Scheming")
		expect(names[2]).toContain("Sublimated Thunder")
		expect(names.at(-1)).toContain("Downhill Speedster")
		fireEvent.change(search, { target: { value: "zzz" } })
		expect(await screen.findByText("No skill matches that.")).toBeInTheDocument()
		expect(screen.getByText("0 found")).toBeInTheDocument()
		// One not out on Global yet stays out, and the empty list says why.
		fireEvent.change(search, { target: { value: "coming soon" } })
		expect(await screen.findByText("Not out on Global yet.")).toBeInTheDocument()
	})

	it("says a found skill can't fire here, with no bar or numbers, and pins it like any other", async () => {
		mockAccelFetch()
		const { container } = render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		fireEvent.click(screen.getAllByRole("button", { name: "Skills" })[0])
		await screen.findByRole("list", { name: "Accels on this course" })
		const search = screen.getByRole("searchbox", { name: "Search skills" })
		fireEvent.change(search, { target: { value: "firm" } })
		const list = within(await screen.findByRole("list", { name: "Matching skills" }))
		await waitFor(() => expect(list.getByRole("button")).toHaveTextContent("Firm ConditionsOn for the whole race here"))
		fireEvent.change(search, { target: { value: "downhill" } })
		await waitFor(() => expect(list.getByRole("button").textContent).toBe("Downhill SpeedsterCan't fire on this course"))
		// The zone bar is the row's only aria-hidden block with phases in it.
		expect(list.getByRole("button").querySelector(".h-1\\.5")).toBeNull()
		fireEvent.click(list.getByRole("button"))
		const card = within(await screen.findByLabelText("Downhill Speedster on this course"))
		expect(card.getByText("Can't fire on this course")).toBeInTheDocument()
		expect(within(container).getAllByText("Downhill Speedster").length).toBeGreaterThan(1)
	})

	it("offers Show all once the map's height cuts the rows off, and Show fewer after", async () => {
		mockAccelFetch()
		const { unmount } = render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		fireEvent.click(screen.getAllByRole("button", { name: "Skills" })[0])
		await screen.findByRole("list", { name: "Accels on this course" })
		// Three rows that all fit: nothing to show more of.
		expect(screen.queryByRole("button", { name: /Show all/ })).toBeNull()
		unmount()
		act(() => setAccelsOpen(false))
		// jsdom lays nothing out, so say the rows are taller than their box, as
		// they are beside a short strip.
		vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} })
		vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(500)
		try {
			render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
			fireEvent.click(screen.getAllByRole("button", { name: "Skills" })[0])
			await screen.findByRole("list", { name: "Accels on this course" })
			// Fewer than the first eight, yet cut off: the button is the way to them.
			fireEvent.click(screen.getByRole("button", { name: "Show all 3" }))
			expect(screen.getByRole("button", { name: "Show fewer" })).toBeInTheDocument()
		} finally {
			vi.unstubAllGlobals()
		}
	})

	it("switches to the speed skills, ranked by the API's speed score", async () => {
		mockAccelFetch()
		render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		fireEvent.click(screen.getAllByRole("button", { name: "Skills" })[0])
		await screen.findByRole("list", { name: "Accels on this course" })
		const lists = within(screen.getByRole("group", { name: "Which skills" }))
		expect(lists.getByRole("button", { name: "Accels" })).toHaveAttribute("aria-pressed", "true")
		fireEvent.click(lists.getByRole("button", { name: "Speed" }))
		// One title for both lists; the switch says which is showing.
		expect(screen.getByRole("complementary", { name: "Skills on This Course" })).toBeInTheDocument()
		const list = within(await screen.findByRole("list", { name: "Speed skills on this course" }))
		const rows = list.getAllByRole("button")
		expect(rows.map((row) => row.textContent?.split(/evolved|At the |unique|inherited|Fires|At a|Not tied/)[0])).toEqual([
			"Sublimated Thunder", "Angling and Scheming", "Homestretch Haste", "Uma Stan",
		])
		expect(screen.getByText("4 here")).toBeInTheDocument()
		// Current speed says why it takes no cut; the carry keeps its chip and words.
		expect(rows[0]).toHaveTextContent("Current speed +0.55")
		expect(rows[0]).toHaveTextContent("Raises current speed")
		expect(rows[1]).toHaveTextContent("+0.35 m/s into the late race for 3.2 s")
		expect(rows[1]).toHaveTextContent("Always fires while still speeding up")
		expect(rows[2]).toHaveTextContent("Fires while still speeding up 25% of the time")
		expect(rows[3]).toHaveTextContent("Not tied to a place on the course")
		// The search works on this list too.
		fireEvent.change(screen.getByRole("searchbox", { name: "Search skills" }), { target: { value: "stan" } })
		await waitFor(() => expect(list.getAllByRole("button")).toHaveLength(1))
	})

	it("hides the skills only one uma can have, remembers it, and still finds them by name", async () => {
		mockAccelFetch()
		const open = async () => {
			const view = render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
			fireEvent.click(screen.getAllByRole("button", { name: "Skills" })[0])
			return { view, list: within(await screen.findByRole("list", { name: "Accels on this course" })) }
		}
		const box = () => screen.getByRole("checkbox", { name: "Uniques & Evolved" })
		try {
			const first = await open()
			expect(box()).toBeChecked()
			fireEvent.click(box())
			// Her own unique goes; its inherited copy, which any uma can take, stays.
			expect(first.list.getAllByRole("button")).toHaveLength(2)
			expect(first.list.getAllByRole("button")[0]).toHaveTextContent("inherited Seiun Sky")
			expect(screen.getByText("2 here")).toBeInTheDocument()
			// The search finds every skill whatever the list shows: listed ones first.
			fireEvent.change(screen.getByRole("searchbox", { name: "Search skills" }), { target: { value: "seiun" } })
			await waitFor(() => expect(first.list.getAllByRole("button")[1]).toHaveTextContent("unique Seiun Sky"))
			first.view.unmount()
			act(() => setAccelsOpen(false))
			await open()
			expect(box()).not.toBeChecked()
			expect(localStorage.getItem("uma-course-map-uma-skills")).toBe("hidden")
		} finally {
			act(() => setUmaSkillsShown(true))
		}
	})

	it("says a skill is evolved and whose it is, on its row and on its card", async () => {
		mockAccelFetch()
		render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		fireEvent.click(screen.getAllByRole("button", { name: "Skills" })[0])
		await screen.findByRole("list", { name: "Accels on this course" })
		fireEvent.click(screen.getByRole("button", { name: "Speed" }))
		const list = within(await screen.findByRole("list", { name: "Speed skills on this course" }))
		const row = list.getAllByRole("button").find((button) => button.textContent?.includes("Sublimated Thunder")) as HTMLElement
		expect(row).toHaveTextContent("evolved Seiun Sky")
		fireEvent.click(row)
		expect(within(await screen.findByLabelText("Sublimated Thunder on this course")).getByText("Seiun Sky's evolution")).toBeInTheDocument()
	})

	it("ticks each veteran and each of her skills that can fire here", () => {
		act(() => setCourseLayers({ veterans: true }))
		render(
			<CourseLayersMenu signedIn veteransNote={null} veterans={[{
				veteranId: 7, name: "Oguri Cap (Christmas)", head: null, shown: true, colour: "var(--color-course-vet-3)",
				skills: [{ skillId: 1, name: "Swinging Maestro", shown: false }, { skillId: 2, name: "Encroaching Shadow", shown: true }],
			}]} />,
		)
		fireEvent.click(screen.getByRole("button", { name: "Layers" }))
		expect(screen.getByRole("checkbox", { name: "Oguri Cap (Christmas)" })).toBeChecked()
		// Her colour on the map, as a swatch beside her name.
		expect((document.querySelector("[data-swatch]") as HTMLElement).style.background).toBe("var(--color-course-vet-3)")
		const skills = within(screen.getByRole("list", { name: "Oguri Cap (Christmas)'s skills" }))
		expect(skills.getByRole("checkbox", { name: "Encroaching Shadow" })).toBeChecked()
		fireEvent.click(skills.getByRole("checkbox", { name: "Swinging Maestro" }))
		fireEvent.click(screen.getByRole("checkbox", { name: "Oguri Cap (Christmas)" }))
		const { result } = renderHook(() => useVeteranPicks())
		expect(result.current).toEqual({ veterans: { 7: false }, skills: { "7:1": true } })
		act(() => setCourseLayers({ veterans: false }))
	})

	it("offers the veterans' layer off by default, and asks a guest to sign in", () => {
		render(<CourseSection course={CHUKYO_1200} />, { wrapper: TestQueryProvider })
		fireEvent.click(screen.getByRole("button", { name: "Layers" }))
		const box = screen.getByRole("checkbox", { name: /My veterans' skills/ })
		expect(box).not.toBeChecked()
		expect(box).toBeDisabled()
		expect(screen.getByText("Sign in to show your team's veterans.")).toBeInTheDocument()
	})

	it("makes a guest's Sign in a link that brings them back", () => {
		render(
			<MemoryRouter initialEntries={["/app/pvp?event=cm-22"]}>
				<CourseLayersMenu signedIn={false} veteransNote={null} />
			</MemoryRouter>,
		)
		fireEvent.click(screen.getByRole("button", { name: "Layers" }))
		expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login")
	})
})

describe("Stick to top (owner, 2026-11-20)", () => {
	// The PvP page's root carries the line the strip docks on (usePvpStickyOffsets).
	const onPage = (anchorTop: number, width = 1000) => {
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
			const top = this.hasAttribute("data-strip-anchor") ? anchorTop : 0
			return { x: 0, y: top, top, left: 16, right: 16 + width, width, height: 300, bottom: top + 300, toJSON: () => ({}) } as DOMRect
		})
		return render(
			<div style={{ "--pvp-stick-line": "120px" } as React.CSSProperties}>
				<CourseSection course={CHUKYO_1200} />
			</div>,
			{ wrapper: TestQueryProvider }
		)
	}

	it("docks the slim strip once the map's strip reaches the line, and Unstick turns it off", async () => {
		onPage(80)
		expect(screen.queryByRole("region", { name: "Course Map, stuck to the top" })).toBeNull()
		fireEvent.click(screen.getAllByRole("button", { name: "Stick to top" })[0])
		const bar = await screen.findByRole("region", { name: "Course Map, stuck to the top" })
		// Docked on the line, the block's width; the slim strip has no height or section rows.
		expect(bar).toHaveStyle({ top: "120px", width: "1000px" })
		expect(within(bar).queryByText("Height")).toBeNull()
		expect(within(bar).queryByText("Section")).toBeNull()
		expect(within(bar).getByText("Phase")).toBeInTheDocument()
		fireEvent.click(within(bar).getByRole("button", { name: "Unstick" }))
		await waitFor(() => expect(screen.queryByRole("region", { name: "Course Map, stuck to the top" })).toBeNull())
	})

	it("shows the track, the strip or both by the bar's own switch, leaving the map in place as it was", async () => {
		// No real shape for this course: the schematic, at once.
		vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("null", { status: 404 }))
		act(() => setStickyMap(true))
		onPage(80)
		const bar = await screen.findByRole("region", { name: "Course Map, stuck to the top" })
		// In its own Layers menu, as on the map's row.
		expect(within(bar).queryByRole("group", { name: "Stuck map view" })).toBeNull()
		fireEvent.click(within(bar).getByRole("button", { name: "Layers" }))
		const views = within(bar).getByRole("group", { name: "Stuck map view" })
		// The strip until the reader picks another.
		expect(within(views).getByRole("button", { name: "Strip" })).toHaveAttribute("aria-pressed", "true")
		expect(within(bar).getByText("Phase")).toBeInTheDocument()
		expect(within(bar).queryByRole("group", { name: "Track colors" })).toBeNull()

		fireEvent.click(within(views).getByRole("button", { name: "Track" }))
		// The strip's rows go. "Phase" is now the menu's: the track's colors, on offer with a track to color.
		const colours = within(bar).getByRole("group", { name: "Track colors" })
		await waitFor(() => expect(within(bar).getAllByText("Phase")).toEqual([within(colours).getByRole("button", { name: "Phase" })]))
		// The track, capped at the bar's height: no taller than 240px.
		// The track's box: its drawing's parent (the direction arrow is always drawn).
		const trackBox = () => bar.querySelector('polygon[data-course="direction"]')?.closest("svg")?.parentElement ?? null
		await waitFor(() => expect(trackBox()).not.toBeNull())
		// Capped: its width is stated, at most what the bar allows (the height
		// cap narrows it further; jsdom keeps no aspect-ratio to check). Alone
		// it is the larger track, with its words.
		const width = () => parseFloat(trackBox()!.style.width)
		expect(width()).toBeGreaterThan(480)
		expect(width()).toBeLessThanOrEqual(900)

		fireEvent.click(within(views).getByRole("button", { name: "Both" }))
		expect(within(bar).getAllByText("Phase")).toHaveLength(2)
		// Beside the strip, the smaller one.
		expect(width()).toBeLessThanOrEqual(480)
		// The bar was left on Strip, and the map in place is still on its own Both.
		fireEvent.click(within(views).getByRole("button", { name: "Strip" }))
		const inRow = screen.getAllByRole("button", { name: "Layers" }).find((button) => !bar.contains(button))!
		fireEvent.click(inRow)
		const inPlace = screen.getByRole("group", { name: "Map view" })
		expect(within(inPlace).getByRole("button", { name: "Both" })).toHaveAttribute("aria-pressed", "true")
	})

	it.each([[1000, false], [734, true]])("puts Both's strip beside the track, or under it where the bar is narrow (%i px)", async (width, under) => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("null", { status: 404 }))
		act(() => {
			setStickyMap(true)
			setStuckView("both")
		})
		onPage(80, width)
		const bar = await screen.findByRole("region", { name: "Course Map, stuck to the top" })
		// The row both drawings sit in is the bar's last child, under its header row.
		expect(bar.lastElementChild!.children).toHaveLength(2)
		expect(bar.lastElementChild!.classList.contains("flex-col")).toBe(under)
	})

	it("names the lit skills in the bar's top row in Track and Both, not over the strip (owner, 2026-11-29)", async () => {
		vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
			String(input).includes("/skill-zones") ? new Response(JSON.stringify(ZONES)) : new Response("null", { status: 404 }))
		act(() => {
			setStickyMap(true)
			setStuckView("track")
		})
		onPage(80)
		const bar = await screen.findByRole("region", { name: "Course Map, stuck to the top" })
		act(() => toggleCoursePin({ skillId: 88, name: "Final Push" }))
		const names = await within(bar).findByRole("list", { name: "Lit skills" })
		expect(within(names).getByText("Final Push")).toBeInTheDocument()
		// The strip names its own spans: no chips over it.
		fireEvent.click(within(bar).getByRole("button", { name: "Layers" }))
		fireEvent.click(within(within(bar).getByRole("group", { name: "Stuck map view" })).getByRole("button", { name: "Strip" }))
		await waitFor(() => expect(within(bar).queryByRole("list", { name: "Lit skills" })).toBeNull())
	})

	it("docks below the desktop shell, where the shell's div is in the page but the document scrolls (the team, 2026-12-07)", async () => {
		// A tablet: the page is 2,000px down, so the shell's div (not scrolling:
		// jsdom's computed overflow is visible) has its top far above the screen.
		// Measured from it, the line scrolled away with the page and nothing docked.
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
			const top = this.hasAttribute("data-strip-anchor") ? 80 : this.hasAttribute("data-app-scroller") ? -2000 : 0
			return { x: 0, y: top, top, left: 16, right: 1016, width: 1000, height: 300, bottom: top + 300, toJSON: () => ({}) } as DOMRect
		})
		act(() => setStickyMap(true))
		render(
			<div data-app-scroller="">
				<div style={{ "--pvp-stick-line": "120px" } as React.CSSProperties}>
					<CourseSection course={CHUKYO_1200} />
				</div>
			</div>,
			{ wrapper: TestQueryProvider }
		)
		const bar = await screen.findByRole("region", { name: "Course Map, stuck to the top" })
		// On the line, from the viewport's top.
		expect(bar).toHaveStyle({ top: "120px" })
	})

	describe("on a phone (owner, 2026-12-07; the strip 2026-12-15)", () => {
		// A phone-wide screen: under sm, and so under lg too. Read in an effect.
		const phone = () => vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: query.includes("max-width"), addEventListener: vi.fn(), removeEventListener: vi.fn() })))
		// The phone track's foot at `phoneTop`. The desktop strip's anchor sits in
		// the hidden desktop map, where a real browser reads its box as 0: on the line.
		const onPhone = (phoneTop: number) => {
			vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
				const top = this.hasAttribute("data-phone-anchor") ? phoneTop : 0
				return { x: 0, y: top, top, left: 16, right: 374, width: 358, height: 300, bottom: top + 300, toJSON: () => ({}) } as DOMRect
			})
			return render(
				<div style={{ "--pvp-stick-line": "56px" } as React.CSSProperties}>
					<CourseSection course={CHUKYO_1200} />
				</div>,
				{ wrapper: TestQueryProvider }
			)
		}
		afterEach(() => vi.unstubAllGlobals())

		it("offers Stick to top, and docks the small track once the phone's track has gone under the line", async () => {
			phone()
			// No path file for this course: the phone draws the schematic.
			vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ shape: null })))
			onPhone(40)
			// One button per layout: the desktop row's (hidden on a phone) and the phone's.
			fireEvent.click(screen.getAllByRole("button", { name: "Stick to top" })[1])
			const bar = await screen.findByRole("region", { name: "Course Map, stuck to the top" })
			expect(bar).toHaveStyle({ top: "56px", width: "358px" })
			// The track until the reader picks the strip, and the way out.
			await waitFor(() => expect(bar.querySelector('polygon[data-course="direction"]')).not.toBeNull())
			expect(within(bar).queryByText("Phase")).toBeNull()
			const views = within(bar).getByRole("group", { name: "Stuck map view" })
			expect(within(views).getByRole("button", { name: "Track" })).toHaveAttribute("aria-pressed", "true")
			// No Both: a phone has no room beside the track.
			expect(within(views).queryByRole("button", { name: "Both" })).toBeNull()
			fireEvent.click(within(bar).getByRole("button", { name: "Unstick" }))
			await waitFor(() => expect(screen.queryByRole("region", { name: "Course Map, stuck to the top" })).toBeNull())
		})

		// The team, 2026-12-15: "on mobile, we dont get an option to see strip view on pinned".
		it("switches to the slim strip, scrolled sideways, remembered apart from a computer's pick", async () => {
			phone()
			vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ shape: null })))
			onPhone(40)
			fireEvent.click(screen.getAllByRole("button", { name: "Stick to top" })[1])
			const bar = await screen.findByRole("region", { name: "Course Map, stuck to the top" })
			await waitFor(() => expect(bar.querySelector('polygon[data-course="direction"]')).not.toBeNull())

			fireEvent.click(within(within(bar).getByRole("group", { name: "Stuck map view" })).getByRole("button", { name: "Strip" }))
			// The strip's rows, and no track.
			await waitFor(() => expect(within(bar).getByText("Phase")).toBeInTheDocument())
			expect(bar.querySelector('polygon[data-course="direction"]')).toBeNull()
			expect(within(bar).getByText("Phase").closest(".overflow-x-auto")).not.toBeNull()
			expect(localStorage.getItem("uma-course-map-stuck-view-phone")).toBe("strip")
			// The computer's pick is its own (it starts on the strip; untouched here).
			expect(localStorage.getItem("uma-course-map-stuck-view")).not.toBe("track")
		})

		it("stays in place while the phone's track is still below the line, whatever the hidden desktop strip reads", async () => {
			phone()
			vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ shape: null })))
			act(() => setStickyMap(true))
			onPhone(400)
			// The phone's track has drawn, so its anchor is the one measured.
			await waitFor(() => expect(document.querySelector("[data-phone-anchor]")).not.toBeNull())
			expect(screen.queryByRole("region", { name: "Course Map, stuck to the top" })).toBeNull()
		})
	})

	it("stays in place while the strip is still below the line", () => {
		act(() => setStickyMap(true))
		onPage(400)
		expect(screen.queryByRole("region", { name: "Course Map, stuck to the top" })).toBeNull()
	})
})
