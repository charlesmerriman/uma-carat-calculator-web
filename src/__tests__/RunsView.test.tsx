import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import { useEffect } from "react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { RaceEvent } from "../types"
import type { CatalogueUma, PvpTeam } from "../types/pvpTeam"
import { makeVeteran } from "./fixtures/teamTrialsFixture"
import replayFixture from "./fixtures/umadumpReplay.json"

/**
 * The CM Runs view: who may use it, starting a ticket's lineup (one ticket,
 * or every ticket left at once), logging races
 * with the race buttons, notes, skips, the finals, and what a refused save
 * looks like. The counting rules have
 * unit tests (pvpRuns.test.ts); the routes are the API's tests.
 *
 * The event starts in 2099, so the view opens on Day 1.
 */

const CM = {
	id: 10,
	name: "Aquarius Cup",
	event_type: "champions_meeting",
	cm_number: 10,
	start_date: "2099-03-06T00:00:00Z",
	end_date: "2099-03-12T00:00:00Z",
} as RaceEvent
const LOH = { ...CM, event_type: "league_of_heroes", loh_number: 1 } as unknown as RaceEvent

const uma = (id: number, name: string, game_id: number) => ({ id, name, game_id, portrait: null, image: null, skills: [], apt: {} }) as unknown as CatalogueUma
// Kitasan Black is never on the team: she's the uma that beats it. The game
// ids are the outfits in the replay fixture (fixtures/umadumpReplay.json), so
// its three are this team and its winner is uma 44.
const UMAS = [uma(41, "Oguri Cap", 106801), uma(42, "Maruzensky", 102001), uma(43, "Gold Ship", 101502), uma(44, "Kitasan Black", 100601)]

const TEAM: PvpTeam = {
	key: "t1",
	id: 1,
	kind: "cm",
	event: 10,
	name: "",
	notes: [],
	isFocus: false,
	updatedAt: 0,
	members: [
		{ position: 0, uma: 41, style: "pace", cards: [] },
		{ position: 1, uma: 42, style: "front", cards: [] },
		{ position: 2, uma: 43, style: "end", cards: [] },
	],
}

/** The one finish the Finals tests log: Graded, Group A, 2nd. */
const RANKS = vi.hoisted(() => [
	{
		id: 1, name: "Second", income_amount: 2400, uma_ticket_amount: 4, support_ticket_amount: 4, ssr_shard_amount: 0, sr_shard_amount: 0,
		day_amounts: [130, 130, 170, 170, 1800], finals_league: "graded", finals_group: "A", finals_place: 2,
	},
])

const session = vi.hoisted(() => ({ signedIn: true }))
// The account's veterans, as GET /trained-umas answers.
const veterans = vi.hoisted(() => ({ list: [] as unknown[], viewer: 1 }))
// The event's logged runs, as GET /pvp-runs answers.
const runs = vi.hoisted(() => ({ list: [] as unknown[] }))
// The player's gallery posts, and what a PATCH on one answers.
const myPosts = vi.hoisted(() => ({ list: [] as unknown[], patched: {} as unknown }))
// Set: every save waits on it.
const finalsSave = vi.hoisted(() => ({ hold: null as Promise<Response> | null }))
const teams = vi.hoisted(() => ({ list: [] as PvpTeam[] }))
const toastError = vi.hoisted(() => vi.fn())
const toastSuccess = vi.hoisted(() => vi.fn())

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: toastError, success: toastSuccess }) }))
// The umadump watch keeps its folder in IndexedDB; here there is none (CmRunsWatch.test.tsx has it).
vi.mock("idb-keyval", () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined), del: vi.fn(async () => undefined), update: vi.fn(async () => undefined) }))
vi.mock("../services/CalculatorContext", () => ({
	useCalculatorDataSafe: () => null,
	useCalculatorData: () => ({ calculationConstants: DEFAULT_CONSTANTS, championsMeetingRankData: RANKS }),
}))
vi.mock("../services/AuthContext", async () => ({
	...(await vi.importActual<typeof import("../services/AuthContext")>("../services/AuthContext")),
	useAccount: () => ({ isLoggedIn: session.signedIn, status: session.signedIn ? "ready" : "anonymous", account: null }),
}))
vi.mock("../services/PvpTeamsContext", () => ({
	usePvpTeams: () => ({ teams: teams.list, ensureLoaded: () => {} }),
}))
vi.mock("../hooks/usePvpCatalogue", () => ({
	usePvpCatalogue: () => ({ status: "ready", catalogue: { umas: UMAS, support_cards: [], skills: [] }, umasById: new Map(UMAS.map((entry) => [entry.id, entry])), skillsById: new Map() }),
}))

const { RunsView } = await import("../components/pvp/RunsView")

const fetchMock = vi.fn()

/** Every DELETE sent so far, by path. */
function deletes(): string[] {
	return fetchMock.mock.calls
		.filter(([, init]) => (init as RequestInit | undefined)?.method === "DELETE")
		.map(([url]) => new URL(String(url), "http://api").pathname)
}

/** One logged day ticket, as GET /pvp-runs answers. */
const logged = (ticket: number, races: Array<{ race: number; winner: number | null }>, extra: Record<string, unknown> = {}) => ({
	kind: "cm", event: 10, stage: "day", day: 1, ticket, races,
	runners: TEAM.members.map(({ position, uma, style }) => ({ position, uma, style, trained_uma: null })),
	finals_group: "", placement: null, note: "", skipped: false, updated_at: "", ...extra,
})

/** Five races, all logged. */
const RACES_DONE = [1, 2, 3, 4, 5].map((race) => ({ race, winner: race % 2 ? 0 : null }))

/** Every PUT body sent so far, by path. */
function puts(): Array<{ path: string; body: Record<string, unknown> }> {
	return fetchMock.mock.calls
		.filter(([, init]) => (init as RequestInit | undefined)?.method === "PUT")
		.map(([url, init]) => ({
			path: new URL(String(url), "http://api").pathname,
			body: JSON.parse(String((init as RequestInit).body)) as Record<string, unknown>,
		}))
}

/** One entry of a bulk save: its slot, and the ticket's body (null clears it). */
type SentSlot = { stage: string; day?: number; ticket?: number; run: { runners: unknown[] } | null }

/**
 * Every bulk save sent so far (PUT .../slots), as its list of slots. One
 * entry here is ONE request, however many tickets it carries.
 */
function bulkSaves(): SentSlot[][] {
	return puts()
		.filter((put) => put.path === "/pvp-runs/cm/10/slots")
		.map((put) => put.body.slots as SentSlot[])
}

/** How many requests that write were sent (everything but the GETs). */
function writesSent(): number {
	return fetchMock.mock.calls.filter(([, init]) => ((init as RequestInit | undefined)?.method ?? "GET") !== "GET").length
}

/** The latest success toast's Undo. */
function undo() {
	const [, options] = toastSuccess.mock.calls.at(-1) as [string, { action: { onClick: () => void } }]
	options.action.onClick()
}

/** The page's query cache, for a test that reads what a save did to it. */
const cache = { client: null as QueryClient | null }
function KeepCache() {
	const client = useQueryClient()
	useEffect(() => {
		cache.client = client
	}, [client])
	return null
}

function show(event: RaceEvent = CM) {
	return render(
		<MemoryRouter>
			<TestQueryProvider>
				<KeepCache />
				<RunsView event={event} onOpenMyTeam={() => {}} />
			</TestQueryProvider>
		</MemoryRouter>
	)
}

beforeEach(() => {
	session.signedIn = true
	teams.list = [TEAM]
	veterans.list = []
	runs.list = []
	myPosts.list = []
	finalsSave.hold = null
	fetchMock.mockImplementation((url: string, init?: RequestInit) => {
		if (init?.method === "PATCH") return Promise.resolve(new Response(JSON.stringify(myPosts.patched), { status: 200 }))
		if (init?.method && init.method !== "GET") return finalsSave.hold ?? Promise.resolve(new Response("{}", { status: 200 }))
		if (String(url).endsWith("/gallery/my-posts")) return Promise.resolve(new Response(JSON.stringify(myPosts.list), { status: 200 }))
		if (/\/trained-umas\/\d+$/.test(String(url))) return Promise.resolve(new Response(JSON.stringify({ id: 0, game_data: { viewer_id: veterans.viewer } }), { status: 200 }))
		const body = JSON.stringify(String(url).includes("/trained-umas") ? veterans.list : String(url).includes("/pvp-runs") ? runs.list : [])
		return Promise.resolve(new Response(body, { status: 200 }))
	})
	vi.stubGlobal("fetch", fetchMock)
})

