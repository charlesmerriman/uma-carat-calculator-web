import type { ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useAccount } from "../services/AuthContext"
import { AuthProvider } from "../services/AuthProvider"
import { getAuthToken, setAuthToken } from "../services/authToken"
import { rosterKeys, useEditRoster, useRoster, useRosterSaving } from "../services/rosterQueries"
import { applyRosterChanges } from "../utils/roster"
import type { Roster, RosterChanges } from "../types/roster"

/**
 * The roster's hooks against a small pretend server that really applies each
 * PATCH, so a test can tell a fetch that waited for the unsent taps from one
 * that passed them. The Collection page's own flows (leaving, importing,
 * "Start over", a refused save) are in CollectionPage.test.tsx.
 *
 * The second half signs out through the real AuthProvider, to see which
 * request leaves first and what token each carried.
 */

/** The server's roster, and every request it got, in order. */
let server: Roster = { umas: [], support_cards: [] }
let requests: string[] = []
/** The same requests with their path and the Authorization header each carried. */
let detailed: Array<{ request: string; authorization: string | undefined }> = []

beforeEach(() => {
	server = { umas: [], support_cards: [] }
	requests = []
	detailed = []
	localStorage.clear()
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init?: RequestInit) => {
			const method = init?.method ?? "GET"
			const path = new URL(String(url), "http://api").pathname
			const authorization = (init?.headers as Record<string, string> | undefined)?.Authorization
			// The account lookup and the logout are AuthProvider's, not the roster's.
			if (path.endsWith("/account")) return new Response(JSON.stringify({ username: "user_a3f9c1", supporter: { is_supporter: false } }), { status: 200 })
			detailed.push({ request: `${method} ${path.slice(path.lastIndexOf("/"))}`, authorization })
			if (path.endsWith("/logout")) return new Response(JSON.stringify({ message: "ok" }), { status: 200 })
			requests.push(method)
			if (method === "PATCH") server = applyRosterChanges(server, JSON.parse(String(init?.body)) as RosterChanges)
			return new Response(JSON.stringify(server), { status: 200 })
		})
	)
})

afterEach(() => {
	vi.unstubAllGlobals()
})

function mount() {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
	const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
	const hooks = renderHook(() => ({ roster: useRoster(true), edit: useEditRoster(() => undefined), saving: useRosterSaving() }), { wrapper })
	return { client, hooks }
}

describe("fetching the roster with taps not sent yet", () => {
	it("saves them first, so the answer still has them", async () => {
		const { client, hooks } = mount()
		await waitFor(() => expect(hooks.result.current.roster.data).toEqual({ umas: [], support_cards: [] }))

		act(() => hooks.result.current.edit({ umas: [{ uma: 42, owned: true, stars: 3 }] }))
		// On screen, saving, and not sent.
		expect(hooks.result.current.roster.data?.umas.map((row) => row.uma)).toEqual([42])
		expect(hooks.result.current.saving).toBe(true)
		expect(requests).toEqual(["GET"])

		// Anything may ask for the roster again: another screen opening, a refetch.
		await act(() => client.refetchQueries({ queryKey: rosterKeys.all }))
		// The tap went first. A GET that passed it would have answered "no umas",
		// and her tile would have flipped back until the next load.
		expect(requests).toEqual(["GET", "PATCH", "GET"])
		expect(hooks.result.current.roster.data?.umas.map((row) => row.uma)).toEqual([42])
		await waitFor(() => expect(hooks.result.current.saving).toBe(false))
		// Nothing left for the timers to send.
		expect(requests).toEqual(["GET", "PATCH", "GET"])
	})
})

describe("signing out with taps not sent yet", () => {
	function mountSignedIn() {
		setAuthToken("a-real-token")
		const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
		const wrapper = ({ children }: { children: ReactNode }) => (
			<AuthProvider>
				<QueryClientProvider client={client}>{children}</QueryClientProvider>
			</AuthProvider>
		)
		return renderHook(() => ({ roster: useRoster(true), edit: useEditRoster(() => undefined), signOut: useAccount().signOut }), { wrapper })
	}

	it("saves them before the logout request, with the token still on the save", async () => {
		const hooks = mountSignedIn()
		await waitFor(() => expect(hooks.result.current.roster.data).toBeDefined())
		detailed = []

		act(() => hooks.result.current.edit({ umas: [{ uma: 42, owned: true, stars: 3 }] }))
		// Straight away: the tap is well inside the second it would have waited.
		await act(() => hooks.result.current.signOut())

		expect(detailed).toEqual([
			{ request: "PATCH /roster", authorization: "Token a-real-token" },
			{ request: "POST /logout", authorization: "Token a-real-token" },
		])
		// The server took the tap, and the device is signed out.
		expect(server.umas.map((row) => row.uma)).toEqual([42])
		expect(getAuthToken()).toBeNull()
	})

	it("sends nothing but the logout with nothing waiting", async () => {
		const hooks = mountSignedIn()
		await waitFor(() => expect(hooks.result.current.roster.data).toBeDefined())
		detailed = []
		await act(() => hooks.result.current.signOut())
		expect(detailed).toEqual([{ request: "POST /logout", authorization: "Token a-real-token" }])
		expect(getAuthToken()).toBeNull()
	})
})
