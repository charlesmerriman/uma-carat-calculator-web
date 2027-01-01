import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { toast } from "sonner"
import { TestQueryProvider } from "../test/TestQueryProvider"
import { resetVeteranBatchForTests } from "../services/veteranBatch"
import { resetLineageSparksForTests } from "../services/lineageSparksStore"
import { resetVeteranFiltersForTests } from "../hooks/useVeteranFilters"
import type { CatalogueSkill, CatalogueSupportCard, CatalogueUma } from "../types/pvpTeam"
import type { GameGacha, PullRecord } from "../types/pullRecord"
import type { PvpRun } from "../types/pvpRun"
import type { Roster } from "../types/roster"
import type { TrainedUma, VeteranDetail, VeteranSparks } from "../types/trainedUma"

/**
 * The Collection page's Veterans: who sees what, the tiles and her card (her
 * sparks, lineage, deck and career, read from her game data), adding one by
 * hand through the uma picker, the checks before Save, a game veteran's
 * label-only edit, and delete. The form's rules and the game data's reading
 * have unit tests (trainedUmas.test.ts, veteranGameData.test.ts); the routes
 * are the API's tests.
 */

const APT = { turf: 8, dirt: 1, short: 3, mile: 7, medium: 7, long: 6, front: 2, pace: 7, late: 7, end: 4 }
const uma = (id: number, name: string, gameId: number): CatalogueUma => ({
	id, name, game_id: gameId, image: null, portrait: null, rarity: 3, running_style: 2, character_id: id, is_variant: false, apt: APT, skills: [],
})
const UMAS = [uma(41, "Oguri Cap", 100601), uma(42, "Maruzensky", 100401), { ...uma(43, "JP Only", 199901), on_global: false }]
const CARDS = [
	{ id: 9, name: "Kitasan Black", game_id: 30028, image: null, card_type: "speed", rarity: 3, title: "", skills: [], on_global: true },
	{ id: 10, name: "Agnes Tachyon", game_id: 30034, image: null, card_type: "wit", rarity: 3, title: "", skills: [], on_global: true },
] as CatalogueSupportCard[]
const SKILLS = [
	{ id: 9, name: "Corner Adept ○", rarity: 1, game_id: 200331 },
	{ id: 10, name: "Triumphant Pulse", rarity: 5, game_id: 100061 },
] as CatalogueSkill[]

const STATS = { speed: 1200, stamina: 800, power: 1000, guts: 400, wit: 900 }
const veteran = (id: number, extra: Partial<TrainedUma> = {}): TrainedUma => ({
	id, uma: 41, label: "", ...STATS, apt: APT, skills: [], rank_score: null, rank_grade: null, source: "manual", import_key: null,
	missing_from_import: false, memo: "", is_borrowed: false, trained_at: null, has_game_data: false, created_at: "2026-10-26T00:00:00Z", updated_at: "2026-10-26T00:00:00Z", ...extra,
})

const session = vi.hoisted(() => ({ signedIn: true }))
vi.mock("../services/AuthContext", async () => ({
	...(await vi.importActual<typeof import("../services/AuthContext")>("../services/AuthContext")),
	useAccount: () => ({ isLoggedIn: session.signedIn, status: session.signedIn ? "ready" : "anonymous", account: null }),
}))
vi.mock("../hooks/usePvpCatalogue", () => ({
	usePvpCatalogue: () => ({
		status: "ready",
		catalogue: { umas: UMAS, support_cards: CARDS, skills: SKILLS },
		umasById: new Map(UMAS.map((each) => [each.id, each])),
		cardsById: new Map(CARDS.map((each) => [each.id, each])),
		skillsById: new Map(SKILLS.map((each) => [each.id, each])),
	}),
}))

// Release dates come from the banners: Maruzensky's is newer than Oguri's.
vi.mock("../services/CalculatorContext", () => ({
	useCalculatorDataSafe: () => null,
	useCalculatorData: () => ({
		umaBannerData: [
			{ banner_timeline: { start_date: "2025-07-01T00:00:00Z" }, umas: [{ id: 41 }] },
			{ banner_timeline: { start_date: "2026-01-01T00:00:00Z" }, umas: [{ id: 42 }] },
		],
		supportBannerData: [],
		championsMeetingData: [
			{ id: 21, event_type: "champions_meeting", name: "Champions Meeting 21 Capricorn Cup", start_date: "2026-10-31T22:00:00Z", end_date: "2026-11-05T22:00:00Z" },
		],
		leagueOfHeroesData: [],
	}),
}))

const { CollectionPage } = await import("../components/collection/CollectionPage")

const fetchMock = vi.fn()
let stored: TrainedUma[] = []
/** What GET /trained-umas/<id> adds to a stored veteran: her raw game data and spark names. */
let details: Record<number, Partial<Pick<VeteranDetail, "game_data" | "sparks">>> = {}
/** What GET /trained-umas/sparks answers; null is an API without the route. */
let heldSparks: VeteranSparks | null = null
let roster: Roster = { umas: [], support_cards: [] }
let runs: PvpRun[] = []
let pullRecords: PullRecord[] = []
let gachas: GameGacha[] = []
/** When set, PATCH /roster is refused with this sentence. */
let rosterRefusal: string | null = null
/** What the next imports answer instead of saving, first to last. */
let importRefusals: Array<{ status: number; body: object }> = []
/** When set, the next GET /roster reads the roster at once but answers only when this resolves. */
let holdNextRosterLoad: Promise<void> | null = null

/** Every request as the mock received it, bodies parsed (and unzipped). */
let sent: Array<{ method: string; path: string; body: unknown }> = []

/** A request body as JSON, unzipped first when it was sent gzipped (the import is). */
async function readBody(init: RequestInit | undefined): Promise<unknown> {
	if (!init?.body) return null
	const gzipped = (init.headers as Record<string, string> | undefined)?.["Content-Encoding"] === "gzip"
	if (!gzipped) return JSON.parse(String(init.body))
	const unpacked = new Response(init.body).body?.pipeThrough(new DecompressionStream("gzip"))
	return JSON.parse(await new Response(unpacked).text())
}

/** A sent body, typed loosely enough for the assertions below. */
type SentBody = Record<string, unknown> & { items: Array<Record<string, unknown> & { game_data: Record<string, unknown> }> }

/** The calls made with `method`: their path and parsed body. */
function calls(method: string) {
	return sent.filter((call) => call.method === method).map(({ path, body }) => ({ path, body: body as SentBody }))
}

/**
 * Hide the page, as switching to another browser tab does. Grid taps are
 * gathered for a second before they are sent (services/rosterSaveQueue.ts);
 * hiding the page sends them at once, so a test need not wait that second.
 */
function hidePage() {
	const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden")
	fireEvent(document, new Event("visibilitychange"))
	hidden.mockRestore()
}

/** The requests that wrote to the roster, in the order they were made. */
const rosterWrites = () => sent.filter((call) => call.path.startsWith("/roster") && call.method !== "GET").map((call) => `${call.method} ${call.path}`)

function show(path = "/app/collection") {
	return render(
		<MemoryRouter initialEntries={[path]}>
			<TestQueryProvider>
				<CollectionPage />
			</TestQueryProvider>
		</MemoryRouter>
	)
}

