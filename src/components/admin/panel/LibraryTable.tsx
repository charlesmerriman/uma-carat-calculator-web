/**
 * One table of the Library: the Django admin's list for that table, through
 * the site's admin API (its own search, filters, sort and pages, read from
 * the same query parameters, kept in the address so Back works). A row opens
 * its record. A column the Django admin lets you edit in place (`editable`)
 * is edited in place here too: the cell reads the record first (the list
 * carries no version), then saves just that field through `publish`.
 *
 * A table with source links (windows, CMs, LoHs, events) has a JP and a Global
 * button in each row that names them, and "Open all sources": one
 * list of every link of the rows in view, each opening in its own tab. A
 * list and not a burst of tabs, since a browser blocks one click that opens
 * many (notes/admin-mode-plan.md, PR 8).
 *
 * `?attention=<key>` is a needs-attention check's rows (PR 10): the API swaps
 * the key for the ids, and a chip names the check, with a way back to every row.
 *
 * Rows can be ticked (PR 12) where the table has a field to set on many rows
 * or a list action: the bar (form/BulkBar.tsx) then edits them all at once.
 * Ticks belong to the list as shown: a new search, filter, sort or page
 * starts with none.
 *
 * THE DRAWING (notes/admin-overhaul-plan.md). A picture column is drawn first,
 * wherever the API lists it (only the drawing moves: a column keeps its own
 * `order_index` for the sort). A Confirmed or Predicted status is a chip. The
 * name takes the room the other columns leave. A ticked row wears the admin's
 * wash.
 *
 * A GRID for the two tables that are pictures (umas, support cards): the same
 * rows, ticks and bulk bar as tiles, each drawn in the site's own frame from
 * the catalogue (FramedUma, FramedCard), since the list sends only the
 * bordered file. The choice is remembered on the device.
 */

import { useEffect, useRef, useState, type ReactNode } from "react"
import { Link, useParams, useSearchParams } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, Columns3, ExternalLink, LayoutGrid, Plus, Rows3, Search, Sparkles, X } from "lucide-react"
import { OguriLoading } from "../../OguriLoading"
import { useAttention, useRecord, useResourceList, publish, siteAdminKeys, useSiteAdminSchema } from "../../../services/siteAdminQueries"
import { siteAdminFetch } from "../../../services/siteAdminFetchCalls"
import type { AdminRecord, DisplayValue, SourceLink } from "../../../types/siteAdmin"
import { formatDate, formatTime } from "../../../utils/dateFormat"
import { ToggleSwitch } from "../../ToggleSwitch"
import { usePvpCatalogue } from "../../../hooks/usePvpCatalogue"
import { FramedCard } from "../../FramedCard"
import { FramedUma } from "../../FramedUma"
import { ADMIN_BUTTON, ADMIN_CARD, ADMIN_FIELD, ADMIN_ICON, ADMIN_INPUT, ADMIN_PRIMARY, ADMIN_QUIET, ADMIN_SMALL, adminChip, adminCount, capitalize } from "../form/adminStyles"
import { djangoAdminUrl } from "../adminRoutes"
import { AdminDialog } from "../form/AdminDialog"
import { BulkBar } from "../form/BulkBar"
import { SourceButton, SourceLinks } from "../form/SourceLinks"

/** A row's picture, as the list sends one. */
function isPicture(value: DisplayValue | undefined): value is { image: string } {
	return typeof value === "object" && value !== null && "image" in value
}

/** The API's own words in the status column of the JP-first tables. */
const STATUS_CHIPS: Record<string, ReactNode> = {
	Confirmed: <span className={adminChip("ok")}><Check aria-hidden="true" />Confirmed</span>,
	Predicted: <span className={adminChip("warn")}><Sparkles aria-hidden="true" />Predicted</span>,
}

/** The two source columns (admin.py, SourceLinksMixin), and which of a row's
 *  `sources` each one opens: the cell itself carries only the word. */
const SOURCE_COLUMNS: Record<string, string> = { jp_source: "JP source", global_source: "Global source" }

