/**
 * Deleting a planned banner and undoing it (services/useDeleteBanner.ts,
 * utils/putBackBanner.ts).
 *
 * The server keeps exactly the rows a save names, makes one for a row with no
 * id, and refuses the WHOLE save over an id it no longer has. So the test's
 * server does the same, and every case asks the one question that matters:
 * after the next save, does it hold the row once, with everything in it?
 */
import { useEffect } from "react"
import { act, render, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { toast } from "sonner"
import { CalculatorProvider } from "../services/CalculatorProvider"
import { useCalculatorData } from "../services/CalculatorContext"
import { initialCalculatorDataFetch, toBannerPayload, userCalculatorDataPatch } from "../services/calculatorFetchCalls"
import { planActivate, planFetch } from "../services/planFetchCalls"
import { setAuthToken } from "../services/authToken"
import { DEFAULT_GUEST_STATS } from "../services/guestMigration"
import { readGuestPlan, writeGuestPlan } from "../services/guestPlanStore"
import { TestQueryProvider } from "../test/TestQueryProvider"
import { putBackBanner, rememberBanner } from "../utils/putBackBanner"
import type { BannerUma, CalculatorContextType, CalculatorData, UserPlannedBanner } from "../types"

vi.mock("../services/calculatorFetchCalls", async (importOriginal) => ({
	...(await importOriginal<typeof import("../services/calculatorFetchCalls")>()),
	initialCalculatorDataFetch: vi.fn(),
	userCalculatorDataPatch: vi.fn(),
}))
vi.mock("../services/planFetchCalls", () => ({
	planActivate: vi.fn(), planCreate: vi.fn(), planDelete: vi.fn(), planFetch: vi.fn(), planRename: vi.fn(), planSetSeparateIncome: vi.fn(),
}))
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }) }))

const toasted = vi.mocked(toast)
const mockedPatch = vi.mocked(userCalculatorDataPatch)

const json = (body: unknown, status = 200): Response => ({ ok: status < 300, status, json: async () => body }) as unknown as Response

const BANNERS = [100, 200, 300].map((id) => ({ id, name: `Banner ${id}` })) as unknown as BannerUma[]

/** The middle row has something in every field a delete could lose. */
const FULL = { number_of_pulls: 140, reserved_copies: 2, note: "stop at one copy", pull_strategy: "carats_only", count_to: "2027-03-01", free_pulls_left: 30 }
const saved = (id: number, banner: BannerUma, rest: object = {}) =>
	({ id, plan: 1, number_of_pulls: 10, reserved_copies: 0, banner_uma: banner, banner_support: null, banner_step_up: null, ...rest }) as unknown as UserPlannedBanner
const ROWS = [saved(1, BANNERS[0]), saved(2, BANNERS[1], FULL), saved(3, BANNERS[2])]

const payload = (rows: UserPlannedBanner[], account: boolean) => ({
	club_rank_data: [], team_trials_rank_data: [], champions_meeting_rank_data: [], league_of_heroes_rank_data: [],
	banner_uma_data: BANNERS, banner_support_data: [], banner_step_up_data: [], events_data: [], champions_meeting_data: [],
	league_of_heroes_event_data: [], banner_timeline_data: [], anniversary_event_data: [], scenario_data: [],
	user_planned_purchase_data: [], user_step_up_selection_data: [], income_ledger: [],
	user_stats_data: account ? { ...DEFAULT_GUEST_STATS } : null,
	user_planned_banner_data: rows,
	user_plans: account ? [{ id: 1, name: "Main plan", is_active: true, updated_at: "" }, { id: 2, name: "What if", is_active: false, updated_at: "" }] : [],
	active_plan_id: account ? 1 : null,
}) as unknown as CalculatorData

/** The server's rows, kept by the rules of replace_user_rows. */
let stored: Record<string, unknown>[] = []
let nextId = 50
function reconcile(rows: Record<string, unknown>[]): Response {
	const left = stored.filter((row) => rows.some((sent) => sent.id === row.id))
	if (rows.some((sent) => sent.id !== undefined && !left.some((row) => row.id === sent.id))) return json({ error: "Banner not found" }, 404)
	stored = rows.map((sent) => ({ ...sent, id: sent.id ?? nextId++ }))
	return json({ message: "ok" })
}

const latest: { current: CalculatorContextType | null } = { current: null }
const Probe = () => {
	const value = useCalculatorData()
	useEffect(() => { latest.current = value })
	return null
}
const ctx = (): CalculatorContextType => latest.current as CalculatorContextType
const load = async (rows: UserPlannedBanner[], account: boolean) => {
	vi.mocked(initialCalculatorDataFetch).mockResolvedValue(json(payload(rows, account)))
	const view = render(<TestQueryProvider><CalculatorProvider><Probe /></CalculatorProvider></TestQueryProvider>)
	await waitFor(() => expect(latest.current?.isLoading).toBe(false))
	return view
}
const remove = (index: number) => act(async () => ctx().deletePlannedBanner(ctx().userPlannedBannerData[index]))
const undo = (call = toasted.mock.calls.length - 1) =>
	act(async () => (toasted.mock.calls[call][1] as unknown as { action: { onClick: () => void } }).action.onClick())
const save = () => act(async () => ctx().saveNow())
const names = () => ctx().userPlannedBannerData.map((row) => row.banner_uma?.name)
const EVERY = ["Banner 100", "Banner 200", "Banner 300"]

beforeEach(() => {
	latest.current = null
	localStorage.clear()
	vi.clearAllMocks()
	let toasts = 0
	toasted.mockImplementation(() => ++toasts)
	stored = toBannerPayload(ROWS) as unknown as Record<string, unknown>[]
	nextId = 50
	mockedPatch.mockImplementation(async (...args) => (args[2] === null ? json({}) : reconcile(args[2] as unknown as Record<string, unknown>[])))
})

