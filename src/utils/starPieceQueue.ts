/**
 * When each marked uma reaches her Star Piece goal, and every change a player
 * can make to that (notes/legend-look-plan.md, "Star Pieces").
 *
 * THE RULE, from the game's files: a Daily Legend Race costs one Daily Legend
 * Race Ticket and a player can hold one, so there is ONE race a day in total,
 * for one uma. A win gives 1 piece, and her first win 10 more. So the marked
 * umas are a queue: each day's race goes to the first uma in the player's order
 * whose race is out and who is short of her goal.
 *
 * WHY THE DAY HOLDS. Every count carries the moment it was typed, and the days
 * since are played out from there, never from today. Opened that day or five
 * days later, she is ready on the same day. The day is never saved.
 *
 * EVERY CHANGE BRINGS THE COUNTS UP TO NOW FIRST. The past was raced in the old
 * order: replaying it in the new one would hand the uma just moved to the top a
 * month of races she never ran. Marking and unmarking are changes too: an
 * unmarked uma's count stops that day, and marked again she goes on from it,
 * dated the day she came back, so the days between are not hers.
 */

import type { StarPieceGoalKind, StarPieceRow } from "../types/starPieces"

/** The game's day turns at 15:00 UTC. */
const RESET_MS = 15 * 3_600_000
const DAY_MS = 86_400_000
/** What a win gives, and what her first one adds. */
const PER_WIN = 1
const FIRST_WIN = 10
/** About sixteen years. Past it, no day is given. */
const HORIZON_DAYS = 6_000
/** The API's limits for a count and for a goal. */
export const PIECES_MAX = 99_999

/** What it costs to unlock her, by the stars she starts with: the game's own table. */
export const UNLOCK_PIECES: Record<1 | 2 | 3, number> = { 1: 25, 2: 50, 3: 150 }

/** What one step up costs, by the star it reaches. Null isn't offered. From `calculation_constants`. */
export type StarCosts = Record<4 | 5, number | null>

export interface QueuedUma {
	id: number
	/** The count the player typed, or null: nothing is worked out for her. */
	have: number | null
	/** Null when its cost isn't known, which works nothing out either. */
	goal: number | null
	/** When `have` was typed. */
	at: string
	/** When her race comes out. Null: no date yet, so no estimate. */
	opens: string | null
}

export interface PieceEstimate {
	/** What she has by now, or null with no typed count. */
	now: number | null
	/** The day she gets there (its reset), which may be past. Null when it can't be said. */
	done: Date | null
	/** The stretches of days still ahead that are hers, each [first day, day after the last]. */
	runs: [Date, Date][]
}

const raceDay = (at: Date): number => Math.floor((at.getTime() - RESET_MS) / DAY_MS)
const dayStart = (day: number): Date => new Date(day * DAY_MS + RESET_MS)

export function pieceEstimates(queue: QueuedUma[], now: Date): Map<number, PieceEstimate> {
	const today = raceDay(now)
	const runners = queue.map((uma) => ({
		uma,
		count: uma.have,
		typedOn: raceDay(new Date(uma.at)),
		// Her first win is still ahead when her race wasn't out yet, or she had nothing.
		// Someone with pieces from the limited event reads 10 days late, never early.
		firstWin: uma.have === 0 || uma.opens === null || new Date(uma.opens) > new Date(uma.at),
		now: uma.have,
		done: null as number | null,
		runs: [] as [number, number][],
	}))
	const active = runners.flatMap((runner) =>
		runner.count === null || runner.uma.goal === null || runner.uma.opens === null
			? []
			: [{ runner, count: runner.count, goal: runner.uma.goal, opensOn: raceDay(new Date(runner.uma.opens)) }]
	)
	for (const entry of active) if (entry.count >= entry.goal) entry.runner.done = entry.runner.typedOn
	const first = Math.min(today, ...active.map((entry) => entry.runner.typedOn))
	// The day a count was typed is taken as raced: it can read a day late, never early.
	for (let day = first + 1; day <= today + HORIZON_DAYS; day++) {
		const next = active.find(({ runner, opensOn }) => runner.done === null && day > runner.typedOn && day >= opensOn)
		if (next) {
			const { runner } = next
			next.count += PER_WIN + (runner.firstWin ? FIRST_WIN : 0)
			runner.firstWin = false
			if (day > today) {
				const last = runner.runs.at(-1)
				if (last?.[1] === day) last[1] = day + 1
				else runner.runs.push([day, day + 1])
			}
			if (next.count >= next.goal) runner.done = day
		} else if (day > today && active.every(({ runner }) => runner.done !== null)) break
		if (day <= today) for (const entry of active) entry.runner.now = entry.count
	}
	return new Map(
		runners.map(({ uma, now: count, done, runs }) => [
			uma.id,
			{
				now: count,
				done: done === null ? null : dayStart(done),
				runs: runs.map(([from, to]): [Date, Date] => [dayStart(from), dayStart(to)]),
			},
		])
	)
}

/** A marked uma, as the queue needs her. */
export interface MarkedUma {
	id: number
	rarity: 1 | 2 | 3
	opens: string | null
}

/** What a change is made against: who is marked right now, what a star costs, and the moment. */
export interface QueueContext {
	/** In the page's own order, for the ones the player hasn't placed. */
	marked: MarkedUma[]
	costs: StarCosts
	now: Date
}

