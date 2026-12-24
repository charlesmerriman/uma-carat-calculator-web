import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom"
import { toast } from "sonner"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { TrainedUma } from "../types/trainedUma"
import type { Roster } from "../types/roster"
import { RULES } from "./fixtures/teamTrialsFixture"
import { fakeFolder } from "./fixtures/umadumpFolder"

/**
 * The Collection on the umadump watch (services/umadumpWatch/CollectionReader.tsx):
 * the notice, the panel and the Collection page where "Review" leads, against a
 * made-up API that keeps what is sent. jsdom has no Worker, so the worker's code
 * runs on the page here. What counts as a difference is collectionDiff.test.ts.
 */

const APT = { turf: null, dirt: null, short: null, mile: null, medium: null, long: null, front: null, pace: null, late: null, end: null }
const uma = (id: number, name: string, game_id: number) => ({ id, name, game_id, portrait: null, image: null, skills: [], apt: {}, on_global: true })
const CATALOGUE = {
	umas: [uma(41, "Oguri Cap", 100601), uma(42, "Maruzensky", 100401)],
	support_cards: [{ id: 9, name: "Kitasan Black", game_id: 30028, on_global: true }, { id: 10, name: "Agnes Tachyon", game_id: 30034, on_global: true }],
	skills: [],
}

const idb = vi.hoisted(() => new Map<string, unknown>())
vi.mock("idb-keyval", () => ({
	get: vi.fn(async (key: string) => idb.get(key)),
	set: vi.fn(async (key: string, value: unknown) => void idb.set(key, value)),
	del: vi.fn(async (key: string) => void idb.delete(key)),
	update: vi.fn(async (key: string, change: (kept: unknown) => unknown) => void idb.set(key, change(idb.get(key)))),
}))
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }) }))
vi.mock("../services/AuthContext", async () => ({
	...(await vi.importActual<typeof import("../services/AuthContext")>("../services/AuthContext")),
	useAccount: () => ({ isLoggedIn: true, status: "ready", refresh: vi.fn(), account: { early_access: false, username: "runner" } }),
}))
vi.mock("../services/CalculatorContext", () => ({
	useCalculatorData: () => ({ userStatsData: null, teamTrialsRankData: [], calculationConstants: DEFAULT_CONSTANTS, championsMeetingData: [], leagueOfHeroesData: [], umaBannerData: [], supportBannerData: [] }),
}))
vi.mock("../hooks/usePvpCatalogue", () => ({
	usePvpCatalogue: () => ({ status: "ready", catalogue: CATALOGUE, umasById: new Map(CATALOGUE.umas.map((each) => [each.id, each])), cardsById: new Map(), skillsById: new Map() }),
}))

const { CollectionPage } = await import("../components/collection/CollectionPage")
const { UmadumpPanelSlot } = await import("../components/umadump/UmadumpPanelSlot")
const { UmadumpButton } = await import("../components/umadump/UmadumpButton")
const { closeUmadumpPanel } = await import("../services/umadumpWatch/panelStore")
const { UmadumpWatchProvider } = await import("../services/umadumpWatch/UmadumpWatchProvider")
const { watchSnapshot } = await import("../services/umadumpWatch/watchStore")

const WATCH_KEY = "uma-umadump-watch"
const VETERANS = "trained_chara_data.json"
const UMAS = "card_data.json"
const CARDS = "support_card_data.json"
const SAID = "These rows are from more than one game account."

const row = (trained_chara_id: number, extra: object = {}) => ({
	viewer_id: 1, trained_chara_id, card_id: 100601, speed: 1200, stamina: 800, power: 1000, guts: 400, wiz: 900, rank_score: 15000, rank: 12,
	memo: "", skill_array: [], create_time: `2026-10-01 12:00:${String(trained_chara_id).padStart(2, "0")}`, ...extra,
})
type Row = ReturnType<typeof row>
const umaRow = (card_id: number, rarity = 3) => ({ card_id, rarity, talent_level: 2 })
const cardRow = (support_card_id: number, limit_break_count = 1) => ({ viewer_id: 1, support_card_id, limit_break_count, stock: 0 })

/** `cardRow(30028)`, held. */
const HELD_CARD = { support_card: 9, limit_break: 1, spare_copies: 0, source: "import", obtained_at: null } as Roster["support_cards"][number]

