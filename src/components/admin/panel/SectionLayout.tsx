/**
 * A panel page that holds tables (Content, Site, People): the tables down the
 * left, and the chosen table, or one of its records, beside them. On a phone
 * the list sits above. Opening the page with no table chosen shows the list
 * alone. Content's list starts with the schedule board (PR 11).
 */

import { NavLink, Outlet, useLocation, useParams } from "react-router-dom"
import { CalendarRange } from "lucide-react"
import { useSiteAdminSchema } from "../../../services/siteAdminQueries"
import { OguriSpinner } from "../../OguriSpinner"

export const SectionLayout = ({ section }: { section: string }) => {
	const schema = useSiteAdminSchema()
	const { resource } = useParams()
	const onBoard = useLocation().pathname.endsWith("/schedule")
	if (schema.isPending) return <OguriSpinner />
	if (schema.isError) return <p role="alert" className="text-sm text-red-300">{schema.error.message}</p>
	const tables = schema.data.resources.filter((item) => item.section === section)
	return (
		<div className="flex flex-col gap-4 lg:flex-row">
			<nav aria-label="Tables" className={`shrink-0 lg:w-56 ${resource || onBoard ? "max-lg:hidden" : ""}`}>
				<ul className="flex flex-col gap-0.5">
					{section === "content" && (
						<li className="mb-1 border-b border-gray-700 pb-1">
							<NavLink
								to={`/app/admin/${section}/schedule`}
								className={({ isActive }) =>
									`flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm transition ${
										isActive ? "bg-admin/15 font-medium text-gray-100" : "text-gray-300 hover:bg-gray-800 hover:text-gray-100"
									}`
								}
							>
								<CalendarRange className="h-4 w-4" aria-hidden="true" />
								Schedule
							</NavLink>
						</li>
					)}
					{tables.map((table) => (
						<li key={table.name}>
							<NavLink
								to={`/app/admin/${section}/${table.name}`}
								className={({ isActive }) =>
									`block truncate rounded-md px-2.5 py-1.5 text-sm transition ${
										isActive ? "bg-admin/15 font-medium text-gray-100" : "text-gray-300 hover:bg-gray-800 hover:text-gray-100"
									}`
								}
							>
								{table.label_plural.charAt(0).toUpperCase() + table.label_plural.slice(1)}
							</NavLink>
						</li>
					))}
				</ul>
			</nav>
			<div className="min-w-0 flex-1">
				<Outlet />
			</div>
		</div>
	)
}
