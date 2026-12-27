/**
 * "Where a number comes from" (notes/admin-mode-plan.md, PR 16): the trace
 * the editor card shows for a planner row's figures. The calculator's own
 * bridge (TraceBridge, inside the calculator's provider) works it out from
 * the engine's breakdown and puts it here; the card, which mounts outside the
 * provider, reads it. Read-only: the staff member's own plan, on their own
 * screen, nothing fetched about anyone else.
 *
 * A tiny external store, like adminSelection.ts.
 */

import { useSyncExternalStore } from "react"
import type { EventKindNames } from "../../utils/incomeLabels"
import type { IncomeBreakdown } from "../../utils/incomeProjection"

export interface IncomeTrace {
	/** The selection id it answers: a row's index, "monthly", or "day-<instant in ms>". */
	id: string
	title: string
	end: string
	breakdown: IncomeBreakdown
	/** What the kinds of event are called: the card is outside the provider that holds the events. */
	eventKinds?: EventKindNames
	/**
	 * The monthly tiles' trace only: the tiles' own figures, and whether the
	 * breakdown beside them divides down to those figures. They are two sums
	 * over the same primitives (the tiles' has no campaign purchases), so the
	 * card checks instead of trusting, and shows the parts only when they agree.
	 */
	monthly?: { months: number; carats: number; umaTickets: number; supportTickets: number; ssrShards: number; srShards: number; agrees: boolean }
	/** `end` is a UTC midnight (the monthly window's, a chart day's): the card reads its day in UTC. */
	utcDay?: boolean
	/** The records behind the recurring parts: the account's rank rows. */
	clubRankId: number | null
	teamTrialsRankId: number | null
}

let trace: IncomeTrace | null = null
const listeners = new Set<() => void>()

export function publishTrace(next: IncomeTrace | null): void {
	trace = next
	listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

const now = () => trace
const none = () => null

export function useIncomeTrace(): IncomeTrace | null {
	return useSyncExternalStore(subscribe, now, none)
}
