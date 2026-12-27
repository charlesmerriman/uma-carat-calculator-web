import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { toast } from "sonner"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { ChampionsMeeting } from "../types"
import type { StoredMatch, TrialsMatchPost } from "../types/teamTrials"
import type { TrainedUma } from "../types/trainedUma"
import type { ExportKind } from "../utils/gameImport/umadumpRoster"
import { accountKey } from "../utils/gameImport/gameAccount"
import replayFixture from "./fixtures/umadumpReplay.json"
import matchFixture from "./fixtures/teamTrialsMatch.json"
import { BLANK, RULES, makeUma, makeVeteran } from "./fixtures/teamTrialsFixture"
import { fakeFolder } from "./fixtures/umadumpFolder"

/**
 * A second game account in the watched folder (services/umadumpWatch/
 * accountCheck.ts, overwriteCollection.ts, components/umadump/AccountQuestion.tsx),
 * with all three readers on, against a made-up API that refuses another
 * account's import as the real one does (backend game_account.py).
 *
 * Account ANN is the Collection's: the fifteen runners of the match fixture.
 * BOB is the other one: made-up rows, two of them with numbers Ann has too.
 */

const ANN = 1
const BOB = 777000111

const OWN = matchFixture.race_start_params_array.flatMap((start) => start.race_horse_data_array.filter((horse) => horse.team_id === 1)) as Array<{ card_id: number; trained_chara_id: number }>
const REPLAY_OWN = replayFixture.playerTeamMemberArray.map((member) => member.responseHorseData)
/** The replay's cards first: her CM three are Ann's too. */
const OUTFITS = [...new Set([...OWN.map((horse) => horse.card_id), ...REPLAY_OWN.map((horse) => horse.card_id), 100601])]
const CATALOGUE = {
	umas: OUTFITS.map((game_id, at) => makeUma(at + 1, { name: `Uma ${game_id}`, game_id })),
	support_cards: [{ id: 9, name: "Kitasan Black", game_id: 30028 }, { id: 10, name: "Agnes Tachyon", game_id: 30034 }],
	skills: [],
}

const HOUR = 3_600_000
const iso = (at: number) => new Date(at).toISOString().slice(0, 19) + "Z"
const NOW = Date.now()
const CM = { id: 10, name: "Cup", event_type: "champions_meeting", cm_number: 10, start_date: iso(NOW - 26 * HOUR), end_date: iso(NOW + 5 * 24 * HOUR) } as unknown as ChampionsMeeting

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
	useAccount: () => ({ isLoggedIn: true, status: "ready", refresh: vi.fn(), account: { early_access: true, username: "runner" } }),
}))
vi.mock("../services/CalculatorContext", () => ({
	useCalculatorData: () => ({
		userStatsData: { team_trials_rank: 7 },
		teamTrialsRankData: [{ id: 7, name: "Class 6", income_amount: 0 }],
		calculationConstants: DEFAULT_CONSTANTS,
		championsMeetingData: MEETINGS,
	}),
}))
const MEETINGS = [CM]

const { UmadumpPanelSlot } = await import("../components/umadump/UmadumpPanelSlot")
const { UmadumpButton } = await import("../components/umadump/UmadumpButton")
const { closeUmadumpPanel } = await import("../services/umadumpWatch/panelStore")
const { UmadumpWatchProvider } = await import("../services/umadumpWatch/UmadumpWatchProvider")
const { UMAS_WAIT_MS } = await import("../services/umadumpWatch/CollectionReader")
const { watchSnapshot } = await import("../services/umadumpWatch/watchStore")

const WATCH_KEY = "uma-umadump-watch"
const FILES = { veterans: "trained_chara_data.json", umas: "card_data.json", cards: "support_card_data.json" }

// --- The game's files -------------------------------------------------------

