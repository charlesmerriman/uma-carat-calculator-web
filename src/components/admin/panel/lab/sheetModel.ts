/**
 * The Lab's sheet, as plain functions (notes/data-lab-plan.md, PR 3): which
 * columns a table has, what a cell says, and the rows after a search, a
 * filter and a sort. No React and no DOM, so the same functions feed the
 * grid, "Copy for Sheets" and the CSV download, and a test reads them
 * directly.
 *
 * A column is either STORED (a field of the record) or WORKED OUT by the site
 * (a dated row's effective dates, from the API's `computed`). The sheet shows
 * both and marks the second kind, because the question it answers most is
 * "is this what was typed, or what the site made of it?".
 */

import type { LabComputed, LabFieldType, LabRow, LabTable, LabValue } from "../../../../services/labSnapshot"
import { formatDate, formatSheetsDate, formatTime } from "../../../../utils/dateFormat"

export interface SheetColumn {
	/** Unique in the table: a field's name, or `=name` for a worked-out column. */
	key: string
	name: string
	label: string
	/** The heading's words: the label without what the column's cells already say. */
	heading: string
	type: LabFieldType
	/** Worked out by the site, not stored. */
	worked: boolean
	/** A foreign key's table, when the snapshot may hold it. */
	resource?: string | null
	choices?: Map<string, string>
	/** Each choice's stored value by its text form, so a typed choice goes back in its own type. */
	choiceValues?: Map<string, LabValue>
	/** Can be typed in (PR 9): the table's admin form takes it, and it is a kind a cell can hold. */
	editable: boolean
	/** In rem. Fixed, so the grid does not reflow as rows scroll in and out. */
	width: number
}

/** A row's name by table and id, for a foreign key's cell. */
export type LabelLookup = (resource: string, id: number) => string | undefined

const WIDTHS: Record<LabFieldType, number> = {
	text: 12, textarea: 16, integer: 6, number: 6.5, boolean: 5.5, date: 6.5, datetime: 7, time: 6,
	choice: 9, one: 13, many: 12, image: 12, file: 12, json: 14,
}

/** The kinds a cell can be typed into. Pictures, files, lists and raw JSON are edited on the record. */
export const TYPED: ReadonlySet<LabFieldType> = new Set([
	"text", "textarea", "integer", "number", "boolean", "date", "datetime", "time", "choice", "one",
])

const NUMERIC: ReadonlySet<LabFieldType> = new Set(["integer", "number"])

/** Day counts that move a date: drawn signed ("+3", "-5"). */
const OFFSET_NAMES: ReadonlySet<string> = new Set([
	"schedule_offset_days", "applied_offset_days", "rule_offset_days", "offset_relative_days", "offset_days",
])

/**
 * A heading is narrower than its label: "JP start date" heads a column of
 * dates and "Schedule offset (days)" a column of day counts, so the unit is
 * dropped there and kept everywhere the label is read in full (Columns, the
 * heading's tooltip, a copy, a download).
 */
function headingOf(label: string): string {
	return label.replace(/ date$/i, "").replace(/ \(days\)$/i, "")
}

export function isNumeric(column: SheetColumn): boolean {
	return NUMERIC.has(column.type)
}

/** A table's columns: every stored field, then what the site works out. */
export function columnsOf(table: LabTable): SheetColumn[] {
	const stored = table.fields.map((field): SheetColumn => ({
		key: field.name,
		name: field.name,
		label: field.label,
		heading: headingOf(field.label),
		type: field.type,
		worked: false,
		resource: field.resource,
		choices: field.choices ? new Map(field.choices.map(([value, label]) => [String(value), label])) : undefined,
		choiceValues: field.choices ? new Map(field.choices.map(([value]) => [String(value), value as LabValue])) : undefined,
		editable: field.editable && TYPED.has(field.type),
		width: OFFSET_NAMES.has(field.name) ? 7.5 : WIDTHS[field.type],
	}))
	const worked = table.computed.map((field): SheetColumn => ({
		key: `=${field.name}`,
		name: field.name,
		// The site's word for the two states, as the Library's chips say them.
		label: field.name === "predicted" ? "Status" : field.label,
		heading: field.name === "predicted" ? "Status" : headingOf(field.label),
		type: field.type,
		worked: true,
		editable: false,
		// A worked-out date reads as a day: its time is always the daily reset.
		width: field.name === "predicted" ? 7.75 : field.type === "datetime" ? 6.25 : WIDTHS[field.type],
	}))
	return [...stored, ...worked]
}