function Cell({ name, value, sources }: { name: string; value: DisplayValue; sources?: SourceLink[] }) {
	// Empty is an en dash at full strength, never a dimmed word.
	if (value === null || value === undefined || value === "" || value === "\u2014") return <span className="text-(--admin-ink-2)">{"\u2013"}</span>
	if (isPicture(value)) return <img src={value.image} alt="" loading="lazy" className="admin-thumb" />
	if (typeof value === "boolean") return <span>{value ? "Yes" : "No"}</span>
	if (name === "global_dates_status" && typeof value === "string" && STATUS_CHIPS[value]) return STATUS_CHIPS[value]
	// An empty source cell left above as a dash, so the first match is the
	// record's own link and never an "other source" given the same label.
	const source = SOURCE_COLUMNS[name] && sources?.find((link) => link.label === SOURCE_COLUMNS[name])
	if (source) return <SourceButton link={source} short={String(value)} />
	// A date and time arrives as the API's own timestamp ("2023-01-20T22:00:00Z"):
	// shown as every other date on the site is, with the time in the title.
	if (typeof value === "string" && TIMESTAMP.test(value)) {
		return <time dateTime={value} title={`${formatDate(value)} ${formatTime(value)}`} className="tabular-nums">{formatDate(value)}</time>
	}
	return <span className={LONG_TEXT} title={String(value)}>{String(value)}</span>
}

/** The tables drawn as a grid of pictures, and whose frame each tile wears. */
const GRID_KINDS: Record<string, "uma" | "card"> = { uma: "uma", supportcard: "card" }

const VIEW_KEY = "uma-planner-admin-library-view"
/** The columns an editor has hidden, by table: `{ bannertimeline: ["schedule_offset_display"] }`. */
const COLUMNS_KEY = "uma-planner-admin-library-columns"

/**
 * A tile's art, in the site's own frame. The list sends only the bordered
 * file, so the frame's art comes from the catalogue the Encyclopedia already
 * loads, by the row's id. A row the catalogue does not hold (a placeholder
 * card, "(All)") is not an uma or a card the site draws: it shows its file.
 */
function GridArt({ kind, id, fallback }: { kind: "uma" | "card"; id: number; fallback: string | null }) {
	const catalogue = usePvpCatalogue()
	if (catalogue.status === "ready") {
		const uma = kind === "uma" ? catalogue.umasById.get(id) : undefined
		if (uma) return <FramedUma src={uma.portrait} layers={uma.portrait_layers} className="w-full" />
		const card = kind === "card" ? catalogue.cardsById.get(id) : undefined
		if (card) return <FramedCard card={card} className="w-full" />
	}
	return fallback
		? <img src={fallback} alt="" loading="lazy" className="aspect-square w-full rounded-lg object-contain" />
		: <div className="admin-well aspect-square w-full" />
}

const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/

/**
 * A text cell's width cap, with the full text in the title. Cells stay on one
 * line, so without a cap a column is as wide as its longest value: one
 * 131-character banner window name pushed the other seven columns off the
 * right edge (measured at 1440: Name ran from 406 to 1412 in a box ending at 1312).
 */
const LONG_TEXT = "block max-w-[9.5rem] truncate"

/**
 * The name column takes the room the other columns leave, and no more: a cell
 * with `max-w-0` asks the table for nothing, `w-full` hands it what is left,
 * and its link truncates inside it. `min-w` keeps a name readable on a narrow
 * screen, where the table scrolls sideways instead.
 *
 * The table itself must NOT be `min-w-max` with this: a `w-full` cell inside a
 * max-content table has no width to be a percentage of, and the column ran to
 * a million pixels (measured, 2026-12-01).
 */
const NAME_CELL = "w-full max-w-0 min-w-[8.5rem]"

