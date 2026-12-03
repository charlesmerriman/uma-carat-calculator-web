/**
 * The Lab's Dates tool, as data (notes/data-lab-plan.md, Design 5): every
 * dated row with the working behind its date.
 *
 * NOTHING IS WORKED OUT HERE. The API sends each predicted row's `steps`,
 * filled in by the same functions that make the date
 * (`predictions.compute_effective_dates`, `schedule_offsets.apply_schedule_offsets`),
 * so the explanation cannot drift from the answer. This file only lays those
 * steps out as sentences, in the order the site works in:
 *
 *   1. JP start                      typed in
 *   2. Measured from                 the newest confirmed row of its calendar
 *   3. JP days since                 1 less 2
 *   4. Times the prediction factor   the raw time, not yet rounded
 *   5. Offsets on the way            every earlier number that reaches this row, and its own
 *   6. Its own rule                  only on a row that has one
 *   7. Added to the time worked out  4 plus 5 (and 6)
 *   Starts                           rounded once, last, to the daily reset
 *
 * Dates are formatted by the caller (`StepFormat`), so this stays pure and the
 * screen stays on `formatDate` / `formatTime`: the viewer's own clock, like
 * every other date on the site. The reset is a UTC time, so the last step
 * says where 22:00 UTC falls on that clock and names the zone, once.
 */

import type { LabDateRow, LabDateStepOffset } from "../../../../services/labSnapshot"
import { ruleWords, signedDays } from "../scheduleLayout"

export type DatesFilter = "all" | "predicted" | "moved" | "ruled"

export const dateKey = (row: Pick<LabDateRow, "resource" | "id">) => `${row.resource}-${row.id}`

/** A row's own key among the offsets that reach it. */
const isOwn = (row: LabDateRow, offset: LabDateStepOffset) => offset.resource === row.resource && offset.id === row.id

/** Whether any offset, its own or an earlier row's, moves this row. */
export function isMoved(row: LabDateRow): boolean {
	return row.predicted && (row.steps?.offsets.length ?? 0) > 0
}

/**
 * The rows a filter, a search and "moved by this row" leave, in the API's
 * order (calendar order). `movedBy` is a row's key: the rows its number or
 * rule reaches, itself left out.
 */
export function filterDates(rows: readonly LabDateRow[], filter: DatesFilter, search: string, movedBy: string | null = null): LabDateRow[] {
	const wanted = search.trim().toLowerCase()
	return rows.filter((row) => {
		if (filter === "predicted" && !row.predicted) return false
		if (filter === "moved" && !isMoved(row)) return false
		if (filter === "ruled" && row.rule === null) return false
		if (wanted !== "" && !row.label.toLowerCase().includes(wanted)) return false
		if (movedBy !== null && (dateKey(row) === movedBy || !row.steps?.offsets.some((offset) => dateKey(offset) === movedBy))) return false
		return true
	})
}

/** How many OTHER rows a row's number or rule moves: the answer to "what happens if I change this?". */
export function reachOf(rows: readonly LabDateRow[], row: LabDateRow): number {
	return filterDates(rows, "all", "", dateKey(row)).length
}

/** A piece of a step's sentence: words, or another row's name that the screen makes a link. */
export type StepPart = string | { text: string; resource: string; id: number }

export interface DateStep {
	/** 1 to 7, or "result" for the last line. */
	key: string
	label: string
	/** The figure at the step's right edge. */
	value: string
	/** The sentences under the label. */
	lines: StepPart[][]
	result?: boolean
}

export interface StepFormat {
	/** An instant as its day: the screen's `formatDate`. */
	day: (iso: string | null) => string
	/** An instant as its day and time: `formatDate` and `formatTime`. */
	instant: (iso: string | null) => string
	/** The name of the clock the two above write in: `localZoneName`. */
	zone: (iso: string | null) => string
}

/** A count of days to two places at most: 417, 276.89. */
export function daysFigure(days: number): string {
	return String(Math.round(days * 100) / 100)
}

const signed = (days: number) => signedDays(Math.round(days * 100) / 100)

const KIND: Record<string, string> = {
	bannertimeline: "banner",
	championsmeeting: "Champions Meeting",
	leagueofheroes: "League of Heroes",
}

/** How many of the offsets on the way are listed by name before the earliest are summed into one line. */
const OFFSETS_NAMED = 4

