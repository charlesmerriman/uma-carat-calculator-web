import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, useLocation } from "react-router-dom"
import { toast } from "sonner"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { ChampionsMeeting } from "../types"
import type { CatalogueUma, PvpTeam } from "../types/pvpTeam"
import { replayDay } from "../utils/replayTickets"
import replayFixture from "./fixtures/umadumpReplay.json"
import { fakeFolder } from "./fixtures/umadumpFolder"

/**
 * CM Runs on the umadump watch (services/umadumpWatch/CmRunsReader.tsx): the
 * watch, the panel and the menu's row on any page, and the CM Runs view where
 * its "Review" leads. `show()` opens a page that is NOT the CM Runs view unless
 * a test asks for it: the reader never needs it.
 *
 * Two meetings: one that started 26 hours ago and one a month before it. The
 * replay fixture's three are the account's team (umas 41 to 43); its winner is
 * uma 44.
 */

const HOUR = 3_600_000
const iso = (at: number) => new Date(at).toISOString().slice(0, 19) + "Z"
const NOW = Date.now()
const meeting = (id: number, start: number) =>
	({ id, name: `Cup ${id}`, event_type: "champions_meeting", cm_number: id, start_date: iso(start), end_date: iso(start + 8 * 24 * HOUR) }) as unknown as ChampionsMeeting
const STARTED = NOW - 26 * HOUR
const EARLIER = NOW - 30 * 24 * HOUR
const CM = meeting(10, STARTED)
const BEFORE = meeting(9, EARLIER)
const dayOf = (event: ChampionsMeeting, at: number) => replayDay(at, { event, constants: DEFAULT_CONSTANTS })

const uma = (id: number, name: string, game_id: number) => ({ id, name, game_id, portrait: null, image: null, skills: [], apt: {} }) as unknown as CatalogueUma
const UMAS = [uma(41, "Oguri Cap", 106801), uma(42, "Maruzensky", 102001), uma(43, "Gold Ship", 101502), uma(44, "Kitasan Black", 100601)]
const MEMBERS = [41, 42, 43].map((id, position) => ({ position, uma: id, style: ["pace", "front", "end"][position], cards: [] }))
const teamIn = (event: number) => ({ id: event, kind: "cm", event, name: "", notes: [], is_focus: false, updated_at: "", members: MEMBERS })

const idb = vi.hoisted(() => new Map<string, unknown>())
vi.mock("idb-keyval", () => ({
	get: vi.fn(async (key: string) => idb.get(key)),
	set: vi.fn(async (key: string, value: unknown) => void idb.set(key, value)),
	del: vi.fn(async (key: string) => void idb.delete(key)),
	update: vi.fn(async (key: string, change: (kept: unknown) => unknown) => void idb.set(key, change(idb.get(key)))),
}))
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))
const account = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock("../services/AuthContext", async () => ({
	...(await vi.importActual<typeof import("../services/AuthContext")>("../services/AuthContext")),
	// No early access: CM Runs is any account's.
	useAccount: () => ({ isLoggedIn: true, status: "ready", refresh: account.refresh, account: { early_access: false, username: "runner", display_name: "" } }),
}))
vi.mock("../services/CalculatorContext", () => ({
	useCalculatorData: () => ({ calculationConstants: DEFAULT_CONSTANTS, championsMeetingData: MEETINGS }),
}))
const MEETINGS = [CM, BEFORE]
vi.mock("../services/PvpTeamsContext", () => ({
	usePvpTeams: () => ({ teams: [{ ...teamIn(10), key: "t1", isFocus: false, updatedAt: 0 } as unknown as PvpTeam], ensureLoaded: () => {} }),
}))
const CATALOGUE = { umas: UMAS, support_cards: [], skills: [] }
vi.mock("../hooks/usePvpCatalogue", () => ({
	usePvpCatalogue: () => ({ status: "ready", catalogue: CATALOGUE, umasById: new Map(UMAS.map((each) => [each.id, each])), skillsById: new Map() }),
}))

