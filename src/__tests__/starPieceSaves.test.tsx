/**
 * How Star Pieces are kept: on the device for a guest, by `PUT /star-pieces`
 * for an account, and from the one to the other at sign-in. A stand-in for the
 * API answers here, version check included, since that check is what stops a
 * tab left open overnight from putting yesterday's counts back.
 */

import { useEffect } from "react"
import { act, cleanup, render, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { toast } from "sonner"
import { CalculatorProvider } from "../services/CalculatorProvider"
import { useCalculatorData } from "../services/CalculatorContext"
import { initialCalculatorDataFetch, userCalculatorDataPatch } from "../services/calculatorFetchCalls"
import { starPiecesPut } from "../services/starPieceFetchCalls"
import { clearAuthToken, setAuthToken } from "../services/authToken"
import { DEFAULT_GUEST_STATS } from "../services/guestMigration"
import { readGuestPlan, writeGuestPlan, writeGuestStarPieces } from "../services/guestPlanStore"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { CalculatorContextType, CalculatorData, StarPieceRow, StarPieces } from "../types"

vi.mock("../services/calculatorFetchCalls", async (importOriginal) => ({
	...(await importOriginal<typeof import("../services/calculatorFetchCalls")>()),
	initialCalculatorDataFetch: vi.fn(),
	userCalculatorDataPatch: vi.fn(),
}))
vi.mock("../services/starPieceFetchCalls", () => ({ starPiecesPut: vi.fn() }))
vi.mock("../services/reloadPage", () => ({ reloadPage: vi.fn() }))
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const put = vi.mocked(starPiecesPut)
const patch = vi.mocked(userCalculatorDataPatch)
const load = vi.mocked(initialCalculatorDataFetch)
const json = (body: unknown, status = 200): Response =>
	({ ok: status < 300, status, json: async () => structuredClone(body) }) as unknown as Response

const row = (uma: number, pieces: number | null, over: Partial<StarPieceRow> = {}): StarPieceRow => ({
	uma, pieces, pieces_at: pieces === null ? null : "2026-12-30T18:00:00.000Z", goal_kind: "unlock", goal: null, ...over,
})

/** The account as the API holds it. Undefined is an API from before Star Pieces. */
let account: StarPieces | undefined
let marks: number[]

const payload = (): CalculatorData => ({
	club_rank_data: [], team_trials_rank_data: [], champions_meeting_rank_data: [], league_of_heroes_rank_data: [],
	banner_uma_data: [], banner_support_data: [], banner_step_up_data: [], champions_meeting_data: [],
	league_of_heroes_event_data: [], banner_timeline_data: [], anniversary_event_data: [], scenario_data: [],
	user_planned_purchase_data: [], user_step_up_selection_data: [], income_ledger: [], user_planned_banner_data: [],
	user_stats_data: { ...DEFAULT_GUEST_STATS }, user_plans: [{ id: 1, name: "Main plan", is_active: true, updated_at: "" }], active_plan_id: 1,
	calculation_constants: { star_pieces_to_star_4: 200, star_pieces_to_star_5: null },
	user_legend_race_mark_data: marks, user_star_piece_data: account,
}) as unknown as CalculatorData

const latest: { current: CalculatorContextType | null } = { current: null }
const Probe = () => {
	const value = useCalculatorData()
	useEffect(() => {
		latest.current = value
	})
	return null
}
const ctx = () => latest.current!
const open = async () => {
	latest.current = null
	render(<TestQueryProvider><CalculatorProvider><Probe /></CalculatorProvider></TestQueryProvider>)
	await waitFor(() => expect(latest.current?.isLoading).toBe(false))
}
/** Type a count for one uma, as the page's field does. */
const type = (uma: number, pieces: number) => act(async () => ctx().changeStarPieces?.((rows) =>
	rows.some((entry) => entry.uma === uma)
		? rows.map((entry) => (entry.uma === uma ? { ...entry, pieces } : entry))
		: [...rows, row(uma, pieces)]))
const counts = (rows: StarPieceRow[] | null | undefined) => rows?.map((entry) => [entry.uma, entry.pieces])
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

beforeEach(() => {
	localStorage.clear()
	sessionStorage.clear()
	vi.clearAllMocks()
	marks = []
	account = { version: 0, rows: [] }
	load.mockImplementation(async () => json(payload()))
	patch.mockResolvedValue(json({ message: "ok" }))
	put.mockImplementation(async (list) => {
		if (list.version !== account!.version) return json({ error: "Moved on.", current: account }, 409)
		account = { version: account!.version + 1, rows: list.rows }
		return json(account)
	})
	vi.useFakeTimers({ shouldAdvanceTime: true })
})
afterEach(() => {
	cleanup()
	vi.useRealTimers()
	clearAuthToken()
})

describe("a guest's Star Pieces", () => {
	beforeEach(() => clearAuthToken())

	it("are kept on the device, come back after a reload, and outlive a plan's save and its clearing", async () => {
		await open()
		await type(1, 112)
		cleanup()

		await open()
		expect(counts(ctx().starPieceRows)).toEqual([[1, 112]])
		await act(async () => ctx().setUserLegendRaceMarkData?.([1]))
		await act(async () => ctx().resetGuestPlan())
		expect(readGuestPlan()).toMatchObject({ legendRaceMarks: [1], starPieces: [row(1, 112)] })
		expect(put).not.toHaveBeenCalled()
		expect(patch).not.toHaveBeenCalled()
	})

	it("another tab's change shows here, and this tab's next one keeps it", async () => {
		await open()
		await type(1, 112)
		writeGuestStarPieces([row(1, 112), row(2, 96)])
		await act(async () => window.dispatchEvent(new StorageEvent("storage", { key: "guestPlan.v1" })))
		await type(1, 113)
		expect(counts(readGuestPlan()?.starPieces)).toEqual([[1, 113], [2, 96]])
	})

	it("are neither offered nor lost while the API doesn't know about them", async () => {
		writeGuestStarPieces([row(1, 112)])
		account = undefined
		await open()
		expect(ctx().starPieceRows).toBeNull()
		await type(1, 5)
		expect(counts(readGuestPlan()?.starPieces)).toEqual([[1, 112]])
	})

	it("a damaged row costs only what is damaged", () => {
		writeGuestPlan(null, [], [], [], [], [], [row(1, 5)])
		const stored = JSON.parse(localStorage.getItem("guestPlan.v1")!)
		stored.starPieces = [
			row(1, 5), row(1, 9), null, { ...row(0, 5) }, { ...row(2, 5), pieces_at: "soon" }, { ...row(3, 5), pieces: -1 },
			row(4, 5, { goal_kind: "star", goal: 6 }), row(5, null, { goal_kind: "number", goal: 90 }),
		]
		localStorage.setItem("guestPlan.v1", JSON.stringify(stored))
		expect(readGuestPlan()?.starPieces).toEqual([row(1, 5), row(2, null), row(3, null), row(4, 5), row(5, null, { goal_kind: "number", goal: 90 })])
	})
})

describe("an account's Star Pieces", () => {
	beforeEach(() => setAuthToken("token"))

	it("go out once for a count typed digit by digit, and never with the plan", async () => {
		account = { version: 4, rows: [row(1, 96)] }
		await open()
		await type(1, 1)
		await type(1, 11)
		await type(1, 112)
		expect(put).not.toHaveBeenCalled()
		await wait(1_000)
		expect(put.mock.calls).toEqual([[{ version: 4, rows: [row(1, 112)] }]])

		await type(1, 113)
		await wait(6_000)
		expect(put.mock.calls[1]).toEqual([{ version: 5, rows: [row(1, 113)] }])
		expect(patch).not.toHaveBeenCalled()
		expect(readGuestPlan()).toBeNull()
	})

	it("a tab left open overnight adds its change to the account's newer counts", async () => {
		account = { version: 4, rows: [row(1, 96), row(2, 40)] }
		await open()
		// Meanwhile, on a phone.
		account = { version: 9, rows: [row(2, 80), row(1, 97), row(3, 0)] }
		await type(1, 120)
		await wait(1_000)

		expect(put).toHaveBeenCalledTimes(2)
		expect(account.version).toBe(10)
		expect(counts(account.rows)).toEqual([[2, 80], [1, 120], [3, 0]])
		expect(counts(ctx().starPieceRows)).toEqual([[2, 80], [1, 120], [3, 0]])
		expect(toast.error).not.toHaveBeenCalled()
	})

	it("a change made while one is on its way goes after it, at the new version", async () => {
		account = { version: 4, rows: [row(1, 96)] }
		await open()
		let answer = (_: Response) => {}
		put.mockImplementationOnce(() => new Promise<Response>((resolve) => { answer = resolve }))
		await type(1, 100)
		await wait(1_000)
		await type(2, 7)
		await wait(1_000)
		expect(put).toHaveBeenCalledTimes(1)

		account = { version: 5, rows: [row(1, 100)] }
		await act(async () => answer(json(account)))
		await wait(1_000)
		expect(put.mock.calls[1]).toEqual([{ version: 5, rows: [row(1, 100), row(2, 7)] }])
	})

	it("one that fails is said, kept on screen and sent with the next", async () => {
		await open()
		put.mockRejectedValueOnce(new Error("offline"))
		await type(1, 100)
		await wait(1_000)
		expect(toast.error).toHaveBeenCalledTimes(1)
		expect(counts(ctx().starPieceRows)).toEqual([[1, 100]])
		await type(2, 7)
		await wait(1_000)
		expect(counts(account?.rows)).toEqual([[1, 100], [2, 7]])
	})

	it("an unsaved change goes out as the app's pages are left", async () => {
		await open()
		await type(1, 100)
		cleanup()
		expect(put).toHaveBeenCalledTimes(1)
	})
})

describe("signing in with Star Pieces on the device", () => {
	beforeEach(() => setAuthToken("token"))

	it("adds them to the account's after the marks, and nothing stays behind", async () => {
		writeGuestPlan(null, [], [], [], [], [1, 3], [row(1, 112), row(2, 10), row(3, null, { goal_kind: "star", goal: 5 })])
		account = { version: 4, rows: [row(2, 60, { pieces_at: "2027-01-02T00:00:00.000Z" })] }
		await open()

		expect(patch.mock.invocationCallOrder[0]).toBeLessThan(put.mock.invocationCallOrder[0])
		// The later count for uma 2 is the account's. No one is offered 5 stars, so that goal isn't sent.
		expect(account.rows).toEqual([row(2, 60, { pieces_at: "2027-01-02T00:00:00.000Z" }), row(1, 112), row(3, null)])
		expect(ctx().starPieceRows).toEqual(account.rows)
		expect(localStorage.getItem("guestPlan.v1")).toBeNull()
	})

	it("merges once more when the account moved on in between", async () => {
		writeGuestStarPieces([row(1, 112)])
		put.mockImplementationOnce(async () => {
			account = { version: 8, rows: [row(9, 3)] }
			return json({ error: "Moved on.", current: account }, 409)
		})
		await open()
		expect(counts(account?.rows)).toEqual([[9, 3], [1, 112]])
	})

	it.each([["a refusal", async () => json({}, 500)], ["no connection", async () => { throw new Error("offline") }]])("%s leaves them on the device, unsaid", async (_, answer) => {
		writeGuestPlan(null, [], [], [], [], [1], [row(1, 112)])
		put.mockImplementation(answer)
		await open()
		expect(readGuestPlan()).toMatchObject({ legendRaceMarks: [], starPieces: [row(1, 112)] })
		expect(toast.error).not.toHaveBeenCalled()
	})

	it("an API that can't take them leaves them on the device", async () => {
		writeGuestStarPieces([row(1, 112)])
		account = undefined
		await open()
		expect(put).not.toHaveBeenCalled()
		expect(readGuestPlan()).toMatchObject({ starPieces: [row(1, 112)] })
	})
})
