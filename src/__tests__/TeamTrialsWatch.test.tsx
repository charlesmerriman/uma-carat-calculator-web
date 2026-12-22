import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { toast } from "sonner"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestQueryProvider } from "../test/TestQueryProvider"
import fixture from "./fixtures/teamTrialsMatch.json"
import { RULES, makeUma, makeVeteran } from "./fixtures/teamTrialsFixture"
import type { StoredMatch, TrialsMatchPost } from "../types/teamTrials"

/**
 * Watching the umadump match folder on the Team Trials page
 * (hooks/useTrialsFolderWatch.ts), with the File System Access API faked: a
 * folder is an object whose `team_stadium` lists the files the test puts in
 * it, and idb-keyval is an in-memory map. A poll after the first is the tab
 * coming back (`visibilitychange`), so nothing waits on the real interval,
 * except where a test is about the interval itself (fake timers).
 *
 * The match file is the owner's own (fixtures/teamTrialsMatch.json), copied
 * under other stamped names: a match's address is the stamp in its name.
 */

const LOGGED = new Date(2026, 11, 11, 1, 35, 7)
// The device logged its first match into a week before matches were stored (TeamTrialsMatchCounted.test.tsx).
localStorage.setItem("uma-team-trials-match", JSON.stringify({ owner: "user_watch", match: null, filled: null, logged: [LOGGED.getTime()] }))

const OWN = fixture.race_start_params_array.flatMap((start) =>
	start.race_horse_data_array.filter((horse) => horse.team_id === 1).sort((a, b) => a.team_member_id - b.team_member_id)
)
const UMAS = OWN.map((horse, at) => makeUma(at + 1, { name: `Uma ${horse.card_id}`, game_id: horse.card_id }))
const VETERANS = OWN.map((horse, at) => makeVeteran(at + 1, at + 1, { import_key: horse.trained_chara_id }))

const idb = vi.hoisted(() => new Map<string, unknown>())
vi.mock("idb-keyval", () => ({
	get: vi.fn(async (key: string) => idb.get(key)),
	set: vi.fn(async (key: string, value: unknown) => void idb.set(key, value)),
	del: vi.fn(async (key: string) => void idb.delete(key)),
}))
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }) }))
vi.mock("../services/AuthContext", async () => ({
	...(await vi.importActual<typeof import("../services/AuthContext")>("../services/AuthContext")),
	useAccount: () => ({ isLoggedIn: true, status: "ready", account: { early_access: true, username: "user_watch", display_name: "", avatar_url: null } }),
}))
vi.mock("../hooks/usePvpCatalogue", () => ({
	usePvpCatalogue: () => ({
		status: "ready",
		catalogue: { umas: UMAS, support_cards: [], skills: [] },
		umasById: new Map(UMAS.map((each) => [each.id, each])),
		cardsById: new Map(),
		skillsById: new Map(),
	}),
}))
vi.mock("../services/CalculatorContext", () => ({
	useCalculatorData: () => ({ userStatsData: { team_trials_rank: 7 }, teamTrialsRankData: [{ id: 7, name: "Class 6", income_amount: 0 }] }),
}))

const { TeamTrialsPage } = await import("../components/team-trials/TeamTrialsPage")
const { HIDDEN_POLL_MS, POLL_MS } = await import("../hooks/useTrialsFolderWatch")

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))
const matchFile = (name: string) => new File([JSON.stringify(fixture)], name, { type: "application/json", lastModified: 1 })

/** A umadump folder whose race_replays/team_stadium holds `files` (read live, so a test can add one). */
function fakeFolder(files: File[], permission: { query: PermissionState; request?: PermissionState } = { query: "granted" }) {
	const stadium = {
		kind: "directory",
		name: "team_stadium",
		getDirectoryHandle: async () => Promise.reject(new DOMException("none", "NotFoundError")),
		values: async function* () {
			for (const file of files) yield { kind: "file" as const, name: file.name, getFile: async () => file }
		},
	}
	const replays = { ...stadium, name: "race_replays", getDirectoryHandle: async () => stadium, values: async function* () {} }
	const state = { ...permission }
	return {
		kind: "directory",
		name: "umadump",
		getDirectoryHandle: async (name: string) => (name === "race_replays" ? replays : Promise.reject(new DOMException("none", "NotFoundError"))),
		values: async function* () {},
		queryPermission: vi.fn(async () => state.query),
		requestPermission: vi.fn(async () => {
			state.query = state.request ?? "granted"
			return state.query
		}),
	}
}

let posts: TrialsMatchPost[][] = []
let stored: StoredMatch[] = []
// How many POSTs the server refuses before it takes one.
let refuse = 0