/** An in-place cell: a switch for yes/no, a box for anything else. */
function EditableCell({ resource, id, name, value }: { resource: string; id: number; name: string; value: DisplayValue }) {
	const queryClient = useQueryClient()
	const [text, setText] = useState(typeof value === "object" || value === null ? "" : String(value))
	const [state, setState] = useState<"idle" | "saving" | "error">("idle")
	const save = async (next: string | boolean) => {
		setState("saving")
		try {
			const record = await queryClient.fetchQuery({
				queryKey: siteAdminKeys.record(resource, id),
				queryFn: () => siteAdminFetch<AdminRecord>(`${resource}/${id}`),
				staleTime: 0,
			})
			const field = record.fields[name]
			const wire = typeof next === "boolean" ? next : field?.type === "integer" ? Number(next) : next
			await publish(queryClient, { resource, id, body: { version: record.version, fields: { [name]: wire } } })
			setState("idle")
		} catch {
			setState("error")
		}
	}
	if (typeof value === "boolean") {
		return <ToggleSwitch checked={value} onChange={(checked) => void save(checked)} ariaLabel={`${name} for row ${id}`} />
	}
	return (
		<input
			aria-label={`${name} for row ${id}`}
			value={text}
			onChange={(event) => setText(event.target.value)}
			onBlur={() => {
				if (text !== String(value ?? "")) void save(text)
			}}
			onKeyDown={(event) => {
				if (event.key === "Enter") event.currentTarget.blur()
			}}
			aria-invalid={state === "error" ? true : undefined}
			className={`${ADMIN_INPUT} w-28`}
		/>
	)
}