afterEach(() => {
	vi.unstubAllGlobals()
	fetchMock.mockReset()
	toastError.mockReset()
	toastSuccess.mockReset()
})

// The picture itself is RunsPicture.test.tsx's.
describe("Share picture", () => {
	const button = () => screen.queryByRole("button", { name: "Share picture" })

	it("shows once a day's race is logged, never for a lineup or a skip alone", async () => {
		runs.list = [logged(1, []), logged(2, [], { runners: [], skipped: true })]
		const { unmount } = show()
		expect(await screen.findByRole("tab", { name: /Day 1/ })).toBeTruthy()
		expect(button()).toBeNull()
		unmount()
		runs.list = [logged(1, [{ race: 1, winner: null }])]
		show()
		expect(await screen.findByRole("button", { name: "Share picture" })).toBeTruthy()
	})

	it("shows for the Finals alone", async () => {
		runs.list = [logged(1, [{ race: 1, winner: 0 }], { stage: "final", day: null, ticket: null, placement: 1 })]
		show()
		expect(await screen.findByRole("button", { name: "Share picture" })).toBeTruthy()
	})

	it("shows on a League of Heroes too, from its first race and never for a placement alone", async () => {
		runs.list = [logged(1, [], { kind: "loh", stage: "final", day: null, ticket: null, placement: 214 })]
		const { unmount } = show(LOH)
		expect(await screen.findByRole("tab", { name: /Tickets\s*26-30/ })).toBeTruthy()
		expect(button()).toBeNull()
		unmount()
		runs.list = [logged(1, RACES_DONE, { kind: "loh" })]
		show(LOH)
		expect(await screen.findByRole("button", { name: "Share picture" })).toBeTruthy()
	})
})

describe("who can log runs", () => {
	it("asks a guest to sign in and fetches nothing", () => {
		session.signedIn = false
		show()
		expect(screen.getByText(/Sign in to log your tickets/)).toBeTruthy()
		expect(screen.getByRole("link", { name: "Sign in" })).toBeTruthy()
		expect(fetchMock).not.toHaveBeenCalled()
	})

	it("logs a League of Heroes in tickets, never days, then the Top 96", async () => {
		runs.list = [logged(1, RACES_DONE, { kind: "loh", day: 2 })]
		show(LOH)
		expect(await screen.findByRole("tab", { name: /Tickets\s*26-30/ })).toBeTruthy()
		expect(screen.queryByRole("tab", { name: /^Day/ })).toBeNull()
		// The first five have nothing logged, so that's where it opens.
		expect(screen.getByText("Ticket 5")).toBeTruthy()
		expect(screen.queryByText("Ticket 6")).toBeNull()

		fireEvent.click(screen.getByRole("tab", { name: /Tickets\s*6-10/ }))
		expect(screen.getByText("Ticket 6")).toBeTruthy()

		fireEvent.click(screen.getByRole("tab", { name: /Placement/ }))
		// The team has to be one registered on the days, so that's what's offered.
		fireEvent.click(screen.getByRole("button", { name: "Same three as Ticket 6" }))
		await waitFor(() => expect(puts().at(-1)?.path).toMatch(/\/pvp-runs\/loh\/10\/final$/))
		expect(puts().at(-1)?.body.runners).toHaveLength(3)

		const placement = await screen.findByLabelText("Your placement")
		// The league and the group are a Champions Meeting's.
		expect(screen.queryByRole("radiogroup", { name: "Your league" })).toBeNull()
		fireEvent.change(placement, { target: { value: "42" } })
		fireEvent.blur(placement)
		await waitFor(() => expect(puts().at(-1)?.body.placement).toBe(42))
	})

	it("sends a placement the game can't give back to the saved one", async () => {
		show(LOH)
		fireEvent.click(await screen.findByRole("tab", { name: /Placement/ }))
		const placement = await screen.findByLabelText("Your placement")
		fireEvent.change(placement, { target: { value: "1000001" } })
		fireEvent.blur(placement)
		expect(toastError).toHaveBeenCalledWith("A placement is 1 to 1,000,000.")
		expect(puts()).toEqual([])
	})

	it("sends a player with no team to My team", async () => {
		teams.list = []
		show()
		expect(await screen.findByText("Who's running this CM?")).toBeTruthy()
		expect(screen.getAllByRole("button", { name: "Open My Team" })).toHaveLength(1)
		expect(screen.queryByRole("region", { name: "Ticket 1" })).toBeNull()
	})
})

