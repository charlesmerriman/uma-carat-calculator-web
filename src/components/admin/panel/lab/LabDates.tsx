/**
 * The Lab's Dates tool (notes/data-lab-plan.md, canvas shot 07): every banner
 * window, Champions Meeting and League of Heroes in calendar order, with the
 * JP date it comes from, the date the site works out, and the offset that
 * moved it. Picking a row shows the working behind its date, step by step.
 *
 * The working is the API's (`GET /site-admin/lab/dates`), filled in by the
 * functions that make the date; this screen never works a date out
 * (datesModel.ts). A name inside a step is another dated row: picking it
 * shows that row's working, so a chain of offsets can be walked by clicking.
 */

import { useEffect, useMemo, useRef, useState } from "react"
import { Check, Download, Link2, Pencil, Search, Sparkles, TriangleAlert, X } from "lucide-react"
import type { LabDateRow, LabDates as LabDatesAnswer, LabSnapshot } from "../../../../services/labSnapshot"
import { formatDate, formatTime, localZoneName } from "../../../../utils/dateFormat"
import { resourceIcon } from "../../adminIcons"
import { ADMIN_BUTTON, ADMIN_CARD, ADMIN_FIELD, ADMIN_SMALL, adminChip } from "../../form/adminStyles"
import {
	dateKey, dateSteps, datesCsv, filterDates, offsetText, reachOf,
	type DateStep, type DatesFilter, type StepFormat,
} from "./datesModel"
import { useOpenRecord } from "./openRecord"

const FILTERS: ReadonlyArray<{ id: DatesFilter; label: string }> = [
	{ id: "all", label: "All" },
	{ id: "predicted", label: "Predicted" },
	{ id: "moved", label: "Moved by an offset" },
	{ id: "ruled", label: "With a rule" },
]

/** One row's height in px (lab.css `.lab-grid td`: 2.25rem). */
const ROW_HEIGHT = 36

const day = (iso: string | null) => (iso ? formatDate(iso) : "–")
const FORMAT: StepFormat = {
	day,
	instant: (iso) => (iso ? `${formatDate(iso)} ${formatTime(iso)}` : "–"),
	zone: (iso) => localZoneName(iso),
}

/** A file the browser saves, from text built in the page. */
function download(name: string, text: string): void {
	const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }))
	const link = document.createElement("a")
	link.href = url
	link.download = name
	link.click()
	URL.revokeObjectURL(url)
}

/** Whole days between two instants: a window's JP length. */
function daysBetween(from: string | null, to: string | null): number | null {
	if (!from || !to) return null
	return Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86_400_000)
}

