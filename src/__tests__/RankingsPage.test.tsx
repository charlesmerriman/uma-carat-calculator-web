import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AuthContext, type AuthContextType } from "../services/AuthContext"
import { RankingsPage } from "../components/rankings/RankingsPage"
import { PullPlans } from "../components/rankings/PullPlans"
import type { RaceEvent } from "../types"
import type { GuideRankingsPayload, LimitedGuideRankings } from "../types/guideRankings"
import type { PullPlanRankingsPayload } from "../types/pullPlanRankings"
import type { PlayersRankingsPayload, PvpRankingsPayload, TeamTrialsRankingsPayload } from "../types/rankingsTabs"
import { resetRankingsPinForTests } from "../services/rankingsPinStore"

/**
 * The Rankings page (/app/rankings): who sees it, and the Guides tab
 * drawing utils/guideRankings.ts's counts with the sheet's tick boxes.
 * The counting rules themselves are guideRankings.test.ts.
 */

const CM21 = {
	id: 21, event_type: "champions_meeting", name: "Champions Meeting 21 Libra Cup", cm_number: 21,
	start_date: "2026-10-28T00:00:00Z", end_date: "2026-11-03T00:00:00Z",
} as unknown as RaceEvent

// Gentildonna's banner (88), with three umas on it: its Pull plans row draws the first two.
vi.mock("../services/CalculatorContext", () => ({
	useCalculatorData: () => ({
		championsMeetingData: [CM21], leagueOfHeroesData: [], supportBannerData: [], stepUpBannerData: [],
		umaBannerData: [{ id: 88, banner_timeline: { id: 5 }, umas: ["maruzensky", "gold-city", "tosen-jordan"].map((name, at) => ({ id: 41 + at, name, portrait: `${name}.png`, image: `${name}.png` })) }],
	}),
}))
// The reader's own saved teams: one for CM 21 with Maruzensky on Pace.
vi.mock("../services/PvpTeamsContext", () => ({
	usePvpTeams: () => ({
		status: "ready",
		ensureLoaded: () => {},
		teams: [{ key: "t1", id: 1, kind: "cm", event: 21, isFocus: true, updatedAt: 0, name: "", notes: [], members: [{ position: 0, uma: 41, style: "pace", cards: [] }] }],
	}),
}))
vi.mock("../hooks/useOshiIds", () => ({ useOshiIds: () => new Set<number>() }))
vi.mock("../hooks/usePvpCatalogue", () => ({
	usePvpCatalogue: () => ({
		status: "ready",
		umas: [],
		cards: [],
		// Maruzensky and Kitasan Black have their game colours; Fine Motion has none (the accent).
		catalogue: { umas: [], support_cards: [], character_colours: { "1004": ["#E44E3A", "#2C2F80"], "1068": ["#3B3B3B", "#D63A3A"] } },
		umasById: new Map([
			[41, { id: 41, name: "Maruzensky", portrait: null, image: null, character_id: 1004 }],
			[42, { id: 42, name: "Gold City", portrait: null, image: null, character_id: 1040 }],
		]),
		cardsById: new Map([
			[1, { id: 1, name: "Kitasan Black", card_type: "speed", image: null, character_id: 1068 }],
			[2, { id: 2, name: "Fine Motion", card_type: "wit", image: null, character_id: null }],
		]),
		skillsById: new Map([[7, { id: 7, name: "Groundwork", image: null, game_id: 200011 }]]),
	}),
}))

// A free reader's Guides answer (backend rankings_guides.py): the server's ten, never the rows.
const limitedRank = (card: number, decks: number) => ({
	card, decks, borrows: 0, alternatives: 0, share: decks / 40, events: ["cm-21"],
	by_event: [["cm-21", decks]], by_style: [["front", decks]], by_tier: [["standard", decks]], usage: [decks],
})
const LIMITED_GUIDES = {
	generated_at: "2026-10-27T20:00:00Z",
	limited: true,
	scenarios: [{ id: 12, name: "Trackblazer" }],
	guided: ["cm-21"],
	unset: [],
	menu_counts: { kinds: { cm: 1 }, scenarios: { "12": 1 }, tiers: { standard: 40 }, styles: { front: 40 } },
	counted_events: ["cm-21"],
	decks: 40,
	scenario_count: 1,
	too_narrow: false,
	lens_counts: { overall: 30, speed: 12, umas: 3 },
	cards: Array.from({ length: 10 }, (_, index) => limitedRank(index + 1, 20 - index)),
	lens_cards: Array.from({ length: 10 }, (_, index) => limitedRank(index + 1, 20 - index)),
	umas: [{ uma: 41, stars: 4, picks: 2, share: 0.5, events: ["cm-21"], by_event: [["cm-21", 4]], by_style: [["front", 4]], by_tier: [], usage: [4] }],
	previous: null,
} as unknown as LimitedGuideRankings

const PAYLOAD: GuideRankingsPayload = {
	generated_at: "2026-10-27T20:00:00Z",
	scenarios: [{ id: 12, name: "Trackblazer" }],
	guides: [{
		kind: "cm",
		event: 21,
		scenario: 12,
		cards: [
			{ card: 1, deck: 1, style: "front", tier: "standard", role: "main" },
			{ card: 1, deck: 2, style: "front", tier: "whale", role: "main" },
			{ card: 2, deck: 2, style: "front", tier: "whale", role: "borrow" },
		],
		umas: [{ uma: 41, style: "front", stars: 3 }],
	}],
}