/** The API's account: what the last import of each list left. */
let veterans: TrainedUma[] = []
let roster: Roster = { umas: [], support_cards: [] }
type Sent = { path: string; body: { items?: Array<{ import_key: number }>; umas?: unknown[]; support_cards?: unknown[]; replace_account?: unknown } }
let sent: Sent[] = []
let gets: string[] = []
/** The game account the API's veterans came from. */
let known = 1
/** What the next POST answers instead of saving. */
let refuse: Array<{ status: number; body: object }> = []

const served = (item: Record<string, unknown> & { import_key: number; game_data: Row }): TrainedUma =>
	({
		...item, id: item.import_key, label: "", source: "import", missing_from_import: false, memo: item.game_data.memo, is_locked: false, favorite_icon: null,
		rank_grade: item.game_data.rank, is_borrowed: false, running_style: null, has_game_data: true, created_at: "", updated_at: "",
		trained_at: `${item.game_data.create_time.replace(" ", "T")}Z`, game_data: undefined,
	}) as unknown as TrainedUma

function serve() {
	vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
		const path = new URL(url, "http://test").pathname
		const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
		if (init?.method !== "POST") {
			if (["/trained-umas", "/roster"].includes(path)) gets.push(path)
			if (path === "/pvp-catalogue") return json(CATALOGUE)
			if (path === "/trained-umas") return json(veterans)
			if (path.startsWith("/trained-umas/")) return json({ ...veterans.find((each) => path.endsWith(`/${each.id}`)), game_data: { viewer_id: known } })
			if (path === "/roster") return json(roster)
			if (path === "/team-trials/rules") return json(RULES)
			if (path === "/team-trials/matches") return json({ matches: [] })
			return json([])
		}
		const unzipped = new Response(init.body as ArrayBuffer).body?.pipeThrough(new DecompressionStream("gzip"))
		const body = (await new Response(unzipped).json()) as Sent["body"]
		sent.push({ path, body })
		const no = refuse.shift()
		if (no) return json(no.body, no.status)
		if (path === "/trained-umas/import") {
			veterans = (body.items as Array<Parameters<typeof served>[0]>).map(served)
			return json({ created: 0, updated: 0, removed: 0, kept: 0, veterans })
		}
		const own = (rows: unknown[]) => rows.map((each) => ({ ...(each as object), game_data: undefined, source: "import", obtained_at: null }))
		if (body.umas) roster = { ...roster, umas: own(body.umas) as unknown as Roster["umas"] }
		if (body.support_cards) roster = { ...roster, support_cards: own(body.support_cards) as unknown as Roster["support_cards"] }
		return json({ roster })
	}))
}

/** umadump's files as they are now, and how often each was opened. */
let files: File[] = []
let opened: Record<string, number> = {}
let minute = 0
/** umadump writes `name`: a list, or text as it is. */
function write(name: string, content: unknown) {
	const text = typeof content === "string" ? content : JSON.stringify(content)
	const file = new File([text], name, { lastModified: ++minute * 60_000 })
	file.text = async () => {
		opened[name] = (opened[name] ?? 0) + 1
		return text
	}
	files = files.filter((each) => each.name !== name)
	// The folder reads this same list.
	loose.splice(0, loose.length, ...files, file)
	files = [...loose]
}
let loose: File[] = []

const keep = (over: object = {}) => idb.set(WATCH_KEY, { owner: "runner", folder: fakeFolder(null, undefined, null, loose), readers: { collection: true }, ...over })
const auto = { options: { collection: { askFirst: false } } }
const marks = () => watchSnapshot().collection

function Where() {
	const { pathname, state } = useLocation()
	return <span data-testid="where">{pathname + (state ? " with state" : "")}</span>
}
function show(at = "/app/timeline") {
	return render(
		<TestQueryProvider>
			<MemoryRouter initialEntries={[at]}>
				<Where />
				<Routes>
					<Route path="/app/collection" element={<CollectionPage />} />
					<Route path="*" element={<UmadumpButton reader="collection" />} />
				</Routes>
				<UmadumpWatchProvider />
				<UmadumpPanelSlot />
			</MemoryRouter>
		</TestQueryProvider>
	)
}
const look = () => fireEvent(document, new Event("visibilitychange"))
/** Look until the check holds: the watch looks on its own only every ten seconds. */
const landed = (check: () => void) =>
	waitFor(() => {
		look()
		check()
	}, { timeout: 5000 })
/** The watch has settled these files as they are now: whatever it had to say or send, it has. */
const settled = (...names: string[]) =>
	landed(() => {
		const done = watchSnapshot().memory.get("collection")
		for (const name of names) {
			const id = `${name}:${files.find((each) => each.name === name)?.lastModified}`
			expect(done?.settled.has(id) || done?.turnedDown.has(id)).toBe(true)
		}
	})
