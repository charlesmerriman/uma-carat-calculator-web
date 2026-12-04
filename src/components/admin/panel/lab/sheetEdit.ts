/**
 * Editing the Lab's Sheet, as plain functions (notes/data-lab-plan.md, PR 9):
 * a paste from Google Sheets, fill down, and find and replace, each turned
 * into cells to stage. No React and no DOM: they work on the rows and columns
 * ON SCREEN, in on-screen order (the grid draws only a window of them, so the
 * DOM could not answer), and every typed value goes through `parseCell`.
 *
 * Nothing here saves or even stages: the Sheet hands the cells to
 * services/labChanges.ts, and Review publishes them.
 */

import type { LabCellEdit } from "../../../../services/labChanges"
import type { LabRow, LabValue } from "../../../../services/labSnapshot"
import { parseCell, type NameLookup } from "./cellParse"
import { cellText, valueOf, type LabelLookup, type SheetColumn } from "./sheetModel"

/** One cell to stage: the row, its column and the new value. */
export interface CellChange {
	row: LabRow
	column: SheetColumn
	value: LabValue
}

/** A cell that could not take what was given, in the screen's words. */
export interface CellRefusal {
	row: string
	column: string
	message: string
}

export interface EditOutcome {
	cells: CellChange[]
	/** Cells that landed on a column that can't be typed in. */
	readOnly: number
	/** Pasted cells that fell past the last row or the last column. */
	overflow: number
	refused: CellRefusal[]
}

export interface EditContext {
	labels?: LabelLookup
	names?: NameLookup
	/** What a cell holds now: a staged value, else the stored one. */
	valueAt: (row: LabRow, column: SheetColumn) => LabValue
}

const outcome = (): EditOutcome => ({ cells: [], readOnly: 0, overflow: 0, refused: [] })

/**
 * Clipboard text as rows of cells. Tab-separated, as Google Sheets and Excel
 * copy; a cell holding a tab, a line break or a quote arrives in quotes with
 * its quotes doubled. One trailing line break is the copy's, not a row.
 */
export function parseBlock(text: string): string[][] {
	const rows: string[][] = []
	let row: string[] = []
	let cell = ""
	let quoted = false
	const source = text.replace(/\r\n?/g, "\n")
	for (let at = 0; at < source.length; at += 1) {
		const char = source[at]
		if (quoted) {
			if (char === '"' && source[at + 1] === '"') {
				cell += '"'
				at += 1
			} else if (char === '"') quoted = false
			else cell += char
		} else if (char === '"' && cell === "") quoted = true
		else if (char === "\t") {
			row.push(cell)
			cell = ""
		} else if (char === "\n") {
			row.push(cell)
			rows.push(row)
			row = []
			cell = ""
		} else cell += char
	}
	if (cell !== "" || row.length > 0) {
		row.push(cell)
		rows.push(row)
	}
	return rows
}

function typed(result: EditOutcome, text: string, row: LabRow, column: SheetColumn, context: EditContext): void {
	if (!column.editable) {
		result.readOnly += 1
		return
	}
	const parsed = parseCell(text, column, { current: context.valueAt(row, column), labels: context.labels, names: context.names })
	if (parsed.ok) result.cells.push({ row, column, value: parsed.value })
	else result.refused.push({ row: row.label, column: column.label, message: parsed.message })
}

/**
 * A pasted block laid over the grid from one cell, down and to the right.
 * `rows` and `shown` are what the grid shows, in its order. One copied cell
 * pasted on a selection of several rows fills each of them.
 */
export function pasteBlock(
	block: readonly string[][], rows: readonly LabRow[], shown: readonly SheetColumn[],
	at: { row: number; column: number; lastRow?: number }, context: EditContext,
): EditOutcome {
	const result = outcome()
	const single = block.length === 1 && block[0].length === 1
	const lines = single && at.lastRow !== undefined && at.lastRow > at.row
		? Array.from({ length: at.lastRow - at.row + 1 }, () => block[0])
		: block
	lines.forEach((line, down) => {
		line.forEach((text, across) => {
			const row = rows[at.row + down]
			const column = shown[at.column + across]
			if (!row || !column) result.overflow += 1
			else typed(result, text, row, column, context)
		})
	})
	return result
}

/** The top cell's value copied into each row under it, down to `last`. A copy of the value, not of its text. */
export function fillDown(rows: readonly LabRow[], column: SheetColumn, first: number, last: number, context: EditContext): EditOutcome {
	const result = outcome()
	const top = rows[first]
	if (!top || !column.editable) return result
	const value = context.valueAt(top, column)
	for (let index = first + 1; index <= last && index < rows.length; index += 1) result.cells.push({ row: rows[index], column, value })
	return result
}

/** How many of these rows hold `find` in this column (any case), as the screen writes the cell. */
export function matchesIn(rows: readonly LabRow[], column: SheetColumn, find: string, context: EditContext): LabRow[] {
	const wanted = find.toLowerCase()
	if (wanted === "") return []
	return rows.filter((row) => cellText(context.valueAt(row, column), column, context.labels).toLowerCase().includes(wanted))
}

/** `find` replaced by `replace` in one column, in every row given that holds it (any case). */
export function replaceInColumn(rows: readonly LabRow[], column: SheetColumn, find: string, replace: string, context: EditContext): EditOutcome {
	const result = outcome()
	if (find === "") return result
	const pattern = new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi")
	for (const row of matchesIn(rows, column, find, context)) {
		// A function, so a "$" in the replacement is a dollar sign and not a pattern's group.
		const text = cellText(context.valueAt(row, column), column, context.labels).replace(pattern, () => replace)
		typed(result, text, row, column, context)
	}
	return result
}

/** Cells as the store holds them. `was` is the STORED value, whatever was staged before. */
export function toEdits(cells: readonly CellChange[], resource: string, asOf: number): LabCellEdit[] {
	return cells.map(({ row, column, value }) => ({
		resource,
		id: row.id,
		label: row.label,
		field: column.name,
		fieldLabel: column.label,
		value,
		was: valueOf(row, column),
		asOf,
	}))
}

/** One line on what a paste, a fill or a replace left out, or "" when it left nothing out. */
export function leftOut(result: EditOutcome): string {
	const parts: string[] = []
	if (result.refused.length > 0) {
		const first = result.refused[0]
		parts.push(result.refused.length === 1
			? `${first.row}, ${first.column}: ${first.message}`
			: `${result.refused.length} cells were not taken. The first: ${first.row}, ${first.column}: ${first.message}`)
	}
	if (result.readOnly > 0) parts.push(`${result.readOnly} ${result.readOnly === 1 ? "cell is" : "cells are"} in a column that can't be typed in.`)
	if (result.overflow > 0) parts.push(`${result.overflow} ${result.overflow === 1 ? "cell" : "cells"} fell past the edge of the table.`)
	return parts.join(" ")
}
