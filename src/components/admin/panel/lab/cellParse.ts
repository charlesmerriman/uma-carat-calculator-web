/**
 * What a typed cell means (notes/data-lab-plan.md, PR 9): the inverse of
 * sheetModel's `cellText`. Typing, a paste from Google Sheets and find and
 * replace all end here, so a value enters the Lab one way.
 *
 * It answers the value in the SNAPSHOT'S OWN SHAPE (a foreign key its id, a
 * decimal a string, an instant an ISO string in UTC), because that is what
 * the API reads back and compares against (the API's WireFormatTests pin the
 * shape). It never guesses:
 *
 * - Text that reads the same as the cell already does changes nothing. A
 *   stored instant is shown without its seconds, so a cell pasted back over
 *   itself must not lose them.
 * - A date typed with no time keeps the cell's own time, IN UTC: the game's
 *   reset is a fixed UTC instant (22:00), so the viewer's clock would carry a
 *   date an hour off it across their daylight-saving change. In an empty cell
 *   there is no time to keep, so it is refused: the time is asked for.
 * - A name that matches no row, or more than one, is refused. Never null.
 *
 * The site's rules (a required field, a date before another) are not checked
 * here: Review's dry run runs the admin form itself.
 */

import type { LabValue } from "../../../../services/labSnapshot"
import { cellText, type LabelLookup, type SheetColumn } from "./sheetModel"

export type Parsed = { ok: true; value: LabValue } | { ok: false; message: string }

/** Ids of the rows of `resource` called `name` (any case); undefined when that table is not held. */
export type NameLookup = (resource: string, name: string) => number[] | undefined

export interface ParseContext {
	/** What the cell holds now (a staged value, else the stored one). */
	current: LabValue
	labels?: LabelLookup
	names?: NameLookup
}

const fail = (message: string): Parsed => ({ ok: false, message })
const done = (value: LabValue): Parsed => ({ ok: true, value })

const DAY = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/
const CLOCK = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])\.?m?\.?$|^(\d{1,2}):(\d{2})(?::(\d{2}))?$/i

const pad = (figure: number) => String(figure).padStart(2, "0")

/** A real calendar day, or null ("2027/2/30" is not one). */
function dayOf(text: string): { year: number; month: number; day: number } | null {
	const match = DAY.exec(text)
	if (!match) return null
	const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
	const made = new Date(year, month - 1, day)
	if (made.getFullYear() !== year || made.getMonth() !== month - 1 || made.getDate() !== day) return null
	return { year, month, day }
}

function clockOf(text: string): { hours: number; minutes: number; seconds: number | null } | null {
	const match = CLOCK.exec(text.trim())
	if (!match) return null
	const half = match[4]?.toLowerCase()
	let hours = Number(match[1] ?? match[5])
	const minutes = Number(match[2] ?? match[6])
	const typedSeconds = match[3] ?? match[7]
	if (half) {
		if (hours < 1 || hours > 12) return null
		hours = (hours % 12) + (half === "p" ? 12 : 0)
	}
	if (hours > 23 || minutes > 59 || Number(typedSeconds ?? 0) > 59) return null
	return { hours, minutes, seconds: typedSeconds === undefined ? null : Number(typedSeconds) }
}

/** An instant as the API writes one: UTC, whole seconds, "Z". */
function wireInstant(date: Date): string {
	return date.toISOString().replace(/\.\d{3}Z$/, "Z")
}

