import { Profiler } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { toast } from "sonner"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DEFAULT_CONSTANTS } from "../constants/gameConstants"
import { TestQueryProvider } from "../test/TestQueryProvider"
import { AuthContext, type AuthContextType } from "../services/AuthContext"
import { clearAuthToken, setAuthToken } from "../services/authToken"
import { trainedUmaKeys } from "../services/trainedUmaQueries"
import { trialsMatchMemory } from "../services/trialsMatchStore"
import { UmadumpWatchProvider } from "../services/umadumpWatch/UmadumpWatchProvider"
import { useWatchStatus, type ReaderStatus } from "../services/umadumpWatch/watchStatus"
import { useUmadumpWatch } from "../services/umadumpWatch/watchStore"
import type { StoredMatch, TrialsMatchPost } from "../types/teamTrials"
import fixture from "./fixtures/teamTrialsMatch.json"
import { RULES, makeVeteran } from "./fixtures/teamTrialsFixture"
import { fakeFolder } from "./fixtures/umadumpFolder"

/**
 * The app's one umadump watch (services/umadumpWatch/) with NO Team Trials
 * page mounted: only the provider, as AppShell mounts it on every /app page,
 * and a stand-in for a page's button. The planner's side of it is
 * TeamTrialsWatch.test.tsx; the timer's own rules are pollFolder.test.ts.
 */

const OWNER = "user_watch"
const LOGGED = new Date(2026, 11, 11, 1, 35, 7)
localStorage.setItem("uma-team-trials-match", JSON.stringify({ owner: OWNER, match: null, filled: null, logged: [LOGGED.getTime()] }))

const OWN = fixture.race_start_params_array.flatMap((start) => start.race_horse_data_array.filter((horse) => horse.team_id === 1))
const VETERANS = OWN.map((horse, at) => makeVeteran(at + 1, at + 1, { import_key: horse.trained_chara_id }))

const idb = vi.hoisted(() => new Map<string, unknown>())
vi.mock("idb-keyval", () => ({
	get: vi.fn(async (key: string) => idb.get(key)),
	set: vi.fn(async (key: string, value: unknown) => void idb.set(key, value)),
	del: vi.fn(async (key: string) => void idb.delete(key)),
	update: vi.fn(async (key: string, change: (kept: unknown) => unknown) => void idb.set(key, change(idb.get(key)))),
}))
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))
vi.mock("../services/CalculatorContext", () => ({
	useCalculatorData: () => ({
		userStatsData: { team_trials_rank: 7 },
		teamTrialsRankData: [{ id: 7, name: "Class 6", income_amount: 0 }],
		// No Champions Meeting on: CM Runs' reader has nothing to do here (CmRunsWatch.test.tsx).
		championsMeetingData: [],
		calculationConstants: DEFAULT_CONSTANTS,
	}),
}))
// The chunk's one door: whether it was asked for.
const load = vi.hoisted(() => vi.fn())
vi.mock("../services/umadumpWatch/loadWatchRunner", () => ({
	loadWatchRunner: () => {
		load()
		return import("../services/umadumpWatch/WatchRunner")
	},
}))

const TRIALS_KEY = "uma-trials-match-folder"
const RUNS_KEY = "uma-runs-replay-folder"
const WATCH_KEY = "uma-umadump-watch"

const matchFile = (name: string) => new File([JSON.stringify(fixture)], name, { type: "application/json", lastModified: 1 })
const FIRST = "TT-20261211_013507_344.json"
const LATER = "TT-20261212_100000_000.json"

