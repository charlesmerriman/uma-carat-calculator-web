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
import type { IncomeBreakdown } from "../../utils/incomeProjection"

export interface IncomeTrace {
	/** The selection id it answers (the row's index). */
	id: string
	title: string
	end: string
	breakdown: IncomeBreakdown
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