beforeEach(() => {
	session.signedIn = true
	stored = []
	details = {}
	heldSparks = null
	roster = { umas: [], support_cards: [] }
	runs = []
	pullRecords = []
	gachas = []
	rosterRefusal = null
	importRefusals = []
	holdNextRosterLoad = null
	sent = []
	fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
		const method = init?.method ?? "GET"
		const path = new URL(String(url), "http://api").pathname
		const body = await readBody(init)
		sent.push({ method, path, body })
		if (path === "/game-gachas") return new Response(JSON.stringify({ gachas }), { status: 200 })
		if (path === "/pull-records") return new Response(JSON.stringify({ records: pullRecords }), { status: 200 })
		if (path === "/pvp-runs") return new Response(JSON.stringify(runs), { status: 200 })
		if (path === "/roster" && method === "GET") {
			const answer = JSON.stringify(roster)
			const hold = holdNextRosterLoad
			holdNextRosterLoad = null
			if (hold) await hold
			return new Response(answer, { status: 200 })
		}
		if (path === "/roster" && method === "PATCH") {
			if (rosterRefusal) return new Response(JSON.stringify({ error: rosterRefusal }), { status: 400 })
			return new Response(JSON.stringify(roster), { status: 200 })
		}
		if (path.startsWith("/roster/") && method === "DELETE") {
			roster = path.endsWith("/umas") ? { ...roster, umas: [] } : { ...roster, support_cards: [] }
			return new Response(JSON.stringify(roster), { status: 200 })
		}
		const no = path.endsWith("/import") ? importRefusals.shift() : undefined
		if (no) return new Response(JSON.stringify(no.body), { status: no.status })
		if (path === "/pull-records/import") {
			const banners = (body as { banners: Array<{ gacha: number }> }).banners.map(({ gacha }) => ({ gacha, new: 1, typed: false }))
			return new Response(JSON.stringify({ banners, unknown: [], records: pullRecords }), { status: 200 })
		}
		if (path === "/roster/import") {
			const counts = { added: 1, updated: 0, removed: 0 }
			return new Response(JSON.stringify({ umas: counts, support_cards: counts, roster }), { status: 200 })
		}
		if (path === "/trained-umas/sparks") return new Response(JSON.stringify(heldSparks ?? {}), { status: heldSparks ? 200 : 404 })
		const one = /^\/trained-umas\/(\d+)$/.exec(path)
		if (one && method === "GET") {
			const id = Number(one[1])
			const found = stored.find((each) => each.id === id)
			return new Response(JSON.stringify({ ...found, game_data: null, sparks: {}, ...details[id] }), { status: found ? 200 : 404 })
		}
		if (method === "GET") return new Response(JSON.stringify(stored), { status: 200 })
		if (method === "DELETE") return new Response(null, { status: 204 })
		if (path.endsWith("/trained-umas/import")) {
			const { items } = body as { items: Array<Partial<TrainedUma>> }
			const veterans = items.map((item, index) => veteran(100 + index, { ...item, source: "import" }))
			return new Response(JSON.stringify({ created: items.length, updated: 0, removed: 0, kept: 0, veterans }), { status: 200 })
		}
		const fields = body as Partial<TrainedUma>
		const saved = method === "POST" ? veteran(99, fields) : { ...stored[0], ...fields }
		return new Response(JSON.stringify(saved), { status: method === "POST" ? 201 : 200 })
	})
	vi.stubGlobal("fetch", fetchMock)
})

afterEach(() => {
	vi.unstubAllGlobals()
	fetchMock.mockReset()
	// A veteran's record leaves a few milliseconds after her card asks: none may land in the next test's calls.
	resetVeteranBatchForTests()
	// "All sparks" is remembered on the device: one test's choice must not open the next's.
	localStorage.clear()
	resetLineageSparksForTests()
	// The list's filters are kept until the page reloads.
	resetVeteranFiltersForTests()
})

/** "Showing 2 of 3": the count in it is an element of its own, for it rolls. */
const tally = () => document.querySelector(".pick-tally")?.textContent

describe("who sees what", () => {
	it("asks a guest to sign in and fetches nothing", () => {
		session.signedIn = false
		show()
		expect(screen.getByText("Sign in to keep your veterans on your account.")).toBeInTheDocument()
		expect(fetchMock).not.toHaveBeenCalled()
	})

	it("shows each veteran as a tile with her stats and a kept one's flag, and the first one's card", async () => {
		stored = [veteran(1, { label: "Main Oguri", source: "import", import_key: 12, missing_from_import: true }), veteran(2, { uma: 42 })]
		show()
		const list = within(await screen.findByRole("region", { name: "Your veterans" }))
		const [first, second] = list.getAllByRole("button", { pressed: undefined }).filter((tile) => tile.id.startsWith("veteran-"))
		expect(within(first).getByText("Main Oguri")).toBeInTheDocument()
		expect(within(first).getByText("Oguri Cap")).toBeInTheDocument()
		expect(within(first).getByText("Not in your latest import")).toBeInTheDocument()
		expect(within(first).getByTitle("Speed 1200, Stamina 800, Power 1000, Guts 400, Wit 900")).toHaveTextContent("Speed 1200Stamina 800Power 1000Guts 400Wit 900")
		expect(within(second).getByText("Maruzensky")).toBeInTheDocument()
		expect(within(second).getByText("By hand")).toBeInTheDocument()
		expect(screen.getByRole("tab", { name: /Veterans/ })).toHaveTextContent("2")
		// Wide screens open the first one without a link.
		const card = within(screen.getByRole("article"))
		expect(card.getByRole("heading", { name: "Oguri Cap" })).toBeInTheDocument()
		expect(card.getByText("From the game")).toBeInTheDocument()
		expect(card.getByText("Main Oguri")).toBeInTheDocument()
	})
})

describe("the Pulls tab", () => {
	it("counts the banners recorded, and loads and draws the tab only once it is opened", async () => {
		pullRecords = [{ gacha: 777, product: null, full_price_pulls: 10, daily_pulls: 0, free_pulls: 0, ticket_pulls: 0, cards: [], source: "hand", carats: null, updated_at: "2026-11-01T00:00:00Z" }]
		show()
		const tab = screen.getByRole("tab", { name: /Pulls/ })
		await waitFor(() => expect(tab).toHaveTextContent("1"))
		// The tab's own code asks for the banner list, so nothing has asked yet.
		expect(calls("GET").some((call) => call.path === "/game-gachas")).toBe(false)
		fireEvent.click(tab)
		expect(await screen.findByText("Banner 777")).toBeInTheDocument()
	})
})

describe("the CM history tab", () => {
	const day = (ticket: number, winners: Array<number | null>): PvpRun => ({
		kind: "cm", event: 21, stage: "day", day: 1, ticket, finals_group: "", placement: null, note: "", skipped: false, team: null,
		updated_at: "2026-11-01T00:00:00Z",
		runners: [{ position: 0, uma: 41, style: "pace", trained_uma: 1 }, { position: 1, uma: 42, style: "front" }],
		races: winners.map((winner, index) => ({ race: index + 1, winner })),
	})

	it("shows each event's numbers and each veteran's record, linked to her", async () => {
		stored = [veteran(1, { label: "Main Oguri" })]
		runs = [day(1, [0, 0, 1, null]), { ...day(1, [0]), stage: "final", day: null, ticket: null, placement: 1, finals_group: "A" }]
		show("/app/collection?tab=history")
		expect(await screen.findByRole("heading", { name: "Capricorn Cup" })).toBeInTheDocument()
		expect(screen.getByText("3 of 4 races")).toBeInTheDocument()
		expect(screen.getByText("1st")).toBeInTheDocument()
		expect(screen.getByRole("link", { name: "Open in CM Runs" })).toHaveAttribute("href", "/app/pvp?event=cm-21&view=runs")
		expect(screen.getByRole("link", { name: /Main Oguri/ })).toHaveAttribute("href", "/app/collection?veteran=1")
		expect(screen.getByText("2 of 4 races in 1 event")).toBeInTheDocument()
		expect(screen.getByRole("tab", { name: /CM History/ })).toHaveTextContent("1")
	})

	it("counts the wins nobody was named for beside the umas, and leaves their tickets out of the veterans", async () => {
		stored = [veteran(1, { label: "Main Oguri" })]
		// Ticket 2 names nobody. Ticket 1 alone is what her record reads.
		runs = [day(1, [0, 0, 1, null]), day(2, [9, 9, null])]
		show("/app/collection?tab=history")
		const umas = within(await screen.findByRole("list", { name: "Umas that ran" }))
		expect(screen.getByText("5 of 7 races")).toBeInTheDocument()
		expect(umas.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Oguri Cap29%, 2 of 7", "Maruzensky14%, 1 of 7", "Not sure who29%, 2 of 7"])
		expect(screen.getByText("2 of 4 races in 1 event")).toBeInTheDocument()
	})

	it("points to CM Runs when nothing is logged", async () => {
		show("/app/collection?tab=history")
		expect(await screen.findByText(/Nothing logged yet/)).toBeInTheDocument()
	})
})

describe("adding by hand", () => {
	it("picks the uma, fills her aptitudes, takes stats and skills, and saves", async () => {
		show()
		fireEvent.click(await screen.findByRole("button", { name: /Add a veteran/ }))
		const form = within(screen.getByRole("region", { name: "Add a Veteran" }))
		fireEvent.click(form.getByRole("button", { name: "Pick the uma" }))
		fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Oguri Cap/ }))
		// Her own letters, ready to change.
		expect(form.getByLabelText("Turf")).toHaveValue("8")

		for (const [label, value] of Object.entries({ Speed: "1150", Stamina: "700", Power: "950", Guts: "420", Wit: "880" })) {
			fireEvent.change(form.getByLabelText(label), { target: { value } })
		}
		fireEvent.change(form.getByLabelText("Mile"), { target: { value: "8" } })
		fireEvent.change(form.getByPlaceholderText("Search a skill to add it"), { target: { value: "pulse" } })
		fireEvent.click(form.getByRole("button", { name: "+ Triumphant Pulse" }))
		fireEvent.change(form.getByLabelText("Triumphant Pulse level"), { target: { value: "4" } })
		// No veterans yet to tell whether the API keeps notes: the box shows, and its text goes as typed.
		fireEvent.change(form.getByLabelText("Note"), { target: { value: "Mile ace\nRetrain for Long" } })
		fireEvent.click(form.getByRole("button", { name: "Save" }))

		await waitFor(() => expect(calls("POST")).toHaveLength(1))
		expect(calls("POST")[0]).toEqual({
			path: "/trained-umas",
			body: {
				uma: 41, label: "", speed: 1150, stamina: 700, power: 950, guts: 420, wit: 880,
				apt: { ...APT, mile: 8 }, skills: [{ skill: 10, level: 4 }], rank_score: null, note: "Mile ace\nRetrain for Long",
			},
		})
		// The form closes and she is on the list, her card open.
		await waitFor(() => expect(screen.queryByRole("region", { name: "Add a Veteran" })).not.toBeInTheDocument())
		expect(screen.getByRole("heading", { name: "Oguri Cap" })).toBeInTheDocument()
	})

	it("says what is missing and sends nothing", async () => {
		show()
		fireEvent.click(await screen.findByRole("button", { name: /Add a veteran/ }))
		fireEvent.click(screen.getByRole("button", { name: "Save" }))
		expect(screen.getByText("Pick the uma first.")).toBeInTheDocument()
		expect(screen.getAllByText("Required.")).toHaveLength(5)
		expect(calls("POST")).toHaveLength(0)
	})
})