const openPanel = async () => {
	fireEvent.click(await screen.findByRole("button", { name: /Umadump/ }))
	return within(await screen.findByRole("complementary", { name: "Umadump" }))
}
const keysSent = (at: number) => sent[at].body.items?.map((item) => item.import_key).sort()

let later = 0
beforeEach(() => {
	idb.clear()
	veterans = []
	roster = { umas: [], support_cards: [] }
	sent = []
	gets = []
	refuse = []
	known = 1
	files = []
	loose = []
	opened = {}
	later = 0
	const now = Date.now.bind(Date)
	vi.spyOn(Date, "now").mockImplementation(() => now() + later)
	serve()
	;(window as unknown as Record<string, unknown>).showDirectoryPicker = vi.fn()
})
afterEach(() => {
	closeUmadumpPanel()
	delete (window as unknown as Record<string, unknown>).showDirectoryPicker
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
	vi.clearAllMocks()
})

// The chunks a test would otherwise pay for inside its time limit.
beforeAll(() => Promise.all([import("../services/umadumpWatch/WatchRunner"), import("../components/umadump/UmadumpPanel")]).then(() => undefined))

/** What must never be taken for "the player has none of these". */
const BAD_FILES: Array<[string, unknown]> = [
	["empty", ""],
	["half written", JSON.stringify([row(1), row(2)]).slice(0, -9)],
	["an empty list", []],
	["only umas the site doesn't know", [row(1, { card_id: 5 })]],
	["another file's rows", [cardRow(30028)]],
]

