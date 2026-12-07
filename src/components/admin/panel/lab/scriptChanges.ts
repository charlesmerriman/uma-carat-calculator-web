/**
 * What a script's answer may become (notes/data-lab-plan.md, PR 10): the
 * trusted half of "a script proposes, the server decides". Everything that
 * comes out of the cage (scriptCage.ts) is UNTRUSTED DATA, so this file takes
 * from a described change only four things, table, record, field and value,
 * and works the rest out itself from the snapshot:
 *
 * - the table must be one the script was given, the record one of its rows
 *   (or one this same run adds), the column one a cell can be typed into;
 * - the value must be the column's kind, in the snapshot's own shape;
 * - the record's name, the stored value (`was`) and the snapshot's `as_of`
 *   are read here, never taken from the script.
 *
 * What it answers is cells for services/labChanges.ts, the same cells the
 * Sheet stages. They are still only staged: Review's dry run runs the admin
 * form on each, and the server's guard refuses anything that is not a create
 * or an update of tier A content.
 */

import { sameLabValue, type LabCellEdit } from "../../../../services/labChanges"
import type { LabTable, LabValue } from "../../../../services/labSnapshot"
import type { CageResult } from "./scriptCage"
import { columnsOf, valueOf, type SheetColumn } from "./sheetModel"

export interface Accepted {
	cells: LabCellEdit[]
	/** One line per change that was not taken, in the screen's words. */
	refused: string[]
}

type Checked = { ok: true; value: LabValue; ref?: boolean } | { ok: false; why: string }

const no = (why: string): Checked => ({ ok: false, why })

/** An untrusted value as a few words for a refusal. Never `String(value)`: a crafted object can make that throw. */
function words(value: unknown): string {
	if (typeof value === "string") return value.slice(0, 60)
	if (typeof value === "number" || typeof value === "boolean") return String(value)
	return "(not a name)"
}
const MOST_TEXT = 20_000

/** One value against its column: the right kind, in the shape the API reads. */
function checkValue(value: unknown, column: SheetColumn, current: LabValue, added: ReadonlyMap<number, number>, tables: ReadonlyMap<string, LabTable>): Checked {
	if (value === null || value === undefined) return { ok: true, value: null }
	switch (column.type) {
		case "text":
		case "textarea":
			return typeof value === "string" && value.length <= MOST_TEXT ? { ok: true, value } : no("needs text")
		case "integer":
			return typeof value === "number" && Number.isInteger(value) ? { ok: true, value } : no("needs a whole number")
		case "number": {
			const figure = typeof value === "number" ? value : typeof value === "string" && /^[+-]?(\d+\.?\d*|\.\d+)$/.test(value.trim()) ? Number(value) : NaN
			if (!Number.isFinite(figure)) return no("needs a number")
			// A decimal crosses as text, a float as a number: follow what the cell holds.
			return { ok: true, value: typeof current === "number" ? figure : (typeof value === "number" ? String(value) : (value as string).trim().replace(/^\+/, "")) }
		}
		case "boolean":
			return typeof value === "boolean" ? { ok: true, value } : no("needs true or false")
		case "date":
			return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(value).getTime()) ? { ok: true, value } : no("needs a date like 2027-05-01")
		case "datetime": {
			// A full instant only: a script that means a day says which time (the runtime's `at`).
			if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return no("needs a date and a time")
			// And it names its zone. "2027-05-01T22:00:00" alone is read on the EDITOR'S clock by `new Date`,
			// so the same script would stage a different instant in Tokyo and in New York.
			if (!/(Z|[+-]\d{2}:?\d{2})$/.test(value)) return no('needs its zone: end it with Z for UTC, or use at("2027/5/1", "22:00:00")')
			const made = new Date(value)
			return Number.isNaN(made.getTime()) ? no("needs a date and a time") : { ok: true, value: made.toISOString().replace(/\.\d{3}Z$/, "Z") }
		}
		case "time":
			return typeof value === "string" && /^\d{2}:\d{2}(:\d{2})?$/.test(value) ? { ok: true, value: value.length === 5 ? `${value}:00` : value } : no("needs a time like 15:00")
		case "choice": {
			const key = typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? String(value) : ""
			const choice = column.choiceValues?.get(key)
			return choice !== undefined && column.choiceValues?.has(key)
				? { ok: true, value: choice }
				: no(`needs one of: ${[...(column.choiceValues?.keys() ?? [])].join(", ")}`)
		}
		case "one": {
			if (typeof value !== "number" || !Number.isInteger(value)) return no("needs a row or its id")
			if (value < 0) {
				const made = added.get(value)
				return made === undefined ? no("points at a new record this script did not add") : { ok: true, value: made, ref: true }
			}
			const other = column.resource ? tables.get(column.resource) : undefined
			// When the other table is held, the row must be in it. A table that is not held is the form's to check.
			return other && !other.rows.some((row) => row.id === value) ? no(`points at #${value}, which is not a row of ${other.label_plural}`) : { ok: true, value }
		}
		default:
			return no("can't be set by a script")
	}
}