let posts: TrialsMatchPost[][] = []
let stored: StoredMatch[] = []
let veterans = VETERANS
/** What POST answers instead of taking the matches, when set. */
let refuse: number | null = null
const refresh = vi.fn()

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))
function serve() {
	const fetching = vi.fn((url: string, init?: RequestInit) => {
		const path = new URL(url, "http://test").pathname
		if (path.endsWith("/team-trials/rules")) return json(RULES)
		if (path.endsWith("/trained-umas")) return json(veterans)
		// The match file's own side says account 1 too.
		if (/\/trained-umas\/\d+$/.test(path)) return json({ id: 0, game_data: { viewer_id: 1 } })
		if (path.endsWith("/team-trials/matches") && init?.method === "POST") {
			const sent = (JSON.parse(String(init.body)) as { matches: TrialsMatchPost[] }).matches
			posts.push(sent)
			if (refuse) return json({ error: "No." }, refuse)
			stored = [...stored, ...sent.map((match, at) => ({ id: stored.length + at + 1, played_at: match.played_at, runners: [] }) as unknown as StoredMatch)]
			return json({ matches: sent.map((match, at) => ({ id: at + 1, played_at: match.played_at, new: true })), weeks: [] })
		}
		if (path.endsWith("/team-trials/matches")) return json({ matches: stored })
		return json({ error: "Not found" }, 404)
	})
	vi.stubGlobal("fetch", fetching)
	return fetching
}

function Button() {
	const watch = useUmadumpWatch()
	const client = useQueryClient()
	return (
		<p>
			<span data-testid="state">{watch.state}</span>
			<span data-testid="on">{Object.entries(watch.readers).flatMap(([key, on]) => (on ? [key] : [])).join(" ")}</span>
			<span data-testid="status">{JSON.stringify(useWatchStatus().readers.teamTrials ?? null)}</span>
			<button type="button" onClick={() => watch.switchReader("teamTrials", false)}>trials off</button>
			<button type="button" onClick={() => watch.switchReader("teamTrials", true)}>trials on</button>
			<button type="button" onClick={() => watch.switchReader("cmRuns", true)}>runs on</button>
			<span data-testid="options">{JSON.stringify(watch.options)}</span>
			<button type="button" onClick={() => watch.setOption("teamTrials", "askFirst", false)}>option off</button>
			<button type="button" onClick={() => watch.start(["teamTrials"])}>start</button>
			<button type="button" onClick={watch.stop}>stop</button>
			<button type="button" onClick={() => client.setQueryData(trainedUmaKeys.all, VETERANS)}>import</button>
		</p>
	)
}

type Who = { username: string; early_access: boolean } | null
function tree(who: Who, inApp = true) {
	const auth = { isLoggedIn: who !== null, status: who ? "ready" : "anonymous", account: who, refresh, signOut: vi.fn(), isSupporter: false } as unknown as AuthContextType
	return (
		<AuthContext.Provider value={auth}>
			<TestQueryProvider>
				<MemoryRouter>
					<Button />
					{inApp && <UmadumpWatchProvider />}
				</MemoryRouter>
			</TestQueryProvider>
		</AuthContext.Provider>
	)
}
const ME: Who = { username: OWNER, early_access: true }

const state = () => screen.getByTestId("state").textContent
const on = () => screen.getByTestId("on").textContent
const status = () => JSON.parse(screen.getByTestId("status").textContent ?? "null") as ReaderStatus | null
const look = () => fireEvent(document, new Event("visibilitychange"))
/** Long enough for a look that should find nothing to have finished. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 150)))
/** A folder kept for this account, as the store keeps it. */
const keep = (folder: unknown, over: object = {}) => idb.set(WATCH_KEY, { owner: OWNER, folder, readers: { teamTrials: true }, ...over })

let fetching: ReturnType<typeof serve>
beforeEach(() => {
	posts = []
	stored = []
	veterans = VETERANS
	refuse = null
	idb.clear()
	setAuthToken("mine")
	fetching = serve()
	;(window as unknown as Record<string, unknown>).showDirectoryPicker = vi.fn()
})
afterEach(() => {
	clearAuthToken()
	delete (window as unknown as Record<string, unknown>).showDirectoryPicker
	delete (navigator as unknown as Record<string, unknown>).locks
	vi.unstubAllGlobals()
	vi.clearAllMocks()
})

