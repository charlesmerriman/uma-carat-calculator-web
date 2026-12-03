/**
 * The Lab's Sheet (notes/data-lab-plan.md, PR 3, canvas shot 04): one table,
 * every row, as a spreadsheet. Read-only in this PR; typing in a cell arrives
 * with release B.
 *
 * - Pick a table (the Library's groups). The three big ones (skills, support
 *   cards, umas) are read when opened, the rest are already in the snapshot.
 * - The first column is the record's name and stays put under a sideways
 *   scroll. A column the site WORKS OUT (a dated row's effective dates) wears
 *   the ƒ mark and sits on the well, so "typed" and "worked out" never blur.
 * - Search, a filter under each heading, a sort on any heading, Columns.
 * - Copy for Sheets (tab-separated, to the clipboard) and Download CSV write
 *   exactly the rows and columns on screen.
 * - Only the rows in view are drawn (`windowOf`): 2,255 skills would be
 *   45,000 cells otherwise.
 * - A name opens the record: the editor at the side with Admin view on, the
 *   record's own page without it.
 */

import { useEffect, useMemo, useRef, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { ArrowDown, ArrowUp, Check, Columns3, Copy, Download, Search, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { useAdminView } from "../../../../services/adminModeStore"
import { useLabTable, type LabRow, type LabSnapshot, type LabTable } from "../../../../services/labSnapshot"
import { useSiteAdminSchema } from "../../../../services/siteAdminQueries"
import { formatDate, formatTime } from "../../../../utils/dateFormat"
import { OguriSpinner } from "../../../OguriSpinner"
import { ADMIN_LAB_PATH } from "../../adminRoutes"
import { openAdminEditor } from "../../adminSelection"
import { ADMIN_BUTTON, ADMIN_FIELD, ADMIN_ICON, adminChip, adminCount, capitalize } from "../../form/adminStyles"
import { recordPanelPath } from "../../panelPages"
import {
	NAME_KEY, cellText, columnsOf, defaultColumns, isDated, isNumeric, onDailyReset, toDelimited, valueOf, viewRows, windowOf,
	type LabelLookup, type SheetColumn, type SheetView, type StateFilter,
} from "./sheetModel"

/** One row's height in px (lab.css `.lab-grid td`: 2.25rem). */
const ROW_HEIGHT = 36
/** The frozen name column's width, in rem. */
const NAME_WIDTH = 15
/** The row-number column's width, in rem (lab.css `.lab-n`, and the frozen name's `left`). */
const NUMBER_WIDTH = 2.5

const STATES: ReadonlyArray<{ id: StateFilter; label: string }> = [
	{ id: "all", label: "All" },
	{ id: "predicted", label: "Predicted" },
	{ id: "confirmed", label: "Confirmed" },
]

/** A file the browser saves, from text built in the page. */
function download(name: string, text: string): void {
	const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }))
	const link = document.createElement("a")
	link.href = url
	link.download = name
	link.click()
	URL.revokeObjectURL(url)
}