const veteranRow = (viewer_id: number, trained_chara_id: number, card_id: number, extra: object = {}) => ({
	viewer_id, trained_chara_id, card_id, speed: 1200, stamina: 1000, power: 1000, guts: 600, wiz: 900, rank_score: 18000, rank: 19, memo: "", skill_array: [],
	create_time: "2026-10-01 12:00:00", ...extra,
})
type Row = ReturnType<typeof veteranRow>
const umaRow = (card_id: number) => ({ card_id, rarity: 3, talent_level: 2 })
const cardRow = (viewer_id: number, support_card_id: number) => ({ viewer_id, support_card_id, limit_break_count: 1, stock: 0 })

const ANN_ROWS = OWN.map((horse) => veteranRow(ANN, horse.trained_chara_id, horse.card_id))
const ANN_OUTFITS = [...new Set(OWN.map((horse) => horse.card_id))]
const annFiles = { veterans: ANN_ROWS, umas: ANN_OUTFITS.map(umaRow), cards: [cardRow(ANN, 30028)] }
/** Bob trained two umas, one with Ann's first veteran's number in another outfit. */
const BOB_ROWS = [veteranRow(BOB, OWN[0].trained_chara_id, 100601), veteranRow(BOB, 9001, 106801)]
const bobFiles = { veterans: BOB_ROWS, umas: [umaRow(100601), umaRow(106801)], cards: [cardRow(BOB, 30034), cardRow(BOB, 30028)] }

let loose: File[] = []
let champions: File[] = []
let trials: File[] = []
let minute = 0
/** umadump writes one of the three: long ago unless `at` says when. */
function write(name: string, content: unknown, at = ++minute * 60_000) {
	const file = new File([typeof content === "string" ? content : JSON.stringify(content)], name, { lastModified: at })
	loose.splice(0, loose.length, ...loose.filter((each) => each.name !== name), file)
}
function play(files: typeof annFiles) {
	write(FILES.umas, files.umas)
	write(FILES.cards, files.cards)
	write(FILES.veterans, files.veterans)
}
/** A match of the fixture's with `viewer` as its own side. */
const match = (name: string, viewer: number) => {
	const own = <Runner extends { team_id: number; viewer_id?: number }>(runner: Runner) => (runner.team_id === 1 ? { ...runner, viewer_id: viewer } : runner)
	const json = {
		...matchFixture,
		race_start_params_array: matchFixture.race_start_params_array.map((start) => ({ ...start, race_horse_data_array: start.race_horse_data_array.map(own) })),
		race_result_array: matchFixture.race_result_array.map((result) => ({ ...result, chara_result_array: result.chara_result_array.map(own) })),
	}
	return new File([JSON.stringify(json)], name, { lastModified: 1 })
}
const race = (name: string, viewer: number, at: number) => {
	const playerTeamMemberArray = replayFixture.playerTeamMemberArray.map((member) => ({ ...member, responseHorseData: { ...member.responseHorseData, viewer_id: viewer } }))
	return new File([JSON.stringify({ ...replayFixture, playerTeamMemberArray })], name, { lastModified: at })
}

// --- The API ----------------------------------------------------------------

interface Import {
	path: string
	replace: boolean
	rows: number
}
interface Veteran extends TrainedUma {
	viewer: number | null
}
let veterans: Veteran[] = []
let cards: Array<{ support_card: number; viewer: number }> = []
let umas: number[] = []
let imports: Import[] = []
let posts: TrialsMatchPost[][] = []
let stored: StoredMatch[] = []
let puts: string[] = []
let gets: string[] = []
/** What the next import of a route answers instead of saving. */
let fail: Record<string, number[]> = {}

const held = (row: Row, viewer: number | null = row.viewer_id): Veteran => ({
	...makeVeteran(row.trained_chara_id, OUTFITS.indexOf(row.card_id) + 1, { import_key: row.trained_chara_id, trained_at: "2026-10-01T12:00:00Z", apt: BLANK, is_locked: false, favorite_icon: null, running_style: null }),
	viewer,
})
const knownToApi = () => veterans.find((veteran) => veteran.source === "import" && !veteran.missing_from_import && veteran.viewer)?.viewer ?? cards[0]?.viewer ?? null

