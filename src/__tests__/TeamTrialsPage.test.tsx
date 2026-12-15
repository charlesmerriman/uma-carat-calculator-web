import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestQueryProvider } from "../test/TestQueryProvider"
import { ALL_A, RULES, makeUma, makeVeteran } from "./fixtures/teamTrialsFixture"
import type { TrialsLineupsPayload, TrialsRaces, TrialsWeek, TrialsWeekInput } from "../types/teamTrials"
import type { TrainedUma } from "../types/trainedUma"
import { readGuestTrialsLineups, writeGuestTrialsLineups } from "../services/guestTeamTrialsStore"
import { emptyRaces, newSlot } from "../utils/teamTrialsLineup"

/**
 * The Team Trials page as a player meets it: who gets in, the board drawn
 * from a saved lineup, and the picker's states the plan names for a hand
 * entry and an empty Collection (notes/team-trials-plan.md). The sums and
 * the lineup's edits have their own unit tests (teamTrialsRating.test.ts,
 * teamTrialsLineup.test.ts); the routes are the API's tests.
 */

const UMAS = [
	makeUma(1, { name: "Oguri Cap" }),
	makeUma(2, { name: "Gold Ship", apt: { ...ALL_A, end: 8 } }),
	makeUma(3, { name: "Smart Falcon", apt: { ...ALL_A, turf: 3 } }),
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
		catalogue: { umas: UMAS, support_cards: [], skills: SKILLS },
		umasById: new Map(UMAS.map((each) => [each.id, each])),
		cardsById: new Map(),
		skillsById: new Map(SKILLS.map((each) => [each.id, each])),
	}),
}))
const account = vi.hoisted(() => ({ className: "Class 6" as string | null }))
vi.mock("../services/CalculatorContext", () => ({
	useCalculatorData: () => ({
		userStatsData: { team_trials_rank: account.className ? 7 : null },
		teamTrialsRankData: account.className ? [{ id: 7, name: account.className, income_amount: 0 }] : [],
	}),
}))

const { TeamTrialsPage } = await import("../components/team-trials/TeamTrialsPage")

const fetchMock = vi.fn()
let veterans: TrainedUma[] = []
let saved: TrialsLineupsPayload = { current: null, goal: null }
/** Every PUT's body, by lineup kind. */
let puts: Array<{ kind: string; races: TrialsRaces }> = []
/** The weekly log the server holds, and every request that changed it. */
let weeks: TrialsWeek[] = []
let weekCalls: Array<{ method: string; week: string; row?: TrialsWeekInput }> = []
const THIS_WEEK = "2026-12-14"

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))

