/**
 * Where and Collection, the two settings the Encyclopedia's lists share
 * (components/encyclopedia/SharedFilters.tsx): drawn under the screen's header,
 * so a setting carried over from another list always has its control on this
 * one, whichever way the list's own filters are folded.
 *
 * Every test mounts the header WITH the page, as AppShell does: the control
 * is the header's and the filtering is the page's.
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AuthContext, type AuthContextType } from "../services/AuthContext"
import { CardListPage } from "../components/encyclopedia/CardListPage"
import { EncyclopediaScreenTabs } from "../components/encyclopedia/EncyclopediaScreenTabs"
import { UmaListPage } from "../components/encyclopedia/UmaListPage"
import { SkillsPage } from "../components/skills/SkillsPage"
import { resetSkillListForTests } from "../services/skillsFetchCalls"
import { instantFrames } from "../test/screenScroll"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { PvpCatalogue } from "../types/pvpTeam"
import type { Roster } from "../types/roster"

const uma = (id: number, name: string, onGlobal = true) => ({
	id, game_id: 100000 + id, name, portrait: null, image: null, rarity: 3, on_global: onGlobal,
})
const card = (id: number, name: string, onGlobal = true) => ({
	id, game_id: 30000 + id, name, title: "", image: null, image_borderless: null, card_type: "speed", rarity: 3, on_global: onGlobal,
})
const skill = (id: number, name: string, availability: string) => ({
	id, game_id: 200000 + id, name, image: null, rarity: 1, tier: 1, group_id: id, version: "○ white",
	is_evolved: false, availability, uses_translation: false, other_names: [],
})

// Four of each: two on global (one owned), two JP only.
const CATALOGUE = {
	umas: [uma(1, "Special Week"), uma(2, "Silence Suzuka"), uma(3, "Rice Shower", false), uma(4, "Tokai Teio", false)],
	support_cards: [card(1, "Agnes Tachyon"), card(2, "Biko Pegasus"), card(3, "Curren Chan", false), card(4, "Daiwa Scarlet", false)],
	skills: [],
} as unknown as PvpCatalogue
const SKILLS = [skill(1, "Corner Adept", "global"), skill(2, "Gourmand", "global"), skill(3, "Ruler", "announced"), skill(4, "Fan Skill", "jp")]

vi.mock("../services/pvpTeamFetchCalls", () => ({ loadPvpCatalogue: () => Promise.resolve(CATALOGUE) }))

const OWNS_ONE: Roster = {
	umas: [{ uma: 1, stars: 4, talent_level: null, source: "manual", obtained_at: null }],
	support_cards: [{ support_card: 1, limit_break: 4, spare_copies: 0, source: "manual", obtained_at: null }],
}
const OWNS_NOTHING: Roster = { umas: [], support_cards: [] }

let roster = OWNS_ONE
beforeEach(() => {
	roster = OWNS_ONE
	resetSkillListForTests()
	vi.stubGlobal("fetch", vi.fn((url: string) => {
		const body = url.endsWith("/roster") ? roster : url.endsWith("/skills") ? SKILLS : null
		return Promise.resolve(new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 404 }))
	}))
})
afterEach(() => {
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
})

const Address = () => <output>{useLocation().search}</output>
const address = () => document.querySelector("output")?.textContent

function open(path: string, signedIn = true) {
	const auth = { isLoggedIn: signedIn, status: "ready", account: { early_access: true, oshi_uma_ids: [] } } as unknown as AuthContextType
	return render(
		<AuthContext.Provider value={auth}>
			<TestQueryProvider>
				<MemoryRouter initialEntries={[path]}>
					<Address />
					<EncyclopediaScreenTabs />
					<Routes>
						<Route path="/app/umas" element={<UmaListPage />} />
						<Route path="/app/cards" element={<CardListPage />} />
						<Route path="/app/skills" element={<SkillsPage />} />
						<Route path="/app/skills/:gameId" element={<p>The skill's own page</p>} />
					</Routes>
				</MemoryRouter>
			</TestQueryProvider>
		</AuthContext.Provider>
	)
}

/** What the tab remembers from another list. */
const remember = (key: string, value: string) => sessionStorage.setItem(`enc-filter:${key}`, value)
const count = (text: string) => screen.findByText(text, { selector: ".enc-count" })
const pressed = (group: string) => within(screen.getByRole("group", { name: group })).getByRole("button", { pressed: true }).textContent
const goTo = (list: string) => fireEvent.click(within(screen.getByRole("navigation", { name: "Encyclopedia lists" })).getByRole("link", { name: list }))

