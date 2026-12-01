/**
 * The Admin panel, /app/admin (notes/admin-mode-plan.md, Design 9): the jobs
 * that belong to no one page, organised by job rather than by table. Its pages
 * are the screen header's tabs, one per section this account may open
 * (`site_admin.sections` on GET /account, from the account's own Django admin
 * permissions):
 *
 *   Today            quick adds and the latest changes
 *   Content          the content tables (the Library), each record's editor
 *   Site             pages, FAQ, changelog, supporter tier names
 *   People           accounts, supporters, moderation (after the unlock)
 *   History & tools  the change trail with Undo, the security links
 *
 * Lazy, staff only (anyone else is sent to the calculator), never prerendered,
 * noindex (AppRouteMeta). Renders outside the /app loading gate: it needs
 * nothing from /calculator-data.
 *
 * Routes, under /app/admin:
 *   (index)                       Today
 *   history                       History & tools
 *   <section>                     the section's tables
 *   <section>/<resource>          one table (LibraryTable)
 *   <section>/<resource>/new      a new record (RecordPage)
 *   <section>/<resource>/<id>     a record (RecordPage)
 */

import { Navigate, Route, Routes } from "react-router-dom"
import { Boxes, CalendarCheck, Globe, History, Users, Wrench, type LucideIcon } from "lucide-react"
import { useAccount } from "../../../services/AuthContext"
import type { AdminSection } from "../../../types/account"
import { OguriSpinner } from "../../OguriSpinner"
import { ScreenHeader } from "../../ScreenHeader"
import { ADMIN_PANEL_PATH, adminSections, isSiteAdmin } from "../adminRoutes"
// The admin's roles, parts and marks (also imported by AdminChrome): the panel
// can open with Admin view off, when that chunk draws nothing.
import "../admin.css"
import { HistoryPage } from "./HistoryPage"
import { LibraryTable } from "./LibraryTable"
import { PartsPage } from "./PartsPage"
import { RecordPage } from "./RecordPage"
import { ScheduleBoard } from "./ScheduleBoard"
import { SectionLayout } from "./SectionLayout"
import { TodayPage } from "./TodayPage"

interface SectionTab {
	label: string
	short?: string
	path: string
	icon: LucideIcon
}

const SECTION_TABS: Record<AdminSection, SectionTab> = {
	today: { label: "Today", path: "", icon: CalendarCheck },
	content: { label: "Content", path: "content", icon: Boxes },
	site: { label: "Site", path: "site", icon: Globe },
	people: { label: "People", path: "people", icon: Users },
	history: { label: "History & tools", short: "History", path: "history", icon: History },
}

/** The sections that hold tables, each with the Library's routes. */
const TABLE_SECTIONS: readonly AdminSection[] = ["content", "site", "people"]

const AdminPanel = () => {
	const { account, status } = useAccount()
	if (status === "loading") {
		return (
			<div className="flex min-h-[40vh] items-center justify-center">
				<OguriSpinner />
			</div>
		)
	}
	if (!isSiteAdmin(account)) return <Navigate to="/app" replace />
	const sections = adminSections(account)
	const tabs = sections.map((section) => {
		const tab = SECTION_TABS[section]
		return {
			label: tab.label,
			short: tab.short,
			icon: tab.icon,
			to: tab.path ? `${ADMIN_PANEL_PATH}/${tab.path}` : ADMIN_PANEL_PATH,
		}
	})
	return (
		<>
			<ScreenHeader kind="links" title="Admin" icon={Wrench} label="Admin panel" column="max-w-[76rem]" tabs={tabs} />
			<div className="mx-auto w-full max-w-[76rem] px-4 py-6">
				<Routes>
					{sections.includes("today") && <Route index element={<TodayPage />} />}
					{sections.includes("history") && <Route path="history" element={<HistoryPage />} />}
					{/* Every admin part on one page, for checking a theme. Linked from nowhere. */}
					<Route path="parts" element={<PartsPage />} />
					{TABLE_SECTIONS.filter((section) => sections.includes(section)).map((section) => (
						<Route key={section} path={section} element={<SectionLayout section={section} />}>
							{section === "content" && <Route path="schedule" element={<ScheduleBoard />} />}
							<Route path=":resource" element={<LibraryTable section={section} />} />
							<Route path=":resource/new" element={<RecordPage section={section} />} />
							<Route path=":resource/:id" element={<RecordPage section={section} />} />
						</Route>
					))}
					<Route path="*" element={<Navigate to={ADMIN_PANEL_PATH} replace />} />
				</Routes>
			</div>
		</>
	)
}

export default AdminPanel
