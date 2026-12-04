/*
 * What a Lab script can call (notes/data-lab-plan.md, PR 10). This file is
 * NOT part of the app: it is sent as TEXT into the cage's Worker
 * (scriptCage.ts, imported `?raw`), where the editor's script runs after it.
 * So it is plain JavaScript with no imports, and everything it defines is a
 * global the script can use.
 *
 * It can only DESCRIBE a change. `row.set` and `add` write to two lists; the
 * lists, the log and the shown tables are posted out once, when the script
 * ends. The page treats all of it as untrusted (scriptChanges.ts checks every
 * change against the snapshot before anything is staged), so nothing here is
 * a safety check: the cage's frame and its content security policy are.
 */
"use strict"

const __out = { logs: [], tables: [], changes: [], adds: [], flags: [], error: null }
const __tables = new Map()
/** Which table each row came from, for `flag`. */
const __rowTables = new WeakMap()
const __MAX_LOGS = 500
const __MAX_ROWS = 500
const __MAX_FLAGS = 2000
let __nextNew = -1
/**
 * "check" when the page runs this as a check. It only words the refusals
 * below for the author: a script shares this scope and could set it back.
 * What makes a check read-only is the PAGE, which asked for a check and so
 * never looks at `changes` or `adds` (scriptChecks.ts).
 */
let __mode = "script"
const __READ_ONLY = "A check only reads. Report a row with flag(row, \"why\")."

function __text(value) {
	if (typeof value === "string") return value
	if (value instanceof Date) return value.toISOString()
	if (value && typeof value === "object" && typeof value.label === "string" && "id" in value) return value.label
	try {
		return typeof value === "object" && value !== null ? JSON.stringify(value) : String(value)
	} catch (error) {
		return String(value)
	}
}

/** A value as the site stores it: a row becomes its id, a Date an ISO instant. */
function __plain(value) {
	if (value instanceof Date) return value.toISOString().replace(/\.\d{3}Z$/, "Z")
	if (value && typeof value === "object" && !Array.isArray(value) && "id" in value && typeof value.set === "function") return value.id
	return value === undefined ? null : value
}

function __row(table, source) {
	const row = {}
	for (const key of Object.keys(source)) {
		if (key === "computed" || key === "picture") continue
		row[key] = source[key]
	}
	// What the site works out (read-only): predicted, starts, ends and the rest.
	if (source.computed) for (const key of Object.keys(source.computed)) if (!(key in row)) row[key] = source.computed[key]
	Object.defineProperty(row, "set", {
		enumerable: false,
		value(fields) {
			if (__mode === "check") throw new Error(__READ_ONLY)
			if (!fields || typeof fields !== "object") throw new Error("set() takes fields, like row.set({ schedule_offset_days: 3 })")
			for (const field of Object.keys(fields)) {
				const value = __plain(fields[field])
				const before = row[field] === undefined ? null : row[field]
				if (row.id < 0) {
					const added = __out.adds.find((item) => item.id === row.id)
					if (added) added.fields[field] = value
				} else {
					__out.changes.push({ resource: table.resource, id: row.id, field, value, before, label: row.label })
				}
				row[field] = value
			}
			return row
		},
	})
	__rowTables.set(row, table.resource)
	return row
}

function __find(name) {
	const wanted = String(name).trim().toLowerCase()
	const table = __tables.get(wanted)
	if (table) return table
	const known = [...new Set([...__tables.values()].map((item) => item.label_plural))].join(", ")
	throw new Error(`No table called "${name}" is loaded. Loaded: ${known}`)
}

/** Every row of a table, named as the Sheet names it ("Banner timelines"). */
function table(name) {
	return __find(name).rowObjects
}

/** A new record. Staged like a change; saved only from Review. */
function add(name, fields) {
	if (__mode === "check") throw new Error(__READ_ONLY)
	const found = __find(name)
	const id = __nextNew
	__nextNew -= 1
	__out.adds.push({ resource: found.resource, id, fields: {} })
	const row = __row(found, { id, label: `New ${found.label}` })
	found.rowObjects.push(row)
	row.set(fields || {})
	if (typeof row.name === "string" && row.name) row.label = row.name
	return row
}