const { RunsView } = await import("../components/pvp/RunsView")
const { UmadumpPanelSlot } = await import("../components/umadump/UmadumpPanelSlot")
const { UmadumpButton } = await import("../components/umadump/UmadumpButton")
const { closeUmadumpPanel } = await import("../services/umadumpWatch/panelStore")
const { UmadumpWatchProvider } = await import("../services/umadumpWatch/UmadumpWatchProvider")
const { watchSnapshot } = await import("../services/umadumpWatch/watchStore")

const WATCH_KEY = "uma-umadump-watch"
const keep = (folder: unknown) => idb.set(WATCH_KEY, { owner: "runner", folder, readers: { cmRuns: true } })

/** A race of the fixture's, run at `at`. `room` tells one race from another. */
const race = (name: string, at: number) => new File([JSON.stringify(replayFixture)], name, { lastModified: at })

type Run = { stage: string; day: number; ticket: number; races: Array<Record<string, unknown>>; [key: string]: unknown }
/** The server's runs, by meeting. */
let runs: Record<number, Run[]> = {}
let puts: Array<{ path: string; body: { races?: Array<Record<string, unknown>>; slots?: unknown[] } }> = []
/** What the next PUTs answer instead of saving. */
let refuse: number[] = []

function serve() {
	vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
		const path = new URL(url, "http://test").pathname
		const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
		if (path.endsWith("/pvp-catalogue")) return json(CATALOGUE)
		if (path.endsWith("/trained-umas")) return json([])
		if (path.endsWith("/pvp-teams")) return json([teamIn(10), teamIn(9)])
		const slot = /\/pvp-runs\/cm\/(\d+)(?:\/day\/(\d+)\/ticket\/(\d+))?$/.exec(path)
		if (!slot) return json({ error: "Not found" }, 404)
		const event = Number(slot[1])
		if (init?.method !== "PUT") return json(runs[event] ?? [])
		const body = JSON.parse(String(init.body)) as { races: Array<Record<string, unknown>> }
		puts.push({ path, body })
		const status = refuse.shift()
		if (status) return json({ error: "No." }, status)
		const saved = { kind: "cm", event, stage: "day", day: Number(slot[2]), ticket: Number(slot[3]), finals_group: "", placement: null, note: "", skipped: false, updated_at: "", ...body } as unknown as Run
		runs[event] = [...(runs[event] ?? []).filter((run) => run.day !== saved.day || run.ticket !== saved.ticket), saved]
		return json(saved)
	}))
}

function Where() {
	const { pathname, search, state } = useLocation()
	return <span data-testid="where">{pathname + search + (state ? " with state" : "")}</span>
}
function show(at: "elsewhere" | "runs" = "elsewhere", open = () => {}) {
	return render(
		<TestQueryProvider>
			<MemoryRouter initialEntries={["/app/planner"]}>
				<Where />
				{at === "runs" ? <RunsView event={CM} onOpenMyTeam={open} /> : <UmadumpButton reader="cmRuns" />}
				<UmadumpWatchProvider />
				<UmadumpPanelSlot />
			</MemoryRouter>
		</TestQueryProvider>
	)
}
const look = () => fireEvent(document, new Event("visibilitychange"))
const settle = () => new Promise((resolve) => setTimeout(resolve, 200))
const says = (name: string) => screen.findByRole("button", { name: `Umadump: ${name}` }, { timeout: 5000 })
/** The watch has listed the folder once: what lands from here on is new. A fixed wait lost this race on a busy machine. */
const firstLook = async () => {
	await says("Watching")
	await waitFor(() => expect(watchSnapshot().memory.get("cmRuns")?.before).toBeTruthy(), { timeout: 5000 })
}
const landed = (check: () => void) =>
	waitFor(() => {
		look()
		check()
	}, { timeout: 5000 })