function serve() {
	vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
		const path = new URL(url, "http://test").pathname
		if (path.endsWith("/team-trials/rules")) return json(RULES)
		if (path.endsWith("/trained-umas")) return json(VETERANS)
		if (path.endsWith("/team-trials/lineups")) return json({ current: null, goal: null })
		if (path.endsWith("/team-trials/weeks")) return json({ this_week: "2026-12-14", weeks: [] })
		if (path.endsWith("/team-trials/matches") && init?.method === "POST") {
			const sent = (JSON.parse(String(init.body)) as { matches: TrialsMatchPost[] }).matches
			posts.push(sent)
			if (refuse > 0) {
				refuse -= 1
				return json({ error: "That match file can't be saved." }, 400)
			}
			const known = new Set(stored.map((match) => new Date(match.played_at).getTime()))
			const answer = sent.map((match, at) => ({ id: stored.length + at + 1, played_at: match.played_at, new: !known.has(new Date(match.played_at).getTime()) }))
			stored = [...stored, ...sent.map((match, at) => ({ id: stored.length + at + 1, played_at: match.played_at, runners: [] }) as unknown as StoredMatch)]
			return json({ matches: answer, weeks: [] })
		}
		if (path.endsWith("/team-trials/matches")) return json({ matches: stored })
		return json({ error: "Not found" }, 404)
	}))
}

function show() {
	render(
		<TestQueryProvider>
			<MemoryRouter initialEntries={["/app/team-trials"]}>
				<TeamTrialsPage />
			</MemoryRouter>
		</TestQueryProvider>
	)
}