beforeEach(() => {
	session.earlyAccess = true
	session.signedIn = true
	account.className = "Class 6"
	veterans = []
	saved = { current: null, goal: null }
	puts = []
	weeks = []
	weekCalls = []
	// Each test reads only its own requests (asked(), below).
	fetchMock.mockClear()
	fetchMock.mockImplementation((url: string, init?: RequestInit) => {
		const path = new URL(url, "http://test").pathname
		if (path.endsWith("/team-trials/rules")) return json(RULES)
		if (path.endsWith("/trained-umas")) return json(veterans)
		if (path.endsWith("/team-trials/lineups")) return json(saved)
		const put = /\/team-trials\/lineups\/(current|goal)$/.exec(path)
		if (put && init?.method === "PUT") {
			const races = (JSON.parse(String(init.body)) as { races: TrialsRaces }).races
			puts.push({ kind: put[1], races })
			return json({ kind: put[1], updated_at: "2026-12-14T00:00:00Z", races })
		}
		if (path.endsWith("/team-trials/weeks")) return json({ this_week: THIS_WEEK, weeks })
		const week = /\/team-trials\/weeks\/(\d{4}-\d{2}-\d{2})$/.exec(path)
		if (week && init?.method === "PUT") {
			const row = JSON.parse(String(init.body)) as TrialsWeekInput
			weekCalls.push({ method: "PUT", week: week[1], row })
			return json({ ...row, week_start: week[1], updated_at: "2026-12-14T00:00:00Z" })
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
})

/** The paths the page asked the server for, in order. */
const asked = () => fetchMock.mock.calls.map(([url]) => new URL(String(url), "http://test").pathname)

function show() {
	return render(
		<TestQueryProvider>
			<MemoryRouter initialEntries={["/app/team-trials"]}>
				<TeamTrialsPage />
			</MemoryRouter>
		</TestQueryProvider>
	)
}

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

	it("opens for an account, with the PvP switch on Team Trials", async () => {
		show()
		const pvp = await screen.findByRole("navigation", { name: "PvP" })
		expect(within(pvp).getByRole("link", { name: "Team Trials" })).toHaveAttribute("aria-current", "page")
		expect(within(pvp).getByRole("link", { name: "Events" })).toHaveAttribute("href", "/app/pvp")
	})
})

describe("a guest", () => {
	beforeEach(() => {
		session.signedIn = false
	})

	it("gets the planner and asks the server for nothing an account owns", async () => {
		show()
		// No veterans to add, so an empty place asks for a runner.
		expect(await screen.findByRole("button", { name: "Sprint slot 1, empty" })).toHaveTextContent("Add a runner")
		const paths = asked()
		expect(paths.some((path) => path.endsWith("/team-trials/rules"))).toBe(true)
		expect(paths.filter((path) => /trained-umas|lineups|weeks/.test(path))).toEqual([])
	})

	it("keeps a placed plan on this device, at once, and never sends it", async () => {
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Long slot 2, empty" }))
		fireEvent.click(within(screen.getByRole("dialog", { name: "Long · Slot 2" })).getByRole("button", { name: /Gold Ship/ }))
		expect(screen.getByRole("button", { name: "Long slot 2: Gold Ship, End" })).toBeInTheDocument()
		expect(readGuestTrialsLineups()?.current.long[1]).toMatchObject({ uma: 2, style: "end", trained_uma: null })
		expect(screen.getByText("On this device")).toBeInTheDocument()
		expect(puts).toEqual([])
		// Her window swaps the uma: there is no veteran to link.
		expect(screen.getByRole("button", { name: "Change uma" })).toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "Link a veteran" })).not.toBeInTheDocument()
	})

	it("leaves \"is planned\" out of the Score check, where every runner is a plan", async () => {
		writeGuestTrialsLineups({ current: { ...emptyRaces(), dirt: [newSlot(3, "front", null), null, null] }, goal: emptyRaces(), declined: [] })
		show()
		fireEvent.click(within(await screen.findByRole("tablist", { name: "Team Trials" })).getByRole("tab", { name: /Score check/ }))
		const check = screen.getByRole("region", { name: "Score check" })
		expect(within(check).queryByText(/is planned/)).not.toBeInTheDocument()
		expect(within(check).getAllByRole("button", { name: "Add a runner" }).length).toBeGreaterThan(0)
	})

	it("draws what this device holds", async () => {
		writeGuestTrialsLineups({ current: { ...emptyRaces(), dirt: [newSlot(3, "front", null), null, null] }, goal: emptyRaces(), declined: [] })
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
		expect(within(picker).getByText(/Sign in to pick from your own veterans/)).toBeInTheDocument()
		expect(within(picker).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login")
		fireEvent.click(within(picker).getByRole("button", { name: "Close" }))

		fireEvent.click(within(tabs).getByRole("tab", { name: /Train next/ }))
		expect(screen.getByText(/Train next measures your lineup against your own veterans/)).toBeInTheDocument()
		fireEvent.click(within(tabs).getByRole("tab", { name: /Weekly log/ }))
		expect(screen.getByText(/The Weekly log keeps your best match of each week on your account/)).toBeInTheDocument()
		expect(screen.queryByRole("button", { name: /Add a match/ })).not.toBeInTheDocument()
	})
})

