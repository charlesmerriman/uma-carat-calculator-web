/**
 * The umas a player marked on Legend Races, in their order, each with her Star
 * Pieces, her goal and the day she is ready, and every way to change them. The
 * rules are utils/starPieceQueue.ts; how a change is saved is
 * services/useStarPieceRows.ts.
 */

import { useMemo } from "react"
import { useCalculatorData } from "../services/CalculatorContext"
import type { DailyLegendRaceUma, StarPieceGoalKind, StarPieceRow } from "../types"
import type { RaceBatch } from "../utils/dailyLegendRaces"
import {
	goalPieces, inOrder, pieceEstimates, queueOf, rowOf, withGoal, withMark, withMove, withPieces,
	type PieceEstimate, type QueueContext, type StarCosts,
} from "../utils/starPieceQueue"
import { useLegendRaceMarks } from "./useLegendRaceMarks"

export interface MarkedLine {
	uma: DailyLegendRaceUma
	batch: RaceBatch
	row: StarPieceRow
	/** Her goal in pieces. Null when a star's cost isn't known any more. */
	goal: number | null
	estimate: PieceEstimate
}

export interface StarPieceActions {
	costs: StarCosts
	setPieces: (uma: number, pieces: number | null) => void
	setGoal: (uma: number, kind: StarPieceGoalKind, goal: number | null) => void
	move: (uma: number, by: -1 | 1) => void
}

const NO_ROWS: StarPieceRow[] = []

export function useStarPieces(batches: RaceBatch[], now: Date, refresh: () => void) {
	const { starPieceRows = null, changeStarPieces, calculationConstants } = useCalculatorData()
	const { marked, toggle } = useLegendRaceMarks()
	const rows = starPieceRows ?? NO_ROWS
	const star4 = calculationConstants?.star_pieces_to_star_4 ?? null
	const star5 = calculationConstants?.star_pieces_to_star_5 ?? null
	const costs = useMemo((): StarCosts => ({ 4: star4, 5: star5 }), [star4, star5])

	const umas = useMemo(
		() => batches.flatMap((batch) =>
			batch.umas.filter((uma) => marked.has(uma.id)).map((uma) => ({ id: uma.id, rarity: uma.rarity, opens: batch.release.start_date, uma, batch }))),
		[batches, marked]
	)
	const lines = useMemo((): MarkedLine[] => {
		const estimates = pieceEstimates(queueOf(rows, { marked: umas, costs, now }), now)
		return inOrder(umas, rows).map(({ id, uma, batch }) => {
			const row = rowOf(rows, id)
			return { uma, batch, row, goal: goalPieces(row, uma.rarity, costs), estimate: estimates.get(id)! }
		})
	}, [umas, rows, costs, now])

	return useMemo(() => {
		const change = (edit: (rows: StarPieceRow[], context: QueueContext) => StarPieceRow[]) => {
			// The moment of the change, which the page's own clock may be hours behind.
			const context = { marked: umas, costs, now: new Date() }
			changeStarPieces?.((current) => edit(current, context))
			refresh()
		}
		const actions: StarPieceActions | null = starPieceRows === null || !changeStarPieces ? null : {
			costs,
			setPieces: (uma, pieces) => change((current, context) => withPieces(current, context, uma, pieces)),
			setGoal: (uma, kind, goal) => change((current, context) => withGoal(current, context, uma, kind, goal)),
			move: (uma, by) => change((current, context) => withMove(current, context, uma, by)),
		}
		return {
			lines,
			marked,
			actions,
			// Null when the API can't keep marks: no flag is offered.
			toggle: toggle && ((uma: number) => {
				if (actions) change((current, context) => withMark(current, context, uma, !marked.has(uma)))
				toggle(uma)
			}),
		}
	}, [umas, lines, marked, toggle, costs, starPieceRows, changeStarPieces, refresh])
}
