import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AuthContext, type AuthContextType } from "../services/AuthContext"
import { SkillsPage } from "../components/skills/SkillsPage"
import { clearAuthToken, setAuthToken } from "../services/authToken"
import { resetSkillListForTests } from "../services/skillsFetchCalls"
import type { SkillListRow } from "../types/skills"
import {
	SKILL_TYPE_WORDS, filterSkills, parseSkillParam, skillHref, skillKind, subTypePicks, toggleSubTypePick, toggleTypePick, typeParent,
} from "../utils/skillSearch"

/** The Skills list (/app/skills): search and filters; a row opens the skill's own page. */

const row = (id: number, name: string, overrides: Partial<SkillListRow> = {}): SkillListRow => ({
	id, game_id: 200000 + id, name, image: null, rarity: 1, tier: 1, group_id: id, version: "○ white",
	is_evolved: false, availability: "global", uses_translation: false, other_names: [], ...overrides,
})

const ROWS = [
	row(1, "Corner Adept ○", { other_names: ["コーナー巧者○"] }),
	row(2, "Gourmand", { rarity: 2, version: "◎ gold", cost: 180 }),
	row(3, "Gluttonous Ruler", { game_id: 100101111, rarity: 6, is_evolved: true, version: "evolved", availability: "announced" }),
	row(4, "Fan Skill", { availability: "jp", uses_translation: true }),
]

/** The Skills page is open to everyone; `earlyAccess` false is an account without it. */
function asReader(node: ReactNode, earlyAccess: boolean | "guest" = true) {
	const value = (earlyAccess === "guest"
		? { isLoggedIn: false, status: "ready", account: null }
		: { isLoggedIn: true, status: "ready", account: { early_access: earlyAccess, oshi_uma_ids: [] } }) as unknown as AuthContextType
	return <AuthContext.Provider value={value}>{node}</AuthContext.Provider>
}

const fetchMock = vi.fn()