describe("signing in with a lineup on this device", () => {
	const onDevice = { ...emptyRaces(), dirt: [newSlot(3, "front", null), null, null] }

	it("adds it to an account that has none, and takes it off the device", async () => {
		writeGuestTrialsLineups({ current: onDevice, goal: emptyRaces(), declined: [] })
		show()
		expect(await screen.findByRole("button", { name: "Dirt slot 1: Smart Falcon, Front" })).toBeInTheDocument()
		expect(puts).toHaveLength(1)
		expect(puts[0]).toMatchObject({ kind: "current" })
		expect(puts[0].races.dirt[0]).toMatchObject({ uma: 3, style: "front", trained_uma: null })
		expect(readGuestTrialsLineups()).toBeNull()
	})

	it("never replaces the account's own lineup, and leaves the device's where it is", async () => {
		writeGuestTrialsLineups({ current: onDevice, goal: emptyRaces(), declined: [] })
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
		// Smart Falcon has Turf E, so the "A or better" filter leaves her out.
		const names = () => within(picker).getAllByRole("button").map((button) => button.textContent ?? "").filter((text) => /Team Rank|of \d/.test(text))
		expect(names()).toHaveLength(2)
		expect(names()[0]).toContain("Gold Ship")
		expect(names()[0]).toContain("End")
		expect(names()[1]).toContain("Late")
		fireEvent.click(within(picker).getByRole("button", { name: "Turf and Medium A or better" }))
		expect(names()).toHaveLength(3)
	})

	it("lists first by skill points on offer here, with Team Rank as the other order", async () => {
		veterans = [
			// A gold, a white and her unique on record: 1,200 + 500 + her unique, plus the start and position lines.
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

	it("moves a runner who is already on the team, and the two trade places", async () => {
		veterans = [makeVeteran(11, 1, { rank_score: 15000 }), makeVeteran(12, 2, { rank_score: 20000 })]
		saved = lineup({ mile: [newSlot(1, "pace", 11), null, null], long: [newSlot(2, "end", 12), null, null] })
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Long slot 1: Gold Ship, End" }))
		fireEvent.click(screen.getByRole("button", { name: "Change veteran" }))
		const picker = screen.getByRole("dialog", { name: "Long · Slot 1 · Ace" })
		expect(within(picker).getByText("In Mile now, she would move")).toBeInTheDocument()
		fireEvent.click(within(picker).getByRole("button", { name: /Oguri Cap/ }))
		expect(screen.getByRole("button", { name: /^Long slot 1: Oguri Cap/ })).toBeInTheDocument()
		expect(screen.getByRole("button", { name: /^Mile slot 1: Gold Ship/ })).toBeInTheDocument()
	})
})

describe("a slot's window", () => {
	it("shows the sum, changes her strategy, makes her the Ace and removes her", async () => {
		veterans = [makeVeteran(11, 1, { rank_score: 10000, apt: { ...ALL_A, end: 1 } }), makeVeteran(12, 2, { rank_score: 20000 })]
		saved = lineup({ mile: [newSlot(2, "end", 12), newSlot(1, "pace", 11), null] })
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Mile slot 2: Oguri Cap, Pace" }))
		const panel = screen.getByRole("complementary", { name: "Mile · Slot 2" })
		expect(within(panel).getByText("Adds to Team Rank").parentElement).toHaveTextContent("10,000")
		// End G counts 70%.
		fireEvent.click(within(panel).getByRole("button", { name: /End/ }))
		expect(screen.getByRole("button", { name: "Mile slot 2: Oguri Cap, End" })).toBeInTheDocument()
		expect(within(screen.getByRole("complementary", { name: "Mile · Slot 2" })).getByText("Adds to Team Rank").parentElement).toHaveTextContent("7,000")
		fireEvent.click(screen.getByRole("button", { name: "Make her the Ace" }))
		expect(screen.getByRole("button", { name: "Mile slot 1: Oguri Cap, End" })).toBeInTheDocument()
		fireEvent.click(within(screen.getByRole("complementary", { name: "Mile · Slot 1 · Ace" })).getByRole("button", { name: "Remove" }))
		expect(screen.getByRole("button", { name: "Mile slot 1, empty" })).toBeInTheDocument()
		expect(screen.queryByRole("complementary")).not.toBeInTheDocument()
	})
})

describe("the Score check", () => {
	it("lists what the lineup's letters cost, and a line's button opens that slot on the board", async () => {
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
		expect(screen.getByRole("complementary", { name: "Dirt · Slot 1 · Ace" })).toBeInTheDocument()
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

describe("what a slot has on offer", () => {
	it("adds up her skills on record, with the Ace's bonus", async () => {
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
		const panel = screen.getByRole("complementary", { name: "Mile · Slot 1 · Ace" })
		expect(within(panel).getByText("On offer in one Mile race")).toBeInTheDocument()
		expect(within(panel).getByText("Her Unique").closest("li")).toHaveTextContent("Unique, level 3")
		expect(within(panel).getByText("Gold skills").closest("li")).toHaveTextContent("1 × 1,200")
		expect(within(panel).getByText("As the Ace").closest("li")).toHaveTextContent("10% more")
	})

	it("says so when her skills are not on record", async () => {
		veterans = [makeVeteran(11, 1, { source: "manual" })]
		saved = lineup({ mile: [null, newSlot(1, "pace", 11), null] })
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Mile slot 2: Oguri Cap, Pace" }))
		expect(within(screen.getByRole("complementary", { name: "Mile · Slot 2" })).getByText(/Her skills are not on record/)).toBeInTheDocument()
	})
})

describe("comparing two veterans", () => {
	it("is offered only against the veteran in the slot, shows both and swaps her in on the player's say", async () => {
		veterans = [makeVeteran(11, 1, { rank_score: 15000 }), makeVeteran(12, 2, { rank_score: 20000, running_style: 4 })]
		saved = lineup({ long: [newSlot(1, "pace", 11), null, null] })
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Long slot 1: Oguri Cap, Pace" }))
		fireEvent.click(screen.getByRole("button", { name: "Change veteran" }))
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
		expect(screen.getByRole("button", { name: "Long slot 1: Gold Ship, End" })).toBeInTheDocument()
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

	it("makes a slot the same uma, stronger: her veteran stays, a target and its letters count, and the goal is saved", async () => {
		dirtB()
		show()
		await toGoal()
		fireEvent.click(screen.getByRole("button", { name: "Dirt slot 1: Oguri Cap, Pace" }))
		let panel = screen.getByRole("complementary", { name: "Dirt · Slot 1 · Ace" })
		const choice = within(panel).getByRole("group", { name: "In the goal" })
		expect(within(choice).getByRole("button", { name: "Same as now" })).toHaveAttribute("aria-pressed", "true")
		fireEvent.click(within(choice).getByRole("button", { name: "Same uma, stronger" }))
		panel = screen.getByRole("complementary", { name: "Dirt · Slot 1 · Ace" })
		// 17,611 starts at 19,000; Dirt B still counts 90% of it: 17,100.
		expect(within(panel).getByLabelText("Target evaluation")).toHaveValue("19,000")
		expect(within(panel).getByText("now 17,611")).toBeInTheDocument()
		expect(within(panel).getByText("Adds to Team Rank").parentElement).toHaveTextContent("17,100")
		// Aim for Dirt A and the whole target counts.
		fireEvent.change(within(panel).getByLabelText("Dirt letter to aim for"), { target: { value: "7" } })
		expect(within(screen.getByRole("complementary", { name: "Dirt · Slot 1 · Ace" })).getByText("Adds to Team Rank").parentElement).toHaveTextContent("19,000")
		const slot = screen.getByRole("button", { name: "Dirt slot 1: Oguri Cap, Pace" })
		expect(within(slot).getByText("Stronger")).toBeInTheDocument()
		expect(within(slot).getByText("+3,151")).toBeInTheDocument()
		expect(screen.getByText("1 slot changes · 1 still to train")).toBeInTheDocument()
		await waitFor(() => expect(puts).toHaveLength(1), { timeout: 4000 })
		expect(puts[0].kind).toBe("goal")
		expect(puts[0].races.dirt[0]).toMatchObject({ uma: 1, trained_uma: 11, target_score: 19000, target_surface: 7 })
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

	it("offers Same as now and Stronger only where the current lineup has someone to keep", async () => {
		veterans = [makeVeteran(11, 1)]
		saved = {
			current: lineup({ mile: [newSlot(1, "pace", 11), null, null] }).current,
			goal: { kind: "goal", updated_at: "2026-12-14T00:00:00Z", races: { ...emptyRaces(), mile: [newSlot(1, "pace", 11), newSlot(2, "end"), null] } },
		}
		show()
		await toGoal()
		fireEvent.click(screen.getByRole("button", { name: "Mile slot 2: Gold Ship, End" }))
		const choice = within(screen.getByRole("complementary", { name: "Mile · Slot 2" })).getByRole("group", { name: "In the goal" })
		expect(within(choice).getByRole("button", { name: "Someone else" })).toHaveAttribute("aria-pressed", "true")
		expect(within(choice).getByRole("button", { name: "Same as now" })).toBeDisabled()
		expect(within(choice).getByRole("button", { name: "Same uma, stronger" })).toBeDisabled()
	})
})

describe("Train next", () => {
	it("names each race's weakest place as a Team Rank gap, with all four strategies", async () => {
		veterans = [makeVeteran(11, 1, { rank_score: 20000 }), makeVeteran(12, 2, { rank_score: 16000 })]
		saved = lineup({ long: [newSlot(1, "pace", 11), newSlot(2, "end", 12), null] })
		show()
		fireEvent.click(await screen.findByRole("tab", { name: "Train next" }))
		expect(screen.getByText("Sized by Team Rank only. It says nothing about who wins a race.")).toBeInTheDocument()
		// The level is (20,000 + 16,000) / 2 = 18,000, and Long's third place is empty.
		const long = screen.getByRole("region", { name: "Long, slot 3" })
		expect(within(long).getByText("+18,000")).toBeInTheDocument()
		expect(within(long).getByText("Team Rank, at your top fifteen's average of 18,000")).toBeInTheDocument()
		// Both race-mates' strategies are marked, and neither is left out.
		const strategies = within(long).getByText("Strategies").parentElement as HTMLElement
		expect(strategies).toHaveTextContent("FrontPace · in the raceLateEnd · in the race")
		// Smart Falcon starts with Turf E, so she is not listed; nobody else is off the team.
		expect(within(long).getByText("None that aren't on the team already")).toBeInTheDocument()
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