function serve() {
	vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
		const path = new URL(url, "http://test").pathname
		const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
		if (init?.method === "POST" && path === "/team-trials/matches") {
			const sent = (JSON.parse(String(init.body)) as { matches: TrialsMatchPost[] }).matches
			posts.push(sent)
			stored = [...stored, ...sent.map((each, at) => ({ id: stored.length + at + 1, played_at: each.played_at, runners: [] }) as unknown as StoredMatch)]
			return json({ matches: sent.map((each, at) => ({ id: at + 1, played_at: each.played_at, new: true })), weeks: [] })
		}
		if (init?.method === "POST") {
			const unzipped = new Response(init.body as ArrayBuffer).body?.pipeThrough(new DecompressionStream("gzip"))
			type Item = { import_key: number; uma: number; game_data: Row; support_card: number }
			const body = (await new Response(unzipped).json()) as { items?: Item[]; umas?: Item[]; support_cards?: Item[]; replace_account?: boolean }
			const rows = body.items ?? body.umas ?? []
			imports.push({ path, replace: body.replace_account === true, rows: rows.length })
			const status = fail[path]?.shift()
			if (status) return json({ error: "The server is busy." }, status)
			const from = (body.items ?? body.support_cards)?.[0]?.game_data.viewer_id
			const known = knownToApi()
			if (from && known && from !== known && !body.replace_account) return json({ error: "Another account.", code: "different_account" }, 409)
			if (body.items) {
				veterans = body.items.map((item) => ({ ...held(item.game_data), id: (item.game_data.viewer_id === BOB ? 5000 : 0) + item.import_key }))
				return json({ created: 0, updated: 0, removed: 0, kept: 0, veterans })
			}
			if (body.umas) umas = body.umas.map((item) => item.uma)
			if (body.support_cards) cards = body.support_cards.map((item) => ({ support_card: item.support_card, viewer: item.game_data.viewer_id }))
			return json({ roster: {} })
		}
		if (init?.method === "PUT") {
			puts.push(path)
			return json({ kind: "cm", event: 10, stage: "day", day: 1, ticket: 1, runners: [], races: [], finals_group: "", placement: null, note: "", skipped: false, updated_at: "", ...JSON.parse(String(init.body)) })
		}
		gets.push(path)
		if (path === "/team-trials/rules") return json(RULES)
		if (path === "/team-trials/matches") return json({ matches: stored })
		if (path === "/pvp-catalogue") return json(CATALOGUE)
		if (path === "/trained-umas") return json(veterans.map(({ viewer: _viewer, ...veteran }) => veteran))
		if (path === "/roster") {
			return json({
				umas: umas.map((uma) => ({ uma, stars: 3, talent_level: 2, source: "import", obtained_at: null })),
				support_cards: cards.map(({ support_card }) => ({ support_card, limit_break: 1, spare_copies: 0, source: "import", obtained_at: null })),
			})
		}
		const one = /^\/trained-umas\/(\d+)$/.exec(path)
		const veteran = one && veterans.find((each) => each.id === Number(one[1]))
		if (veteran) return json({ ...veteran, viewer: undefined, game_data: veteran.viewer ? { viewer_id: veteran.viewer } : null })
		return json([])
	}))
}

// --- The page ---------------------------------------------------------------

const ALL = { teamTrials: true, cmRuns: true, collection: true }
const ASKING = [["on", true], ["off", false]] as const
const keep = (askFirst = false, over: object = {}) =>
	idb.set(WATCH_KEY, { owner: "runner", folder: fakeFolder(trials, undefined, champions, loose), readers: ALL, options: { collection: { askFirst } }, started: 1, ...over })
const kept = () => idb.get(WATCH_KEY) as { accounts?: { different: string[]; asked: string | null; replacing: unknown }; collection?: { saved: Partial<Record<ExportKind, string>> } }