export const LabSheet = ({ snapshot }: { snapshot: LabSnapshot }) => {
	const { resource: wanted } = useParams()
	const navigate = useNavigate()
	const schema = useSiteAdminSchema()
	// No table in the address: the first one, which is the banner calendar.
	const resource = wanted ?? snapshot.tables[0]?.resource ?? null
	const held = snapshot.tables.find((table) => table.resource === resource)
	const big = useLabTable(resource !== null && !held && snapshot.left_out.includes(resource) ? resource : null)
	const table = held ?? big.data ?? null

	// A foreign key's cell shows the other row's name, when the snapshot holds that table.
	const labels = useMemo<LabelLookup>(() => {
		const names = new Map<string, Map<number, string>>()
		for (const item of snapshot.tables) names.set(item.resource, new Map(item.rows.map((row) => [row.id, row.label])))
		return (name, id) => names.get(name)?.get(id)
	}, [snapshot])

	// The picker: the Library's groups, with the big tables listed where they belong.
	const byName = new Map(schema.data?.resources.map((item) => [item.name, item]))
	const pickable = new Set([...snapshot.tables.map((item) => item.resource), ...snapshot.left_out])
	const groups = (schema.data?.groups ?? [])
		.map((group) => ({ ...group, resources: group.resources.filter((name) => pickable.has(name)) }))
		.filter((group) => group.resources.length > 0)
	const nameOf = (name: string) => capitalize(byName.get(name)?.label_plural ?? snapshot.tables.find((item) => item.resource === name)?.label_plural ?? name)

	const picker = (
		<label className="lab-pick">
			<span>Table</span>
			<select aria-label="Table" value={resource ?? ""} onChange={(event) => navigate(`${ADMIN_LAB_PATH}/sheet/${event.target.value}`)}>
				{groups.length > 0
					? groups.map((group) => (
						<optgroup key={group.key} label={group.label}>
							{group.resources.map((name) => <option key={name} value={name}>{nameOf(name)}</option>)}
						</optgroup>
					))
					: [...pickable].map((name) => <option key={name} value={name}>{nameOf(name)}</option>)}
			</select>
			{table && <span className={adminCount()}>{table.count}</span>}
		</label>
	)

	if (!table) {
		return (
			<>
				<div className="lab-head">{picker}</div>
				{big.isPending && big.fetchStatus !== "idle"
					? <OguriSpinner />
					: <p role="alert" className="admin-error text-sm">{big.error?.message ?? "That table isn't one the Lab can open."}</p>}
			</>
		)
	}
	// Keyed by table: its columns, filters and scroll start again for another.
	return <SheetBody key={table.resource} table={table} labels={labels} picker={picker} section={byName.get(table.resource)?.section ?? "content"} />
}

interface BodyProps {
	table: LabTable
	labels: LabelLookup
	picker: React.ReactNode
	/** The API's section for the table, for a record's address in the panel. */
	section: string
}

