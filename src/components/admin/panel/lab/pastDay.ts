/**
 * The Lab's time machine, the parts that are plain functions
 * (notes/data-lab-plan.md, PR 15): what moved between a past day's dates and
 * today's, and what a past day's answer cannot vouch for, as lines to draw.
 *
 * Nothing here works a date out. Both sets of dates are the API's own answers
 * (`GET /site-admin/lab/dates`, with and without `?as_of=`), compared.
 */

import type { LabDateRow, LabReplay } from "../../../../services/labSnapshot"

export interface DateMove {
	resource: string
	id: number
	label: string
	/** `moved`: on both days with different dates. `added`: not there on the day. `removed`: there on the day, gone now. */
	kind: "moved" | "added" | "removed"
	then: { starts: string | null; ends: string | null } | null
	now: { starts: string | null; ends: string | null } | null
}

const keyOf = (row: { resource: string; id: number }) => `${row.resource}:${row.id}`
const when = (row: LabDateRow) => ({ starts: row.starts, ends: row.ends })

/** Every dated row whose worked-out dates differ between the day and now, in the day's calendar order, then the rows added since. */
export function movedSince(then: readonly LabDateRow[], now: readonly LabDateRow[]): DateMove[] {
	const today = new Map(now.map((row) => [keyOf(row), row]))
	const moves: DateMove[] = []
	for (const row of then) {
		const current = today.get(keyOf(row))
		today.delete(keyOf(row))
		if (!current) moves.push({ resource: row.resource, id: row.id, label: row.label, kind: "removed", then: when(row), now: null })
		else if (current.starts !== row.starts || current.ends !== row.ends) {
			// Named as it is called now: that is the record a click opens.
			moves.push({ resource: row.resource, id: row.id, label: current.label, kind: "moved", then: when(row), now: when(current) })
		}
	}
	for (const row of today.values()) moves.push({ resource: row.resource, id: row.id, label: row.label, kind: "added", then: null, now: when(row) })
	return moves
}

export interface GapLine {
	key: string
	/** What the day cannot vouch for, in a sentence. */
	text: string
	/** The records it is about, when it is about records. */
	names: string[]
}

const count = (total: number, one: string, many: string) => (total === 1 ? `1 ${one}` : `${total} ${many}`)

/** A past day's gaps as lines, the ones found from evidence first. Empty when the trail vouches for all of it. */
export function gapLines(replay: LabReplay, nameOf: (resource: string) => string): GapLine[] {
	const { gaps } = replay
	const lines: GapLine[] = []
	if (gaps.mismatch_total > 0) {
		lines.push({
			key: "mismatch",
			text: `${count(gaps.mismatch_total, "value was", "values were")} changed with no record of it, so what is shown for that day may be wrong`,
			names: gaps.mismatch.map((gap) => (gap.field ? `${gap.label}: ${gap.field}` : `${gap.label} (removed with no record)`)),
		})
	}
	if (gaps.no_values_total > 0) {
		lines.push({
			key: "no-values",
			text: `${count(gaps.no_values_total, "bulk action", "bulk actions")} since that day did not record what changed`,
			names: gaps.no_values.map((gap) => `${gap.label}: ${gap.action.replaceAll("_", " ")}`),
		})
	}
	if (gaps.partial_total > 0) {
		lines.push({
			key: "partial",
			text: `${count(gaps.partial_total, "record removed since is", "records removed since are")} shown without some columns`,
			names: gaps.partial.map((gap) => `${gap.label}: ${gap.missing.join(", ")}`),
		})
	}
	if (gaps.constants) lines.push({ key: "constants", text: "The constants changed since that day. These dates use today's prediction factor", names: [] })
	const imported = Object.keys(gaps.import_columns)
	if (imported.length > 0) {
		lines.push({
			key: "import",
			text: "Columns filled from the game files are as the last deploy left them, whatever the day",
			names: imported.map((resource) => `${nameOf(resource)}: ${gaps.import_columns[resource].join(", ")}`),
		})
	}
	return lines
}