describe("saving with no Team Trials page open", () => {
	it("stores the matches, counts them once and keeps the newest for Train next", async () => {
		const files = [matchFile(FIRST)]
		keep(fakeFolder(files))
		render(tree(ME))
		await waitFor(() => expect(posts).toHaveLength(1), { timeout: 5000 })
		// This device logged it before the account stored matches: never counted again.
		expect(posts[0].map((match) => [match.counted, match.class_name])).toEqual([[true, "Class 6"]])

		files.push(matchFile(LATER))
		await waitFor(() => {
			look()
			expect(posts).toHaveLength(2)
		})
		expect(posts[1].map((match) => match.counted)).toEqual([false])
		await waitFor(() => expect(trialsMatchMemory(OWNER).match?.playedAt).toBe(new Date(2026, 11, 12, 10).getTime()))
		expect(toast.success).toHaveBeenLastCalledWith(expect.stringMatching(/^Team Trials match saved: [\d,]+ points\.$/))
		// The planner's catalogue isn't needed to store a match, so it isn't asked for.
		expect(fetching.mock.calls.map(([url]) => url).filter((url) => url.includes("catalogue"))).toEqual([])
	})

	it("reads a match again once the player's veterans are in", async () => {
		veterans = []
		keep(fakeFolder([matchFile(LATER)]))
		render(tree(ME))
		await waitFor(() => expect(load).toHaveBeenCalled())
		await settle()
		expect(posts).toHaveLength(0)
		// The Collection's import, on another page: the watch never stopped.
		fireEvent.click(screen.getByRole("button", { name: "import" }))
		await waitFor(() => {
			look()
			expect(posts).toHaveLength(1)
		}, { timeout: 5000 })
	})
})

describe("who it runs for, and what everyone else pays", () => {
	it("fetches nothing, the chunk included, with no folder kept", async () => {
		render(tree(ME))
		await settle()
		expect(state()).toBe("off")
		expect(load).not.toHaveBeenCalled()
		expect(fetching).not.toHaveBeenCalled()
	})

	it.each([
		["a guest", null],
		["another account on this browser", { username: "somebody_else", early_access: true }],
	])("doesn't watch for %s, and leaves the folder kept", async (_name, who) => {
		keep(fakeFolder([matchFile(LATER)]))
		render(tree(who))
		await settle()
		expect(state()).toBe("off")
		expect(load).not.toHaveBeenCalled()
		expect(fetching).not.toHaveBeenCalled()
		expect(idb.has(WATCH_KEY)).toBe(true)
	})

	it("doesn't run Team Trials for an account that lost early access, and keeps the folder", async () => {
		keep(fakeFolder([matchFile(LATER)]))
		render(tree({ username: OWNER, early_access: false }))
		await settle()
		expect(state()).toBe("watching")
		expect(load).not.toHaveBeenCalled()
		expect(fetching).not.toHaveBeenCalled()
	})

	it("doesn't run a reader that is switched off", async () => {
		keep(fakeFolder([matchFile(LATER)]), { readers: { teamTrials: false } })
		render(tree(ME))
		await settle()
		expect(load).not.toHaveBeenCalled()
		expect(posts).toHaveLength(0)
	})

	it("stops when the player signs out or changes account", async () => {
		const files = [matchFile(FIRST)]
		keep(fakeFolder(files))
		const view = render(tree(ME))
		await waitFor(() => expect(posts).toHaveLength(1), { timeout: 5000 })
		view.rerender(tree(null))
		expect(state()).toBe("off")
		view.rerender(tree({ username: "somebody_else", early_access: true }))
		files.push(matchFile(LATER))
		look()
		await settle()
		expect(posts).toHaveLength(1)
		expect(state()).toBe("off")
	})

	it("stops when the API no longer knows the sign-in", async () => {
		refuse = 401
		const files = [matchFile(FIRST)]
		keep(fakeFolder(files))
		render(tree(ME))
		await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1), { timeout: 5000 })
		expect(state()).toBe("off")
		files.push(matchFile(LATER))
		look()
		await settle()
		expect(posts).toHaveLength(1)
		expect(toast.error).not.toHaveBeenCalled()
		expect(idb.has(WATCH_KEY)).toBe(true)
	})
})

