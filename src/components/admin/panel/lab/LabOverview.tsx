/**
 * The Lab's first screen (notes/data-lab-plan.md, canvas shot 03): what every
 * predicted date rests on, at a glance.
 *
 * - The figures: the confirmed banner every prediction is measured from, and
 *   how much of the calendar is still a prediction.
 * - Offsets in force: every predicted row that carries a number or a rule.
 *   These are the hand corrections on top of the prediction, so they are the
 *   first place to look when a date reads wrong.
 * - Every table, with its row count, one click from the Sheet.
 *
 * The figures are read off the snapshot. The prediction factor and "moves N
 * rows" come from the Dates answer (services/labSnapshot.ts `useLabDates`) and
 * are drawn once it has arrived; the checks' summary joins with the Checks PR.
 */

import { Link } from "react-router-dom"
import { Check, ChevronRight } from "lucide-react"
import type { LabDates, LabRow, LabSnapshot, LabTable } from "../../../../services/labSnapshot"
import { formatDate } from "../../../../utils/dateFormat"
import { ADMIN_LAB_PATH } from "../../adminRoutes"
import { ADMIN_BUTTON, ADMIN_CARD, ADMIN_SMALL, adminCount, capitalize } from "../../form/adminStyles"
import type { CheckResult } from "./checks"
import { reachOf } from "./datesModel"

/** The three calendars one offset pass resolves together, and what a row of each is called. */
const CALENDARS: ReadonlyArray<{ resource: string; one: string; many: string }> = [
	{ resource: "bannertimeline", one: "banner", many: "banners" },
	// The team's own short names: three counts have to fit one line of a tile.
	{ resource: "championsmeeting", one: "CM", many: "CMs" },
	{ resource: "leagueofheroes", one: "LoH", many: "LoH" },
]

function counted(count: number, one: string, many: string): string {
	return `${count} ${count === 1 ? one : many}`
}

/** A signed day count: "+3d", "-5d". */
function signedDays(days: number): string {
	return `${days > 0 ? "+" : ""}${days}d`
}

interface Offset {
	resource: string
	row: LabRow
	/** The plain number, or the rule's worked-out number (null: the rule can't apply). */
	days: number | null
	rule: boolean
}

/**
 * The newest confirmed banner: the greatest JP start among banners that have
 * a Global start, which is the row `predictions.find_anchor` picks. Shown,
 * never used to work a date out: the dates on screen are the API's.
 */
function anchorOf(banners: LabTable | undefined): LabRow | null {
	let anchor: LabRow | null = null
	for (const row of banners?.rows ?? []) {
		if (typeof row.jp_start_date !== "string" || typeof row.global_start_date !== "string") continue
		if (anchor === null || row.jp_start_date > String(anchor.jp_start_date)) anchor = row
	}
	return anchor
}