function show() {
	return render(
		<TestQueryProvider>
			<MemoryRouter initialEntries={["/app/timeline"]}>
				<UmadumpButton reader="collection" />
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
/** The word on the button. */
const says = (word: string) => landed(() => expect(screen.getByRole("button", { name: `Umadump: ${word}`, hidden: true })).toBeInTheDocument())
const DIFFERENT = "Are you playing on a different account?"
const OVERWRITE = "Overwrite everything with this account?"
const question = (title: string) => screen.findByRole("dialog", { name: title }, { timeout: 5000 })
const answer = async (title: string, name: string) => fireEvent.click(within(await question(title)).getByRole("button", { name }))
/** Open the panel, or take it as it is: a confirmed overwrite opens it. */
const openPanel = async () => {
	const button = screen.getByRole("button", { name: /^Umadump/, hidden: true })
	if (button.getAttribute("aria-expanded") === "false") fireEvent.click(button)
	return within(await screen.findByRole("complementary", { name: "Umadump" }))
}
/** Nothing went to the account, whatever the folder held. */
const nothingSaved = () => expect([imports, posts, puts]).toEqual([[], [], []])
/** Several looks have been and gone: the folder's grant is asked for at the start of each. */
async function looks(count = 3) {
	await waitFor(() => expect(watchSnapshot().folder).not.toBeNull())
	const { queryPermission } = watchSnapshot().folder as unknown as { queryPermission: ReturnType<typeof vi.fn> }
	const from = queryPermission.mock.calls.length
	await landed(() => expect(queryPermission.mock.calls.length).toBeGreaterThanOrEqual(from + count))
}

const hide = (hidden: boolean) => Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden })
let later = 0

beforeEach(() => {
	idb.clear()
	loose = []
	champions = []
	trials = []
	veterans = ANN_ROWS.map((row) => held(row))
	umas = ANN_OUTFITS.map((card) => OUTFITS.indexOf(card) + 1)
	cards = [{ support_card: 9, viewer: ANN }]
	imports = []
	posts = []
	stored = []
	puts = []
	gets = []
	fail = {}
	later = 0
	const now = Date.now.bind(Date)
	vi.spyOn(Date, "now").mockImplementation(() => now() + later)
	// jsdom's <dialog> has no showModal.
	HTMLDialogElement.prototype.showModal = function () { this.open = true }
	HTMLDialogElement.prototype.close = function () { this.open = false }
	serve()
	;(window as unknown as Record<string, unknown>).showDirectoryPicker = vi.fn()
})
afterEach(() => {
	closeUmadumpPanel()
	delete (window as unknown as Record<string, unknown>).showDirectoryPicker
	delete (document as unknown as Record<string, unknown>).hidden
	delete (navigator as unknown as Record<string, unknown>).locks
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
	vi.clearAllMocks()
})
beforeAll(() => Promise.all([import("../services/umadumpWatch/WatchRunner"), import("../components/umadump/UmadumpPanel")]).then(() => undefined))

