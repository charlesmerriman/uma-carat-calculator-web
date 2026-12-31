/**
 * The Lab's Sheet (notes/data-lab-plan.md, PR 3, canvas shot 04): one table,
 * every row, as a spreadsheet, and since PR 9 one that can be typed in.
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
 * - TYPING (PR 9). Click a cell to pick it; Enter, F2, a double click or just
 *   typing opens it; Enter takes it, Escape leaves it. A block copied from
 *   Google Sheets pastes from the picked cell. Shift and a click (or an
 *   arrow) picks a run of rows in one column for Fill down (Ctrl+D). Find and
 *   replace works on one column of the rows on screen. A column the site
 *   works out, one the admin form does not take, a picture or a list cannot
 *   be typed in. NOTHING HERE SAVES: each changed cell waits, marked, in the
 *   Lab's staged changes (services/labChanges.ts) until Review publishes it.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import {
	ArrowDown, ArrowDownToLine, ArrowUp, Check, ClipboardCheck, Columns3, Copy, Download, Replace, Search, Sparkles, Undo2,
} from "lucide-react"
import { toast } from "sonner"
import { OguriLoading } from "../../../OguriLoading"
import { useAdminView } from "../../../../services/adminModeStore"
import { countLabRecords, dropLabCell, stageCells, useLabChanges } from "../../../../services/labChanges"
import { useLabDay } from "../../../../services/labDay"
import { useLabTable, type LabRow, type LabSnapshot, type LabTable, type LabValue } from "../../../../services/labSnapshot"
import { useSiteAdminSchema } from "../../../../services/siteAdminQueries"
import { formatDate, formatTime } from "../../../../utils/dateFormat"
import { ADMIN_LAB_PATH } from "../../adminRoutes"
import { openAdminEditor } from "../../adminSelection"
import { ADMIN_BUTTON, ADMIN_FIELD, ADMIN_ICON, ADMIN_PRIMARY, adminChip, adminCount, capitalize } from "../../form/adminStyles"
import { recordPanelPath } from "../../panelPages"
import { parseCell, type NameLookup } from "./cellParse"
import {
	fillDown, leftOut, matchesIn, parseBlock, pasteBlock, replaceInColumn, toEdits, type EditContext, type EditOutcome,
} from "./sheetEdit"
import {
	NAME_KEY, cellText, columnsOf, defaultColumns, isDated, isNumeric, onDailyReset, toDelimited, valueOf, viewRows, windowOf,
	type LabelLookup, type SheetColumn, type SheetView, type StateFilter,
} from "./sheetModel"

/** One row's height in px (lab.css `.lab-grid td`: 2.25rem). */
const ROW_HEIGHT = 36
/** The two heading rows, which sit over the top of the scroller, in px. */
const HEAD_HEIGHT = 76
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

	// A typed name finds its row the other way round, any case.
	const names = useMemo<NameLookup>(() => {
		const ids = new Map<string, Map<string, number[]>>()
		for (const item of snapshot.tables) {
			const byName = new Map<string, number[]>()
			for (const row of item.rows) byName.set(row.label.toLowerCase(), [...(byName.get(row.label.toLowerCase()) ?? []), row.id])
			ids.set(item.resource, byName)
		}
		return (name, text) => {
			const held = ids.get(name)
			return held ? held.get(text.trim().toLowerCase()) ?? [] : undefined
		}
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
					? <OguriLoading in="page">Loading the table</OguriLoading>
					: <p role="alert" className="admin-error text-sm">{big.error?.message ?? "That table isn't one the Lab can open."}</p>}
			</>
		)
	}
	// Keyed by table: its columns, filters and scroll start again for another.
	return <SheetBody key={table.resource} table={table} labels={labels} names={names} asOf={snapshot.as_of} picker={picker} section={byName.get(table.resource)?.section ?? "content"} />
}

interface BodyProps {
	table: LabTable
	labels: LabelLookup
	names: NameLookup
	/** The snapshot's `as_of`: what an edit made here was made on. */
	asOf: number
	picker: React.ReactNode
	/** The API's section for the table, for a record's address in the panel. */
	section: string
}

/** The picked cell, by row id and column key (rows move under a sort), and the row a range runs to. */
interface Cursor {
	row: number
	column: string
	last?: number
}