export const LabOverview = ({ snapshot, dates, checks }: { snapshot: LabSnapshot; dates?: LabDates; checks?: readonly CheckResult[] }) => {
	const failing = (checks ?? []).filter((result) => result.items.length > 0)
	// How many other rows each offset moves, by the row's key, from the API's working.
	const reach = new Map<string, number>()
	for (const row of dates?.rows ?? []) {
		if (row.predicted && (row.offset !== 0 || row.rule !== null)) reach.set(`${row.resource}-${row.id}`, reachOf(dates?.rows ?? [], row))
	}
	const tables = new Map(snapshot.tables.map((table) => [table.resource, table]))
	const anchor = anchorOf(tables.get("bannertimeline"))

	// How much of each calendar is still predicted.
	const dated = CALENDARS.map((calendar) => {
		const rows = (tables.get(calendar.resource)?.rows ?? []).filter((row) => row.computed?.starts)
		return { ...calendar, total: rows.length, predicted: rows.filter((row) => row.computed?.predicted).length }
	})
	const total = dated.reduce((sum, item) => sum + item.total, 0)
	const predicted = dated.reduce((sum, item) => sum + item.predicted, 0)

	// A number or a rule does something only on a predicted row, so only those are "in force".
	const offsets: Offset[] = []
	for (const calendar of CALENDARS) {
		for (const row of tables.get(calendar.resource)?.rows ?? []) {
			if (!row.computed?.predicted) continue
			const hasRule = row.offset_relative_to !== null && row.offset_relative_to !== undefined
			const days = Number(row.schedule_offset_days ?? 0)
			if (hasRule) offsets.push({ resource: calendar.resource, row, days: row.computed.rule_offset_days ?? null, rule: true })
			else if (days !== 0) offsets.push({ resource: calendar.resource, row, days, rule: false })
		}
	}
	offsets.sort((a, b) => String(a.row.computed?.starts).localeCompare(String(b.row.computed?.starts)))

	const rowCount = snapshot.tables.reduce((sum, table) => sum + table.count, 0)

	return (
		<>
			<div className="lab-stats" style={dates ? undefined : { gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
				<div className={`${ADMIN_CARD} lab-stat`}>
					<span className="admin-heading">Predictions measured from</span>
					<span className="lab-stat__value">{anchor ? formatDate(String(anchor.global_start_date)) : "–"}</span>
					<span className="lab-stat__sub">{anchor ? `${anchor.label}, the newest confirmed banner` : "No confirmed banner yet"}</span>
				</div>
				{dates && (
					<div className={`${ADMIN_CARD} lab-stat`}>
						<span className="admin-heading">Prediction factor</span>
						<span className="lab-stat__value">{dates.factor}</span>
						<span className="lab-stat__sub">Global days for one JP day</span>
					</div>
				)}
				<div className={`${ADMIN_CARD} lab-stat`}>
					<span className="admin-heading">On predicted dates</span>
					<span className="lab-stat__value">
						{predicted} <span className="text-[0.9rem] text-(--admin-ink-2)">of {total}</span>
					</span>
					<span className="lab-stat__sub">{dated.map((item) => counted(item.predicted, item.one, item.many)).join(", ")}</span>
				</div>
				<div className={`${ADMIN_CARD} lab-stat`}>
					<span className="admin-heading">In the Lab</span>
					<span className="lab-stat__value">
						{rowCount.toLocaleString("en-US")} <span className="text-[0.9rem] text-(--admin-ink-2)">rows</span>
					</span>
					<span className="lab-stat__sub">{counted(snapshot.tables.length, "table", "tables")}</span>
				</div>
			</div>

			{checks && (
				<section className={`${ADMIN_CARD} lab-card`} aria-label="Checks">
					<div className="lab-card__head">
						Checks
						{failing.length > 0 && <span className={adminCount("warn")}>{failing.length}</span>}
						<span className="lab-spacer" />
						<Link to={`${ADMIN_LAB_PATH}/checks`} className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`}>
							Open
							<ChevronRight aria-hidden="true" />
						</Link>
					</div>
					{failing.map((result) => (
						<div key={result.key} className="lab-row lab-row--short">
							<span className="lab-row__fig lab-row__fig--count lab-warn">{result.items.length}</span>
							<div className="lab-row__main">
								<span className="lab-row__title lab-row__title--plain">{result.title}</span>
							</div>
						</div>
					))}
					{failing.length === 0 && (
						<div className="lab-row lab-row--short">
							<span className="lab-row__fig lab-row__fig--count lab-ok"><Check aria-hidden="true" /></span>
							<div className="lab-row__main">
								<span className="lab-row__title lab-row__title--plain">All {checks.length} checks pass</span>
							</div>
						</div>
					)}
				</section>
			)}

			<div className="lab-cols" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)" }}>
				<section className={`${ADMIN_CARD} lab-card`} aria-label="Offsets in force">
					<div className="lab-card__head">
						Offsets in force
						<span className={adminCount()}>{offsets.length}</span>
					</div>
					{offsets.map(({ resource, row, days, rule }) => (
						<div key={`${resource}-${row.id}`} className="lab-row">
							{row.picture && <img src={row.picture} alt="" loading="lazy" className="admin-thumb" />}
							<div className="lab-row__main">
								<span className="lab-row__title">{row.label}</span>
								<span className="lab-row__sub">
									Starts {formatDate(row.computed?.starts)}{rule ? ", by a rule" : ""}
									{reach.get(`${resource}-${row.id}`) ? `, moves ${reach.get(`${resource}-${row.id}`)} later rows` : ""}
								</span>
							</div>
							<span className={`lab-row__fig ${days === null ? "lab-warn" : ""}`}>
								{days === null ? "Can't apply" : signedDays(days)}
							</span>
						</div>
					))}
					{offsets.length === 0 && <p className="admin-help px-3.5 py-3">No predicted row carries an offset</p>}
				</section>

				<section className={`${ADMIN_CARD} lab-card`} aria-label="Tables">
					<div className="lab-card__head">Tables</div>
					{snapshot.tables.map((table) => (
						<div key={table.resource} className="lab-row">
							<div className="lab-row__main">
								<span className="lab-row__title">{capitalize(table.label_plural)}</span>
							</div>
							<span className={adminCount()}>{table.count}</span>
							<Link to={`${ADMIN_LAB_PATH}/sheet/${table.resource}`} className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`}>
								Open
								<ChevronRight aria-hidden="true" />
							</Link>
						</div>
					))}
				</section>
			</div>
		</>
	)
}