const blankRow = (uma: number): StarPieceRow => ({ uma, pieces: null, pieces_at: null, goal_kind: "unlock", goal: null })

export const rowOf = (rows: StarPieceRow[], uma: number): StarPieceRow =>
	rows.find((row) => row.uma === uma) ?? blankRow(uma)

/** The pieces a goal stands for, or null when a star's cost isn't known. */
export function goalPieces(row: StarPieceRow, rarity: 1 | 2 | 3, costs: StarCosts): number | null {
	if (row.goal_kind === "unlock") return UNLOCK_PIECES[rarity]
	if (row.goal_kind === "star") return row.goal === 4 || row.goal === 5 ? costs[row.goal] : null
	return row.goal
}

/** The marked umas in the player's order. One she hasn't placed goes last, in the order given. */
export function inOrder<T extends { id: number }>(marked: T[], rows: StarPieceRow[]): T[] {
	const place = new Map(rows.map((row, index) => [row.uma, index]))
	const last = rows.length
	return [...marked].sort((a, b) => (place.get(a.id) ?? last) - (place.get(b.id) ?? last))
}

export function queueOf(rows: StarPieceRow[], { marked, costs, now }: QueueContext): QueuedUma[] {
	return inOrder(marked, rows).map((uma) => {
		const row = rowOf(rows, uma.id)
		return { id: uma.id, have: row.pieces, goal: goalPieces(row, uma.rarity, costs), at: row.pieces_at ?? now.toISOString(), opens: uma.opens }
	})
}

/** Every marked uma's row in the player's order, each count brought up to now. */
function rolled(rows: StarPieceRow[], context: QueueContext): StarPieceRow[] {
	const queue = queueOf(rows, context)
	const estimates = pieceEstimates(queue, context.now)
	return queue.map(({ id, have }) => {
		const row = rowOf(rows, id)
		return have === null ? row : { ...row, pieces: estimates.get(id)!.now, pieces_at: context.now.toISOString() }
	})
}

/** `ordered` put back into `rows`: an unmarked uma's row keeps its place, a new one goes last. */
function putBack(rows: StarPieceRow[], ordered: StarPieceRow[]): StarPieceRow[] {
	const ids = new Set(ordered.map((row) => row.uma))
	let next = 0
	const kept = rows.map((row) => (ids.has(row.uma) ? ordered[next++] : row))
	return [...kept, ...ordered.slice(next)]
}

/** She has `pieces` now (null: no count). */
export function withPieces(rows: StarPieceRow[], context: QueueContext, uma: number, pieces: number | null): StarPieceRow[] {
	return putBack(rows, rolled(rows, context).map((row) => row.uma !== uma ? row : {
		...row,
		pieces: pieces === null ? null : Math.min(pieces, PIECES_MAX),
		pieces_at: pieces === null ? null : context.now.toISOString(),
	}))
}

export function withGoal(rows: StarPieceRow[], context: QueueContext, uma: number, goal_kind: StarPieceGoalKind, goal: number | null): StarPieceRow[] {
	return putBack(rows, rolled(rows, context).map((row) => (row.uma === uma ? { ...row, goal_kind, goal } : row)))
}

/** One place earlier (-1) or later (1). */
export function withMove(rows: StarPieceRow[], context: QueueContext, uma: number, by: -1 | 1): StarPieceRow[] {
	const ordered = rolled(rows, context)
	const from = ordered.findIndex((row) => row.uma === uma)
	const to = from + by
	if (from < 0 || to < 0 || to >= ordered.length) return rows
	;[ordered[from], ordered[to]] = [ordered[to], ordered[from]]
	return putBack(rows, ordered)
}

/**
 * She is about to be marked, or the mark is about to come off. `context.marked`
 * is who was marked until now. The same array back when no count is kept, so
 * there is nothing to save.
 */
export function withMark(rows: StarPieceRow[], context: QueueContext, uma: number, on: boolean): StarPieceRow[] {
	if (rows.every((row) => row.pieces === null)) return rows
	const known = new Set(rows.map((row) => row.uma))
	const next = putBack(rows, rolled(rows, context).filter((row) => known.has(row.uma)))
	if (!on) return next
	return next.map((row) => (row.uma === uma && row.pieces !== null ? { ...row, pieces_at: context.now.toISOString() } : row))
}

/**
 * The device's rows added to the account's at sign-in: where both know an uma,
 * the later count wins. `joined` are the ones whose mark comes from the device:
 * a count the account still held for one of them starts again from now, as it
 * would had the player marked her here.
 */
export function mergedRows(account: StarPieceRow[], device: StarPieceRow[], joined: ReadonlySet<number>, now: Date): StarPieceRow[] {
	const typed = (row: StarPieceRow) => (row.pieces_at === null ? -Infinity : new Date(row.pieces_at).getTime())
	const theirs = new Map(device.map((row) => [row.uma, row]))
	const merged = account.map((row) => {
		const other = theirs.get(row.uma)
		theirs.delete(row.uma)
		if (other && typed(other) > typed(row)) return other
		return joined.has(row.uma) && row.pieces !== null ? { ...row, pieces_at: now.toISOString() } : row
	})
	return [...merged, ...theirs.values()]
}