/** What the server should hold in the end: the three banners once each, the middle one whole. */
function expectAllStored() {
	expect(stored.map((row) => row.banner_uma)).toEqual([100, 200, 300])
	expect(stored[1]).toMatchObject(FULL)
}

describe("an account's row", () => {
	beforeEach(() => setAuthToken("token"))

	it("goes at once, and says which banner it was", async () => {
		await load(ROWS, true)
		await remove(1)
		expect(names()).toEqual(["Banner 100", "Banner 300"])
		expect(toasted).toHaveBeenCalledWith("Banner deleted", expect.objectContaining({ description: "Banner 200" }))
	})

	it("comes back as the very same row when the delete was never saved", async () => {
		await load(ROWS, true)
		await remove(1)
		await undo()
		expect(ctx().userPlannedBannerData).toEqual(ROWS)
		await save()
		expectAllStored()
		expect(stored.map((row) => row.id)).toEqual([1, 2, 3])
	})

	it("is made again when the autosave had already gone out", async () => {
		await load(ROWS, true)
		await remove(1)
		await save()
		expect(stored).toHaveLength(2)
		await undo()
		expect(names()).toEqual(EVERY)
		await save()
		expectAllStored()
		// And the save after that still finds every row it names.
		await act(async () => ctx().setUserPlannedBannerData((rows) => rows.map((row) => ({ ...row, reserved_copies: 2 }))))
		await save()
		expect(stored.map((row) => [row.banner_uma, row.reserved_copies])).toEqual([[100, 2], [200, 2], [300, 2]])
	})

	it("is there once when that save was still on its way, or failed", async () => {
		for (const outcome of ["slow", "lost"]) {
			stored = toBannerPayload(ROWS) as unknown as Record<string, unknown>[]
			const view = await load(ROWS, true)
			let arrive = () => {}
			const answered = new Promise<void>((resolve) => { arrive = resolve })
			mockedPatch.mockImplementationOnce(async (...args) => {
				await answered
				if (outcome === "lost") throw new Error("offline")
				return reconcile(args[2] as unknown as Record<string, unknown>[])
			})
			await remove(1)
			let first: Promise<void> = Promise.resolve()
			await act(async () => { first = ctx().saveNow() })
			await undo()
			await act(async () => { arrive(); await first })
			await save()
			expectAllStored()
			view.unmount()
		}
	})

	it("keeps Saved from covering the Undo", async () => {
		await load(ROWS, true)
		await remove(1)
		await save()
		expect(toast.success).not.toHaveBeenCalled()
		await undo()
		await save()
		expect(toast.success).toHaveBeenCalledWith("Saved")
	})

	it("can't be put into another plan", async () => {
		vi.mocked(planActivate).mockResolvedValue(json({}))
		vi.mocked(planFetch).mockResolvedValue(json({ plan: { id: 2, name: "What if", is_active: true, updated_at: "" }, user_planned_banner_data: [] }))
		await load(ROWS, true)
		await remove(1)
		await act(async () => { await ctx().switchPlan(2) })
		expect(ctx().activePlanId).toBe(2)
		expect(toast.dismiss).toHaveBeenCalledWith(1)
	})
})

describe("a guest's row", () => {
	it("leaves the device and comes back to it whole", async () => {
		writeGuestPlan(DEFAULT_GUEST_STATS, toBannerPayload(ROWS.map(({ id: _id, ...row }) => row as UserPlannedBanner)), [], [])
		await load([], false)
		const before = readGuestPlan()?.banners
		expect(before).toHaveLength(3)
		await remove(1)
		expect(readGuestPlan()?.banners).toHaveLength(2)
		await undo()
		expect(readGuestPlan()?.banners).toEqual(before)
		expect(mockedPatch).not.toHaveBeenCalled()
	})
})

describe("putBackBanner", () => {
	const local = (tempId: number, banner: BannerUma) => ({ tempId, number_of_pulls: 1, reserved_copies: 0, banner_uma: banner }) as UserPlannedBanner
	const [a, b, c] = BANNERS.map((banner, index) => local(index + 1, banner))
	const put = (rows: UserPlannedBanner[], deleted: ReturnType<typeof rememberBanner>, keepId = true) => {
		if (!deleted) throw new Error("nothing was deleted")
		return putBackBanner(rows, deleted, { keepId, staged: [] })
	}
	const order = (rows: UserPlannedBanner[] | null) => rows?.map((row) => row.banner_uma?.id)

	it("finds its place whichever of two deletes is undone first", () => {
		const first = rememberBanner([a, b, c], a)
		const second = rememberBanner([b, c], b)
		expect(order(put(put([c], second)!, first))).toEqual([100, 200, 300])
		expect(order(put(put([c], first)!, second))).toEqual([100, 200, 300])
		const last = rememberBanner([a, b, c], c)
		expect(order(put([a, b], last))).toEqual([100, 200, 300])
		expect(order(put([], last))).toEqual([300])
	})

	it("never takes a number a newer row was given", () => {
		const added = local(3, { id: 400, name: "New" } as BannerUma)
		const back = put([a, b, added], rememberBanner([a, b, c], c))!
		expect(new Set(back.map((row) => row.tempId)).size).toBe(4)
		const kept = saved(3, BANNERS[2])
		const rows = put([a, b, added], rememberBanner([a, b, kept], kept))!
		expect(new Set(rows.map((row) => row.id ?? row.tempId)).size).toBe(4)
	})

	it("doesn't add a banner that is on the sheet again, or a row already gone", () => {
		expect(put([a, local(9, BANNERS[1]), c], rememberBanner([a, b, c], b))).toBeNull()
		expect(rememberBanner([a, c], b)).toBeNull()
	})
})
