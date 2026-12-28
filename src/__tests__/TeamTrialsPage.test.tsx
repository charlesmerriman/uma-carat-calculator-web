import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom"
import { toast } from "sonner"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestQueryProvider } from "../test/TestQueryProvider"
import { instantFrames, scrollHeaderTo } from "../test/screenScroll"
import { ALL_A, RULES, makeUma, makeVeteran } from "./fixtures/teamTrialsFixture"
import type { StoredMatch, TrialsLineupsPayload, TrialsPlannedRunner, TrialsPlannedRunnerInput, TrialsRaces, TrialsWeek, TrialsWeekInput } from "../types/teamTrials"
import type { TrainedUma, VeteranSparks } from "../types/trainedUma"
import { readGuestTrialsLineups, writeGuestTrialsLineups } from "../services/guestTeamTrialsStore"
import { emptyRaces, newSlot } from "../utils/teamTrialsLineup"
import { newPlan, planSlot } from "../utils/teamTrialsPlans"
import { resetPickerTabForTests } from "../services/trialsPickerStore"
import { resetPinsForTests } from "../services/trialsPinStore"
import { resetVeteranFiltersForTests } from "../hooks/useVeteranFilters"
import { resetVeteranBatchForTests } from "../services/veteranBatch"
import { resetLineageSparksForTests } from "../services/lineageSparksStore"

/**
 * The Team Trials page as a player meets it: who gets in, the board drawn
 * from a saved lineup, and the picker's states the plan names for a hand
 * entry and an empty Collection (notes/team-trials-plan.md). The sums and
 * the lineup's edits have their own unit tests (teamTrialsRating.test.ts,
 * teamTrialsLineup.test.ts); the routes are the API's tests.
 */

// The toasts are read for their Undo; nothing here draws a Toaster.
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }) }))

const UMAS = [
	makeUma(1, { name: "Oguri Cap", game_id: 100101 }),
	makeUma(2, { name: "Gold Ship", apt: { ...ALL_A, end: 8 }, game_id: 100701 }),
	makeUma(3, { name: "Smart Falcon", apt: { ...ALL_A, turf: 3 }, game_id: 104601 }),
	// Not on Global and on no banner, so the picker's default "Show" hides her unless a test dates her.
	// First by name, with Turf G: one letter at a time puts her first on Sprint and last on Turf.
	makeUma(4, { name: "Agnes Tachyon", apt: { ...ALL_A, turf: 1 }, on_global: false }),
]
/** Two support cards, by the game's ids a veteran's deck names them by. */
const CARDS = [
	{ id: 901, game_id: 30028, name: "Kitasan Black", title: "Fire at My Heels", image: "/k.png", image_borderless: null, card_type: "speed", rarity: 3, skills: [] },
	{ id: 902, game_id: 30034, name: "Super Creek", title: "Piece of Mind", image: "/c.png", image_borderless: null, card_type: "stamina", rarity: 3, skills: [] },
]

const session = vi.hoisted(() => ({ earlyAccess: true, signedIn: true }))
vi.mock("../services/AuthContext", async () => ({
	...(await vi.importActual<typeof import("../services/AuthContext")>("../services/AuthContext")),
	useAccount: () => ({
		isLoggedIn: session.signedIn,
		status: session.signedIn ? "ready" : "anonymous",
		account: session.signedIn ? { early_access: session.earlyAccess, display_name: "", avatar_url: null } : null,
	}),
}))
/** The catalogue's skills: a gold, a white and a unique, enough for a slot's "on offer" lines. */
const SKILLS = [
	{ id: 501, name: "Gold Skill", description: "", image: null, rarity: 2, tier: 2, group_id: 1, cost: 180 },
	{ id: 502, name: "White Skill", description: "", image: null, rarity: 1, tier: 1, group_id: 2, cost: 90 },
	{ id: 503, name: "Her Unique", description: "", image: null, rarity: 5, tier: null, group_id: 3, cost: null },
]
vi.mock("../hooks/usePvpCatalogue", () => ({
	usePvpCatalogue: () => ({
		status: "ready",
		catalogue: { umas: UMAS, support_cards: CARDS, skills: SKILLS },
		umasById: new Map(UMAS.map((each) => [each.id, each])),
		cardsById: new Map(CARDS.map((each) => [each.id, each])),
		skillsById: new Map(SKILLS.map((each) => [each.id, each])),
	}),
}))
const account = vi.hoisted(() => ({ className: "Class 6" as string | null }))
/** Global uma banners, which date the picker's "Show" filter (utils/globalAvailability.ts). None by default: every uma reads as out. */
const calendar = vi.hoisted(() => ({ umaBanners: [] as Array<{ banner_timeline: { start_date: string }; umas: Array<{ id: number }> }> }))
vi.mock("../services/CalculatorContext", () => ({
	useCalculatorDataSafe: () => null,
	useCalculatorData: () => ({
		userStatsData: { team_trials_rank: account.className ? 7 : null },
		teamTrialsRankData: account.className ? [{ id: 7, name: account.className, income_amount: 0 }] : [],
		umaBannerData: calendar.umaBanners,
	}),
}))

const { TeamTrialsPage } = await import("../components/team-trials/TeamTrialsPage")
const { PvpTabs } = await import("../components/pvp/PvpTabs")

const fetchMock = vi.fn()
let veterans: TrainedUma[] = []
let saved: TrialsLineupsPayload = { current: null, goal: null }
/** Every PUT's body, by lineup kind. */
let puts: Array<{ kind: string; races: TrialsRaces }> = []
/** The weekly log the server holds, and every request that changed it. */
let weeks: TrialsWeek[] = []
let weekCalls: Array<{ method: string; week: string; row?: TrialsWeekInput }> = []
const THIS_WEEK = "2026-12-14"
/** Every plan PUT's body, by key. */
let planPuts: Array<{ key: string; body: TrialsPlannedRunnerInput }> = []
/** Every write the page sent, in order: "plan <key>", "lineup <kind>", "delete <key>". */
let writes: string[] = []
/** While set, plan PUTs are held until it resolves (the saver's order under a slow plan save). */
let planGate: Promise<void> | null = null
/** While set, every plan PUT is turned down with this sentence (a 400), as the server's rules do. */
let planRefusal: string | null = null
/** Off: the API is older than notes, so a plan PUT answers without `note` (and ignores one sent). */
let apiKeepsNotes = true
/** GET /team-trials/sparks: a few of the game's sparks, each at its three star levels (the id ends in the stars). */
const SPARKS = (
	[[1, "stat", "Speed"], [2, "stat", "Stamina"], [32, "aptitude", "Mile"], [11, "aptitude", "Turf"], [104601, "unique", "Victory Cheer!"], [20036, "skill", "Straightaway Adept"]] as const
).flatMap(([family, kind, name]) => [1, 2, 3].map((stars) => ({ id: family * 100 + stars, kind, stars, name })))

/**
 * GET /team-trials/affinity, made up around the test umas (character 1000 + id): Gold Ship (1002)
 * planned from Oguri Cap (1001) and Smart Falcon (1003), whose veterans' parents are characters
 * 1004 and 1005, and 1004 and 1006. One G1 (saddle 10).
 */
const AFFINITY = {
	relations: [{ type: 1, point: 8, members: [1001, 1002, 1003, 1004] }, { type: 2, point: 1, members: [1002, 1005, 1006] }],
	ranks: [{ rank: 1, min: 0, max: 50 }, { rank: 2, min: 51, max: 150 }, { rank: 3, min: 151, max: 9999 }],
	saddles: [{ id: 10, group: 37, type: 3, grade: 100 }],
}

/** While set, GET /team-trials/sparks fails (a 500). */
let sparksDown = false

/**
 * A veteran's game data, by her id, as GET /trained-umas/<id> serves it (not listed: a 404; null: an import with none).
 * GET /trained-umas/details serves the same records for several ids at once, and leaves a not-listed one out.
 */
let gameData: Record<number, Record<string, unknown> | null> = {}
/** Every request for a veteran's full record, as "path?query": her own route's and the batch's. */
let recordRequests: string[] = []
/** What GET /trained-umas/sparks answers: who holds which sparks. */
let sparksHeld: VeteranSparks = { sparks: {}, veterans: {} }
/** Every PATCH /trained-umas/<id>: which veteran, and what it changed. */
/** The account's stored matches, newest first. */
let stored: StoredMatch[] = []
let veteranPatches: Array<{ id: number; body: Record<string, unknown> }> = []

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))
/** One veteran's full record, the same from her own route and from the batch. */
const recordOf = (id: number) => ({
	...veterans.find((each) => each.id === id),
	game_data: gameData[id],
	sparks: { "103": { name: "Speed", kind: "stat", stars: 3 }, "1102": { name: "Turf", kind: "aptitude", stars: 2 }, "2003601": { name: "Straightaway Adept", kind: "skill", stars: 1 }, "1000101": { name: "February S.", kind: "race", stars: 1 }, "1000202": { name: "Oka Sho", kind: "race", stars: 2 } },
})

beforeEach(() => {
	session.earlyAccess = true
	session.signedIn = true
	account.className = "Class 6"
	calendar.umaBanners = []
	veterans = []
	sparksHeld = { sparks: {}, veterans: {} }
	stored = []
	saved = { current: null, goal: null }
	puts = []
	weeks = []
	weekCalls = []
	gameData = {}
	// Each test reads only its own requests (asked(), below).
	fetchMock.mockClear()
	planPuts = []
	writes = []
	planGate = null
	planRefusal = null
	apiKeepsNotes = true
	sparksDown = false
	recordRequests = []
	veteranPatches = []
	fetchMock.mockImplementation((url: string, init?: RequestInit) => {
		const { pathname: path, searchParams } = new URL(url, "http://test")
		if (path.endsWith("/team-trials/rules")) return json(RULES)
		if (path.endsWith("/team-trials/sparks")) return sparksDown ? json({ error: "Down" }, 500) : json({ sparks: SPARKS })
		if (path.endsWith("/team-trials/affinity")) return json(AFFINITY)
		if (path.endsWith("/trained-umas")) return json(veterans)
		if (path.endsWith("/trained-umas/sparks")) return json(sparksHeld)
		// Several veterans' records in one request: the listed ones, a not-listed one left out.
		if (path.endsWith("/trained-umas/details")) {
			recordRequests.push(`/trained-umas/details?ids=${searchParams.get("ids")}`)
			const ids = (searchParams.get("ids") ?? "").split(",").map(Number)
			return json(ids.filter((id) => id in gameData).map(recordOf))
		}
		const one = /\/trained-umas\/(\d+)$/.exec(path)
		if (one && init?.method === "PATCH") {
			const body = JSON.parse(String(init.body)) as Record<string, unknown>
			veteranPatches.push({ id: Number(one[1]), body })
			return json({ ...veterans.find((each) => each.id === Number(one[1])), ...body })
		}
		if (one) recordRequests.push(`/trained-umas/${one[1]}`)
		if (one && Number(one[1]) in gameData) return json(recordOf(Number(one[1])))
		if (path.endsWith("/team-trials/matches")) return json({ matches: stored })
		if (path.endsWith("/team-trials/lineups")) return json(saved)
		const plan = /\/team-trials\/planned-runners\/([\w-]+)$/.exec(path)
		if (plan && init?.method === "PUT") {
			const body = JSON.parse(String(init.body)) as TrialsPlannedRunnerInput
			writes.push(`plan ${plan[1]}`)
			planPuts.push({ key: plan[1], body })
			if (planRefusal) return json({ error: planRefusal }, 400)
			// As the API does: every plan comes back with its note, the stored one when the PUT left it out.
			const { note: sent, ...rest } = body
			const stored = saved.planned_runners?.find((each) => each.key === plan[1])?.note
			const note = apiKeepsNotes ? { note: sent ?? stored ?? "" } : {}
			return (planGate ?? Promise.resolve()).then(() => json({ key: plan[1], ...rest, ...note, order: 0, updated_at: "2026-12-17T00:00:00Z" }, 201))
		}
		if (plan && init?.method === "DELETE") {
			writes.push(`delete ${plan[1]}`)
			return Promise.resolve(new Response(null, { status: 204 }))
		}
		const put = /\/team-trials\/lineups\/(current|goal)$/.exec(path)
		if (put && init?.method === "PUT") {
			const races = (JSON.parse(String(init.body)) as { races: TrialsRaces }).races
			writes.push(`lineup ${put[1]}`)
			puts.push({ kind: put[1], races })
			return json({ kind: put[1], updated_at: "2026-12-14T00:00:00Z", races })
		}
		if (path.endsWith("/team-trials/weeks")) return json({ this_week: THIS_WEEK, weeks })
		const week = /\/team-trials\/weeks\/(\d{4}-\d{2}-\d{2})$/.exec(path)
		if (week && init?.method === "PUT") {
			const row = JSON.parse(String(init.body)) as TrialsWeekInput
			weekCalls.push({ method: "PUT", week: week[1], row })
			// As the API does: a row sent without its note keeps the stored one.
			const stored = weeks.find((each) => each.week_start === week[1])?.note
			return json({ ...(stored !== undefined ? { note: stored } : {}), ...row, week_start: week[1], updated_at: "2026-12-14T00:00:00Z" })
		}
		if (week && init?.method === "DELETE") {
			weekCalls.push({ method: "DELETE", week: week[1] })
			return Promise.resolve(new Response(null, { status: 204 }))
		}
		return json({ error: "Not found" }, 404)
	})
	vi.stubGlobal("fetch", fetchMock)
})

afterEach(() => {
	vi.unstubAllGlobals()
	localStorage.clear()
	// The picker remembers its list on the device: one test's choice must not open the next test's picker.
	resetPickerTabForTests()
	resetPinsForTests()
	resetLineageSparksForTests()
	// Veteran records leave a few milliseconds after they are asked for: none may land in the next test.
	resetVeteranBatchForTests()
	resetVeteranFiltersForTests()
})

/** The paths the page asked the server for, in order. */
const asked = () => fetchMock.mock.calls.map(([url]) => new URL(String(url), "http://test").pathname)

/**
 * The browser around the page: where it is (the probe's text, "board" with no
 * query) and its Back button, so a test can tell a pushed page from a
 * replaced one.
 */
function Browser() {
	const location = useLocation()
	const navigate = useNavigate()
	return (
		<button type="button" aria-label="Browser back" data-at={location.search || "board"} onClick={() => navigate(-1)}>
			back
		</button>
	)
}
const at = () => screen.getByRole("button", { name: "Browser back" }).dataset.at
const browserBack = () => fireEvent.click(screen.getByRole("button", { name: "Browser back" }))

/** The page under the place's header, as AppShell mounts them. */
function show(path = "/app/team-trials") {
	return render(
		<TestQueryProvider>
			<MemoryRouter initialEntries={[path]}>
				<PvpTabs />
				<TeamTrialsPage />
				<Browser />
			</MemoryRouter>
		</TestQueryProvider>
	)
}

/** A plan's parent as drawn: the card her button (which opens the parent window) sits on. */
const parentCard = (column: HTMLElement, name: string) => within(column).getByRole("button", { name }).closest(".g-parent") as HTMLElement

const lineup = (races: Partial<TrialsRaces>): TrialsLineupsPayload => ({
	current: { kind: "current", updated_at: "2026-12-14T00:00:00Z", races: { ...emptyRaces(), ...races } },
	goal: null,
})

describe("who gets in", () => {
	it("opens for an account without early access", async () => {
		session.earlyAccess = false
		show()
		expect(await screen.findByRole("button", { name: "Sprint slot 1, empty" })).toBeInTheDocument()
		expect(screen.queryByRole("heading", { name: "Team Trials is in early access" })).not.toBeInTheDocument()
	})

	it("opens for an account, with the PvP header on Team Trials", async () => {
		show()
		const pvp = await screen.findByRole("navigation", { name: "PvP" })
		expect(within(pvp).getByRole("link", { name: "Team Trials" })).toHaveAttribute("aria-current", "page")
		expect(within(pvp).getByRole("link", { name: "Events" })).toHaveAttribute("href", "/app/pvp")
	})

	it("moves the header's tabs into the lineup's band once scrolled away", async () => {
		instantFrames()
		try {
			show()
			const band = (await screen.findByRole("group", { name: "Lineup" })).closest("[data-trials-band]")
			const live = () => [...document.querySelectorAll<HTMLElement>('nav[aria-label="PvP"]:not([inert])')]
			expect(live()).toHaveLength(1)
			expect(band?.contains(live()[0])).toBe(false)
			scrollHeaderTo(-60)
			expect(live()).toHaveLength(1)
			expect(band?.contains(live()[0])).toBe(true)
		} finally {
			vi.restoreAllMocks()
		}
	})
})