/** The working behind one row's start, as steps. A confirmed row has one: it was typed in. */
export function dateSteps(row: LabDateRow, format: StepFormat): DateStep[] {
	const steps = row.steps
	if (!row.predicted || !steps) {
		return [{
			key: "result", label: "Starts", value: format.day(row.starts), result: true,
			lines: [[row.starts ? "Typed in as the Global start date. Nothing is worked out." : "No date yet: it has no JP start, or nothing confirmed to measure from."]],
		}]
	}
	const out: DateStep[] = [
		{ key: "1", label: "JP start", value: format.day(row.jp_start), lines: [["Typed in on this record"]] },
		{
			key: "2", label: "Measured from", value: format.day(steps.anchor.global_start),
			lines: [[
				{ text: steps.anchor.label, resource: steps.anchor.resource, id: steps.anchor.id },
				`, the newest confirmed ${KIND[row.resource] ?? "row"}: JP ${format.day(steps.anchor.jp_start)}`,
			]],
		},
		{
			key: "3", label: "JP days since", value: `${daysFigure(steps.jp_days)} days`,
			lines: [[`${format.day(row.jp_start)} less ${format.day(steps.anchor.jp_start)}`]],
		},
		{
			key: "4", label: "Times the prediction factor", value: format.instant(steps.raw_start),
			lines: [[`${daysFigure(steps.jp_days)} × ${steps.factor} = ${daysFigure(steps.factor_days)} days`]],
		},
	]

	// Every number that reaches this row, its own plain one included. Its own RULE is the next step.
	const plain = steps.offsets.filter((offset) => !(offset.rule && isOwn(row, offset)))
	const summed = plain.length > OFFSETS_NAMED ? plain.slice(0, plain.length - (OFFSETS_NAMED - 1)) : []
	const named = plain.slice(summed.length)
	const total = (list: readonly LabDateStepOffset[]) => list.reduce((sum, offset) => sum + offset.days, 0)
	const lines: StepPart[][] = []
	if (summed.length > 0) lines.push([`${summed.length} earlier offsets, ${signed(total(summed))} in all`])
	for (const offset of named) {
		lines.push(isOwn(row, offset)
			? [`${signed(offset.days)} its own`]
			: [`${signed(offset.days)} `, { text: offset.label, resource: offset.resource, id: offset.id }])
	}
	out.push({
		key: "5", label: "Offsets on the way", value: `${signed(total(plain))} days`,
		lines: lines.length > 0 ? lines : [["None reach this row"]],
	})

	if (row.rule) {
		const sentence = ruleWords({ reference: row.rule.label, ownPoint: row.rule.own_point, referencePoint: row.rule.reference_point, days: row.rule.days })
		const reference: StepPart = { text: sentence, resource: row.rule.resource, id: row.rule.id }
		out.push(row.rule_offset_days === null || !steps.rule
			? {
				key: "6", label: "Its own rule", value: "–",
				lines: [[reference], ["This rule can't apply: that banner has no date, or doesn't start earlier."]],
			}
			: {
				key: "6", label: "Its own rule", value: `${signed(steps.rule.days)} days`,
				lines: [[reference], [`That ${row.rule.reference_point} stands at ${format.instant(steps.rule.target)}, this ${row.rule.own_point} at ${format.instant(steps.rule.own)}`]],
			})
	}

	out.push({
		key: String(out.length + 1), label: "Added to the time worked out", value: format.instant(steps.shifted_start),
		lines: [[`${format.instant(steps.raw_start)} and ${signed(steps.offset_days)} days`]],
	})
	out.push({
		key: "result", label: "Starts", value: format.day(row.starts), result: true,
		lines: [[`Rounded once, last, to its UTC day's 22:00 reset: ${`${format.instant(row.starts)} ${format.zone(row.starts)}`.trim()}`]],
	})
	return out
}

/** What a row's Offset cell says: its rule's worked-out number, its own number, or nothing. */
export function offsetText(row: LabDateRow): string {
	if (row.rule) return row.rule_offset_days === null ? "Can't apply" : signed(row.rule_offset_days)
	return row.offset ? signed(row.offset) : ""
}

function quote(text: string): string {
	return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

const KIND_COLUMN: Record<string, string> = {
	bannertimeline: "Banner",
	championsmeeting: "Champions Meeting",
	leagueofheroes: "League of Heroes",
}

/**
 * The dates as a CSV, the stored dates first and what the site works out after
 * them. The column order is a first guess at the team's sheet and is theirs to change.
 */
export function datesCsv(rows: readonly LabDateRow[], day: StepFormat["day"]): string {
	const lines = [["Kind", "Name", "JP start", "JP end", "Global start", "Global end", "Starts", "Ends", "Status", "Offset", "Rule", "Rule offset", "Applied offset"]]
	for (const row of rows) {
		lines.push([
			KIND_COLUMN[row.resource] ?? row.resource, row.label,
			day(row.jp_start), day(row.jp_end), day(row.global_start), day(row.global_end), day(row.starts), day(row.ends),
			row.starts === null ? "" : row.predicted ? "Predicted" : "Confirmed",
			row.offset ? String(row.offset) : "",
			row.rule ? ruleWords({ reference: row.rule.label, ownPoint: row.rule.own_point, referencePoint: row.rule.reference_point, days: row.rule.days }) : "",
			row.rule && row.rule_offset_days !== null ? String(row.rule_offset_days) : "",
			row.predicted ? String(row.applied_offset_days) : "",
		])
	}
	return lines.map((line) => line.map(quote).join(",")).join("\n")
}