function parseInstant(text: string, current: LabValue): Parsed {
	// An ISO instant (a script's output, a copied API value) is taken as it is.
	if (/^\d{4}-\d{2}-\d{2}T/.test(text)) {
		const made = new Date(text)
		return Number.isNaN(made.getTime()) ? fail("Not a date and time.") : done(wireInstant(made))
	}
	// Otherwise the screen's own form, on the viewer's clock: "2027/5/1" or "2027/5/1 3:00 PM".
	const [dayText, ...rest] = text.split(/\s+/)
	const day = dayOf(dayText)
	if (!day) return fail("Not a date. Write it like 2027/5/1.")
	const held = typeof current === "string" && current !== "" ? new Date(current) : null
	const heldOk = held !== null && !Number.isNaN(held.getTime())
	if (rest.length === 0) {
		if (!heldOk) return fail("Add a time, like 2027/5/1 15:00.")
		// The cell's UTC time on the typed day. The day typed is the one the screen shows (the
		// viewer's), which can be the UTC day before or after, so step until the screen agrees.
		const made = new Date(Date.UTC(day.year, day.month - 1, day.day, held.getUTCHours(), held.getUTCMinutes(), held.getUTCSeconds()))
		const shown = (date: Date) => date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()
		const wanted = day.year * 10000 + day.month * 100 + day.day
		for (let tries = 0; tries < 2 && shown(made) !== wanted; tries += 1) made.setUTCDate(made.getUTCDate() + (shown(made) < wanted ? 1 : -1))
		return done(wireInstant(made))
	}
	const clock = clockOf(rest.join(" "))
	if (!clock) return fail("Not a time. Write it like 15:00 or 3:00 PM.")
	// No seconds typed: the cell's own, when the hour and minute are the ones it shows
	// (an end stored at :59 stays there), else none.
	const keeps = heldOk && held.getHours() === clock.hours && held.getMinutes() === clock.minutes
	const seconds = clock.seconds ?? (keeps ? held.getSeconds() : 0)
	return done(wireInstant(new Date(day.year, day.month - 1, day.day, clock.hours, clock.minutes, seconds)))
}

const YES = new Set(["yes", "y", "true", "1"])
const NO = new Set(["no", "n", "false", "0"])

export function parseCell(raw: string, column: SheetColumn, context: ParseContext): Parsed {
	if (column.worked || !column.editable) return fail("This column can't be typed in.")
	const { current } = context
	const text = raw.trim()
	// What the cell already says: nothing changes, whatever the screen leaves out.
	if (text === cellText(current, column, context.labels).trim()) return done(current)
	if (column.type === "text" || column.type === "textarea") {
		// Typed text is kept as typed, spaces and all; an emptied cell stays the kind of empty it was.
		return done(raw === "" ? (current === null ? null : "") : raw)
	}
	if (text === "") return done(null)
	switch (column.type) {
		case "integer": {
			if (!/^[+-]?\d+$/.test(text)) return fail("Not a whole number.")
			return done(Number(text))
		}
		case "number": {
			if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(text)) return fail("Not a number.")
			if (current !== null && current !== "" && Number(current) === Number(text)) return done(current)
			// A decimal crosses as text, a float as a number: follow what the cell holds.
			return done(typeof current === "number" ? Number(text) : text.replace(/^\+/, ""))
		}
		case "boolean": {
			const word = text.toLowerCase()
			if (YES.has(word)) return done(true)
			if (NO.has(word)) return done(false)
			return fail("Yes or No.")
		}
		case "date": {
			const day = dayOf(text)
			return day ? done(`${day.year}-${pad(day.month)}-${pad(day.day)}`) : fail("Not a date. Write it like 2027/5/1.")
		}
		case "datetime":
			return parseInstant(text, current)
		case "time": {
			const clock = clockOf(text)
			return clock ? done(`${pad(clock.hours)}:${pad(clock.minutes)}:${pad(clock.seconds ?? 0)}`) : fail("Not a time. Write it like 15:00.")
		}
		case "choice": {
			const wanted = text.toLowerCase()
			for (const [value, label] of column.choices ?? []) {
				// The stored value goes back in its own type (a number stays a number).
				if (value.toLowerCase() === wanted || label.toLowerCase() === wanted) return done(column.choiceValues?.get(value) ?? value)
			}
			return fail(`Not one of this column's choices: ${[...(column.choices?.values() ?? [])].join(", ")}.`)
		}
		case "one": {
			const byId = /^#?(\d+)$/.exec(text)
			if (byId) return done(Number(byId[1]))
			const ids = column.resource ? context.names?.(column.resource, text) : undefined
			if (ids === undefined) return fail("Write its number, like #12.")
			if (ids.length === 0) return fail(`Nothing is called "${text}".`)
			if (ids.length > 1) return fail(`${ids.length} rows are called "${text}". Write the number, like #${ids[0]}.`)
			return done(ids[0])
		}
		default:
			return fail("This column can't be typed in.")
	}
}