describe("a guest", () => {
	beforeEach(() => {
		session.signedIn = false
	})

	it("gets the planner and asks the server for nothing an account owns", async () => {
		show()
		expect(await screen.findByRole("button", { name: "Sprint slot 1, empty" })).toHaveTextContent("Add an uma")
		const paths = asked()
		expect(paths.some((path) => path.endsWith("/team-trials/rules"))).toBe(true)
		expect(paths.filter((path) => /trained-umas|lineups|weeks|matches/.test(path))).toEqual([])
		// No stored matches, so no averages to switch to.
		expect(screen.queryByRole("button", { name: /Match averages/ })).not.toBeInTheDocument()
	})

	it("opens on the Goal, where a plan counts, and then on the lineup they last chose", async () => {
		const pressed = (name: string) => within(screen.getByRole("group", { name: "Lineup" })).getByRole("button", { name }).getAttribute("aria-pressed")
		const first = show()
		await screen.findByRole("button", { name: "Sprint slot 1, empty" })
		expect(pressed("Goal lineup")).toBe("true")
		fireEvent.click(screen.getByRole("button", { name: "Current lineup" }))
		first.unmount()
		show()
		await screen.findByRole("button", { name: "Sprint slot 1, empty" })
		expect(pressed("Current lineup")).toBe("true")
	})

	it("keeps a placed plan on this device, at once, and never sends it", async () => {
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Long slot 2, empty" }))
		fireEvent.click(within(screen.getByRole("dialog", { name: "Long · Slot 2" })).getByRole("button", { name: /Gold Ship/ }))
		expect(screen.getByRole("button", { name: "Long slot 2: Gold Ship, End" })).toBeInTheDocument()
		expect(readGuestTrialsLineups()?.goal.long[1]).toMatchObject({ uma: 2, style: "end", trained_uma: null })
		expect(screen.getByText("On this device")).toBeInTheDocument()
		expect(puts).toEqual([])
		// Her race page swaps the uma: there is no veteran to link.
		fireEvent.click(screen.getByRole("button", { name: "Long slot 2: Gold Ship, End" }))
		expect(screen.getByRole("button", { name: "Change uma" })).toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "Link a veteran" })).not.toBeInTheDocument()
	})

	it("gets a race's page with its runners and the strip, and nothing that needs an account", async () => {
		writeGuestTrialsLineups({ current: { ...emptyRaces(), mile: [newSlot(2, "end", null), newSlot(1, "pace", null), null] }, goal: emptyRaces(), plans: [], declined: [] })
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Mile slot 2: Oguri Cap, Pace" }))
		expect(at()).toBe("?race=mile")
		expect(within(screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })).getByRole("heading", { name: "Gold Ship" })).toBeInTheDocument()
		expect(within(screen.getByRole("region", { name: "Mile · Slot 3" })).getByRole("button", { name: "Add an uma" })).toBeInTheDocument()
		expect(screen.getByRole("navigation", { name: "Races" })).toBeInTheDocument()
		// No stored matches: no figures, no "Ran it before", and nothing asked of the server.
		expect(screen.queryByRole("region", { name: "Ran it before" })).not.toBeInTheDocument()
		expect(screen.queryByText(/Loading your matches/)).not.toBeInTheDocument()
		expect(asked().filter((path) => /matches|trained-umas/.test(path))).toEqual([])
		fireEvent.click(screen.getByRole("button", { name: "Board" }))
		expect(at()).toBe("board")
	})

	it("plans a Goal with no \"stronger\" anywhere: that is a veteran trained again", async () => {
		writeGuestTrialsLineups({ current: { ...emptyRaces(), mile: [newSlot(2, "end", null), null, null] }, goal: emptyRaces(), plans: [], declined: [] })
		show()
		fireEvent.click(within(await screen.findByRole("group", { name: "Lineup" })).getByRole("button", { name: "Goal lineup" }))
		expect(screen.queryByRole("button", { name: /Same team, all stronger/ })).not.toBeInTheDocument()
		expect(screen.getByRole("button", { name: /Start over from current/ })).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Mile slot 1: Gold Ship, End" }))
		const choice = within(screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })).getByRole("group", { name: "In the goal" })
		expect(within(choice).getAllByRole("button").map((button) => button.textContent)).toEqual(["Same as now", "Someone else"])
	})

	it("draws a Goal with no Current lineup on its own, with nothing to measure it against", async () => {
		writeGuestTrialsLineups({ current: emptyRaces(), goal: { ...emptyRaces(), mile: [newSlot(2, "end", null), null, null] }, plans: [], declined: [] })
		show()
		const slot = await screen.findByRole("button", { name: "Mile slot 1: Gold Ship, End" })
		expect(slot).not.toHaveTextContent("Changed")
		expect(screen.queryByText("Now")).not.toBeInTheDocument()
		// It would only empty the board.
		expect(screen.queryByRole("button", { name: /Start over from current/ })).not.toBeInTheDocument()
	})

	it("leaves \"is planned\" out of the Score check, where every runner is a plan", async () => {
		writeGuestTrialsLineups({ current: { ...emptyRaces(), dirt: [newSlot(3, "front", null), null, null] }, goal: emptyRaces(), plans: [], declined: [] })
		show()
		fireEvent.click(within(await screen.findByRole("tablist", { name: "Team Trials" })).getByRole("tab", { name: /Score check/ }))
		const check = screen.getByRole("region", { name: "Score check" })
		expect(within(check).queryByText(/is planned/)).not.toBeInTheDocument()
		expect(within(check).getAllByRole("button", { name: "Add an uma" }).length).toBeGreaterThan(0)
	})

	it("draws what this device holds", async () => {
		writeGuestTrialsLineups({ current: { ...emptyRaces(), dirt: [newSlot(3, "front", null), null, null] }, goal: emptyRaces(), plans: [], declined: [] })
		show()
		expect(await screen.findByRole("button", { name: "Dirt slot 1: Smart Falcon, Front" })).toBeInTheDocument()
		expect(screen.getByText("On this device")).toBeInTheDocument()
	})

	it("offers sign-in where an account is needed: veterans, Train next and the Weekly log", async () => {
		show()
		const tabs = await screen.findByRole("tablist", { name: "Team Trials" })
		// No match file for a guest: it fills a lineup with veterans.
		expect(screen.queryByRole("button", { name: /Read a match file/ })).not.toBeInTheDocument()

		fireEvent.click(screen.getByRole("button", { name: "Sprint slot 1, empty" }))
		const picker = screen.getByRole("dialog", { name: "Sprint · Slot 1 · Ace" })
		expect(within(picker).getByRole("tab", { name: /Plan ahead/ })).toHaveAttribute("aria-selected", "true")
		fireEvent.click(within(picker).getByRole("tab", { name: /My veterans/ }))
		expect(within(picker).getByText(/to pick from your own veterans/)).toBeInTheDocument()
		expect(within(picker).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login")
		fireEvent.click(within(picker).getByRole("button", { name: "Close" }))

		fireEvent.click(within(tabs).getByRole("tab", { name: /Train next/ }))
		expect(screen.getByText(/to see who to train next/)).toBeInTheDocument()
		fireEvent.click(within(tabs).getByRole("tab", { name: /Weekly log/ }))
		expect(screen.getByText(/to keep a weekly log/)).toBeInTheDocument()
		expect(screen.queryByRole("button", { name: /Add a match/ })).not.toBeInTheDocument()
	})
})

describe("a guest's planned runners", () => {
	beforeEach(() => {
		session.signedIn = false
	})

	it("makes a plan with a deck, a parent and her sparks, all on this device, and finds it again after a reload", async () => {
		const view = show("/app/team-trials?race=mile")
		fireEvent.click(await screen.findByRole("button", { name: "Plan an uma" }))
		fireEvent.click(within(screen.getByRole("dialog", { name: "Mile · Plan an uma" })).getByRole("button", { name: /Gold Ship/ }))
		const bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })

		fireEvent.click(within(bench).getByRole("button", { name: "Add card 1" }))
		fireEvent.click(within(screen.getByRole("dialog", { name: "Card 1 for Gold Ship" })).getByRole("button", { name: /Kitasan Black/ }))

		fireEvent.click(within(bench).getByRole("button", { name: "Add parent 1" }))
		const parents = screen.getByRole("dialog", { name: "Gold Ship · Parent 1" })
		// No veterans to offer: the window is the umas alone.
		expect(within(parents).queryByRole("tab")).not.toBeInTheDocument()
		fireEvent.click(within(parents).getByRole("button", { name: /Oguri Cap/ }))

		fireEvent.click(await within(bench).findByRole("button", { name: "Sparks of parent 1" }))
		const sparkWindow = await screen.findByRole("dialog", { name: "Oguri Cap's sparks" })
		fireEvent.click(within(await within(sparkWindow).findByRole("group", { name: "Stat" })).getByRole("button", { name: "Stamina" }))
		fireEvent.click(within(within(sparkWindow).getByRole("group", { name: "Stamina stars" })).getByRole("button", { name: "3 stars" }))
		fireEvent.click(within(sparkWindow).getByRole("button", { name: "Done" }))

		const plans = readGuestTrialsLineups()?.plans ?? []
		expect(plans).toHaveLength(1)
		expect(plans[0]).toMatchObject({
			race: "mile", uma: 2,
			cards: [{ slot: 1, support_card: 901 }],
			parents: [{ position: 1, uma: 1, trained_uma: null, sparks: [203] }],
		})
		// Nothing went to the server, and nothing an account owns was asked for.
		expect(planPuts).toEqual([])
		expect(asked().filter((path) => /planned-runners|lineups|trained-umas|roster|matches/.test(path))).toEqual([])

		view.unmount()
		show("/app/team-trials?race=mile")
		const again = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })
		expect(within(again).getByRole("button", { name: "Card 1: Kitasan Black (Fire at My Heels)" })).toBeInTheDocument()
		await waitFor(() => expect(parentCard(again, "Parent 1: Oguri Cap")).toHaveTextContent("Stamina★★★"))
	})

	it("gets no Umadump button, even in a browser that could watch a folder", async () => {
		;(window as unknown as Record<string, unknown>).showDirectoryPicker = vi.fn()
		try {
			show()
			await screen.findByRole("button", { name: "Sprint slot 1, empty" })
			expect(screen.queryByRole("button", { name: /umadump|watch/i })).not.toBeInTheDocument()
		} finally {
			delete (window as unknown as Record<string, unknown>).showDirectoryPicker
		}
	})

	it("keeps a plan's note on the device, and puts her in a slot from the bench", async () => {
		const falcon = newPlan([], { key: "5d2e9c11-3a4b-4c5d-8e6f-7a8b9c0d1e2f", race: "mile", uma: 3, style: "front" })
		writeGuestTrialsLineups({ current: emptyRaces(), goal: emptyRaces(), plans: [falcon], declined: [] })
		const view = show("/app/team-trials?race=mile")
		const bench = await screen.findByRole("region", { name: "Smart Falcon, planned for Mile" })
		fireEvent.change(within(bench).getByRole("textbox", { name: /Note/ }), { target: { value: "wants a wit deck" } })
		await waitFor(() => expect(readGuestTrialsLineups()?.plans[0].note).toBe("wants a wit deck"))
		// Trained is a veteran's: a guest's plan is never made active.
		expect(screen.queryByRole("button", { name: /Make active/ })).not.toBeInTheDocument()

		fireEvent.click(within(bench).getByRole("button", { name: /Put in a slot/ }))
		fireEvent.click(within(within(screen.getByRole("dialog", { name: "Smart Falcon · Put in a slot" })).getAllByRole("listitem")[1]).getByRole("button"))
		await waitFor(() => expect(readGuestTrialsLineups()?.goal.mile[1]).toMatchObject({ uma: 3, planned_runner: falcon.key }))
		view.unmount()
		show("/app/team-trials?race=mile")
		const placed = await screen.findByRole("region", { name: "Mile · Slot 2" })
		expect(within(placed).getByRole("textbox", { name: /Note/ })).toHaveValue("wants a wit deck")
		expect(planPuts).toEqual([])
		expect(puts).toEqual([])
	})

	it("turns a placed uma into a planned runner on her first target, on the device", async () => {
		writeGuestTrialsLineups({ current: { ...emptyRaces(), mile: [newSlot(2, "end", null), null, null] }, goal: emptyRaces(), plans: [], declined: [] })
		show("/app/team-trials?race=mile")
		const column = await screen.findByRole("region", { name: "Mile · Slot 1 · Ace" })
		fireEvent.change(within(column).getByLabelText("Target evaluation"), { target: { value: "19000" } })
		await waitFor(() => expect(readGuestTrialsLineups()?.plans).toHaveLength(1))
		const stored = readGuestTrialsLineups()!
		expect(stored.plans[0]).toMatchObject({ race: "mile", uma: 2, style: "end", target_score: 19000 })
		expect(stored.goal.mile[0]).toMatchObject({ uma: 2, target_score: null, planned_runner: stored.plans[0].key })
		expect(planPuts).toEqual([])
	})
})

describe("signing in with a lineup on this device", () => {
	const onDevice = { ...emptyRaces(), dirt: [newSlot(3, "front", null), null, null] }

	it("adds it to an account that has none, and takes it off the device", async () => {
		writeGuestTrialsLineups({ current: onDevice, goal: emptyRaces(), plans: [], declined: [] })
		show()
		expect(await screen.findByRole("button", { name: "Dirt slot 1: Smart Falcon, Front" })).toBeInTheDocument()
		expect(puts).toHaveLength(1)
		expect(puts[0]).toMatchObject({ kind: "current" })
		expect(puts[0].races.dirt[0]).toMatchObject({ uma: 3, style: "front", trained_uma: null })
		expect(readGuestTrialsLineups()).toBeNull()
	})

	it("opens on the Goal when that is the lineup the device had, with her note along", async () => {
		const key = "0b8f6a52-6f1c-4f5e-9d3a-2c4b5e6f7a81"
		const falcon: TrialsPlannedRunner = { ...newPlan([], { key, race: "dirt", uma: 3, style: "front" }), note: "wants a wit deck" }
		writeGuestTrialsLineups({ current: emptyRaces(), goal: { ...emptyRaces(), dirt: [planSlot(falcon), null, null] }, plans: [falcon], declined: [] })
		show()
		// Current is still empty: opening there would look like the lineup was lost.
		expect(await screen.findByRole("button", { name: "Dirt slot 1: Smart Falcon, Front" })).toBeInTheDocument()
		expect(within(screen.getByRole("group", { name: "Lineup" })).getByRole("button", { name: "Goal lineup" })).toHaveAttribute("aria-pressed", "true")
		expect(writes).toEqual([`plan ${key}`, "lineup goal"])
		expect(planPuts[0].body.note).toBe("wants a wit deck")
	})

	it("says so when the server turns the lineup down, and keeps it on the device", async () => {
		const key = "0b8f6a52-6f1c-4f5e-9d3a-2c4b5e6f7a81"
		const falcon = newPlan([], { key, race: "dirt", uma: 3, style: "front" })
		writeGuestTrialsLineups({ current: emptyRaces(), goal: { ...emptyRaces(), dirt: [planSlot(falcon), null, null] }, plans: [falcon], declined: [] })
		planRefusal = "One of those umas isn't on the site any more."
		show()
		await screen.findByRole("button", { name: "Dirt slot 1, empty" })
		expect(toast).toHaveBeenCalledWith("Your Goal lineup from this device wasn't added to your account.")
		expect(readGuestTrialsLineups()?.goal.dirt[0]).toMatchObject({ uma: 3 })
	})

	it("sends her plans before the lineup that runs them, then the bench, and the board shows them", async () => {
		const key = "0b8f6a52-6f1c-4f5e-9d3a-2c4b5e6f7a81"
		const bench = "5d2e9c11-3a4b-4c5d-8e6f-7a8b9c0d1e2f"
		const goldShip: TrialsPlannedRunner = {
			...newPlan([], { key, race: "mile", uma: 2, style: "end", target_score: 19000 }),
			cards: [{ slot: 1, support_card: 901 }],
			parents: [{ position: 1, uma: 1, trained_uma: null, sparks: [203] }],
		}
		const falcon = newPlan([goldShip], { key: bench, race: "mile", uma: 3, style: "front" })
		writeGuestTrialsLineups({ current: { ...emptyRaces(), mile: [planSlot(goldShip), null, null] }, goal: emptyRaces(), plans: [goldShip, falcon], declined: [] })
		show("/app/team-trials?race=mile")
		expect(await screen.findByRole("region", { name: "Smart Falcon, planned for Mile" })).toBeInTheDocument()
		expect(writes).toEqual([`plan ${key}`, "lineup current", `plan ${bench}`])
		expect(planPuts[0].body).toEqual({
			race: "mile", uma: 2, style: "end", target_score: 19000,
			cards: [{ slot: 1, support_card: 901 }],
			parents: [{ position: 1, uma: 1, trained_uma: null, sparks: [203] }],
		})
		expect(puts[0].races.mile[0]).toMatchObject({ uma: 2, planned_runner: key })
		const ace = screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })
		expect(within(ace).getByRole("button", { name: "Card 1: Kitasan Black (Fire at My Heels)" })).toBeInTheDocument()
		expect(readGuestTrialsLineups()).toBeNull()
	})

	it("never replaces the account's own lineup, and leaves the device's where it is", async () => {
		writeGuestTrialsLineups({ current: onDevice, goal: emptyRaces(), plans: [], declined: [] })
		saved = lineup({ long: [null, newSlot(2, "end", null), null] })
		show()
		expect(await screen.findByRole("button", { name: "Long slot 2: Gold Ship, End" })).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Dirt slot 1, empty" })).toBeInTheDocument()
		expect(puts).toEqual([])
		const kept = readGuestTrialsLineups()
		expect(kept?.current.dirt[0]).toMatchObject({ uma: 3 })
		// Offered once: the next load says nothing and sends nothing.
		expect(kept?.declined).toEqual(["current"])
	})
})

describe("the board", () => {
	it("draws a saved lineup and its Team Rank", async () => {
		veterans = [makeVeteran(11, 1, { rank_score: 17611, rank_grade: 17, apt: { ...ALL_A, dirt: 6 } })]
		saved = lineup({ dirt: [newSlot(1, "pace", 11), null, null] })
		show()
		const slot = await screen.findByRole("button", { name: "Dirt slot 1: Oguri Cap, Pace" })
		// Dirt B: 15,849 of her 17,611 counts, and the badge is her grade's.
		expect(within(slot).getByText("15,849")).toBeInTheDocument()
		expect(within(slot).getByText("of 17,611")).toBeInTheDocument()
		expect(within(slot).getByAltText("SS")).toHaveAttribute("src", "/team-trials/rank/SS.webp")
		expect(screen.getByAltText("Team Rank E2")).toHaveAttribute("src", "/team-trials/teamrank/icon-04.webp")
		expect(screen.getByText("4,151 to E3")).toBeInTheDocument()
		// The stage offers the lineup as a picture, beside the match file.
		expect(screen.getByRole("button", { name: "Share picture" })).toBeInTheDocument()
	})

	it("fields as many rows as the account's class does", async () => {
		account.className = "Class 2"
		show()
		expect(await screen.findByText(/two runners a race/)).toBeInTheDocument()
		expect(screen.getAllByRole("button", { name: /slot \d, empty$/ })).toHaveLength(10)
	})

	it("gives three rows when the account has no class set", async () => {
		account.className = null
		show()
		expect(await screen.findByText("three runners a race")).toBeInTheDocument()
		expect(screen.getAllByRole("button", { name: /slot \d, empty$/ })).toHaveLength(15)
	})

	it("shows a hand entry with no score as No score, and one with a blank letter as a question mark", async () => {
		veterans = [
			makeVeteran(11, 1, { source: "manual", rank_score: null, rank_grade: null }),
			makeVeteran(12, 2, { source: "manual", rank_score: 9000, rank_grade: null, apt: { ...ALL_A, long: null, end: 8 } }),
		]
		saved = lineup({ long: [newSlot(1, "pace", 11), newSlot(2, "end", 12), null] })
		show()
		const noScore = await screen.findByRole("button", { name: "Long slot 1: Oguri Cap, Pace" })
		expect(within(noScore).getByText("No score")).toBeInTheDocument()
		const blank = screen.getByRole("button", { name: "Long slot 2: Gold Ship, End" })
		expect(within(blank).getByTitle("Long ?")).toBeInTheDocument()
		// The blank letter's rate is left out: 9,000 × 100% × 102% (End S).
		expect(within(blank).getByText("9,180")).toBeInTheDocument()
		expect(within(blank).queryByRole("img", { name: /^[A-Z]/ })).not.toBeInTheDocument()
	})
})