describe("a setting carried over from another list", () => {
	// Folded ("0") is where Owned used to be on with nothing on show to say which control did it.
	it.each([
		{ path: "/app/umas", scope: "umas", fold: "0", left: "1 uma" },
		{ path: "/app/umas", scope: "umas", fold: "1", left: "1 uma" },
		{ path: "/app/cards", scope: "cards", fold: "0", left: "1 card" },
		{ path: "/app/cards", scope: "cards", fold: "1", left: "1 card" },
	])("Owned and On global show their controls on $path, panel $fold", async ({ path, scope, fold, left }) => {
		remember(`enc-panel:${scope}`, fold)
		remember("shared:owned", "owned")
		remember("shared:where", "global")
		open(path)
		await count(left)
		expect(pressed("Collection")).toBe("Owned")
		expect(pressed("Where")).toBe("On global")
	})

	it.each(["0", "1"])("Where shows its control on the Skills list, panel %s", async (fold) => {
		remember("enc-panel:skills", fold)
		remember("shared:where", "jp")
		open("/app/skills")
		await count("1 skill")
		expect(pressed("Where")).toBe("JP only")
	})

	it("Owned never touches the Skills list, which has no such control", async () => {
		remember("shared:owned", "owned")
		open("/app/skills")
		await count("4 skills")
		expect(screen.queryByRole("group", { name: "Collection" })).not.toBeInTheDocument()
	})

	it.each(["a guest", "a player with an empty Collection"])("Owned filters nothing and draws nothing for %s", async (who) => {
		roster = OWNS_NOTHING
		remember("shared:owned", "owned")
		open("/app/umas", who !== "a guest")
		await count("4 umas")
		expect(screen.queryByRole("group", { name: "Collection" })).not.toBeInTheDocument()
	})
})

describe("what the header holds and what the panel holds", () => {
	it("leaves the settings out of the panel's count, tokens and Reset", async () => {
		remember("shared:where", "global")
		open("/app/umas")
		await count("2 umas")
		await screen.findByRole("group", { name: "Collection" })
		fireEvent.click(within(screen.getByRole("group", { name: "Collection" })).getByRole("button", { name: "Owned" }))
		await count("1 uma")
		// The header says them already, once.
		expect(screen.getByRole("button", { name: "Filters" })).toBeInTheDocument()
		expect(screen.queryByRole("list", { name: "Active filters" })).not.toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "Reset filters" })).not.toBeInTheDocument()
		// One of the panel's own: counted, and Reset takes off that one alone.
		fireEvent.click(screen.getByRole("button", { name: "★3" }))
		expect(screen.getByRole("button", { name: "Filters, 1 on" })).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Reset filters" }))
		expect(pressed("Where")).toBe("On global")
		expect(pressed("Collection")).toBe("Owned")
	})

	it("counts them, and opens them, from the pinned bar, where the header's strip has scrolled away", async () => {
		remember("shared:where", "global")
		remember("shared:owned", "owned")
		open("/app/umas")
		await count("1 uma")
		// jsdom lays nothing out: the bar sits one pixel over the screen bar's line, as
		// .enc-finder's `top` puts it, and the card up under it.
		instantFrames()
		const box = (top: number, height: number) => ({ top, bottom: top + height, height }) as DOMRect
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
			if (this.hasAttribute("data-screen-bar-line")) return box(66, 34)
			if (this.classList.contains("enc-finder")) return box(99, 60)
			if (this.classList.contains("enc-toolbar")) return box(-200, 200)
			return box(0, 0)
		})
		fireEvent.scroll(window)
		fireEvent.click(screen.getByRole("button", { name: "Filters, 2 on" }))
		const dropped = within(document.querySelector<HTMLElement>(".enc-finder__drop")!)
		fireEvent.click(within(dropped.getByRole("group", { name: "Collection" })).getByRole("button", { name: "All" }))
		expect(screen.getByRole("button", { name: "Filters, 1 on" })).toBeInTheDocument()
		await count("2 umas")
	})

	it("reads Coming to global as JP only off the Skills list, in the address too, and gives it back there", async () => {
		open("/app/skills")
		await count("4 skills")
		fireEvent.click(screen.getByRole("button", { name: "Coming to global" }))
		await count("1 skill")
		expect(address()).toBe("?where=announced")
		goTo("Umas")
		await count("2 umas")
		expect(pressed("Where")).toBe("JP only")
		await waitFor(() => expect(address()).toBe("?where=jp"))
		goTo("Skills")
		await count("1 skill")
		expect(pressed("Where")).toBe("Coming to global")
		expect(address()).toBe("?where=announced")
	})

	it("opens a link's Where on every list, old Coming to global links to umas included", async () => {
		const { unmount } = open("/app/cards?where=jp&rarity=3")
		await count("2 cards")
		expect(pressed("Where")).toBe("JP only")
		expect(address()).toBe("?rarity=3&where=jp")
		unmount()
		open("/app/umas?where=announced")
		await count("2 umas")
		expect(pressed("Where")).toBe("JP only")
	})

	it("lets an old ?skill= link through to the skill's page, a remembered Where or not", async () => {
		remember("shared:where", "jp")
		open("/app/skills?skill=200002")
		expect(await screen.findByText("The skill's own page")).toBeInTheDocument()
		expect(address()).toBe("")
	})
})
