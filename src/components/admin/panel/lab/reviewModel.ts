/**
 * The snapshot as it would be with the Lab's staged cells saved
 * (notes/data-lab-plan.md, PR 9): the stored columns only. What the site
 * WORKS OUT from them (a dated row's effective dates) is not recomputed here,
 * ever: Review takes those from the server's dry run (`dates.rows`), so the
 * browser never becomes a second prediction.
 *
 * Tables and rows the staged cells do not touch are the same objects, so a
 * memo keyed on them holds.
 */

import type { LabCellEdit } from "../../../../services/labChanges"
import type { LabSnapshot } from "../../../../services/labSnapshot"

export function withStaged(snapshot: LabSnapshot, cells: readonly LabCellEdit[]): LabSnapshot {
	if (cells.length === 0) return snapshot
	const byTable = new Map<string, Map<number, LabCellEdit[]>>()
	for (const cell of cells) {
		const rows = byTable.get(cell.resource) ?? new Map<number, LabCellEdit[]>()
		rows.set(cell.id, [...(rows.get(cell.id) ?? []), cell])
		byTable.set(cell.resource, rows)
	}
	return {
		...snapshot,
		tables: snapshot.tables.map((table) => {
			const staged = byTable.get(table.resource)
			if (!staged) return table
			return {
				...table,
				rows: table.rows.map((row) => {
					const edits = staged.get(row.id)
					return edits ? { ...row, ...Object.fromEntries(edits.map((edit) => [edit.field, edit.value])) } : row
				}),
			}
		}),
	}
}
