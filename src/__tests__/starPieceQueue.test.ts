import { describe, expect, it } from "vitest"
import type { StarPieceRow } from "../types"
import {
	goalPieces, inOrder, mergedRows, pieceEstimates, queueOf, rowOf, withGoal, withMark, withMove, withPieces,
	type MarkedUma, type QueueContext, type QueuedUma,
} from "../utils/starPieceQueue"

/** After the reset at 15:00 UTC, so the date in the test is the game's day. */
const at = (day: string) => `${day}T18:00:00.000Z`
const day = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null

describe("pieceEstimates", () => {
	const uma = (id: number, have: number | null, over: Partial<QueuedUma> = {}): QueuedUma => ({
		id, have, goal: 150, at: at("2026-12-30"), opens: "2026-03-26T22:00:00Z", ...over,
	})
	const done = (queue: QueuedUma[], now: string) => {
		const estimates = pieceEstimates(queue, new Date(at(now)))
		return queue.map(({ id }) => day(estimates.get(id)!.done))
	}

	it("holds the day however long ago the count was typed", () => {
		// 112 of 150 is 38 races; the next in line starts the day after, and 96 of 150 is 54 more.
		const queue = [uma(1, 112), uma(2, 96)]
		for (const now of ["2026-12-30", "2026-12-31", "2027-01-04", "2027-02-20"]) {
			expect(done(queue, now)).toEqual(["2027-02-06", "2027-04-01"])
		}
	})

	it("counts the days since into what she has now, one uma a day", () => {
		const estimates = pieceEstimates([uma(1, 146), uma(2, 120)], new Date(at("2027-01-04")))
		expect([estimates.get(1)!.now, estimates.get(2)!.now]).toEqual([150, 121])
	})

	it("takes 140 races from nothing: 11 from the first win, then 139", () => {
		expect(done([uma(1, 0, { at: at("2027-01-01") })], "2027-01-01")).toEqual([day(new Date(Date.UTC(2027, 0, 1 + 140)))])
	})

	it("goes to the next in line while the first isn't out yet, then back", () => {
		const queue = [uma(1, 80, { opens: "2027-01-10T22:00:00Z" }), uma(2, 100)]
		const estimates = pieceEstimates(queue, new Date(at("2026-12-30")))
		const runs = (id: number) => estimates.get(id)!.runs.map((run) => run.map(day))
		// 80, 91 after her first win, then 59 more.
		expect(runs(1)).toEqual([["2027-01-10", "2027-03-11"]])
		expect(runs(2)[0]).toEqual(["2026-12-31", "2027-01-10"])
		expect(runs(2)[1][0]).toBe("2027-03-11")
	})

	it("says nothing without a count, a date or a goal, and gives none of them a day", () => {
		const queue = [uma(1, null), uma(2, 10, { opens: null }), uma(3, 10, { goal: null }), uma(4, 149)]
		expect(done(queue, "2026-12-30")).toEqual([null, null, null, "2026-12-31"])
	})

	it("is done already with enough, and gives no day past its horizon", () => {
		expect(done([uma(1, 150)], "2027-01-04")).toEqual(["2026-12-30"])
		expect(done([uma(1, 0, { goal: 99_999 })], "2026-12-30")).toEqual([null])
	})
})