const SheetBody = ({ table, labels, picker, section }: BodyProps) => {
	const navigate = useNavigate()
	const adminView = useAdminView()
	const dated = isDated(table)
	const columns = useMemo(() => columnsOf(table), [table])
	const [shownKeys, setShownKeys] = useState(() => new Set(defaultColumns(columns)))
	const [choosing, setChoosing] = useState(false)
	const [view, setView] = useState<SheetView>({
		search: "",
		filters: {},
		state: "all",
		// A calendar reads in calendar order; any other table in the order it is stored.
		sort: dated ? { key: "=starts", descending: false } : null,
	})
	const shown = useMemo(() => columns.filter((column) => shownKeys.has(column.key)), [columns, shownKeys])
	const rows = useMemo(() => viewRows(table, columns, shown, view, labels), [table, columns, shown, view, labels])

	// Only the rows in view are drawn.
	const scroller = useRef<HTMLDivElement>(null)
	const [scroll, setScroll] = useState({ top: 0, height: 720 })
	const visible = windowOf(scroll.top, scroll.height, ROW_HEIGHT, rows.length)

	// A calendar opens on today: the first row that has not ended yet, a few rows down
	// from the top so what just ended is still in view. Once, when the table opens.
	useEffect(() => {
		const element = scroller.current
		if (!element) return
		setScroll({ top: element.scrollTop, height: element.clientHeight })
		if (!dated) return
		const now = new Date().toISOString()
		const index = rows.findIndex((row) => (row.computed?.ends ?? row.computed?.starts ?? "") >= now)
		if (index > 3) element.scrollTop = (index - 3) * ROW_HEIGHT
		// eslint-disable-next-line react-hooks/exhaustive-deps -- once per table (the component is keyed by it)
	}, [])

	const sortBy = (key: string) => {
		setView((current) => ({
			...current,
			// A second click turns it round; a third puts the table's own order back.
			sort: current.sort?.key !== key ? { key, descending: false } : current.sort.descending ? null : { key, descending: true },
		}))
	}

	const open = (row: LabRow) => {
		if (adminView) openAdminEditor(table.resource, String(row.id))
		else navigate(recordPanelPath(section, table.resource, row.id))
	}

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(toDelimited(rows, shown, "\t", labels))
			toast.success(`Copied ${rows.length} rows. Paste them into a sheet.`)
		} catch {
			toast.error("The browser didn't allow the copy. Download the CSV instead.")
		}
	}

	const sortIcon = (key: string) => view.sort?.key === key && (view.sort.descending ? <ArrowDown aria-hidden="true" /> : <ArrowUp aria-hidden="true" />)
	const ariaSort = (key: string) => (view.sort?.key === key ? (view.sort.descending ? "descending" : "ascending") : undefined)

	return (
		<>
			<div className="lab-head">
				{picker}
				<label className="lab-search">
					<span className="sr-only">Search this table</span>
					<Search aria-hidden="true" />
					<input
						type="search"
						value={view.search}
						onChange={(event) => setView({ ...view, search: event.target.value })}
						placeholder="Search this table"
						className={`${ADMIN_FIELD} admin-field--icon`}
					/>
				</label>
				{dated && (
					<div className="admin-seg" role="group" aria-label="Dates">
						{STATES.map((state) => (
							<button key={state.id} type="button" aria-pressed={view.state === state.id} onClick={() => setView({ ...view, state: state.id })}>
								{state.label}
							</button>
						))}
					</div>
				)}
				<span className="lab-spacer" />
				<div className="lab-columns">
					<button type="button" aria-label="Columns" title="Columns" aria-expanded={choosing} className={`${ADMIN_BUTTON} ${ADMIN_ICON}`} onClick={() => setChoosing(!choosing)}>
						<Columns3 aria-hidden="true" />
					</button>
					{choosing && (
						<div className="lab-columns__list" role="group" aria-label="Columns shown">
							{columns.map((column) => (
								<label key={column.key}>
									<input
										type="checkbox"
										checked={shownKeys.has(column.key)}
										onChange={(event) => {
											const next = new Set(shownKeys)
											if (event.target.checked) next.add(column.key)
											else next.delete(column.key)
											setShownKeys(next)
										}}
									/>
									{column.worked ? `ƒ ${column.label}` : column.label}
								</label>
							))}
						</div>
					)}
				</div>
				<button type="button" className={ADMIN_BUTTON} onClick={() => void copy()}>
					<Copy aria-hidden="true" />
					Copy for Sheets
				</button>
				<button type="button" className={ADMIN_BUTTON} onClick={() => download(`${table.resource}.csv`, toDelimited(rows, shown, ",", labels))}>
					<Download aria-hidden="true" />
					Download CSV
				</button>
			</div>

			<div className="lab-sheet">
				<div
					ref={scroller}
					className="lab-sheet__scroll"
					onScroll={(event) => setScroll({ top: event.currentTarget.scrollTop, height: event.currentTarget.clientHeight })}
				>
					{/* A fixed layout needs a width of its own: the columns', added up. The sheet
					    stretches them when the table is narrower than its box (lab.css min-width). */}
					<table
						className="lab-grid"
						aria-label={capitalize(table.label_plural)}
						aria-rowcount={rows.length}
						style={{ width: `${NUMBER_WIDTH + NAME_WIDTH + shown.reduce((sum, column) => sum + column.width, 0)}rem` }}
					>
						<colgroup>
							<col style={{ width: `${NUMBER_WIDTH}rem` }} />
							<col style={{ width: `${NAME_WIDTH}rem` }} />
							{shown.map((column) => <col key={column.key} style={{ width: `${column.width}rem` }} />)}
						</colgroup>
						<thead>
							<tr>
								<th className="lab-n" aria-label="Row" />
								<th className="lab-frozen" aria-sort={ariaSort(NAME_KEY)}>
									<button type="button" onClick={() => sortBy(NAME_KEY)}>Name{sortIcon(NAME_KEY)}</button>
								</th>
								{shown.map((column) => (
									<th key={column.key} className={`${isNumeric(column) ? "num" : ""} ${column.worked ? "is-worked" : ""}`} aria-sort={ariaSort(column.key)}>
										<button type="button" onClick={() => sortBy(column.key)} title={column.worked ? `${column.label}, worked out by the site` : column.label}>
											{column.worked && <span aria-hidden="true">ƒ</span>}
											{column.heading}
											{sortIcon(column.key)}
										</button>
									</th>
								))}
							</tr>
							<tr className="lab-filters">
								<th className="lab-n" />
								<th className="lab-frozen" />
								{shown.map((column) => (
									<th key={column.key}>
										<input
											type="text"
											aria-label={`Filter ${column.label}`}
											value={view.filters[column.key] ?? ""}
											onChange={(event) => setView({ ...view, filters: { ...view.filters, [column.key]: event.target.value } })}
										/>
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{/* The rows above and below the ones drawn, as one empty row each. */}
							{visible.before > 0 && <tr aria-hidden="true"><td colSpan={shown.length + 2} style={{ height: visible.before, padding: 0, border: 0 }} /></tr>}
							{rows.slice(visible.first, visible.last).map((row, offset) => {
								const index = visible.first + offset
								return (
									<tr key={row.id} aria-rowindex={index + 1}>
										<td className="lab-n">{index + 1}</td>
										<td className="lab-frozen">
											<div className="lab-name">
												{row.picture && <img src={row.picture} alt="" loading="lazy" className="admin-thumb" />}
												<button type="button" onClick={() => open(row)} title={row.label}>{row.label}</button>
											</div>
										</td>
										{shown.map((column) => <Cell key={column.key} row={row} column={column} labels={labels} />)}
									</tr>
								)
							})}
							{visible.after > 0 && <tr aria-hidden="true"><td colSpan={shown.length + 2} style={{ height: visible.after, padding: 0, border: 0 }} /></tr>}
						</tbody>
					</table>
				</div>
				<div className="lab-sheet__foot">
					<span>{rows.length === table.count ? `${table.count} rows` : `${rows.length} of ${table.count} rows`}</span>
					<span>{shown.length} of {columns.length} columns</span>
					<span className="lab-spacer" />
					{dated && <span><span aria-hidden="true" className="text-admin">ƒ</span> Worked out by the site</span>}
				</div>
			</div>
		</>
	)
}

const Cell = ({ row, column, labels }: { row: LabRow; column: SheetColumn; labels: LabelLookup }) => {
	const value = valueOf(row, column)
	const classes = `${isNumeric(column) ? "num" : ""} ${column.worked ? "is-worked" : ""}`
	// Predicted or Confirmed is a state, so it is drawn as the state chip the Library uses.
	if (column.worked && column.name === "predicted" && row.computed?.starts) {
		return (
			<td className={classes}>
				{value
					? <span className={adminChip("warn")}><Sparkles aria-hidden="true" />Predicted</span>
					: <span className={adminChip("ok")}><Check aria-hidden="true" />Confirmed</span>}
			</td>
		)
	}
	// A stored date is drawn as its day. Its time is drawn only when it is off the
	// daily reset, under the day: that is the odd one out, and worth the second line.
	if (!column.worked && column.type === "datetime" && typeof value === "string" && value !== "") {
		const full = `${formatDate(value)} ${formatTime(value)}`
		return (
			<td className={`${classes} lab-date`} title={full}>
				{formatDate(value)}
				{!onDailyReset(value) && <span className="lab-time">{formatTime(value)}</span>}
			</td>
		)
	}
	const text = column.worked && column.name === "predicted" ? "" : cellText(value, column, labels)
	// An empty cell gets an en dash, so a blank reads as "nothing here" and not as a gap.
	return <td className={classes} title={text.length > 18 ? text : undefined}>{text === "" ? "–" : text}</td>
}
