import type { ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { rosterKeys, useEditRoster, useRoster, useRosterSaving } from "../services/rosterQueries"
import { applyRosterChanges } from "../utils/roster"
import type { Roster, RosterChanges } from "../types/roster"

/**
 * The roster's hooks against a small pretend server that really applies each
 * PATCH, so a test can tell a fetch that waited for the unsent taps from one
 * that passed them. The Collection page's own flows (leaving, importing,
 * "Start over", a refused save) are in CollectionPage.test.tsx.
 */

/** The server's roster, and every request it got, in order. */
let server: Roster = { umas: [], support_cards: [] }
let requests: string[] = []

beforeEach(() => {
	server = { umas: [], support_cards: [] }
	requests = []
	vi.stubGlobal(
		"fetch",
		vi.fn(async (_url: string, init?: RequestInit) => {
			const method = init?.method ?? "GET"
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