const PULL_PLANS: PullPlanRankingsPayload = {
	generated_at: "2026-10-27T20:00:00Z",
	banners: [{
		type: "uma", unit: "pulls", id: 88, name: "Gentildonna", start_date: "2026-11-05T00:00:00Z",
		end_date: "2026-11-15T00:00:00Z", predicted: true, status: "upcoming",
		share: 0.36, average: 165, median: 150,
		spread: { edges: [0, 50, 100, 200, 300], shares: [0.09, 0.26, 0.48, 0.12, 0.05] },
		also: [{ type: "support", id: 90, name: "Kitasan Black", share: 0.36 }],
	}],
	demand: [{ month: "2026-11", share: 1 }],
}

const PVP: PvpRankingsPayload = {
	generated_at: "2026-10-27T20:00:00Z",
	built: {
		umas: [{ uma: 41, share: 0.75, styles: { pace: 0.75 } }], cards: [{ card: 1, share: 0.5, borrowed: 0.33 }],
		trios: [{ umas: [41, 41, 41], share: 0.5 }],
	},
	// 30 races: shown (over the floor of 20) but not ranked (under 100), 24 of them placed.
	runs: [{ uma: 41, style: "pace", rate: 0.4, marks: 1, ranked: false, avg_place: 3.1, top3: 0.58 }],
	beaten_by: [{ uma: 41, share: 0.14 }],
	previous: { generated_at: "2026-10-26T00:00:00Z", umas: [], cards: [1], runs: [] },
}

const PLAYERS: PlayersRankingsPayload = {
	generated_at: "2026-10-27T20:00:00Z",
	favourites: [{ uma: 41, people: 12 }],
	ranks: [{ label: "Team Trials", share: 0.5, rows: [{ name: "Class 6", share: 0.38 }] }],
	income: [{ key: "daily_carat", label: "Daily Carat Pack", share: 0.42, default_on: false }],
	budget: [{ name: "Class 6", carats: 24000, pulls: 150 }],
	selectors: [
		{ campaign: "1st Anniversary", label: "SSR Support Selector", buyers: 0.15, picked: 0.67, top: [{ card: 2, share: 0.45 }], status: "past", end_date: "2026-01-01T00:00:00Z" },
		{ campaign: "2nd Anniversary", label: "$10 Uma Selector", buyers: 0.06, picked: 0.42, top: [{ uma: 41, share: 0.8 }], status: "on_sale", end_date: "2026-11-03T12:00:00Z" },
	],
}

const GALLERY = {
	generated_at: "2026-10-27T20:00:00Z", posts: 2, decks: 6,
	umas: [{ uma: 41, share: 0.5, styles: { pace: 0.5 } }], cards: [],
}

// Who players run in Team Trials: Maruzensky in most lineups, Mile's lists open, Dirt four lineups short.
const trialsRace = (race: string, extra: object = {}) => ({ race, needs: 0, umas: [], aces: [], styles: { front: 0.44, pace: 0.31, late: 0.19, end: 0.06 }, spread: null, ...extra })
const TEAM_TRIALS = {
	generated_at: "2026-10-27T20:00:00Z",
	floor: 30,
	needs: 0,
	umas: [{ uma: 41, share: 0.63 }],
	by_race: [
		trialsRace("sprint"),
		trialsRace("mile", {
			umas: [{ uma: 41, share: 0.58 }], aces: [{ uma: 41, share: 0.38 }], spread: 0.52,
			// Across every player: no floor, so Dirt below has these too while it waits.
			scores: [{ uma: 41, average: 8412, marks: 2, ranked: true }],
			skills: [{ skill: 7, rate: 0.62, carried: 0.4 }],
			cards: [{ card: 1, share: 0.71 }],
			parents: [{ uma: 41, share: 0.33 }],
		}),
		trialsRace("medium"),
		trialsRace("long"),
		trialsRace("dirt", { needs: 4, styles: {}, scores: [{ uma: 41, average: 6100, marks: 1, ranked: false }] }),
	],
	skills: [{ skill: 7, rate: 0.55, carried: 0.35 }],
	cards: [{ card: 1, share: 0.66 }],
	parents: [{ uma: 41, share: 0.3 }],
	by_uma: [{ uma: 41, cards: [{ card: 1, share: 0.8 }], parents: [{ uma: 41, share: 0.5 }] }],
	previous: null,
} as TeamTrialsRankingsPayload

const BODIES: Array<[RegExp, unknown]> = [
	[/\/rankings\/team-trials$/, TEAM_TRIALS],
	[/\/rankings\/gallery\/cm\/21$/, GALLERY],
	// A free reader's filters ride in the query string.
	[/\/pull-plans(\?.*)?$/, PULL_PLANS],
	[/\/rankings\/pvp\/cm\/21$/, PVP],
	[/\/players$/, PLAYERS],
]

const fetchMock = vi.fn()