/**
 * The columns shown before anyone chooses: everything a person scans a table
 * for. Left out, and one tick away in Columns: the record's name (the frozen
 * first column already says it), long text, raw JSON, storage keys, source
 * links and bookkeeping stamps.
 *
 * A calendar (a table with worked-out dates) starts narrower still, on the
 * question it is opened for: the dates typed, the offset, and the dates the
 * site makes of them, side by side in one screen's width. Its categories and
 * its rule's four columns are in Columns.
 */
export function defaultColumns(columns: readonly SheetColumn[]): string[] {
	const quiet = new Set<LabFieldType>(["textarea", "json", "image", "file", "many"])
	if (columns.some((column) => column.worked)) {
		quiet.add("choice")
		quiet.add("one")
	}
	return columns
		.filter((column) => column.worked || !(
			quiet.has(column.type)
			|| column.name === "offset_relative_days"
			|| column.name === "name"
			|| column.name.endsWith("_link")
			|| column.name.endsWith("_confirmed_at")
			|| column.name.endsWith("_notes")
		))
		.map((column) => column.key)
}

/** A cell's raw value. */
export function valueOf(row: LabRow, column: SheetColumn): LabValue {
	if (column.worked) {
		const computed = row.computed
		if (!computed) return null
		return (computed[column.name as keyof LabComputed] ?? null) as LabValue
	}
	return (row[column.name] ?? null) as LabValue
}

/**
 * Whether an instant sits on the Global server's daily reset: 22:00:00 UTC
 * (every window's start) or 21:59:59 UTC (every window's end). Nearly every
 * stored date does, so the sheet draws the day alone for those and the time
 * only for the odd one out, which is then the thing to look at.
 */
export function onDailyReset(value: string): boolean {
	const date = new Date(value)
	if (Number.isNaN(date.getTime())) return false
	const [hours, minutes, seconds] = [date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds()]
	return (hours === 22 && minutes === 0 && seconds === 0) || (hours === 21 && minutes === 59 && seconds === 59)
}

/** A signed whole or two-place number: an offset reads "+3", "-5", "0". */
function signed(value: number): string {
	return value > 0 ? `+${value}` : String(value)
}

/** What a cell says. "" for an empty one (the grid draws its own dash). */
export function cellText(value: LabValue, column: SheetColumn, labels?: LabelLookup): string {
	if (value === null || value === undefined || value === "") return ""
	switch (column.type) {
		case "boolean":
			return value ? "Yes" : "No"
		case "date":
			return formatDate(String(value))
		case "datetime": {
			const text = String(value)
			// A worked-out date is a day; a stored one keeps the time that was typed.
			return column.worked ? formatDate(text) : `${formatDate(text)} ${formatTime(text)}`.trim()
		}
		case "choice":
			return column.choices?.get(String(value)) ?? String(value)
		case "one": {
			const name = column.resource && typeof value === "number" ? labels?.(column.resource, value) : undefined
			return name ?? `#${String(value)}`
		}
		case "many":
			return Array.isArray(value) ? value.map((item) => `#${String(item)}`).join(", ") : String(value)
		case "json":
			return JSON.stringify(value)
		case "integer":
		case "number":
			return OFFSET_NAMES.has(column.name) && typeof value === "number" ? signed(value) : String(value)
		default:
			return String(value)
	}
}

export type StateFilter = "all" | "predicted" | "confirmed"

export interface SheetView {
	/** Matched against the record's name and every shown cell. */
	search: string
	/** Per column key: the cell must contain this. */
	filters: Readonly<Record<string, string>>
	state: StateFilter
	sort: { key: string; descending: boolean } | null
}

/** Whether a table's rows carry dates the site works out. */
export function isDated(table: LabTable): boolean {
	return table.computed.length > 0
}

function compare(a: LabValue, b: LabValue): number {
	// Empty cells last, whichever way the column is sorted.
	if (typeof a === "number" && typeof b === "number") return a - b
	if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b)
	return String(a).localeCompare(String(b), undefined, { numeric: true })
}

function isEmpty(value: LabValue): boolean {
	return value === null || value === undefined || value === ""
}

/**
 * The rows the sheet shows, in order. `shown` are the columns on screen:
 * the search reads only what a person can see.
 */
