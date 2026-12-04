/**
 * "Copy a brief for my AI" (notes/data-lab-plan.md, PR 10): everything an AI
 * tool needs to write a Lab script, as one block of text the editor pastes
 * into it. What a script can do, each loaded table with its columns and
 * three sample rows, the helpers, and the script on screen.
 *
 * WHAT NEVER GOES IN IT. UmaTL's translated text is credited wherever the
 * site shows it and is never sent to an AI feature (CLAUDE.md), and this
 * brief is written to be pasted into one. So a column the snapshot marks
 * `translated`, and any column whose name starts `translated_`, is left out
 * of the column list AND out of every sample row: neither its name's values
 * nor the text. A JSON column can carry the same text further down (a skill
 * condition's `translated_text`), so a sample value is scrubbed of such keys
 * at any depth. `isDenied` and `scrub` are the two tests; a unit test plants
 * a sentinel in each place and looks for it in the brief. There is nothing about a
 * person to leave out: the snapshot holds tier A content only, and the brief
 * is built from the snapshot alone (no account, no token).
 */

import type { LabField, LabTable } from "../../../../services/labSnapshot"

const SAMPLE_ROWS = 3
const TRANSLATED_PREFIX = "translated_"

/** A column the brief never names a value of. */
export function isDenied(field: Pick<LabField, "name" | "translated">): boolean {
	return field.translated === true || field.name.startsWith(TRANSLATED_PREFIX)
}

/** A sample value without any key, at any depth, that holds translated text. */
export function scrub(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(scrub)
	if (value && typeof value === "object") {
		return Object.fromEntries(Object.entries(value).filter(([key]) => !key.startsWith(TRANSLATED_PREFIX)).map(([key, item]) => [key, scrub(item)]))
	}
	return value
}

const API = `A Lab script is plain JavaScript. It runs in a sandbox in the editor's browser with no network and no access to the page.
It cannot save anything: it describes changes, the editor reviews them, and the site's own forms check each one before it is saved.
It can change fields and add records. It cannot delete.

Functions:
  table("Banner timelines")    every row of a table, as an array of objects (use the table names below)
  row.set({ field: value })    stage a change to a row. A link field takes another row or its id
  add("Table name", { ... })   stage a new record; returns the new row, which other rows can link to
  changes()                    what is staged so far, as rows
  show(rows, "title")          print rows as a table
  log("text", value)           print a line
  rows(text)                   pasted text to rows of cells (cells split by a tab or by two or more spaces)
  date("2027/5/1")             a Date at 00:00 UTC that day (also takes an ISO instant)
  at("2027/5/1", "22:00:00")   a Date at that UTC time on that day. A date-and-time field needs a time
  addDays(date, 3)             a Date moved by whole days
  DAYS(end, start)             days between two dates, as in a spreadsheet; days(start, end) is the same
  ROUND(x, places), SUM(...), IF(test, yes, no)

Rules:
  Only fields marked "can change" can be set. Fields marked "worked out" (starts, ends, predicted) are what the site computes and are read-only.
  A date-and-time is an ISO instant in UTC, like "2027-05-01T22:00:00Z". A date is "2027-05-01".
  A script runs for 10 seconds at most.`

const RULE_NOTE = `  Note: a banner has an offset RULE (offset_relative_to with its three other offset_ fields) or a plain number (schedule_offset_days), never both. Set the number to 0 when setting a rule.
  Note: an offset carries forward. Moving one predicted banner moves every banner after it, so to shift everything after a banner, change ONE number on that banner.`

function kind(field: LabField, names: ReadonlyMap<string, string>): string {
	if (field.type === "one") return `link to ${field.resource ? names.get(field.resource) ?? field.resource : "another table"}`
	if (field.type === "choice") return `one of ${(field.choices ?? []).map(([value]) => JSON.stringify(value)).join(", ")}`
	if (field.type === "datetime") return "date and time"
	return field.type
}

/** The brief, as text. `unloaded` are tables the Lab has but this run was not given. */
export function scriptBrief(tables: readonly LabTable[], unloaded: readonly string[], script: string): string {
	const names = new Map(tables.map((table) => [table.resource, table.label_plural]))
	const parts = [API, ""]
	for (const table of tables) {
		const fields = table.fields.filter((field) => !isDenied(field))
		parts.push(`Table "${table.label_plural}" (${table.count} rows). Each row also has id and label.`)
		for (const field of fields) {
			const editable = field.editable && !["image", "file", "many", "json"].includes(field.type)
			parts.push(`  ${field.name}: ${kind(field, names)}${editable ? ", can change" : ", read-only"}`)
		}
		for (const field of table.computed) parts.push(`  ${field.name}: ${field.type === "datetime" ? "date and time" : field.type}, worked out, read-only`)
		if (table.resource === "bannertimeline") parts.push(RULE_NOTE)
		const allowed = new Set(fields.map((field) => field.name))
		const samples = table.rows.slice(0, SAMPLE_ROWS).map((row) => {
			const sample: Record<string, unknown> = { id: row.id, label: row.label }
			for (const name of allowed) sample[name] = scrub(row[name])
			if (row.computed) Object.assign(sample, { starts: row.computed.starts, ends: row.computed.ends, predicted: row.computed.predicted })
			return sample
		})
		if (samples.length > 0) parts.push("  Sample rows:", ...samples.map((sample) => `  ${JSON.stringify(sample)}`))
		parts.push("")
	}
	if (unloaded.length > 0) parts.push(`Not loaded for this script (the editor can tick them): ${unloaded.join(", ")}.`, "")
	parts.push("The script so far:", script.trim() === "" ? "(empty)" : script)
	return parts.join("\n")
}