function renderPage(url = "/app/skills", earlyAccess: boolean | "guest" = true) {
	return render(
		asReader(
			<MemoryRouter initialEntries={[url]}>
				<Routes>
					<Route path="/app/skills" element={<SkillsPage />} />
					<Route path="/app/skills/:gameId" element={<p>The skill's own page</p>} />
				</Routes>
			</MemoryRouter>,
			earlyAccess
		)
	)
}

beforeEach(() => {
	resetSkillListForTests()
	fetchMock.mockReset()
	vi.stubGlobal("fetch", fetchMock)
	fetchMock.mockImplementation((url: string) =>
		Promise.resolve(url.endsWith("/skills") ? new Response(JSON.stringify(ROWS), { status: 200 }) : new Response("{}", { status: 404 }))
	)
})

afterEach(() => {
	vi.unstubAllGlobals()
})

describe("filterSkills", () => {
	it("matches every word in any name, then the filters", () => {
		expect(filterSkills(ROWS, "corner", [], "all").map((r) => r.name)).toEqual(["Corner Adept ○"])
		expect(filterSkills(ROWS, "コーナー", [], "all")).toHaveLength(1)
		expect(filterSkills(ROWS, "", ["gold"], "all").map((r) => r.name)).toEqual(["Gourmand"])
		expect(filterSkills(ROWS, "", ["evolved"], "all").map((r) => r.name)).toEqual(["Gluttonous Ruler"])
		expect(filterSkills(ROWS, "", [], "jp").map((r) => r.name)).toEqual(["Fan Skill"])
	})

	it("gives inherited copies their own filter, out of White", () => {
		const rows = [...ROWS, row(5, "Shooting Star", { game_id: 900011, owners: ["Special Week"] })]
		expect(filterSkills(rows, "", ["inherited"], "all").map((r) => r.name)).toEqual(["Shooting Star"])
		expect(filterSkills(rows, "", ["white"], "all").map((r) => r.name)).not.toContain("Shooting Star")
	})

	it("filters by type, and finds a unique by its uma's name", () => {
		const rows = [
			row(6, "Shooting Star", { game_id: 100011, rarity: 5, type: "unique", owners: ["Special Week"] }),
			row(7, "Swinging Maestro", { type: "recovery" }),
		]
		expect(filterSkills(rows, "", [], "all", ["recovery"]).map((r) => r.name)).toEqual(["Swinging Maestro"])
		expect(filterSkills(rows, "special week", [], "all").map((r) => r.name)).toEqual(["Shooting Star"])
	})

	it("keeps every sub-type under its type, and one sub-type alone", () => {
		// The team, 2026-11-12: the greens and the debuffs split into their sub-types.
		const rows = [
			row(8, "Right-Handed ○", { type: "stat_speed" }),
			row(9, "Longchamp Racecourse ○", { type: "stat_stamina" }),
			row(10, "Stamina Eater", { type: "debuff_stamina" }),
			row(11, "Straightaway Adept", { type: "velocity" }),
			row(12, "Pressure", { type: "current_speed" }),
		]
		expect(filterSkills(rows, "", [], "all", ["stat"]).map((r) => r.name)).toEqual(["Right-Handed ○", "Longchamp Racecourse ○"])
		expect(filterSkills(rows, "", [], "all", ["stat_stamina"]).map((r) => r.name)).toEqual(["Longchamp Racecourse ○"])
		expect(filterSkills(rows, "", [], "all", ["debuff"]).map((r) => r.name)).toEqual(["Stamina Eater"])
		// Current speed is a type of its own, out of Speed.
		expect(filterSkills(rows, "", [], "all", ["velocity"]).map((r) => r.name)).toEqual(["Straightaway Adept"])
		expect(filterSkills(rows, "", [], "all", ["current_speed"]).map((r) => r.name)).toEqual(["Pressure"])
	})

	it("takes several colours and types at once, any of them passing", () => {
		// Board "Allow Encyclopedia Filtering to select multiple items", 2026-11-17.
		expect(filterSkills(ROWS, "", ["gold", "evolved"], "all").map((r) => r.name)).toEqual(["Gourmand", "Gluttonous Ruler"])
		const rows = [
			row(8, "Right-Handed ○", { type: "stat_speed" }),
			row(9, "Longchamp Racecourse ○", { type: "stat_wit" }),
			row(10, "Stamina Eater", { type: "debuff_stamina" }),
			row(11, "Straightaway Adept", { type: "velocity" }),
		]
		expect(filterSkills(rows, "", [], "all", ["velocity", "stat_wit"]).map((r) => r.name)).toEqual(["Longchamp Racecourse ○", "Straightaway Adept"])
	})

	it("picks a type whole, narrows it to sub-types, and drops it with its sub-types", () => {
		let picks = toggleTypePick([], "stat")
		expect(picks).toEqual(["stat"])
		picks = toggleSubTypePick(picks, "stat", "stat_speed")
		picks = toggleSubTypePick(picks, "stat", "stat_wit")
		expect(picks).toEqual(["stat_speed", "stat_wit"])
		expect(subTypePicks(picks, "stat")).toEqual(["stat_speed", "stat_wit"])
		// Another type alongside, then the last sub-type off leaves Stat boost whole.
		picks = toggleTypePick(picks, "velocity")
		picks = toggleSubTypePick(toggleSubTypePick(picks, "stat", "stat_speed"), "stat", "stat_wit")
		expect(picks).toEqual(["velocity", "stat"])
		// Its "All" takes it whole again; its chip drops it.
		expect(toggleSubTypePick(["stat_guts", "velocity"], "stat", "stat")).toEqual(["velocity", "stat"])
		expect(toggleTypePick(["stat_guts", "stat_wit", "velocity"], "stat")).toEqual(["velocity"])
	})

	it("knows a sub-type's parent, and words it so it can't be read as another type", () => {
		expect(typeParent("stat_guts").value).toBe("stat")
		expect(typeParent("velocity").value).toBe("velocity")
		expect(typeParent("no such type").value).toBe("all")
		expect(SKILL_TYPE_WORDS.stat_speed).toBe("Stat boost: Speed")
		expect(SKILL_TYPE_WORDS.debuff_stamina).toBe("Debuff: Stamina drain")
		expect(SKILL_TYPE_WORDS.velocity).toBe("Speed")
	})

	it("labels a unique's inherited copy, which shares its name", () => {
		expect(skillKind({ game_id: 900661, rarity: 1, is_evolved: false })).toBe("inherited")
		expect(skillKind({ game_id: 200012, rarity: 1, is_evolved: false })).toBe("white")
		expect(skillKind({ game_id: 100661, rarity: 5, is_evolved: false })).toBe("unique")
	})

	it("reads only a game id from an old link, and links to the skill's own page", () => {
		expect(parseSkillParam("100101111")).toBe(100101111)
		expect(parseSkillParam("abc")).toBeNull()
		expect(parseSkillParam(null)).toBeNull()
		expect(skillHref(100101111)).toBe("/app/skills/100101111")
	})
})

describe("filterSkills by conditions and effects", () => {
	const TAGGED = [
		row(21, "Corner Speed", { tags: ["corner", "mid", "speed"] }),
		row(22, "Final Accel", { tags: ["accel", "final-corner", "front-runner"] }),
		row(23, "Untagged"),
	]
	const names = (picks: string[], match: "all" | "any") =>
		filterSkills(TAGGED, "", [], "all", [], { picks, match }).map((r) => r.name)

	it("keeps a skill with every pick under All, any one pick under Any", () => {
		expect(names([], "all")).toHaveLength(3)
		expect(names(["corner", "speed"], "all")).toEqual(["Corner Speed"])
		expect(names(["speed", "accel"], "all")).toEqual([])
		expect(names(["speed", "accel"], "any")).toEqual(["Corner Speed", "Final Accel"])
		// A row from an older API has no tags, so it never matches a pick.
		expect(names(["front-runner"], "any")).toEqual(["Final Accel"])
	})
})

describe("SkillsPage", () => {
	it("filters by conditions and effects, all or any of them", async () => {
		sessionStorage.clear()
		fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify([
			row(21, "Corner Speed", { tags: ["corner", "mid", "speed"] }),
			row(22, "Final Accel", { tags: ["accel", "final-corner", "front-runner"] }),
		]), { status: 200 })))
		renderPage()
		expect(await screen.findByText("2 skills", { selector: ".enc-count" })).toBeInTheDocument()
		// Folded away until asked for.
		expect(screen.queryByRole("group", { name: "When" })).not.toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Filters" }))
		fireEvent.click(within(screen.getByRole("group", { name: "Does" })).getByRole("button", { name: "Speed" }))
		expect(screen.getByText("1 skill", { selector: ".enc-count" })).toBeInTheDocument()
		fireEvent.click(within(screen.getByRole("group", { name: "Strategy" })).getByRole("button", { name: "Front Runner" }))
		// All of them: no skill is both.
		expect(screen.getByText("No skill matches that.")).toBeInTheDocument()
		fireEvent.click(within(screen.getByRole("group", { name: "Match" })).getByRole("button", { name: "Any of them" }))
		expect(screen.getByText("2 skills", { selector: ".enc-count" })).toBeInTheDocument()
		// Folded, the picks still filter, so they still show, each with its own way off.
		fireEvent.click(screen.getByRole("button", { name: "Filters, 2 on" }))
		expect(screen.queryByRole("group", { name: "Does" })).not.toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Remove Does: Speed" }))
		expect(screen.getByText("1 skill", { selector: ".enc-count" })).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Filters, 1 on" })).toBeInTheDocument()
		sessionStorage.clear()
	})

	it("opens a row's card on a click, with the way to its page; Enter still follows the link", async () => {
		// The team, 2026-11-18: "popup first like on pvp page".
		// An open card fetches the skill's page through TanStack Query.
		render(
			<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
				{asReader(
					<MemoryRouter initialEntries={["/app/skills"]}>
						<Routes>
							<Route path="/app/skills" element={<SkillsPage />} />
							<Route path="/app/skills/:gameId" element={<p>The skill's own page</p>} />
						</Routes>
					</MemoryRouter>
				)}
			</QueryClientProvider>
		)
		const gourmand = await screen.findByRole("link", { name: /Gourmand/ })
		fireEvent.pointerDown(gourmand, { pointerType: "mouse" })
		fireEvent.click(gourmand, { detail: 1 })
		expect(screen.queryByText("The skill's own page")).not.toBeInTheDocument()
		const open = await screen.findByText("Open Encyclopedia")
		expect(open.closest("a")).toHaveAttribute("href", "/app/skills/200002")
		// A tap pins it too, and the tap's click doesn't follow the link.
		const corner = screen.getByRole("link", { name: /Corner Adept/ })
		fireEvent.pointerDown(corner, { pointerType: "touch" })
		fireEvent.pointerUp(corner, { pointerType: "touch" })
		fireEvent.click(corner, { detail: 1 })
		expect(screen.queryByText("The skill's own page")).not.toBeInTheDocument()
		// The keyboard's Enter is a click with no detail: straight to the page.
		fireEvent.click(gourmand, { detail: 0 })
		expect(await screen.findByText("The skill's own page")).toBeInTheDocument()
	})

	it("lists the skills, tagged, and narrows on search", async () => {
		renderPage()
		expect(await screen.findByText("4 skills", { selector: ".enc-count" })).toBeInTheDocument()
		expect(screen.getByRole("link", { name: /Fan Skill/ })).toHaveTextContent("JP only")
		expect(screen.getByRole("link", { name: /Gourmand/ })).toHaveAttribute("href", "/app/skills/200002")
		expect(screen.getByRole("link", { name: /Gourmand/ })).toHaveTextContent("180 SP")
		// No tab strip in the page: the screen bar above it (ApplicationViews) names the lists.
		expect(screen.queryByRole("link", { name: /Skills$/ })).not.toBeInTheDocument()
		fireEvent.change(screen.getByRole("searchbox", { name: "Search skills" }), { target: { value: "gour" } })
		expect(screen.getByText("1 skill", { selector: ".enc-count" })).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Evolved" }))
		expect(screen.getByText("No skill matches that.")).toBeInTheDocument()
	})

	it("draws the rows as plates, an uma's skill in her character's colours once the catalogue is in", async () => {
		// The owner's pick on the 2026-11-25 canvas (notes/skills-list-plan.md, option A).
		const owner = { id: 7, game_id: 100601, name: "Oguri Cap", portrait: null }
		fetchMock.mockImplementation((url: string) => {
			if (url.endsWith("/pvp-catalogue")) {
				return Promise.resolve(new Response(JSON.stringify({
					umas: [{ id: 7, name: "Oguri Cap", character_id: 1006 }],
					support_cards: [],
					skills: [],
					character_colours: { 1006: ["#3A7AD2", "#ECE7E7"] },
				}), { status: 200 }))
			}
			return Promise.resolve(new Response(JSON.stringify([
				row(1, "Triumphant Pulse", { game_id: 100061, rarity: 5, version: "○ white", owners: ["Oguri Cap"], owner_umas: [owner] }),
				row(2, "Gourmand", { rarity: 2, version: "◎ gold", cost: 180 }),
			]), { status: 200 }))
		})
		renderPage()
		const pulse = await screen.findByRole("link", { name: /Triumphant Pulse/ })
		expect(pulse.closest("ul")).toHaveClass("enc-skills--plates")
		expect(pulse).toHaveAttribute("data-owned")
		await waitFor(() => expect(pulse.style.getPropertyValue("--c1")).toBe("#3A7AD2"))
		expect(pulse.style.getPropertyValue("--c2")).toBe("#ECE7E7")
		// A skill that is nobody's has no face, so nothing to colour.
		const gourmand = screen.getByRole("link", { name: /Gourmand/ })
		expect(gourmand).not.toHaveAttribute("data-owned")
		expect(gourmand.style.getPropertyValue("--c1")).toBe("")
	})

	it("sorts by skill point cost either way, a skill with no cost last both times", async () => {
		fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify([
			row(1, "Cheap", { cost: 100 }),
			row(2, "Unique", { cost: null }),
			row(3, "Dear", { cost: 200 }),
		]), { status: 200 })))
		renderPage()
		expect(await screen.findByText("3 skills", { selector: ".enc-count" })).toBeInTheDocument()
		const order = () => screen.getAllByRole("link").map((link) => link.textContent ?? "").filter((text) => /Cheap|Unique|Dear/.test(text))
		fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), { target: { value: "cost" } })
		expect(order().map((text) => text.match(/Cheap|Unique|Dear/)?.[0])).toEqual(["Cheap", "Dear", "Unique"])
		fireEvent.click(screen.getByRole("button", { name: /Lowest first/ }))
		expect(screen.getByRole("button", { name: /Highest first/ })).toBeInTheDocument()
		expect(order().map((text) => text.match(/Cheap|Unique|Dear/)?.[0])).toEqual(["Dear", "Cheap", "Unique"])
	})

	it("sends an old ?skill= link to the skill's own page", async () => {
		renderPage("/app/skills?skill=100101111")
		expect(await screen.findByText("The skill's own page")).toBeInTheDocument()
	})

	it("says so when the list doesn't load", async () => {
		fetchMock.mockImplementation(() => Promise.resolve(new Response("{}", { status: 500 })))
		vi.spyOn(console, "error").mockImplementation(() => {})
		renderPage()
		await waitFor(() => expect(screen.getByText(/The skill list didn't load/)).toBeInTheDocument())
	})

	it("lists the skills for an account without early access (everyone, since 2026-11-18)", async () => {
		renderPage("/app/skills", false)
		expect(await screen.findByText("Gourmand")).toBeInTheDocument()
		expect(screen.queryByText(/for our Patreon supporters/)).toBeNull()
	})

	it("lists the skills for a guest", async () => {
		renderPage("/app/skills", "guest")
		expect(await screen.findByText("Gourmand")).toBeInTheDocument()
	})

	it("opens a type's sub-types once the type is picked", async () => {
		fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify([
			row(8, "Right-Handed ○", { type: "stat_speed" }),
			row(9, "Longchamp Racecourse ○", { type: "stat_stamina" }),
			row(11, "Straightaway Adept", { type: "velocity" }),
		]), { status: 200 })))
		renderPage()
		expect(await screen.findByText("3 skills", { selector: ".enc-count" })).toBeInTheDocument()
		expect(screen.queryByRole("group", { name: "Stat boost" })).not.toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Stat boost" }))
		expect(screen.getByText("2 skills", { selector: ".enc-count" })).toBeInTheDocument()
		const subs = within(screen.getByRole("group", { name: "Stat boost" }))
		expect(subs.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true")
		fireEvent.click(subs.getByRole("button", { name: "Stamina" }))
		expect(screen.getByText("1 skill", { selector: ".enc-count" })).toBeInTheDocument()
		// The type's own chip stays lit while one of its sub-types is picked.
		expect(within(screen.getByRole("group", { name: "Type" })).getByRole("button", { name: "Stat boost" })).toHaveAttribute("aria-pressed", "true")
		expect(screen.getByRole("link", { name: /Longchamp Racecourse/ })).toHaveTextContent("Stat boost: Stamina")
	})

	it("sends the token: the API answers early access only", async () => {
		setAuthToken("reader-token")
		try {
			renderPage()
			expect(await screen.findByText("4 skills", { selector: ".enc-count" })).toBeInTheDocument()
			const sent = fetchMock.mock.calls.map(([url, init]) => [String(url).replace(/^.*(\/skills.*)$/, "$1"), init?.headers])
			expect(sent).toContainEqual(["/skills", { Authorization: "Token reader-token" }])
		} finally {
			clearAuthToken()
		}
	})
})