describe("the picker", () => {
	it("opens on Plan ahead for an empty Collection, with a way to the Collection", async () => {
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Sprint slot 1, empty" }))
		const picker = screen.getByRole("dialog", { name: "Sprint · Slot 1 · Ace" })
		expect(within(picker).getByRole("tab", { name: /Plan ahead/ })).toHaveAttribute("aria-selected", "true")
		fireEvent.click(within(picker).getByRole("tab", { name: /My veterans/ }))
		expect(within(picker).getByRole("link", { name: "Add them in your Collection" })).toHaveAttribute("href", "/app/collection")
	})

	it("places a plan, which adds nothing, and saves the lineup whole", async () => {
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Long slot 2, empty" }))
		const picker = screen.getByRole("dialog", { name: "Long · Slot 2" })
		// Gold Ship starts on End, her best letter.
		fireEvent.click(within(picker).getByRole("button", { name: /Gold Ship/ }))
		const slot = screen.getByRole("button", { name: "Long slot 2: Gold Ship, End" })
		expect(within(slot).getByText("Planned")).toBeInTheDocument()
		expect(within(slot).getByText("No target yet")).toBeInTheDocument()
		await waitFor(() => expect(puts).toHaveLength(1), { timeout: 4000 })
		expect(puts[0].kind).toBe("current")
		expect(puts[0].races.long[1]).toMatchObject({ uma: 2, style: "end", trained_uma: null })
		expect(await screen.findByText("Saved")).toBeInTheDocument()
	})

	it("lists veterans by what they add here, on the strategy each was trained on, and hides the ones under A", async () => {
		veterans = [
			makeVeteran(11, 1, { rank_score: 15000, running_style: 3 }),
			makeVeteran(12, 2, { rank_score: 20000, running_style: 4 }),
			makeVeteran(13, 3, { rank_score: 30000, running_style: 1, apt: { ...ALL_A, turf: 3 } }),
		]
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Medium slot 1, empty" }))
		const picker = screen.getByRole("dialog", { name: "Medium · Slot 1 · Ace" })
		// Smart Falcon has Turf E, so the Turf "A or better" switch leaves her out.
		const names = () => within(picker).getAllByRole("button").map((button) => button.textContent ?? "").filter((text) => /Team Rank|of \d/.test(text))
		expect(names()).toHaveLength(2)
		expect(names()[0]).toContain("Gold Ship")
		expect(names()[0]).toContain("End")
		expect(names()[1]).toContain("Late")
		// The race's two letters are two switches, never one: her Medium A keeps her out of nothing.
		fireEvent.click(within(picker).getByRole("button", { name: "Medium A or better" }))
		expect(names()).toHaveLength(2)
		fireEvent.click(within(picker).getByRole("button", { name: "Turf A or better" }))
		expect(names()).toHaveLength(3)
	})

	it("lists first by skill points on offer here, with Team Rank as the other order", async () => {
		veterans = [
			// A gold, a white and her unique on record: 1,200 + 500 + her unique, before any bonus (the Ace's included).
			makeVeteran(11, 1, { rank_score: 15000, skills: [{ skill: 501, level: 1 }, { skill: 502, level: 1 }, { skill: 503, level: 3 }] }),
			makeVeteran(12, 2, { rank_score: 20000 }),
		]
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Long slot 1, empty" }))
		const picker = screen.getByRole("dialog", { name: "Long · Slot 1 · Ace" })
		const cards = () => within(picker).getAllByRole("button").map((button) => button.textContent ?? "").filter((text) => /Team Rank/.test(text))
		// Oguri Cap adds less to Team Rank and still leads: her skills are on record.
		expect(cards()[0]).toContain("Oguri Cap")
		expect(cards()[0]).toMatch(/[\d,]+ on offer here/)
		expect(cards()[1]).toContain("Gold Ship")
		expect(cards()[1]).toContain("Skills not on record")
		const sort = within(picker).getByRole("combobox", { name: /Sort/ })
		expect(sort).toHaveDisplayValue("Skill points on offer in Long")
		fireEvent.change(sort, { target: { value: "rank" } })
		expect(cards()[0]).toContain("Gold Ship")
	})

	describe("the runner window's filters", () => {
		const open = async () => {
			show()
			fireEvent.click(await screen.findByRole("button", { name: "Long slot 1, empty" }))
			const picker = screen.getByRole("dialog", { name: "Long · Slot 1 · Ace" })
			return {
				...within(picker),
				/** Her cards by their labels, in order. */
				cards: () => [...picker.querySelectorAll(".g-vet")].map((card) => /Label ([a-z]+)/.exec(card.textContent ?? "")?.[1]),
				sortBy: (value: string) => fireEvent.change(within(picker).getByRole("combobox", { name: "Sort by" }), { target: { value } }),
				reverse: () => fireEvent.click(within(picker).getByTitle("Turn the order round")),
				press: (name: string | RegExp) => fireEvent.click(within(picker).getByRole("button", { name })),
			}
		}
		const GOLD = [{ skill: 501, level: 1 }]
		const WHITE = [{ skill: 502, level: 1 }]

		it("keeps each uma's best by the race whatever the list is sorted by, or turned round to", async () => {
			veterans = [
				// Newest first, as the API sends them. Oguri Cap's newest is her weakest here, and her highest rated isn't her best.
				makeVeteran(11, 1, { label: "Label weak", trained_at: "2026-12-20T00:00:00Z", rank_score: 12000, skills: WHITE }),
				makeVeteran(12, 2, { label: "Label ship", trained_at: "2026-12-15T00:00:00Z", rank_score: 16000, skills: WHITE }),
				makeVeteran(13, 1, { label: "Label best", trained_at: "2026-12-10T00:00:00Z", rank_score: 14000, skills: GOLD }),
				makeVeteran(14, 1, { label: "Label rated", trained_at: "2026-12-01T00:00:00Z", rank_score: 20000, skills: WHITE }),
			]
			const picker = await open()
			expect(picker.cards()).toEqual(["best", "ship"])
			picker.reverse()
			expect(picker.cards()).toEqual(["ship", "best"])
			picker.sortBy("trained")
			expect(picker.cards()).toEqual(["best", "ship"])
			picker.reverse()
			expect(picker.cards()).toEqual(["ship", "best"])
			picker.sortBy("name")
			expect(picker.cards()).toEqual(["ship", "best"])
			// Rating is the site's own order, so her best is still the race's; Team Rank is the race's other one.
			picker.sortBy("score")
			expect(picker.cards()).toEqual(["ship", "best"])
			picker.sortBy("rank")
			expect(picker.cards()).toEqual(["rated", "ship"])
			picker.press("Best of each uma")
			expect(picker.cards()).toEqual(["rated", "ship", "best", "weak"])
			expect(picker.getByText("Showing 4 of 4")).toBeInTheDocument()
		})

		it("keeps the best of the ones the filters leave, not nobody because her best was filtered out", async () => {
			veterans = [
				makeVeteran(11, 1, { label: "Label best", skills: GOLD, apt: { ...ALL_A, pace: 5 } }),
				makeVeteran(12, 1, { label: "Label paced", skills: WHITE }),
				makeVeteran(13, 1, { label: "Label worse", rank_score: 9000 }),
			]
			const picker = await open()
			expect(picker.cards()).toEqual(["best"])
			picker.press("Filters")
			// The race's surface and distance are the two switches, so the panel has neither row.
			expect(picker.queryByRole("group", { name: "Surface" })).toBeNull()
			expect(picker.queryByRole("group", { name: "Distance" })).toBeNull()
			fireEvent.click(within(picker.getByRole("group", { name: "Style" })).getByRole("button", { name: "Pace" }))
			expect(picker.cards()).toEqual(["paced"])
			expect(picker.getByText("Showing 1 of 3")).toBeInTheDocument()
		})

		it("puts one with no skills on record last both ways round", async () => {
			veterans = [
				makeVeteran(11, 1, { label: "Label unknown", rank_score: 30000 }),
				makeVeteran(12, 2, { label: "Label white", skills: WHITE }),
				makeVeteran(13, 3, { label: "Label gold", skills: GOLD }),
			]
			const picker = await open()
			expect(picker.cards()).toEqual(["gold", "white", "unknown"])
			picker.reverse()
			expect(picker.cards()).toEqual(["white", "gold", "unknown"])
		})

		it("lists by the sparks asked for, and says on her card who carries them", async () => {
			veterans = [makeVeteran(11, 1, { label: "Label hers" }), makeVeteran(12, 2, { label: "Label none" }), makeVeteran(13, 3, { label: "Label kin" })]
			sparksHeld = {
				sparks: { "1103": { name: "Long", kind: "aptitude", stars: 3 }, "101": { name: "Speed", kind: "stat", stars: 1 } },
				veterans: { "11": [[1103, 101], [], []], "12": [[101], [], []], "13": [[], [1103], []] },
			}
			const picker = await open()
			expect(asked()).not.toContain("/trained-umas/sparks")
			picker.press("Filters")
			const long = await waitFor(() => within(picker.getByRole("group", { name: "Pink sparks" })).getByRole("button", { name: "Long" }))
			fireEvent.click(long)
			await waitFor(() => expect(picker.cards()).toEqual(["hers", "kin"]))
			const hers = picker.getByRole("button", { name: /Label hers/ })
			expect(hers.querySelectorAll(".spark-chip")).toHaveLength(1)
			expect(within(hers).queryByText("Her parents")).toBeNull()
			expect(within(picker.getByRole("button", { name: /Label kin/ })).getByText("Her parents")).toBeInTheDocument()
		})
	})

	it("moves a runner who is already on the team, and the two trade places", async () => {
		veterans = [makeVeteran(11, 1, { rank_score: 15000 }), makeVeteran(12, 2, { rank_score: 20000 })]
		saved = lineup({ mile: [newSlot(1, "pace", 11), null, null], long: [newSlot(2, "end", 12), null, null] })
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Long slot 1: Gold Ship, End" }))
		fireEvent.click(within(screen.getByRole("region", { name: "Long · Slot 1 · Ace" })).getByRole("button", { name: "Change uma" }))
		const picker = screen.getByRole("dialog", { name: "Long · Slot 1 · Ace" })
		expect(within(picker).getByText("In Mile now")).toBeInTheDocument()
		fireEvent.click(within(picker).getByRole("button", { name: /Oguri Cap/ }))
		// The pick lands on the page it was made from, then the board shows both moves.
		expect(within(screen.getByRole("region", { name: "Long · Slot 1 · Ace" })).getByRole("heading", { name: "Oguri Cap" })).toBeInTheDocument()
		browserBack()
		expect(screen.getByRole("button", { name: /^Long slot 1: Oguri Cap/ })).toBeInTheDocument()
		expect(screen.getByRole("button", { name: /^Mile slot 1: Gold Ship/ })).toBeInTheDocument()
	})

	it("keeps the search when switching lists, and the new list is filtered by it", async () => {
		veterans = [makeVeteran(11, 1, { rank_score: 15000 }), makeVeteran(12, 2, { rank_score: 20000 })]
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Long slot 1, empty" }))
		const picker = screen.getByRole("dialog", { name: "Long · Slot 1 · Ace" })
		fireEvent.change(within(picker).getByRole("searchbox", { name: "Search veterans" }), { target: { value: "Gold" } })
		expect(within(picker).queryByRole("button", { name: /Oguri Cap/ })).not.toBeInTheDocument()
		// Plan ahead lists the catalogue's umas; the typed name came along and narrows it to one.
		fireEvent.click(within(picker).getByRole("tab", { name: /Plan ahead/ }))
		expect(within(picker).getByRole("searchbox", { name: "Search umas" })).toHaveValue("Gold")
		expect(within(picker).getByRole("button", { name: /Gold Ship/ })).toBeInTheDocument()
		expect(within(picker).queryByRole("button", { name: /Oguri Cap/ })).not.toBeInTheDocument()
		expect(within(picker).queryByRole("button", { name: /Smart Falcon/ })).not.toBeInTheDocument()
		// And back again.
		fireEvent.click(within(picker).getByRole("tab", { name: /My veterans/ }))
		expect(within(picker).getByRole("searchbox", { name: "Search veterans" })).toHaveValue("Gold")
		expect(within(picker).queryByRole("button", { name: /Oguri Cap/ })).not.toBeInTheDocument()
	})

	it("opens on the list last used on this device", async () => {
		// Veterans on record, so the window would open on My veterans without the memory.
		veterans = [makeVeteran(11, 1, { rank_score: 15000 })]
		show()
		const open = async () => {
			fireEvent.click(await screen.findByRole("button", { name: "Long slot 1, empty" }))
			return screen.getByRole("dialog", { name: "Long · Slot 1 · Ace" })
		}
		let picker = await open()
		expect(within(picker).getByRole("tab", { name: /My veterans/ })).toHaveAttribute("aria-selected", "true")
		fireEvent.click(within(picker).getByRole("tab", { name: /Plan ahead/ }))
		fireEvent.click(within(picker).getByRole("button", { name: "Close" }))
		expect(screen.queryByRole("dialog", { name: "Long · Slot 1 · Ace" })).not.toBeInTheDocument()
		// Kept on the device, not only in this page's memory.
		expect(localStorage.getItem("uma-team-trials-picker-tab")).toBe("plan")
		picker = await open()
		expect(within(picker).getByRole("tab", { name: /Plan ahead/ })).toHaveAttribute("aria-selected", "true")
		// A new window starts with an empty box.
		expect(within(picker).getByRole("searchbox", { name: "Search umas" })).toHaveValue("")
		fireEvent.click(within(picker).getByRole("tab", { name: /My veterans/ }))
		fireEvent.click(within(picker).getByRole("button", { name: "Close" }))
		picker = await open()
		expect(within(picker).getByRole("tab", { name: /My veterans/ })).toHaveAttribute("aria-selected", "true")
	})

	it("opens on Plan ahead for an empty Collection even when My veterans was used last", async () => {
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Long slot 1, empty" }))
		let picker = screen.getByRole("dialog", { name: "Long · Slot 1 · Ace" })
		fireEvent.click(within(picker).getByRole("tab", { name: /My veterans/ }))
		fireEvent.click(within(picker).getByRole("button", { name: "Close" }))
		fireEvent.click(screen.getByRole("button", { name: "Long slot 1, empty" }))
		picker = screen.getByRole("dialog", { name: "Long · Slot 1 · Ace" })
		expect(within(picker).getByRole("tab", { name: /Plan ahead/ })).toHaveAttribute("aria-selected", "true")
	})

	it("lists the umas on Global and due within six months, says when one is due, and offers the rest", async () => {
		const day = 24 * 60 * 60 * 1000
		// Smart Falcon's first Global banner is next month, Gold Ship's in two years; Oguri Cap is on none (out).
		calendar.umaBanners = [
			{ banner_timeline: { start_date: new Date(Date.now() + 30 * day).toISOString() }, umas: [{ id: 3 }] },
			{ banner_timeline: { start_date: new Date(Date.now() + 730 * day).toISOString() }, umas: [{ id: 2 }] },
		]
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Sprint slot 1, empty" }))
		const picker = screen.getByRole("dialog", { name: "Sprint · Slot 1 · Ace" })
		const where = within(picker).getByRole("combobox", { name: /^Show/ })
		expect(where).toHaveDisplayValue("Global and next 6 months")
		expect(within(picker).getByRole("button", { name: /Oguri Cap/ })).not.toHaveTextContent(/Out |JP only/)
		expect(within(picker).getByRole("button", { name: /Smart Falcon/ })).toHaveTextContent(/Out \d{4}\/\d{1,2}\/\d{1,2}/)
		expect(within(picker).queryByRole("button", { name: /Gold Ship/ })).not.toBeInTheDocument()
		fireEvent.change(where, { target: { value: "global" } })
		expect(within(picker).queryByRole("button", { name: /Smart Falcon/ })).not.toBeInTheDocument()
		// A search for an uma the filter leaves out offers her rather than "No match".
		fireEvent.change(within(picker).getByRole("searchbox", { name: "Search umas" }), { target: { value: "Gold" } })
		fireEvent.click(within(picker).getByRole("button", { name: "Show all" }))
		expect(where).toHaveDisplayValue("All")
		expect(within(picker).getByRole("button", { name: /Gold Ship/ })).toHaveTextContent(/Out \d{4}/)
	})

	it("sorts the umas by one letter at a time, never the two summed", async () => {
		// Agnes Tachyon's predicted banner passed ten days ago and she is still not out: due, not out.
		calendar.umaBanners = [{ banner_timeline: { start_date: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString() }, umas: [{ id: 4 }] }]
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Sprint slot 1, empty" }))
		const picker = screen.getByRole("dialog", { name: "Sprint · Slot 1 · Ace" })
		const order = () => within(picker).getAllByRole("button", { name: /Agnes Tachyon|Gold Ship|Oguri Cap|Smart Falcon/ }).map((button) => button.querySelector("b")?.textContent)
		expect(within(picker).getByRole("button", { name: /Agnes Tachyon/ })).toHaveTextContent("Not on global yet")
		// Every Sprint letter is A: names decide, and her Turf G costs her nothing (summed, she was last).
		expect(order()).toEqual(["Agnes Tachyon", "Gold Ship", "Oguri Cap", "Smart Falcon"])
		fireEvent.change(within(picker).getByRole("combobox", { name: /^Sort/ }), { target: { value: "turf" } })
		expect(order()).toEqual(["Gold Ship", "Oguri Cap", "Smart Falcon", "Agnes Tachyon"])
	})

	it("starts the sort on the letter the race is named for", async () => {
		show()
		const sortOf = async (slot: string, title: string) => {
			fireEvent.click(await screen.findByRole("button", { name: slot }))
			const picker = screen.getByRole("dialog", { name: title })
			const sort = within(picker).getByRole("combobox", { name: /^Sort/ }) as HTMLSelectElement
			const shown = { value: sort.selectedOptions[0].textContent, options: [...sort.options].map((option) => option.textContent) }
			fireEvent.click(within(picker).getByRole("button", { name: "Close" }))
			return shown
		}
		expect(await sortOf("Sprint slot 1, empty", "Sprint · Slot 1 · Ace")).toEqual({ value: "Sprint aptitude", options: ["Sprint aptitude", "Turf aptitude", "Name"] })
		// The Dirt race is a Mile: its surface is the letter it is named for.
		expect(await sortOf("Dirt slot 1, empty", "Dirt · Slot 1 · Ace")).toEqual({ value: "Dirt aptitude", options: ["Dirt aptitude", "Mile aptitude", "Name"] })
	})
})