describe("logging a ticket", () => {
	it("copies a team in, then saves each race as it is tapped", async () => {
		show()
		const ticket = await screen.findByRole("region", { name: "Ticket 1" })
		fireEvent.click(within(ticket).getByRole("button", { name: "Use Team 1" }))

		await waitFor(() => expect(puts()).toHaveLength(1))
		expect(puts()[0].path).toBe("/pvp-runs/cm/10/day/1/ticket/1")
		expect(puts()[0].body.runners).toEqual([
			{ position: 0, uma: 41, style: "pace", is_debuffer: false, trained_uma: null },
			{ position: 1, uma: 42, style: "front", is_debuffer: false, trained_uma: null },
			{ position: 2, uma: 43, style: "end", is_debuffer: false, trained_uma: null },
		])

		// The ticket just started is the open one: one button per uma and Loss, per race.
		fireEvent.click(await within(ticket).findByRole("button", { name: "Ticket 1, race 1: Oguri Cap won" }))
		fireEvent.click(within(ticket).getByRole("button", { name: "Ticket 1, race 2: Loss" }))
		await waitFor(() => expect(puts()).toHaveLength(3))
		expect(puts()[2].body.races).toEqual([{ race: 1, winner: 0 }, { race: 2, winner: null }])
		expect(within(ticket).getByRole("button", { name: "Ticket 1, race 1: Oguri Cap won" })).toHaveAttribute("aria-pressed", "true")

		const summary = screen.getByRole("complementary", { name: "Your win rates" })
		expect(within(summary).getByText("1 of 2 races")).toBeTruthy()
		expect(within(summary).getByText("1 ticket used")).toBeTruthy()
	})

	it("puts one team on every ticket and the Finals in one tap", async () => {
		show()
		const bar = await screen.findByRole("region", { name: "Every ticket left" })
		expect(within(bar).getByText("16 tickets and the Finals not raced yet.")).toBeTruthy()
		fireEvent.click(within(bar).getByRole("button", { name: "Use Team 1 for all of them" }))

		// Seventeen tickets, ONE request (it was seventeen, which is what kept
		// the API's request limit high).
		await waitFor(() => expect(bulkSaves()).toHaveLength(1))
		expect(writesSent()).toBe(1)
		const [slots] = bulkSaves()
		expect(slots).toHaveLength(17)
		expect(slots[0]).toMatchObject({ stage: "day", day: 1, ticket: 1 })
		expect(slots).toContainEqual(expect.objectContaining({ stage: "day", day: 4, ticket: 4 }))
		expect(slots[16]).toMatchObject({ stage: "final" })
		expect(slots.every((slot) => slot.run?.runners.length === 3)).toBe(true)
		expect(toastSuccess).toHaveBeenCalledWith("Team 1 is on every ticket left.", expect.objectContaining({ action: expect.anything() }))
		// Nothing is raced yet, so the bar stays, now offering Clear; Ticket 1 is open with its race buttons.
		await waitFor(() => expect(within(bar).getByRole("button", { name: "Clear them" })).toBeTruthy())
		expect(screen.getByRole("button", { name: "Ticket 1, race 1: Oguri Cap won" })).toBeTruthy()

		// Undo is one request too: nothing was on any of them, so each is cleared.
		undo()
		await waitFor(() => expect(bulkSaves()).toHaveLength(2))
		expect(writesSent()).toBe(2)
		expect(bulkSaves()[1]).toHaveLength(17)
		expect(bulkSaves()[1].every((slot) => slot.run === null)).toBe(true)
		expect(bulkSaves()[1][16]).toMatchObject({ stage: "final" })
		// The screen is back where it started.
		await waitFor(() => expect(within(bar).queryByRole("button", { name: "Clear them" })).toBeNull())
		expect(within(bar).getByText("16 tickets and the Finals not raced yet.")).toBeTruthy()
	})

	it("puts everything back and says so when the bulk save is refused", async () => {
		show()
		const bar = await screen.findByRole("region", { name: "Every ticket left" })
		// The server saves a list all or nothing: a refusal means none of the
		// seventeen was kept, so the runs it answers afterwards are still empty.
		fetchMock.mockImplementation((_url: string, init?: RequestInit) =>
			Promise.resolve(
				init?.method === "PUT"
					? new Response(
							JSON.stringify({ error: "That team isn't one of yours for this event.", slot: { stage: "day", day: 1, ticket: 1 } }),
							{ status: 400 }
						)
					: new Response("[]", { status: 200 })
			)
		)
		fireEvent.click(within(bar).getByRole("button", { name: "Use Team 1 for all of them" }))
		// At once, before the answer: the team is on every ticket.
		expect(within(bar).getByText("16 tickets and the Finals not raced yet, 17 with a team on.")).toBeTruthy()

		// One request, so one message (the API's own sentence), not seventeen.
		await waitFor(() => expect(toastError).toHaveBeenCalledWith("That team isn't one of yours for this event."))
		expect(toastError).toHaveBeenCalledTimes(1)
		expect(writesSent()).toBe(1)
		expect(await screen.findByText("Not saved")).toBeTruthy()
		// The runs are read again, and the screen shows what the server kept: nothing.
		await waitFor(() => expect(within(bar).getByText("16 tickets and the Finals not raced yet.")).toBeTruthy())
		expect(within(bar).queryByRole("button", { name: "Clear them" })).toBeNull()
		expect(screen.queryByRole("button", { name: "Ticket 1, race 1: Oguri Cap won" })).toBeNull()
	})

	it("offers every team as its own button, and replaces tickets that only hold a team", async () => {
		teams.list = [TEAM, { ...TEAM, key: "t2", id: 2, name: "Plan B", members: TEAM.members.slice(0, 2) }]
		// Ticket 1 holds Team 1 with nothing raced; Ticket 2 is raced and stays.
		runs.list = [logged(1, []), logged(2, [{ race: 1, winner: 0 }])]
		show()
		const bar = await screen.findByRole("region", { name: "Every ticket left" })
		fireEvent.click(within(bar).getByRole("button", { name: "Use Plan B for all of them" }))

		await waitFor(() => expect(bulkSaves()).toHaveLength(1))
		const [slots] = bulkSaves()
		expect(slots).toHaveLength(16)
		expect(slots.every((slot) => slot.run?.runners.length === 2)).toBe(true)
		expect(slots).not.toContainEqual(expect.objectContaining({ day: 1, ticket: 2 }))
	})

	it("clears every ticket left, and Undo puts them back", async () => {
		runs.list = [logged(1, []), logged(2, [])]
		show()
		const bar = await screen.findByRole("region", { name: "Every ticket left" })
		fireEvent.click(within(bar).getByRole("button", { name: "Clear them" }))
		// Both tickets cleared in one request (`run: null`), no DELETE each.
		await waitFor(() => expect(bulkSaves()).toHaveLength(1))
		expect(bulkSaves()[0]).toEqual([
			{ stage: "day", day: 1, ticket: 1, run: null },
			{ stage: "day", day: 1, ticket: 2, run: null },
		])
		expect(deletes()).toEqual([])

		expect(toastSuccess.mock.calls.at(-1)?.[0]).toBe("Cleared the teams from every ticket left.")
		undo()
		// And one request puts both lineups back.
		await waitFor(() => expect(bulkSaves()).toHaveLength(2))
		expect(writesSent()).toBe(2)
		expect(bulkSaves()[1].map(({ day, ticket, run }) => [day, ticket, run?.runners.length])).toEqual([[1, 1, 3], [1, 2, 3]])
	})

	it("clears a single ticket on that ticket's own route", async () => {
		// A list of one is not worth the bulk route: it is the DELETE a tap sends.
		runs.list = [logged(1, [])]
		show()
		const bar = await screen.findByRole("region", { name: "Every ticket left" })
		fireEvent.click(within(bar).getByRole("button", { name: "Clear them" }))
		await waitFor(() => expect(deletes()).toEqual(["/pvp-runs/cm/10/day/1/ticket/1"]))
		expect(bulkSaves()).toEqual([])
	})

	it("puts a team on one day's tickets", async () => {
		teams.list = [TEAM, { ...TEAM, key: "t2", id: 2, name: "Plan B", members: TEAM.members.slice(0, 2) }]
		show()
		const day = await screen.findByRole("group", { name: "All of Day 1" })
		fireEvent.click(within(day).getByRole("button", { name: "Plan B" }))
		await waitFor(() => expect(bulkSaves()).toHaveLength(1))
		expect(writesSent()).toBe(1)
		expect(bulkSaves()[0].map(({ stage, day, ticket }) => [stage, day, ticket])).toEqual([
			["day", 1, 1], ["day", 1, 2], ["day", 1, 3], ["day", 1, 4],
		])
		expect(toastSuccess).toHaveBeenCalledWith("Plan B is on Day 1's tickets.", expect.anything())
	})

	it("names the team a ticket is filled from, and says it follows it until raced", async () => {
		show()
		const ticket = await screen.findByRole("region", { name: "Ticket 1" })
		fireEvent.click(within(ticket).getByRole("button", { name: "Use Team 1" }))
		await waitFor(() => expect(puts()).toHaveLength(1))
		expect(puts()[0].body.team).toBe(1)
	})

	it("shows which team an unraced ticket follows, and nothing once it is raced", async () => {
		runs.list = [logged(1, [], { team: 1 }), logged(2, [{ race: 1, winner: 0 }], { team: 1 })]
		show()
		const first = await screen.findByRole("region", { name: "Ticket 1" })
		expect(within(first).getByText(/follows Team 1/)).toBeTruthy()
		fireEvent.click(within(screen.getByRole("region", { name: "Ticket 2" })).getByRole("button", { name: /^Ticket 2/ }))
		expect(within(screen.getByRole("region", { name: "Ticket 2" })).queryByText(/follows/)).toBeNull()
	})

	it("clears a race with a second tap", async () => {
		runs.list = [logged(1, [{ race: 1, winner: 0 }, { race: 2, winner: 1 }])]
		show()
		const ticket = await screen.findByRole("region", { name: "Ticket 1" })
		fireEvent.click(within(ticket).getByRole("button", { name: "Ticket 1, race 2: Maruzensky won" }))
		await waitFor(() => expect(puts()).toHaveLength(1))
		expect(puts()[0].body.races).toEqual([{ race: 1, winner: 0 }])
	})

	it("offers only teams, the one the ticket before ran first", async () => {
		teams.list = [TEAM, { ...TEAM, key: "t2", id: 2, name: "Plan B", members: TEAM.members.slice(0, 2) }]
		show()
		const first = await screen.findByRole("region", { name: "Ticket 1" })
		fireEvent.click(within(first).getByRole("button", { name: "Use Plan B" }))
		const second = screen.getByRole("region", { name: "Ticket 2" })
		await waitFor(() => expect(within(second).getAllByRole("button", { name: /^Use / })[0]).toHaveTextContent("Use Plan B"))
		expect(within(second).getByRole("button", { name: "Use Team 1" })).toBeTruthy()
		expect(within(second).queryByRole("button", { name: /Same three/ })).toBeNull()
	})

	it("opens the ticket in progress and folds the rest", async () => {
		runs.list = [logged(1, RACES_DONE), logged(2, [{ race: 1, winner: 2 }])]
		show()
		const done = await screen.findByRole("region", { name: "Ticket 1" })
		expect(within(done).getByRole("button", { name: /^Ticket 1, All 5 raced/ })).toHaveAttribute("aria-expanded", "false")
		const current = screen.getByRole("region", { name: "Ticket 2" })
		expect(within(current).getByRole("button", { name: /^Ticket 2, 4 to go/ })).toHaveAttribute("aria-expanded", "true")
		expect(within(current).getByRole("button", { name: "Ticket 2, race 1: Gold Ship won" })).toBeTruthy()
		expect(within(done).queryByRole("button", { name: /race 1:/ })).toBeNull()
	})

	it("saves a note when the field is left", async () => {
		runs.list = [logged(1, [{ race: 1, winner: 0 }])]
		show()
		const ticket = await screen.findByRole("region", { name: "Ticket 1" })
		const note = within(ticket).getByRole("textbox", { name: "Note for Ticket 1" })
		fireEvent.change(note, { target: { value: "  Rainy, Oguri blocked " } })
		fireEvent.blur(note)
		await waitFor(() => expect(puts()).toHaveLength(1))
		expect(puts()[0].body).toMatchObject({ note: "Rainy, Oguri blocked" })
	})

	it("says when a save is refused", async () => {
		show()
		const ticket = await screen.findByRole("region", { name: "Ticket 1" })
		fetchMock.mockImplementation((_url: string, init?: RequestInit) =>
			Promise.resolve(
				init?.method === "PUT"
					? new Response(JSON.stringify({ error: "A ticket is 5 races." }), { status: 400 })
					: new Response("[]", { status: 200 })
			)
		)
		fireEvent.click(within(ticket).getByRole("button", { name: "Use Team 1" }))
		await waitFor(() => expect(toastError).toHaveBeenCalledWith("A ticket is 5 races."))
		expect(await screen.findByText("Not saved")).toBeTruthy()
	})
})