describe("Ask first on", () => {
	it("says once what changed and saves nothing, however often the files are rewritten, and after a reload", async () => {
		write(VETERANS, [row(1), row(2)])
		write(UMAS, [umaRow(100601)])
		keep()
		const page = show()
		await landed(() => expect(toast).toHaveBeenCalledTimes(1))
		expect(vi.mocked(toast).mock.calls[0][0]).toBe("Collection changed: 2 new veterans, 1 new uma")
		await settled(VETERANS, UMAS)
		write(VETERANS, [row(2), row(1)])
		await settled(VETERANS)
		page.unmount()
		show()
		const panel = await openPanel()
		await landed(() => expect(panel.getByText("2 new veterans, 1 new uma")).toBeInTheDocument())
		expect(toast).toHaveBeenCalledTimes(1)
		expect(sent).toEqual([])
	})

	it("is one line that follows the files, told again when they say something new", async () => {
		write(VETERANS, [row(1)])
		keep()
		show()
		await landed(() => expect(toast).toHaveBeenCalledTimes(1))
		write(VETERANS, [row(1), row(2)])
		await landed(() => expect(toast).toHaveBeenCalledTimes(2))
		expect(toast).toHaveBeenLastCalledWith("Collection changed: 2 new veterans", expect.objectContaining({ id: "umadump-collection" }))
		expect((await openPanel()).getAllByRole("link", { name: "Review" })).toHaveLength(1)
	})

	it("says nothing when nothing differs, and opens no file whose time hasn't moved", async () => {
		veterans = [served({ ...row(1), import_key: 1, uma: 41, apt: APT, skills: [], wit: 900, game_data: row(1) } as never)]
		write(VETERANS, [row(1)])
		keep()
		show()
		await settled(VETERANS)
		write(UMAS, [umaRow(100601)])
		await landed(() => expect(toast).toHaveBeenCalledTimes(1))
		expect(toast).toHaveBeenLastCalledWith("Collection changed: 1 new uma", expect.anything())
		expect(opened).toEqual({ [VETERANS]: 1, [UMAS]: 1 })
		// Known contents, rewritten: the API is asked nothing.
		const asked = gets.length
		write(VETERANS, [row(1)])
		await settled(VETERANS)
		expect(gets).toHaveLength(asked)
	})

	it.each(BAD_FILES)("has nothing to say about a veteran file that is %s", async (_what, content) => {
		veterans = [served({ ...row(1), import_key: 1, uma: 41, apt: APT, skills: [], wit: 900, game_data: row(1) } as never)]
		write(VETERANS, content)
		write(CARDS, [cardRow(30028)])
		keep()
		show()
		await landed(() => expect(toast).toHaveBeenCalledTimes(1))
		await settled(CARDS)
		expect(toast).toHaveBeenCalledWith("Collection changed: 1 new card", expect.anything())
		expect((await openPanel()).getByText("1 new card")).toBeInTheDocument()
	})

	it("Review opens the preview filled from the folder; Save clears the line and remembers who was left out", async () => {
		write(VETERANS, [row(1), row(2), row(3)])
		write(CARDS, [cardRow(30028)])
		keep()
		show()
		const panel = await openPanel()
		await landed(() => expect(panel.getByText("3 new veterans, 1 new card")).toBeInTheDocument())
		fireEvent.click(panel.getByRole("link", { name: "Review" }))
		const preview = within(await screen.findByRole("region", { name: "Import from the game" }))
		const ticks = await preview.findAllByRole("checkbox")
		expect(ticks.map((tick) => (tick as HTMLInputElement).checked)).toEqual([true, true, true])
		expect(preview.getByText(/1 support card you own, 0 at MLB/)).toBeInTheDocument()
		// A reload or Back doesn't open it again.
		await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/app\/collection$/))
		expect(sent).toEqual([])
		// Newest first: she is number 3.
		fireEvent.click(ticks[0])
		fireEvent.click(preview.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(sent.map((each) => each.path)).toEqual(["/trained-umas/import", "/roster/import"]))
		expect(keysSent(0)).toEqual([1, 2])
		await waitFor(() => expect(marks().unticked).toEqual([3]))
		fireEvent.click(await screen.findByRole("button", { name: /Umadump/ }))
		await waitFor(() => expect(within(screen.getByRole("complementary", { name: "Umadump" })).queryByRole("link", { name: "Review" })).toBeNull(), { timeout: 5000 })
		// She is still in the file, and no news.
		vi.mocked(toast).mockClear()
		write(VETERANS, [row(1), row(2), row(3), row(4)])
		await landed(() => expect(toast).toHaveBeenCalledWith("Collection changed: 1 new veteran", expect.anything()))
		const action = (vi.mocked(toast).mock.calls[0][1] as unknown as { action: { onClick: () => void } }).action
		action.onClick()
		await waitFor(() => {
			const again = within(screen.getByRole("region", { name: "Import from the game" })).getAllByRole("checkbox")
			expect(again.map((tick) => (tick as HTMLInputElement).checked)).toEqual([true, false, true, true])
		})
	})

	it("lets go of the line when the account's lists catch up another way", async () => {
		write(UMAS, [umaRow(100601)])
		write(CARDS, [cardRow(30028)])
		roster = { umas: [], support_cards: [HELD_CARD] }
		keep()
		show()
		const panel = await openPanel()
		await landed(() => expect(panel.getByText("1 new uma")).toBeInTheDocument())
		// Another device saved it, and another tab says so.
		roster = { umas: [{ uma: 41, stars: 3, talent_level: 2, source: "import", obtained_at: null }], support_cards: [HELD_CARD] }
		const other = new BroadcastChannel(WATCH_KEY)
		other.postMessage({ kind: "saved", keys: [["roster"]] })
		await landed(() => expect(panel.queryByText("1 new uma")).toBeNull())
		other.close()
		expect(toast.dismiss).toHaveBeenCalledWith("umadump-collection")
	})
})