describe("a race's page", () => {
	it("shows the sum, changes her strategy, makes her the Ace and removes her", async () => {
		veterans = [makeVeteran(11, 1, { rank_score: 10000, apt: { ...ALL_A, end: 1 } }), makeVeteran(12, 2, { rank_score: 20000 })]
		saved = lineup({ mile: [newSlot(2, "end", 12), newSlot(1, "pace", 11), null] })
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Mile slot 2: Oguri Cap, Pace" }))
		expect(at()).toBe("?race=mile")
		// The race's places side by side, the Ace first.
		expect(within(screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })).getByRole("heading", { name: "Gold Ship" })).toBeInTheDocument()
		expect(within(screen.getByRole("region", { name: "Mile · Slot 3" })).getByRole("button", { name: "Add an uma" })).toBeInTheDocument()
		const column = () => screen.getByRole("region", { name: "Mile · Slot 2" })
		expect(within(column()).getByText("Team Rank").parentElement).toHaveTextContent("10,000")
		// End G counts 70%.
		fireEvent.click(within(column()).getByRole("button", { name: /End/ }))
		expect(within(column()).getByText("Team Rank").parentElement).toHaveTextContent("7,000")
		fireEvent.click(within(column()).getByRole("button", { name: "Make Ace" }))
		const ace = screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })
		expect(within(ace).getByRole("heading", { name: "Oguri Cap" })).toBeInTheDocument()
		fireEvent.click(within(ace).getByRole("button", { name: "Remove" }))
		expect(within(screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })).getByRole("button", { name: "Add an uma" })).toBeInTheDocument()
		// The board has every change.
		fireEvent.click(screen.getByRole("button", { name: "Board" }))
		expect(at()).toBe("board")
		expect(screen.getByRole("button", { name: "Mile slot 1, empty" })).toBeInTheDocument()
		expect(screen.getByRole("button", { name: "Mile slot 2: Gold Ship, End" })).toBeInTheDocument()
	})

	it("opens from the board as a new page, switches races in place, and one Back returns to the board", async () => {
		veterans = [makeVeteran(11, 1), makeVeteran(12, 2)]
		saved = lineup({ mile: [newSlot(1, "pace", 11), null, null], long: [newSlot(2, "end", 12), null, null] })
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Mile slot 1: Oguri Cap, Pace" }))
		const strip = screen.getByRole("navigation", { name: "Races" })
		expect(within(strip).getByRole("link", { name: /^Mile/ })).toHaveAttribute("aria-current", "page")
		fireEvent.click(within(strip).getByRole("link", { name: /^Long/ }))
		expect(at()).toBe("?race=long")
		expect(within(screen.getByRole("region", { name: "Long · Slot 1 · Ace" })).getByRole("heading", { name: "Gold Ship" })).toBeInTheDocument()
		fireEvent.click(within(screen.getByRole("navigation", { name: "Races" })).getByRole("link", { name: /^Dirt/ }))
		// The strip replaced its entries, so the browser's Back skips them.
		browserBack()
		expect(at()).toBe("board")
		expect(screen.getByRole("button", { name: "Mile slot 1: Oguri Cap, Pace" })).toBeInTheDocument()
	})

	it("opens from a link, and its Board button swaps it for the board", async () => {
		veterans = [makeVeteran(11, 1)]
		saved = lineup({ dirt: [newSlot(1, "pace", 11), null, null] })
		show("/app/team-trials?race=dirt")
		expect(await screen.findByRole("region", { name: "Dirt · Slot 1 · Ace" })).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Board" }))
		expect(at()).toBe("board")
		expect(screen.getByRole("button", { name: "Dirt slot 1: Oguri Cap, Pace" })).toBeInTheDocument()
	})

	it("reads an unknown race as the board", async () => {
		show("/app/team-trials?race=turf")
		expect(await screen.findByRole("button", { name: "Sprint slot 1, empty" })).toBeInTheDocument()
		expect(screen.queryByRole("navigation", { name: "Races" })).not.toBeInTheDocument()
	})

	it("leaves the page for the board from the Lineup tab", async () => {
		veterans = [makeVeteran(11, 1)]
		saved = lineup({ dirt: [newSlot(1, "pace", 11), null, null] })
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Dirt slot 1: Oguri Cap, Pace" }))
		fireEvent.click(screen.getByRole("tab", { name: "Lineup" }))
		expect(at()).toBe("board")
		expect(screen.getByRole("button", { name: "Dirt slot 1: Oguri Cap, Pace" })).toBeInTheDocument()
	})

	it("gives a phone one runner at a time, starting on the one tapped", async () => {
		veterans = [makeVeteran(11, 1), makeVeteran(12, 2)]
		saved = lineup({ mile: [newSlot(1, "pace", 11), newSlot(2, "end", 12), null] })
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Mile slot 2: Gold Ship, End" }))
		const tabs = screen.getByRole("tablist", { name: "Mile runners" })
		expect(within(tabs).getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Oguri Cap", "Gold Ship", "Slot 3"])
		expect(within(tabs).getByRole("tab", { name: "Gold Ship" })).toHaveAttribute("aria-selected", "true")
		// The stylesheet shows only the column marked shown, under 768px.
		expect(screen.getByRole("region", { name: "Mile · Slot 2" })).toHaveAttribute("data-shown")
		expect(screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })).not.toHaveAttribute("data-shown")
		fireEvent.click(within(tabs).getByRole("tab", { name: "Oguri Cap" }))
		expect(screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })).toHaveAttribute("data-shown")
		expect(screen.getByRole("region", { name: "Mile · Slot 2" })).not.toHaveAttribute("data-shown")
	})

	it("draws her deck and parents from her game data, read only", async () => {
		veterans = [makeVeteran(11, 1), makeVeteran(12, 2, { source: "manual", has_game_data: false })]
		gameData[11] = {
			factor_info_array: [],
			support_card_list: [
				{ position: 1, support_card_id: 30028, limit_break_count: 4 },
				{ position: 2, support_card_id: 30034, limit_break_count: 2 },
			],
			succession_chara_array: [
				{ position_id: 10, card_id: 100701, rank: 18, factor_info_array: [{ factor_id: 103 }] },
				{ position_id: 11, card_id: 104601, rank: 15, factor_info_array: [] },
			],
		}
		saved = lineup({ mile: [newSlot(1, "pace", 11), newSlot(2, "end", 12), null] })
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Mile slot 1: Oguri Cap, Pace" }))
		const ace = screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })
		expect(await within(ace).findByAltText("Kitasan Black (Fire at My Heels), MLB")).toBeInTheDocument()
		expect(within(ace).getByAltText("Super Creek (Piece of Mind), LB2")).toBeInTheDocument()
		// Her parent with her grade and blue spark, and the parent's own parent under her.
		expect(within(ace).getByText("Gold Ship")).toBeInTheDocument()
		expect(within(ace).getByText(/^Parent · [A-Z]/)).toBeInTheDocument()
		expect(within(ace).getByText("Speed")).toBeInTheDocument()
		expect(within(ace).getByText("Smart Falcon")).toBeInTheDocument()
		// A hand entry has no game data to read, and draws nothing: no "Deck" over a blank.
		expect(within(screen.getByRole("region", { name: "Mile · Slot 2" })).queryByRole("heading", { name: "Deck" })).not.toBeInTheDocument()
	})

	it("settles to a plain line when an imported veteran came with no game data", async () => {
		// The import takes `game_data: null`: her record loads, and has no deck to read.
		veterans = [makeVeteran(11, 1)]
		gameData[11] = null
		saved = lineup({ mile: [newSlot(1, "pace", 11), null, null] })
		show("/app/team-trials?race=mile")
		const ace = await screen.findByRole("region", { name: "Mile · Slot 1 · Ace" })
		// Once her record is in, nothing spins and nothing is drawn.
		await waitFor(() => expect(within(ace).queryAllByText("Loading…")).toHaveLength(0))
		expect(within(ace).queryByRole("heading", { name: "Deck" })).not.toBeInTheDocument()
	})
})

describe("the Score check", () => {
	it("lists what the lineup's letters cost, and a line's button opens that slot's race page", async () => {
		veterans = [makeVeteran(11, 1, { rank_score: 17611, rank_grade: 17, apt: { ...ALL_A, dirt: 6 } })]
		saved = lineup({ dirt: [newSlot(1, "pace", 11), null, null] })
		show()
		const tabs = await screen.findByRole("tablist", { name: "Team Trials" })
		// One letter under A, and fourteen empty slots.
		expect(within(tabs).getByRole("tab", { name: /Score check/ })).toHaveTextContent("15")
		fireEvent.click(within(tabs).getByRole("tab", { name: /Score check/ }))
		const check = screen.getByRole("region", { name: "Score check" })
		const line = within(check).getByText("Oguri Cap is Dirt B").closest("li") as HTMLElement
		expect(line).toHaveTextContent("-1,762")
		expect(within(check).queryByRole("heading", { name: "Skills that cannot fire" })).not.toBeInTheDocument()
		fireEvent.click(within(line).getByRole("button", { name: "Open the slot" }))
		expect(within(tabs).getByRole("tab", { name: /Lineup/ })).toHaveAttribute("aria-selected", "true")
		expect(screen.getByRole("region", { name: "Dirt · Slot 1 · Ace" })).toBeInTheDocument()
	})

	it("says a shared strategy once, as a fact with no button", async () => {
		veterans = [makeVeteran(11, 1), makeVeteran(12, 2)]
		saved = lineup({ mile: [newSlot(1, "pace", 11), newSlot(2, "pace", 12), null] })
		show()
		fireEvent.click(await screen.findByRole("tab", { name: /Score check/ }))
		const line = screen.getByText("Oguri Cap and Gold Ship both run Pace").closest("li") as HTMLElement
		expect(within(line).queryByRole("button")).not.toBeInTheDocument()
	})

	it("shows the score table from the game's own figures, on the tab and behind the (i)", async () => {
		show()
		fireEvent.click(await screen.findByRole("tab", { name: /Score check/ }))
		const table = screen.getByRole("complementary", { name: "What scores in a race" })
		expect(within(table).getByRole("rowheader", { name: "A gold skill" }).parentElement).toHaveTextContent("1,200")
		fireEvent.click(screen.getByRole("tab", { name: /Lineup/ }))
		fireEvent.click(screen.getByRole("button", { name: "What scores in a race" }))
		expect(within(screen.getByRole("dialog", { name: "What scores in a race" })).getByRole("rowheader", { name: "Strong Start" })).toBeInTheDocument()
	})
})

describe("a runner's base score", () => {
	it("adds up her skills on record, no start or position lines, and lists the Ace's bonus with the other bonuses", async () => {
		veterans = [
			makeVeteran(11, 1, {
				skills: [
					{ skill: 501, level: 1 },
					{ skill: 502, level: 1 },
					{ skill: 503, level: 3 },
				],
			}),
		]
		saved = lineup({ mile: [newSlot(1, "pace", 11), null, null] })
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Mile slot 1: Oguri Cap, Pace" }))
		const panel = screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })
		expect(within(panel).getByText("Base score")).toBeInTheDocument()
		expect(within(panel).getByText("Her Unique").closest("li")).toHaveTextContent("Unique, level 3")
		expect(within(panel).getByText("Gold skills").closest("li")).toHaveTextContent("1 × 1,200")
		// Strong Start and Good Positioning are not listed (the team, 2026-12-19).
		expect(within(panel).queryByText("Strong Start")).not.toBeInTheDocument()
		expect(within(panel).queryByText("Good Positioning")).not.toBeInTheDocument()
		// "If all activate" is her skills alone, even in the Ace's slot: 2,300 + 1,200 + 500.
		expect(within(panel).getByText("If all activate")).toHaveTextContent("4,000")
		// The Ace's 10% is a bonus (2026-12-20): listed with the Support and Opponent Rating
		// bonuses, never in the base list above the gold band.
		const aceLine = within(panel).getByText("Ace Bonus").closest("li")
		expect(aceLine).toHaveTextContent("10% more")
		expect(aceLine).toHaveTextContent("+400")
		expect(aceLine?.closest("ul")).toBe(within(panel).getByText("Support Bonus").closest("ul"))
		expect(aceLine?.closest("ul")).not.toBe(within(panel).getByText("Gold skills").closest("ul"))
		// The match's bonuses (owner, 2026-12-16): no match file read on this device yet, and a
		// Team Rank from the lineup itself.
		expect(within(panel).getByText("Support Bonus").closest("li")).toHaveTextContent("no match read")
		expect(within(panel).getByText("Opponent Rating Bonus").closest("li")).toHaveTextContent(/about \d+%/)
		expect(within(panel).getByText("With bonuses")).toBeInTheDocument()
		// The white skills open to their names.
		expect(within(panel).queryByText("White Skill")).not.toBeInTheDocument()
		fireEvent.click(within(panel).getByRole("button", { name: /White skills/, expanded: false }))
		expect(within(panel).getByText("White Skill")).toBeInTheDocument()
	})

	it("takes the Support Bonus from the newest stored match that has one", async () => {
		veterans = [makeVeteran(11, 1, { skills: [{ skill: 502, level: 1 }] })]
		saved = lineup({ mile: [newSlot(1, "pace", 11), null, null] })
		const match = (id: number, support: number) => ({
			id, played_at: `2026-12-0${id}T10:00:00Z`, week_start: "2026-12-07", score: 1, victory: 0, races_won: 0, won_races: [], support, class_name: "Class 6", runners: [],
		})
		// The newest file didn't say; the one before it did.
		stored = [match(9, 0), match(8, 1180), match(7, 900)]
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Mile slot 1: Oguri Cap, Pace" }))
		const panel = screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })
		await waitFor(() => expect(within(panel).getByText("Support Bonus").closest("li")).toHaveTextContent(/11\.8/))
	})

	it("says so when her skills are not on record", async () => {
		veterans = [makeVeteran(11, 1, { source: "manual" })]
		saved = lineup({ mile: [null, newSlot(1, "pace", 11), null] })
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Mile slot 2: Oguri Cap, Pace" }))
		expect(within(screen.getByRole("region", { name: "Mile · Slot 2" })).getByText("No skills")).toBeInTheDocument()
	})
})

describe("comparing two veterans", () => {
	it("is offered only against the veteran in the slot, shows both and swaps her in on the player's say", async () => {
		veterans = [makeVeteran(11, 1, { rank_score: 15000 }), makeVeteran(12, 2, { rank_score: 20000, running_style: 4 })]
		saved = lineup({ long: [newSlot(1, "pace", 11), null, null] })
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Long slot 1: Oguri Cap, Pace" }))
		fireEvent.click(within(screen.getByRole("region", { name: "Long · Slot 1 · Ace" })).getByRole("button", { name: "Change uma" }))
		const picker = screen.getByRole("dialog", { name: "Long · Slot 1 · Ace" })
		// One button: Gold Ship's. Oguri Cap is not compared with herself.
		const compare = within(picker).getAllByRole("button", { name: "Compare with Oguri Cap" })
		expect(compare).toHaveLength(1)
		fireEvent.click(compare[0])
		const table = screen.getByRole("table")
		expect(within(table).getByText("In the slot now")).toBeInTheDocument()
		expect(within(table).getByText("On your bench")).toBeInTheDocument()
		expect(within(table).getByRole("rowheader", { name: "Adds to Team Rank" }).parentElement).toHaveTextContent("15,00020,000")
		fireEvent.click(screen.getByRole("button", { name: "Swap her in" }))
		expect(within(screen.getByRole("region", { name: "Long · Slot 1 · Ace" })).getByRole("heading", { name: "Gold Ship" })).toBeInTheDocument()
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
	})

	it("is not offered for an empty slot", async () => {
		veterans = [makeVeteran(11, 1)]
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Long slot 1, empty" }))
		expect(screen.queryByRole("button", { name: /Compare with/ })).not.toBeInTheDocument()
	})
})

describe("the Goal lineup", () => {
	const dirtB = () => {
		veterans = [makeVeteran(11, 1, { rank_score: 17611, rank_grade: 17, apt: { ...ALL_A, dirt: 6 } })]
		saved = lineup({ dirt: [newSlot(1, "pace", 11), null, null] })
	}
	const toGoal = async () => {
		fireEvent.click(within(await screen.findByRole("group", { name: "Lineup" })).getByRole("button", { name: "Goal lineup" }))
	}

	it("starts as the current lineup, with nothing written", async () => {
		dirtB()
		show()
		await toGoal()
		expect(screen.getByRole("button", { name: "Dirt slot 1: Oguri Cap, Pace" })).toBeInTheDocument()
		expect(screen.getByText("0 slots change · 0 still to train")).toBeInTheDocument()
		expect(screen.getByRole("tab", { name: "Goal lineup" })).toHaveAttribute("aria-selected", "true")
		expect(screen.getByRole("button", { name: /Start over from current/ })).toBeDisabled()
		expect(puts).toHaveLength(0)
	})

	it("makes a slot the same uma, stronger: her veteran stays, her target counts at her letters today, and the goal is saved", async () => {
		dirtB()
		show()
		await toGoal()
		fireEvent.click(screen.getByRole("button", { name: "Dirt slot 1: Oguri Cap, Pace" }))
		let panel = screen.getByRole("region", { name: "Dirt · Slot 1 · Ace" })
		const choice = within(panel).getByRole("group", { name: "In the goal" })
		expect(within(choice).getByRole("button", { name: "Same as now" })).toHaveAttribute("aria-pressed", "true")
		fireEvent.click(within(choice).getByRole("button", { name: "Same uma, stronger" }))
		panel = screen.getByRole("region", { name: "Dirt · Slot 1 · Ace" })
		// 17,611 starts at 19,000; Dirt B still counts 90% of it: 17,100.
		expect(within(panel).getByLabelText("Target evaluation")).toHaveValue("19,000")
		expect(within(panel).getByText("now 17,611")).toBeInTheDocument()
		expect(within(panel).getByText("Team Rank").parentElement).toHaveTextContent("17,100")
		// No letters to aim for any more: the target counts at the letters she has.
		expect(within(panel).queryByLabelText("Dirt letter to aim for")).not.toBeInTheDocument()
		browserBack()
		const slot = screen.getByRole("button", { name: "Dirt slot 1: Oguri Cap, Pace" })
		expect(within(slot).getByText("Stronger")).toBeInTheDocument()
		expect(within(slot).getByText("+1,251")).toBeInTheDocument()
		expect(screen.getByText("1 slot changes · 1 still to train")).toBeInTheDocument()
		await waitFor(() => expect(puts).toHaveLength(1), { timeout: 4000 })
		expect(puts[0].kind).toBe("goal")
		// The tag goes out explicitly, and nothing else: no target letters.
		expect(puts[0].races.dirt[0]).toEqual({ uma: 1, style: "pace", trained_uma: 11, target_score: 19000, retrain: true, planned_runner: null })
		// The current lineup is untouched.
		fireEvent.click(within(screen.getByRole("group", { name: "Lineup" })).getByRole("button", { name: "Current lineup" }))
		expect(within(screen.getByRole("button", { name: "Dirt slot 1: Oguri Cap, Pace" })).getByText("15,849")).toBeInTheDocument()
	})

	it("turns the whole team stronger in one press, and starts over after a confirm", async () => {
		veterans = [makeVeteran(11, 1, { rank_score: 15000 }), makeVeteran(12, 2, { rank_score: 20000 })]
		saved = lineup({ mile: [newSlot(1, "pace", 11), newSlot(2, "end", 12), null] })
		show()
		await toGoal()
		fireEvent.click(screen.getByRole("button", { name: /Same team, all stronger/ }))
		// Each target starts at her evaluation, so the figure has not moved.
		expect(screen.getByText("2 slots change · 2 still to train")).toBeInTheDocument()
		expect(screen.getByText("+0")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: /Start over from current/ }))
		const confirm = screen.getByRole("dialog", { name: "Start over from current" })
		fireEvent.click(within(confirm).getByRole("button", { name: "Start over" }))
		expect(screen.getByText("0 slots change · 0 still to train")).toBeInTheDocument()
	})

	it("sends retrain on every slot and drops the target letters a goal was saved with", async () => {
		veterans = [makeVeteran(11, 1, { rank_score: 17611 })]
		// As the server sends a goal saved before the letters went: letters stored, a stronger runner tagged.
		const aimed = { ...newSlot(1, "pace", 11), target_score: 19000, retrain: true, target_distance: 8, target_surface: 8, target_style: 8 }
		saved = {
			current: lineup({ mile: [newSlot(1, "pace", 11), null, null] }).current,
			goal: { kind: "goal", updated_at: "2026-12-14T00:00:00Z", races: { ...emptyRaces(), mile: [aimed, { ...newSlot(2, "end"), target_score: 15000 }, null] } },
		}
		show()
		await toGoal()
		// Any edit saves the whole goal: make Gold Ship the Mile's Ace.
		fireEvent.click(screen.getByRole("button", { name: "Mile slot 2: Gold Ship, End" }))
		fireEvent.click(within(screen.getByRole("region", { name: "Mile · Slot 2" })).getByRole("button", { name: "Make Ace" }))
		await waitFor(() => expect(puts).toHaveLength(1), { timeout: 4000 })
		expect(puts[0].races.mile.slice(0, 2)).toEqual([
			{ uma: 2, style: "end", trained_uma: null, target_score: 15000, retrain: false, planned_runner: null },
			{ uma: 1, style: "pace", trained_uma: 11, target_score: 19000, retrain: true, planned_runner: null },
		])
	})

	it("offers Same as now and Stronger only where the current lineup has someone to keep", async () => {
		veterans = [makeVeteran(11, 1)]
		saved = {
			current: lineup({ mile: [newSlot(1, "pace", 11), null, null] }).current,
			goal: { kind: "goal", updated_at: "2026-12-14T00:00:00Z", races: { ...emptyRaces(), mile: [newSlot(1, "pace", 11), newSlot(2, "end"), null] } },
		}
		show()
		await toGoal()
		fireEvent.click(screen.getByRole("button", { name: "Mile slot 2: Gold Ship, End" }))
		const choice = within(screen.getByRole("region", { name: "Mile · Slot 2" })).getByRole("group", { name: "In the goal" })
		expect(within(choice).getByRole("button", { name: "Someone else" })).toHaveAttribute("aria-pressed", "true")
		expect(within(choice).getByRole("button", { name: "Same as now" })).toBeDisabled()
		expect(within(choice).getByRole("button", { name: "Same uma, stronger" })).toBeDisabled()
	})
})

