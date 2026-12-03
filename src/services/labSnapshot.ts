/**
 * The Lab's one read of the content (backend site_admin/lab.py,
 * notes/data-lab-plan.md): every content table this account may view, held
 * in the browser, so the sheet, the checks and (later) a script work on the
 * whole of the data and ask the server nothing more.
 *
 * - `useLabSnapshot()` is the snapshot without the three big tables (skills,
 *   support cards, umas: nine tenths of the size). `useLabTable(name)` reads
 *   one of those when the sheet opens it.
 * - STALENESS. Every admin write leaves a change-trail row, and the snapshot
 *   carries the newest one's id (`as_of`). `useLabFreshness()` asks the small
 *   route for it once a minute and after this tab's own writes
 *   (siteAdminQueries' afterWrite drops these keys), and reads the snapshot
 *   again when it has moved. So someone else's save shows up without a
 *   megabyte being fetched every minute.
 */

import { useEffect } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { siteAdminFetch } from "./siteAdminFetchCalls"

/** One word for a column's kind (backend codec.field_type's vocabulary). */
export type LabFieldType =
	| "text" | "textarea" | "integer" | "number" | "boolean" | "date" | "datetime" | "time"
	| "choice" | "one" | "many" | "image" | "file" | "json"

/** A stored column. */
export interface LabField {
	name: string
	label: string
	type: LabFieldType
	/** False for a column no admin form sets (an import's, a timestamp). */
	editable: boolean
	/** A foreign key's table, when it is one of the admin's; null for any other. */
	resource?: string | null
	choices?: Array<[string | number | boolean | null, string]>
	/** UmaTL's English: never put into the brief a script hands to an AI tool. */
	translated?: boolean
}

/** A column the site works out (a dated row's effective dates). */
export interface LabComputedField {
	name: string
	label: string
	type: LabFieldType
}

/** What a dated row carries beside its stored columns. */
export interface LabComputed {
	starts: string | null
	ends: string | null
	predicted: boolean
	applied_offset_days: number
	/** A banner window's rule, as the offset pass left it; null with no rule. */
	rule_offset_days?: number | null
	rule_met?: boolean | null
}

/** A value as the change trail writes it: a foreign key is its id, a picture its storage key. */
export type LabValue = string | number | boolean | null | LabValue[] | { [key: string]: LabValue }

export interface LabRow {
	id: number
	/** What the record is called. */
	label: string
	/** The address of the row's own picture, or null. */
	picture: string | null
	computed?: LabComputed | null
	[field: string]: LabValue | LabComputed | undefined
}

export interface LabTable {
	resource: string
	label: string
	label_plural: string
	/** The Library group it is listed under, or null. */
	group: string | null
	count: number
	fields: LabField[]
	computed: LabComputedField[]
	rows: LabRow[]
}

export interface LabSnapshot {
	/** The newest change-trail row's id when this was read. */
	as_of: number
	tables: LabTable[]
	/** Tables this account may view that are not in this answer. */
	left_out: string[]
}

const ROOT = "site-admin"

export const labKeys = {
	all: [ROOT, "lab"] as const,
	snapshot: [ROOT, "lab", "snapshot"] as const,
	table: (resource: string) => [ROOT, "lab", "table", resource] as const,
	asOf: [ROOT, "lab", "as-of"] as const,
}

/** How often the Lab asks whether the data has moved. */
const FRESHNESS_MS = 60_000

/** The snapshot: every content table but the three big ones. */
export function useLabSnapshot() {
	return useQuery({
		queryKey: labKeys.snapshot,
		queryFn: ({ signal }) => siteAdminFetch<LabSnapshot>("lab/snapshot", { signal }),
		// Fresh until `as_of` moves (useLabFreshness), not on a timer.
		staleTime: Infinity,
	})
}

/** One of the big tables, read when the sheet opens it. */
export function useLabTable(resource: string | null) {
	return useQuery({
		queryKey: labKeys.table(resource ?? ""),
		queryFn: async ({ signal }) => {
			const answer = await siteAdminFetch<LabSnapshot>(`lab/snapshot?tables=${encodeURIComponent(resource ?? "")}`, { signal })
			return answer.tables[0] ?? null
		},
		enabled: resource !== null,
		staleTime: Infinity,
	})
}

/**
 * Keeps the snapshot current: asks for the newest change's id, and reads the
 * snapshot again when it is newer than the one held. Mount it once, on the
 * Lab's page.
 */
export function useLabFreshness(): void {
	const queryClient = useQueryClient()
	const snapshot = useLabSnapshot()
	const asOf = useQuery({
		queryKey: labKeys.asOf,
		queryFn: ({ signal }) => siteAdminFetch<{ as_of: number }>("lab/as-of", { signal }),
		refetchInterval: FRESHNESS_MS,
	})
	const held = snapshot.data?.as_of
	const newest = asOf.data?.as_of
	useEffect(() => {
		if (held === undefined || newest === undefined || newest <= held) return
		// Everything read from the old data, the big tables included.
		void queryClient.invalidateQueries({ queryKey: labKeys.snapshot })
		void queryClient.invalidateQueries({ queryKey: [ROOT, "lab", "table"] })
	}, [held, newest, queryClient])
}

/** Read everything again, now (the Lab's own refresh button). */
export function refreshLab(queryClient: ReturnType<typeof useQueryClient>): Promise<void> {
	return queryClient.invalidateQueries({ queryKey: labKeys.all })
}
