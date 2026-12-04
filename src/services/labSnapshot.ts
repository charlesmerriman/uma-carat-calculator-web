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
 * - A PAST DAY (PR 15, services/labDay.ts). While one is on, the three reads
 *   ask for `?as_of=<day>` under keys of their own (`labKeys.past`), so the
 *   live answers stay cached beside them. A past answer is made read-only as
 *   it is read (`readOnly`): no column of it is editable, so no tool that
 *   draws it offers to type in it. `{ live: true }` reads now whatever day is
 *   on: X-ray, and the Dates tool's "Moved since".
 */

import { useEffect } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useLabDay } from "./labDay"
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

/** One record that differs between a past day and now. */
export interface LabReplayChange {
	resource: string
	id: number
	label: string
	/** `added`: not there on the day. `removed`: there on the day, gone now. */
	op: "changed" | "added" | "removed"
	fields: string[]
}

/**
 * What a past day's answer says about itself (backend site_admin/lab_replay.py):
 * the day was rebuilt by undoing the change trail, and `gaps` is what the
 * trail could not vouch for.
 */
export interface LabReplay {
	day: string
	/** The instant the day ended, UTC: the answer is the data as it stood then. */
	until: string
	undone: number
	changed: LabReplayChange[]
	changed_total: number
	gaps: {
		/** A field that does not hold what the last recorded change left in it: something wrote it with no record. `field` null: the record went the same way. */
		mismatch: Array<{ resource: string; id: number; label: string; field: string | null }>
		mismatch_total: number
		/** Bulk actions since the day, which do not say what they changed. */
		no_values: Array<{ resource: string; id: number; label: string; action: string; at: string }>
		no_values_total: number
		/** Removed records put back without some columns. */
		partial: Array<{ resource: string; id: number; label: string; missing: string[] }>
		partial_total: number
		/** The constants changed since: the dates use today's factor. */
		constants: boolean
		/** The columns each deploy's import sets again, by table. */
		import_columns: Record<string, string[]>
	}
}

export interface LabSnapshot {
	/** The newest change-trail row's id when this was read. 0 on a past day's answer. */
	as_of: number
	tables: LabTable[]
	/** Tables this account may view that are not in this answer. */
	left_out: string[]
	/** Only on a past day's answer. */
	replay?: LabReplay
}

/** Another dated row, named: an anchor, an offset on the way, a rule's reference. */
export interface LabNamedRow {
	resource: string
	id: number
	label: string
}

/** One offset that reaches a row: an earlier row's number or rule, or its own. */
export interface LabDateStepOffset extends LabNamedRow {
	days: number
	/** It comes from a rule, not a typed number. */
	rule: boolean
}

/**
 * The working behind one predicted row's date, as the functions that made it
 * recorded it (backend lab.py `_steps_json`). Instants are ISO strings.
 */
export interface LabDateSteps {
	/** The newest confirmed row of the same calendar: what the prediction is measured from. */
	anchor: LabNamedRow & { jp_start: string | null; global_start: string | null }
	/** JP days from the anchor's JP start to this row's. */
	jp_days: number
	factor: number
	/** `jp_days` times `factor`. */
	factor_days: number
	/** The anchor's Global start plus `factor_days`: not yet rounded. */
	raw_start: string | null
	raw_end: string | null
	/** The raw time rounded to the daily reset, before any offset: what the offset walk compares. */
	base_start: string | null
	base_end: string | null
	offsets: LabDateStepOffset[]
	/** Every offset added up. */
	offset_days: number
	/** The raw time plus `offset_days`: rounded once, last, into the row's date. */
	shifted_start: string | null
	shifted_end: string | null
	/** The row's own rule as the walk worked it: where the reference stands, where this row does, the difference. */
	rule: { target: string | null; own: string | null; days: number } | null
}

/** One dated row of `GET /site-admin/lab/dates`. */
export interface LabDateRow extends LabNamedRow {
	jp_start: string | null
	jp_end: string | null
	global_start: string | null
	global_end: string | null
	/** Its own schedule offset, in days. */
	offset: number
	/** Its relative offset as stored, or null. */
	rule: (LabNamedRow & { reference_point: "start" | "end"; own_point: "start" | "end"; days: number }) | null
	starts: string | null
	ends: string | null
	predicted: boolean
	applied_offset_days: number
	/** The rule's worked-out number; null when it can't apply or there is none. */
	rule_offset_days: number | null
	rule_met: boolean | null
	/** Null on a confirmed row: nothing is worked out. */
	steps: LabDateSteps | null
}

export interface LabDates {
	as_of: number
	/** Global days for one JP day. */
	factor: number
	/** In calendar order. */
	rows: LabDateRow[]
	/** Only on a past day's answer. */
	replay?: LabReplay
}

const ROOT = "site-admin"