export const LabDates = ({ dates, snapshot }: { dates: LabDatesAnswer; snapshot: LabSnapshot }) => {
	const openRecord = useOpenRecord()
	const [filter, setFilter] = useState<DatesFilter>("all")
	const [search, setSearch] = useState("")
	/** "Show them": only the rows this row's number or rule moves. */
	const [movedBy, setMovedBy] = useState<string | null>(null)

	// A banner's picture is the snapshot's; a race has none and gets its table's icon.
	const pictures = useMemo(() => {
		const held = new Map<string, string>()
		for (const table of snapshot.tables) {
			for (const row of table.rows) if (row.picture) held.set(`${table.resource}-${row.id}`, row.picture)
		}
		return held
	}, [snapshot])

	const byKey = useMemo(() => new Map(dates.rows.map((row) => [dateKey(row), row])), [dates])
	const rows = useMemo(() => filterDates(dates.rows, filter, search, movedBy), [dates, filter, search, movedBy])

	// Opens on today: the first row that has not ended yet.
	const [picked, setPicked] = useState<string | null>(() => {
		const now = new Date().toISOString()
		const first = dates.rows.find((row) => (row.ends ?? row.starts ?? "") >= now) ?? dates.rows[0]
		return first ? dateKey(first) : null
	})
	const selected = (picked && byKey.get(picked)) || null

	// The picked row a few rows down from the top, when it is picked from a step or the page opens.
	const scroller = useRef<HTMLDivElement>(null)
	const bring = useRef(true)
	useEffect(() => {
		if (!bring.current || !scroller.current || !picked) return
		bring.current = false
		const index = rows.findIndex((row) => dateKey(row) === picked)
		if (index >= 0) scroller.current.scrollTop = Math.max(0, (index - 3) * ROW_HEIGHT)
	}, [picked, rows])

	/** Pick a row named inside a step: clear whatever would hide it, and bring it into view. */
	const follow = (resource: string, id: number) => {
		const key = `${resource}-${id}`
		if (!byKey.has(key)) return
		setFilter("all")
		setSearch("")
		setMovedBy(null)
		bring.current = true
		setPicked(key)
	}

	const carrying = dates.rows.filter((row) => row.predicted && row.offset !== 0 && row.rule === null).length
	const ruled = dates.rows.filter((row) => row.rule !== null).length
	const mover = movedBy ? byKey.get(movedBy) : undefined

	return (
		<>
			<div className="lab-head">
				<div className="admin-seg" role="group" aria-label="Rows">
					{FILTERS.map((item) => (
						<button key={item.id} type="button" aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>
							{item.label}
						</button>
					))}
				</div>
				<label className="lab-search">
					<span className="sr-only">Search banners and events</span>
					<Search aria-hidden="true" />
					<input
						type="search"
						value={search}
						onChange={(event) => setSearch(event.target.value)}
						placeholder="Search banners and events"
						className={`${ADMIN_FIELD} admin-field--icon`}
					/>
				</label>
				{mover && (
					<button type="button" className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`} onClick={() => setMovedBy(null)}>
						Moved by {mover.label}
						<X aria-hidden="true" />
					</button>
				)}
				<span className="lab-spacer" />
				<button type="button" className={ADMIN_BUTTON} onClick={() => download("dates.csv", datesCsv(rows, FORMAT.day))}>
					<Download aria-hidden="true" />
					Download CSV
				</button>
			</div>

			<div className="lab-cols lab-cols--steps">
				<div className="lab-sheet">
					<div ref={scroller} className="lab-sheet__scroll">
						<table className="lab-grid" aria-label="Dates" style={{ width: "46rem" }}>
							<colgroup>
								<col style={{ width: "2.5rem" }} />
								<col style={{ width: "13.5rem" }} />
								<col style={{ width: "5.75rem" }} />
								<col style={{ width: "5.75rem" }} />
								<col style={{ width: "7.75rem" }} />
								<col style={{ width: "5.25rem" }} />
								<col style={{ width: "5.5rem" }} />
							</colgroup>
							<thead>
								<tr>
									<th className="lab-n" aria-label="Row" />
									<th className="lab-frozen">Name</th>
									<th>JP start</th>
									<th className="is-worked" title="Starts, worked out by the site"><span aria-hidden="true">ƒ</span> Starts</th>
									<th>Status</th>
									<th className="num">Offset</th>
									<th className="num is-worked" title="Applied offset, worked out by the site"><span aria-hidden="true">ƒ</span> Applied</th>
								</tr>
							</thead>
							<tbody>
								{rows.map((row, index) => {
									const key = dateKey(row)
									const Icon = resourceIcon(row.resource)
									const picture = pictures.get(key)
									const offset = offsetText(row)
									return (
										<tr key={key} className={key === picked ? "is-row-sel" : ""}>
											<td className="lab-n">{index + 1}</td>
											<td className="lab-frozen">
												<div className="lab-name">
													{picture
														? <img src={picture} alt="" loading="lazy" className="admin-thumb" />
														: <span className="lab-kind"><Icon aria-hidden="true" /></span>}
													<button type="button" aria-pressed={key === picked} title={row.label} onClick={() => setPicked(key)}>{row.label}</button>
												</div>
											</td>
											<td>{day(row.jp_start)}</td>
											<td className="is-worked">{day(row.starts)}</td>
											<td>
												{row.starts === null ? "–" : row.predicted
													? <span className={adminChip("warn")}><Sparkles aria-hidden="true" />Predicted</span>
													: <span className={adminChip("ok")}><Check aria-hidden="true" />Confirmed</span>}
											</td>
											<td className="num">
												{offset === "" ? "–" : row.rule
													? <span className={`lab-rule ${row.rule_offset_days === null ? "lab-warn" : ""}`}><Link2 aria-hidden="true" />{offset}</span>
													: offset}
											</td>
											<td className="num is-worked">{row.predicted ? offsetOf(row.applied_offset_days) : "–"}</td>
										</tr>
									)
								})}
							</tbody>
						</table>
					</div>
					<div className="lab-sheet__foot">
						<span>{rows.length === dates.rows.length ? `${rows.length} dated rows` : `${rows.length} of ${dates.rows.length} dated rows`}</span>
						<span className="lab-spacer" />
						<span>
							{carrying} {carrying === 1 ? "row carries" : "rows carry"} a number{ruled > 0 && `, ${ruled} a rule`}
						</span>
					</div>
				</div>

				{selected && (
					<section className={`${ADMIN_CARD} lab-card lab-card--picked`} aria-label={`How ${selected.label} is dated`}>
						<div className="lab-card__head">
							{pictures.get(dateKey(selected)) && <img src={pictures.get(dateKey(selected))} alt="" className="admin-thumb" />}
							<span className="lab-card__name" title={selected.label}>{selected.label}</span>
							<span className="lab-spacer" />
							<button type="button" className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`} onClick={() => openRecord(selected.resource, selected.id)}>
								<Pencil aria-hidden="true" />
								Open
							</button>
						</div>
						<Steps steps={dateSteps(selected, FORMAT)} follow={follow} />
						<Ends row={selected} />
						<Reach rows={dates.rows} row={selected} show={() => setMovedBy(dateKey(selected))} />
					</section>
				)}
			</div>
		</>
	)
}