describe("Ask first off", () => {
	it("saves without asking, whatever it removes, and says so once", async () => {
		veterans = [7, 8, 9].map((key) => served({ ...row(key), import_key: key, uma: 41, apt: APT, skills: [], wit: 900, game_data: row(key) } as never))
		write(VETERANS, [row(1)])
		write(UMAS, [umaRow(100601)])
		write(CARDS, [cardRow(30028)])
		keep(auto)
		show()
		await landed(() => expect(sent).toHaveLength(2))
		expect(sent.map((each) => each.path)).toEqual(["/trained-umas/import", "/roster/import"])
		expect(keysSent(0)).toEqual([1])
		expect(sent.every((each) => !("replace_account" in each.body))).toBe(true)
		await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1))
		expect(toast.success).toHaveBeenCalledWith("Collection saved: 1 new veteran, 3 gone, 1 new uma, 1 new card.", expect.anything())
		await settled(VETERANS, UMAS, CARDS)
		expect(toast).not.toHaveBeenCalled()
		const panel = await openPanel()
		expect(panel.getByText(/^Last saved: 1 new veteran, 3 gone, 1 new uma, 1 new card,/)).toBeInTheDocument()
	})

	it("refreshes the lists on screen once, after all of it is saved", async () => {
		keep(auto)
		show("/app/collection")
		await waitFor(() => expect(gets).toEqual(expect.arrayContaining(["/trained-umas", "/roster"])))
		write(VETERANS, [row(1), row(2)])
		write(UMAS, [umaRow(100601)])
		write(CARDS, [cardRow(30028)])
		await landed(() => expect(toast.success).toHaveBeenCalledTimes(1))
		await settled(VETERANS, UMAS, CARDS)
		await waitFor(() => expect(screen.getByRole("tab", { name: /^Veterans/ })).toHaveTextContent(/you trained2Newest/))
		await waitFor(() => expect(screen.getByRole("tab", { name: /^Umas/ })).toHaveTextContent(/unlocked1/))
		const asked = vi.mocked(fetch).mock.calls.map(([url, init]) => `${init?.method ?? "GET"} ${new URL(String(url), "http://test").pathname}`)
		const after = asked.slice(asked.lastIndexOf("POST /roster/import") + 1).filter((each) => /trained-umas$|roster$/.test(each))
		expect(after.sort()).toEqual(["GET /roster", "GET /trained-umas"])
	})

	it("saves at most once in five minutes, then with the newest contents, and never the same ones again", async () => {
		write(VETERANS, [row(1)])
		keep(auto)
		show()
		await landed(() => expect(sent).toHaveLength(1))
		await settled(VETERANS)
		write(VETERANS, [row(1), row(2)])
		const held = () => (watchSnapshot().memory.get("collection")?.retryAt ?? 0) - Date.now()
		await landed(() => expect(held()).toBeGreaterThan(4 * 60_000))
		write(VETERANS, [row(1), row(2), row(3)])
		look()
		expect(sent).toHaveLength(1)
		later = 5 * 60_000 + 1000
		await landed(() => expect(sent).toHaveLength(2))
		expect(keysSent(1)).toEqual([1, 2, 3])
		later *= 2
		write(VETERANS, [row(3), row(2), row(1)])
		await settled(VETERANS)
		expect(sent).toHaveLength(2)
	})

	it("counts a save another tab, or an earlier visit, sent", async () => {
		write(VETERANS, [row(1)])
		keep({ ...auto, collection: { unticked: [], told: {}, saved: {}, sentAt: Date.now() - 60_000 } })
		show()
		await landed(() => expect(watchSnapshot().memory.get("collection")?.retryAt).toBeGreaterThan(Date.now() + 3 * 60_000))
		expect(sent).toEqual([])
		later = 4 * 60_000 + 1000
		await landed(() => expect(sent).toHaveLength(1))
	})

	it.each(BAD_FILES)("never saves a veteran file that is %s, and saves the ones beside it", async (_what, content) => {
		veterans = [served({ ...row(1), import_key: 1, uma: 41, apt: APT, skills: [], wit: 900, game_data: row(1) } as never)]
		write(VETERANS, content)
		write(CARDS, [cardRow(30028)])
		keep(auto)
		show()
		await landed(() => expect(sent).toHaveLength(1))
		await settled(CARDS)
		expect(sent.map((each) => each.path)).toEqual(["/roster/import"])
		expect(sent[0].body.umas).toBeUndefined()
		expect(veterans).toHaveLength(1)
	})

	it("sends the cards along with the umas: only they say whose they are", async () => {
		write(UMAS, [umaRow(100601)])
		write(CARDS, [cardRow(30028)])
		keep(auto)
		show()
		await landed(() => expect(sent).toHaveLength(1))
		await settled(UMAS, CARDS)
		later = 6 * 60_000
		write(UMAS, [umaRow(100601, 4)])
		await landed(() => expect(sent).toHaveLength(2))
		expect(sent[1].body.umas).toHaveLength(1)
		expect(sent[1].body.support_cards).toHaveLength(1)
		expect(toast.success).toHaveBeenLastCalledWith("Collection saved: 1 uma updated.", expect.anything())
	})

	it("stops at an import the API refuses: its sentence, no roster, and no second try with the same contents", async () => {
		refuse = [{ status: 400, body: { error: SAID } }]
		write(VETERANS, [row(1)])
		write(UMAS, [umaRow(100601)])
		keep(auto)
		show()
		const panel = await openPanel()
		await landed(() => expect(panel.getByText(SAID)).toBeInTheDocument())
		await settled(VETERANS, UMAS)
		later = 6 * 60_000
		write(VETERANS, [row(1)])
		write(UMAS, [umaRow(100601), umaRow(100401)])
		await settled(VETERANS, UMAS)
		expect(sent.map((each) => each.path)).toEqual(["/trained-umas/import"])
		expect(panel.getByText(SAID)).toBeInTheDocument()
		expect(toast.error).toHaveBeenCalledTimes(1)
		later = 12 * 60_000
		write(VETERANS, [row(2)])
		await landed(() => expect(sent).toHaveLength(3))
		await waitFor(() => expect(panel.queryByText(SAID)).toBeNull())
	})

	it("leaves out a veteran unticked in the last review", async () => {
		write(VETERANS, [row(1), row(2)])
		keep({ ...auto, collection: { unticked: [2], told: {}, saved: {}, sentAt: 0 } })
		show()
		await landed(() => expect(sent).toHaveLength(1))
		expect(keysSent(0)).toEqual([1])
	})

	it("doesn't bring back a veteran unticked in an import by hand", async () => {
		write(VETERANS, [row(1), row(2)])
		keep({ ...auto, collection: { unticked: [7], told: {}, saved: {}, sentAt: 0 } })
		show("/app/collection")
		await landed(() => expect(sent).toHaveLength(1))
		expect(keysSent(0)).toEqual([1, 2])
		fireEvent.click(await screen.findByRole("button", { name: /Import from the game/ }))
		const region = await screen.findByRole("region", { name: "Import from the game" })
		fireEvent.change(region.querySelector("input[type=file]") as HTMLInputElement, { target: { files: [files[0]] } })
		// Newest first: she is number 2.
		fireEvent.click((await within(region).findAllByRole("checkbox"))[0])
		fireEvent.click(within(region).getByRole("button", { name: "Save" }))
		await waitFor(() => expect(marks().unticked).toEqual([7, 2]))
		expect(keysSent(1)).toEqual([1])
		later = 6 * 60_000
		write(VETERANS, [row(1), row(2), row(3)])
		await landed(() => expect(sent).toHaveLength(3))
		expect(keysSent(2)).toEqual([1, 3])
	})

	it("leaves an uma set by hand since the last save alone while the file says the same", async () => {
		write(UMAS, [umaRow(100601)])
		write(CARDS, [cardRow(30028)])
		keep(auto)
		const page = show()
		await landed(() => expect(sent).toHaveLength(1))
		await settled(UMAS)
		roster = { ...roster, umas: [{ ...roster.umas[0], stars: 5, source: "manual" }] }
		later = 6 * 60_000
		page.unmount()
		show()
		await settled(UMAS)
		expect(sent).toHaveLength(1)
	})
})