export function viewRows(
	table: LabTable, columns: readonly SheetColumn[], shown: readonly SheetColumn[], view: SheetView, labels?: LabelLookup,
): LabRow[] {
	const wanted = view.search.trim().toLowerCase()
	const filters = Object.entries(view.filters)
		.map(([key, text]) => [columns.find((column) => column.key === key), text.trim().toLowerCase()] as const)
		.filter((pair): pair is readonly [SheetColumn, string] => pair[0] !== undefined && pair[1] !== "")
	let rows = table.rows.filter((row) => {
		if (view.state !== "all") {
			const predicted = row.computed?.predicted
			// A row with no date at all is neither.
			if (!row.computed?.starts || predicted !== (view.state === "predicted")) return false
		}
		for (const [column, text] of filters) {
			if (!cellText(valueOf(row, column), column, labels).toLowerCase().includes(text)) return false
		}
		if (wanted === "") return true
		if (row.label.toLowerCase().includes(wanted)) return true
		return shown.some((column) => cellText(valueOf(row, column), column, labels).toLowerCase().includes(wanted))
	})
	const sort = view.sort
	if (sort) {
		const column = columns.find((item) => item.key === sort.key)
		const direction = sort.descending ? -1 : 1
		// Sorted on the raw value (an ISO date sorts as a date), names on the name.
		rows = [...rows].sort((left, right) => {
			if (!column) return direction * left.label.localeCompare(right.label, undefined, { numeric: true })
			const a = valueOf(left, column)
			const b = valueOf(right, column)
			if (isEmpty(a) || isEmpty(b)) return Number(isEmpty(a)) - Number(isEmpty(b))
			return direction * compare(a, b)
		})
	}
	return rows
}

/** The key the frozen first column sorts by. */
export const NAME_KEY = "#name"

/** A cell as written out to a spreadsheet: `cellText`, but dates as YYYY-MM-DD (toDelimited). */
function sheetsText(value: LabValue, column: SheetColumn, labels?: LabelLookup): string {
	if (value === null || value === undefined || value === "") return ""
	if (column.type === "date") return formatSheetsDate(String(value))
	// A worked-out date is a day; a stored one keeps its time, as on screen.
	if (column.type === "datetime") return formatSheetsDate(String(value), !column.worked)
	return cellText(value, column, labels)
}

function quote(text: string, separator: string): string {
	// A tab-separated paste into Google Sheets needs no quotes unless the cell
	// itself holds a tab or a line break; a CSV quotes commas and quotes too.
	const risky = separator === "\t" ? /[\t\n\r]/ : /[",\n\r]/
	return risky.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/**
 * Rows as text, a heading line first: tab-separated for the clipboard
 * ("Copy for Sheets"), comma-separated for a file. What is written is what
 * the grid shows, so a paste lands as the screen read, with two exceptions
 * for the spreadsheet's sake (Daptrius, 2026-12-04):
 * - dates are written YYYY-MM-DD, which Sheets reads as a date in any
 *   locale, instead of the grid's YYYY/M/D (same day, same zone);
 * - `withName: false` leaves the Name column out, so "ƒ Starts, ƒ Ends"
 *   pastes as two clean columns. The grid keeps its frozen Name either way.
 */
export function toDelimited(
	rows: readonly LabRow[], shown: readonly SheetColumn[], separator: "\t" | ",", labels?: LabelLookup,
	{ withName = true }: { withName?: boolean } = {},
): string {
	const name = (text: string) => (withName ? [text] : [])
	const lines = [[...name("Name"), ...shown.map((column) => column.label)]]
	for (const row of rows) {
		lines.push([...name(row.label), ...shown.map((column) => sheetsText(valueOf(row, column), column, labels))])
	}
	return lines.map((line) => line.map((cell) => quote(cell, separator)).join(separator)).join("\n")
}

/**
 * Which rows a scroller draws: fixed-height rows make this arithmetic, so the
 * sheet needs no windowing library (the plan named TanStack Virtual; every
 * row here is one height, which is the easy case).
 */
export function windowOf(scrollTop: number, viewport: number, rowHeight: number, count: number, overscan = 8) {
	const first = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan)
	const last = Math.min(count, Math.ceil((scrollTop + viewport) / rowHeight) + overscan)
	return { first, last, before: first * rowHeight, after: Math.max(0, count - last) * rowHeight }
}