describe("editing and deleting", () => {
	it("lets a game veteran change its label only", async () => {
		// An API older than notes: no note on her, so no box and none sent.
		stored = [veteran(1, { source: "import", import_key: 12 })]
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Edit label" }))
		const form = within(screen.getByRole("region", { name: "Edit Oguri Cap" }))
		expect(form.getByLabelText("Speed")).toBeDisabled()
		expect(form.queryByLabelText("Note")).not.toBeInTheDocument()
		fireEvent.change(form.getByLabelText("Label (optional)"), { target: { value: "Ace" } })
		fireEvent.click(form.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(calls("PATCH")).toHaveLength(1))
		expect(calls("PATCH")[0]).toEqual({ path: "/trained-umas/1", body: { label: "Ace" } })
	})

	it("lets a game veteran change its note too, and shows it on her card", async () => {
		stored = [veteran(1, { source: "import", import_key: 12, note: "Keep for Mile" })]
		show()
		expect(await screen.findByText("Keep for Mile")).toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Edit" }))
		const form = within(screen.getByRole("region", { name: "Edit Oguri Cap" }))
		expect(form.getByText(/You can change its label and note\./)).toBeInTheDocument()
		expect(form.getByLabelText("Note")).toHaveValue("Keep for Mile")
		fireEvent.change(form.getByLabelText("Note"), { target: { value: "Retrain for Long" } })
		fireEvent.click(form.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(calls("PATCH")).toHaveLength(1))
		expect(calls("PATCH")[0]).toEqual({ path: "/trained-umas/1", body: { label: "", note: "Retrain for Long" } })
	})

	it("asks once, then deletes", async () => {
		stored = [veteran(1)]
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Delete" }))
		fireEvent.click(screen.getByRole("button", { name: "Delete her?" }))
		await waitFor(() => expect(calls("DELETE")).toEqual([{ path: "/trained-umas/1", body: null }]))
		expect(await screen.findByText(/No veterans yet/)).toBeInTheDocument()
	})
})

describe("importing from the game", () => {
	// Two veterans in umadump's shape: the newer Maruzensky, the older Oguri.
	const FILE = [
		{ viewer_id: 311943848596, memo: "Ace", trained_chara_id: 12, card_id: 100601, speed: 1200, stamina: 800, power: 1000,
			guts: 400, wiz: 900, rank_score: 15000, proper_ground_turf: 8, skill_array: [{ skill_id: 100061, level: 3 }],
			succession_chara_array: [{ card_id: 100101, owner_viewer_id: 206074645533 }],
			create_time: "2025-01-01 00:00:00" },
		{ viewer_id: 311943848596, memo: "", trained_chara_id: 13, card_id: 100401, speed: 1100, stamina: 700, power: 900,
			guts: 500, wiz: 800, rank_score: 14000, skill_array: [], create_time: "2026-01-01 00:00:00" },
	]

	it("previews the file, saves the ticked veterans, and shows them", async () => {
		show()
		fireEvent.click(await screen.findByRole("button", { name: /Import from the game/ }))
		const panel = within(await screen.findByRole("region", { name: "Import from the Game" }))
		const file = new File([JSON.stringify(FILE)], "trained_chara_data.json", { type: "application/json" })
		fireEvent.change(panel.getByLabelText(/Choose the file/), { target: { files: [file] } })

		const rows = await panel.findAllByRole("checkbox")
		expect(rows).toHaveLength(2)
		expect(panel.getByText("2 veterans in the file.")).toBeInTheDocument()
		// Newest first: Maruzensky, then Oguri. Untick Maruzensky.
		fireEvent.click(rows[0])
		fireEvent.click(panel.getByRole("button", { name: "Save" }))

		await waitFor(() => expect(calls("POST")).toHaveLength(1))
		const sent = calls("POST")[0]
		expect(sent.path).toBe("/trained-umas/import")
		expect(sent.body.items).toHaveLength(1)
		expect(sent.body.items[0]).toMatchObject({ import_key: 12, uma: 41, wit: 900, skills: [{ skill: 10, level: 3 }] })
		// Everything about her, your own id and memo included; never another player's id.
		expect(sent.body.items[0].game_data).toMatchObject({ viewer_id: 311943848596, memo: "Ace" })
		expect(JSON.stringify(sent.body)).not.toContain("206074645533")

		await waitFor(() => expect(screen.queryByRole("region", { name: "Import from the Game" })).not.toBeInTheDocument())
		expect(screen.getByText("From the game")).toBeInTheDocument()
	})

	it("says so when the file is not a veteran list", async () => {
		show()
		fireEvent.click(await screen.findByRole("button", { name: /Import from the game/ }))
		const panel = within(await screen.findByRole("region", { name: "Import from the Game" }))
		const file = new File([JSON.stringify([{ support_card_id: 30001 }])], "support_card_data.json")
		fireEvent.change(panel.getByLabelText(/Choose the file/), { target: { files: [file] } })
		expect(await panel.findByRole("alert")).toHaveTextContent("isn't one of the files this reads")
	})
})