describe("coming back to a scrolled list (board \"Skills Load Issues with Scrolled Pages\")", () => {
	const many = Array.from({ length: 150 }, (_, index) => row(100 + index, `Skill ${String(index).padStart(3, "0")}`))

	beforeEach(() => {
		fetchMock.mockImplementation((url: string) =>
			Promise.resolve(url.endsWith("/skills") ? new Response(JSON.stringify(many), { status: 200 }) : new Response("{}", { status: 404 }))
		)
	})

	it("draws as many rows as it had, in its first render, with no fetch and no skeleton", async () => {
		const first = renderPage()
		expect(await screen.findByText("Showing 60 of 150")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Show more" }))
		expect(screen.getByText("Showing 120 of 150")).toBeInTheDocument()
		first.unmount()

		const calls = fetchMock.mock.calls.length
		renderPage()
		// Synchronously: no findBy, so a render that waited on the promise would fail here.
		expect(screen.queryByRole("status", { name: "Loading skills" })).not.toBeInTheDocument()
		expect(screen.getByText("Showing 120 of 150")).toBeInTheDocument()
		expect(fetchMock.mock.calls.length).toBe(calls)
	})

	it("starts at one page again when the search differs from the one it was left with", async () => {
		const first = renderPage()
		fireEvent.click(await screen.findByRole("button", { name: "Show more" }))
		fireEvent.change(screen.getByRole("searchbox", { name: "Search skills" }), { target: { value: "skill" } })
		expect(await screen.findByText("Showing 60 of 150")).toBeInTheDocument()
		first.unmount()
		renderPage()
		expect(screen.getByText("Showing 60 of 150")).toBeInTheDocument()
	})
})

describe("the pinned finder (board \"Encyclopedia sticky nav\")", () => {
	it("opens the rest of the filters from its Filters button, the first ones always there", async () => {
		renderPage()
		const button = await screen.findByRole("button", { name: "Filters" })
		expect(button).toHaveAttribute("aria-expanded", "false")
		expect(screen.getByRole("group", { name: "Color" })).toBeVisible()
		expect(screen.queryByRole("group", { name: "When" })).not.toBeInTheDocument()
		fireEvent.click(button)
		expect(button).toHaveAttribute("aria-expanded", "true")
		expect(screen.getByRole("group", { name: "When" })).toBeVisible()
		fireEvent.click(button)
		expect(screen.queryByRole("group", { name: "When" })).not.toBeInTheDocument()
		expect(screen.getByRole("group", { name: "Color" })).toBeVisible()
	})
})
