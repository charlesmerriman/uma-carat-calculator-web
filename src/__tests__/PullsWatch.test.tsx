import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { toast } from "sonner"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { PvpCatalogueIndex } from "../hooks/usePvpCatalogue"
import type { SentDraw } from "../utils/gameImport/umadumpGacha"
import { RULES } from "./fixtures/teamTrialsFixture"
import { fakeFolder } from "./fixtures/umadumpFolder"

/**
 * Pulls on the umadump watch (services/umadumpWatch/PullsReader.tsx): whose
 * folder it reads, and when it sends. Every pull and account here is made up.
 * How a file is read is umadumpGacha.test.ts.
 */

const CATALOGUE = { umas: [{ id: 41, name: "Oguri Cap", game_id: 100601, rarity: 3, on_global: true }], support_cards: [], skills: [] }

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

const { ImportPanel } = await import("../components/collection/ImportPanel")
const { UmadumpPanelSlot } = await import("../components/umadump/UmadumpPanelSlot")
const { UmadumpButton } = await import("../components/umadump/UmadumpButton")
const { closeUmadumpPanel } = await import("../services/umadumpWatch/panelStore")
const { UmadumpWatchProvider } = await import("../services/umadumpWatch/UmadumpWatchProvider")
const { markPulls, watchSnapshot } = await import("../services/umadumpWatch/watchStore")

const WATCH_KEY = "uma-umadump-watch"
// Nine digits: a check that a name is never sent met "111" inside a timestamp (CI, 2026-12-27).
const MINE = "918273645"
const OTHER = "222"

type Sent = { banners: Array<{ gacha: number; use_file: boolean; draws: SentDraw[] }> }
let sent: Sent[] = []
let refuse: number | null = null
let news = 1
/** The game account the API's one imported veteran is from; null: there is none. */
let known: number | null = Number(MINE)
let records: Array<{ gacha: number; source: string }> = []
let histories: Record<string, File[]> = {}
let opened = 0
let minute = 0
/** Whether the next import of veterans is another account's until it says "overwrite". */
let another = false

/** umadump writes an account's history: one ★3 pull at each of these seconds. */
function write(account: string, seconds: number[], cut = 0) {
	const text = JSON.stringify({
		gacha_exec_history_array: [...seconds].reverse().map((second) => ({
			exec_history_id: 0, gacha_id: 30100, gacha_card_type: 1, draw_type: 1, draw_num: 1, cost_id: 0, cost_count: 150, create_time: `2026-12-10 10:00:${String(second).padStart(2, "0")}`,
		})),
		gacha_reward_history_array: seconds.slice(cut).map(() => ({ exec_history_id: 0, disp_order: 1, card_id: 100601, card_type: 1, new_flag: 0, piece_num: 0 })),
	})
	const file = new File([text], "gacha_history.json", { lastModified: ++minute * 60_000 })
	file.text = async () => {
		opened += 1
		return text
	}
	histories[account] = [file]
}

function serve() {
	vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
		const path = new URL(url, "http://test").pathname
		const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
		if (path === "/pull-records/import") {
			sent.push(JSON.parse(String(init?.body)) as Sent)
			if (refuse) return json({ error: "No." }, refuse)
			records = [...records.filter(({ gacha }) => gacha !== 30100), { gacha: 30100, source: "file" }]
			return json({ banners: [{ gacha: 30100, new: news, typed: false }], unknown: [], records: [] })
		}
		if (path === "/trained-umas/import") {
			if (another) {
				another = false
				return json({ error: "Another account.", code: "different_account" }, 409)
			}
			return json({ created: 1, updated: 0, removed: 0, kept: 0, veterans: [] })
		}
		if (path === "/roster/import") return json({ roster: { umas: [], support_cards: [] } })
		if (path === "/pvp-catalogue") return json(CATALOGUE)
		if (path === "/game-gachas") return json({ gachas: [{ id: 30100, kind: "rate_up", card_type: "uma", title: "Scout", starts_at: null, ends_at: null, featured: [], banner_uma: null, banner_support: null }] })
		if (path === "/pull-records") return json({ records })
		if (path === "/trained-umas") return json(known === null ? [] : [{ id: 1, import_key: 1, source: "import", has_game_data: true }])
		if (path.startsWith("/trained-umas/")) return json({ id: 1, game_data: { viewer_id: known } })
		if (path === "/team-trials/rules") return json(RULES)
		return json([])
	}))
}

const keep = (over: object = {}) => idb.set(WATCH_KEY, { owner: "runner", folder: fakeFolder(null, undefined, null, [], histories), readers: { pulls: true }, ...over })
const show = () =>
	render(
		<TestQueryProvider>
			<MemoryRouter>
				<UmadumpButton reader="pulls" />
				<UmadumpWatchProvider />
				<UmadumpPanelSlot />
			</MemoryRouter>
		</TestQueryProvider>
	)