describe("won, not sure who", () => {
	const column = (scope: HTMLElement, race: number) => within(scope).queryByRole("button", { name: `Ticket 1, race ${race}: Won, not sure who` })

	it("is a column behind its button, one tap logs and a second clears", async () => {
		runs.list = [logged(1, [])]
		show()
		const ticket = await screen.findByRole("region", { name: "Ticket 1" })
		const button = within(ticket).getByRole("button", { name: "Not sure who won" })
		expect(column(ticket, 1)).toBeNull()
		fireEvent.click(button)
		expect(button).toHaveAttribute("aria-pressed", "true")

		fireEvent.click(column(ticket, 1)!)
		await waitFor(() => expect(puts().at(-1)?.body.races).toEqual([{ race: 1, winner: 9 }]))
		expect(column(ticket, 1)).toHaveAttribute("aria-pressed", "true")
		expect(within(ticket).getByTitle("Race 1: won, not sure who")).toBeTruthy()
		const summary = screen.getByRole("complementary", { name: "Your win rates" })
		expect(within(summary).getByText("Not sure who").closest("li")).toHaveTextContent("Not sure who100%1 of 1 won")
		expect(within(summary).getAllByText("1 race")).toHaveLength(3)

		fireEvent.click(column(ticket, 1)!)
		await waitFor(() => expect(puts().at(-1)?.body.races).toEqual([]))
		fireEvent.click(button)
		expect(column(ticket, 1)).toBeNull()
	})

	it("always shows on a ticket that has one, and new umas keep the win", async () => {
		teams.list = [TEAM, { ...TEAM, key: "t2", id: 2, members: TEAM.members.map((member) => (member.position === 0 ? { ...member, uma: 44 } : member)) }]
		runs.list = [logged(1, [{ race: 1, winner: 9 }, { race: 2, winner: null }])]
		show()
		const ticket = await screen.findByRole("region", { name: "Ticket 1" })
		expect(column(ticket, 1)).toHaveAttribute("aria-pressed", "true")
		fireEvent.click(within(ticket).getByRole("button", { name: "Change umas" }))
		fireEvent.click(await within(ticket).findByRole("button", { name: /Team 2/ }))
		await waitFor(() => expect(puts()).toHaveLength(1))
		expect(puts()[0].body.runners).toContainEqual(expect.objectContaining({ uma: 44 }))
		expect(puts()[0].body.races).toEqual([{ race: 1, winner: 9 }, { race: 2, winner: null }])
	})

	it("is not on a League of Heroes or the Finals", async () => {
		runs.list = [logged(1, [], { kind: "loh" })]
		const { unmount } = show(LOH)
		expect(await screen.findByRole("button", { name: "Ticket 1, race 1: Loss" })).toBeTruthy()
		expect(screen.queryByRole("button", { name: "Not sure who won" })).toBeNull()
		unmount()
		runs.list = [logged(1, [], { stage: "final", day: null, ticket: null })]
		show()
		fireEvent.click(await screen.findByRole("tab", { name: /Finals/ }))
		expect(await screen.findByRole("button", { name: "The Finals race: Maruzensky won" })).toBeTruthy()
		expect(screen.queryByRole("button", { name: "Not sure who won" })).toBeNull()
	})
})

describe("skipping", () => {
	it("skips an unplayed ticket and takes it back", async () => {
		show()
		const ticket = await screen.findByRole("region", { name: "Ticket 1" })
		fireEvent.click(within(ticket).getByRole("button", { name: "Skip" }))
		await waitFor(() => expect(puts()).toHaveLength(1))
		expect(puts()[0].body).toMatchObject({ runners: [], races: [], skipped: true })

		const skipped = screen.getByRole("region", { name: "Ticket 1" })
		expect(within(skipped).getByText("Skipped")).toBeTruthy()
		// Nothing else was logged there, so taking it back clears the slot.
		fireEvent.click(within(skipped).getByRole("button", { name: "Undo" }))
		await waitFor(() => expect(deletes()).toEqual(["/pvp-runs/cm/10/day/1/ticket/1"]))
		expect(within(screen.getByRole("region", { name: "Ticket 1" })).getByRole("button", { name: "Use Team 1" })).toBeTruthy()
	})

	it("stops a ticket early, and logging another race reopens it", async () => {
		runs.list = [logged(1, [{ race: 1, winner: 0 }, { race: 2, winner: null }])]
		show()
		const ticket = await screen.findByRole("region", { name: "Ticket 1" })
		fireEvent.click(within(ticket).getByRole("button", { name: "Skip the rest" }))
		await waitFor(() => expect(puts()).toHaveLength(1))
		expect(puts()[0].body).toMatchObject({ skipped: true })
		// Still open after the write: the stop doesn't fold the ticket away.
		expect(within(ticket).getByText("Stopped after 2 races")).toBeTruthy()
		// Races 3 to 5 read as skipped, not as still to run.
		expect(within(ticket).getAllByText("Skipped")).toHaveLength(3)

		// Slow typing, not a stop: race 3 ran after all.
		fireEvent.click(within(ticket).getByRole("button", { name: "Ticket 1, race 3: Maruzensky won" }))
		await waitFor(() => expect(puts()).toHaveLength(2))
		expect(puts()[1].body).toMatchObject({ skipped: false })
		expect(within(ticket).queryByText(/Stopped after/)).toBeNull()
		expect(within(ticket).queryByText("Skipped")).toBeNull()
	})

	it("offers a day that is over to mark its unlogged tickets skipped", async () => {
		// Started 30 hours ago: today is Day 2, so Day 1 is over.
		const started = { ...CM, start_date: new Date(Date.now() - 30 * 3_600_000).toISOString() } as RaceEvent
		runs.list = [logged(1, [{ race: 1, winner: 0 }])]
		show(started)
		fireEvent.click(await screen.findByRole("tab", { name: /Day 1/ }))
		expect(screen.getByText("Day 1 is over. Nothing is logged for Tickets 2, 3 and 4.")).toBeTruthy()
		fireEvent.click(screen.getByRole("button", { name: "Mark the rest skipped" }))

		// One request for the three, not one each.
		await waitFor(() => expect(puts()).toHaveLength(1))
		expect(puts()[0].path).toBe("/pvp-runs/cm/10/slots")
		expect(puts()[0].body.slots).toMatchObject([2, 3, 4].map((ticket) => ({ stage: "day", day: 1, ticket, run: { skipped: true } })))
		expect(screen.queryByRole("button", { name: "Mark the rest skipped" })).toBeNull()
		const summary = screen.getByRole("complementary", { name: "Your win rates" })
		expect(within(summary).getByText("1 ticket used, 3 skipped")).toBeTruthy()
	})

	it("never offers it on the day that is on now", async () => {
		show()
		await screen.findByRole("region", { name: "Ticket 1" })
		expect(screen.queryByRole("button", { name: "Mark the rest skipped" })).toBeNull()
	})
})

describe("the day it is", () => {
	it("calls no day today while registration is open, and says when Round 1 starts", async () => {
		// The 2099 event has not started: CM 21 showed Day 1 as "Today" here.
		show()
		await screen.findByRole("region", { name: "Ticket 1" })
		expect(screen.queryByText("Today")).toBeNull()
		expect(screen.getByText(/^Round 1 · Starts \d{4}\/\d+\/\d+$/)).toBeTruthy()
	})

	it("badges the day that is on once Round 1 has started", async () => {
		const started = { ...CM, start_date: new Date(Date.now() - 30 * 3_600_000).toISOString() } as RaceEvent
		show(started)
		expect(within(await screen.findByRole("tab", { name: /Day 2/ })).getByText("Today")).toBeTruthy()
		expect(within(screen.getByRole("tab", { name: /Day 1/ })).queryByText("Today")).toBeNull()
	})

	it("calls no day today once Round 2 has ended, and opens on the Finals", async () => {
		// 100 hours in: Round 2 ended at 96, the Finals start at 120.
		const finalsRegistration = { ...CM, start_date: new Date(Date.now() - 100 * 3_600_000).toISOString() } as RaceEvent
		show(finalsRegistration)
		expect((await screen.findByRole("tab", { name: /Finals/ })).getAttribute("aria-selected")).toBe("true")
		expect(screen.queryByText("Today")).toBeNull()
	})
})