// Most cases here are the Guides tab's; the bare address opens Pull plans.
function renderPage(earlyAccess: boolean, { editor = false, url = "/app/rankings?view=guides" } = {}) {
	const value = {
		isLoggedIn: true, status: "ready", account: { early_access: earlyAccess, guide_editor: editor },
	} as unknown as AuthContextType
	return render(
		<AuthContext.Provider value={value}>
			<MemoryRouter initialEntries={[url]}>
				<RankingsPage />
			</MemoryRouter>
		</AuthContext.Provider>
	)
}

beforeEach(() => {
	fetchMock.mockReset()
	fetchMock.mockImplementation((url: string) =>
		Promise.resolve(new Response(JSON.stringify(BODIES.find(([pattern]) => pattern.test(url))?.[1] ?? PAYLOAD), { status: 200 }))
	)
	vi.stubGlobal("fetch", fetchMock)
})

afterEach(() => {
	vi.unstubAllGlobals()
	localStorage.clear()
	resetRankingsPinForTests()
})

describe("RankingsPage", () => {
	it("gives a free reader the server's count, never the rows, with the supporter link", async () => {
		fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify(LIMITED_GUIDES), { status: 200 })))
		renderPage(false)
		const overall = await screen.findByRole("region", { name: "Overall" })
		// Asked with the calendar's order and the opening filters: the next five
		// events from CM 21 (the last, every event being over), Beginner left out.
		expect(fetchMock.mock.calls[0][0]).toMatch(/\/rankings\/guides\?events=cm-21&tiers=standard%2Cwhale%2Chonorable%2Cother&window=5&from=cm-21$/)
		const rows = within(overall).getAllByRole("listitem")
		expect(rows).toHaveLength(10)
		expect(rows[0]).toHaveTextContent("Kitasan Black")
		expect(within(overall).getByRole("link", { name: "Become a supporter to see more" })).toBeInTheDocument()
		expect(within(overall).queryByRole("button", { name: /Show all/ })).not.toBeInTheDocument()
		// The opening filters are tokens, so the line reads on into them.
		expect(screen.getByText("Showing 1 guide and 40 decks for")).toBeInTheDocument()
	})

	it("sends a free reader's filters to the server, and says when they are too narrow", async () => {
		fetchMock.mockImplementation((url: string) =>
			Promise.resolve(new Response(JSON.stringify(/lens=umas/.test(url) ? { ...LIMITED_GUIDES, too_narrow: true, decks: 3, cards: [], lens_cards: [], umas: [] } : LIMITED_GUIDES), { status: 200 }))
		)
		renderPage(false)
		await screen.findByRole("region", { name: "Overall" })
		fireEvent.click(screen.getByRole("tab", { name: /^Umas/ }))
		await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toMatch(/lens=umas/))
		expect(await screen.findByText("These filters leave too few decks to rank.")).toBeInTheDocument()
	})

	it("ranks the guides' cards with counts and shares, the leader's bar full", async () => {
		renderPage(true)
		const overall = await screen.findByRole("region", { name: "Overall" })
		const rows = within(overall).getAllByRole("listitem")
		expect(rows[0]).toHaveTextContent("Kitasan Black")
		expect(within(rows[0]).getByText("2 decks")).toBeInTheDocument()
		expect(within(rows[0]).getByText("100%")).toBeInTheDocument()
		expect(rows[1]).toHaveTextContent("Fine Motion")
		expect(rows[1]).toHaveTextContent("1 borrowed")
		expect(fetchMock.mock.calls[0][0]).toMatch(/\/rankings\/guides$/)
		expect((await screen.findByText(/^Updated /)).tagName).toBe("TIME")
	})

	it("opens on first place as the hero, on her colours, with what is counted and no description", async () => {
		renderPage(true)
		await screen.findByRole("region", { name: "Overall" })
		const hero = screen.getByRole("region", { name: "What the Guides Recommend" })
		expect(within(hero).getByRole("heading", { level: 2, name: "Kitasan Black" })).toBeInTheDocument()
		expect(hero).toHaveTextContent("#1 overall")
		expect(hero).toHaveTextContent("In 2 decks, 100% of those counted")
		expect(within(hero).getByText("Guides counted")).toBeInTheDocument()
		// Her two colours paint the field (a fill, never ink).
		expect(hero.getAttribute("style")).toContain("--c1: #3B3B3B")
		// The owner, 2026-11-25: no line explaining the page.
		expect(hero).not.toHaveTextContent(/published guides|source sheet/)
		// Second place sits under the hero; first isn't drawn twice there.
		const podium = screen.getByRole("list", { name: "Second and third, Overall" })
		expect(within(podium).getAllByRole("listitem")).toHaveLength(1)
		expect(within(podium).getByText("Fine Motion")).toBeInTheDocument()
		expect(within(podium).getByLabelText("Place 2")).toBeInTheDocument()
	})

	it("draws each row's movement since the week's start, counted under the same filters", async () => {
		// At the week's start Fine Motion (2) led Kitasan Black (1).
		const previousGuides = [{
			...PAYLOAD.guides[0],
			cards: [
				{ card: 2, deck: 1, style: "front" as const, tier: "standard" as const, role: "main" as const },
				{ card: 2, deck: 2, style: "front" as const, tier: "whale" as const, role: "main" as const },
				{ card: 1, deck: 1, style: "front" as const, tier: "standard" as const, role: "main" as const },
			],
		}]
		fetchMock.mockImplementation(() =>
			Promise.resolve(new Response(JSON.stringify({ ...PAYLOAD, previous: { generated_at: "2026-10-26T00:00:00Z", guides: previousGuides } }), { status: 200 }))
		)
		renderPage(true)
		const rows = within(await screen.findByRole("region", { name: "Overall" })).getAllByRole("listitem")
		expect(rows[0]).toHaveTextContent("Kitasan Black▲up 1")
		expect(rows[1]).toHaveTextContent("Fine Motion▼down 1")
	})

	it("switches the one list with the lens, and remembers the lens", async () => {
		renderPage(true)
		await screen.findByRole("region", { name: "Overall" })
		fireEvent.click(screen.getByRole("tab", { name: /^Umas/ }))
		// findBy, not getBy. The list mounts when the payload lands, outside act(),
		// and its subscription to the lens store is an effect React runs on a later
		// task (setImmediate), racing findBy's setTimeout(0). When the click wins,
		// the store has no listener yet; the choice still lands, because the
		// subscribe re-checks the snapshot, but one task late. Failed this way once
		// on CI (2026-10-28); a slowed setImmediate reproduces it every time.
		const umas = await screen.findByRole("region", { name: "Umas" })
		expect(within(umas).getByText("Maruzensky")).toBeInTheDocument()
		expect(within(umas).getByText("3 stars")).toBeInTheDocument()
		expect(JSON.parse(localStorage.getItem("rankings-choices") ?? "{}")).toEqual({ guides: { lens: "umas" } })
	})

	it("counts an uma's stars on her row, her breakdown, the hero, the search and her movement", async () => {
		// Two umas: Maruzensky's one pick has 3 stars. Last week she had 1, behind Gold City's 2.
		const front = (uma: number, stars: number) => ({ uma, style: "front" as const, stars })
		const week = (...umas: Array<ReturnType<typeof front>>) => [{ ...PAYLOAD.guides[0], umas }]
		fetchMock.mockImplementation(() =>
			Promise.resolve(
				new Response(
					JSON.stringify({ ...PAYLOAD, guides: week(front(42, 2), front(41, 3)), previous: { generated_at: "2026-10-26T00:00:00Z", guides: week(front(42, 2), front(41, 1)) } }),
					{ status: 200 }
				)
			)
		)
		renderPage(true)
		await screen.findByRole("region", { name: "Overall" })
		fireEvent.click(screen.getByRole("tab", { name: /^Umas/ }))
		const umas = await screen.findByRole("region", { name: "Umas" })
		const first = within(umas).getAllByRole("listitem")[0]
		expect(first).toHaveTextContent("Maruzensky▲up 1")
		expect(first).toHaveTextContent("3 stars60%")
		expect(screen.getByRole("region", { name: "What the Guides Recommend" })).toHaveTextContent("3 stars, 60% of those counted")
		fireEvent.click(within(first).getByRole("button", { expanded: false }))
		expect(within(first).getByRole("link", { name: "CM 21 3★" })).toBeInTheDocument()
		expect(within(first).getByText(/^Front/)).toHaveTextContent("Front 3★")
		fireEvent.change(screen.getByRole("searchbox", { name: "Find a card or uma" }), { target: { value: "maru" } })
		expect(within(screen.getByRole("region", { name: "Search" })).getByText("#1 of the umas · 3 stars · 60%")).toBeInTheDocument()
	})

	it("opens without Beginner decks on the next five events, and Reset ticks every box", async () => {
		// The team, board, 2026-11-30. Fine Motion's own deck is a Beginner one.
		const beginner = { card: 2, deck: 3, style: "front" as const, tier: "beginner" as const, role: "main" as const }
		fetchMock.mockImplementation(() =>
			Promise.resolve(new Response(JSON.stringify({ ...PAYLOAD, guides: [{ ...PAYLOAD.guides[0], cards: [...PAYLOAD.guides[0].cards, beginner] }] }), { status: 200 }))
		)
		renderPage(true)
		const overall = await screen.findByRole("region", { name: "Overall" })
		const fine = within(overall).getAllByRole("listitem")[1]
		expect(fine).toHaveTextContent("Fine Motion")
		expect(within(fine).getByText("1 deck")).toBeInTheDocument()
		expect(screen.getByRole("button", { name: /^Include/ })).toHaveTextContent("Include 6 of 7")
		expect(screen.getByRole("button", { name: /^Events/ })).toHaveTextContent("Next 5")
		fireEvent.click(screen.getByRole("button", { name: "Reset" }))
		expect(within(overall).getAllByRole("listitem")[1]).toHaveTextContent("Fine Motion")
		expect(within(within(overall).getAllByRole("listitem")[1]).getByText("2 decks")).toBeInTheDocument()
		expect(screen.getByRole("button", { name: /^Events/ })).toHaveTextContent("All guides")
	})

	it("recounts when a tick box goes off, says so in a token, and resets", async () => {
		renderPage(true)
		const overall = await screen.findByRole("region", { name: "Overall" })
		fireEvent.click(screen.getByRole("button", { name: /^Include/ }))
		fireEvent.click(screen.getByRole("checkbox", { name: /Whale/ }))
		const rows = within(overall).getAllByRole("listitem")
		expect(rows).toHaveLength(1)
		expect(within(rows[0]).getByText("1 deck")).toBeInTheDocument()
		// Beginner opens off (openingFilters), so Whale is the second box off.
		expect(screen.getByRole("button", { name: /^Include/ })).toHaveTextContent("Include 5 of 7")
		expect(screen.getByText(/Showing 1 guide and 1 deck for/)).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Reset" }))
		expect(within(overall).getAllByRole("listitem")).toHaveLength(2)
		expect(screen.queryByRole("button", { name: "Reset" })).not.toBeInTheDocument()
	})

	it("puts the filters in a sheet on a phone, the same filters as the pills", async () => {
		renderPage(true)
		const overall = await screen.findByRole("region", { name: "Overall" })
		// Two filters differ from every box at opening: Next 5, and Beginner off.
		fireEvent.click(screen.getByRole("button", { name: "Filters · 2" }))
		const sheet = screen.getByRole("dialog", { name: "Filters", hidden: true })
		fireEvent.click(within(sheet).getByRole("button", { name: "Whale", pressed: true, hidden: true }))
		expect(within(overall).getAllByRole("listitem")).toHaveLength(1)
		// The pill says so too, and the button counts the changed filters.
		expect(screen.getByRole("button", { name: /^Include/ })).toHaveTextContent("Include 5 of 7")
		expect(screen.getByRole("button", { name: "Filters · 2" })).toBeInTheDocument()
		fireEvent.click(within(sheet).getByRole("button", { name: "Show 1 deck", hidden: true }))
		expect(screen.queryByRole("dialog", { hidden: true })).not.toBeInTheDocument()
	})

	it("finds one card's place with the search", async () => {
		renderPage(true)
		fireEvent.change(await screen.findByRole("searchbox", { name: "Find a card or uma" }), { target: { value: "fine" } })
		expect(within(screen.getByRole("region", { name: "Search" })).getByText("#2 overall · 1 deck · 50%")).toBeInTheDocument()
	})

	it("opens Pull plans to a reader who isn't a guide editor (the Raptive gate is gone)", () => {
		renderPage(true, { url: "/app/rankings?view=pull-plans" })
		expect(screen.getByRole("tab", { name: "Pull Plans", selected: true })).toBeInTheDocument()
	})

	it("opens the bare address on Pull plans, the first tab, with Guides last", () => {
		renderPage(true, { editor: true, url: "/app/rankings" })
		expect(screen.getAllByRole("tab").map((tab) => tab.textContent?.replace(/\d+|CM.*$/g, "").trim())).toEqual(["Pull Plans", "PvP", "Team Trials", "Players", "Guides"])
		expect(screen.getByRole("tab", { name: "Pull Plans", selected: true })).toBeInTheDocument()
	})

	it("draws a limited answer as the server cut it: the band from `band`, the link in place of Show all", async () => {
		// Twenty banners, the server's first twenty; the band's figures come from every banner.
		const banners = Array.from({ length: 20 }, (_, i) => ({ ...PULL_PLANS.banners[0], id: 200 + i, name: `Banner ${i}`, share: 0.1 }))
		const limited: PullPlanRankingsPayload = {
			...PULL_PLANS, limited: true, banners,
			band: { ahead: 48, most_planned: { ...PULL_PLANS.banners[0], share: 0.6 }, leader: 0.2 },
			previous: { generated_at: "2026-10-26T00:00:00Z", banners: [null, "uma-201"] },
		}
		fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify(limited), { status: 200 })))
		renderPage(true, { url: "/app/rankings?view=pull-plans" })
		const list = await screen.findByRole("region", { name: "Banners players plan" })
		expect(within(list).getAllByRole("listitem")).toHaveLength(20)
		expect(within(list).getByRole("link", { name: "Become a supporter to see more" })).toBeInTheDocument()
		expect(within(list).queryByRole("button", { name: /Show all/ })).not.toBeInTheDocument()
		expect(screen.getByText("48")).toBeInTheDocument()
		expect(screen.getByText("60%")).toBeInTheDocument()
	})

	it("sends a free reader's Pull plans filters to the server", async () => {
		const value = { isLoggedIn: false, status: "ready", account: null } as unknown as AuthContextType
		render(
			<AuthContext.Provider value={value}>
				<MemoryRouter>
					<PullPlans />
				</MemoryRouter>
			</AuthContext.Provider>
		)
		await screen.findByRole("region", { name: "Banners players plan" })
		expect(fetchMock.mock.calls[0][0]).toMatch(/\/rankings\/pull-plans\?sort=date$/)
		fireEvent.click(screen.getByRole("button", { name: "show" }))
		// The list stays until the answer is here, and doesn't make way for a loader.
		expect(screen.getByRole("region", { name: "Banners players plan" })).toBeInTheDocument()
		await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toMatch(/\?sort=date&ended=1$/))
	})

	it("draws the planned banners with their share of everyone planning, a typical figure and no counts", async () => {
		renderPage(true, { editor: true, url: "/app/rankings?view=pull-plans" })
		const list = await screen.findByRole("region", { name: "Banners players plan" })
		const row = within(list).getByText("Gentildonna").closest("li")!
		// Shares only: never how many plan it, or how many pulls in all (owner, 2026-10-28).
		expect(row).toHaveTextContent("36%of planners")
		expect(row).toHaveTextContent("typical · avg 165")
		expect(row).toHaveTextContent("Predicted")
		// The banner's faces, in the site's frame: two of the three, or they'd run over its name.
		expect([...row.querySelectorAll(".uma-frame img")].map((img) => img.getAttribute("src"))).toEqual(["maruzensky.png", "gold-city.png"])
		// The hero is the banner most planners plan, its share in its own line.
		const hero = screen.getByRole("region", { name: "What Players Plan to Pull On" })
		expect(hero).not.toHaveTextContent("16,000")
		expect(within(hero).getByRole("heading", { level: 2, name: "Gentildonna" })).toBeInTheDocument()
		expect(hero).toHaveTextContent("36% of planners have it in their plan")
		expect(within(hero).getByText("Banners ahead")).toBeInTheDocument()
		expect(hero).not.toHaveTextContent(/staff left out|middle planner/)
		expect(screen.getByRole("region", { name: "When the Pulls Fall Due" })).toBeInTheDocument()
	})

	it("opens a planned banner to its pull spread and what its planners also plan", async () => {
		renderPage(true, { editor: true, url: "/app/rankings?view=pull-plans" })
		const list = await screen.findByRole("region", { name: "Banners players plan" })
		fireEvent.click(within(list).getByRole("button", { expanded: false }))
		const spread = within(list).getByRole("list", { name: "Planners by pulls planned" })
		expect(within(spread).getByText("100 to 199")).toBeInTheDocument()
		expect(within(spread).getByText("48%")).toBeInTheDocument()
		// Kitasan Black isn't in the calculator's banners here, so its chip is plain text.
		expect(within(list).getByText("Kitasan Black · 36%")).toBeInTheDocument()
	})

	it("remembers the Pull plans order on the device", async () => {
		renderPage(true, { editor: true, url: "/app/rankings?view=pull-plans" })
		await screen.findByRole("region", { name: "Banners players plan" })
		fireEvent.click(screen.getByRole("tab", { name: "By planners" }))
		expect(JSON.parse(localStorage.getItem("rankings-choices") ?? "{}")).toEqual({ "pull-plans": { sort: "planners" } })
	})

	it("shows what players build, what wins and where your team sits on the PvP tab", async () => {
		renderPage(true, { url: "/app/rankings?view=pvp&event=cm-21" })
		const umas = await screen.findByRole("region", { name: "Umas Players Build" })
		expect(within(umas).queryByText("3 teams")).not.toBeInTheDocument()
		// Maruzensky wasn't in the week's start: new.
		expect(within(umas).getByText("new")).toBeInTheDocument()
		expect(within(umas).getByText("75%")).toBeInTheDocument()
		const cards = screen.getByRole("region", { name: "Cards in Their Decks" })
		expect(within(cards).getByText("50%")).toBeInTheDocument()
		expect(within(cards).getByText("33% borrowed")).toBeInTheDocument()
		// Unranked (the server's flag), so no place.
		const wins = screen.getByRole("region", { name: "What Wins" })
		expect(within(wins).getByText("40%")).toBeInTheDocument()
		expect(within(wins).queryByLabelText("Place 1")).not.toBeInTheDocument()
		expect(within(wins).getByText(/avg place 3\.1, top 3 in 58%/)).toBeInTheDocument()
		// What beats players: a share of the named losses, never a count.
		const beats = screen.getByRole("region", { name: "What Beats Players" })
		expect(within(beats).getByText("14%")).toBeInTheDocument()
		// The hero: the uma built most, and beside her the uma players lose to most.
		const hero = screen.getByRole("region", { name: "Libra Cup: What Players Build, and What Wins" })
		expect(within(hero).getByRole("heading", { level: 2, name: "Maruzensky" })).toBeInTheDocument()
		expect(hero).toHaveTextContent("On 75% of the teams saved for this event")
		expect(within(hero).getByText("Beats players most").parentElement).toHaveTextContent("14%Maruzensky")
		expect(hero).not.toHaveTextContent(/Every team of three/)
		expect(within(screen.getByRole("region", { name: "Your Team" })).getByText("#1")).toBeInTheDocument()
		expect(within(screen.getByRole("region", { name: "Trios Players Build Most" })).getByText("50% of teams")).toBeInTheDocument()
		// The opened row reads the gallery and CM Runs beside the build count.
		fireEvent.click(within(umas).getByRole("button", { expanded: false }))
		expect((await within(umas).findByText("Posted to the Gallery")).parentElement).toHaveTextContent("In 50% of the 2 posted teams")
		expect(within(umas).getByText("In CM Runs").parentElement).toHaveTextContent("Pace wins 40%")
	})

	it("shows the Team Trials tab to a free reader too, cut the way the server cut it", async () => {
		// The planner is open to everyone, so its tab is too (pvpSwitchParts' one switch).
		fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ ...TEAM_TRIALS, limited: true }), { status: 200 })))
		renderPage(false, { url: "/app/rankings?view=team-trials" })
		expect(screen.getAllByRole("tab").map((tab) => tab.textContent?.replace(/\d+|CM.*$/g, "").trim())).toEqual(["Pull Plans", "PvP", "Team Trials", "Players", "Guides"])
		expect(await screen.findByRole("tabpanel", { name: "Team Trials" })).toBeInTheDocument()
		// The limited answer draws like any other; where a list reaches its cut, the kit
		// swaps Show all for the supporter link (rankingsKit.test.tsx).
		expect(await screen.findByRole("region", { name: "Who Players Run in Team Trials" })).toHaveTextContent("In 63% of saved lineups")
		expect(within(screen.getByRole("region", { name: "Most Run" })).queryByRole("button", { name: /Show all/ })).not.toBeInTheDocument()
	})

	it("shows who players run in Team Trials, as shares", async () => {
		renderPage(true, { url: "/app/rankings?view=team-trials" })
		const hero = await screen.findByRole("region", { name: "Who Players Run in Team Trials" })
		expect(within(hero).getByRole("heading", { level: 2, name: "Maruzensky" })).toBeInTheDocument()
		expect(hero).toHaveTextContent("In 63% of saved lineups")
		// Where she runs most, and how often she is that race's Ace.
		expect(hero).toHaveTextContent("Runs her in Mile")
		expect(hero).toHaveTextContent("Their Mile Ace")
		expect(within(screen.getByRole("region", { name: "Most Run" })).getByText("63%")).toBeInTheDocument()

		const strategies = screen.getByRole("region", { name: "Strategies in Each Race" })
		for (const share of ["Front 44%", "Pace 31%", "Late 19%", "End 6%"]) expect(within(strategies).getAllByText(share)).toHaveLength(4)
		// Dirt is four lineups short of the floor: its count to go, and no shares.
		expect(within(strategies).getByText("Opens at 30 lineups with a Dirt runner. 4 to go.")).toBeInTheDocument()
		expect(within(screen.getByRole("region", { name: "The Ace of Each Race" })).getByText("38%")).toBeInTheDocument()

		// One race: its own lists, and how many full teams spread three strategies.
		fireEvent.click(screen.getByRole("tab", { name: "Mile" }))
		const mile = screen.getByRole("region", { name: "Who Players Run in Mile" })
		expect(mile).toHaveTextContent("In 58% of lineups with a Mile runner")
		expect(mile).toHaveTextContent("As the Ace")
		expect(within(screen.getByRole("region", { name: "Most Run in Mile" })).getByText("Maruzensky")).toBeInTheDocument()
		expect(screen.getByText("52% of full Mile teams run three different strategies.")).toBeInTheDocument()
		expect(within(screen.getByRole("region", { name: "Mile Aces" })).getByText("38%")).toBeInTheDocument()

		fireEvent.click(screen.getByRole("tab", { name: "Dirt" }))
		expect(screen.getByText("Opens at 30 lineups with a Dirt runner. 4 to go.")).toBeInTheDocument()
		expect(screen.queryByRole("region", { name: "Most Run in Dirt" })).not.toBeInTheDocument()
	})

	it("shows Team Trials across every player, with no floor", async () => {
		renderPage(true, { url: "/app/rankings?view=team-trials" })
		// Every race's best average, on its race.
		const best = await screen.findByRole("region", { name: "Best Average Score" })
		expect(best).toHaveTextContent("Maruzensky")
		expect(best).toHaveTextContent("Mile")
		expect(best).toHaveTextContent("8,412")
		const skills = screen.getByRole("region", { name: "How Often Skills Fire" })
		expect(skills).toHaveTextContent("Groundwork")
		expect(skills).toHaveTextContent("Carried by 35%")
		expect(within(skills).getByText("55%")).toBeInTheDocument()
		expect(within(screen.getByRole("region", { name: "Support Cards" })).getByText("66%")).toBeInTheDocument()
		expect(within(screen.getByRole("region", { name: "Parents" })).getByText("30%")).toBeInTheDocument()

		// One race: her average with how much to trust it, and her row opens on her deck and parents.
		fireEvent.click(screen.getByRole("tab", { name: "Mile" }))
		const mile = screen.getByRole("region", { name: "Best Average Score" })
		expect(within(mile).getByRole("img", { name: "Trust 2 of 3" })).toBeInTheDocument()
		fireEvent.click(within(mile).getByRole("button", { name: /Maruzensky/ }))
		expect(within(mile).getByText("Deck")).toBeInTheDocument()
		expect(within(mile).getByText("80%")).toBeInTheDocument()
		expect(within(screen.getByRole("region", { name: "How Often Skills Fire" })).getByText("62%")).toBeInTheDocument()

		// Dirt's lineup lists wait for their thirty; its average doesn't, unplaced under ten runs.
		fireEvent.click(screen.getByRole("tab", { name: "Dirt" }))
		const dirt = screen.getByRole("region", { name: "Best Average Score" })
		expect(dirt).toHaveTextContent("6,100")
		expect(within(dirt).queryByLabelText("Place 1")).not.toBeInTheDocument()
		expect(within(screen.getByRole("region", { name: "How Often Skills Fire" })).getByText("No matches yet.")).toBeInTheDocument()
	})

	it("counts down to the floor while too few Team Trials lineups are saved", async () => {
		fetchMock.mockImplementation(() =>
			Promise.resolve(new Response(JSON.stringify({ ...TEAM_TRIALS, needs: 12, umas: [], by_race: TEAM_TRIALS.by_race.map((race) => ({ ...race, needs: 12, umas: [], aces: [], styles: {} })) }), { status: 200 }))
		)
		renderPage(true, { url: "/app/rankings?view=team-trials" })
		expect(await screen.findByText("Opens at 30 saved lineups. 12 to go.")).toBeInTheDocument()
		expect(screen.queryByRole("region", { name: "Most Run" })).not.toBeInTheDocument()
	})

	it("shows the players' ranks, favourites, income options and selectors", async () => {
		renderPage(true, { url: "/app/rankings?view=players" })
		const favourites = await screen.findByRole("region", { name: "Favorite Umas" })
		expect(within(favourites).getByText("12")).toBeInTheDocument()
		const hero = screen.getByRole("region", { name: "Who Plays Here" })
		expect(hero).not.toHaveTextContent("200")
		expect(within(hero).getByRole("heading", { level: 2, name: "Maruzensky" })).toBeInTheDocument()
		expect(hero).toHaveTextContent("Picked as a favorite by 12 players")
		// No privacy aside nobody asked for (the owner, 2026-11-25).
		expect(hero).not.toHaveTextContent(/staff left out|never a name/)
		expect(within(screen.getByRole("region", { name: "Ranks" })).getByRole("img", { name: "Team Trials: Class 6 38%" })).toBeInTheDocument()
		expect(within(screen.getByRole("region", { name: "Income Options" })).getByText("42%")).toBeInTheDocument()
		// The one on sale leads, with when it ends; the past one waits behind "Show earlier".
		const selectors = within(screen.getByRole("region", { name: "Selector on Sale" }))
		expect(selectors.getByText("2nd Anniversary · ends 2026/11/3")).toBeInTheDocument()
		expect(selectors.getByText("$10 Uma Selector")).toBeInTheDocument()
		expect(selectors.getByText("80% of picks")).toBeInTheDocument()
		expect(selectors.getByText(/6% of players plan to buy it/)).toBeInTheDocument()
		fireEvent.click(selectors.getByRole("button", { name: "Past campaigns (1)" }))
		expect(selectors.getByText("45% of picks")).toBeInTheDocument()
		expect(within(screen.getByRole("region", { name: "Income Options" })).getByText("starts off")).toBeInTheDocument()
		expect(within(screen.getByRole("region", { name: "Typical Budget by Class" })).getByText("24,000")).toBeInTheDocument()
	})

	it("puts the next campaign's selectors in front when none is on sale, never a past one", async () => {
		const next = (label: string, end: string) => ({ campaign: "3rd Anniversary", label, buyers: 0.1, picked: 0.5, top: [{ uma: 41, share: 1 }], status: "upcoming" as const, end_date: end })
		const players: PlayersRankingsPayload = {
			...PLAYERS,
			selectors: [
				PLAYERS.selectors[0],
				{ ...next("Far Selector", "2028-01-01T00:00:00Z"), campaign: "4th Anniversary" },
				next("$21 Uma Selector", "2027-09-11T00:00:00Z"),
				next("$21 SSR Selector", "2027-09-11T00:00:00Z"),
			],
		}
		fetchMock.mockImplementation((url: string) =>
			Promise.resolve(new Response(JSON.stringify(/\/players$/.test(url) ? players : PAYLOAD), { status: 200 }))
		)
		renderPage(true, { url: "/app/rankings?view=players" })
		const selectors = within(await screen.findByRole("region", { name: "Next Campaign Selectors" }))
		// Both of the next campaign's selectors, side by side; the later and past ones wait.
		expect(selectors.getByText("$21 Uma Selector")).toBeInTheDocument()
		expect(selectors.getByText("$21 SSR Selector")).toBeInTheDocument()
		expect(selectors.queryByText("SSR Support Selector")).not.toBeInTheDocument()
		expect(selectors.queryByText(/Far Selector/)).not.toBeInTheDocument()
		fireEvent.click(selectors.getByRole("button", { name: "Later campaigns (1)" }))
		expect(selectors.getByText(/Far Selector/)).toBeInTheDocument()
		expect(selectors.getByRole("button", { name: "Past campaigns (1)" })).toBeInTheDocument()
	})

	it("pins the tab on screen to the side, and unpins it", () => {
		renderPage(true, { url: "/app/rankings?view=players" })
		fireEvent.click(screen.getByRole("button", { name: "Pin to the side" }))
		expect(localStorage.getItem("rankings-pin")).toBe("players")
		fireEvent.click(screen.getByRole("button", { name: "Unpin", pressed: true }))
		expect(localStorage.getItem("rankings-pin")).toBeNull()
	})
})