const look = () => fireEvent(document, new Event("visibilitychange"))
const landed = (check: () => void) =>
	waitFor(() => {
		look()
		check()
	}, { timeout: 5000 })
const settled = (account = MINE) =>
	landed(() => {
		const done = watchSnapshot().memory.get("pulls")
		const id = `gacha_history.json:${histories[account][0].lastModified}`
		expect(done?.settled.has(id) || done?.turnedDown.has(id)).toBe(true)
	})
const openPanel = async () => {
	fireEvent.click(await screen.findByRole("button", { name: /Umadump/ }))
	return within(await screen.findByRole("complementary", { name: "Umadump" }))
}
const seconds = (at: number) => sent[at].banners[0].draws.map(([time]) => time % 60)

let later = 0
beforeEach(() => {
	idb.clear()
	sent = []
	refuse = null
	news = 1
	known = Number(MINE)
	records = []
	histories = {}
	opened = 0
	another = false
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
beforeAll(() => Promise.all([import("../services/umadumpWatch/WatchRunner"), import("../components/umadump/UmadumpPanel")]).then(() => undefined))

describe("saving", () => {
	it("sends the draws once, says so, and sends nothing for the same contents written again or after a reload", async () => {
		write(MINE, [1, 2])
		keep()
		const page = show()
		await landed(() => expect(sent).toHaveLength(1))
		expect(seconds(0)).toEqual([1, 2])
		expect(sent[0].banners[0].use_file).toBe(false)
		expect(JSON.stringify(sent)).not.toContain(MINE)
		await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Pulls saved: 1 banner."))
		expect((await openPanel()).getByText(/Last saved: 1 banner,/)).toBeInTheDocument()
		await settled()
		later = 10 * 60_000
		write(MINE, [1, 2])
		await settled()
		page.unmount()
		show()
		await settled()
		expect(sent).toHaveLength(1)
		expect(opened).toBe(3)
		expect(JSON.stringify(idb.get(WATCH_KEY), (key, value: unknown) => (key === "folder" ? null : value))).not.toContain(MINE)
	})

	it("waits five minutes between two saves, then sends what the file holds by then", async () => {
		write(MINE, [1])
		keep()
		show()
		await landed(() => expect(sent).toHaveLength(1))
		await settled()
		write(MINE, [1, 2])
		await landed(() => expect(watchSnapshot().memory.get("pulls")?.retryAt).toBeGreaterThan(Date.now()))
		write(MINE, [1, 2, 3])
		look()
		expect(sent).toHaveLength(1)
		later = 5 * 60_000 + 1
		await landed(() => expect(sent).toHaveLength(2))
		expect(seconds(1)).toEqual([1, 2, 3])
	})

	it("says nothing when the account had them all", async () => {
		news = 0
		write(MINE, [1])
		keep()
		show()
		await landed(() => expect(sent).toHaveLength(1))
		await settled()
		expect(toast.success).not.toHaveBeenCalled()
	})

	it("sends nothing of a file that doesn't line up, until it is written whole", async () => {
		write(MINE, [1, 2], 1)
		keep()
		show()
		await settled()
		expect(sent).toEqual([])
		write(MINE, [1, 2])
		await landed(() => expect(sent).toHaveLength(1))
	})

	it("shows the API's own no, and doesn't ask it again", async () => {
		refuse = 400
		write(MINE, [1])
		keep()
		show()
		await landed(() => expect(toast.error).toHaveBeenCalledWith("No."))
		await settled()
		expect((await openPanel()).getByText("No.")).toBeInTheDocument()
		expect(sent).toHaveLength(1)
	})
})

describe("whose pulls", () => {
	it("reads the known account's folder and no other", async () => {
		write(OTHER, [9])
		write(MINE, [1])
		keep()
		show()
		await landed(() => expect(sent).toHaveLength(1))
		expect(seconds(0)).toEqual([1])
	})

	it("says the known account's isn't there when only another's is", async () => {
		write(OTHER, [9])
		keep()
		show()
		const panel = await openPanel()
		await landed(() => expect(panel.getByText("Not in this folder")).toBeInTheDocument())
		expect(opened).toBe(0)
	})

	it("with no known account takes the only folder, and neither of two", async () => {
		known = null
		write(OTHER, [9])
		keep()
		const page = show()
		await landed(() => expect(sent).toHaveLength(1))
		page.unmount()
		write(MINE, [1])
		later = 10 * 60_000
		show()
		const panel = await openPanel()
		await landed(() => expect(panel.getByText("Not in this folder")).toBeInTheDocument())
		expect(sent).toHaveLength(1)
	})

	it("after an overwrite, saves nothing onto the account before's pulls until they are gone", async () => {
		records = [{ gacha: 30100, source: "file" }]
		write(MINE, [1])
		keep({ pulls: { saved: null, sentAt: 0, replaced: true } })
		show()
		const panel = await openPanel()
		await landed(() => expect(panel.getByText(/^The pulls here are your other account's\./)).toBeInTheDocument())
		expect(sent).toEqual([])
		records = [{ gacha: 30100, source: "hand" }]
		later = 5 * 60_000 + 1
		await landed(() => expect(sent).toHaveLength(1))
		await waitFor(() => expect(watchSnapshot().pulls.replaced).toBe(false))
		await waitFor(() => expect(panel.queryByText(/^The pulls here/)).toBeNull())
	})
})

describe("a history picked by hand after an overwrite", () => {
	const index = { status: "ready", catalogue: CATALOGUE, umasById: new Map(), cardsById: new Map(), skillsById: new Map() } as unknown as PvpCatalogueIndex
	const done = vi.fn()
	/** The import panel beside the watch, with these files picked. */
	async function pick(files: File[]) {
		render(
			<TestQueryProvider>
				<MemoryRouter>
					<ImportPanel index={index} onDone={done} />
					<UmadumpWatchProvider />
				</MemoryRouter>
			</TestQueryProvider>
		)
		await waitFor(() => expect(watchSnapshot().folder).not.toBeNull())
		fireEvent.change(screen.getByLabelText(/Choose the files/), { target: { files } })
		await screen.findByRole("region", { name: "Pulls in the files" })
		fireEvent.click(screen.getByRole("button", { name: "Save" }))
	}
	const replaced = { pulls: { saved: null, sentAt: 0, replaced: true } }

	it("is this account's when there were none from a file: the watch adds to it", async () => {
		// The watch itself has nothing to read yet.
		keep(replaced)
		write(OTHER, [1])
		await pick(histories[OTHER])
		await waitFor(() => expect(done).toHaveBeenCalled())
		expect(watchSnapshot().pulls.replaced).toBe(false)
		write(MINE, [1, 2])
		await landed(() => expect(sent).toHaveLength(2))
	})

	it("isn't added to the account before's", async () => {
		records = [{ gacha: 30100, source: "file" }]
		keep(replaced)
		write(OTHER, [1])
		await pick(histories[OTHER])
		expect(await screen.findByRole("alert")).toHaveTextContent("Start over on the Pulls tab first.")
		expect(sent).toEqual([])
		expect(done).not.toHaveBeenCalled()
	})

	it("in the overwrite's own Save, leaves the watch free to go on", async () => {
		HTMLDialogElement.prototype.showModal = function () { this.open = true }
		HTMLDialogElement.prototype.close = function () { this.open = false }
		another = true
		keep()
		write(OTHER, [1])
		const json = (name: string, row: object) => new File([JSON.stringify([row])], name)
		await pick([
			json("trained_chara_data.json", { viewer_id: Number(MINE), trained_chara_id: 12, card_id: 100601, speed: 1200, stamina: 800, power: 1000, guts: 400, wiz: 900, skill_array: [] }),
			json("card_data.json", { card_id: 100601, rarity: 4, talent_level: 5 }),
			json("support_card_data.json", { viewer_id: Number(MINE), support_card_id: 30028, limit_break_count: 4, stock: 1 }),
			...histories[OTHER],
		])
		fireEvent.click(within(await screen.findByRole("dialog", { name: "Overwrite everything with this account?" })).getByRole("button", { name: "Overwrite" }))
		fireEvent.click(within(await screen.findByRole("dialog", { name: "Are you sure?" })).getByRole("button", { name: "Yes, overwrite" }))
		await waitFor(() => expect(done).toHaveBeenCalled())
		expect(sent).toHaveLength(1)
		expect(watchSnapshot().pulls.replaced).toBe(false)
	})
})

describe("the switch", () => {
	it("is off for someone who was already watching for another feature", async () => {
		write(MINE, [1])
		keep({ readers: { cmRuns: true } })
		show()
		const panel = await openPanel()
		await waitFor(() => expect(panel.getByRole("checkbox", { name: "Pulls" })).not.toBeChecked())
		look()
		expect(opened).toBe(0)
		// Turned on, it reads what is there.
		fireEvent.click(panel.getByRole("checkbox", { name: "Pulls" }))
		await landed(() => expect(sent).toHaveLength(1))
	})

	it("turned on again sends the same contents again", async () => {
		write(MINE, [1])
		keep()
		show()
		await landed(() => expect(sent).toHaveLength(1))
		await settled()
		const panel = await openPanel()
		fireEvent.click(panel.getByRole("checkbox", { name: "Pulls" }))
		later = 10 * 60_000
		fireEvent.click(panel.getByRole("checkbox", { name: "Pulls" }))
		await landed(() => expect(sent).toHaveLength(2))
	})
})

it("keeps no mark for a watch that isn't there", () => {
	markPulls((marks) => ({ ...marks, replaced: true }))
	expect(idb.get(WATCH_KEY)).toBeUndefined()
})