describe("the two old folders", () => {
	it("moves Team Trials' folder over, with only Team Trials on", async () => {
		const folder = fakeFolder([matchFile(LATER)])
		idb.set(TRIALS_KEY, folder)
		render(tree(ME))
		await waitFor(() => expect(posts).toHaveLength(1), { timeout: 5000 })
		expect(idb.get(WATCH_KEY)).toEqual({ owner: OWNER, folder, readers: { teamTrials: true } })
		expect(idb.has(TRIALS_KEY)).toBe(false)
	})

	it("doesn't take one the device's last match says is another account's", async () => {
		idb.set(TRIALS_KEY, fakeFolder([matchFile(LATER)]))
		render(tree({ username: "somebody_else", early_access: true }))
		await settle()
		expect(state()).toBe("off")
		expect([...idb.keys()]).toEqual([TRIALS_KEY])
	})

	it("moves CM Runs' folder over, with only CM Runs on", async () => {
		const folder = fakeFolder([matchFile(LATER)], undefined, [])
		idb.set(RUNS_KEY, folder)
		render(tree(ME))
		await waitFor(() => expect(state()).toBe("watching"))
		expect(on()).toBe("cmRuns")
		expect(idb.get(WATCH_KEY)).toEqual({ owner: OWNER, folder, readers: { cmRuns: true } })
		expect([...idb.keys()]).toEqual([WATCH_KEY])
		await settle()
		// The folder holds a match too, but Team Trials was never asked for.
		expect(posts).toHaveLength(0)
	})

	it("takes both, on the folder that holds both kinds of file", async () => {
		const runs = fakeFolder([matchFile(LATER)], undefined, [])
		idb.set(RUNS_KEY, runs)
		idb.set(TRIALS_KEY, fakeFolder([]))
		render(tree(ME))
		await waitFor(() => expect(posts).toHaveLength(1), { timeout: 5000 })
		expect(idb.get(WATCH_KEY)).toEqual({ owner: OWNER, folder: runs, readers: { teamTrials: true, cmRuns: true } })
		expect([...idb.keys()]).toEqual([WATCH_KEY])
	})

	it("keeps the record's folder when CM Runs' own holds only races", async () => {
		const folder = fakeFolder([])
		keep(folder)
		idb.set(RUNS_KEY, fakeFolder(null, undefined, []))
		render(tree(ME))
		await waitFor(() => expect(on()).toBe("teamTrials cmRuns"))
		expect(idb.get(WATCH_KEY)).toMatchObject({ folder })
		expect(idb.has(RUNS_KEY)).toBe(false)
	})

	it("leaves CM Runs' folder for later while another account's record is here", async () => {
		keep(fakeFolder([]), { owner: "somebody_else" })
		idb.set(RUNS_KEY, fakeFolder([]))
		render(tree(ME))
		await settle()
		expect(state()).toBe("off")
		expect(idb.get(WATCH_KEY)).toMatchObject({ owner: "somebody_else" })
		expect(idb.has(RUNS_KEY)).toBe(true)
	})
})

describe("the switches", () => {
	it("keeps a reader the record says nothing of off", async () => {
		keep(fakeFolder([], undefined, []))
		render(tree(ME))
		await waitFor(() => expect(state()).toBe("watching"))
		expect(on()).toBe("teamTrials")
	})

	it("stops a reader switched off, keeps it in the record, and reads what is there when it is on again", async () => {
		const files = [matchFile(FIRST)]
		keep(fakeFolder(files))
		render(tree(ME))
		await waitFor(() => expect(posts).toHaveLength(1), { timeout: 5000 })
		fireEvent.click(screen.getByRole("button", { name: "trials off" }))
		await waitFor(() => expect(idb.get(WATCH_KEY)).toMatchObject({ readers: { teamTrials: false } }))
		files.push(matchFile(LATER))
		look()
		await settle()
		expect(posts).toHaveLength(1)
		fireEvent.click(screen.getByRole("button", { name: "trials on" }))
		await waitFor(() => {
			look()
			expect(posts).toHaveLength(2)
		}, { timeout: 5000 })
	})

	it("obeys a switch from another tab, and keeps both when each tab flips one", async () => {
		const other = new BroadcastChannel("uma-umadump-watch")
		try {
			const files = [matchFile(FIRST)]
			const folder = fakeFolder(files, undefined, [])
			keep(folder)
			render(tree(ME))
			await waitFor(() => expect(posts).toHaveLength(1), { timeout: 5000 })
			// The other tab's flip, written but not heard of here yet; this tab flips the other switch.
			idb.set(WATCH_KEY, { owner: OWNER, folder, readers: { teamTrials: false } })
			fireEvent.click(screen.getByRole("button", { name: "runs on" }))
			await waitFor(() => expect(idb.get(WATCH_KEY)).toMatchObject({ readers: { teamTrials: false, cmRuns: true } }))
			other.postMessage({ kind: "changed" })
			await waitFor(() => expect(on()).toBe("cmRuns"))
			files.push(matchFile(LATER))
			look()
			await settle()
			expect(posts).toHaveLength(1)
		} finally {
			other.close()
		}
	})
})