/** The applied offset, signed, to two places: "+20.71", "0". */
function offsetOf(days: number): string {
	const rounded = Math.round(days * 100) / 100
	return rounded > 0 ? `+${rounded}` : String(rounded)
}

const Steps = ({ steps, follow }: { steps: DateStep[]; follow: (resource: string, id: number) => void }) => (
	<ol className="lab-steps">
		{steps.map((step) => (
			<li key={step.key} className={`lab-step ${step.result ? "lab-step--result" : ""}`}>
				<span className="lab-step__dot" aria-hidden="true">{step.result ? <Check /> : step.key}</span>
				<div>
					<div className="lab-step__label">{step.label}</div>
					{step.lines.map((line, at) => (
						<div key={at} className="lab-step__work">
							{line.map((part, index) => (typeof part === "string"
								? <span key={index}>{part}</span>
								: <button key={index} type="button" className="lab-step__link" onClick={() => follow(part.resource, part.id)}>{part.text}</button>))}
						</div>
					))}
				</div>
				<span className="lab-step__value">{step.value}</span>
			</li>
		))}
	</ol>
)

/** The end: where it comes from, and whether a rule that places it is obeyed. */
const Ends = ({ row }: { row: LabDateRow }) => {
	if (row.ends === null) return null
	const length = daysBetween(row.jp_start, row.jp_end)
	return (
		<div className="lab-row">
			<div className="lab-row__main">
				<span className="lab-row__title">Ends {day(row.ends)}</span>
				<span className="lab-row__sub">
					{!row.predicted ? "Typed in as the Global end date" : length === null ? "" : `Its JP length, ${length} ${length === 1 ? "day" : "days"}, after the start`}
				</span>
			</div>
			{row.rule_met === true && <span className={adminChip("ok")}><Check aria-hidden="true" />Rule met</span>}
			{row.rule_met === false && <span className={adminChip("warn")}><TriangleAlert aria-hidden="true" />Rule not met</span>}
		</div>
	)
}

/** How many later rows this row's number or rule moves, and the way to list them. */
const Reach = ({ rows, row, show }: { rows: readonly LabDateRow[]; row: LabDateRow; show: () => void }) => {
	const reach = useMemo(() => reachOf(rows, row), [rows, row])
	if (reach === 0) return null
	const own = offsetText(row)
	return (
		<div className="lab-row">
			<div className="lab-row__main">
				<span className="lab-row__title">
					Its {row.rule ? "rule's" : "own"} {own} moves {reach} later {reach === 1 ? "row" : "rows"}
				</span>
				<span className="lab-row__sub">Banners, Champions Meetings and League of Heroes</span>
			</div>
			<button type="button" className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`} onClick={show}>Show them</button>
		</div>
	)
}