export const labKeys = {
	all: [ROOT, "lab"] as const,
	snapshot: [ROOT, "lab", "snapshot"] as const,
	table: (resource: string) => [ROOT, "lab", "table", resource] as const,
	asOf: [ROOT, "lab", "as-of"] as const,
	dates: [ROOT, "lab", "dates"] as const,
	scripts: [ROOT, "lab", "scripts"] as const,
	/** A past day's reads, apart from the live ones: `what` is "snapshot", "dates" or a big table's name. */
	past: (day: string, what: string) => [ROOT, "lab", "past", day, what] as const,
	/** One team check's result, for one saved text over one read of the data. */
	checkRun: (id: number, updatedAt: string, asOf: number, readAt: number) => [ROOT, "lab", "check-run", id, updatedAt, asOf, readAt] as const,
}

/** How often the Lab asks whether the data has moved. */
const FRESHNESS_MS = 60_000

/** A past day's table as the tools may draw it: no column of it can be typed in. */
function readOnly(table: LabTable): LabTable {
	return { ...table, fields: table.fields.map((field) => (field.editable ? { ...field, editable: false } : field)) }
}

/** The snapshot: every content table but the three big ones. The day on screen's, or now's with `live`. */
export function useLabSnapshot(options?: { live?: boolean }) {
	const onScreen = useLabDay()
	const day = options?.live ? null : onScreen
	return useQuery({
		queryKey: day ? labKeys.past(day, "snapshot") : labKeys.snapshot,
		queryFn: async ({ signal }) => {
			if (!day) return siteAdminFetch<LabSnapshot>("lab/snapshot", { signal })
			const answer = await siteAdminFetch<LabSnapshot>(`lab/snapshot?as_of=${day}`, { signal })
			return { ...answer, tables: answer.tables.map(readOnly) }
		},
		// Fresh until `as_of` moves (useLabFreshness), not on a timer. A past day does not move.
		staleTime: Infinity,
		// A refused day (before the history starts) is refused every time.
		...(day ? { retry: false } : {}),
	})
}

/** One of the big tables, read when the sheet opens it. */
export function useLabTable(resource: string | null) {
	const day = useLabDay()
	return useQuery({
		queryKey: day ? labKeys.past(day, resource ?? "") : labKeys.table(resource ?? ""),
		queryFn: async ({ signal }) => {
			const answer = await siteAdminFetch<LabSnapshot>(`lab/snapshot?tables=${encodeURIComponent(resource ?? "")}${day ? `&as_of=${day}` : ""}`, { signal })
			const table = answer.tables[0] ?? null
			return day && table ? readOnly(table) : table
		},
		enabled: resource !== null,
		staleTime: Infinity,
		...(day ? { retry: false } : {}),
	})
}

/** Every dated row with the working behind its date (the Dates tool, the Overview's factor). */
export function useLabDates(options?: { alwaysFresh?: boolean; live?: boolean }) {
	const onScreen = useLabDay()
	// X-ray (`alwaysFresh`) is outside the Lab and always reads now.
	const day = options?.live || options?.alwaysFresh ? null : onScreen
	return useQuery({
		queryKey: day ? labKeys.past(day, "dates") : labKeys.dates,
		queryFn: ({ signal }) => siteAdminFetch<LabDates>(day ? `lab/dates?as_of=${day}` : "lab/dates", { signal }),
		...(day ? { retry: false } : {}),
		// Fresh until `as_of` moves, like the snapshot.
		staleTime: Infinity,
		// `alwaysFresh` is for a reader OUTSIDE the Lab's page (X-ray): nothing
		// there asks `as-of`, so a change made in the Django admin or by another
		// editor would never arrive. It reads again each time it opens.
		refetchOnMount: options?.alwaysFresh ? "always" : true,
	})
}

/** The newest change's id, and the first past day that can be shown (null: none yet). Asked once a minute. */
export function useLabAsOf() {
	return useQuery({
		queryKey: labKeys.asOf,
		queryFn: ({ signal }) => siteAdminFetch<{ as_of: number; earliest_day?: string | null }>("lab/as-of", { signal }),
		refetchInterval: FRESHNESS_MS,
	})
}

/**
 * Keeps the snapshot current: asks for the newest change's id, and reads the
 * snapshot again when it is newer than the one held. Mount it once, on the
 * Lab's page.
 */
export function useLabFreshness(): void {
	const queryClient = useQueryClient()
	// The LIVE snapshot's stamp, whatever day is on screen: a past answer's is 0 and would always look stale.
	const snapshot = useLabSnapshot({ live: true })
	const asOf = useLabAsOf()
	const held = snapshot.data?.as_of
	const newest = asOf.data?.as_of
	useEffect(() => {
		if (held === undefined || newest === undefined || newest <= held) return
		// Everything read from the old data, the big tables included.
		void queryClient.invalidateQueries({ queryKey: labKeys.snapshot })
		void queryClient.invalidateQueries({ queryKey: [ROOT, "lab", "table"] })
		void queryClient.invalidateQueries({ queryKey: labKeys.dates })
	}, [held, newest, queryClient])
}

/** Read everything again, now (the Lab's own refresh button). */
export function refreshLab(queryClient: ReturnType<typeof useQueryClient>): Promise<void> {
	return queryClient.invalidateQueries({ queryKey: labKeys.all })
}