describe("the panel", () => {
	it("turning Ask first off saves what was waiting", async () => {
		write(VETERANS, [row(1)])
		keep()
		show()
		const panel = await openPanel()
		await landed(() => expect(panel.getByText("1 new veteran")).toBeInTheDocument())
		fireEvent.click(panel.getByRole("checkbox", { name: "Ask first" }))
		await waitFor(() => expect(sent).toHaveLength(1), { timeout: 5000 })
		await waitFor(() => expect(panel.queryByRole("link", { name: "Review" })).toBeNull())
	})

	it("leaves Collection off for someone already watching, and shows Ask first only while it is on", async () => {
		write(VETERANS, [row(1)])
		keep({ readers: { cmRuns: true } })
		show()
		const panel = await openPanel()
		expect(panel.getByRole("checkbox", { name: "Collection" })).not.toBeChecked()
		expect(panel.queryByRole("checkbox", { name: "Ask first" })).toBeNull()
		fireEvent.click(panel.getByRole("checkbox", { name: "Collection" }))
		expect(panel.getByRole("checkbox", { name: "Ask first" })).toBeChecked()
		await landed(() => expect(toast).toHaveBeenCalledTimes(1))
		expect(sent).toEqual([])
	})

	it("starts a new watch with Collection on, asking or not as chosen first", async () => {
		write(VETERANS, [row(1)])
		;(window as unknown as Record<string, unknown>).showDirectoryPicker = vi.fn(async () => fakeFolder(null, undefined, null, loose))
		show()
		const panel = await openPanel()
		expect(panel.getByRole("checkbox", { name: "Collection" })).toBeChecked()
		fireEvent.click(panel.getByRole("checkbox", { name: "Ask first" }))
		fireEvent.click(panel.getByRole("button", { name: "Choose your umadump folder" }))
		await landed(() => expect(sent).toHaveLength(1))
		expect((idb.get(WATCH_KEY) as { options: unknown }).options).toEqual({ collection: { askFirst: false } })
	})
})
