/**
 * The Library (notes/admin-overhaul-plan.md): every table this account may
 * open, listed by job down the left (Banners, Events, Characters...), each
 * with its row count, and the chosen table beside the list. The first build
 * listed 21 tables in the Django admin's own order under "Content", and
 * opened on that list with nothing beside it.
 *
 * - The groups and their order are the API's (`schema.groups`,
 *   site_admin/registry.GROUPS). From an API older than the overhaul's, the
 *   list falls back to one group per section, which is the old list.
 * - A table's name is the Django admin's, as everywhere else in Admin mode.
 * - With no table chosen, the first one opens: a list alone is not a page.
 * - A record's own page takes the whole width (the list is hidden there).
 * - On a phone the list sits above the table, folded once a table is chosen.
 */

import { useState } from "react"
import { Navigate, NavLink, Outlet, useLocation, useParams } from "react-router-dom"
import { Search } from "lucide-react"
import { OguriLoading } from "../../OguriLoading"
import type { SiteAdminResource } from "../../../services/siteAdminFetchCalls"
import { useSiteAdminSchema } from "../../../services/siteAdminQueries"
import { ADMIN_PANEL_PATH } from "../adminRoutes"
import { ADMIN_INPUT, capitalize } from "../form/adminStyles"

interface RailGroup {
	key: string
	label: string
	tables: SiteAdminResource[]
}

/** What an API with no `groups` gets: one group per section, in the schema's order. */
const SECTION_LABELS: Record<string, string> = { content: "Content", site: "Site", people: "People" }

/** The sections whose tables the Library lists together. People is a page of its own. */
const LIBRARY_SECTIONS = ["content", "site"]

export const LibraryLayout = ({ section }: { section: string }) => {
	const schema = useSiteAdminSchema()
	const { resource, id } = useParams()
	const { pathname } = useLocation()
	const [find, setFind] = useState("")
	if (schema.isPending) return <OguriLoading in="page">Loading the tables</OguriLoading>
	if (schema.isError) return <p role="alert" className="admin-error text-sm">{schema.error.message}</p>

	// The People page lists its own tables; the Library lists content and site together.
	const listed = section === "people" ? ["people"] : LIBRARY_SECTIONS
	const tables = schema.data.resources.filter((item) => item.section !== null && listed.includes(item.section))
	const byName = new Map(tables.map((item) => [item.name, item]))
	const groups: RailGroup[] = schema.data.groups && section !== "people"
		? schema.data.groups.map((group) => ({
			key: group.key,
			label: group.label,
			tables: group.resources.flatMap((name) => byName.get(name) ?? []),
		}))
		: listed.map((key) => ({ key, label: SECTION_LABELS[key] ?? capitalize(key), tables: tables.filter((item) => item.section === key) }))

	// No table chosen: open the first of this section, so the page is never a list alone.
	if (!resource) {
		const firstTable = groups.flatMap((group) => group.tables).find((item) => item.section === section) ?? tables[0]
		return firstTable ? <Navigate to={`${ADMIN_PANEL_PATH}/${firstTable.section}/${firstTable.name}`} replace /> : null
	}

	const wanted = find.trim().toLowerCase()
	const shown = groups
		.map((group) => ({ ...group, tables: group.tables.filter((item) => item.label_plural.toLowerCase().includes(wanted)) }))
		.filter((group) => group.tables.length > 0)
	// A record's page (its id, or "new" in the address) takes the whole width.
	const onRecord = id !== undefined || pathname.endsWith("/new")

	return (
		<div className={`admin-library ${onRecord ? "admin-library--wide" : ""}`}>
			{!onRecord && (
				<nav aria-label="Tables" className="admin-rail">
					<label className="relative block">
						<span className="sr-only">Find a table</span>
						<Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-(--admin-ink-3)" aria-hidden="true" />
						<input type="search" value={find} onChange={(event) => setFind(event.target.value)} placeholder="Find a table" className={`${ADMIN_INPUT} admin-field--icon`} />
					</label>
					{shown.map((group) => (
						<div key={group.key} className="admin-rail__group">
							<h3 className="admin-heading">{group.label}</h3>
							{group.tables.map((table) => (
								<NavLink key={table.name} to={`${ADMIN_PANEL_PATH}/${table.section}/${table.name}`} className="admin-rail__item">
									<span className="min-w-0">{capitalize(table.label_plural)}</span>
									{table.count !== undefined && <span className="admin-rail__count">{table.count}</span>}
								</NavLink>
							))}
						</div>
					))}
					{shown.length === 0 && <p className="admin-help px-2">No table by that name</p>}
				</nav>
			)}
			<div className="min-w-0">
				<Outlet />
			</div>
		</div>
	)
}