/** `wins` wins of five on a day ticket. */
const won = (day: number, ticket: number, wins: number, extra: Record<string, unknown> = {}) =>
	logged(ticket, [1, 2, 3, 4, 5].map((race) => ({ race, winner: race <= wins ? 0 : null })), { day, ...extra })
const FINAL_ROW = { stage: "final", day: null, ticket: null }

// The sums are runCarats.test.ts's; here, where they show and what is asked.
describe("carats", () => {
	const DAY_2 = [won(2, 1, 5), won(2, 2, 4), won(2, 3, 4), won(2, 4, 2)]
	const GRADED = logged(1, [], { ...FINAL_ROW, runners: [], finals_league: "graded" })
	const openDay = async (day: number) => {
		show()
		fireEvent.click(await screen.findByRole("tab", { name: new RegExp(`Day ${day}`) }))
		return within(screen.getByRole("region", { name: `Day ${day}` }))
	}

	it("shows none until the league is said, once, on the day card", async () => {
		runs.list = DAY_2
		const card = await openDay(2)
		expect(card.queryByText(/carats/)).toBeNull()
		expect(card.queryByRole("radiogroup", { name: "Your Round 2 group" })).toBeNull()

		fireEvent.click(card.getByRole("radio", { name: "Graded" }))
		await waitFor(() => expect(puts()).toHaveLength(1))
		expect(puts()[0].path).toBe("/pvp-runs/cm/10/final")
		expect(puts()[0].body).toMatchObject({ finals_league: "graded", runners: [], races: [] })
		// Each ticket, the fourth after its cost, and the day.
		expect(card.getAllByText("40 carats")).toHaveLength(2)
		expect(card.getByText("−10 carats")).toBeTruthy()
		expect(card.getByText("120 carats")).toBeTruthy()
	})

	it("asks for the Round 2 group on Days 3 and 4, beside a league already said", async () => {
		runs.list = [GRADED, won(3, 1, 5)]
		const card = await openDay(3)
		expect(card.getByRole("radio", { name: "Graded" })).toHaveAttribute("aria-checked", "true")
		expect(card.queryByText(/carats/)).toBeNull()
		fireEvent.click(within(card.getByRole("radiogroup", { name: "Your Round 2 group" })).getByRole("radio", { name: "Group B" }))
		await waitFor(() => expect(puts()).toHaveLength(1))
		expect(puts()[0].body).toMatchObject({ finals_league: "graded", round_two_group: "B" })
		expect(card.getByText("100 carats")).toBeTruthy()
	})

	it("gives a partly filled day no total, on the card or in the summary", async () => {
		runs.list = [GRADED, ...DAY_2.slice(0, 3)]
		const card = await openDay(2)
		// The three tickets, and nothing for the day.
		expect(card.getAllByText(/carats$/).map((node) => node.textContent)).toEqual(["50 carats", "40 carats", "40 carats"])
		expect(screen.queryByText("Carats earned")).toBeNull()
	})

	it("adds up what is known in the summary, and names it", async () => {
		runs.list = [...DAY_2, logged(1, [], { ...FINAL_ROW, finals_league: "graded", finals_group: "A", placement: 2 })]
		show()
		fireEvent.click(await screen.findByRole("tab", { name: /Finals/ }))
		const finals = within(screen.getByRole("region", { name: "Finals" }))
		expect(finals.getByText("1,800 carats")).toBeTruthy()
		expect(finals.getByText("4 uma, 4 support tickets")).toBeTruthy()
		const total = screen.getByText("Carats earned").parentElement!
		expect(total).toHaveTextContent("1,920")
		expect(total).toHaveTextContent("Day 2, Finals")
	})

	it("asks nothing where the site has no amounts", async () => {
		runs.list = DAY_2
		show({ ...CM, cm_number: 4 } as RaceEvent)
		expect(await screen.findByRole("tab", { name: /Day 1/ })).toBeTruthy()
		expect(screen.queryByRole("radiogroup", { name: "Your league" })).toBeNull()
	})
})

describe("did not qualify", () => {
	const openFinals = async () => {
		show()
		fireEvent.click(await screen.findByRole("tab", { name: /Finals/ }))
		return within(screen.getByRole("region", { name: "Finals" }))
	}

	it("is one tap with no team picked, pays 0 and no tickets, and Undo clears it", async () => {
		const finals = await openFinals()
		fireEvent.click(finals.getByRole("button", { name: "Did not qualify" }))
		await waitFor(() => expect(puts()).toHaveLength(1))
		expect(puts()[0].path).toBe("/pvp-runs/cm/10/final")
		expect(puts()[0].body).toMatchObject({ missed_finals: true, runners: [], races: [], placement: null, finals_group: "" })
		expect(finals.getByText("0 carats")).toBeTruthy()
		expect(finals.queryByText(/tickets/)).toBeNull()
		expect(finals.queryByRole("button", { name: /^Use / })).toBeNull()

		fireEvent.click(finals.getByRole("button", { name: "Undo did not qualify" }))
		// Written as a save: a DELETE keeps the answer (backend pvp_runs._clear_slot).
		await waitFor(() => expect(puts()).toHaveLength(2))
		expect(puts()[1].body).toMatchObject({ missed_finals: false })
		expect(deletes()).toEqual([])
		expect(finals.getByRole("button", { name: "Use Team 1" })).toBeTruthy()
	})

	it("needs no team in My team either", async () => {
		teams.list = []
		const finals = await openFinals()
		fireEvent.click(finals.getByRole("button", { name: "Did not qualify" }))
		await waitFor(() => expect(puts()[0]?.body).toMatchObject({ missed_finals: true }))
		expect(finals.getByRole("button", { name: "Undo did not qualify" })).toBeTruthy()
	})

	it("is offered with a team on it too, until something is logged", async () => {
		runs.list = [logged(1, [], FINAL_ROW)]
		const finals = await openFinals()
		expect(finals.getByRole("button", { name: "Did not qualify" })).toBeTruthy()
		fireEvent.click(finals.getByRole("button", { name: "The Finals race: Loss" }))
		await waitFor(() => expect(puts()).toHaveLength(1))
		expect(finals.queryByRole("button", { name: "Did not qualify" })).toBeNull()
	})
})

describe("clearing the Finals", () => {
	it("keeps the league and the Round 2 group on the screen and in the next save", async () => {
		runs.list = [logged(1, [{ race: 1, winner: 0 }], { ...FINAL_ROW, finals_league: "graded", round_two_group: "A", finals_group: "A", placement: 1 })]
		show()
		fireEvent.click(await screen.findByRole("tab", { name: /Finals/ }))
		const finals = within(screen.getByRole("region", { name: "Finals" }))
		fireEvent.click(finals.getByRole("button", { name: /^Clear/ }))
		fireEvent.click(finals.getByRole("button", { name: "Clear it?" }))
		fireEvent.click(await finals.findByRole("button", { name: "Use Team 1" }))
		await waitFor(() => expect(puts().at(-1)?.body).toMatchObject({ finals_league: "graded", round_two_group: "A", placement: null, races: [] }))
		expect((puts().at(-1)?.body.runners as unknown[]).length).toBe(3)
		fireEvent.click(screen.getByRole("tab", { name: /Day 3/ }))
		expect(screen.getByRole("radio", { name: "Group A" })).toHaveAttribute("aria-checked", "true")
	})
})