export const LibraryTable = ({ section }: { section: string }) => {
	const { resource = "" } = useParams()
	const [params, setParams] = useSearchParams()
	const query = params.toString()
	const list = useResourceList(resource, query)
	const schema = useSiteAdminSchema()
	const meta = schema.data?.resources.find((item) => item.name === resource)
	const [search, setSearch] = useState(params.get("q") ?? "")
	const [showSources, setShowSources] = useState(false)
	const attention = useAttention()
	// Ticked rows, for the list as shown (its query): another list starts empty.
	const [ticks, setTicks] = useState<{ query: string; ids: number[] }>({ query: "", ids: [] })
	const ticked = ticks.query === `${resource}?${query}` ? ticks.ids : []
	const setTicked = (ids: number[]) => setTicks({ query: `${resource}?${query}`, ids })
	// Warm the add form so "Add" opens straight away.
	useRecord(resource, null)
	// Table or grid, remembered on the device. Read at first render, which is
	// safe HERE alone: the panel is never prerendered and draws only once the
	// account has loaded in the browser (AdminPanel).
	const [view, setView] = useState<"table" | "grid">(() => {
		try {
			return localStorage.getItem(VIEW_KEY) === "grid" ? "grid" : "table"
		} catch {
			return "table"
		}
	})
	const chooseView = (next: "table" | "grid") => {
		setView(next)
		try {
			localStorage.setItem(VIEW_KEY, next)
		} catch {
			// Remembered for this page only.
		}
	}
	// The columns hidden on each table, remembered on the device the same way.
	const [hidden, setHidden] = useState<Record<string, string[]>>(() => {
		try {
			const stored: unknown = JSON.parse(localStorage.getItem(COLUMNS_KEY) ?? "{}")
			return stored && typeof stored === "object" ? (stored as Record<string, string[]>) : {}
		} catch {
			return {}
		}
	})
	const hiddenHere = hidden[resource] ?? []
	const toggleColumn = (name: string) => {
		const next = { ...hidden, [resource]: hiddenHere.includes(name) ? hiddenHere.filter((item) => item !== name) : [...hiddenHere, name] }
		setHidden(next)
		try {
			localStorage.setItem(COLUMNS_KEY, JSON.stringify(next))
		} catch {
			// Remembered for this page only.
		}
	}
	// The Columns list closes on a press anywhere else and on Escape.
	const [choosing, setChoosing] = useState(false)
	const columnsRef = useRef<HTMLDivElement>(null)
	useEffect(() => {
		if (!choosing) return
		const onDown = (event: PointerEvent) => {
			if (!columnsRef.current?.contains(event.target as Node)) setChoosing(false)
		}
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") setChoosing(false)
		}
		document.addEventListener("pointerdown", onDown, true)
		document.addEventListener("keydown", onKey)
		return () => {
			document.removeEventListener("pointerdown", onDown, true)
			document.removeEventListener("keydown", onKey)
		}
	}, [choosing])

	if (list.isPending) return <OguriLoading in="page">Loading the table</OguriLoading>
	if (list.isError) return <p role="alert" className="admin-error text-sm">{list.error.message}</p>
	const data = list.data
	const order = params.get("o") ?? ""
	const sortBy = (index: number) => {
		const next = new URLSearchParams(params)
		next.set("o", order === String(index) ? `-${index}` : String(index))
		next.delete("p")
		setParams(next)
	}
	const tickable = Boolean(meta?.can.change && ((meta.bulk?.length ?? 0) > 0 || meta.actions.length > 0))
	const allTicked = data.rows.length > 0 && data.rows.every((row) => ticked.includes(row.id))
	const toggle = (id: number) => setTicked(ticked.includes(id) ? ticked.filter((item) => item !== id) : [...ticked, id])
	const hasSources = data.rows.some((row) => row.sources)
	const withSources = data.rows.filter((row) => row.sources?.length)
	const goTo = (page: number) => {
		const next = new URLSearchParams(params)
		next.set("p", String(page))
		setParams(next)
	}
	// The columns as drawn: a picture first, whatever place the API lists it in.
	// Each keeps its own index into a row's cells, and its own `order_index`
	// for the sort, so only the drawing moves.
	const everyColumn = data.columns
		.map((column, index) => ({ column, index, picture: data.rows.some((row) => isPicture(row.cells[index])) }))
		.sort((a, b) => Number(b.picture) - Number(a.picture))
	// The column a row's link sits in: the first that is not a picture.
	const nameAt = everyColumn.find((item) => !item.picture)?.index ?? 0
	// What the editor has hidden is not drawn. The name always is: it is the row's link.
	const columns = everyColumn.filter((item) => item.index === nameAt || !hiddenHere.includes(item.column.name))
	const gridKind = GRID_KINDS[resource]
	const asGrid = Boolean(gridKind) && view === "grid"
	// The rows a needs-attention check names, for the grid's mark.
	const flagged = new Set(
		(attention.data?.checks ?? []).flatMap((check) =>
			check.kind === "records" && check.resource === resource ? check.items.map((item) => item.id) : []),
	)
	const rowLink = (row: (typeof data.rows)[number]) => ({
		to: `/app/admin/${section}/${resource}/${row.id}`,
		// The rows in view, for the record page's Previous and Next.
		state: { step: data.rows.map((item) => item.id) },
	})

	return (
		<div className="flex min-w-0 flex-col gap-3">
			<div className="flex flex-wrap items-center gap-2">
				<h2 className="font-display text-xl font-semibold">{capitalize(meta?.label_plural ?? resource)}</h2>
				<span className={`${adminCount()} mr-auto`}>{data.total}</span>
				<a href={djangoAdminUrl(resource)} target="_blank" rel="noopener noreferrer" className={ADMIN_QUIET}>
					<ExternalLink aria-hidden="true" />
					Django admin
				</a>
				{meta?.can.add && (
					<Link to={`/app/admin/${section}/${resource}/new`} className={ADMIN_PRIMARY}>
						<Plus aria-hidden="true" />
						Add
					</Link>
				)}
			</div>

			<div className="flex flex-wrap items-center gap-2">
				{data.search && (
					<form
						role="search"
						className="relative w-full max-w-xs"
						onSubmit={(event) => {
							event.preventDefault()
							const next = new URLSearchParams(params)
							if (search.trim()) next.set("q", search.trim())
							else next.delete("q")
							next.delete("p")
							setParams(next)
						}}
					>
						<Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-(--admin-ink-3)" aria-hidden="true" />
						<input type="search" aria-label="Search" value={search} onChange={(event) => setSearch(event.target.value)} className={`${ADMIN_INPUT} admin-field--icon`} placeholder="Search" />
					</form>
				)}
				{data.filters.map((filter) => {
					const picked = filter.choices.find((choice) => choice.selected)
					return (
						<select
							key={filter.title}
							aria-label={filter.title}
							value={picked?.query ?? ""}
							// A filter that is narrowing the list wears the admin's edge.
							data-edited={picked && picked.label !== "All" ? "" : undefined}
							onChange={(event) => setParams(new URLSearchParams(event.target.value.replace(/^\?/, "")))}
							className={ADMIN_FIELD}
						>
							{filter.choices.map((choice) => (
								<option key={choice.query} value={choice.query}>
									{choice.label === "All" ? `${capitalize(filter.title)}: all` : choice.label}
								</option>
							))}
						</select>
					)
				})}
				{data.attention && (
					<span className={`${adminChip("warn")} h-auto py-0.5 pr-1`}>
						{attention.data?.checks.find((check) => check.key === data.attention)?.title ?? data.attention}
						<button
							type="button"
							aria-label="Show every row"
							title="Show every row"
							onClick={() => {
								const next = new URLSearchParams(params)
								next.delete("attention")
								next.delete("p")
								setParams(next)
							}}
							className="rounded-full p-0.5 hover:bg-(--admin-face)"
						>
							<X className="h-3.5 w-3.5" aria-hidden="true" />
						</button>
					</span>
				)}
				<span className="ml-auto text-xs text-(--admin-ink-2) tabular-nums">{data.count} of {data.total}</span>
				{hasSources && (
					<button type="button" className={ADMIN_BUTTON} disabled={withSources.length === 0} onClick={() => setShowSources(true)}>
						<ExternalLink aria-hidden="true" />
						Open all sources
					</button>
				)}
				{gridKind && (
					<div role="group" aria-label="View" className="admin-seg">
						<button type="button" aria-pressed={!asGrid} onClick={() => chooseView("table")}><Rows3 aria-hidden="true" />Table</button>
						<button type="button" aria-pressed={asGrid} onClick={() => chooseView("grid")}><LayoutGrid aria-hidden="true" />Grid</button>
					</div>
				)}
				{!asGrid && everyColumn.length > 2 && (
					<div ref={columnsRef} className="relative">
						<button type="button" aria-label="Columns" title="Columns" aria-expanded={choosing} className={`${ADMIN_BUTTON} ${ADMIN_ICON}`} onClick={() => setChoosing(!choosing)}>
							<Columns3 aria-hidden="true" />
						</button>
						{choosing && (
							<div className="admin-menu" role="group" aria-label="Columns shown">
								{everyColumn.filter((item) => item.index !== nameAt).map(({ column }) => (
									<label key={column.name} className="admin-menu__row">
										<input type="checkbox" className="admin-tick" checked={!hiddenHere.includes(column.name)} onChange={() => toggleColumn(column.name)} />
										{column.label}
									</label>
								))}
							</div>
						)}
					</div>
				)}
			</div>

			{showSources && (
				<AdminDialog
					title="Sources on This Page"
					onClose={() => setShowSources(false)}
					actions={<button type="button" className={ADMIN_BUTTON} onClick={() => setShowSources(false)}>Close</button>}
				>
					<div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto">
						{withSources.map((row) => (
							<section key={row.id} className="flex flex-col gap-1.5">
								<h3 className="text-sm font-medium text-(--admin-ink)">{row.label}</h3>
								<SourceLinks links={row.sources ?? []} />
							</section>
						))}
					</div>
				</AdminDialog>
			)}

			{ticked.length > 0 && (
				<div className="admin-bulkbar px-2 py-1.5">
					<BulkBar inBar resource={resource} ids={ticked} onDone={() => setTicked([])} />
				</div>
			)}

			{asGrid ? (
				<ul className="admin-grid">
					{data.rows.map((row) => (
						<li key={row.id} className="admin-tile" data-ticked={ticked.includes(row.id) ? "" : undefined}>
							{tickable && (
								<input type="checkbox" aria-label={`Tick ${row.label}`} checked={ticked.includes(row.id)} onChange={() => toggle(row.id)} className="admin-tick admin-tile__tick" />
							)}
							{flagged.has(row.id) && <span className={`${adminCount("warn")} admin-tile__mark`} title="Needs attention">!</span>}
							<GridArt kind={gridKind} id={row.id} fallback={row.cells.find(isPicture)?.image ?? null} />
							<Link {...rowLink(row)} className="admin-tile__name" title={row.label}>{String(row.cells[nameAt] ?? row.label)}</Link>
						</li>
					))}
					{data.rows.length === 0 && <li className="admin-help">Nothing matches</li>}
				</ul>
			) : (
				<div className={`${ADMIN_CARD} overflow-x-auto`}>
					<table className="admin-table">
						<thead>
							<tr>
								{tickable && (
									<th scope="col" className="w-8">
										<input type="checkbox" aria-label="Tick every row shown" checked={allTicked} onChange={() => setTicked(allTicked ? [] : data.rows.map((row) => row.id))} className="admin-tick" />
									</th>
								)}
								{columns.map(({ column }) => {
									const sorted = order === String(column.order_index) ? "up" : order === `-${column.order_index}` ? "down" : null
									return (
										<th key={column.name} scope="col" aria-sort={sorted === "up" ? "ascending" : sorted === "down" ? "descending" : undefined}>
											{column.sortable ? (
												<button type="button" onClick={() => sortBy(column.order_index)} className="flex items-center gap-1 uppercase hover:text-(--admin-ink)">
													{column.label}
													{sorted === "up" && <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />}
													{sorted === "down" && <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />}
												</button>
											) : column.label}
										</th>
									)
								})}
							</tr>
						</thead>
						<tbody>
							{data.rows.map((row) => (
								<tr key={row.id} data-ticked={ticked.includes(row.id) ? "" : undefined}>
									{tickable && (
										<td>
											<input type="checkbox" aria-label={`Tick ${row.label}`} checked={ticked.includes(row.id)} onChange={() => toggle(row.id)} className="admin-tick" />
										</td>
									)}
									{columns.map(({ column, index }) => (
										<td key={column.name} className={index === nameAt ? NAME_CELL : undefined}>
											{data.editable.includes(column.name) && meta?.can.change ? (
												<EditableCell resource={resource} id={row.id} name={column.name} value={row.cells[index]} />
											) : index === nameAt ? (
												<Link {...rowLink(row)} title={row.label} className="block truncate font-semibold hover:text-(--color-admin) hover:underline">
													{typeof row.cells[index] === "string" || typeof row.cells[index] === "number" ? String(row.cells[index]) : row.label}
												</Link>
											) : (
												<Cell name={column.name} value={row.cells[index]} sources={row.sources} />
											)}
										</td>
									))}
								</tr>
							))}
							{data.rows.length === 0 && (
								<tr><td colSpan={columns.length + (tickable ? 1 : 0)} className="text-(--admin-ink-2)">Nothing matches</td></tr>
							)}
						</tbody>
					</table>
				</div>
			)}

			{data.pages > 1 && (
				<nav aria-label="Pages" className="flex items-center justify-end gap-2 text-sm">
					<button type="button" className={`${ADMIN_BUTTON} ${ADMIN_SMALL} ${ADMIN_ICON}`} disabled={data.page <= 1} onClick={() => goTo(data.page - 1)} aria-label="Previous page">
						<ChevronLeft aria-hidden="true" />
					</button>
					<span className="text-(--admin-ink-2) tabular-nums">{data.page} / {data.pages}</span>
					<button type="button" className={`${ADMIN_BUTTON} ${ADMIN_SMALL} ${ADMIN_ICON}`} disabled={data.page >= data.pages} onClick={() => goTo(data.page + 1)} aria-label="Next page">
						<ChevronRight aria-hidden="true" />
					</button>
				</nav>
			)}
		</div>
	)
}