describe("importing pulls from umadump's gacha history", () => {
	// Invented: one single pull on each of two uma banners, and a ten on a banner the site doesn't have.
	const exec = (id: number, gacha: number, second: string, extra = {}) => ({
		exec_history_id: id, gacha_id: gacha, gacha_card_type: 1, draw_type: 1, draw_num: 1, cost_id: 0, cost_count: 150, create_time: `2026-12-10 10:00:${second}`, ...extra,
	})
	const reward = (id: number, card_id: number) => ({ exec_history_id: id, disp_order: 1, card_id, card_type: 1, new_flag: 0, piece_num: 0 })
	const history = (name = "gacha_history.json") =>
		new File([JSON.stringify({
			gacha_exec_history_array: [exec(3, 30999, "30"), exec(2, 30102, "20"), exec(1, 30100, "10")],
			gacha_reward_history_array: [reward(1, 100601), reward(2, 100401), reward(3, 100401)],
		})], name)
	const gacha = (id: number, title: string): GameGacha => ({
		id, kind: "rate_up", card_type: "uma", title, starts_at: "2026-12-01T22:00:00Z", ends_at: "2026-12-20T21:59:59Z",
		once_only: false, pull_cost: 150, daily_cost: 50, featured: [], banner_uma: null, banner_support: null,
	})
	const record = (id: number, source: PullRecord["source"]): PullRecord => ({
		gacha: id, product: null, full_price_pulls: 40, daily_pulls: 0, free_pulls: 0, ticket_pulls: 0, cards: [], source, carats: null, updated_at: "2026-12-11T00:00:00Z",
	})
	async function pick(...files: File[]) {
		show()
		fireEvent.click(await screen.findByRole("button", { name: /Import from the game/ }))
		const panel = within(await screen.findByRole("region", { name: "Import from the Game" }))
		fireEvent.change(panel.getByLabelText(/Choose the files/), { target: { files } })
		return panel
	}
	beforeEach(() => {
		gachas = [gacha(30100, "Oguri banner"), gacha(30102, "Maruzensky banner")]
	})

	it("shows each banner, and sends the draws and nothing else", async () => {
		const panel = await pick(history())
		const section = within(await panel.findByRole("region", { name: "Pulls in the files" }))
		expect(section.getByText("2 pulls on 2 banners in the file.")).toBeInTheDocument()
		expect(section.getByText("1 banner the site doesn't have yet, left out.")).toBeInTheDocument()
		expect(section.queryByRole("checkbox")).toBeNull()
		fireEvent.click(panel.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(calls("POST")).toHaveLength(1))
		const at = Date.UTC(2026, 11, 10, 10) / 1000
		expect(calls("POST")[0]).toEqual({
			path: "/pull-records/import",
			body: { banners: [
				{ gacha: 30100, use_file: false, draws: [[at + 10, 1, 0, 150, [100601]]] },
				{ gacha: 30102, use_file: false, draws: [[at + 20, 1, 0, 150, [100401]]] },
			] },
		})
		await waitFor(() => expect(screen.queryByRole("region", { name: "Import from the Game" })).not.toBeInTheDocument())
	})

	it("keeps a typed record unless its banner is switched to the file", async () => {
		pullRecords = [record(30100, "hand"), record(30102, "file")]
		const panel = await pick(history())
		const section = within(await panel.findByRole("region", { name: "Pulls in the files" }))
		// Only the typed one asks, first and with both sides shown.
		const [first] = section.getAllByRole("listitem")
		expect(first).toHaveTextContent("Typed")
		expect(first).toHaveTextContent("40 pulls")
		expect(section.getAllByRole("checkbox")).toHaveLength(1)
		fireEvent.click(panel.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(calls("POST")).toHaveLength(1))
		expect(calls("POST")[0].body.banners).toEqual([expect.objectContaining({ gacha: 30102 })])
	})

	it("sends a typed banner that was switched as one to replace", async () => {
		pullRecords = [record(30100, "hand")]
		const panel = await pick(history())
		fireEvent.click(await panel.findByRole("checkbox"))
		fireEvent.click(panel.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(calls("POST")).toHaveLength(1))
		expect(calls("POST")[0].body.banners).toEqual([expect.objectContaining({ gacha: 30100, use_file: true }), expect.objectContaining({ gacha: 30102, use_file: false })])
	})

	it("reads one history at a time, and nothing of a cut one", async () => {
		const panel = await pick(history(), history("history_000.json"))
		expect(await panel.findByRole("alert")).toHaveTextContent("history_000.json: one gacha history at a time.")
		const cut = new File([JSON.stringify({ gacha_exec_history_array: [exec(1, 30100, "10")], gacha_reward_history_array: [] })], "gacha_history.json")
		fireEvent.change(panel.getByLabelText(/Choose the files/), { target: { files: [cut] } })
		await waitFor(() => expect(panel.getByRole("alert")).toHaveTextContent("gacha_history.json: it was cut short or edited, so none of it was read."))
		expect(panel.getByRole("button", { name: "Save" })).toBeDisabled()
	})

	it("adds no pulls to another account's when the import overwrites", async () => {
		HTMLDialogElement.prototype.showModal = function () { this.open = true }
		HTMLDialogElement.prototype.close = function () { this.open = false }
		pullRecords = [record(30102, "file")]
		importRefusals = [{ status: 409, body: { error: "This import is from a different game account.", code: "different_account" } }]
		const json = (name: string, row: object) => new File([JSON.stringify([row])], name)
		const panel = await pick(
			json("trained_chara_data.json", { viewer_id: 7, trained_chara_id: 12, card_id: 100401, speed: 1200, stamina: 800, power: 1000, guts: 400, wiz: 900, skill_array: [] }),
			json("card_data.json", { card_id: 100401, rarity: 4, talent_level: 5 }),
			json("support_card_data.json", { viewer_id: 7, support_card_id: 30028, limit_break_count: 4, stock: 1 }),
			history()
		)
		await panel.findByRole("region", { name: "Pulls in the files" })
		fireEvent.click(panel.getByRole("button", { name: "Save" }))
		fireEvent.click(within(await screen.findByRole("dialog", { name: "Overwrite everything with this account?" })).getByRole("button", { name: "Overwrite" }))
		fireEvent.click(within(await screen.findByRole("dialog", { name: "Are you sure?" })).getByRole("button", { name: "Yes, overwrite" }))
		await waitFor(() => expect(screen.queryByRole("region", { name: "Import from the Game" })).not.toBeInTheDocument())
		expect(calls("POST").map((call) => call.path)).toEqual(["/trained-umas/import", "/trained-umas/import", "/roster/import"])
	})
})