describe("changes", () => {
	const OUT = "2026-03-26T22:00:00Z"
	const HISHI: MarkedUma = { id: 1, rarity: 3, opens: OUT }
	const DIGITAL: MarkedUma = { id: 2, rarity: 3, opens: OUT }
	const RYAN: MarkedUma = { id: 3, rarity: 1, opens: OUT }
	const costs = { 4: 200, 5: 300 }
	const on = (now: string, ...marked: MarkedUma[]): QueueContext => ({ marked, costs, now: new Date(at(now)) })
	const row = (uma: number, pieces: number | null, typed = "2026-12-30", over: Partial<StarPieceRow> = {}): StarPieceRow => ({
		uma, pieces, pieces_at: pieces === null ? null : at(typed), goal_kind: "unlock", goal: null, ...over,
	})
	const counts = (rows: StarPieceRow[]) => rows.map(({ uma, pieces }) => [uma, pieces])
	const done = (rows: StarPieceRow[], context: QueueContext, uma: number) => day(pieceEstimates(queueOf(rows, context), context.now).get(uma)!.done)

	it("a new order starts from today's counts, not from the day they were typed", () => {
		const moved = withMove([row(1, 100), row(2, 100)], on("2027-01-09", HISHI, DIGITAL), 2, -1)
		expect(counts(moved)).toEqual([[2, 100], [1, 110]])
		expect(moved.every((entry) => entry.pieces_at === at("2027-01-09"))).toBe(true)
	})

	it("a move past either end is no change", () => {
		const rows = [row(1, 100), row(2, 100)]
		expect(withMove(rows, on("2027-01-09", HISHI, DIGITAL), 1, -1)).toBe(rows)
		expect(withMove(rows, on("2027-01-09", HISHI, DIGITAL), 2, 1)).toBe(rows)
	})

	it("a count typed for one uma keeps everyone where they are on the page", () => {
		const context = on("2026-12-30", HISHI, DIGITAL, RYAN)
		const rows = withPieces([], context, 3, 5)
		expect(counts(rows)).toEqual([[1, null], [2, null], [3, 5]])
		expect(inOrder(context.marked, rows)).toEqual([HISHI, DIGITAL, RYAN])
	})

	it("an emptied count goes back to none, and one too long is the longest there is", () => {
		const context = on("2026-12-30", HISHI)
		expect(withPieces([row(1, 40)], context, 1, null)).toEqual([row(1, null)])
		expect(counts(withPieces([], context, 1, 123_456))).toEqual([[1, 99_999]])
	})

	it("each goal is that one step's cost, and a star with none works nothing out", () => {
		const context = on("2026-12-30", HISHI)
		const goal = (rows: StarPieceRow[], given = costs as QueueContext["costs"]) => goalPieces(rowOf(rows, 1), 3, given)
		expect(goal([])).toBe(150)
		expect(goal(withGoal([], context, 1, "star", 4))).toBe(200)
		expect(goal(withGoal([], context, 1, "star", 5))).toBe(300)
		expect(goal(withGoal([], context, 1, "number", 90))).toBe(90)
		expect(goal(withGoal([], context, 1, "star", 4), { 4: null, 5: null })).toBeNull()
		expect(goalPieces(rowOf([], 3), 1, costs)).toBe(25)
	})

	it("unmarked, five days, marked again: she goes on from the day she left, and the days between are not hers", () => {
		const start = [row(1, 100), row(2, 100)]
		// Five races for Hishi Amazon, and then the mark comes off.
		const off = withMark(start, on("2027-01-04", HISHI, DIGITAL), 1, false)
		expect(counts(off)).toEqual([[1, 105], [2, 100]])
		// The five days without her go to Agnes Digital.
		const back = withMark(off, on("2027-01-09", DIGITAL), 1, true)
		expect(counts(back)).toEqual([[1, 105], [2, 105]])
		expect(back[0].pieces_at).toBe(at("2027-01-09"))

		// 45 to go from January 9, and first in line again. Dated January 4 it would read February 18.
		const both = on("2027-01-09", HISHI, DIGITAL)
		expect(done(back, both, 1)).toBe("2027-02-23")
		expect(done(back, both, 2)).toBe("2027-04-09")
		expect(done(back, on("2027-01-20", HISHI, DIGITAL), 1)).toBe("2027-02-23")
	})

	it("marking with no count kept is no change, and an uma with no row gets none", () => {
		const none = [row(1, null)]
		expect(withMark(none, on("2027-01-04", HISHI), 2, true)).toBe(none)
		expect(counts(withMark([row(1, 100)], on("2027-01-04", HISHI, DIGITAL), 2, false))).toEqual([[1, 105]])
	})

	it("an unmarked uma's row keeps its place and its count through everyone else's changes", () => {
		const rows = [row(1, 100), row(3, 7), row(2, 100)]
		const moved = withMove(rows, on("2027-01-09", HISHI, DIGITAL), 2, -1)
		expect(counts(moved)).toEqual([[2, 100], [3, 7], [1, 110]])
		expect(moved[1]).toBe(rows[1])
	})

	it("at sign-in the later count wins, and a mark that came along starts her count again", () => {
		const now = new Date(at("2027-01-09"))
		const account = [row(1, 100, "2026-12-30"), row(2, 60, "2027-01-05"), row(3, 7, "2026-12-01")]
		const device = [row(2, 40, "2027-01-02"), row(1, 120, "2027-01-08"), row(4, null)]
		expect(mergedRows(account, device, new Set([3, 4]), now)).toEqual([
			row(1, 120, "2027-01-08"), row(2, 60, "2027-01-05"), row(3, 7, "2027-01-09"), row(4, null),
		])
	})
})