describe("the plan's table: what the files say", () => {
	it("both the known account: it runs as usual, and asks nothing", async () => {
		play(annFiles)
		trials.push(match("TT-20261211_013507_344.json", ANN))
		keep()
		show()
		await landed(() => expect(posts).toHaveLength(1))
		champions.push(race("a.json", ANN, NOW - 60_000))
		await landed(() => expect(puts).toHaveLength(1))
		expect(screen.queryByRole("dialog")).toBeNull()
		expect(imports).toEqual([])
	})

	it.each(ASKING)("one each: holds every save and never asks, with Ask first %s, and runs again once they agree", async (_word, ask) => {
		play(annFiles)
		write(FILES.cards, bobFiles.cards)
		write(FILES.umas, bobFiles.umas)
		keep(ask)
		show()
		await says("Paused")
		trials.push(match("TT-20261211_013507_344.json", ANN))
		champions.push(race("a.json", ANN, NOW - 60_000))
		await looks()
		expect((await openPanel()).getByText("Paused: files from two accounts")).toBeInTheDocument()
		expect(screen.queryByRole("dialog")).toBeNull()
		expect(toast).not.toHaveBeenCalled()
		nothingSaved()
		write(FILES.cards, annFiles.cards)
		write(FILES.umas, annFiles.umas)
		await landed(() => expect(posts).toHaveLength(1))
		expect(imports).toEqual([])
	})

	it("another account's beside one half written: holds, and asks only once it is whole", async () => {
		play(bobFiles)
		write(FILES.veterans, '[ { "trained', Date.now())
		keep()
		show()
		await says("Paused")
		await looks()
		expect(screen.queryByRole("dialog")).toBeNull()
		write(FILES.veterans, bobFiles.veterans)
		await landed(() => expect(screen.getByRole("dialog", { name: DIFFERENT })).toBeInTheDocument())
		nothingSaved()
	})

	it.each(ASKING)("both another account: holds every save and asks, with Ask first %s", async (_word, ask) => {
		play(bobFiles)
		trials.push(match("TT-20261211_013507_344.json", BOB))
		keep(ask)
		show()
		await question(DIFFERENT)
		trials.push(match("TT-20261212_100000_000.json", ANN))
		champions.push(race("a.json", ANN, NOW - 60_000))
		await looks()
		expect(screen.getAllByRole("dialog")).toHaveLength(1)
		expect(toast).not.toHaveBeenCalled()
		nothingSaved()
	})
})

describe("a different account", () => {
	it("Yes pauses it, remembered by a hash; it survives a reload, resumes by itself, and isn't asked again", async () => {
		play(bobFiles)
		keep()
		const page = show()
		await answer(DIFFERENT, "Yes, pause saving")
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
		const hash = await accountKey("runner", BOB)
		await waitFor(() => expect(kept().accounts?.different).toEqual([hash]))
		expect(JSON.stringify(kept())).not.toContain(String(BOB))

		page.unmount()
		show()
		await says("Paused")
		await looks()
		expect(screen.queryByRole("dialog")).toBeNull()

		// Back on Ann's, with a match and a race of Bob's left in the folder.
		trials.push(match("TT-20261211_013507_344.json", BOB), match("TT-20261212_100000_000.json", ANN))
		champions.push(race("bob.json", BOB, NOW - 2 * 60_000))
		play(annFiles)
		await landed(() => expect(posts).toHaveLength(1))
		expect(posts[0].map((each) => new Date(each.played_at).getDate())).toEqual([12])
		await says("Watching")
		champions.push(race("ann.json", ANN, NOW - 60_000))
		await landed(() => expect(puts).toHaveLength(1))
		await looks()
		expect([posts.length, puts.length, imports.length]).toEqual([1, 1, 0])

		play(bobFiles)
		await says("Paused")
		await looks()
		expect(screen.queryByRole("dialog")).toBeNull()
		expect([posts.length, puts.length, imports.length]).toEqual([1, 1, 0])
	})

	it.each([
		["the first question", []],
		["the second", [[DIFFERENT, "No"]]],
		["the third", [[DIFFERENT, "No"], [OVERWRITE, "Overwrite"]]],
	])("closing %s leaves it paused, also after a reload; the panel asks again", async (_which, steps) => {
		play(bobFiles)
		keep()
		const page = show()
		for (const [title, name] of steps) await answer(title, name)
		await question([DIFFERENT, OVERWRITE, "Are you sure?"][steps.length])
		fireEvent.click(screen.getByRole("button", { name: "Close" }))
		await waitFor(() => expect(kept().accounts?.asked).toBeTruthy())
		await looks()
		expect(screen.queryByRole("dialog")).toBeNull()
		page.unmount()
		show()
		await says("Paused")
		await looks()
		expect(screen.queryByRole("dialog")).toBeNull()
		const panel = await openPanel()
		expect(panel.getByText("Paused: different account")).toBeInTheDocument()
		fireEvent.click(panel.getByRole("button", { name: "Resume" }))
		await question(DIFFERENT)
		nothingSaved()
	})

	it("closes by itself when the files are back on the known account", async () => {
		play(bobFiles)
		keep()
		show()
		await question(DIFFERENT)
		play(annFiles)
		await landed(() => expect(screen.queryByRole("dialog")).toBeNull())
		await says("Watching")
	})

	it("asks a hidden tab's player when they return", async () => {
		hide(true)
		play(bobFiles)
		keep()
		show()
		// The first look: a hidden tab's next is half a minute away.
		await screen.findByRole("button", { name: "Umadump: Paused" }, { timeout: 5000 })
		expect(screen.queryByRole("dialog")).toBeNull()
		hide(false)
		look()
		await question(DIFFERENT)
	})

	it("doesn't ask while another tab does, nor what was answered there", async () => {
		// The watch's lock is this tab's; the question's is another's until it lets go.
		let askedElsewhere = true
		Object.defineProperty(navigator, "locks", {
			configurable: true,
			value: { request: async (name: string, _options: object, work: (lock: object | null) => unknown) => work(name === "uma-umadump-question" && askedElsewhere ? null : {}) },
		})
		play(bobFiles)
		keep()
		show()
		await says("Paused")
		await looks()
		expect(screen.queryByRole("dialog")).toBeNull()
		// Answered Yes there: the record says so, and the tab is told.
		const other = new BroadcastChannel(WATCH_KEY)
		idb.set(WATCH_KEY, { ...kept(), accounts: { different: [await accountKey("runner", BOB)], asked: null, replacing: null } })
		other.postMessage({ kind: "changed" })
		await waitFor(() => expect(watchSnapshot().accounts.different).toHaveLength(1))
		askedElsewhere = false
		await looks()
		expect(screen.queryByRole("dialog")).toBeNull()
		other.close()
	})
})