/**
 * The cells a run's described changes become. `tables` are the ones the
 * script was given; `firstNewId` is the Lab's next id for a record it adds
 * (labChanges.nextNewId), counted down from there.
 */
export function acceptScript(result: Pick<CageResult, "changes" | "adds">, tables: readonly LabTable[], asOf: number, firstNewId: number): Accepted {
	const byName = new Map(tables.map((table) => [table.resource, table]))
	const columns = new Map(tables.map((table) => [table.resource, new Map(columnsOf(table).filter((column) => !column.worked).map((column) => [column.name, column]))]))
	const refused: string[] = []
	const cells = new Map<string, LabCellEdit>()
	const take = (table: LabTable, id: number, label: string, field: unknown, value: unknown, current: LabValue, was: LabValue, added: ReadonlyMap<number, number>) => {
		const column = typeof field === "string" ? columns.get(table.resource)?.get(field) : undefined
		if (!column) return void refused.push(`${label}: ${table.label_plural} has no column called ${words(field)}`)
		if (!column.editable) return void refused.push(`${label}, ${column.label}: this column can't be changed here`)
		const checked = checkValue(value, column, current, added, byName)
		if (!checked.ok) return void refused.push(`${label}, ${column.label}: ${checked.why}`)
		const key = `${table.resource}:${id}:${column.name}`
		// Set back to what is stored: nothing to stage (and an earlier change of the cell in this run goes).
		if (id > 0 && sameLabValue(checked.value, was)) return void cells.delete(key)
		cells.set(key, {
			resource: table.resource, id, label, field: column.name, fieldLabel: column.label, value: checked.value, was, asOf,
			...(checked.ref ? { ref: true } : {}),
		})
	}

	// The records the run adds: the script's own numbers (-1, -2, ...) become the Lab's.
	const added = new Map<number, number>()
	const adds = result.adds.filter((add) => typeof add.resource === "string" && byName.has(add.resource) && typeof add.id === "number" && Number.isInteger(add.id) && add.id < 0)
	if (adds.length < result.adds.length) refused.push(`${result.adds.length - adds.length} added ${result.adds.length - adds.length === 1 ? "record names" : "records name"} no table that is loaded`)
	adds.forEach((add, index) => added.set(add.id as number, firstNewId - index))
	for (const add of adds) {
		const table = byName.get(add.resource as string) as LabTable
		const id = added.get(add.id as number) as number
		const fields = add.fields && typeof add.fields === "object" && !Array.isArray(add.fields) ? (add.fields as Record<string, unknown>) : {}
		const name = typeof fields.name === "string" && fields.name.trim() ? `: ${fields.name.trim().slice(0, 80)}` : ""
		const label = `New ${table.label}${name}`
		const before = cells.size
		for (const [field, value] of Object.entries(fields)) take(table, id, label, field, value, null, null, added)
		if (cells.size === before) refused.push(`${label}: nothing to add it with`)
	}

	for (const change of result.changes) {
		const table = typeof change.resource === "string" ? byName.get(change.resource) : undefined
		if (!table) {
			refused.push(`A change names a table that is not loaded: ${words(change.resource)}`)
			continue
		}
		const row = typeof change.id === "number" ? table.rows.find((item) => item.id === change.id) : undefined
		if (!row) {
			refused.push(`${table.label_plural}: no row #${words(change.id)}`)
			continue
		}
		const column = typeof change.field === "string" ? columns.get(table.resource)?.get(change.field) : undefined
		const stored = column ? valueOf(row, column) : null
		take(table, row.id, row.label, change.field, change.value, stored, stored, added)
	}
	return { cells: [...cells.values()], refused }
}