describe("the finals", () => {
	it("records the group and fills 1st place when one of yours won", async () => {
		show()
		fireEvent.click(await screen.findByRole("tab", { name: /Finals/ }))
		const finals = screen.getByRole("region", { name: "Finals" })
		fireEvent.click(within(finals).getByRole("button", { name: "Use Team 1" }))
		fireEvent.click(await within(finals).findByRole("button", { name: "The Finals race: Maruzensky won" }))
		fireEvent.click(within(finals).getByRole("radio", { name: "Group A" }))

		await waitFor(() => expect(puts()).toHaveLength(3))
		expect(puts()[2].path).toBe("/pvp-runs/cm/10/final")
		expect(puts()[2].body).toMatchObject({ races: [{ race: 1, winner: 1 }], placement: 1, finals_group: "A" })
		expect(within(finals).getByRole("radio", { name: "1st" })).toHaveAttribute("aria-checked", "true")
	})

	describe("your league", () => {
		const FINAL = { stage: "final", day: null, ticket: null, placement: 1, finals_group: "A" }
		const openFinals = async (extra: object = {}) => {
			runs.list = [logged(1, [{ race: 1, winner: 0 }], { ...FINAL, ...extra })]
			show()
			fireEvent.click(await screen.findByRole("tab", { name: /Finals/ }))
			return within(await screen.findByRole("region", { name: "Finals" }))
		}

		it("is picked before the group, sent with the save, and cleared by a second tap", async () => {
			const finals = await openFinals({ finals_league: "" })
			const groups = finals.getAllByRole("radiogroup").map((group) => group.getAttribute("aria-label"))
			expect(groups).toEqual(["Your league", "Your group", "Your placement"])
			// Nothing is chosen for the player.
			expect(finals.getByRole("radio", { name: "Graded" })).toHaveAttribute("aria-checked", "false")
			expect(finals.getByRole("radio", { name: "Open" })).toHaveAttribute("aria-checked", "false")

			fireEvent.click(finals.getByRole("radio", { name: "Open" }))
			await waitFor(() => expect(puts()).toHaveLength(1))
			expect(puts()[0].path).toBe("/pvp-runs/cm/10/final")
			expect(puts()[0].body).toMatchObject({ finals_league: "open", finals_group: "A", placement: 1 })
			expect(finals.getByRole("radio", { name: "Open" })).toHaveAttribute("aria-checked", "true")
			expect(finals.getByText("in Group A, Open League")).toBeTruthy()

			fireEvent.click(finals.getByRole("radio", { name: "Open" }))
			await waitFor(() => expect(puts()).toHaveLength(2))
			expect(puts()[1].body).toMatchObject({ finals_league: "" })
			expect(finals.getByRole("radio", { name: "Open" })).toHaveAttribute("aria-checked", "false")
		})

		it("goes out with every other save of the Finals, and Graded adds nothing to the header", async () => {
			const finals = await openFinals({ finals_league: "graded" })
			expect(finals.getByText("in Group A")).toBeTruthy()
			fireEvent.click(finals.getByRole("radio", { name: "Group B" }))
			await waitFor(() => expect(puts()).toHaveLength(1))
			expect(puts()[0].body).toMatchObject({ finals_league: "graded", finals_group: "B" })
		})

		it("reads as not chosen from an API without the field", async () => {
			const finals = await openFinals()
			expect(finals.getByRole("radio", { name: "Open" })).toHaveAttribute("aria-checked", "false")
			expect(finals.getByText("in Group A")).toBeTruthy()
			fireEvent.click(finals.getByRole("radio", { name: "Graded" }))
			await waitFor(() => expect(puts()[0]?.body).toMatchObject({ finals_league: "graded" }))
		})
	})

	it("starts the Finals from the team the event's last ticket ran", async () => {
		runs.list = [logged(3, [{ race: 1, winner: 0 }], { day: 4 })]
		show()
		fireEvent.click(await screen.findByRole("tab", { name: /Finals/ }))
		const finals = screen.getByRole("region", { name: "Finals" })
		// The team the last ticket ran, never "Same three as" (owner, 2026-11-12).
		expect(within(finals).getAllByRole("button", { name: /^Use / })[0]).toHaveTextContent("Use Team 1")
	})

	it("offers a button per team, as a ticket does", async () => {
		// Team board "CM Runs, Finals Team select", 2026-11-17: only the last team showed.
		teams.list = [TEAM, { ...TEAM, key: "t2", id: 2, name: "Plan B", members: TEAM.members.slice(0, 2) }]
		show()
		fireEvent.click(await screen.findByRole("tab", { name: /Finals/ }))
		const finals = screen.getByRole("region", { name: "Finals" })
		expect(within(finals).getByRole("button", { name: "Use Team 1" })).toBeTruthy()
		expect(within(finals).getByRole("button", { name: "Use Plan B" })).toBeTruthy()
	})

	describe("the win on your gallery post", () => {
		// Over and confirmed, so its Finals have been run.
		const OVER = { ...CM, start_date: "2020-03-06T00:00:00Z", end_date: "2020-03-12T00:00:00Z", is_predicted: false } as RaceEvent
		const post = (extra: object = {}) => ({
			public_id: "mine0001", kind: "pvp_team", win: null, event: { kind: "cm", id: 10, label: "Aquarius Cup" },
			umas: TEAM.members.map(({ uma, style }) => ({ uma, style })), team: TEAM.members, ...extra,
		})
		const OFFER = { name: "Show the win on your post" }
		const patches = () => fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === "PATCH")
		const openFinals = async () => {
			show(OVER)
			fireEvent.click(await screen.findByRole("tab", { name: /Finals/ }))
			return screen.getByRole("region", { name: "Finals" })
		}
		const lineup = () => logged(1, [], { stage: "final", day: null, ticket: null })

		it("is offered once the winner's save is in, and goes when it is taken", async () => {
			runs.list = [lineup()]
			myPosts.list = [post()]
			myPosts.patched = post({ win: { group: null } })
			let saved: (response: Response) => void = () => {}
			finalsSave.hold = new Promise((resolve) => (saved = resolve))
			const finals = await openFinals()
			expect(within(finals).queryByRole("button", OFFER)).toBeNull()

			fireEvent.click(within(finals).getByRole("button", { name: "The Finals race: Maruzensky won" }))
			const offer = await within(finals).findByRole("button", OFFER)
			// The server reads the win from the save, so it waits for it.
			expect(offer).toBeDisabled()
			saved(new Response("{}", { status: 200 }))
			await waitFor(() => expect(offer).toBeEnabled())
			// The save may have moved a win on show: the posts are read again.
			const reads = () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/gallery/my-posts")).length
			await waitFor(() => expect(reads()).toBe(2))

			myPosts.list = [myPosts.patched]
			fireEvent.click(offer)
			await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Your post shows the win."))
			const [url, init] = patches()[0] as [string, RequestInit]
			expect(url).toMatch(/\/gallery\/posts\/mine0001$/)
			expect(JSON.parse(String(init.body))).toEqual({ show_win: true })
			await waitFor(() => expect(within(finals).queryByRole("button", OFFER)).toBeNull())
		})

		it("is not offered for a post of another team, or without one", async () => {
			runs.list = [{ ...lineup(), races: [{ race: 1, winner: 1 }] }]
			myPosts.list = [post({ team: TEAM.members.slice(0, 2) }), post({ event: { kind: "cm", id: 11, label: "Other" } })]
			const finals = await openFinals()
			await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/gallery/my-posts"))).toBe(true))
			await waitFor(() => expect(within(finals).queryByRole("button", OFFER)).toBeNull())
		})
	})
})

describe("the gallery after a save", () => {
	const POST = ["gallery", "post", "mine0001"]
	const stale = () => cache.client!.getQueryState(POST)?.isInvalidated
	const galleryReads = () => fetchMock.mock.calls.filter(([url]) => String(url).includes("/gallery/")).length

	it("goes stale on a ticket's save and on its clear, and nothing off screen is fetched", async () => {
		show()
		const ticket = () => screen.getByRole("region", { name: "Ticket 1" })
		await screen.findByRole("region", { name: "Ticket 1" })
		cache.client!.setQueryData(POST, {})
		expect(stale()).toBe(false)
		fireEvent.click(within(ticket()).getByRole("button", { name: "Skip" }))
		await waitFor(() => expect(stale()).toBe(true))

		cache.client!.setQueryData(POST, {})
		fireEvent.click(within(ticket()).getByRole("button", { name: "Undo" }))
		await waitFor(() => expect(deletes()).toHaveLength(1))
		await waitFor(() => expect(stale()).toBe(true))
		expect(galleryReads()).toBe(0)
	})

	it("is left alone by a League of Heroes, which shows nothing there", async () => {
		runs.list = [logged(1, [{ race: 1, winner: 0 }], { kind: "loh" })]
		show(LOH)
		cache.client!.setQueryData(POST, {})
		fireEvent.click(await screen.findByRole("tab", { name: /Placement/ }))
		fireEvent.click(screen.getByRole("button", { name: "Same three as Ticket 1" }))
		await waitFor(() => expect(puts()).toHaveLength(1))
		await waitFor(() => expect(screen.queryByText(/Saving/)).toBeNull())
		expect(stale()).toBe(false)
	})
})