describe("what it costs the page", () => {
	it("renders nothing at all on a look that finds nothing new", async () => {
		keep(fakeFolder([matchFile(FIRST)], undefined, []), { readers: { teamTrials: true, cmRuns: true } })
		const onRender = vi.fn()
		render(<Profiler id="app" onRender={onRender}>{tree(ME)}</Profiler>)
		await waitFor(() => expect(status()?.last).toBeTruthy(), { timeout: 5000 })
		await settle()
		onRender.mockClear()
		const listed = vi.mocked(fetching).mock.calls.length
		for (let times = 0; times < 3; times++) {
			look()
			await settle()
		}
		expect(onRender).not.toHaveBeenCalled()
		expect(fetching).toHaveBeenCalledTimes(listed)
	})
})

describe("a reader's own option", () => {
	it("is kept beside the switches, follows another tab, and starts nothing over", async () => {
		const other = new BroadcastChannel("uma-umadump-watch")
		const options = () => JSON.parse(screen.getByTestId("options").textContent ?? "") as unknown
		try {
			const folder = fakeFolder([matchFile(FIRST)])
			keep(folder)
			render(tree(ME))
			await waitFor(() => expect(posts).toHaveLength(1), { timeout: 5000 })
			await waitFor(() => expect(status()?.last).toBeTruthy())
			// Never stored: the reader decides.
			expect(options()).toEqual({})
			fireEvent.click(screen.getByRole("button", { name: "option off" }))
			expect(options()).toEqual({ teamTrials: { askFirst: false } })
			await waitFor(() => expect(idb.get(WATCH_KEY)).toEqual({ owner: OWNER, folder, readers: { teamTrials: true }, options: { teamTrials: { askFirst: false } } }))
			keep(folder, { options: { teamTrials: { askFirst: true } } })
			other.postMessage({ kind: "changed" })
			await waitFor(() => expect(options()).toEqual({ teamTrials: { askFirst: true } }))
			// What was saved is still said, and nothing was read again.
			expect(status()?.last).toBeTruthy()
			look()
			await settle()
			expect(posts).toHaveLength(1)
		} finally {
			other.close()
		}
	})
})

describe("the picker", () => {
	it.each([["closed", new DOMException("The user aborted a request.", "AbortError")], ["refused by the browser", new DOMException("Not allowed", "NotAllowedError")]])(
		"leaves the button working after it was %s",
		async (_name, error) => {
			const picker = vi.fn().mockRejectedValueOnce(error).mockResolvedValueOnce(fakeFolder([matchFile(LATER)]))
			;(window as unknown as Record<string, unknown>).showDirectoryPicker = picker
			render(tree(ME))
			await settle()
			fireEvent.click(screen.getByRole("button", { name: "start" }))
			await settle()
			expect(state()).toBe("off")
			expect(idb.size).toBe(0)
			expect(toast.error).not.toHaveBeenCalled()
			fireEvent.click(screen.getByRole("button", { name: "start" }))
			await waitFor(() => expect(posts).toHaveLength(1), { timeout: 5000 })
		}
	)

	it("drops a pick that comes back after the player signed out", async () => {
		let answer: (folder: unknown) => void = () => {}
		;(window as unknown as Record<string, unknown>).showDirectoryPicker = vi.fn(() => new Promise((resolve) => (answer = resolve)))
		const view = render(tree(ME))
		await settle()
		fireEvent.click(screen.getByRole("button", { name: "start" }))
		view.rerender(tree(null))
		answer(fakeFolder([matchFile(LATER)]))
		await settle()
		expect(state()).toBe("off")
		expect(idb.size).toBe(0)
	})
})