const overwrite = async () => {
	await answer(DIFFERENT, "No")
	await answer(OVERWRITE, "Overwrite")
	await answer("Are you sure?", "Yes, overwrite")
}

describe("overwriting", () => {
	it("replaces the Collection's imports, both as an overwrite, and carries on with the new account", async () => {
		play(bobFiles)
		trials.push(match("TT-20261211_013507_344.json", ANN))
		keep()
		show()
		await overwrite()
		await landed(() => expect(imports).toEqual([{ path: "/trained-umas/import", replace: true, rows: 2 }, { path: "/roster/import", replace: true, rows: 2 }]))
		await says("Watching")
		const panel = await openPanel()
		await waitFor(() => expect(panel.getByText(/^Last saved: 2 veterans, 2 umas, 2 cards,/)).toBeInTheDocument())
		expect([veterans.map((each) => each.viewer), umas, cards.map((card) => card.viewer)]).toEqual([[BOB, BOB], [100601, 106801].map((card) => OUTFITS.indexOf(card) + 1), [BOB, BOB]])
		await waitFor(() => expect(kept().accounts).toEqual({ different: [], asked: null, replacing: null }))
		// The pulls saved so far are Ann's (PullsWatch.test.tsx).
		await waitFor(() => expect(watchSnapshot().pulls.replaced).toBe(true))

		// Bob's changes are saved as anyone's are; Ann's match isn't his.
		later = 6 * 60_000
		write(FILES.veterans, [...BOB_ROWS, veteranRow(BOB, 9002, 106801)])
		await landed(() => expect(imports).toHaveLength(3))
		expect(imports[2]).toEqual({ path: "/trained-umas/import", replace: false, rows: 3 })
		expect(posts).toEqual([])
		trials.push(match("TT-20261212_013507_344.json", BOB))
		await landed(() => expect(posts).toHaveLength(1))
		// And Ann's files are the other account's now.
		play(annFiles)
		await landed(() => expect(screen.getByRole("dialog", { name: DIFFERENT })).toBeInTheDocument())
		expect(imports).toHaveLength(3)
	})

	it("sends nothing before all three files are there and fit, and finishes once they are", async () => {
		play(bobFiles)
		write(FILES.umas, [umaRow(100601)])
		keep()
		show()
		await overwrite()
		const panel = await openPanel()
		await landed(() => expect(panel.getByText("This account's files aren't all there yet.")).toBeInTheDocument())
		nothingSaved()
		write(FILES.umas, bobFiles.umas)
		fireEvent.click(panel.getByRole("button", { name: "Try again" }))
		await landed(() => expect(imports.map((each) => each.path)).toEqual(["/trained-umas/import", "/roster/import"]))
		await says("Watching")
	})

	it("stays held and says so when only the veterans went through; the next try sends the rest alone", async () => {
		fail = { "/roster/import": [500] }
		play(bobFiles)
		trials.push(match("TT-20261212_100000_000.json", BOB))
		keep()
		const page = show()
		await overwrite()
		await landed(() => expect(imports).toHaveLength(2))
		const panel = await openPanel()
		await landed(() => expect(panel.getByText(/^Only your veterans were overwritten\. The server is busy\.$/)).toBeInTheDocument())
		await looks()
		expect(posts).toEqual([])
		expect(cards.map((card) => card.viewer)).toEqual([ANN])
		// A tab closed here finishes it on the next visit, unasked.
		page.unmount()
		show()
		await landed(() => expect(imports).toHaveLength(3))
		expect(imports[2]).toEqual({ path: "/roster/import", replace: true, rows: 2 })
		await says("Watching")
		expect(cards.map((card) => card.viewer)).toEqual([BOB, BOB])
		expect(screen.queryByRole("dialog")).toBeNull()
	})

	it("holds and asks when the files go back after only the veterans went through", async () => {
		fail = { "/roster/import": [500] }
		play(bobFiles)
		keep()
		show()
		await overwrite()
		await landed(() => expect(imports).toHaveLength(2))
		play(annFiles)
		await landed(() => expect(screen.getByRole("dialog", { name: DIFFERENT })).toBeInTheDocument())
		await looks()
		expect(imports).toHaveLength(2)
		// Bob's again: the rest of what was confirmed goes in, unasked.
		play(bobFiles)
		later = 60 * 60_000
		await landed(() => expect(imports).toHaveLength(3))
		expect(imports[2]).toEqual({ path: "/roster/import", replace: true, rows: 2 })
		await says("Watching")
		expect(cards.map((card) => card.viewer)).toEqual([BOB, BOB])
	})

	it("is dropped when the files go back before any of it was saved", async () => {
		fail = { "/trained-umas/import": [500] }
		play(bobFiles)
		keep()
		show()
		await overwrite()
		await landed(() => expect(imports).toHaveLength(1))
		play(annFiles)
		await landed(() => expect(watchSnapshot().accounts.replacing).toBeNull())
		await says("Watching")
		play(bobFiles)
		await landed(() => expect(screen.getByRole("dialog", { name: DIFFERENT })).toBeInTheDocument())
		expect(imports).toHaveLength(1)
	})
})