const SheetBody = ({ table, labels, names, asOf, picker, section }: BodyProps) => {
	const navigate = useNavigate()
	const adminView = useAdminView()
	const dated = isDated(table)
	const columns = useMemo(() => columnsOf(table), [table])
	const [shownKeys, setShownKeys] = useState(() => new Set(defaultColumns(columns)))
	const [choosing, setChoosing] = useState(false)
	// Whether Copy for Sheets and the CSV start with the Name column.
	const [copyName, setCopyName] = useState(true)
	const [view, setView] = useState<SheetView>({
		search: "",
		filters: {},
		state: "all",
		// A calendar reads in calendar order; any other table in the order it is stored.
		sort: dated ? { key: "=starts", descending: false } : null,
	})
	const shown = useMemo(() => columns.filter((column) => shownKeys.has(column.key)), [columns, shownKeys])
	// Searched, filtered and sorted on what is STORED: a row does not jump away under the cell being typed in.
	const rows = useMemo(() => viewRows(table, columns, shown, view, labels), [table, columns, shown, view, labels])

	// What is typed here waits in the Lab's staged changes (services/labChanges.ts) until Review publishes it.
	const allStaged = useLabChanges()
	// On a past day (services/labDay.ts) the sheet shows that day and nothing typed since: what waits in Review is about now.
	const pastDay = useLabDay() !== null
	const staged = useMemo(() => {
		const held = new Map<string, LabValue>()
		if (pastDay) return held
		for (const edit of allStaged) if (edit.resource === table.resource) held.set(`${edit.id}:${edit.field}`, edit.value)
		return held
	}, [allStaged, table.resource, pastDay])
	const valueAt = useCallback((row: LabRow, column: SheetColumn): LabValue => {
		const key = `${row.id}:${column.name}`
		return !column.worked && staged.has(key) ? (staged.get(key) as LabValue) : valueOf(row, column)
	}, [staged])
	const context = useMemo<EditContext>(() => ({ labels, names, valueAt }), [labels, names, valueAt])
	const canType = columns.some((column) => column.editable)

	const [cursor, setCursor] = useState<Cursor | null>(null)
	/** The text in the open cell, or null when none is open. */
	const [typing, setTyping] = useState<string | null>(null)
	const [replacing, setReplacing] = useState(false)
	const [find, setFind] = useState({ column: "", find: "", replace: "" })
	const rowIndex = useMemo(() => new Map(rows.map((row, index) => [row.id, index])), [rows])
	const at = cursor ? { row: rowIndex.get(cursor.row) ?? -1, column: shown.findIndex((column) => column.key === cursor.column) } : null
	const here = at && at.row >= 0 && at.column >= 0 ? { ...at, lastRow: Math.max(at.row, cursor?.last !== undefined ? rowIndex.get(cursor.last) ?? at.row : at.row) } : null
	const hereRow = here ? rows[here.row] : null
	const hereColumn = here ? shown[here.column] : null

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
			await navigator.clipboard.writeText(toDelimited(rows, shown, "\t", labels, { withName: copyName }))
			toast.success(`Copied ${rows.length} rows. Paste them into a sheet.`)
		} catch {
			toast.error("The browser didn't allow the copy. Download the CSV instead.")
		}
	}

	/** Stage what an edit made, and say what it left out. */
	const stage = (result: EditOutcome) => {
		const done = stageCells(toEdits(result.cells, table.resource, asOf))
		if (done.inTray > 0) toast.error("That record already has an edit in the changes tray. Publish or drop that one first.")
		const left = leftOut(result)
		if (left) toast.warning(left)
	}

	/** Move the picked cell, keeping it on the grid and in view. */
	const moveTo = (row: number, column: number, extend = false) => {
		const nextRow = rows[Math.min(rows.length - 1, Math.max(0, row))]
		const nextColumn = shown[Math.min(shown.length - 1, Math.max(0, column))]
		if (!nextRow || !nextColumn) return
		setCursor(extend && cursor ? { ...cursor, last: nextRow.id } : { row: nextRow.id, column: nextColumn.key })
		const element = scroller.current
		const index = rowIndex.get(nextRow.id) ?? 0
		if (!element) return
		// The two heading rows cover the top of the scroller.
		const top = index * ROW_HEIGHT
		if (top < element.scrollTop) element.scrollTop = top
		else if (top + ROW_HEIGHT > element.scrollTop + element.clientHeight - HEAD_HEIGHT) element.scrollTop = top + ROW_HEIGHT - element.clientHeight + HEAD_HEIGHT
	}

	const startTyping = (text?: string) => {
		if (!hereRow || !hereColumn?.editable) return
		setCursor({ row: hereRow.id, column: hereColumn.key })
		setTyping(text ?? cellText(valueAt(hereRow, hereColumn), hereColumn, labels))
	}

	/** Take what was typed. False when the cell refused it, and the cell stays open. */
	const commit = (text: string): boolean => {
		if (!hereRow || !hereColumn) return true
		const parsed = parseCell(text, hereColumn, { current: valueAt(hereRow, hereColumn), labels, names })
		if (!parsed.ok) {
			toast.error(parsed.message)
			return false
		}
		stage({ cells: [{ row: hereRow, column: hereColumn, value: parsed.value }], readOnly: 0, overflow: 0, refused: [] })
		setTyping(null)
		scroller.current?.focus()
		return true
	}

	const fill = () => {
		if (!here || !hereColumn || here.lastRow <= here.row) return
		stage(fillDown(rows, hereColumn, here.row, here.lastRow, context))
	}

	const putBack = () => {
		if (!here || !hereColumn) return
		for (let index = here.row; index <= here.lastRow; index += 1) dropLabCell(table.resource, rows[index].id, hereColumn.name)
	}

	const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
		// Keys typed into a filter, a heading or the open cell are theirs.
		if (event.target !== event.currentTarget || !here || typing !== null) return
		const command = event.ctrlKey || event.metaKey
		const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }
		if (moves[event.key]) {
			event.preventDefault()
			const [down, across] = moves[event.key]
			// Shift and an up or down arrow grows the range, in one column.
			if (event.shiftKey && across === 0) moveTo(here.lastRow + down, here.column, true)
			else moveTo(here.row + down, here.column + across)
		} else if (event.key === "Enter" || event.key === "F2") {
			event.preventDefault()
			startTyping()
		} else if (event.key === "Escape") {
			setCursor(null)
		} else if (!canType) {
			return
		} else if (command && event.key.toLowerCase() === "d") {
			event.preventDefault()
			fill()
		} else if (event.key === "Delete" || event.key === "Backspace") {
			event.preventDefault()
			if (hereColumn) stage(pasteBlock([[""]], rows, shown, here, context))
		} else if (!command && !event.altKey && event.key.length === 1) {
			// A character starts the cell over with it, as a spreadsheet does.
			event.preventDefault()
			startTyping(event.key)
		}
	}

	const onPaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
		if (event.target !== event.currentTarget || !here || typing !== null || !canType) return
		event.preventDefault()
		const block = parseBlock(event.clipboardData.getData("text/plain"))
		if (block.length > 0) stage(pasteBlock(block, rows, shown, here, context))
	}

	const onCopy = (event: React.ClipboardEvent<HTMLDivElement>) => {
		if (event.target !== event.currentTarget || !here || !hereColumn || typing !== null) return
		event.preventDefault()
		const lines = rows.slice(here.row, here.lastRow + 1).map((row) => cellText(valueAt(row, hereColumn), hereColumn, labels))
		event.clipboardData.setData("text/plain", lines.join("\n"))
	}

	const sortIcon = (key: string) => view.sort?.key === key && (view.sort.descending ? <ArrowDown aria-hidden="true" /> : <ArrowUp aria-hidden="true" />)
	const ariaSort = (key: string) => (view.sort?.key === key ? (view.sort.descending ? "descending" : "ascending") : undefined)

	const typable = shown.filter((column) => column.editable)
	const findColumn = typable.find((column) => column.key === find.column) ?? (hereColumn?.editable ? hereColumn : typable[0])
	const found = replacing && findColumn ? matchesIn(rows, findColumn, find.find, context).length : 0
	const rangeStaged = here && hereColumn
		? rows.slice(here.row, here.lastRow + 1).some((row) => staged.has(`${row.id}:${hereColumn.name}`))
		: false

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
							{/* Name is the grid's frozen column (it opens the record), so it
							    stays on screen; this leaves it out of the copy and the CSV,
							    for a clean "ƒ Starts, ƒ Ends" paste (the team, 2026-12-04). */}
							{/* Not just "Name": a table with a `name` field lists that as Name below. */}
							<label title="The grid always shows it. Untick to leave it out of Copy for Sheets and the CSV.">
								<input type="checkbox" checked={copyName} onChange={(event) => setCopyName(event.target.checked)} />
								Copy the Name column
							</label>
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
				<button type="button" className={ADMIN_BUTTON} onClick={() => download(`${table.resource}.csv`, toDelimited(rows, shown, ",", labels, { withName: copyName }))}>
					<Download aria-hidden="true" />
					Download CSV
				</button>
			</div>

			{canType && (
				<div className="lab-head lab-edit-bar" role="toolbar" aria-label="Edit">
					<button type="button" className={ADMIN_BUTTON} title="Fill down (Ctrl+D)" disabled={!here || !hereColumn?.editable || here.lastRow <= here.row} onClick={fill}>
						<ArrowDownToLine aria-hidden="true" />
						Fill down
					</button>
					<button type="button" className={ADMIN_BUTTON} aria-expanded={replacing} onClick={() => setReplacing(!replacing)}>
						<Replace aria-hidden="true" />
						Find and replace
					</button>
					<button type="button" className={ADMIN_BUTTON} disabled={!rangeStaged} onClick={putBack}>
						<Undo2 aria-hidden="true" />
						Put back
					</button>
					{replacing && findColumn && (
						<form
							className="lab-replace"
							onSubmit={(event) => {
								event.preventDefault()
								stage(replaceInColumn(rows, findColumn, find.find, find.replace, context))
							}}
						>
							<select aria-label="Column" value={findColumn.key} onChange={(event) => setFind({ ...find, column: event.target.value })} className={ADMIN_FIELD}>
								{typable.map((column) => <option key={column.key} value={column.key}>{column.label}</option>)}
							</select>
							<input type="text" aria-label="Find" placeholder="Find" value={find.find} onChange={(event) => setFind({ ...find, find: event.target.value })} className={ADMIN_FIELD} />
							<input type="text" aria-label="Replace with" placeholder="Replace with" value={find.replace} onChange={(event) => setFind({ ...find, replace: event.target.value })} className={ADMIN_FIELD} />
							<button type="submit" className={ADMIN_BUTTON} disabled={found === 0}>
								{found === 1 ? "Replace in 1 row" : `Replace in ${found} rows`}
							</button>
						</form>
					)}
					<span className="lab-spacer" />
					{allStaged.length > 0 && (
						<Link to={`${ADMIN_LAB_PATH}/review`} className={ADMIN_PRIMARY}>
							<ClipboardCheck aria-hidden="true" />
							Review
							<span className={adminCount()}>{countLabRecords(allStaged)}</span>
						</Link>
					)}
				</div>
			)}

			<div className="lab-sheet">
				<div
					ref={scroller}
					className="lab-sheet__scroll"
					// Focusable, so the arrow keys, typing and a paste reach the picked cell.
					tabIndex={0}
					aria-label={`${capitalize(table.label_plural)}, cells`}
					onKeyDown={onKeyDown}
					onPaste={onPaste}
					onCopy={onCopy}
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
								const inRange = here !== null && index >= here.row && index <= here.lastRow
								return (
									<tr key={row.id} aria-rowindex={index + 1}>
										<td className="lab-n">{index + 1}</td>
										<td className="lab-frozen">
											<div className="lab-name">
												{row.picture && <img src={row.picture} alt="" loading="lazy" className="admin-thumb" />}
												<button type="button" onClick={() => open(row)} title={row.label}>{row.label}</button>
											</div>
										</td>
										{shown.map((column) => {
											const picked = inRange && cursor?.column === column.key
											const isStaged = !column.worked && staged.has(`${row.id}:${column.name}`)
											return (
												<Cell
													key={column.key}
													row={row}
													column={column}
													labels={labels}
													value={valueAt(row, column)}
													picked={picked}
													stored={isStaged ? cellText(valueOf(row, column), column, labels) : undefined}
													typing={picked && index === here?.row ? typing : null}
													onPick={(extend) => {
														if (typing !== null) return
														setCursor(extend && cursor?.column === column.key ? { ...cursor, last: row.id } : { row: row.id, column: column.key })
													}}
													onOpen={() => {
														if (!column.editable) return
														setCursor({ row: row.id, column: column.key })
														setTyping(cellText(valueAt(row, column), column, labels))
													}}
													onType={setTyping}
													onCommit={commit}
													onCancel={() => {
														setTyping(null)
														scroller.current?.focus()
													}}
												/>
											)
										})}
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
					{staged.size > 0 && <span className="text-admin">{staged.size === 1 ? "1 cell not saved" : `${staged.size} cells not saved`}</span>}
					<span className="lab-spacer" />
					{dated && <span><span aria-hidden="true" className="text-admin">ƒ</span> Worked out by the site</span>}
				</div>
			</div>
		</>
	)
}