describe("Train next", () => {
	it("names each race's weakest place as a Team Rank gap, with the level said once", async () => {
		veterans = [makeVeteran(11, 1, { rank_score: 20000 }), makeVeteran(12, 2, { rank_score: 16000 })]
		saved = lineup({ long: [newSlot(1, "pace", 11), newSlot(2, "end", 12), null] })
		show()
		const tab = await screen.findByRole("tab", { name: "Train next" })
		// Every race has an empty place: five gaps.
		await waitFor(() => expect(tab).toHaveTextContent("5 slots"))
		fireEvent.click(tab)
		expect(screen.getByRole("heading", { name: "Weakest slots" })).toBeInTheDocument()
		// The level is (20,000 + 16,000) / 2 = 18,000, said once above the cards.
		expect(screen.getByText("Top 2 average").parentElement).toHaveTextContent("Top 2 average18,000")
		const long = screen.getByRole("region", { name: "Long, slot 3" })
		expect(within(long).getByText("+18,000")).toBeInTheDocument()
		expect(within(long).getByText("Empty")).toBeInTheDocument()
		expect(within(long).queryByText(/average/)).not.toBeInTheDocument()
	})

	it("lists umas by one letter at a time, out on Global or due soon to start", async () => {
		veterans = [makeVeteran(11, 1, { rank_score: 20000 }), makeVeteran(12, 2, { rank_score: 16000 })]
		saved = lineup({ long: [newSlot(1, "pace", 11), newSlot(2, "end", 12), null] })
		show()
		fireEvent.click(await screen.findByRole("tab", { name: "Train next" }))
		const long = screen.getByRole("region", { name: "Long, slot 3" })
		// Long first. Smart Falcon starts with Turf E and Long A: listed, where both letters kept her out.
		// Agnes Tachyon is not on Global and on no banner, so the default leaves her out.
		expect(within(long).getByRole("button", { name: "Long A or better" })).toHaveAttribute("aria-pressed", "true")
		expect(within(long).getByText("Smart Falcon")).toBeInTheDocument()
		expect(within(long).queryByText("Agnes Tachyon")).not.toBeInTheDocument()
		// The other letter, on its own: nobody off the team starts at Turf A.
		fireEvent.click(within(long).getByRole("button", { name: "Turf A or better" }))
		expect(within(long).getByText("None that aren't on the team already")).toBeInTheDocument()
		// All: the JP-only uma, tagged.
		fireEvent.click(within(long).getByRole("button", { name: "Long A or better" }))
		fireEvent.change(screen.getByRole("combobox", { name: "Show" }), { target: { value: "all" } })
		expect(within(long).getByText("Agnes Tachyon").parentElement).toHaveTextContent("JP only")
	})

	it("asks for a veteran with an evaluation when there is no level to measure against", async () => {
		show()
		fireEvent.click(await screen.findByRole("tab", { name: "Train next" }))
		expect(screen.getByText(/Add a veteran with an evaluation/)).toBeInTheDocument()
	})
})

describe("the Weekly log", () => {
	const logged = (over: Partial<TrialsWeek> = {}): TrialsWeek => ({
		week_start: "2026-12-07", class_name: "Class 6", best_score: 512640, races_won: 5, matches: 5,
		top_uma: 1, top_score: 43110, ended: "", updated_at: "2026-12-08T00:00:00Z", ...over,
	})

	it("lists each week's best match, and the tab carries this week's", async () => {
		weeks = [logged({ week_start: THIS_WEEK, best_score: 498200, races_won: 3, matches: 2 }), logged({ ended: "stayed" })]
		show()
		const tab = await screen.findByRole("tab", { name: "Weekly log" })
		await waitFor(() => expect(tab).toHaveTextContent("498,200"))
		fireEvent.click(tab)
		const rows = within(screen.getByRole("table")).getAllByRole("row")
		// The running week first: it says Running, and has no "ended" to set.
		expect(rows[1]).toHaveTextContent("2026/12/14Class 6498,2003 of 52Oguri Cap43,110Running")
		expect(within(rows[2]).getByRole("combobox", { name: "How the week of 2026/12/7 ended" })).toHaveValue("stayed")
		expect(rows[2]).toHaveTextContent("Stayed in Class 6")
	})

	it("says so when nothing is logged, and adds a first match by hand", async () => {
		saved = lineup({ long: [newSlot(1, "pace"), null, null] })
		show()
		const tab = await screen.findByRole("tab", { name: "Weekly log" })
		await waitFor(() => expect(tab).toHaveTextContent("No match"))
		fireEvent.click(tab)
		expect(await screen.findByText("No weeks logged yet.")).toBeInTheDocument()

		fireEvent.click(screen.getByRole("button", { name: "Add a match" }))
		const window = screen.getByRole("dialog", { name: "Add a match" })
		// Nothing to add until the match has points.
		expect(within(window).getByRole("button", { name: "Add match" })).toBeDisabled()
		// The account's class is the default, and the lineup's umas are who can be the top runner.
		expect(within(window).getByRole("combobox", { name: "Class" })).toHaveValue("Class 6")
		fireEvent.change(within(window).getByRole("textbox", { name: "Match points" }), { target: { value: "512,640" } })
		fireEvent.change(within(window).getByRole("combobox", { name: "Races won" }), { target: { value: "4" } })
		fireEvent.change(within(window).getByRole("combobox", { name: "Top runner" }), { target: { value: "1" } })
		fireEvent.change(within(window).getByRole("textbox", { name: "Her points" }), { target: { value: "43110" } })
		fireEvent.click(within(window).getByRole("button", { name: "Add match" }))

		await waitFor(() => expect(weekCalls).toHaveLength(1))
		expect(weekCalls[0]).toEqual({
			method: "PUT", week: THIS_WEEK,
			row: { class_name: "Class 6", best_score: 512640, races_won: 4, matches: 1, top_uma: 1, top_score: 43110, ended: "" },
		})
		// The window closes, and the row and the tab's figure come from the save's answer.
		await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add a match" })).not.toBeInTheDocument())
		expect(within(screen.getByRole("table")).getByText("512,640")).toBeInTheDocument()
		expect(screen.getByRole("tab", { name: "Weekly log" })).toHaveTextContent("512,640")
	})

	it("counts a lower match without replacing the week's best, and says so before it is added", async () => {
		weeks = [logged({ week_start: THIS_WEEK, matches: 2 })]
		show()
		fireEvent.click(await screen.findByRole("tab", { name: "Weekly log" }))
		fireEvent.click(await screen.findByRole("button", { name: "Add a match" }))
		const window = screen.getByRole("dialog", { name: "Add a match" })
		// The week has its class already, so the window does not ask for one.
		expect(within(window).queryByRole("combobox", { name: "Class" })).not.toBeInTheDocument()
		fireEvent.change(within(window).getByRole("textbox", { name: "Match points" }), { target: { value: "480000" } })
		expect(within(window).getByText("The week's best stays 512,640.")).toBeInTheDocument()
		fireEvent.click(within(window).getByRole("button", { name: "Add match" }))
		await waitFor(() => expect(weekCalls).toHaveLength(1))
		expect(weekCalls[0].row).toMatchObject({ best_score: 512640, races_won: 5, matches: 3, top_uma: 1 })
	})

	it("marks how a finished week ended, and removes a week", async () => {
		weeks = [logged({ class_name: "Class 5" })]
		show()
		fireEvent.click(await screen.findByRole("tab", { name: "Weekly log" }))
		const ended = await screen.findByRole("combobox", { name: "How the week of 2026/12/7 ended" })
		expect(within(ended).getAllByRole("option").map((option) => option.textContent)).toEqual([
			"Not set", "Up to Class 6", "Stayed in Class 5", "Down to Class 4",
		])
		fireEvent.change(ended, { target: { value: "up" } })
		await waitFor(() => expect(weekCalls).toHaveLength(1))
		expect(weekCalls[0].row).toMatchObject({ ended: "up", best_score: 512640, matches: 5 })

		fireEvent.click(screen.getByRole("button", { name: "Remove the week of 2026/12/7" }))
		await waitFor(() => expect(weekCalls).toHaveLength(2))
		expect(weekCalls[1]).toEqual({ method: "DELETE", week: "2026-12-07" })
		expect(await screen.findByText("No weeks logged yet.")).toBeInTheDocument()
	})
})

describe("notes", () => {
	const goldShip: TrialsPlannedRunner = {
		...newPlan([], { key: "plan-gold", race: "mile", uma: 2, style: "pace", target_score: 18000 }),
		updated_at: "2026-12-17T00:00:00Z",
		note: "",
	}

	it("keeps a veteran's note on the veteran, saved once the typing stops", async () => {
		veterans = [makeVeteran(11, 1, { note: "Mile ace" })]
		saved = { ...lineup({ mile: [newSlot(1, "pace", 11), null, null] }), planned_runners: [goldShip] }
		show("/app/team-trials?race=mile")
		const column = await screen.findByRole("region", { name: "Mile · Slot 1 · Ace" })
		const box = within(column).getByRole("textbox", { name: "Note" })
		expect(box).toHaveValue("Mile ace")
		fireEvent.focus(box)
		fireEvent.change(box, { target: { value: "Mile ace\nRetrain with more Wit" } })
		// Not at every keystroke: a veteran's save is a request of its own.
		expect(veteranPatches).toHaveLength(0)
		await waitFor(() => expect(veteranPatches).toHaveLength(1), { timeout: 2000 })
		expect(veteranPatches[0]).toEqual({ id: 11, body: { note: "Mile ace\nRetrain with more Wit" } })
		// Leaving the box has nothing more to send.
		fireEvent.blur(box)
		expect(veteranPatches).toHaveLength(1)
	})

	it("sends a veteran's note on leaving the box, without waiting", async () => {
		veterans = [makeVeteran(11, 1, { note: "" })]
		saved = lineup({ mile: [newSlot(1, "pace", 11), null, null] })
		show("/app/team-trials?race=mile")
		const column = await screen.findByRole("region", { name: "Mile · Slot 1 · Ace" })
		const box = within(column).getByRole("textbox", { name: "Note" })
		fireEvent.focus(box)
		fireEvent.change(box, { target: { value: "Pace only" } })
		fireEvent.blur(box)
		await waitFor(() => expect(veteranPatches).toEqual([{ id: 11, body: { note: "Pace only" } }]))
	})

	it("keeps a planned uma's note on her plan, saved with the plan", async () => {
		veterans = [makeVeteran(11, 1, { note: "" })]
		saved = { ...lineup({ mile: [newSlot(1, "pace", 11), null, null] }), planned_runners: [goldShip] }
		show("/app/team-trials?race=mile")
		const bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })
		fireEvent.change(within(bench).getByRole("textbox", { name: "Note" }), { target: { value: "Borrow a Wit card" } })
		await waitFor(() => expect(planPuts).toHaveLength(1), { timeout: 4000 })
		expect(planPuts[0]).toEqual({
			key: "plan-gold",
			body: { race: "mile", uma: 2, style: "pace", target_score: 18000, cards: [], parents: [], note: "Borrow a Wit card" },
		})
		expect(veteranPatches).toHaveLength(0)
	})

	it("makes a bare plan slot a planned runner on her first note", async () => {
		veterans = [makeVeteran(11, 1, { note: "" })]
		saved = lineup({ mile: [newSlot(2, "end"), null, null] })
		show("/app/team-trials?race=mile")
		const column = await screen.findByRole("region", { name: "Mile · Slot 1 · Ace" })
		const box = within(column).getByRole("textbox", { name: "Note" })
		fireEvent.focus(box)
		fireEvent.change(box, { target: { value: "E" } })
		fireEvent.change(within(column).getByRole("textbox", { name: "Note" }), { target: { value: "End only" } })
		await waitFor(() => expect(puts).toHaveLength(1), { timeout: 4000 })
		const key = planPuts.at(-1)?.key
		expect(planPuts.at(-1)?.body).toMatchObject({ race: "mile", uma: 2, style: "end", note: "End only" })
		expect(puts[0].races.mile[0]).toMatchObject({ uma: 2, planned_runner: key })
		// The box stayed the same box through the plan's making: what was typed is all there.
		expect(within(column).getByRole("textbox", { name: "Note" })).toHaveValue("End only")
	})

	it("offers the note on a new account's first plan without a reload, and saves it under her plan's key", async () => {
		// Nothing on record: no veteran, no plan, no lineup.
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Mile slot 1, empty" }))
		fireEvent.click(within(screen.getByRole("dialog", { name: "Mile · Slot 1 · Ace" })).getByRole("button", { name: /Gold Ship/ }))
		fireEvent.click(screen.getByRole("button", { name: /^Mile slot 1: Gold Ship/ }))
		const column = () => screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })
		expect(within(column()).getByRole("textbox", { name: "Note" })).toBeInTheDocument()
		// Her first target makes her plan, and the box stays through its save.
		fireEvent.change(within(column()).getByLabelText("Target evaluation"), { target: { value: "18000" } })
		await waitFor(() => expect(puts).toHaveLength(1), { timeout: 4000 })
		const key = planPuts[0].key
		const box = within(column()).getByRole("textbox", { name: "Note" })
		fireEvent.focus(box)
		fireEvent.change(box, { target: { value: "Borrow a Wit card" } })
		await waitFor(() => expect(planPuts).toHaveLength(2), { timeout: 4000 })
		expect(planPuts[1].key).toBe(key)
		expect(planPuts[1].body).toMatchObject({ race: "mile", uma: 2, target_score: 18000, note: "Borrow a Wit card" })
		expect(puts[0].races.mile[0]).toMatchObject({ uma: 2, planned_runner: key })
	})

	it("says a first plan's note wasn't kept when the API is older than notes, and takes the box away", async () => {
		apiKeepsNotes = false
		const error = vi.spyOn(toast, "error")
		saved = lineup({ mile: [newSlot(2, "end"), null, null] })
		show("/app/team-trials?race=mile")
		const column = await screen.findByRole("region", { name: "Mile · Slot 1 · Ace" })
		const box = within(column).getByRole("textbox", { name: "Note" })
		fireEvent.focus(box)
		fireEvent.change(box, { target: { value: "End only" } })
		await waitFor(() => expect(planPuts).toHaveLength(1), { timeout: 4000 })
		await waitFor(() => expect(error).toHaveBeenCalledWith("Your note wasn't saved. Notes aren't available here yet."))
		expect(within(column).queryByRole("textbox", { name: "Note" })).not.toBeInTheDocument()
		error.mockRestore()
	})

	it("draws no note for an API that keeps none, and sends none", async () => {
		apiKeepsNotes = false
		veterans = [makeVeteran(11, 1)]
		const { note: _note, ...older } = goldShip
		saved = { ...lineup({ mile: [newSlot(1, "pace", 11), null, null] }), planned_runners: [older] }
		show("/app/team-trials?race=mile")
		const bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })
		expect(screen.queryByRole("textbox", { name: "Note" })).not.toBeInTheDocument()
		fireEvent.change(within(bench).getByLabelText("Target evaluation"), { target: { value: "20000" } })
		await waitFor(() => expect(planPuts).toHaveLength(1), { timeout: 4000 })
		expect(planPuts[0].body).not.toHaveProperty("note")
	})

	it("keeps a note on each week of the log, and how a week ended never carries it", async () => {
		weeks = [{
			week_start: "2026-12-07", class_name: "Class 6", best_score: 512640, races_won: 5, matches: 5,
			top_uma: 1, top_score: 43110, ended: "", updated_at: "2026-12-08T00:00:00Z", note: "Pace heavy week",
		}]
		show()
		fireEvent.click(await screen.findByRole("tab", { name: "Weekly log" }))
		const box = await screen.findByRole("textbox", { name: "Note on the week of 2026/12/7" })
		expect(box).toHaveValue("Pace heavy week")
		const ended = screen.getByRole("combobox", { name: "How the week of 2026/12/7 ended" })
		fireEvent.change(ended, { target: { value: "stayed" } })
		await waitFor(() => expect(weekCalls).toHaveLength(1))
		expect(weekCalls[0].row).not.toHaveProperty("note")
		// The saved row is back, its note kept.
		await waitFor(() => expect(ended).toHaveValue("stayed"))
		expect(box).toHaveValue("Pace heavy week")
		fireEvent.focus(box)
		fireEvent.change(box, { target: { value: "Pace heavy week, Ace on End" } })
		fireEvent.blur(box)
		await waitFor(() => expect(weekCalls).toHaveLength(2))
		expect(weekCalls[1]).toEqual({
			method: "PUT",
			week: "2026-12-07",
			row: { class_name: "Class 6", best_score: 512640, races_won: 5, matches: 5, top_uma: 1, top_score: 43110, ended: "stayed", note: "Pace heavy week, Ace on End" },
		})
	})
})

