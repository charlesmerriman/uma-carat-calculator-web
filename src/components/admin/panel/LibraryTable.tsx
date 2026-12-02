/**
 * One table of the Library: the Django admin's list for that table, through
 * the site's admin API (its own search, filters, sort and pages, read from
 * the same query parameters, kept in the address so Back works). A row opens
 * its record. A column the Django admin lets you edit in place (`editable`)
 * is edited in place here too: the cell reads the record first (the list
 * carries no version), then saves just that field through `publish`.
 *
 * A table with source links (windows, CMs, LoHs) has "Open all sources": one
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
 */

import { useState } from "react"
import { Link, useParams, useSearchParams } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ExternalLink, Plus, Search, X } from "lucide-react"
import { useAttention, useRecord, useResourceList, publish, siteAdminKeys, useSiteAdminSchema } from "../../../services/siteAdminQueries"
import { siteAdminFetch } from "../../../services/siteAdminFetchCalls"
import type { AdminRecord, DisplayValue } from "../../../types/siteAdmin"
import { formatDate, formatTime } from "../../../utils/dateFormat"
import { OguriSpinner } from "../../OguriSpinner"
import { ToggleSwitch } from "../../ToggleSwitch"
import { ADMIN_BUTTON, ADMIN_FIELD, ADMIN_INPUT, ADMIN_PRIMARY, capitalize } from "../form/adminStyles"
import { djangoAdminUrl } from "../adminRoutes"
import { AdminDialog } from "../form/AdminDialog"
import { BulkBar } from "../form/BulkBar"
import { SourceLinks } from "../form/SourceLinks"

function Cell({ value }: { value: DisplayValue }) {
	if (value === null || value === undefined || value === "") return <span className="text-gray-600">None</span>
	if (typeof value === "object") return <img src={value.image} alt="" className="h-10 w-10 rounded object-contain" />
	if (typeof value === "boolean") return <span>{value ? "Yes" : "No"}</span>
	// A date and time arrives as the API's own timestamp ("2023-01-20T22:00:00Z"):
	// shown as every other date on the site is, with the time in the title.
	if (typeof value === "string" && TIMESTAMP.test(value)) {
		return <time dateTime={value} title={`${formatDate(value)} ${formatTime(value)}`} className="whitespace-nowrap">{formatDate(value)}</time>
	}
	return <span className={LONG_TEXT} title={String(value)}>{String(value)}</span>
}

const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/

/**
 * A text cell's width cap, with the full text in the title. Cells stay on one
 * line, so without a cap a column is as wide as its longest value: one
 * 131-character banner window name pushed the other seven columns off the
 * right edge (measured at 1440: Name ran from 406 to 1412 in a box ending at 1312).
 */