describe("when no id says whose the Collection is", () => {
	it("a save the API refuses as another account's holds and asks: cards held, no veteran", async () => {
		veterans = []
		play(bobFiles)
		keep()
		show()
		await landed(() => expect(screen.getByRole("dialog", { name: DIFFERENT })).toBeInTheDocument())
		expect(imports.map((each) => each.replace)).toEqual([false])
		await looks()
		expect(imports).toHaveLength(1)
		expect(toast.error).not.toHaveBeenCalled()
		await answer(DIFFERENT, "No")
		await answer(OVERWRITE, "Overwrite")
		await answer("Are you sure?", "Yes, overwrite")
		await landed(() => expect(cards.map((card) => card.viewer)).toEqual([BOB, BOB]))
	})

	it("takes the files' account when nothing is held", async () => {
		veterans = []
		cards = []
		umas = []
		play(bobFiles)
		keep()
		show()
		await landed(() => expect(imports).toHaveLength(2))
		expect(screen.queryByRole("dialog")).toBeNull()
	})

	it("compares veterans imported before ids were kept: one shared is the same account, none another", async () => {
		veterans = ANN_ROWS.map((row) => ({ ...held(row, null), trained_at: null }))
		play({ ...annFiles, veterans: [...ANN_ROWS.slice(1), veteranRow(ANN, 9100, OWN[0].card_id)] })
		keep()
		const page = show()
		await landed(() => expect(imports.length).toBeGreaterThan(0))
		expect(screen.queryByRole("dialog")).toBeNull()
		page.unmount()

		veterans = ANN_ROWS.map((row) => ({ ...held(row, null), trained_at: null }))
		imports = []
		// Bob has her number and outfit, by chance; her stats say she is someone else.
		play({ ...bobFiles, veterans: [veteranRow(BOB, OWN[0].trained_chara_id, OWN[0].card_id, { speed: 700 })] })
		keep()
		show()
		await landed(() => expect(screen.getByRole("dialog", { name: DIFFERENT })).toBeInTheDocument())
		expect(imports).toEqual([])
	})

	it("holds while the known account can't be read, and asks for it again", async () => {
		const real = vi.mocked(fetch).getMockImplementation() as typeof fetch
		let down = true
		vi.mocked(fetch).mockImplementation(async (url, init) => (down && String(url).endsWith("/trained-umas") ? new Response("{}", { status: 503 }) : real(url, init)))
		play(annFiles)
		trials.push(match("TT-20261211_013507_344.json", ANN))
		keep()
		show()
		await looks()
		nothingSaved()
		down = false
		later = 61_000
		await landed(() => expect(posts).toHaveLength(1))
	})
})