describe("veterans", () => {
	const VETERAN = {
		id: 5, uma: 41, label: "Main Oguri", speed: 1200, stamina: 800, power: 1000, guts: 400, wit: 900,
		apt: {}, skills: [], rank_score: null, source: "manual", import_key: null, missing_from_import: false,
		created_at: "", updated_at: "",
	}

	it("brings the team's veteran onto a copied ticket, and can unlink her", async () => {
		veterans.list = [VETERAN]
		teams.list = [{ ...TEAM, members: TEAM.members.map((member) => (member.position === 0 ? { ...member, trained_uma: 5 } : member)) }]
		show()
		const ticket = await screen.findByRole("region", { name: "Ticket 1" })
		fireEvent.click(within(ticket).getByRole("button", { name: "Use Team 1" }))
		await waitFor(() => expect(puts()).toHaveLength(1))
		expect((puts()[0].body.runners as Array<{ trained_uma: number | null }>).map((runner) => runner.trained_uma)).toEqual([5, null, null])

		// Only Oguri has a veteran, so only her runner gets the pick; it names hers.
		const pick = await within(ticket).findByRole("button", { name: "Veteran for Oguri Cap: Main Oguri" })
		expect(within(ticket).queryByRole("button", { name: /Veteran for Maruzensky/ })).toBeNull()
		fireEvent.click(pick)
		const picker = within(screen.getByRole("dialog", { name: "Which Oguri Cap is she?" }))
		expect(picker.getByRole("button", { name: /Main Oguri/ })).toHaveAttribute("aria-pressed", "true")
		fireEvent.click(picker.getByRole("button", { name: "No veteran" }))
		await waitFor(() => expect(puts()).toHaveLength(2))
		expect((puts()[1].body.runners as Array<{ trained_uma: number | null }>)[0].trained_uma).toBeNull()
		expect(screen.queryByRole("dialog")).toBeNull()
	})

	it("splits the win rates by veteran, each linked to the Collection", async () => {
		// The second has no label: she is named by the game's grade and score.
		veterans.list = [VETERAN, { ...VETERAN, id: 6, label: "", rank_score: 15120, rank_grade: 15 }]
		const lineup = (veteran: number) => [{ position: 0, uma: 41, style: "pace", trained_uma: veteran }]
		runs.list = [
			{ kind: "cm", event: 10, stage: "day", day: 1, ticket: 1, runners: lineup(5), races: [{ race: 1, winner: 0 }],
				finals_group: "", placement: null, note: "", updated_at: "" },
			{ kind: "cm", event: 10, stage: "day", day: 1, ticket: 2, runners: lineup(6), races: [{ race: 1, winner: null }],
				finals_group: "", placement: null, note: "", updated_at: "" },
		]
		show()
		const summary = await screen.findByRole("complementary", { name: "Your win rates" })
		const first = within(summary).getByRole("link", { name: "Main Oguri" })
		expect(first).toHaveAttribute("href", "/app/collection?veteran=5")
		expect(within(summary).getByRole("link", { name: "S 15,120" })).toHaveAttribute("href", "/app/collection?veteran=6")
		expect(within(summary).getByText("1 of 1 won")).toBeInTheDocument()
		expect(within(summary).getByText("0 of 1 won")).toBeInTheDocument()
	})
})