describe("planned runners", () => {
	/** Gold Ship planned for the Mile on Pace, aiming at 18,000. */
	const goldShip: TrialsPlannedRunner = { ...newPlan([], { key: "plan-gold", race: "mile", uma: 2, style: "pace", target_score: 18000 }), updated_at: "2026-12-17T00:00:00Z" }
	const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
	const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

	it("counts the letters her parents' pinks start her at, on the board and her column", async () => {
		// Smart Falcon (Turf E) planned for the Mile at 10,000: a borrowed parent typed Turf 3★ and an outfit-only one.
		const falcon: TrialsPlannedRunner = {
			...newPlan([], { key: "plan-falcon", race: "mile", uma: 3, style: "pace", target_score: 10000 }),
			updated_at: "2026-12-17T00:00:00Z",
			parents: [{ position: 1, uma: 1, trained_uma: null, sparks: [1103] }, { position: 2, uma: 2, trained_uma: null, sparks: [] }],
		}
		saved = {
			current: null,
			goal: { kind: "goal", updated_at: "2026-12-14T00:00:00Z", races: { ...emptyRaces(), mile: [planSlot(falcon), null, null] } },
			planned_runners: [falcon],
		}
		show()
		fireEvent.click(within(await screen.findByRole("group", { name: "Lineup" })).getByRole("button", { name: "Goal lineup" }))
		// Turf E (50%) would be 5,000; 3 stars start her at D (60%).
		await waitFor(() => expect(screen.getByTitle("What Mile adds to Team Rank")).toHaveTextContent("6,000"))
		fireEvent.click(screen.getByRole("button", { name: /^Mile slot 1: Smart Falcon/ }))
		const column = screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })
		expect(within(column).getByText("Team Rank").parentElement).toHaveTextContent("6,000")
	})

	it("counts a Stronger runner's starting letters, her copied parents bringing all six legacies' pinks", async () => {
		// Smart Falcon (outfit Turf E) finished her career at Turf A. Retrained for the Mile at 10,000 on a plan
		// copied from her veteran: Oguri Cap and Gold Ship, stored as bare outfits.
		veterans = [makeVeteran(13, 3, { rank_score: 9000 })]
		gameData = {
			13: {
				succession_chara_array: [
					// Oguri Cap: Turf 2★, and her own parent Turf 2★. Gold Ship: nothing pink.
					{ position_id: 10, card_id: 100101, factor_info_array: [{ factor_id: 1102 }] },
					{ position_id: 11, card_id: 100301, factor_info_array: [{ factor_id: 1102 }] },
					{ position_id: 20, card_id: 100701, factor_info_array: [{ factor_id: 103 }] },
				],
			},
		}
		const retrain: TrialsPlannedRunner = {
			...newPlan([], { key: "plan-retrain", race: "mile", uma: 3, style: "pace", target_score: 10000 }),
			updated_at: "2026-12-17T00:00:00Z",
			parents: [{ position: 1, uma: 1, trained_uma: null, sparks: [] }, { position: 2, uma: 2, trained_uma: null, sparks: [] }],
		}
		saved = {
			...lineup({ mile: [newSlot(3, "pace", 13), null, null] }),
			goal: {
				kind: "goal",
				updated_at: "2026-12-14T00:00:00Z",
				races: { ...emptyRaces(), mile: [{ ...newSlot(3, "pace", 13), retrain: true, planned_runner: "plan-retrain" }, null, null] },
			},
			planned_runners: [retrain],
		}
		show()
		fireEvent.click(within(await screen.findByRole("group", { name: "Lineup" })).getByRole("button", { name: "Goal lineup" }))
		// Turf 4★ over the two legacies of parent 1's side: E up two, to C (70%). Her finished Turf A would say 10,000.
		await waitFor(() => expect(screen.getByTitle("What Mile adds to Team Rank")).toHaveTextContent("7,000"))
		fireEvent.click(screen.getByRole("button", { name: /^Mile slot 1: Smart Falcon/ }))
		const column = screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })
		expect(within(column).getByText("Team Rank").parentElement).toHaveTextContent("7,000")
		// Her pink chip says the same letters her figure reads, and her copied parents are no bare outfits.
		const stars = within(column).getByRole("list", { name: "Stars from her parents" })
		expect(stars).toHaveTextContent("Turf4★E→C")
		// Oguri Cap's card is the one her veteran's column draws: her own sparks.
		expect(parentCard(column, "Parent 1: Oguri Cap")).toHaveTextContent(/Turf★★/)
		expect(parentCard(column, "Parent 1: Oguri Cap")).not.toHaveTextContent("Outfit only")
		expect(parentCard(column, "Parent 2: Gold Ship")).not.toHaveTextContent("Outfit only")
	})

	it("sits on the race page's bench beside the runners, and a new one is added from the umas", async () => {
		veterans = [makeVeteran(11, 1)]
		saved = { ...lineup({ mile: [newSlot(1, "pace", 11), null, null] }), planned_runners: [goldShip] }
		show("/app/team-trials?race=mile")
		const bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })
		expect(within(bench).getByLabelText("Target evaluation")).toHaveValue("18,000")
		expect(within(bench).getByText("Team Rank").parentElement).toHaveTextContent("18,000")
		fireEvent.click(screen.getByRole("button", { name: "Plan an uma" }))
		const picker = screen.getByRole("dialog", { name: "Mile · Plan an uma" })
		fireEvent.click(within(picker).getByRole("button", { name: /Smart Falcon/ }))
		expect(screen.queryByRole("dialog", { name: "Mile · Plan an uma" })).not.toBeInTheDocument()
		expect(await screen.findByRole("region", { name: "Smart Falcon, planned for Mile" })).toBeInTheDocument()
		await waitFor(() => expect(planPuts).toHaveLength(1), { timeout: 4000 })
		expect(planPuts[0].key).toMatch(UUID)
		expect(planPuts[0].body).toEqual({ race: "mile", uma: 3, style: expect.any(String), target_score: null, cards: [], parents: [] })
		// On the bench, on no slot: no lineup is saved.
		expect(puts).toHaveLength(0)
	})

	it("changes her strategy and target on the plan, which a PUT saves whole", async () => {
		veterans = [makeVeteran(11, 1)]
		saved = { ...lineup({ mile: [newSlot(1, "pace", 11), null, null] }), planned_runners: [{ ...goldShip, cards: [{ slot: 1, support_card: 901 }] }] }
		show("/app/team-trials?race=mile")
		const bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })
		fireEvent.change(within(bench).getByLabelText("Target evaluation"), { target: { value: "20000" } })
		fireEvent.click(within(bench).getByRole("button", { name: /End/ }))
		await waitFor(() => expect(planPuts).toHaveLength(1), { timeout: 4000 })
		// Gold Ship's End is S: 20,000 x 102%. Her deck rides along so the PUT never wipes it.
		expect(within(bench).getByText("Team Rank").parentElement).toHaveTextContent("20,400")
		expect(planPuts[0]).toEqual({ key: "plan-gold", body: { race: "mile", uma: 2, style: "end", target_score: 20000, cards: [{ slot: 1, support_card: 901 }], parents: [] } })
	})

	it("makes a bare plan slot a planned runner on its first target, and saves her before the lineup that names her", async () => {
		veterans = [makeVeteran(11, 1)]
		saved = lineup({ mile: [newSlot(2, "end"), null, null] })
		let release = () => undefined as void
		planGate = new Promise<void>((resolve) => {
			release = resolve
		})
		show("/app/team-trials?race=mile")
		const column = await screen.findByRole("region", { name: "Mile · Slot 1 · Ace" })
		fireEvent.change(within(column).getByLabelText("Target evaluation"), { target: { value: "19000" } })
		await waitFor(() => expect(planPuts).toHaveLength(1), { timeout: 4000 })
		const key = planPuts[0].key
		expect(key).toMatch(UUID)
		expect(planPuts[0].body).toMatchObject({ race: "mile", uma: 2, style: "end", target_score: 19000 })
		// The plan's PUT is still on the wire: the lineup that names her waits.
		await wait(300)
		expect(puts).toHaveLength(0)
		release()
		await waitFor(() => expect(puts).toHaveLength(1))
		expect(writes).toEqual([`plan ${key}`, "lineup current"])
		expect(puts[0].races.mile[0]).toEqual({ uma: 2, style: "end", trained_uma: null, target_score: null, retrain: false, planned_runner: key })
		// She is on the lineup, so not on the bench.
		expect(screen.queryByRole("region", { name: "Gold Ship, planned for Mile" })).not.toBeInTheDocument()
	})

	it("puts one of the race's plans on the Goal board from the picker", async () => {
		veterans = [makeVeteran(11, 1)]
		saved = { ...lineup({ mile: [newSlot(1, "pace", 11), null, null] }), planned_runners: [goldShip] }
		show()
		fireEvent.click(within(await screen.findByRole("group", { name: "Lineup" })).getByRole("button", { name: "Goal lineup" }))
		fireEvent.click(screen.getByRole("button", { name: "Mile slot 2, empty" }))
		const picker = screen.getByRole("dialog", { name: "Mile · Slot 2" })
		fireEvent.click(within(picker).getByRole("tab", { name: /Plan ahead/ }))
		const plans = within(picker).getByRole("heading", { name: "Mile plans" }).nextElementSibling as HTMLElement
		fireEvent.click(within(plans).getByRole("button", { name: /Gold Ship/ }))
		expect(screen.getByRole("button", { name: "Mile slot 2: Gold Ship, Pace" })).toBeInTheDocument()
		await waitFor(() => expect(puts).toHaveLength(1), { timeout: 4000 })
		expect(puts[0].kind).toBe("goal")
		expect(puts[0].races.mile[1]).toEqual({ ...planSlot(goldShip) })
		// The plan was saved already: nothing to PUT for her.
		expect(planPuts).toHaveLength(0)
	})

	it("gives a bench plan a deck and two parents, and never offers a parent the server would refuse", async () => {
		veterans = [
			makeVeteran(11, 1, { has_game_data: true }),
			makeVeteran(12, 3),
			// Gold Ship's own veteran: she can't be her own parent.
			makeVeteran(13, 2),
		]
		// Oguri Cap passes on her Speed spark and her parent's: 3 + 3 stars.
		gameData = { 11: { factor_info_array: [{ factor_id: 103 }], succession_chara_array: [{ position_id: 10, card_id: 104601, factor_info_array: [{ factor_id: 103 }] }] } }
		saved = { ...lineup({}), planned_runners: [goldShip] }
		show("/app/team-trials?race=mile")
		const bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })

		fireEvent.click(within(bench).getByRole("button", { name: "Add card 1" }))
		const cards = screen.getByRole("dialog", { name: "Card 1 for Gold Ship" })
		fireEvent.click(within(cards).getByRole("button", { name: /Kitasan Black/ }))
		expect(screen.queryByRole("dialog", { name: "Card 1 for Gold Ship" })).not.toBeInTheDocument()
		expect(within(bench).getByRole("button", { name: "Card 1: Kitasan Black (Fire at My Heels)" })).toBeInTheDocument()

		fireEvent.click(within(bench).getByRole("button", { name: "Add parent 1" }))
		let parents = screen.getByRole("dialog", { name: "Gold Ship · Parent 1" })
		expect(within(parents).queryByRole("button", { name: /Gold Ship/ })).not.toBeInTheDocument()
		fireEvent.click(within(parents).getByRole("button", { name: /Oguri Cap/ }))
		fireEvent.click(within(bench).getByRole("button", { name: "Add parent 2" }))
		parents = screen.getByRole("dialog", { name: "Gold Ship · Parent 2" })
		// Oguri Cap is parent 1 already, so neither list offers her again (the two parents are never one character).
		expect(within(parents).queryByRole("button", { name: /Oguri Cap/ })).not.toBeInTheDocument()
		fireEvent.click(within(parents).getByRole("tab", { name: /Any uma/ }))
		expect(within(parents).queryByRole("button", { name: /Oguri Cap/ })).not.toBeInTheDocument()
		expect(within(parents).queryByRole("button", { name: /Gold Ship/ })).not.toBeInTheDocument()
		fireEvent.click(within(parents).getByRole("button", { name: /Smart Falcon/ }))

		expect(parentCard(bench, "Parent 2: Smart Falcon")).toHaveTextContent("Outfit only")
		const stars = await within(bench).findByRole("list", { name: "Stars from her parents" })
		expect(stars).toHaveTextContent("Speed6★")
		await waitFor(() => expect(planPuts.length).toBeGreaterThan(0), { timeout: 4000 })
		expect(planPuts.at(-1)?.body).toMatchObject({
			cards: [{ slot: 1, support_card: 901 }],
			// Every parent names her sparks, so the API never keeps a list this page dropped.
			parents: [{ position: 1, uma: 1, trained_uma: 11, sparks: [] }, { position: 2, uma: 3, trained_uma: null, sparks: [] }],
		})
	})

	it("draws a linked parent as a veteran's parent is: her grade, her sparks and her own parents", async () => {
		veterans = [makeVeteran(11, 1, { has_game_data: true, rank_grade: 17, label: "Mile ace" })]
		gameData = { 11: { factor_info_array: [{ factor_id: 1102 }, { factor_id: 103 }], succession_chara_array: [{ position_id: 10, card_id: 104601, factor_info_array: [{ factor_id: 103 }] }] } }
		saved = { ...lineup({}), planned_runners: [{ ...goldShip, parents: [{ position: 1, uma: 1, trained_uma: 11 }] }] }
		show("/app/team-trials?race=mile")
		const bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })

		// Blue before pink, as the game lists them; then her own parent with her blue spark.
		await waitFor(() => expect(parentCard(bench, "Parent 1: Oguri Cap")).toHaveTextContent(/Oguri CapParent · SS · Mile ace.*Speed★★★.*Turf★★.*Smart FalconSpeed ★★★/))
		// The card is pressed as a whole, and nothing sits inside that button.
		expect(within(bench).getByRole("button", { name: "Parent 1: Oguri Cap" }).querySelector("button, ul, div")).toBeNull()
		expect(within(bench).getByRole("button", { name: "Add parent 2" })).toHaveTextContent("Parent 2")
		fireEvent.click(within(bench).getByRole("button", { name: "Parent 1: Oguri Cap" }))
		expect(screen.getByRole("dialog", { name: "Gold Ship · Parent 1" })).toBeInTheDocument()
	})

	it("names every spark of a parent and her own parents with All sparks on, and remembers it", async () => {
		veterans = [makeVeteran(11, 1, { has_game_data: true, rank_grade: 17 })]
		const own = [{ factor_id: 103 }, { factor_id: 2003601 }]
		gameData = { 11: { factor_info_array: own, succession_chara_array: [{ position_id: 10, card_id: 104601, factor_info_array: [...own, { factor_id: 1102 }] }] } }
		saved = { ...lineup({}), planned_runners: [{ ...goldShip, parents: [{ position: 1, uma: 1, trained_uma: 11 }] }] }
		const view = show("/app/team-trials?race=mile")
		let bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })
		await waitFor(() => expect(parentCard(bench, "Parent 1: Oguri Cap")).toHaveTextContent(/Speed★★★.*\+ 1 white spark.*Smart FalconSpeed ★★★/))
		expect(parentCard(bench, "Parent 1: Oguri Cap")).not.toHaveTextContent("Straightaway Adept")

		fireEvent.click(within(bench).getByRole("button", { name: "All sparks" }))
		// Hers, then her own parent's: named, with no count left over and her blue said once.
		expect(parentCard(bench, "Parent 1: Oguri Cap")).toHaveTextContent(/Speed★★★.*Straightaway Adept★.*Smart FalconSpeed★★★.*Turf★★.*Straightaway Adept★/)
		expect(parentCard(bench, "Parent 1: Oguri Cap")).not.toHaveTextContent("white spark")
		// The window's row for her says what she carries.
		fireEvent.click(within(bench).getByRole("button", { name: "Parent 1: Oguri Cap" }))
		const row = within(screen.getByRole("dialog", { name: "Gold Ship · Parent 1" })).getByRole("button", { name: /Oguri Cap/ })
		await waitFor(() => expect(row).toHaveTextContent(/Speed★★★.*\+ 1 white spark$/))

		view.unmount()
		show("/app/team-trials?race=mile")
		bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })
		expect(await within(bench).findByRole("button", { name: "All sparks" })).toHaveAttribute("aria-pressed", "true")
	})

	it("groups race sparks into one entry that opens, on this device's say", async () => {
		veterans = [makeVeteran(11, 1, { has_game_data: true })]
		const races = [{ factor_id: 1000101 }, { factor_id: 1000202 }]
		// Oguri Cap has two race sparks, her own parent one.
		gameData = { 11: { factor_info_array: [{ factor_id: 103 }, ...races], succession_chara_array: [{ position_id: 10, card_id: 104601, factor_info_array: [races[0]] }] } }
		saved = { ...lineup({}), planned_runners: [{ ...goldShip, parents: [{ position: 1, uma: 1, trained_uma: 11 }] }] }
		show("/app/team-trials?race=mile")
		const bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })
		await waitFor(() => expect(parentCard(bench, "Parent 1: Oguri Cap")).toHaveTextContent("+ 2 white sparks"))
		// Nothing to group until every spark is named, and then each race is, to start.
		expect(within(bench).queryByRole("button", { name: "Group races" })).not.toBeInTheDocument()
		fireEvent.click(within(bench).getByRole("button", { name: "All sparks" }))
		expect(within(bench).getAllByText("February S.")).toHaveLength(2)

		fireEvent.click(within(bench).getByRole("button", { name: "Group races" }))
		// Her parent's lone race stays itself: an entry would take the same room.
		expect(within(bench).getAllByText("February S.")).toHaveLength(1)
		expect(within(bench).queryByText("Oka Sho")).not.toBeInTheDocument()
		fireEvent.click(within(bench).getByRole("button", { name: "2 race sparks" }))
		expect(within(bench).getByText("Oka Sho")).toBeInTheDocument()
		expect(localStorage.getItem("uma-lineage-races")).toBe("grouped")
		// The entry is its own press, over the card's: the parent window didn't open.
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
	})

	it("marks a parent added by Partner ID in the window, before a rental", async () => {
		veterans = [makeVeteran(11, 1, { source: "lookup" }), makeVeteran(12, 3, { is_borrowed: true })]
		saved = { ...lineup({}), planned_runners: [goldShip] }
		show("/app/team-trials?race=mile")
		const bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })
		// No parent, nothing to name: no switch.
		expect(within(bench).queryByRole("button", { name: "All sparks" })).not.toBeInTheDocument()
		fireEvent.click(within(bench).getByRole("button", { name: "Add parent 1" }))
		const parents = within(screen.getByRole("dialog", { name: "Gold Ship · Parent 1" }))
		expect(parents.getByRole("button", { name: /Oguri Cap/ })).toHaveTextContent("Partner ID")
		expect(parents.getByRole("button", { name: /Smart Falcon/ })).toHaveTextContent("Borrowed")
	})

	it("shows a linked parent by name and grade when there is no game data of hers", async () => {
		// A hand entry, and a veteran whose record doesn't load (a 404).
		veterans = [makeVeteran(11, 1, { source: "manual", has_game_data: false, rank_grade: 17 }), makeVeteran(12, 3, { has_game_data: true, rank_grade: 17 })]
		saved = { ...lineup({}), planned_runners: [{ ...goldShip, parents: [{ position: 1, uma: 1, trained_uma: 11 }, { position: 2, uma: 3, trained_uma: 12 }] }] }
		show("/app/team-trials?race=mile")
		const bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })
		expect(parentCard(bench, "Parent 1: Oguri Cap")).toHaveTextContent(/^Oguri CapParent · SS$/)
		// Her row says it is loading, then goes, and leaves her name.
		await waitFor(() => expect(parentCard(bench, "Parent 2: Smart Falcon")).toHaveTextContent(/^Smart FalconParent · SS$/), { timeout: 5000 })
	})

	it("types a borrowed parent's sparks, and her stars join the totals", async () => {
		veterans = [makeVeteran(11, 1, { has_game_data: true })]
		// Oguri Cap's veteran passes on Speed 3 + 3 stars.
		gameData = { 11: { factor_info_array: [{ factor_id: 103 }], succession_chara_array: [{ position_id: 10, card_id: 104601, factor_info_array: [{ factor_id: 103 }] }] } }
		const typed: TrialsPlannedRunner = {
			...goldShip,
			parents: [{ position: 1, uma: 1, trained_uma: 11 }, { position: 2, uma: 3, trained_uma: null, sparks: [102, 3203] }],
		}
		saved = { ...lineup({}), planned_runners: [typed] }
		show("/app/team-trials?race=mile")
		const bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })

		const falcon = await within(bench).findByRole("button", { name: "Sparks of parent 2" })
		// Drawn as a veteran's parent's are: a chip each, the stars after the name.
		await waitFor(() => expect(parentCard(bench, "Parent 2: Smart Falcon")).toHaveTextContent(/Speed★★.*Mile★★★/))
		expect(parentCard(bench, "Parent 2: Smart Falcon")).not.toHaveTextContent("Outfit only")
		// A veteran's sparks come from her file: no spark button under her.
		expect(within(bench).queryByRole("button", { name: "Sparks of parent 1" })).not.toBeInTheDocument()
		const stars = await within(bench).findByRole("list", { name: "Stars from her parents" })
		await waitFor(() => expect(stars).toHaveTextContent("Speed8★Mile3★"))

		fireEvent.click(falcon)
		const sparkWindow = screen.getByRole("dialog", { name: "Smart Falcon's sparks" })
		// One stat: Stamina takes Speed's place at the same stars.
		fireEvent.click(within(within(sparkWindow).getByRole("group", { name: "Stat" })).getByRole("button", { name: "Stamina" }))
		fireEvent.click(within(within(sparkWindow).getByRole("group", { name: "Stamina stars" })).getByRole("button", { name: "3 stars" }))
		// Her green is her own unique skill.
		fireEvent.click(within(within(sparkWindow).getByRole("group", { name: "Unique" })).getByRole("button", { name: "Victory Cheer!" }))
		fireEvent.change(within(sparkWindow).getByRole("searchbox"), { target: { value: "straight" } })
		fireEvent.click(within(sparkWindow).getByRole("button", { name: "Straightaway Adept" }))
		fireEvent.click(within(sparkWindow).getByRole("button", { name: "Done" }))

		await waitFor(() => expect(stars).toHaveTextContent("Speed6★Stamina3★Mile3★"))
		expect(parentCard(bench, "Parent 2: Smart Falcon")).toHaveTextContent(/Stamina★★★.*Mile★★★.*Victory Cheer!★★★.*\+ 1 white spark/)
		await waitFor(() => expect(planPuts.at(-1)?.body.parents[1]).toEqual({ position: 2, uma: 3, trained_uma: null, sparks: [3203, 203, 10460103, 2003601] }), { timeout: 4000 })
	})

	it("adds up her affinity with two linked parents, and a bare outfit makes it a floor with no mark", async () => {
		veterans = [makeVeteran(11, 1, { has_game_data: true }), makeVeteran(12, 3, { has_game_data: true })]
		const lineage = (cards: [number, number], wins: [number[], number[]]) => ({
			succession_chara_array: [
				{ position_id: 10, card_id: cards[0], win_saddle_id_array: wins[0] },
				{ position_id: 20, card_id: cards[1], win_saddle_id_array: wins[1] },
			],
		})
		gameData = {
			11: { win_saddle_id_array: [10], ...lineage([100401, 100501], [[10], []]) },
			12: { win_saddle_id_array: [10, 1], ...lineage([100401, 100601], [[], []]) },
		}
		const linked: TrialsPlannedRunner = { ...goldShip, parents: [{ position: 1, uma: 1, trained_uma: 11 }, { position: 2, uma: 3, trained_uma: 12 }] }
		saved = { ...lineup({}), planned_runners: [linked] }
		const view = show("/app/team-trials?race=mile")
		let bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })
		// Five relation sums of 8 (Gold Ship with each parent, the parents together, two trios with 1004),
		// and two shared G1s at 3: the parents', and Oguri Cap's with her first parent. 46, △.
		expect(await within(bench).findByText("Affinity")).toHaveTextContent("Affinity46△")

		view.unmount()
		saved = { ...lineup({}), planned_runners: [{ ...linked, parents: [linked.parents[0], { position: 2, uma: 3, trained_uma: null }] }] }
		show("/app/team-trials?race=mile")
		bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })
		// Smart Falcon as an outfit: her trios and G1s are unknown, so 35 is a floor, and no mark yet.
		expect(await within(bench).findByText("Affinity")).toHaveTextContent(/^Affinity35\+$/)
	})

	it("shows in the parent window what each candidate makes her affinity, and the change", async () => {
		veterans = [
			makeVeteran(11, 1, { has_game_data: true }),
			makeVeteran(12, 3, { has_game_data: true }),
			// Another Smart Falcon veteran, from parents (1005, 1006) in no group with Gold Ship and her, and no G1.
			makeVeteran(14, 3, { has_game_data: true }),
		]
		const lineage = (cards: [number, number], wins: [number[], number[]]) => ({
			succession_chara_array: [
				{ position_id: 10, card_id: cards[0], win_saddle_id_array: wins[0] },
				{ position_id: 20, card_id: cards[1], win_saddle_id_array: wins[1] },
			],
		})
		gameData = {
			11: { win_saddle_id_array: [10], ...lineage([100401, 100501], [[10], []]) },
			12: { win_saddle_id_array: [10, 1], ...lineage([100401, 100601], [[], []]) },
			14: { win_saddle_id_array: [], ...lineage([100501, 100601], [[], []]) },
		}
		const linked: TrialsPlannedRunner = { ...goldShip, parents: [{ position: 1, uma: 1, trained_uma: 11 }, { position: 2, uma: 3, trained_uma: 12 }] }
		saved = { ...lineup({}), planned_runners: [linked] }
		show("/app/team-trials?race=mile")
		const bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })
		await within(bench).findByText("Affinity")
		fireEvent.click(within(bench).getByRole("button", { name: "Parent 2: Smart Falcon" }))
		const parents = screen.getByRole("dialog", { name: "Gold Ship · Parent 2" })
		// The figure as it stands, then each candidate's: 12 is there now (46, no change shown); 14 has
		// no trio with 1004 and no G1 in common with the other parent: 35, 11 less.
		expect(await within(parents).findByText("Affinity", { selector: "p" })).toHaveTextContent("Affinity46△")
		await waitFor(() => expect(within(parents).getByRole("button", { name: /Smart Falcon\s*Affinity\s*35/ })).toHaveTextContent(/35△-11$/))
		expect(within(parents).getByRole("button", { name: /Smart Falcon\s*Affinity\s*46/ })).toHaveTextContent(/46△$/)
		// An outfit's lineage is unknown, so her figure is a floor and no change can be told.
		fireEvent.click(within(parents).getByRole("tab", { name: /Any uma/ }))
		expect(within(parents).getByRole("button", { name: /Smart Falcon/ })).toHaveTextContent(/35\+$/)
	})

	it("filters the parent window's veterans by the game's favorites and finds them by their memo", async () => {
		veterans = [
			// A favorite as an API before the icon sends her: the plain mark.
			makeVeteran(11, 1, { is_locked: true, label: "Mile ace", memo: "Dirt parent" }),
			makeVeteran(12, 3, { is_locked: false, favorite_icon: null, memo: "Spare" }),
			makeVeteran(13, 1, { is_locked: true, favorite_icon: 13 }),
		]
		// Her record, so her row can show what she makes the affinity (no G1s, no lineage on file).
		gameData = { 12: { win_saddle_id_array: [] } }
		saved = { ...lineup({}), planned_runners: [goldShip] }
		show("/app/team-trials?race=mile")
		const bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })
		fireEvent.click(within(bench).getByRole("button", { name: "Add parent 1" }))
		const parents = screen.getByRole("dialog", { name: "Gold Ship · Parent 1" })
		// Her label and the game's memo, both.
		expect(within(parents).getByRole("button", { name: /Oguri Cap.*Favorite.*Mile ace · Dirt parent/ })).toBeInTheDocument()
		expect(within(parents).getAllByRole("button", { name: /Oguri Cap|Smart Falcon/ })).toHaveLength(3)
		// Each favorite's mark: her own icon (asset 13, a file named by the number), else the plain
		// lock from an API that sends none; a veteran that is no favorite has neither.
		const icons = within(parents).getAllByRole("img", { name: "Favorite" })
		expect(icons).toHaveLength(1)
		expect(icons[0]).toHaveAttribute("src", "/team-trials/favorite/13.webp")
		expect(within(parents).getAllByText("Favorite", { selector: ".sr-only" })).toHaveLength(1)
		expect(within(parents).getByRole("button", { name: /Smart Falcon/ })).not.toHaveTextContent("Favorite")
		fireEvent.click(within(parents).getByRole("button", { name: "Favorites" }))
		expect(within(parents).getAllByRole("button", { name: /Oguri Cap|Smart Falcon/ })).toHaveLength(2)
		expect(within(parents).queryByRole("button", { name: /Smart Falcon/ })).not.toBeInTheDocument()
		fireEvent.click(within(parents).getByRole("button", { name: "Favorites" }))
		fireEvent.change(within(parents).getByRole("searchbox"), { target: { value: "spare" } })
		expect(within(parents).getAllByRole("button", { name: /Oguri Cap|Smart Falcon/ })).toHaveLength(1)
		expect(within(parents).getByRole("button", { name: /Smart Falcon/ })).toHaveTextContent("Spare")
		// An empty place: each candidate has a figure, the bar none (nothing there to change from).
		await within(parents).findByRole("button", { name: /Smart Falcon.*Spare.*Affinity/ })
		expect(within(parents).queryByText("Affinity", { selector: "p" })).not.toBeInTheDocument()
	})

	it("reads every linked parent and a Stronger runner's veteran in one request", async () => {
		// Gold Ship's plan links two parents (veterans 11 and 12). Smart Falcon's veteran (13) holds the Mile's
		// Ace slot and is retrained on a plan with parents, so her own record is read for her lineage.
		veterans = [makeVeteran(11, 1), makeVeteran(12, 3), makeVeteran(13, 3, { rank_score: 9000 })]
		const lineage = (cards: [number, number], wins: [number[], number[]]) => ({
			succession_chara_array: [
				{ position_id: 10, card_id: cards[0], win_saddle_id_array: wins[0] },
				{ position_id: 20, card_id: cards[1], win_saddle_id_array: wins[1] },
			],
		})
		gameData = {
			11: { win_saddle_id_array: [10], ...lineage([100401, 100501], [[10], []]) },
			12: { win_saddle_id_array: [10, 1], ...lineage([100401, 100601], [[], []]) },
			13: lineage([100101, 100701], [[], []]),
		}
		const linked: TrialsPlannedRunner = { ...goldShip, parents: [{ position: 1, uma: 1, trained_uma: 11 }, { position: 2, uma: 3, trained_uma: 12 }] }
		const retrain: TrialsPlannedRunner = {
			...newPlan([], { key: "plan-retrain", race: "mile", uma: 3, style: "pace", target_score: 10000 }),
			updated_at: "2026-12-17T00:00:00Z",
			parents: [{ position: 1, uma: 1, trained_uma: null, sparks: [] }, { position: 2, uma: 2, trained_uma: null, sparks: [] }],
		}
		saved = {
			...lineup({ mile: [newSlot(3, "pace", 13), null, null] }),
			goal: {
				kind: "goal",
				updated_at: "2026-12-14T00:00:00Z",
				races: { ...emptyRaces(), mile: [{ ...newSlot(3, "pace", 13), retrain: true, planned_runner: "plan-retrain" }, null, null] },
			},
			planned_runners: [linked, retrain],
		}
		show("/app/team-trials?race=mile")
		// Her column is open, so its own readers of 11 and 12 (her parents' stars, her affinity) and the Ace
		// slot's reader of 13 are asking too. Both parents' records are in once her affinity has its mark.
		const bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })
		expect(await within(bench).findByText("Affinity")).toHaveTextContent("Affinity46△")
		await wait(50)
		// One request for all three, and never one each.
		expect(recordRequests).toEqual(["/trained-umas/details?ids=11,12,13"])
	})

	it("settles each veteran of a shared request on her own: one left out didn't load, one with no game data draws nothing", async () => {
		veterans = [makeVeteran(11, 1), makeVeteran(12, 2), makeVeteran(13, 3)]
		// 12 is not listed, so the answer leaves her out (her own route would say 404). 13 came with no game data.
		gameData = { 11: { support_card_list: [{ position: 1, support_card_id: 30028, limit_break_count: 4 }] }, 13: null }
		saved = lineup({ mile: [newSlot(1, "pace", 11), newSlot(2, "end", 12), newSlot(3, "pace", 13)] })
		show("/app/team-trials?race=mile")
		const ace = await screen.findByRole("region", { name: "Mile · Slot 1 · Ace" })
		expect(await within(ace).findByAltText("Kitasan Black (Fire at My Heels), MLB")).toBeInTheDocument()
		// The line a failed record has always drawn, and nothing left spinning anywhere.
		expect(await within(screen.getByRole("region", { name: "Mile · Slot 2" })).findByText("Didn't load")).toBeInTheDocument()
		await waitFor(() => expect(screen.queryAllByText("Loading…")).toHaveLength(0))
		expect(within(screen.getByRole("region", { name: "Mile · Slot 3" })).queryByRole("heading", { name: "Deck" })).not.toBeInTheDocument()
		expect(within(screen.getByRole("region", { name: "Mile · Slot 3" })).queryByText("Didn't load")).not.toBeInTheDocument()
		expect(recordRequests).toEqual(["/trained-umas/details?ids=11,12,13"])
	})

	it("opens a borrowed parent's spark window when the spark list didn't load, and says so", async () => {
		sparksDown = true
		const borrowed: TrialsPlannedRunner = { ...goldShip, parents: [{ position: 2, uma: 3, trained_uma: null }] }
		saved = { ...lineup({}), planned_runners: [borrowed] }
		show("/app/team-trials?race=mile")
		const bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })
		fireEvent.click(within(bench).getByRole("button", { name: "Sparks of parent 2" }))
		const sparkWindow = screen.getByRole("dialog", { name: "Smart Falcon's sparks" })
		expect(within(sparkWindow).getByText("Loading…")).toBeInTheDocument()
		// A 5xx is tried once more before it fails.
		expect(await within(sparkWindow).findByText("Didn't load", {}, { timeout: 4000 })).toBeInTheDocument()
	})

	it("shows a refused plan's sentence in her column, and clears it once she saves", async () => {
		veterans = [makeVeteran(11, 1)]
		saved = { ...lineup({}), planned_runners: [goldShip] }
		planRefusal = "That veteran isn't in your collection any more."
		show("/app/team-trials?race=mile")
		const bench = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })
		fireEvent.click(within(bench).getByRole("button", { name: "Add card 1" }))
		fireEvent.click(within(screen.getByRole("dialog", { name: "Card 1 for Gold Ship" })).getByRole("button", { name: /Kitasan Black/ }))
		expect(await within(bench).findByRole("alert", {}, { timeout: 4000 })).toHaveTextContent("That veteran isn't in your collection any more.")
		// The page keeps what was turned down, to be fixed where it is.
		expect(within(bench).getByRole("button", { name: "Card 1: Kitasan Black (Fire at My Heels)" })).toBeInTheDocument()
		planRefusal = null
		fireEvent.click(within(bench).getByRole("button", { name: "Add card 2" }))
		fireEvent.click(within(screen.getByRole("dialog", { name: "Card 2 for Gold Ship" })).getByRole("button", { name: /Super Creek/ }))
		await waitFor(() => expect(within(bench).queryByRole("alert")).not.toBeInTheDocument(), { timeout: 4000 })
		expect(planPuts.at(-1)?.body.cards).toEqual([{ slot: 1, support_card: 901 }, { slot: 2, support_card: 902 }])
	})

	it("plans a stronger runner's new deck from her veteran's, and moves her target onto the plan", async () => {
		veterans = [makeVeteran(11, 1, { has_game_data: true })]
		gameData = {
			11: {
				support_card_list: [{ position: 1, support_card_id: 30028, limit_break_count: 4 }],
				succession_chara_array: [{ position_id: 10, card_id: 100701 }],
			},
		}
		saved = {
			...lineup({ mile: [newSlot(1, "pace", 11), null, null] }),
			goal: { kind: "goal", updated_at: "2026-12-14T00:00:00Z", races: { ...emptyRaces(), mile: [{ ...newSlot(1, "pace", 11), retrain: true, target_score: 19000 }, null, null] } },
		}
		show()
		fireEvent.click(within(await screen.findByRole("group", { name: "Lineup" })).getByRole("button", { name: "Goal lineup" }))
		fireEvent.click(screen.getByRole("button", { name: "Mile slot 1: Oguri Cap, Pace" }))
		let column = screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })
		fireEvent.click(await within(column).findByRole("button", { name: "Plan new deck" }))
		column = screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })
		expect(within(column).getByRole("button", { name: "Card 1: Kitasan Black (Fire at My Heels)" })).toBeInTheDocument()
		expect(within(column).getByRole("button", { name: "Parent 1: Gold Ship" })).toBeInTheDocument()
		expect(within(column).getByLabelText("Target evaluation")).toHaveValue("19,000")
		await waitFor(() => expect(puts).toHaveLength(1), { timeout: 4000 })
		const key = planPuts[0].key
		expect(planPuts[0].body).toEqual({
			race: "mile", uma: 1, style: "pace", target_score: 19000,
			cards: [{ slot: 1, support_card: 901 }], parents: [{ position: 1, uma: 2, trained_uma: null, sparks: [] }],
		})
		expect(writes).toEqual([`plan ${key}`, "lineup goal"])
		expect(puts[0].races.mile[0]).toEqual({ uma: 1, style: "pace", trained_uma: 11, target_score: null, retrain: true, planned_runner: key })
	})

	it("makes a trained plan the active runner on both lineups in one press, and her plan moves to the bench", async () => {
		// Gold Ship was planned for Mile 1 on the Goal; the Current lineup runs Oguri Cap there. Two of her
		// veterans now: the newest first, as the Collection lists them.
		veterans = [
			makeVeteran(22, 2, { rank_score: 21000, label: "New Ship", trained_at: "2026-12-19T00:00:00Z" }),
			makeVeteran(21, 2, { rank_score: 15000, label: "Old Ship", trained_at: "2026-11-01T00:00:00Z" }),
			makeVeteran(11, 1, { rank_score: 17000 }),
		]
		saved = {
			...lineup({ mile: [newSlot(1, "pace", 11), null, null] }),
			goal: { kind: "goal", updated_at: "2026-12-14T00:00:00Z", races: { ...emptyRaces(), mile: [planSlot(goldShip), null, null] } },
			planned_runners: [goldShip],
		}
		show()
		fireEvent.click(within(await screen.findByRole("group", { name: "Lineup" })).getByRole("button", { name: "Goal lineup" }))
		fireEvent.click(screen.getByRole("button", { name: "Mile slot 1: Gold Ship, Pace" }))
		fireEvent.click(within(screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })).getByRole("button", { name: "Make active" }))
		const window = screen.getByRole("dialog", { name: "Gold Ship · Make active" })
		// Only her own outfit's veterans, newest first.
		const rows = within(window).getAllByRole("button", { name: /Ship/ })
		expect(rows.map((row) => row.textContent)).toEqual([expect.stringContaining("New Ship"), expect.stringContaining("Old Ship")])
		expect(within(window).queryByRole("button", { name: /Oguri Cap/ })).not.toBeInTheDocument()
		fireEvent.click(rows[0])
		expect(screen.queryByRole("dialog", { name: "Gold Ship · Make active" })).not.toBeInTheDocument()
		await waitFor(() => expect(puts).toHaveLength(2), { timeout: 4000 })
		const slot = { uma: 2, style: "pace", trained_uma: 22, target_score: null, retrain: false, planned_runner: null }
		expect(Object.fromEntries(puts.map((put) => [put.kind, put.races.mile[0]]))).toEqual({ current: slot, goal: slot })
		// Her plan is kept, now on no slot: the bench shows her, and nothing deleted her.
		expect(screen.getByRole("region", { name: "Gold Ship, planned for Mile" })).toBeInTheDocument()
		expect(writes.filter((write) => write.startsWith("delete"))).toEqual([])
		// A runner now: her evaluation is under her name on her own column.
		expect(within(screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })).queryByRole("button", { name: "Make active" })).not.toBeInTheDocument()
	})

	it("links to the Collection, started on her outfit, when the veteran she became isn't there yet", async () => {
		veterans = [makeVeteran(11, 1, { rank_score: 17000 })]
		saved = { ...lineup({ mile: [planSlot(goldShip), null, null] }), planned_runners: [goldShip] }
		show("/app/team-trials?race=mile")
		fireEvent.click(within(await screen.findByRole("region", { name: "Mile · Slot 1 · Ace" })).getByRole("button", { name: "Make active" }))
		const window = screen.getByRole("dialog", { name: "Gold Ship · Make active" })
		expect(within(window).getByText("None in your Collection")).toBeInTheDocument()
		// Veterans are added in the Collection only: a link there, never a form here.
		expect(within(window).getByRole("link", { name: "Add her in your Collection" })).toHaveAttribute("href", "/app/collection?uma=2")
		expect(screen.queryByRole("dialog", { name: "Add a veteran" })).not.toBeInTheDocument()
	})

	it("from the Current lineup, links her there and leaves a Goal that put someone else in her place unwritten", async () => {
		veterans = [makeVeteran(22, 2, { rank_score: 21000 }), makeVeteran(11, 1, { rank_score: 17000 })]
		saved = {
			...lineup({ mile: [planSlot(goldShip), null, null] }),
			goal: { kind: "goal", updated_at: "2026-12-14T00:00:00Z", races: { ...emptyRaces(), mile: [newSlot(1, "pace", 11), null, null] } },
			planned_runners: [goldShip],
		}
		show("/app/team-trials?race=mile")
		fireEvent.click(within(await screen.findByRole("region", { name: "Mile · Slot 1 · Ace" })).getByRole("button", { name: "Make active" }))
		fireEvent.click(within(screen.getByRole("dialog", { name: "Gold Ship · Make active" })).getByRole("button", { name: /Gold Ship/ }))
		await waitFor(() => expect(puts).toHaveLength(1), { timeout: 4000 })
		expect(puts[0]).toEqual({ kind: "current", races: expect.objectContaining({ mile: [{ uma: 2, style: "pace", trained_uma: 22, target_score: null, retrain: false, planned_runner: null }, null, null] }) })
	})

	it("offers Make active on a stronger runner on the Goal, never on a plain veteran", async () => {
		veterans = [makeVeteran(11, 1, { rank_score: 17000 }), makeVeteran(12, 1, { rank_score: 20000 })]
		saved = {
			...lineup({ mile: [newSlot(1, "pace", 11), newSlot(2, "end"), null] }),
			goal: { kind: "goal", updated_at: "2026-12-14T00:00:00Z", races: { ...emptyRaces(), mile: [{ ...newSlot(1, "pace", 11), retrain: true, target_score: 19000 }, null, null] } },
		}
		show("/app/team-trials?race=mile")
		// The Current lineup: her veteran as she is has no Make active; the plan beside her does.
		expect(within(await screen.findByRole("region", { name: "Mile · Slot 1 · Ace" })).queryByRole("button", { name: "Make active" })).not.toBeInTheDocument()
		expect(within(screen.getByRole("region", { name: "Mile · Slot 2" })).getByRole("button", { name: "Make active" })).toBeInTheDocument()
		fireEvent.click(within(screen.getByRole("group", { name: "Lineup" })).getByRole("button", { name: "Goal lineup" }))
		fireEvent.click(within(screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })).getByRole("button", { name: "Make active" }))
		// The veteran she was retrained from is not who she became.
		const window = screen.getByRole("dialog", { name: "Oguri Cap · Make active" })
		expect(within(window).getAllByRole("button", { name: /Oguri Cap/ })).toHaveLength(1)
		expect(within(window).getByText("20,000")).toBeInTheDocument()
	})

	it("says a stronger runner has no other veteran yet when her old self is her only one", async () => {
		veterans = [makeVeteran(11, 1, { rank_score: 17000 })]
		saved = {
			...lineup({ mile: [newSlot(1, "pace", 11), null, null] }),
			goal: { kind: "goal", updated_at: "2026-12-14T00:00:00Z", races: { ...emptyRaces(), mile: [{ ...newSlot(1, "pace", 11), retrain: true, target_score: 19000 }, null, null] } },
		}
		show("/app/team-trials?race=mile")
		fireEvent.click(within(await screen.findByRole("group", { name: "Lineup" })).getByRole("button", { name: "Goal lineup" }))
		fireEvent.click(within(screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })).getByRole("button", { name: "Make active" }))
		const window = screen.getByRole("dialog", { name: "Oguri Cap · Make active" })
		expect(within(window).getByText("No other veteran of her yet")).toBeInTheDocument()
		expect(within(window).queryByText("None in your Collection")).not.toBeInTheDocument()
	})

	/** Smart Falcon planned for the Mile too, and the toast's Undo, pressed. */
	const falcon: TrialsPlannedRunner = { ...goldShip, key: "plan-falcon", uma: 3, order: 1 }
	const undo = () => {
		const [, options] = vi.mocked(toast).mock.calls.at(-1) as unknown as [string, { action: { label: string; onClick: () => void } }]
		expect(options.action.label).toBe("Undo")
		act(() => options.action.onClick())
	}

	it("puts a bench plan in the slot pressed, and Undo gives the lineup back", async () => {
		veterans = [makeVeteran(11, 1, { rank_score: 15000 })]
		saved = { ...lineup({ mile: [newSlot(1, "pace", 11), null, null] }), planned_runners: [goldShip, falcon] }
		show("/app/team-trials?race=mile")
		fireEvent.click(within(await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })).getByRole("button", { name: "Put in a slot" }))
		const window = screen.getByRole("dialog", { name: "Gold Ship · Put in a slot" })
		// Each place says who is there now.
		const places = within(window).getAllByRole("listitem")
		expect(places).toHaveLength(3)
		expect(places[0]).toHaveTextContent("Slot 1Oguri Cap15,000")
		expect(within(places[0]).getByAltText("ACE")).toBeInTheDocument()
		expect(places[1]).toHaveTextContent("Slot 2Empty")
		// One press: she takes the Ace's place, and the veteran leaves the lineup.
		fireEvent.click(within(places[0]).getByRole("button"))
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
		const ace = () => screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })
		expect(within(ace()).getByRole("heading", { name: "Gold Ship" })).toBeInTheDocument()
		// On a phone her tab follows her.
		expect(screen.getByRole("tab", { name: "Gold Ship" })).toHaveAttribute("aria-selected", "true")
		expect(screen.queryByRole("region", { name: "Gold Ship, planned for Mile" })).not.toBeInTheDocument()
		await waitFor(() => expect(puts).toHaveLength(1), { timeout: 4000 })
		expect(puts[0]).toMatchObject({ kind: "current", races: { mile: [planSlot(goldShip), null, null] } })
		expect(planPuts).toHaveLength(0)

		// A plan put over a plan: the first is back on the bench by herself.
		fireEvent.click(within(screen.getByRole("region", { name: "Smart Falcon, planned for Mile" })).getByRole("button", { name: "Put in a slot" }))
		fireEvent.click(within(screen.getByRole("dialog", { name: "Smart Falcon · Put in a slot" })).getByRole("button", { name: /Slot 1/ }))
		expect(within(ace()).getByRole("heading", { name: "Smart Falcon" })).toBeInTheDocument()
		expect(screen.getByRole("region", { name: "Gold Ship, planned for Mile" })).toBeInTheDocument()
		undo()
		expect(within(ace()).getByRole("heading", { name: "Gold Ship" })).toBeInTheDocument()
		expect(screen.getByRole("region", { name: "Smart Falcon, planned for Mile" })).toBeInTheDocument()
	})

	it("puts her on the Goal alone when the Goal shows, and Undo leaves a Goal that held nothing empty", async () => {
		veterans = [makeVeteran(11, 1)]
		saved = { ...lineup({ mile: [newSlot(1, "pace", 11), null, null] }), planned_runners: [goldShip] }
		show("/app/team-trials?race=mile")
		fireEvent.click(within(await screen.findByRole("group", { name: "Lineup" })).getByRole("button", { name: "Goal lineup" }))
		fireEvent.click(within(screen.getByRole("region", { name: "Gold Ship, planned for Mile" })).getByRole("button", { name: "Put in a slot" }))
		fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Slot 2/ }))
		await waitFor(() => expect(puts).toHaveLength(1), { timeout: 4000 })
		expect(puts[0]).toMatchObject({ kind: "goal", races: { mile: [newSlot(1, "pace", 11), planSlot(goldShip), null] } })
		undo()
		await waitFor(() => expect(puts).toHaveLength(2), { timeout: 4000 })
		expect(puts[1]).toEqual({ kind: "goal", races: emptyRaces() })
	})

	/** A stored match with Mile runners, each [the veteran's game id, her uma, her strategy]. */
	const mileMatch = (id: number, runners: Array<[number, number, StoredMatch["runners"][number]["style"]]>): StoredMatch => ({
		id, played_at: `2026-12-${10 + id}T10:00:00Z`, week_start: "2026-12-07", score: 900000, victory: 0, races_won: 3, won_races: [], support: 0, class_name: "Class 6",
		runners: runners.map(([importKey, uma, style], index) => ({
			race: "mile", position: index + 1, card: UMAS[uma - 1].game_id as number, uma, trained_uma: null, import_key: importKey, style, place: 1, score: 40000, base: 40000,
		})),
	})
	const ranBefore = () => screen.findByRole("region", { name: "Ran it before" })
	/** Press "Put in a slot" on her row, then a place in the window. */
	const putPastIn = async (name: string, place: RegExp) => {
		fireEvent.click(await within(await ranBefore()).findByRole("button", { name: `Put in a slot: ${name}` }))
		fireEvent.click(within(screen.getByRole("dialog", { name: `${name} · Put in a slot` })).getByRole("button", { name: place }))
	}

	it("puts a past runner's veteran in an empty slot, on the strategy she last ran there, and Undo takes her out", async () => {
		veterans = [makeVeteran(11, 1), makeVeteran(12, 2)]
		saved = lineup({ mile: [newSlot(1, "pace", 11), null, null] })
		stored = [mileMatch(2, [[12, 2, "late"]]), mileMatch(1, [[12, 2, "front"]])]
		show("/app/team-trials?race=mile")
		await putPastIn("Gold Ship", /Slot 2/)
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
		expect(within(screen.getByRole("region", { name: "Mile · Slot 2" })).getByRole("heading", { name: "Gold Ship" })).toBeInTheDocument()
		expect(vi.mocked(toast).mock.calls.at(-1)?.[0]).toBe("Gold Ship is in slot 2")
		// She runs the race now, so the list lets her go, and a phone shows her tab.
		expect(within(await ranBefore()).getByText("None")).toBeInTheDocument()
		expect(screen.getByRole("tab", { name: "Gold Ship" })).toHaveAttribute("aria-selected", "true")
		await waitFor(() => expect(puts).toHaveLength(1), { timeout: 4000 })
		expect(puts[0]).toMatchObject({ kind: "current", races: { mile: [newSlot(1, "pace", 11), newSlot(2, "late", 12), null] } })
		undo()
		expect(within(await ranBefore()).getByRole("button", { name: "Put in a slot: Gold Ship" })).toBeInTheDocument()
		await waitFor(() => expect(puts).toHaveLength(2), { timeout: 4000 })
		expect(puts[1]).toMatchObject({ kind: "current", races: { mile: [newSlot(1, "pace", 11), null, null] } })
	})

	it("puts her over a plan, who goes to the bench, on the picker's strategy when her match didn't say", async () => {
		// Her best strategy letter is End (S), which the picker starts her on.
		veterans = [makeVeteran(12, 2, { apt: { ...ALL_A, end: 8 } })]
		saved = { ...lineup({ mile: [planSlot(falcon), null, null] }), planned_runners: [falcon] }
		stored = [mileMatch(1, [[12, 2, ""]])]
		show("/app/team-trials?race=mile")
		await putPastIn("Gold Ship", /Slot 1/)
		expect(screen.getByRole("region", { name: "Smart Falcon, planned for Mile" })).toBeInTheDocument()
		await waitFor(() => expect(puts).toHaveLength(1), { timeout: 4000 })
		expect(puts[0].races.mile).toEqual([newSlot(2, "end", 12), null, null])
		expect(writes).toEqual(["lineup current"])
		undo()
		expect(within(screen.getByRole("region", { name: "Mile · Slot 1 · Ace" })).getByRole("heading", { name: "Smart Falcon" })).toBeInTheDocument()
		expect(screen.queryByRole("region", { name: "Smart Falcon, planned for Mile" })).not.toBeInTheDocument()
	})

	it("moves her out of the race she runs now, and whoever stood in the slot takes her place there", async () => {
		veterans = [makeVeteran(11, 1), makeVeteran(12, 2)]
		saved = lineup({ mile: [newSlot(1, "pace", 11), null, null], long: [null, newSlot(2, "end", 12), null] })
		stored = [mileMatch(1, [[12, 2, "late"]])]
		show("/app/team-trials?race=mile")
		fireEvent.click(await within(await ranBefore()).findByRole("button", { name: "Put in a slot: Gold Ship" }))
		const window = screen.getByRole("dialog", { name: "Gold Ship · Put in a slot" })
		expect(within(window).getByText("In Long now")).toBeInTheDocument()
		fireEvent.click(within(window).getByRole("button", { name: /Slot 1/ }))
		await waitFor(() => expect(puts).toHaveLength(1), { timeout: 4000 })
		expect(puts[0].races.mile).toEqual([newSlot(2, "late", 12), null, null])
		expect(puts[0].races.long).toEqual([null, newSlot(1, "pace", 11), null])
		undo()
		await waitFor(() => expect(puts).toHaveLength(2), { timeout: 4000 })
		expect(puts[1].races.mile).toEqual([newSlot(1, "pace", 11), null, null])
		expect(puts[1].races.long).toEqual([null, newSlot(2, "end", 12), null])
	})

	it("puts a past runner on the Goal alone when the Goal shows, and Undo leaves an empty Goal empty", async () => {
		veterans = [makeVeteran(11, 1), makeVeteran(12, 2)]
		saved = lineup({ mile: [newSlot(1, "pace", 11), null, null] })
		stored = [mileMatch(1, [[12, 2, "late"]])]
		show("/app/team-trials?race=mile")
		fireEvent.click(within(await screen.findByRole("group", { name: "Lineup" })).getByRole("button", { name: "Goal lineup" }))
		await putPastIn("Gold Ship", /Slot 3/)
		await waitFor(() => expect(puts).toHaveLength(1), { timeout: 4000 })
		expect(puts[0]).toMatchObject({ kind: "goal", races: { mile: [newSlot(1, "pace", 11), null, newSlot(2, "late", 12)] } })
		undo()
		await waitFor(() => expect(puts).toHaveLength(2), { timeout: 4000 })
		expect(puts[1]).toEqual({ kind: "goal", races: emptyRaces() })
	})

	it("offers no slot to a past runner who is no longer in the Collection", async () => {
		veterans = [makeVeteran(12, 2)]
		stored = [mileMatch(1, [[12, 2, "late"], [999, 3, "front"]])]
		show("/app/team-trials?race=mile")
		const rows = await within(await ranBefore()).findAllByRole("listitem")
		expect(rows).toHaveLength(2)
		const gone = rows.find((row) => row.textContent?.includes("Smart Falcon")) as HTMLElement
		expect(within(gone).getAllByRole("button").map((button) => button.textContent)).toEqual(["Compare"])
	})

	it("offers only the slots the account's class fields", async () => {
		account.className = "Class 2"
		saved = { ...lineup({}), planned_runners: [goldShip] }
		show("/app/team-trials?race=mile")
		fireEvent.click(within(await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })).getByRole("button", { name: "Put in a slot" }))
		expect(within(screen.getByRole("dialog")).getAllByRole("listitem")).toHaveLength(2)
	})

	it("deletes a plan no lineup holds after a second press in her column", async () => {
		const falcon = { ...goldShip, key: "plan-falcon", uma: 3, order: 1 }
		veterans = [makeVeteran(11, 1)]
		saved = {
			current: lineup({ mile: [planSlot(goldShip), null, null] }).current,
			goal: { kind: "goal", updated_at: "2026-12-14T00:00:00Z", races: { ...emptyRaces(), mile: [newSlot(1, "pace", 11), null, null] } },
			planned_runners: [goldShip, falcon],
		}
		show()
		fireEvent.click(within(await screen.findByRole("group", { name: "Lineup" })).getByRole("button", { name: "Goal lineup" }))
		fireEvent.click(screen.getByRole("button", { name: "Mile slot 1: Oguri Cap, Pace" }))
		const free = screen.getByRole("region", { name: "Smart Falcon, planned for Mile" })
		fireEvent.click(within(free).getByRole("button", { name: "Delete" }))
		// Asked where the button was, no window: nothing else changes.
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
		fireEvent.click(within(free).getByRole("button", { name: "Yes, delete" }))
		expect(screen.queryByRole("region", { name: "Smart Falcon, planned for Mile" })).not.toBeInTheDocument()
		await waitFor(() => expect(writes).toEqual(["delete plan-falcon"]), { timeout: 4000 })
	})

	it("from the Current lineup, asks first, then takes a plan off the Goal and deletes her in one save", async () => {
		// A match file put Oguri Cap in Mile on the Current lineup; the Goal still runs Gold Ship's plan beside her.
		veterans = [makeVeteran(11, 1)]
		saved = {
			current: lineup({ mile: [newSlot(1, "pace", 11), null, null] }).current,
			goal: { kind: "goal", updated_at: "2026-12-14T00:00:00Z", races: { ...emptyRaces(), mile: [newSlot(1, "pace", 11), planSlot(goldShip), null] } },
			planned_runners: [goldShip],
		}
		show("/app/team-trials?race=mile")
		const held = await screen.findByRole("region", { name: "Gold Ship, planned for Mile" })
		// The old chip is gone: Delete works, and its question says where she is.
		expect(within(held).queryByText("On your goal lineup")).not.toBeInTheDocument()
		fireEvent.click(within(held).getByRole("button", { name: "Delete" }))
		let ask = screen.getByRole("dialog", { name: "Gold Ship · Delete" })
		expect(within(ask).getByText("She's on your goal lineup. Delete the plan and take her off it?")).toBeInTheDocument()
		// Cancel keeps everything.
		fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }))
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
		fireEvent.click(within(held).getByRole("button", { name: "Delete" }))
		ask = screen.getByRole("dialog", { name: "Gold Ship · Delete" })
		fireEvent.click(within(ask).getByRole("button", { name: "Delete" }))
		expect(screen.queryByRole("region", { name: "Gold Ship, planned for Mile" })).not.toBeInTheDocument()
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
		// The Goal first, then the delete (the server refuses one a saved slot still holds); the Current lineup is not written.
		await waitFor(() => expect(writes).toEqual(["lineup goal", "delete plan-gold"]), { timeout: 4000 })
		expect(puts[0].races.mile).toEqual([newSlot(1, "pace", 11), null, null])
		expect(puts[0].races.sprint).toEqual([null, null, null])
	})

	it("from the Goal, takes a plan off the Current lineup the same way", async () => {
		veterans = [makeVeteran(11, 1)]
		saved = {
			current: lineup({ mile: [planSlot(goldShip), null, null] }).current,
			goal: { kind: "goal", updated_at: "2026-12-14T00:00:00Z", races: { ...emptyRaces(), mile: [newSlot(1, "pace", 11), null, null] } },
			planned_runners: [goldShip],
		}
		show()
		fireEvent.click(within(await screen.findByRole("group", { name: "Lineup" })).getByRole("button", { name: "Goal lineup" }))
		fireEvent.click(screen.getByRole("button", { name: "Mile slot 1: Oguri Cap, Pace" }))
		fireEvent.click(within(screen.getByRole("region", { name: "Gold Ship, planned for Mile" })).getByRole("button", { name: "Delete" }))
		const ask = screen.getByRole("dialog", { name: "Gold Ship · Delete" })
		expect(within(ask).getByText("She's on your current lineup. Delete the plan and take her off it?")).toBeInTheDocument()
		fireEvent.click(within(ask).getByRole("button", { name: "Delete" }))
		await waitFor(() => expect(writes).toEqual(["lineup current", "delete plan-gold"]), { timeout: 4000 })
		expect(puts).toEqual([{ kind: "current", races: expect.objectContaining({ mile: [null, null, null] }) }])
	})
})
