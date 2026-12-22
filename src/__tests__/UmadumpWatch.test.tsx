import { useQueryClient } from "@tanstack/react-query"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { toast } from "sonner"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestQueryProvider } from "../test/TestQueryProvider"
import { AuthContext, type AuthContextType } from "../services/AuthContext"
import { clearAuthToken, setAuthToken } from "../services/authToken"
import { trainedUmaKeys } from "../services/trainedUmaQueries"
import { trialsMatchMemory } from "../services/trialsMatchStore"
import { UmadumpWatchProvider } from "../services/umadumpWatch/UmadumpWatchProvider"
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
}))
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))
vi.mock("../services/CalculatorContext", () => ({
	useCalculatorData: () => ({ userStatsData: { team_trials_rank: 7 }, teamTrialsRankData: [{ id: 7, name: "Class 6", income_amount: 0 }] }),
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
			<button type="button" onClick={watch.start}>start</button>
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
		expect(toast.success).toHaveBeenLastCalledWith(expect.stringMatching(/^New match saved: [\d,]+ points\.$/))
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
		["an account without early access", { username: OWNER, early_access: false }],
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

	it("never starts from CM Runs' folder, until the button is pressed", async () => {
		const folder = fakeFolder([matchFile(LATER)])
		idb.set(RUNS_KEY, folder)
		render(tree(ME))
		await settle()
		expect(state()).toBe("off")
		expect(fetching).not.toHaveBeenCalled()
		expect([...idb.keys()]).toEqual([RUNS_KEY])
		// Pressed: the granted folder is taken, with no second picker.
		fireEvent.click(screen.getByRole("button", { name: "start" }))
		await waitFor(() => expect(posts).toHaveLength(1), { timeout: 5000 })
		expect((window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker).not.toHaveBeenCalled()
		// Stop forgets the shared folder only.
		fireEvent.click(screen.getByRole("button", { name: "stop" }))
		await waitFor(() => expect([...idb.keys()]).toEqual([RUNS_KEY]))
	})

	it("leaves CM Runs' folder where it is when both are kept", async () => {
		const runs = fakeFolder([])
		idb.set(RUNS_KEY, runs)
		idb.set(TRIALS_KEY, fakeFolder([matchFile(LATER)]))
		render(tree(ME))
		await waitFor(() => expect(posts).toHaveLength(1), { timeout: 5000 })
		expect(idb.get(RUNS_KEY)).toBe(runs)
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
})