interface CellProps {
	row: LabRow
	column: SheetColumn
	labels: LabelLookup
	/** What the cell holds now: a staged value, else the stored one. */
	value: LabValue
	picked: boolean
	/** Set on a cell changed and not saved: what is stored, as text. */
	stored?: string
	/** The text being typed, when this cell is the open one. */
	typing: string | null
	onPick: (extend: boolean) => void
	onOpen: () => void
	onType: (text: string) => void
	onCommit: (text: string) => boolean
	onCancel: () => void
}

const Cell = ({ row, column, labels, value, picked, stored, typing, onPick, onOpen, onType, onCommit, onCancel }: CellProps) => {
	const classes = [
		isNumeric(column) ? "num" : "",
		column.worked ? "is-worked" : "",
		picked ? "is-sel" : "",
		stored !== undefined ? "is-edited" : "",
	].join(" ")
	const pick = { onClick: (event: React.MouseEvent) => onPick(event.shiftKey), onDoubleClick: onOpen }
	const notSaved = stored !== undefined ? `Not saved. Stored: ${stored === "" ? "–" : stored}` : undefined

	if (typing !== null) {
		const name = `${column.label}, ${row.label}`
		// A choice or a yes/no is picked, not spelled.
		if (column.type === "choice" || column.type === "boolean") {
			const options = column.type === "boolean" ? [["Yes", "Yes"], ["No", "No"]] : [...(column.choices ?? [])].map(([, label]) => [label, label])
			return (
				<td className={`${classes} lab-typing`}>
					<select
						autoFocus
						aria-label={name}
						value={typing}
						onChange={(event) => onCommit(event.target.value)}
						onKeyDown={(event) => { if (event.key === "Escape") onCancel() }}
						onBlur={onCancel}
					>
						<option value="">–</option>
						{options.map(([text, label]) => <option key={text} value={text}>{label}</option>)}
					</select>
				</td>
			)
		}
		return (
			<td className={`${classes} lab-typing`}>
				<input
					type="text"
					autoFocus
					aria-label={name}
					value={typing}
					onChange={(event) => onType(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === "Enter") {
							event.preventDefault()
							onCommit(typing)
						} else if (event.key === "Escape") onCancel()
					}}
					// Leaving the cell takes what was typed; a value it can't hold is dropped with its reason shown.
					onBlur={() => { if (!onCommit(typing)) onCancel() }}
				/>
			</td>
		)
	}

	// Predicted or Confirmed is a state, so it is drawn as the state chip the Library uses.
	if (column.worked && column.name === "predicted" && row.computed?.starts) {
		return (
			<td className={classes} {...pick}>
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
			<td className={`${classes} lab-date`} title={notSaved ?? full} {...pick}>
				{formatDate(value)}
				{!onDailyReset(value) && <span className="lab-time">{formatTime(value)}</span>}
			</td>
		)
	}
	const text = column.worked && column.name === "predicted" ? "" : cellText(value, column, labels)
	// An empty cell gets an en dash, so a blank reads as "nothing here" and not as a gap.
	return <td className={classes} title={notSaved ?? (text.length > 18 ? text : undefined)} {...pick}>{text === "" ? "–" : text}</td>
}
