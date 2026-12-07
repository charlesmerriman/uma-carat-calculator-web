/**
 * The Lab's checks (notes/data-lab-plan.md, Design 6): tests for the data.
 *
 * "Needs attention" on Today answers "what is missing". A check answers "what
 * cannot both be true": an end before its start, two Champions Meetings on
 * the same days, a rule the dates don't obey. Each is a small pure function
 * over what the Lab already holds (the snapshot and the Dates answer), so the
 * same list can later run on the data as a change set would leave it.
 *
 * RULES FOR A CHECK
 * - It reads; it never works a date out. Effective dates, a rule's
 *   worked-out number and whether it is met are the API's (`computed`, the
 *   Dates rows). The three rule checks read those and do not re-run the walk.
 * - It lists records (table, id, name) with one line on what is wrong, so the
 *   screen can open each one.
 * - It skips quietly when its table is not in the snapshot (an account that
 *   may not view it): a check that cannot run finds nothing, it does not fail.
 *
 * Two checks the plan lists are not here. "A rate-up card with no rate": the
 * snapshot does not hold a banner's inline rows. "A rank table whose rewards
 * go down as the rank goes up": tried on the real Champions Meeting ranks and
 * dropped, because the ladder is not one line (Group B's 1st place pays more
 * than Group A's lower places, by design), and the other rank tables carry
 * no order at all.
 */

import type { LabDateRow, LabRow, LabSnapshot, LabTable } from "../../../../services/labSnapshot"
import { formatUtcDay } from "../../../../utils/dateFormat"
import { ruleWords } from "../scheduleLayout"
import type { StepFormat } from "./datesModel"

export interface CheckItem {
	resource: string
	id: number
	label: string
	/** One line on what is wrong with this record. */
	note: string
}

export interface CheckData {
	snapshot: LabSnapshot
	dates: readonly LabDateRow[]
	format: StepFormat
}

export interface Check {
	/** Stable: a URL fragment, a test's name. */
	key: string
	/** What it looks for, as the screen says it. */
	title: string
	run: (data: CheckData) => CheckItem[]
}

export interface CheckResult {
	key: string
	title: string
	items: CheckItem[]
}

/** The three calendars one offset pass resolves together. */
const CALENDARS = ["bannertimeline", "championsmeeting", "leagueofheroes"] as const

const tableOf = (snapshot: LabSnapshot, resource: string): LabTable | undefined => snapshot.tables.find((table) => table.resource === resource)
const text = (row: LabRow, field: string): string | null => (typeof row[field] === "string" && row[field] !== "" ? (row[field] as string) : null)
const item = (resource: string, row: { id: number; label: string }, note: string): CheckItem => ({ resource, id: row.id, label: row.label, note })
const fromDate = (row: LabDateRow, note: string): CheckItem => ({ resource: row.resource, id: row.id, label: row.label, note })

/** A stored instant's UTC clock time, "22:00:00". */
const utcClock = (iso: string) => new Date(iso).toISOString().slice(11, 19)

/**
 * An instant on the UTC clock, "2026/10/24 06:00 UTC". The reset check is
 * about a UTC hour, so its note is written on that clock and says so; the
 * viewer's own clock would put "6:00 AM" beside "22:00 UTC".
 */
const utcStamp = (iso: string) => `${formatUtcDay(new Date(iso))} ${utcClock(iso).slice(0, 5)} UTC`

/** Field pairs that are a start and its end: "jp_start_date" and "jp_end_date", "global_start_at" and "global_end_at". */
function startEndPairs(table: LabTable): Array<[string, string]> {
	const names = new Set(table.fields.filter((field) => field.type === "datetime" || field.type === "date").map((field) => field.name))
	const pairs: Array<[string, string]> = []
	for (const name of names) {
		if (!name.includes("_start_")) continue
		const end = name.replace("_start_", "_end_")
		if (names.has(end)) pairs.push([name, end])
	}
	return pairs
}

/** A date field in a few words, from its name: "jp_end_date" is "JP end", "global_start_at" is "Global start". */
function dateWords(field: string): string {
	const words = field.replace(/_(date|at)$/, "").replaceAll("_", " ")
	return words.startsWith("jp ") ? `JP ${words.slice(3)}` : words.charAt(0).toUpperCase() + words.slice(1)
}