beforeEach(() => {
	idb.clear()
	runs = {}
	puts = []
	refuse = []
	serve()
	;(window as unknown as Record<string, unknown>).showDirectoryPicker = vi.fn()
})
afterEach(() => {
	closeUmadumpPanel()
	delete (window as unknown as Record<string, unknown>).showDirectoryPicker
	delete (Element.prototype as unknown as Record<string, unknown>).scrollIntoView
	vi.unstubAllGlobals()
	vi.clearAllMocks()
})

// The watch's own chunk, fetched here so no test's time limit pays for it.
beforeAll(() => import("../services/umadumpWatch/WatchRunner").then(() => undefined))

describe("a race that lands while watching", () => {
	it("is saved on its ticket from any page, and named", async () => {
		const champions: File[] = []
		keep(fakeFolder(null, undefined, champions))
		show()
		await firstLook()
		champions.push(race("a.json", NOW - 60_000))
		await landed(() => expect(puts).toHaveLength(1))
		const day = dayOf(CM, NOW - 60_000)
		expect(puts[0].path).toBe(`/pvp-runs/cm/10/day/${day}/ticket/1`)
		expect(puts[0].body.races?.[0]).toMatchObject({ race: 1, lost_to: 44 })
		// Nothing about another player is sent.
		expect(JSON.stringify(puts[0].body)).not.toMatch(/Trainer|viewer/)
		await waitFor(() => expect(toast.success).toHaveBeenCalledWith(`CM race saved: Day ${day}, Ticket 1, race 1.`, expect.anything()))
	})

	it("belongs to the meeting that was on when it was run", async () => {
		const champions: File[] = []
		keep(fakeFolder(null, undefined, champions))
		show()
		await firstLook()
		const at = EARLIER + 26 * HOUR
		champions.push(race("old-cup.json", at))
		await landed(() => expect(puts).toHaveLength(1))
		expect(puts[0].path).toBe(`/pvp-runs/cm/9/day/${dayOf(BEFORE, at)}/ticket/1`)
	})

	/** A ticket tapped elsewhere, after this page read the runs. */
	const tapped = (winner: number | null) => {
		const day = dayOf(CM, NOW - 60_000) as number
		runs[10] = [{ kind: "cm", event: 10, stage: "day", day, ticket: 1, runners: MEMBERS.map(({ position, uma, style }) => ({ position, uma, style, trained_uma: null })), races: [{ race: 1, winner }], finals_group: "", placement: null, note: "bad luck", skipped: false, updated_at: "" }]
	}

	it("fills in the race the player tapped, and keeps the rest of the ticket", async () => {
		const champions: File[] = []
		keep(fakeFolder(null, undefined, champions))
		show()
		await firstLook()
		tapped(null)
		champions.push(race("a.json", NOW - 60_000))
		await landed(() => expect(puts).toHaveLength(1))
		expect(puts[0].path).toMatch(/\/ticket\/1$/)
		expect(puts[0].body).toMatchObject({ note: "bad luck", races: [{ race: 1, winner: null, lost_to: 44 }] })
	})

	it("never replaces a result the player tapped: the race goes to the next free ticket", async () => {
		const champions: File[] = []
		keep(fakeFolder(null, undefined, champions))
		show()
		await firstLook()
		tapped(0)
		champions.push(race("a.json", NOW - 60_000))
		await landed(() => expect(puts).toHaveLength(1))
		expect(puts[0].path).toMatch(/\/ticket\/2$/)
		expect(runs[10].find((run) => run.ticket === 1)?.races).toEqual([{ race: 1, winner: 0 }])
	})

	it("joins the races before it on the same ticket after a dropped and renewed grant", async () => {
		const champions: File[] = []
		const folder = fakeFolder(null, undefined, champions)
		keep(folder)
		show()
		await firstLook()
		champions.push(race("a.json", NOW - 120_000))
		await landed(() => expect(puts).toHaveLength(1))
		await settle()
		folder.drop()
		look()
		fireEvent.click(await says("Paused"))
		fireEvent.click(await screen.findByRole("button", { name: "Resume" }))
		await says("Watching")
		champions.push(race("b.json", NOW - 60_000))
		await landed(() => expect(puts).toHaveLength(2))
		expect(puts[1].path).toMatch(/\/ticket\/1$/)
		expect(puts[1].body.races?.map((each) => each.race).slice(0, 2)).toEqual([1, 2])
	})

	it("isn't put back once the player takes it off", async () => {
		const champions: File[] = []
		keep(fakeFolder(null, undefined, champions))
		show()
		await firstLook()
		champions.push(race("a.json", NOW - 120_000))
		await landed(() => expect(puts).toHaveLength(1))
		await settle()
		runs[10] = []
		look()
		await settle()
		expect(puts).toHaveLength(1)
	})

	it("that the API refuses is left to the player, and holds up no later one", async () => {
		const champions: File[] = []
		keep(fakeFolder(null, undefined, champions))
		show()
		await firstLook()
		refuse = [400]
		champions.push(race("a.json", NOW - 120_000))
		await landed(() => expect(puts).toHaveLength(1))
		await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No."))
		await says("Needs a look")
	})
})