/** The changes staged so far, as rows to `show`. */
function changes() {
	return [
		...__out.changes.map((item) => ({ record: item.label, field: item.field, before: item.before, after: item.value })),
		...__out.adds.map((item) => ({ record: "New record", field: Object.keys(item.fields).join(", "), before: null, after: JSON.stringify(item.fields) })),
	]
}

/** Report a row as wrong, with one line on why. What a check is for; a script can use it too. */
function flag(row, why) {
	const resource = row && typeof row === "object" ? __rowTables.get(row) : undefined
	if (!resource) throw new Error("flag() takes a row from table(), like flag(banner, \"ends before it starts\")")
	if (__out.flags.length < __MAX_FLAGS) __out.flags.push({ resource, id: row.id, why: why === undefined ? "" : __text(why).slice(0, 500) })
}

function log(...parts) {
	if (__out.logs.length < __MAX_LOGS) __out.logs.push(parts.map(__text).join(" ").slice(0, 2000))
}

/** Print rows (objects) as a table under the script. */
function show(rows, title) {
	const list = Array.isArray(rows) ? rows : [rows]
	const columns = []
	for (const row of list.slice(0, __MAX_ROWS)) {
		for (const key of Object.keys(row && typeof row === "object" ? row : { value: row })) if (!columns.includes(key) && columns.length < 30) columns.push(key)
	}
	__out.tables.push({
		title: title === undefined ? "" : String(title).slice(0, 200),
		columns,
		total: list.length,
		rows: list.slice(0, __MAX_ROWS).map((row) => columns.map((key) => {
			const value = row && typeof row === "object" ? row[key] : row
			return value === null || value === undefined ? "" : __text(value).slice(0, 500)
		})),
	})
}

/** Pasted text as rows of cells: one line a row, cells split by a tab or by two or more spaces. */
function rows(text) {
	return String(text).split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => line.split(/\t|\s{2,}/).map((cell) => cell.trim()))
}

/** A date from text ("2027/5/1", "2027-05-01", an ISO instant) or a Date. */
function date(value) {
	if (value instanceof Date) return new Date(value.getTime())
	const text = String(value).trim()
	const day = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(text)
	const made = day ? new Date(Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3]))) : new Date(text)
	if (Number.isNaN(made.getTime())) throw new Error(`Not a date: ${text}`)
	return made
}

/** A day at a UTC time of day: at("2027/5/1", "22:00:00"). A date-and-time field needs both. */
function at(value, clock) {
	const made = date(value)
	const parts = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(clock).trim())
	if (!parts) throw new Error(`Not a time: ${clock}. Write it like 22:00:00`)
	made.setUTCHours(Number(parts[1]), Number(parts[2]), Number(parts[3] || 0), 0)
	return made
}

/** A date moved by whole days, keeping its time (UTC). */
function addDays(value, count) {
	const made = date(value)
	made.setUTCDate(made.getUTCDate() + Number(count))
	return made
}

/** Days from `start` to `end`, as a spreadsheet's DAYS(end, start). */
function DAYS(end, start) {
	return (date(end).getTime() - date(start).getTime()) / 86400000
}
const days = (start, end) => DAYS(end, start)
const ROUND = (value, places = 0) => Math.round(Number(value) * 10 ** places) / 10 ** places
const SUM = (...values) => values.flat(Infinity).reduce((total, value) => total + (Number(value) || 0), 0)
const IF = (test, yes, no) => (test ? yes : no)

/** Called by the cage's last line with the editor's script as a function. */
function __run(script, mode) {
	__mode = mode === "check" ? "check" : "script"
	self.onmessage = async (event) => {
		self.onmessage = null
		try {
			for (const item of event.data.tables) {
				const entry = { resource: item.resource, label: item.label, label_plural: item.label_plural, rowObjects: [] }
				entry.rowObjects = item.rows.map((row) => __row(entry, row))
				for (const name of [item.resource, item.label, item.label_plural]) __tables.set(String(name).toLowerCase(), entry)
			}
			await script()
		} catch (error) {
			__out.error = error && error.message ? String(error.message) : String(error)
		}
		self.postMessage(__out)
	}
}