export const CHECKS: readonly Check[] = [
	{
		key: "end-before-start",
		title: "An end before its start",
		run: ({ snapshot, format }) => snapshot.tables.flatMap((table) => {
			const pairs = startEndPairs(table)
			return table.rows.flatMap((row) => pairs.flatMap(([start, end]) => {
				const from = text(row, start)
				const to = text(row, end)
				if (!from || !to || to >= from) return []
				return [item(table.resource, row, `${dateWords(end)} ${format.day(to)} is before ${dateWords(start)} ${format.day(from)}`)]
			}))
		}),
	},
	{
		key: "confirmed-off-reset",
		title: "A confirmed banner date off the daily reset",
		// A banner window opens at 22:00:00 UTC and closes at 21:59:59 UTC. A
		// confirmed date typed at another hour is almost always a slip.
		//
		// BANNER WINDOWS ONLY, measured on the real data (2026-12-03): 71 of 72
		// confirmed windows sit on the reset, while 16 of 21 confirmed Champions
		// Meetings are stored at midnight UTC, start and end. That is another
		// convention, not 32 mistakes, so the races are not judged here.
		run: ({ snapshot }) => (tableOf(snapshot, "bannertimeline")?.rows ?? []).flatMap((row) => {
			// One line per record, whichever of its two dates are off.
			const off: string[] = []
			const start = text(row, "global_start_date")
			const end = text(row, "global_end_date")
			if (start && utcClock(start) !== "22:00:00") off.push(`Global start ${utcStamp(start)}`)
			if (end && utcClock(end) !== "21:59:59") off.push(`Global end ${utcStamp(end)}`)
			return off.length > 0 ? [item("bannertimeline", row, `${off.join(", ")}. A window opens at 22:00 UTC and closes at 21:59:59`)] : []
		}),
	},
	{
		key: "predicted-before-confirmed",
		title: "A predicted row older than the newest confirmed one",
		// Its JP date is before the row predictions are measured from, so it is
		// predicted into the past: it almost always has a Global date that was never typed in.
		run: ({ dates, format }) => CALENDARS.flatMap((resource) => {
			const rows = dates.filter((row) => row.resource === resource && row.jp_start !== null)
			const newest = rows.filter((row) => !row.predicted && row.starts !== null).reduce<LabDateRow | null>(
				(best, row) => (best === null || String(row.jp_start) > String(best.jp_start) ? row : best), null)
			if (!newest) return []
			return rows
				.filter((row) => row.predicted && String(row.jp_start) < String(newest.jp_start))
				.map((row) => fromDate(row, `JP start ${format.day(row.jp_start)}, before ${newest.label} (${format.day(newest.jp_start)})`))
		}),
	},
	{
		key: "confirmed-with-offset",
		title: "A confirmed row with a schedule offset",
		run: ({ dates }) => dates
			.filter((row) => !row.predicted && row.starts !== null && row.offset !== 0)
			.map((row) => fromDate(row, `Its ${row.offset > 0 ? "+" : ""}${row.offset} does nothing: the dates are typed in`)),
	},
	{
		key: "order-differs-from-jp",
		title: "A predicted order that differs from JP's",
		// In JP order, each predicted row should start on or after the one before it.
		run: ({ dates, format }) => CALENDARS.flatMap((resource) => {
			const rows = dates
				.filter((row) => row.resource === resource && row.predicted && row.jp_start !== null && row.starts !== null)
				.sort((a, b) => String(a.jp_start).localeCompare(String(b.jp_start)))
			const out: CheckItem[] = []
			for (let index = 1; index < rows.length; index += 1) {
				const before = rows[index - 1]
				if (String(rows[index].starts) < String(before.starts)) {
					out.push(fromDate(rows[index], `Starts ${format.day(rows[index].starts)}, before ${before.label} (${format.day(before.starts)}), which is earlier in JP`))
				}
			}
			return out
		}),
	},
	{
		key: "twins",
		title: "Two rows with one name and one JP start",
		run: ({ dates, format }) => {
			const seen = new Map<string, LabDateRow>()
			const out: CheckItem[] = []
			for (const row of dates) {
				if (row.jp_start === null) continue
				const key = `${row.resource}|${row.label}|${row.jp_start}`
				const first = seen.get(key)
				if (first) out.push(fromDate(row, `The same name and JP start (${format.day(row.jp_start)}) as record ${first.id}`))
				else seen.set(key, row)
			}
			return out
		},
	},
	{
		key: "races-overlap",
		title: "Two Champions Meetings or two League of Heroes that overlap",
		run: ({ dates, format }) => (["championsmeeting", "leagueofheroes"] as const).flatMap((resource) => {
			const rows = dates
				.filter((row) => row.resource === resource && row.starts !== null && row.ends !== null)
				.sort((a, b) => String(a.starts).localeCompare(String(b.starts)))
			const out: CheckItem[] = []
			for (let index = 1; index < rows.length; index += 1) {
				const before = rows[index - 1]
				if (String(rows[index].starts) < String(before.ends)) {
					out.push(fromDate(rows[index], `Starts ${format.day(rows[index].starts)}, while ${before.label} runs to ${format.day(before.ends)}`))
				}
			}
			return out
		}),
	},
	{
		key: "window-with-nothing",
		title: "A banner window that nothing is on",
		// Every table that points at a window counts: a banner, a step-up, an event, a scenario.
		run: ({ snapshot }) => {
			const windows = tableOf(snapshot, "bannertimeline")
			if (!windows) return []
			const used = new Set<number>()
			let pointing = 0
			for (const table of snapshot.tables) {
				for (const field of table.fields) {
					// A rule's reference is a window pointing at a window, not something on it.
					if (field.resource !== "bannertimeline" || (table.resource === "bannertimeline" && field.name === "offset_relative_to")) continue
					pointing += 1
					for (const row of table.rows) if (typeof row[field.name] === "number") used.add(row[field.name] as number)
				}
			}
			// With no such table in the snapshot the check cannot tell, so it says nothing.
			if (pointing === 0) return []
			return windows.rows.filter((row) => !used.has(row.id)).map((row) => item("bannertimeline", row, "No banner, step-up, event or scenario points at it"))
		},
	},
	{
		key: "rule-cant-apply",
		title: "A rule that can't apply",
		run: ({ dates }) => dates
			.filter((row) => row.rule !== null && row.predicted && row.rule_offset_days === null)
			.map((row) => fromDate(row, `${sentence(row)}. That banner has no date, or doesn't start earlier`)),
	},
	{
		key: "rule-not-met",
		title: "A rule the final dates don't obey",
		run: ({ dates }) => dates
			.filter((row) => row.rule !== null && row.rule_met === false)
			.map((row) => fromDate(row, sentence(row))),
	},
	{
		key: "rule-on-confirmed",
		title: "A rule left on a confirmed banner",
		run: ({ dates }) => dates
			.filter((row) => row.rule !== null && !row.predicted && row.starts !== null)
			.map((row) => fromDate(row, `${sentence(row)}. It does nothing: the dates are typed in`)),
	},
	{
		key: "event-before-first-window",
		title: "An event dated before the site's first window",
		run: ({ snapshot, format }) => {
			const first = (tableOf(snapshot, "bannertimeline")?.rows ?? [])
				.map((row) => row.computed?.starts ?? null)
				.filter((starts): starts is string => starts !== null)
				.sort()[0]
			if (!first) return []
			return (tableOf(snapshot, "storyevent")?.rows ?? [])
				.filter((row) => typeof row.computed?.starts === "string" && row.computed.starts < first)
				.map((row) => item("storyevent", row, `Starts ${format.day(row.computed?.starts ?? null)}. The first window opens ${format.day(first)}`))
		},
	},
]

/** A row's rule in the Schedule board's words. */
function sentence(row: LabDateRow): string {
	if (!row.rule) return ""
	return ruleWords({ reference: row.rule.label, ownPoint: row.rule.own_point, referencePoint: row.rule.reference_point, days: row.rule.days })
}

/** Every check's answer, in the list's order. */
export function runChecks(data: CheckData): CheckResult[] {
	return CHECKS.map((check) => ({ key: check.key, title: check.title, items: check.run(data) }))
}