const poll = () => fireEvent(document, new Event("visibilitychange"))
/** A moment of real time for a poll's reads and save to finish (the faked clock moves with it). */
const settle = () => new Promise((resolve) => setTimeout(resolve, 300))
/** The tab behind the game: what the hook and TanStack Query read, with no event sent. */
const hiddenTab = () => {
	Object.defineProperty(document, "hidden", { configurable: true, get: () => true })
	Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" })
}
const playedAt = (name: string) => {
	const [, y, mo, d, h, mi, s] = /(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/.exec(name) as RegExpExecArray
	return new Date(+y, +mo - 1, +d, +h, +mi, +s).toISOString()
}

describe("watching the match folder", () => {
	beforeEach(() => {
		posts = []
		stored = []
		refuse = 0
		idb.clear()
		vi.mocked(toast.success).mockClear()
		vi.mocked(toast.error).mockClear()
		serve()
	})
	afterEach(() => {
		delete (window as unknown as Record<string, unknown>).showDirectoryPicker
		vi.unstubAllGlobals()
		vi.useRealTimers()
		// The own properties hiddenTab() set; the prototype's getters show again.
		delete (document as unknown as Record<string, unknown>).hidden
		delete (document as unknown as Record<string, unknown>).visibilityState
	})

	it("isn't offered in a browser without folder access", async () => {
		show()
		await screen.findByRole("button", { name: /Read a match file$/ })
		expect(screen.queryByRole("button", { name: "Watch match folder" })).toBeNull()
	})

	it("catches up on the folder, then stores each new match as it lands, once", async () => {
		const files = [matchFile("TT-20261211_013507_344.json"), matchFile("TT-20261210_220000_001.json"), matchFile("notes.json")]
		;(window as unknown as Record<string, unknown>).showDirectoryPicker = vi.fn(async () => fakeFolder(files))
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Watch match folder" }))

		// Catch-up: both stamped files in one save, oldest first; the device-logged one goes as counted.
		await waitFor(() => expect(posts).toHaveLength(1), { timeout: 5000 })
		expect(posts[0].map((match) => match.played_at)).toEqual([playedAt("TT-20261210_220000_001.json"), LOGGED.toISOString()])
		expect(posts[0].map((match) => match.counted)).toEqual([false, true])
		await waitFor(() => expect(toast.success).toHaveBeenCalledWith("2 new matches saved."), { timeout: 5000 })
		// The watched folder's name is the tooltip; the label stays one word.
		expect(screen.getByRole("button", { name: "Stop watching umadump" })).toHaveTextContent("Watching")
		expect(screen.getByRole("button", { name: "Stop watching umadump" })).toHaveAttribute("title", "umadump")

		// umadump writes the next match: the next poll stores it alone and names it.
		files.push(matchFile("TT-20261211_014512_100.json"))
		await waitFor(() => {
			poll()
			expect(posts).toHaveLength(2)
		}, { timeout: 5000 })
		expect(posts[1].map((match) => match.played_at)).toEqual([playedAt("TT-20261211_014512_100.json")])
		await waitFor(() => expect(toast.success).toHaveBeenLastCalledWith(expect.stringMatching(/^New match saved: [\d,]+ points\.$/)), { timeout: 5000 })

		// Nothing new: a later poll posts nothing.
		poll()
		await new Promise((resolve) => setTimeout(resolve, 50))
		expect(posts).toHaveLength(2)

		// Stop forgets the folder on this device.
		fireEvent.click(screen.getByRole("button", { name: "Stop watching umadump" }))
		expect(screen.getByRole("button", { name: "Watch match folder" })).toBeInTheDocument()
		await waitFor(() => expect(idb.size).toBe(0))
	})

	it("settles a file the server refuses, so the next match still goes through", async () => {
		refuse = 1
		const files = [matchFile("TT-20261213_100000_000.json")]
		idb.set("uma-trials-match-folder", fakeFolder(files))
		;(window as unknown as Record<string, unknown>).showDirectoryPicker = vi.fn()
		show()
		await waitFor(() => expect(posts).toHaveLength(1), { timeout: 5000 })
		await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
		// The refused file isn't sent again; a new one is, alone.
		files.push(matchFile("TT-20261213_110000_000.json"))
		await waitFor(() => {
			poll()
			expect(posts).toHaveLength(2)
		}, { timeout: 5000 })
		expect(posts[1].map((match) => match.played_at)).toEqual([playedAt("TT-20261213_110000_000.json")])
		expect(toast.error).toHaveBeenCalledTimes(1)
	})

	it("skips a match the account has already", async () => {
		stored = [{ id: 1, played_at: playedAt("TT-20261209_120000_000.json"), runners: [] } as unknown as StoredMatch]
		idb.set("uma-trials-match-folder", fakeFolder([matchFile("TT-20261209_120000_000.json")]))
		;(window as unknown as Record<string, unknown>).showDirectoryPicker = vi.fn()
		show()
		// A folder kept from an earlier visit, still granted: watching from the start.
		await screen.findByRole("button", { name: "Stop watching umadump" }, { timeout: 5000 })
		poll()
		await new Promise((resolve) => setTimeout(resolve, 50))
		expect(posts).toHaveLength(0)
		expect(toast.success).not.toHaveBeenCalled()
	})

	it("asks again when the browser dropped the grant, then catches up", async () => {
		const folder = fakeFolder([matchFile("TT-20261212_090000_000.json")], { query: "prompt" })
		idb.set("uma-trials-match-folder", folder)
		const picker = vi.fn()
		;(window as unknown as Record<string, unknown>).showDirectoryPicker = picker
		show()
		fireEvent.click(await screen.findByRole("button", { name: "Resume watching umadump" }))
		expect(folder.requestPermission).toHaveBeenCalled()
		await waitFor(() => expect(posts).toHaveLength(1), { timeout: 5000 })
		expect(screen.getByRole("button", { name: "Stop watching umadump" })).toBeInTheDocument()
		// No picker: the kept folder was asked again.
		expect(picker).not.toHaveBeenCalled()
	})

	it("stops from the resume state without asking the browser first", async () => {
		const folder = fakeFolder([matchFile("TT-20261212_090000_000.json")], { query: "prompt" })
		idb.set("uma-trials-match-folder", folder)
		;(window as unknown as Record<string, unknown>).showDirectoryPicker = vi.fn()
		show()
		expect(await screen.findByRole("button", { name: "Resume watching umadump" })).toHaveAttribute("title", "umadump")
		fireEvent.click(screen.getByRole("button", { name: "Stop watching umadump" }))
		expect(screen.getByRole("button", { name: "Watch match folder" })).toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "Resume watching umadump" })).toBeNull()
		await waitFor(() => expect(idb.size).toBe(0))
		expect(folder.requestPermission).not.toHaveBeenCalled()
		expect(posts).toHaveLength(0)
	})

	it("keeps watching while the tab is hidden, at the slower pace", async () => {
		// The real clock still runs underneath, so waitFor and the reads settle.
		vi.useFakeTimers({ shouldAdvanceTime: true })
		const files = [matchFile("TT-20261214_100000_000.json")]
		idb.set("uma-trials-match-folder", fakeFolder(files))
		;(window as unknown as Record<string, unknown>).showDirectoryPicker = vi.fn()
		show()
		await waitFor(() => expect(posts).toHaveLength(1), { timeout: 5000 })

		// The player goes back to the game. No visibilitychange is sent: only the timer polls.
		hiddenTab()
		// The wait set while the tab was visible runs out, and polls hidden (nothing new).
		// Each step lets the poll's reads finish before the next timer, so a poll isn't skipped as busy.
		await vi.advanceTimersByTimeAsync(POLL_MS)
		await settle()
		files.push(matchFile("TT-20261214_101500_000.json"))
		// Hidden, the next poll is HIDDEN_POLL_MS away, not POLL_MS.
		await vi.advanceTimersByTimeAsync(HIDDEN_POLL_MS - 5_000)
		await settle()
		expect(posts).toHaveLength(1)
		await vi.advanceTimersByTimeAsync(5_000)
		await waitFor(() => expect(posts).toHaveLength(2), { timeout: 5000 })
		expect(posts[1].map((match) => match.played_at)).toEqual([playedAt("TT-20261214_101500_000.json")])
		await waitFor(() => expect(toast.success).toHaveBeenLastCalledWith(expect.stringMatching(/^New match saved: /)), { timeout: 5000 })
	})
})