describe("a race that was there first", () => {
	it("is never saved on its own: counted, and led to the CM Runs view", async () => {
		keep(fakeFolder(null, undefined, [race("a.json", NOW - 60_000), race("last-month.json", EARLIER + 26 * HOUR)]))
		show()
		fireEvent.click(await says("Needs a look"))
		const panel = await screen.findByRole("complementary", { name: "Umadump" })
		// Only the meeting that started last is counted: umadump never empties the folder.
		expect(panel).toHaveTextContent("1 replay needs a look")
		fireEvent.click(within(panel).getByRole("link", { name: "Review" }))
		expect(screen.getByTestId("where")).toHaveTextContent("/app/pvp?event=cm-10&view=runs with state")
		await waitFor(() => expect(screen.queryByRole("complementary", { name: "Umadump" })).toBeNull())
		look()
		await settle()
		expect(puts).toHaveLength(0)
	})

	it("isn't counted once the account has it", async () => {
		const file = race("a.json", NOW - 120_000)
		keep(fakeFolder(null, undefined, [file]))
		const first = show("runs")
		fireEvent.click(await says("Needs a look"))
		fireEvent.click(await screen.findByRole("link", { name: "Review" }))
		fireEvent.click(await screen.findByRole("button", { name: "Save" }, { timeout: 5000 }))
		await waitFor(() => expect(puts).toHaveLength(1))
		first.unmount()
		// The next visit finds it saved, and one that landed meanwhile.
		keep(fakeFolder(null, undefined, [file, race("b.json", NOW - 60_000)]))
		show()
		fireEvent.click(await says("Needs a look"))
		expect(await screen.findByText("1 replay needs a look")).toBeInTheDocument()
	})

	it("opens in the view's preview from Review, and the count goes once it is saved", async () => {
		keep(fakeFolder(null, undefined, [race("a.json", NOW - 60_000), race("last-month.json", EARLIER + 26 * HOUR)]))
		const scrolled = vi.fn()
		Element.prototype.scrollIntoView = scrolled
		show("runs")
		fireEvent.click(await says("Needs a look"))
		fireEvent.click(await screen.findByRole("link", { name: "Review" }))
		const preview = await screen.findByRole("region", { name: "What the replays fill" }, { timeout: 5000 })
		// It is under the drop area, below the first screen.
		await waitFor(() => expect(scrolled.mock.contexts).toContain(preview))
		expect(preview).toHaveTextContent("Ticket 1 · 1 race · new")
		// The state is spent, so a reload doesn't open it again.
		expect(screen.getByTestId("where")).not.toHaveTextContent("with state")
		fireEvent.click(screen.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(puts).toHaveLength(1))
		await says("Watching")
	})
})
