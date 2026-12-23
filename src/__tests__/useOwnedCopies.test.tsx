import type { ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { useOwnedCopies } from "../hooks/useOwnedCopies"
import { AuthContext, type AuthContextType } from "../services/AuthContext"
import { rosterFetch } from "../services/rosterFetchCalls"
import { rosterKeys } from "../services/rosterQueries"
import type { UserPlannedBanner } from "../types"
import type { OwnedCardRow, Roster } from "../types/roster"

/** Where the odds' owned copies come from, and when the Collection is asked at all. */

vi.mock("../services/rosterFetchCalls", () => ({
	rosterFetch: vi.fn(), rosterPatch: vi.fn(), rosterImport: vi.fn(), rosterClear: vi.fn(),
}))

const card = (support_card: number, limit_break: number, spare_copies: number): OwnedCardRow =>
	({ support_card, limit_break, spare_copies, source: "manual", obtained_at: null })
const roster: Roster = { umas: [], support_cards: [card(1, 0, 0), card(2, 1, 1), card(3, 4, 6)] }

const supportRow = { tempId: 1, banner_support: { id: 5, support_cards: [{ id: 1 }] } } as unknown as UserPlannedBanner
const umaRow = { tempId: 2, banner_uma: { id: 5, umas: [{ id: 1 }] } } as unknown as UserPlannedBanner

function mount({ rows = [supportRow], signedIn = true, profile = null as number | null, cached = false } = {}) {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
	if (cached) client.setQueryData(rosterKeys.all, roster)
	const wrapper = ({ children }: { children: ReactNode }) => (
		<AuthContext.Provider value={{ isLoggedIn: signedIn } as unknown as AuthContextType}>
			<QueryClientProvider client={client}>{children}</QueryClientProvider>
		</AuthContext.Provider>
	)
	return { client, ...renderHook(() => useOwnedCopies(rows, profile), { wrapper }) }
}

beforeEach(() => {
	vi.mocked(rosterFetch).mockReset().mockImplementation(async () => new Response(JSON.stringify(roster), { status: 200 }))
})

describe("useOwnedCopies", () => {
	it("counts the card, its limit breaks and its spares, up to MLB", async () => {
		const { result } = mount()
		await waitFor(() => expect(result.current.of("Support", 1)).toBe(1))
		expect(result.current.of("Support", 2)).toBe(3)
		expect(result.current.of("Support", 3)).toBe(5)
		expect(result.current.of("Support", 99)).toBe(0)
		// An uma sharing a card's id is not that card.
		expect(result.current.of("Uma", 1)).toBe(0)
	})

	it("never asks for a Collection it has no use for", () => {
		mount({ signedIn: false })
		mount({ rows: [umaRow] })
		mount({ rows: [] })
		mount({ profile: 7 })
		expect(rosterFetch).not.toHaveBeenCalled()
	})

	it("starts a plan with separate resources from 0, whatever another page cached", () => {
		const { result } = mount({ profile: 7, cached: true })
		expect(result.current.of("Support", 2)).toBe(0)
	})

	it("keeps a change for the visit, and gives way when the Collection changes", async () => {
		const { result, unmount } = mount({ cached: true })
		act(() => result.current.set("Support", 1, 2))
		expect(result.current.of("Support", 1)).toBe(2)
		expect(result.current.of("Support", 2)).toBe(3)
		// Another page and back: the rows unmount, the number stays.
		unmount()
		expect(mount({ cached: true }).result.current.of("Support", 1)).toBe(2)
		// Another account's box is not touched by it.
		expect(mount({ profile: 7 }).result.current.of("Support", 1)).toBe(0)

		const again = mount({ cached: true })
		act(() => {
			again.client.setQueryData(rosterKeys.all, { umas: [], support_cards: [card(1, 3, 0)] })
		})
		await waitFor(() => expect(again.result.current.of("Support", 1)).toBe(4))
	})
})