describe("two tabs", () => {
	/** Web Locks, faked: one holder, the rest in line. `free` is the other tab letting go. */
	function lockedElsewhere() {
		const line: Array<() => void> = []
		let taken = true
		Object.defineProperty(navigator, "locks", {
			configurable: true,
			value: {
				request: (_name: string, options: { signal: AbortSignal }, hold: () => Promise<void> | undefined) =>
					new Promise((resolve, reject) => {
						options.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")))
						const run = () => {
							taken = true
							void Promise.resolve(hold()).then(() => {
								taken = false
								resolve(undefined)
							})
						}
						if (taken) line.push(run)
						else run()
					}),
			},
		})
		return { free: () => line.splice(0).forEach((run) => run()), isTaken: () => taken }
	}

	it("waits while another tab watches, and takes over when it closes", async () => {
		const locks = lockedElsewhere()
		keep(fakeFolder([matchFile(LATER)]))
		const view = render(tree(ME))
		await waitFor(() => expect(load).toHaveBeenCalled())
		look()
		await settle()
		// It is on for the player, but this tab reads nothing.
		expect(state()).toBe("watching")
		expect(fetching).not.toHaveBeenCalled()

		act(() => locks.free())
		await waitFor(() => expect(posts).toHaveLength(1), { timeout: 5000 })
		expect(locks.isTaken()).toBe(true)
		// Leaving /app hands it on.
		view.rerender(tree(ME, false))
		await waitFor(() => expect(locks.isTaken()).toBe(false))
	})

	it("hears a start and a stop from another tab", async () => {
		const other = new BroadcastChannel("uma-umadump-watch")
		try {
			render(tree(ME))
			await settle()
			keep(fakeFolder([matchFile(LATER)]))
			other.postMessage({ kind: "changed" })
			await waitFor(() => expect(posts).toHaveLength(1), { timeout: 5000 })
			idb.delete(WATCH_KEY)
			other.postMessage({ kind: "changed" })
			await waitFor(() => expect(state()).toBe("off"))
		} finally {
			other.close()
		}
	})
	it("tells the other tabs what it saved, and whoever asks", async () => {
		const other = new BroadcastChannel("uma-umadump-watch")
		const heard: Array<{ kind: string; status?: { readers: { teamTrials?: ReaderStatus } } }> = []
		other.onmessage = (message) => heard.push(message.data as (typeof heard)[number])
		try {
			keep(fakeFolder([matchFile(FIRST)]))
			render(tree(ME))
			await waitFor(() => expect(status()?.last?.text).toMatch(/^[\d,]+ points$/), { timeout: 5000 })
			const last = () => heard.filter((message) => message.kind === "status").at(-1)?.status?.readers.teamTrials?.last
			await waitFor(() => expect(last()).toEqual(status()?.last))
			heard.length = 0
			other.postMessage({ kind: "ask" })
			await waitFor(() => expect(last()).toEqual(status()?.last))
		} finally {
			other.close()
		}
	})

	it("draws what the working tab says, only about this account, and keeps it when it takes over", async () => {
		const locks = lockedElsewhere()
		const other = new BroadcastChannel("uma-umadump-watch")
		const said: ReaderStatus = { missing: false, last: { text: "12,345 points", at: 5 }, waiting: null, failing: "Down." }
		try {
			keep(fakeFolder([]))
			render(tree(ME))
			await waitFor(() => expect(load).toHaveBeenCalled())
			other.postMessage({ kind: "status", owner: "somebody_else", status: { readers: { teamTrials: { ...said, last: { text: "theirs", at: 1 } } } } })
			other.postMessage({ kind: "status", owner: OWNER, status: { readers: { teamTrials: said } } })
			await waitFor(() => expect(status()).toEqual(said))
			act(() => locks.free())
			// What it saved is still so; whether a save fails is this tab's to find out.
			await waitFor(() => expect(status()).toEqual({ ...said, failing: null }))
		} finally {
			other.close()
		}
	})
})