describe("places and Won by (notes/cm-runs-plan-2.md)", () => {
	type SentRace = { race: number; winner: number | null; places?: Array<{ position: number; place: number }>; lost_to?: number | null }
	/** The races of the last PUT sent. */
	const lastRaces = () => (puts().at(-1)?.body.races ?? []) as SentRace[]
	const placesOf = (race: SentRace | undefined) => race?.places?.map(({ position, place }) => [position, place])

	/**
	 * "Log places" is a per-device store that outlives a test (a module-level
	 * cache over localStorage), so each test turns it on only if it's off.
	 */
	function placesOn(scope: HTMLElement) {
		const toggle = within(scope).getByRole("switch", { name: "Log places" })
		if (toggle.getAttribute("aria-checked") !== "true") fireEvent.click(toggle)
	}

	it("logs a win with nobody named and moves on, and a 1st names her later", async () => {
		runs.list = [logged(1, [{ race: 1, winner: 9 }])]
		show()
		const ticket = await screen.findByRole("region", { name: "Ticket 1" })
		placesOn(ticket)
		fireEvent.click(within(ticket).getByRole("button", { name: "Ticket 1, race 2: Won, not sure who" }))
		await waitFor(() => expect(lastRaces()[1]).toMatchObject({ race: 2, winner: 9 }))
		expect(within(ticket).getByRole("button", { name: "Ticket 1, race 3: places" })).toHaveAttribute("aria-expanded", "true")
		fireEvent.click(within(ticket).getByRole("button", { name: "Ticket 1, race 1: places" }))
		fireEvent.click(within(ticket).getByRole("button", { name: "Ticket 1, race 1: Gold Ship finished 1st" }))
		await waitFor(() => expect(lastRaces()[0]).toMatchObject({ race: 1, winner: 2 }))
	})

	it("logs a win in three taps, greys a taken place, and opens the next race", async () => {
		runs.list = [logged(1, [])]
		show()
		const ticket = await screen.findByRole("region", { name: "Ticket 1" })
		placesOn(ticket)
		expect(within(ticket).getByRole("button", { name: "Ticket 1, race 1: places" })).toHaveAttribute("aria-expanded", "true")

		fireEvent.click(within(ticket).getByRole("button", { name: "Ticket 1, race 1: Maruzensky finished 4th" }))
		// Two of yours can't share a place, so Oguri's 4th can't be tapped.
		expect(within(ticket).getByRole("button", { name: "Ticket 1, race 1: Oguri Cap finished 4th" })).toBeDisabled()
		fireEvent.click(within(ticket).getByRole("button", { name: "Ticket 1, race 1: Gold Ship finished 9th" }))
		fireEvent.click(within(ticket).getByRole("button", { name: "Ticket 1, race 1: Oguri Cap finished 1st" }))

		await waitFor(() => expect(placesOf(lastRaces()[0])).toEqual([[0, 1], [1, 4], [2, 9]]))
		expect(lastRaces()[0].winner).toBe(0)
		// The cells show the places, and race 2 opens by itself.
		expect(within(ticket).getByRole("button", { name: "Ticket 1, race 1: Oguri Cap won" })).toHaveTextContent("Won1st")
		expect(within(ticket).getByRole("button", { name: "Ticket 1, race 1: Maruzensky won" })).toHaveTextContent("4th")
		expect(within(ticket).getByRole("button", { name: "Ticket 1, race 2: places" })).toHaveAttribute("aria-expanded", "true")
		expect(within(ticket).queryByRole("button", { name: /race 1: .* finished/ })).toBeNull()
	})

	it("asks who won once three places have no 1st, with the umas that beat you as chips", async () => {
		// Race 1, a loss to Kitasan Black logged before places: winner only, so race 2 is open.
		runs.list = [logged(1, [{ race: 1, winner: null, lost_to: 44 } as never])]
		show()
		const ticket = await screen.findByRole("region", { name: "Ticket 1" })
		placesOn(ticket)
		fireEvent.click(within(ticket).getByRole("button", { name: "Ticket 1, race 2: Oguri Cap finished 2nd" }))
		// Mid-placing, the race isn't a loss yet as far as Won by goes.
		expect(within(ticket).queryByRole("group", { name: "Ticket 1, race 2: who won it" })).toBeNull()
		fireEvent.click(within(ticket).getByRole("button", { name: "Ticket 1, race 2: Maruzensky finished 5th" }))
		fireEvent.click(within(ticket).getByRole("button", { name: "Ticket 1, race 2: Gold Ship finished 8th" }))

		const panel = within(ticket).getByRole("group", { name: "Ticket 1, race 2: who won it" })
		fireEvent.click(within(panel).getByRole("button", { name: "Kitasan Black" }))
		await waitFor(() => expect(lastRaces()[1]).toMatchObject({ race: 2, winner: null, lost_to: 44 }))
		expect(within(ticket).getByRole("button", { name: "Ticket 1, race 2: change who won it" })).toBeTruthy()
	})

	it("opens the full uma picker from Other", async () => {
		runs.list = [logged(1, [{ race: 1, winner: null }])]
		show()
		const ticket = await screen.findByRole("region", { name: "Ticket 1" })
		fireEvent.click(within(ticket).getByRole("button", { name: "Ticket 1, race 1: who won it?" }))
		fireEvent.click(within(ticket).getByRole("button", { name: "Other…" }))
		expect(screen.getByRole("dialog")).toBeTruthy()
	})

	it("places the Finals' umas, and a 1st fills the player's placement", async () => {
		show()
		fireEvent.click(await screen.findByRole("tab", { name: /Finals/ }))
		const finals = screen.getByRole("region", { name: "Finals" })
		fireEvent.click(within(finals).getByRole("button", { name: "Use Team 1" }))
		await within(finals).findByRole("button", { name: "The Finals race: Maruzensky won" })
		placesOn(finals)
		fireEvent.click(within(finals).getByRole("button", { name: "The Finals race: Maruzensky finished 1st" }))

		await waitFor(() => expect(puts().at(-1)?.body).toMatchObject({ placement: 1 }))
		expect(lastRaces()[0]).toMatchObject({ race: 1, winner: 1 })
		expect(placesOf(lastRaces()[0])).toEqual([[1, 1]])
	})

	it("averages places over the day tickets, as the win rates beside them do", async () => {
		const placed = (place: number) => [{ position: 0, place, loss_reason: "" }]
		runs.list = [
			logged(1, [{ race: 1, winner: 0, places: placed(1) } as never]),
			// The Finals race counts on its own: its 9th stays out of Oguri's line.
			logged(1, [{ race: 1, winner: null, places: placed(9) } as never], { stage: "final", day: null, ticket: null }),
		]
		show()
		const summary = await screen.findByRole("complementary", { name: "Your win rates" })
		expect(within(summary).getAllByText("Average place 1.0 · top 3 in 1 of 1")).toHaveLength(1)
	})

	it("folds the replays panel and remembers it on this device, open to start", async () => {
		show()
		const toggle = await screen.findByRole("button", { name: "Fill from Replays" })
		expect(toggle).toHaveAttribute("aria-expanded", "true")
		expect(screen.getByLabelText("Choose files")).toBeInTheDocument()
		fireEvent.click(toggle)
		expect(toggle).toHaveAttribute("aria-expanded", "false")
		expect(screen.queryByLabelText("Choose files")).toBeNull()
		expect(localStorage.getItem("uma-runs-replays-open")).toBe("off")
		// Open again: the store outlives a test, and the others want it open.
		fireEvent.click(toggle)
		expect(localStorage.getItem("uma-runs-replays-open")).toBe("on")
	})

	it("fills a ticket from a race replay: previewed, then saved through the same PUT", async () => {
		show()
		// Open to start (the player can fold it, kept per device).
		const panel = await screen.findByRole("region", { name: "Fill from Replays" })
		// Day 1 of the test CM (it starts 2099-03-06): the file's time is the race's.
		const file = new File([JSON.stringify(replayFixture)], "anything.json", { lastModified: Date.UTC(2099, 2, 6, 2) })
		fireEvent.change(within(panel).getByLabelText("Choose files"), { target: { files: [file] } })

		const preview = await within(panel).findByRole("region", { name: "What the replays fill" })
		expect(preview).toHaveTextContent("Day 1: 1 race")
		expect(preview).toHaveTextContent("Ticket 1 · 1 race · new")
		fireEvent.click(within(panel).getByRole("button", { name: "Save" }))

		await waitFor(() => expect(puts()).toHaveLength(1))
		expect(puts()[0].path).toBe("/pvp-runs/cm/10/day/1/ticket/1")
		expect(puts()[0].body.runners).toMatchObject([{ uma: 41 }, { uma: 42 }, { uma: 43 }])
		expect(lastRaces()[0]).toMatchObject({ race: 1, winner: null, lost_to: 44, lost_to_style: "late" })
		expect(placesOf(lastRaces()[0])).toEqual([[0, 8], [1, 9], [2, 7]])
		// Nothing about another player is sent.
		expect(JSON.stringify(puts()[0].body)).not.toMatch(/Trainer|viewer/)
	})

	it("leaves out the races of another game account than the Collection's", async () => {
		const ran = (viewer: number, hour: number) => {
			const playerTeamMemberArray = replayFixture.playerTeamMemberArray.map((member) => ({ ...member, responseHorseData: { ...member.responseHorseData, viewer_id: viewer } }))
			return new File([JSON.stringify({ ...replayFixture, playerTeamMemberArray })], `${viewer}-${hour}.json`, { lastModified: Date.UTC(2099, 2, 6, hour) })
		}
		veterans.list = [makeVeteran(7, 41, { import_key: 12 })]
		veterans.viewer = 1
		show()
		const panel = await screen.findByRole("region", { name: "Fill from Replays" })
		fireEvent.change(within(panel).getByLabelText("Choose files"), { target: { files: [ran(1, 2), ran(2, 3), ran(2, 4)] } })
		const preview = await within(panel).findByRole("region", { name: "What the replays fill" })
		expect(preview).toHaveTextContent("1 CM race in the files.")
		expect(preview).toHaveTextContent("2 races are from a different account, left out.")
		expect(preview).toHaveTextContent("Day 1: 1 race")
	})

	it("saves every ticket the replays fill in one request", async () => {
		show()
		const panel = await screen.findByRole("region", { name: "Fill from Replays" })
		// The same race seen on Day 1 and on Day 2: two tickets to fill.
		const files = [6, 7].map(
			(date) => new File([JSON.stringify(replayFixture)], `day-${date}.json`, { lastModified: Date.UTC(2099, 2, date, 2) })
		)
		fireEvent.change(within(panel).getByLabelText("Choose files"), { target: { files } })
		const preview = await within(panel).findByRole("region", { name: "What the replays fill" })
		expect(preview).toHaveTextContent("Day 1: 1 race")
		expect(preview).toHaveTextContent("Day 2: 1 race")
		fireEvent.click(within(panel).getByRole("button", { name: "Save 2 races" }))

		await waitFor(() => expect(bulkSaves()).toHaveLength(1))
		expect(writesSent()).toBe(1)
		expect(bulkSaves()[0].map(({ stage, day, ticket }) => [stage, day, ticket])).toEqual([["day", 1, 1], ["day", 2, 1]])
		expect(bulkSaves()[0].every((slot) => slot.run?.runners.length === 3)).toBe(true)
		expect(toastSuccess).toHaveBeenCalledWith("Filled 2 tickets from 2 races.")
	})

	it("places a League of Heroes race 1st to 12th and adds up its points", async () => {
		// Race 1 placed already: 1st, 4th, 7th is 100 + 30 + 10 (notes/loh-places-plan.md).
		const placed = { race: 1, winner: 0, places: [{ position: 0, place: 1 }, { position: 1, place: 4 }, { position: 2, place: 7 }] }
		runs.list = [logged(1, [placed as never], { kind: "loh" })]
		show(LOH)
		const ticket = await screen.findByRole("region", { name: "Ticket 1" })
		expect(within(ticket).getByRole("button", { name: /^Ticket 1, .*, 140 points$/ })).toBeTruthy()
		placesOn(ticket)
		// Twelve runners in a LoH race, so the strip goes to 12th.
		expect(within(ticket).getByRole("button", { name: "Ticket 1, race 2: Oguri Cap finished 12th" })).toBeTruthy()
		expect(within(ticket).queryByRole("button", { name: /finished 13th/ })).toBeNull()

		fireEvent.click(within(ticket).getByRole("button", { name: "Ticket 1, race 2: Oguri Cap finished 12th" }))
		fireEvent.click(within(ticket).getByRole("button", { name: "Ticket 1, race 2: Maruzensky finished 2nd" }))
		fireEvent.click(within(ticket).getByRole("button", { name: "Ticket 1, race 2: Gold Ship finished 5th" }))
		await waitFor(() => expect(placesOf(lastRaces()[1])).toEqual([[0, 12], [1, 2], [2, 5]]))
		// No 1st of yours, so `winner` reads a loss, as in a CM.
		expect(lastRaces()[1].winner).toBeNull()
		// 10 + 60 + 20 = 90, and the ticket is 140 + 90.
		expect(within(ticket).getByRole("button", { name: /^Ticket 1, .*, 230 points$/ })).toBeTruthy()
	})

	it("starts a blank League of Heroes at 4,000 points, with Log places on", async () => {
		runs.list = [logged(1, [], { kind: "loh" })]
		show(LOH)
		const ticket = await screen.findByRole("region", { name: "Ticket 1" })
		// No placesOn(): a LoH's switch starts on by itself.
		expect(within(ticket).getByRole("switch", { name: "Log places" })).toHaveAttribute("aria-checked", "true")
		// The event's total is the 4,000 held before any ticket, not 0 or a dash.
		const summary = screen.getByRole("complementary", { name: "Your points" })
		expect(within(summary).getByText("4,000")).toBeInTheDocument()
	})
})