describe("the uma file, which names no account", () => {
	it("written before the card file on a switch, isn't told of or saved", async () => {
		play(annFiles)
		keep()
		show()
		await says("Watching")
		await looks()
		// Bob owns every outfit Ann trained, and one more: only the wait tells his file from hers.
		const start = Date.now()
		write(FILES.umas, [...annFiles.umas, umaRow(100601)], start)
		await landed(() => expect(watchSnapshot().memory.get("collection")?.retryAt).toBeGreaterThan(start))
		await looks()
		expect(imports).toEqual([])
		// Seconds later, as umadump does it.
		write(FILES.cards, bobFiles.cards, start + 1000)
		await says("Paused")
		later = UMAS_WAIT_MS + 5000
		await looks()
		expect(imports).toEqual([])
		expect(umas).toHaveLength(ANN_OUTFITS.length)
	})

	it("is saved once the folder has been still for a while", async () => {
		play(annFiles)
		keep()
		show()
		await says("Watching")
		write(FILES.umas, [...annFiles.umas, umaRow(100601)], Date.now())
		await looks()
		expect(imports).toEqual([])
		later = UMAS_WAIT_MS + 5000
		await landed(() => expect(imports).toEqual([{ path: "/roster/import", replace: false, rows: ANN_OUTFITS.length + 1 }]))
	})

	it("is passed over while it lacks an outfit the veterans were trained in, and taken with veterans it fits", async () => {
		play(annFiles)
		write(FILES.umas, [umaRow(100601)])
		keep()
		show()
		await says("Watching")
		await landed(() => expect(watchSnapshot().memory.get("collection")?.settled.size).toBe(3))
		expect(imports).toEqual([])
		write(FILES.veterans, [veteranRow(ANN, 9200, 100601)])
		await landed(() => expect(imports.map((each) => each.path)).toEqual(["/trained-umas/import", "/roster/import"]))
		expect(umas).toEqual([OUTFITS.indexOf(100601) + 1])
	})
})