const LONG_TEXT = "block max-w-[16rem] truncate"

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
const NAME_CELL = "w-full max-w-0 min-w-[12rem]"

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
			className={`${ADMIN_INPUT} w-28 ${state === "error" ? "border-red-500" : ""}`}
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

	if (list.isPending) return <OguriSpinner />
	if (list.isError) return <p role="alert" className="text-sm text-red-300">{list.error.message}</p>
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
	const hasSources = data.rows.some((row) => row.sources)
	const withSources = data.rows.filter((row) => row.sources?.length)
	const goTo = (page: number) => {
		const next = new URLSearchParams(params)
		next.set("p", String(page))
		setParams(next)
	}

	return (
		<div className="flex min-w-0 flex-col gap-3">
			<div className="flex flex-wrap items-center gap-2">
				<h2 className="mr-auto text-lg font-semibold text-gray-100">{capitalize(meta?.label_plural ?? resource)}</h2>
				<a href={djangoAdminUrl(resource)} target="_blank" rel="noopener noreferrer" className={ADMIN_BUTTON}>
					<ExternalLink className="h-4 w-4" aria-hidden="true" />
					Django admin
				</a>
				{meta?.can.add && (
					<Link to={`/app/admin/${section}/${resource}/new`} className={ADMIN_PRIMARY}>
						<Plus className="h-4 w-4" aria-hidden="true" />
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
						<Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-gray-500" aria-hidden="true" />
						<input type="search" aria-label="Search" value={search} onChange={(event) => setSearch(event.target.value)} className={`${ADMIN_INPUT} pl-8`} placeholder="Search" />
					</form>
				)}
				{data.filters.map((filter) => (
					<select
						key={filter.title}
						aria-label={filter.title}
						value={filter.choices.find((choice) => choice.selected)?.query ?? ""}
						onChange={(event) => setParams(new URLSearchParams(event.target.value.replace(/^\?/, "")))}
						className={ADMIN_FIELD}
					>
						{filter.choices.map((choice) => (
							<option key={choice.query} value={choice.query}>
								{choice.label === "All" ? `${capitalize(filter.title)}: all` : choice.label}
							</option>
						))}
					</select>
				))}
				{data.attention && (
					<span className="flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 py-0.5 pr-1 pl-2.5 text-xs text-gray-100">
						{attention.data?.checks.find((check) => check.key === data.attention)?.title ?? data.attention}
						<button
							type="button"
							aria-label="Show every row"
							onClick={() => {
								const next = new URLSearchParams(params)
								next.delete("attention")
								next.delete("p")
								setParams(next)
							}}
							className="rounded-full p-0.5 hover:bg-gray-700"
						>
							<X className="h-3.5 w-3.5" aria-hidden="true" />
						</button>
					</span>
				)}
				<span className="ml-auto text-xs text-gray-400">{data.count} of {data.total}</span>
				{hasSources && (
					<button type="button" className={ADMIN_BUTTON} disabled={withSources.length === 0} onClick={() => setShowSources(true)}>
						<ExternalLink className="h-4 w-4" aria-hidden="true" />
						Open all sources
					</button>
				)}
			</div>

			{showSources && (
				<AdminDialog
					title="Sources on this page"
					onClose={() => setShowSources(false)}
					actions={<button type="button" className={ADMIN_BUTTON} onClick={() => setShowSources(false)}>Close</button>}
				>
					<div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto">
						{withSources.map((row) => (
							<section key={row.id} className="flex flex-col gap-1.5">
								<h3 className="text-sm font-medium text-gray-100">{row.label}</h3>
								<SourceLinks links={row.sources ?? []} />
							</section>
						))}
					</div>
				</AdminDialog>
			)}

			{ticked.length > 0 && <BulkBar resource={resource} ids={ticked} onDone={() => setTicked([])} />}

			<div className="overflow-x-auto rounded-lg border border-gray-700">
				<table className="w-full text-sm">
					<thead className="bg-gray-900 text-left text-xs text-gray-400">
						<tr>
							{tickable && (
								<th scope="col" className="w-8 px-3 py-2">
									<input type="checkbox" aria-label="Tick every row shown" checked={allTicked} onChange={() => setTicked(allTicked ? [] : data.rows.map((row) => row.id))} />
								</th>
							)}
							{data.columns.map((column) => {
								const sorted = order === String(column.order_index) ? "up" : order === `-${column.order_index}` ? "down" : null
								return (
									<th key={column.name} scope="col" aria-sort={sorted === "up" ? "ascending" : sorted === "down" ? "descending" : undefined} className="px-3 py-2 font-medium whitespace-nowrap">
										{column.sortable ? (
											<button type="button" onClick={() => sortBy(column.order_index)} className="flex items-center gap-1 hover:text-gray-100">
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
					{/* A cell carries no colour of its own: without this it inherits the page's, which is near black on a dark theme. */}
					<tbody className="text-gray-200">
						{data.rows.map((row) => (
							<tr key={row.id} className="border-t border-gray-700 hover:bg-gray-800/60">
								{tickable && (
									<td className="px-3 py-2 align-middle">
										<input
											type="checkbox"
											aria-label={`Tick ${row.label}`}
											checked={ticked.includes(row.id)}
											onChange={() => setTicked(ticked.includes(row.id) ? ticked.filter((id) => id !== row.id) : [...ticked, row.id])}
										/>
									</td>
								)}
								{data.columns.map((column, index) => (
									<td key={column.name} className={`px-3 py-2 align-middle whitespace-nowrap ${index === 0 ? NAME_CELL : ""}`}>
										{data.editable.includes(column.name) && meta?.can.change ? (
											<EditableCell resource={resource} id={row.id} name={column.name} value={row.cells[index]} />
										) : index === 0 ? (
											<Link
												to={`/app/admin/${section}/${resource}/${row.id}`}
												// The rows in view, for the record page's Previous and Next.
												state={{ step: data.rows.map((item) => item.id) }}
												title={row.label}
												className="block truncate font-medium text-gray-100 hover:text-admin hover:underline"
											>
												{typeof row.cells[0] === "string" || typeof row.cells[0] === "number" ? String(row.cells[0]) : row.label}
											</Link>
										) : (
											<Cell value={row.cells[index]} />
										)}
									</td>
								))}
							</tr>
						))}
						{data.rows.length === 0 && (
							<tr><td colSpan={data.columns.length + (tickable ? 1 : 0)} className="px-3 py-4 text-sm text-gray-500">Nothing matches</td></tr>
						)}
					</tbody>
				</table>
			</div>

			{data.pages > 1 && (
				<nav aria-label="Pages" className="flex items-center justify-end gap-2 text-sm">
					<button type="button" className={ADMIN_BUTTON} disabled={data.page <= 1} onClick={() => goTo(data.page - 1)} aria-label="Previous page">
						<ChevronLeft className="h-4 w-4" />
					</button>
					<span className="text-gray-400">{data.page} / {data.pages}</span>
					<button type="button" className={ADMIN_BUTTON} disabled={data.page >= data.pages} onClick={() => goTo(data.page + 1)} aria-label="Next page">
						<ChevronRight className="h-4 w-4" />
					</button>
				</nav>
			)}
		</div>
	)
}