describe("the Umas and Support cards tabs", () => {
	it("adds an uma at her base stars with a tap, then sets her stars in her editor; JP-only umas are not offered", async () => {
		show("/app/collection?tab=umas")
		const grid = within(await screen.findByRole("region", { name: "Umas you own" }))
		expect(grid.queryByRole("button", { name: /JP Only/ })).toBeNull()
		fireEvent.click(grid.getByRole("button", { name: "Maruzensky" }))
		hidePage()
		await waitFor(() => expect(calls("PATCH")).toHaveLength(1))
		expect(calls("PATCH")[0].body).toEqual({ umas: [{ uma: 42, owned: true, stars: 3 }] })
		// On screen at once: she is owned, and a tap now opens her editor.
		fireEvent.click(grid.getByRole("button", { name: "Maruzensky, owned" }))
		const editor = within(grid.getByRole("dialog", { name: "Maruzensky: stars and potential" }))
		expect(editor.getByRole("button", { name: "3 stars" })).toHaveAttribute("aria-pressed", "true")
		fireEvent.click(editor.getByRole("button", { name: "4 stars" }))
		hidePage()
		await waitFor(() => expect(calls("PATCH")).toHaveLength(2))
		expect(calls("PATCH")[1].body).toEqual({ umas: [{ uma: 42, owned: true, stars: 4 }] })
		fireEvent.click(editor.getByRole("button", { name: "Potential 2" }))
		hidePage()
		await waitFor(() => expect(calls("PATCH")).toHaveLength(3))
		expect(calls("PATCH")[2].body).toEqual({ umas: [{ uma: 42, owned: true, talent_level: 2 }] })
		fireEvent.click(editor.getByRole("button", { name: "Done" }))
		expect(grid.queryByRole("dialog")).toBeNull()
	})

	it("removes an uma from her editor, and starts over from the menu after asking once", async () => {
		roster = {
			umas: [41, 42].map((uma) => ({ uma, stars: 3, talent_level: 5, source: "import" as const, obtained_at: null })),
			support_cards: [],
		}
		show("/app/collection?tab=umas")
		const grid = within(await screen.findByRole("region", { name: "Umas you own" }))
		expect(within(grid.getByRole("region", { name: "Your umas at a glance" })).getByText("at potential 5").nextSibling).toHaveTextContent("2")
		fireEvent.click(grid.getByRole("button", { name: "Oguri Cap, owned" }))
		fireEvent.click(grid.getByRole("button", { name: "Remove" }))
		// On screen at once, and not sent yet: the save waits a moment for more taps.
		expect(grid.getByRole("button", { name: "Owned 1" })).toBeInTheDocument()
		expect(calls("PATCH")).toHaveLength(0)

		fireEvent.click(grid.getByRole("button", { name: "More list actions" }))
		fireEvent.click(grid.getByRole("button", { name: "Start over" }))
		expect(grid.getByText(/Remove 1 umas\? This can't be undone\./)).toBeInTheDocument()
		expect(calls("DELETE")).toHaveLength(0)
		fireEvent.click(grid.getByRole("button", { name: "Remove all" }))
		// The remove still waiting is sent, and answered, before the list is emptied.
		await waitFor(() => expect(rosterWrites()).toEqual(["PATCH /roster", "DELETE /roster/umas"]))
		expect(calls("PATCH")[0].body).toEqual({ umas: [{ uma: 41, owned: false }] })
		await waitFor(() => expect(grid.getByRole("button", { name: "Owned 0" })).toBeInTheDocument())
	})

	it("shows owned or missing ones only, and links an uma's veterans", async () => {
		stored = [veteran(1), veteran(2)]
		roster = { umas: [{ uma: 41, stars: 5, talent_level: 5, source: "import", obtained_at: null }], support_cards: [] }
		show("/app/collection?tab=umas")
		const grid = within(await screen.findByRole("region", { name: "Umas you own" }))
		expect(await grid.findByRole("link", { name: "2 veterans" })).toHaveAttribute("href", "/app/collection?uma=41")
		fireEvent.click(grid.getByRole("button", { name: "Missing 1" }))
		expect(grid.queryByRole("button", { name: "Oguri Cap, owned" })).toBeNull()
		expect(grid.getByRole("button", { name: "Maruzensky" })).toBeInTheDocument()
	})

	it("has no button that marks everything owned", async () => {
		show("/app/collection?tab=umas")
		const grid = within(await screen.findByRole("region", { name: "Umas you own" }))
		expect(grid.queryByRole("button", { name: /Mark all/ })).toBeNull()
	})

	it("opens on the newest released, and combines sorts", async () => {
		roster = { umas: [{ uma: 41, stars: 5, talent_level: 5, source: "import", obtained_at: null }], support_cards: [] }
		show("/app/collection?tab=umas")
		const grid = within(await screen.findByRole("region", { name: "Umas you own" }))
		const order = () => grid.getAllByRole("button").filter((button) => button.hasAttribute("data-tile")).map((button) => button.getAttribute("aria-label"))
		expect(order()).toEqual(["Maruzensky", "Oguri Cap, owned"])
		// Flip to oldest first.
		fireEvent.click(grid.getByRole("button", { name: /Release date, newest first/ }))
		expect(order()).toEqual(["Oguri Cap, owned", "Maruzensky"])
		// Stars first, then release: the owned 5-star Oguri leads, the unowned (no stars) goes last.
		fireEvent.change(grid.getByLabelText("Add a sort"), { target: { value: "stars" } })
		fireEvent.click(grid.getByRole("button", { name: "Stop sorting by Release date" }))
		expect(order()).toEqual(["Oguri Cap, owned", "Maruzensky"])
	})

	it("sets an owned card's limit break and spare copies in its editor", async () => {
		roster = { umas: [], support_cards: [{ support_card: 9, limit_break: 2, spare_copies: 0, source: "import", obtained_at: null }] }
		show("/app/collection?tab=cards")
		const grid = within(await screen.findByRole("region", { name: "Support cards you own" }))
		expect(grid.getByTestId("limit-break-badge")).toHaveTextContent("LB2")
		fireEvent.click(grid.getByRole("button", { name: "Kitasan Black, owned" }))
		const editor = within(grid.getByRole("dialog", { name: "Kitasan Black: limit break and spare copies" }))
		fireEvent.click(editor.getByRole("button", { name: "MLB" }))
		hidePage()
		await waitFor(() => expect(calls("PATCH")).toHaveLength(1))
		expect(calls("PATCH")[0].body).toEqual({ support_cards: [{ support_card: 9, owned: true, limit_break: 4 }] })
		expect(grid.getByTestId("limit-break-badge")).toHaveTextContent("MLB")
		fireEvent.click(editor.getByRole("button", { name: "One more spare copy" }))
		hidePage()
		await waitFor(() => expect(calls("PATCH")).toHaveLength(2))
		expect(calls("PATCH")[1].body).toEqual({ support_cards: [{ support_card: 9, owned: true, spare_copies: 1 }] })
		expect(grid.getByTitle("Spare copies")).toHaveTextContent("+1")
	})

	it("filters cards by rarity and type, and counts MLB", async () => {
		roster = { umas: [], support_cards: [{ support_card: 9, limit_break: 4, spare_copies: 0, source: "import", obtained_at: null }] }
		show("/app/collection?tab=cards")
		const grid = within(await screen.findByRole("region", { name: "Support cards you own" }))
		expect(grid.getByText("of the 1 you own")).toBeInTheDocument()
		fireEvent.click(within(grid.getByRole("group", { name: "Card type" })).getByRole("button", { name: "Wit" }))
		expect(grid.queryByRole("button", { name: /Kitasan Black/ })).toBeNull()
		expect(grid.getByRole("button", { name: "Agnes Tachyon" })).toBeInTheDocument()
		fireEvent.click(within(grid.getByRole("group", { name: "Rarity" })).getByRole("button", { name: "SR" }))
		expect(grid.getByText("Nothing matches.")).toBeInTheDocument()
	})

	it("imports all three files at once: veterans, umas and cards", async () => {
		show()
		fireEvent.click(await screen.findByRole("button", { name: /Import from the game/ }))
		const panel = within(await screen.findByRole("region", { name: "Import from the Game" }))
		const file = (name: string, rows: unknown[]) => new File([JSON.stringify(rows)], name)
		fireEvent.change(panel.getByLabelText(/Choose the files/), {
			target: {
				files: [
					file("trained_chara_data.json", [{ viewer_id: 7, trained_chara_id: 12, card_id: 100401, speed: 1200, stamina: 800, power: 1000, guts: 400, wiz: 900, skill_array: [] }]),
					file("card_data.json", [{ card_id: 100401, rarity: 4, talent_level: 5, create_time: "2025-09-01 08:00:00" }]),
					file("support_card_data.json", [{ viewer_id: 7, support_card_id: 30028, limit_break_count: 4, stock: 1 }]),
				],
			},
		})
		expect(await panel.findByText("1 uma you own.")).toBeInTheDocument()
		expect(panel.getByText("1 support card you own, 1 at MLB.")).toBeInTheDocument()
		fireEvent.click(panel.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(calls("POST").map((call) => call.path)).toEqual(["/trained-umas/import", "/roster/import"]))
		expect(calls("POST")[1].body).toMatchObject({
			umas: [{ uma: 42, stars: 4, talent_level: 5 }],
			support_cards: [{ support_card: 9, limit_break: 4, spare_copies: 1 }],
		})
	})
})

describe("importing another game account's files", () => {
	const ANOTHER = { status: 409, body: { error: "This import is from a different game account.", code: "different_account" } }
	const Q2 = "Overwrite everything with this account?"
	const file = (name: string, rows: unknown[]) => new File([JSON.stringify(rows)], name)
	const files = {
		veterans: (viewer_id = 7) => file("trained_chara_data.json", [{ viewer_id, trained_chara_id: 12, card_id: 100401, speed: 1200, stamina: 800, power: 1000, guts: 400, wiz: 900, skill_array: [] }]),
		umas: (card_id = 100401) => file("card_data.json", [{ card_id, rarity: 4, talent_level: 5 }]),
		cards: (viewer_id = 7) => file("support_card_data.json", [{ viewer_id, support_card_id: 30028, limit_break_count: 4, stock: 1 }]),
	}
	const posts = () => calls("POST").map((call) => `${call.path}${call.body.replace_account ? " overwriting" : ""}`)
	const closed = () => waitFor(() => expect(screen.queryByRole("region", { name: "Import from the Game" })).not.toBeInTheDocument())
	async function pick(...picked: File[]) {
		show()
		fireEvent.click(await screen.findByRole("button", { name: /Import from the game/ }))
		const panel = within(await screen.findByRole("region", { name: "Import from the Game" }))
		fireEvent.change(panel.getByLabelText(/Choose the files/), { target: { files: picked } })
		return { panel, save: await panel.findByRole("button", { name: "Save" }) }
	}
	const press = async (title: string, name: string) => fireEvent.click(within(await screen.findByRole("dialog", { name: title })).getByRole("button", { name }))
	beforeEach(() => {
		// jsdom's <dialog> has no showModal.
		HTMLDialogElement.prototype.showModal = function () { this.open = true }
		HTMLDialogElement.prototype.close = function () { this.open = false }
	})

	it("asks twice, then sends the same files again as an overwrite", async () => {
		importRefusals = [ANOTHER]
		const { save } = await pick(files.veterans(), files.umas(), files.cards())
		await waitFor(() => expect(save).toBeEnabled())
		fireEvent.click(save)
		await press(Q2, "Overwrite")
		// A double click's second one lands on this button, and is no answer.
		fireEvent.click(within(await screen.findByRole("dialog", { name: "Are you sure?" })).getByRole("button", { name: "Yes, overwrite" }), { detail: 2 })
		await press("Are you sure?", "Yes, overwrite")
		await waitFor(() => expect(posts()).toEqual(["/trained-umas/import", "/trained-umas/import overwriting", "/roster/import overwriting"]))
		await closed()
	})

	it("saves nothing when backed out of, and asks again at the next Save", async () => {
		importRefusals = [ANOTHER, ANOTHER]
		const { save } = await pick(files.veterans(), files.umas(), files.cards())
		await waitFor(() => expect(save).toBeEnabled())
		fireEvent.click(save)
		await press(Q2, "Overwrite")
		await press("Are you sure?", "Cancel")
		expect(screen.queryByRole("dialog")).toBeNull()
		await waitFor(() => expect(save).toBeEnabled())
		fireEvent.click(save)
		await screen.findByRole("dialog", { name: Q2 })
		expect(posts()).toEqual(["/trained-umas/import", "/trained-umas/import"])
	})

	it("says so when only the veterans went through, and Save sends it as an overwrite again", async () => {
		importRefusals = [ANOTHER]
		const { panel, save } = await pick(files.veterans(), files.umas(), files.cards())
		await waitFor(() => expect(save).toBeEnabled())
		fireEvent.click(save)
		await screen.findByRole("dialog")
		importRefusals = [{ status: 200, body: { created: 1, updated: 0, removed: 0, kept: 0, veterans: [] } }, { status: 500, body: {} }]
		await press(Q2, "Overwrite")
		await press("Are you sure?", "Yes, overwrite")
		expect(await panel.findByRole("alert")).toHaveTextContent(/^Only your veterans were overwritten\.$/)
		fireEvent.click(save)
		await waitFor(() => expect(posts().slice(-1)).toEqual(["/roster/import overwriting"]))
		await closed()
	})

	it("wants all three files to overwrite: one alone would leave half of the account before", async () => {
		importRefusals = [ANOTHER]
		const { panel, save } = await pick(files.cards())
		await waitFor(() => expect(save).toBeEnabled())
		fireEvent.click(save)
		expect(await panel.findByRole("alert")).toHaveTextContent("These files are from a different account. To overwrite your Collection, choose all three.")
		expect(screen.queryByRole("dialog")).toBeNull()
	})

	it("sends nothing of two accounts, and leaves out umas that aren't the veterans'", async () => {
		const { panel, save } = await pick(files.veterans(7), files.cards(8))
		expect(await panel.findByRole("alert")).toHaveTextContent("These files are from two different accounts.")
		expect(save).toBeDisabled()
		fireEvent.change(panel.getByLabelText(/Choose the files/), { target: { files: [files.veterans(), files.umas(100601), files.cards()] } })
		await waitFor(() => expect(panel.getByRole("alert")).toHaveTextContent("card_data.json doesn't match your veterans, so it's left out."))
		await waitFor(() => expect(save).toBeEnabled())
		fireEvent.click(save)
		await waitFor(() => expect(calls("POST")).toHaveLength(2))
		expect(calls("POST")[1].body.umas).toBeUndefined()
		expect(calls("POST")[1].body.support_cards).toHaveLength(1)
	})
})

describe("saving grid taps together", () => {
	it("sends several taps as one request, and says Saving until it is answered", async () => {
		show("/app/collection?tab=umas")
		const grid = within(await screen.findByRole("region", { name: "Umas you own" }))
		const status = () => within(grid.getByRole("region", { name: "Your umas at a glance" })).getByRole("status")
		expect(status()).toHaveTextContent("Saved")
		fireEvent.click(grid.getByRole("button", { name: "Maruzensky" }))
		fireEvent.click(grid.getByRole("button", { name: "Oguri Cap" }))
		// Both on screen at once; nothing sent yet, and the line already says so.
		expect(grid.getByRole("button", { name: "Owned 2" })).toBeInTheDocument()
		expect(calls("PATCH")).toHaveLength(0)
		expect(status()).toHaveTextContent("Saving…")
		// A change to one of them joins the same request.
		fireEvent.click(grid.getByRole("button", { name: "Maruzensky, owned" }))
		fireEvent.click(within(grid.getByRole("dialog", { name: "Maruzensky: stars and potential" })).getByRole("button", { name: "5 stars" }))
		// Nothing between the taps and here waited, so they are all still unsent.
		// (The timers that would send them are rosterSaveQueue.test.ts's, on fake time.)
		expect(calls("PATCH")).toHaveLength(0)
		hidePage()
		await waitFor(() => expect(calls("PATCH")).toHaveLength(1))
		expect(calls("PATCH")[0].body).toEqual({
			umas: [
				{ uma: 42, owned: true, stars: 5 },
				{ uma: 41, owned: true, stars: 3 },
			],
		})
		await waitFor(() => expect(status()).toHaveTextContent("Saved"))
		expect(calls("PATCH")).toHaveLength(1)
	})

	it("sends what is waiting when the grid leaves the screen", async () => {
		show("/app/collection?tab=umas")
		const grid = within(await screen.findByRole("region", { name: "Umas you own" }))
		fireEvent.click(grid.getByRole("button", { name: "Maruzensky" }))
		expect(calls("PATCH")).toHaveLength(0)
		fireEvent.click(screen.getByRole("tab", { name: /Veterans/ }))
		await waitFor(() => expect(calls("PATCH")).toHaveLength(1))
		expect(calls("PATCH")[0].body).toEqual({ umas: [{ uma: 42, owned: true, stars: 3 }] })
	})

	it("sends what is waiting when the page is closed, as a request that outlives it", async () => {
		show("/app/collection?tab=cards")
		const grid = within(await screen.findByRole("region", { name: "Support cards you own" }))
		fireEvent.click(grid.getByRole("button", { name: "Kitasan Black" }))
		expect(calls("PATCH")).toHaveLength(0)
		fireEvent(window, new Event("pagehide"))
		// In the same tick: a closing page gets no other.
		const patches = fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === "PATCH")
		expect(patches).toHaveLength(1)
		expect(patches[0][1]).toMatchObject({ keepalive: true, body: JSON.stringify({ support_cards: [{ support_card: 9, owned: true }] }) })
		// Leaving again, or coming back, sends nothing more.
		fireEvent(window, new Event("pagehide"))
		hidePage()
		await waitFor(() => expect(within(grid.getByRole("region", { name: "Your support cards at a glance" })).getByRole("status")).toHaveTextContent("Saved"))
		expect(calls("PATCH")).toHaveLength(1)
	})

	it("says once that a refused request wasn't saved, and shows the roster the server has", async () => {
		const toastError = vi.spyOn(toast, "error").mockImplementation(() => "")
		rosterRefusal = "One of those umas isn't on the site any more."
		show("/app/collection?tab=umas")
		const grid = within(await screen.findByRole("region", { name: "Umas you own" }))
		const loads = () => calls("GET").filter((call) => call.path === "/roster").length
		const loadsBefore = loads()
		fireEvent.click(grid.getByRole("button", { name: "Maruzensky" }))
		fireEvent.click(grid.getByRole("button", { name: "Oguri Cap" }))
		expect(grid.getByRole("button", { name: "Owned 2" })).toBeInTheDocument()
		hidePage()
		// Two taps, one request, one message.
		await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1))
		expect(toastError).toHaveBeenCalledWith("One of those umas isn't on the site any more.")
		expect(calls("PATCH")).toHaveLength(1)
		// The roster is asked for again, and the two tiles go back to not owned.
		await waitFor(() => expect(loads()).toBe(loadsBefore + 1))
		await waitFor(() => expect(grid.getByRole("button", { name: "Owned 0" })).toBeInTheDocument())
		expect(within(grid.getByRole("region", { name: "Your umas at a glance" })).getByRole("status")).toHaveTextContent("Not saved")
		expect(toastError).toHaveBeenCalledTimes(1)
		toastError.mockRestore()
	})

	it("keeps a tap made while the roster is being fetched again, and fetches once more after saving it", async () => {
		const toastError = vi.spyOn(toast, "error").mockImplementation(() => "")
		show("/app/collection?tab=umas")
		const grid = within(await screen.findByRole("region", { name: "Umas you own" }))
		const loads = () => calls("GET").filter((call) => call.path === "/roster").length
		// A refused save, whose refetch is slow to answer.
		rosterRefusal = "One of those umas isn't on the site any more."
		let answerSlowLoad = () => {}
		holdNextRosterLoad = new Promise((resolve) => (answerSlowLoad = resolve))
		const loadsBefore = loads()
		fireEvent.click(grid.getByRole("button", { name: "Maruzensky" }))
		hidePage()
		await waitFor(() => expect(loads()).toBe(loadsBefore + 1))

		// A tap while that fetch is out. It stays on screen, and the page does not fall over.
		rosterRefusal = null
		fireEvent.click(grid.getByRole("button", { name: "Oguri Cap" }))
		expect(grid.getByRole("button", { name: "Oguri Cap, owned" })).toBeInTheDocument()
		// The server after this save: Oguri Cap only (Maruzensky was refused).
		roster = { umas: [{ uma: 41, stars: 3, talent_level: null, source: "manual", obtained_at: null }], support_cards: [] }
		hidePage()
		// The roster is fetched again AFTER the tap is saved, so the screen ends on the truth.
		await waitFor(() => expect(loads()).toBe(loadsBefore + 2))
		await waitFor(() => expect(grid.getByRole("button", { name: "Owned 1" })).toBeInTheDocument())
		expect(grid.getByRole("button", { name: "Oguri Cap, owned" })).toBeInTheDocument()
		expect(sent.filter((call) => call.path === "/roster").map((call) => call.method).slice(-4)).toEqual(["PATCH", "GET", "PATCH", "GET"])

		// The slow fetch answers at last, with the roster from before the tap: ignored.
		answerSlowLoad()
		await new Promise((resolve) => setTimeout(resolve, 20))
		expect(grid.getByRole("button", { name: "Owned 1" })).toBeInTheDocument()
		expect(screen.queryByText(/Your collection didn't load/)).toBeNull()
		toastError.mockRestore()
	})

	it("saves a tap before an import that follows it", async () => {
		show("/app/collection?tab=cards")
		const grid = within(await screen.findByRole("region", { name: "Support cards you own" }))
		// The import is made ready first, so nothing is awaited between the tap
		// and Save: the tap is certainly still unsent when Save is pressed.
		fireEvent.click(screen.getByRole("button", { name: /Import from the game/ }))
		const panel = within(await screen.findByRole("region", { name: "Import from the Game" }))
		const file = new File([JSON.stringify([{ viewer_id: 7, support_card_id: 30028, limit_break_count: 4, stock: 1 }])], "support_card_data.json")
		fireEvent.change(panel.getByLabelText(/Choose the files/), { target: { files: [file] } })
		expect(await panel.findByText("1 support card you own, 1 at MLB.")).toBeInTheDocument()
		fireEvent.click(grid.getByRole("button", { name: "Agnes Tachyon" }))
		expect(calls("PATCH")).toHaveLength(0)
		fireEvent.click(panel.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(rosterWrites()).toEqual(["PATCH /roster", "POST /roster/import"]))
	})
})

describe("a link to one veteran", () => {
	it("opens the veteran a CM Runs link names, and a tap opens another", async () => {
		stored = [veteran(1), veteran(2, { uma: 42 })]
		show("/app/collection?veteran=2")
		expect(await screen.findByRole("heading", { name: "Maruzensky" })).toBeInTheDocument()
		const tile = (id: number) => document.getElementById(`veteran-${id}`)
		expect(tile(2)).toHaveAttribute("aria-pressed", "true")
		expect(tile(1)).toHaveAttribute("aria-pressed", "false")
		fireEvent.click(tile(1)!)
		expect(screen.getByRole("heading", { name: "Oguri Cap" })).toBeInTheDocument()
	})
})

describe("her card", () => {
	const factors = (...ids: number[]) => ids.map((factor_id) => ({ factor_id, level: 0 }))
	const SPARKS = {
		"103": { name: "Speed", kind: "stat", stars: 3 },
		"102": { name: "Speed", kind: "stat", stars: 2 },
		"201": { name: "Stamina", kind: "stat", stars: 1 },
		"3401": { name: "Long", kind: "aptitude", stars: 1 },
		"1000401": { name: "Oka Sho", kind: "race", stars: 1 },
	} as const
	const GAME = {
		scenario_id: 2, running_style: 2, fans: 255610, win_saddle_id_array: [1, 10, 12],
		factor_info_array: factors(103, 1000401),
		succession_chara_array: [
			{ position_id: 10, card_id: 100401, rank: 17, factor_info_array: factors(102, 3401) },
			{ position_id: 11, card_id: 100601, rank: 15, factor_info_array: factors(201, 1000401) },
			{ position_id: 20, card_id: 100601, rank: 18, factor_info_array: factors(201) },
		],
		support_card_list: [{ position: 1, support_card_id: 30028, limit_break_count: 4 }],
		race_result_list: [{ turn: 12, result_rank: 1 }, { turn: 30, result_rank: 2 }, { turn: 40, result_rank: 1 }],
	}

	it("lays out a game veteran: grade, skills, sparks and lineage, deck and career", async () => {
		stored = [veteran(1, {
			source: "import", import_key: 12, has_game_data: true, rank_score: 13815, rank_grade: 14, trained_at: "2026-07-14T03:00:00Z",
			skills: [{ skill: 9, level: 1 }, { skill: 10, level: 4 }],
		})]
		details = { 1: { game_data: GAME, sparks: SPARKS } }
		show()
		const card = within(await screen.findByRole("article"))
		expect(card.getByText("A+")).toBeInTheDocument()
		expect(card.getByText("13,815")).toBeInTheDocument()
		// Unique first.
		expect(card.getByText("2 skills: 1 unique, 0 gold, 1 white")).toBeInTheDocument()
		expect(card.getAllByRole("listitem").map((row) => row.textContent)).toEqual(["Triumphant PulseUnique · Lv 4", "Corner Adept ○"])
		expect(await card.findByText("Unity Cup")).toBeInTheDocument()
		// Her running style and scenario, on the line under her name.
		expect(card.getByText("Unity Cup").parentElement).toHaveTextContent("Pace")

		fireEvent.click(card.getByRole("tab", { name: /Sparks/ }))
		expect(card.getByText("Oka Sho")).toBeInTheDocument()
		// Hers and her parents': Speed 3 + 2, then the 1-star Stamina (blue) before Long (pink).
		const passes = within(card.getByText("As a Parent She Passes On").closest("section")!)
		expect(passes.getAllByText(/★$/).map((total) => total.parentElement?.textContent)).toEqual(["5★Speed", "1★Stamina", "1★Long"])
		expect(passes.getByText("0 unique sparks and 1 white spark across the three of them")).toBeInTheDocument()
		expect(card.getByText("Parent · SS")).toBeInTheDocument()
		expect(card.getByText("Parent · SS+")).toBeInTheDocument()
		// Her own Oka Sho alone until every spark is asked for, then her grandparent's too.
		expect(card.getAllByText("Oka Sho")).toHaveLength(1)
		fireEvent.click(card.getByRole("button", { name: "All sparks" }))
		expect(card.getAllByText("Oka Sho")).toHaveLength(2)

		fireEvent.click(card.getByRole("tab", { name: /Training/ }))
		expect(card.getByRole("img", { name: "Finishing places, in order: 1, 2, 1" })).toBeInTheDocument()
		expect(card.getByText("2 wins")).toBeInTheDocument()
		expect(card.getByText("255,610")).toBeInTheDocument()
		expect(card.getByText("Titles won").nextSibling).toHaveTextContent("3")
		expect(card.getByText("Kitasan Black")).toBeInTheDocument()
		expect(calls("GET").filter((call) => call.path === "/trained-umas/1")).toHaveLength(1)
	})

	it("says so, and stops loading, when an imported veteran came with no game data", async () => {
		// The import takes `game_data: null`; her record loads with nothing in it to read.
		stored = [veteran(1, { source: "import", import_key: 12, has_game_data: true })]
		show()
		const card = within(await screen.findByRole("article"))
		fireEvent.click(card.getByRole("tab", { name: /Sparks/ }))
		expect(await card.findByText("Nothing from the game on record for her.")).toBeInTheDocument()
		expect(card.queryByText(/Loading her details/)).not.toBeInTheDocument()
	})

	it("says a hand entry's sparks come from the game, and fetches nothing more", async () => {
		stored = [veteran(1)]
		show()
		const card = within(await screen.findByRole("article"))
		fireEvent.click(card.getByRole("tab", { name: /Sparks/ }))
		expect(card.getByText(/Sparks and lineage come from the game's export/)).toBeInTheDocument()
		expect(card.getByRole("button", { name: /Import from the game/ })).toBeInTheDocument()
		expect(calls("GET").some((call) => call.path === "/trained-umas/1")).toBe(false)
	})
})

describe("the list's filters", () => {
	const region = async () => within(await screen.findByRole("region", { name: "Your veterans" }))
	/** The veterans drawn, in order. */
	const tiles = () => [...document.querySelectorAll("[id^='veteran-']")].map((tile) => Number(tile.id.slice("veteran-".length)))
	const openPanel = (list: Awaited<ReturnType<typeof region>>) => fireEvent.click(list.getByRole("button", { name: /^Filters/ }))
	const row = (list: Awaited<ReturnType<typeof region>>, name: string) => within(list.getByRole("group", { name }))

	it("narrows by letters, Turf and Dirt too, and moves a letter's lowest grade", async () => {
		stored = [veteran(1), veteran(2, { uma: 42, apt: { ...APT, long: 7, dirt: 7 } })]
		show()
		const list = await region()
		expect(tally()).toBe("Showing 2 of 2")
		// Folded to start with.
		expect(list.queryByRole("group", { name: "Distance" })).not.toBeInTheDocument()
		openPanel(list)
		fireEvent.click(row(list, "Surface").getByRole("button", { name: "Dirt" }))
		expect(tally()).toBe("Showing 1 of 2")
		expect(tiles()).toEqual([2])
		fireEvent.click(list.getByRole("button", { name: "Remove Dirt" }))
		fireEvent.click(row(list, "Distance").getByRole("button", { name: "Long" }))
		expect(tiles()).toEqual([2])
		fireEvent.change(list.getByRole("combobox", { name: "Lowest Long grade" }), { target: { value: "6" } })
		expect(tiles()).toEqual([1, 2])
	})

	it("finds the 9-star dirt one, and says on her tile what she is listed for", async () => {
		stored = [veteran(1), veteran(2, { uma: 42 }), veteran(3)]
		heldSparks = {
			sparks: { "3203": { name: "Dirt", kind: "aptitude", stars: 3 }, "3201": { name: "Dirt", kind: "aptitude", stars: 1 }, "103": { name: "Speed", kind: "stat", stars: 3 } },
			// The third is typed by hand: the answer doesn't have her.
			veterans: { "1": [[3203, 103], [3201], []], "2": [[3203], [3203], [3203]] },
		}
		show()
		const list = await region()
		expect(sent.some((call) => call.path === "/trained-umas/sparks")).toBe(false)
		openPanel(list)
		fireEvent.click(await waitFor(() => row(list, "Pink sparks").getByRole("button", { name: "Dirt" })))
		await waitFor(() => expect(tiles()).toEqual([1, 2]))
		const tile = (id: number) => document.getElementById(`veteran-${id}`)
		// Her Speed wasn't asked for, so her tile leaves it out.
		expect(tile(1)).toHaveTextContent(/Dirt★★★, 3 starsHer parentsDirt★, 1 star$/)
		fireEvent.change(list.getByRole("combobox", { name: "Dirt spark, fewest stars" }), { target: { value: "9" } })
		expect(tiles()).toEqual([2])
		expect(tally()).toBe("Showing 1 of 3")
		// Only on her: her parents' aren't why she is here.
		fireEvent.change(list.getByRole("combobox", { name: "Dirt spark, whose" }), { target: { value: "her" } })
		expect(tiles()).toEqual([1, 2])
		expect(tile(1)).toHaveTextContent(/Dirt★★★, 3 stars$/)
		fireEvent.click(list.getByRole("button", { name: "Remove the Dirt spark" }))
		expect(tiles()).toEqual([1, 2, 3])
		expect(tile(1)).not.toHaveTextContent("Dirt")
	})

	it("sorts by a stat, highest first, and turns round", async () => {
		stored = [veteran(1, { speed: 900 }), veteran(2, { uma: 42, speed: 700, rank_score: 9000 }), veteran(3, { speed: 1100 })]
		show()
		const list = await region()
		const sort = list.getByRole("combobox", { name: "Sort by" })
		expect(within(sort).getAllByRole("option").map((option) => option.textContent)).toEqual(["Date acquired", "Rating", "Name", "Speed", "Stamina", "Power", "Guts", "Wit"])
		fireEvent.change(sort, { target: { value: "speed" } })
		expect(tiles()).toEqual([3, 1, 2])
		fireEvent.click(list.getByRole("button", { name: "Highest first" }))
		expect(tiles()).toEqual([2, 1, 3])
		expect(list.getByRole("button", { name: "Lowest first" })).toBeInTheDocument()
	})

	it("draws what the window holds of another order at once, and then all of them", async () => {
		stored = Array.from({ length: 90 }, (_, at) => veteran(at + 1, { speed: 300 + at }))
		show()
		const list = await region()
		expect(tiles()).toHaveLength(90)
		fireEvent.change(list.getByRole("combobox", { name: "Sort by" }), { target: { value: "speed" } })
		expect(tiles().length).toBeLessThan(40)
		expect(tiles()[0]).toBe(90)
		await waitFor(() => expect(tiles()).toHaveLength(90), { timeout: 3000 })
		expect(tiles().at(-1)).toBe(1)
	})

	it("starts on the uma a link names, among the filters", async () => {
		stored = [veteran(1, { is_locked: true }), veteran(2, { uma: 42, is_locked: true }), veteran(3)]
		show("/app/collection?uma=41")
		const list = await region()
		expect(tiles()).toEqual([1, 3])
		const uma = list.getByRole("combobox", { name: "Uma" })
		expect(within(uma).getAllByRole("option").map((option) => option.textContent)).toEqual(["All umas", "Maruzensky (1)", "Oguri Cap (2)"])
		fireEvent.click(list.getByRole("button", { name: "Favorites" }))
		expect(tiles()).toEqual([1])
		fireEvent.change(uma, { target: { value: "" } })
		expect(tiles()).toEqual([1, 2])
		fireEvent.change(list.getByRole("searchbox", { name: "Search veterans" }), { target: { value: "nobody" } })
		expect(list.getByText("No match")).toBeInTheDocument()
	})

	it("keeps them for the next visit, and still opens the veteran a link names", async () => {
		stored = [veteran(1), veteran(2, { uma: 42, apt: { ...APT, long: 7 } })]
		const { unmount } = show()
		const list = await region()
		openPanel(list)
		fireEvent.click(row(list, "Distance").getByRole("button", { name: "Long" }))
		unmount()
		show("/app/collection?veteran=1")
		expect(await screen.findByRole("heading", { name: "Oguri Cap" })).toBeInTheDocument()
		expect(tiles()).toEqual([2])
	})
})

describe("an import replaces only the lists it carries", () => {
	it("sends only the cards when only the cards file is dropped", async () => {
		show()
		fireEvent.click(await screen.findByRole("button", { name: /Import from the game/ }))
		const panel = within(await screen.findByRole("region", { name: "Import from the Game" }))
		const file = new File([JSON.stringify([{ viewer_id: 7, support_card_id: 30028, limit_break_count: 2, stock: 0 }])], "support_card_data.json")
		fireEvent.change(panel.getByLabelText(/Choose the files/), { target: { files: [file] } })
		expect(await panel.findByText(/Saving replaces your support cards list with/)).toBeInTheDocument()
		fireEvent.click(panel.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(calls("POST")).toHaveLength(1))
		expect(Object.keys(calls("POST")[0].body)).toEqual(["support_cards"])
	})
})

