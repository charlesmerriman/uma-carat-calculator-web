/**
 * The Admin panel, /app/admin (notes/admin-overhaul-plan.md): the jobs that
 * belong to no one page of the site. Its pages are the screen header's tabs,
 * named for the job, one per page this account may open (`site_admin.pages`
 * on GET /account, from the account's own Django admin permissions):
 *
 *   Today     what is coming up, what needs attention, the latest changes
 *   Schedule  banner windows, Champions Meetings and League of Heroes on one calendar
 *   Library   every table, listed by job, and each record's editor
 *   People    accounts, supporters, moderation (after the unlock)
 *   History   the change trail with Undo, the security links
 *
 * Lazy, staff only (anyone else is sent to the calculator), never prerendered,
 * noindex (AppRouteMeta). Renders outside the /app loading gate: it needs
 * nothing from /calculator-data.
 *
 * THE ADDRESSES DID NOT MOVE when the pages were renamed (2026-12-02): a
 * table is still at /app/admin/<section>/<resource>, where `section` is the
 * API's (content, site, people), because every link to a record is built
 * from it (the editor's More, History, the command bar, a page's tools).
 * The tabs are buttons that go to a page's first address, and which one is
 * lit is read from the address:
 *
 *   (index)                          Today
 *   content/schedule                 Schedule
 *   <section>                        Library: its first table
 *   <section>/<resource>             Library: one table (LibraryTable)
 *   <section>/<resource>/new         Library: a new record (RecordPage)
 *   <section>/<resource>/<id>        Library: a record (RecordPage)
 *   history                          History
 *   parts                            every admin part, for checking a theme (linked from nowhere)
 */

import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom"
import { Boxes, CalendarCheck, CalendarRange, History, Users, Wrench, type LucideIcon } from "lucide-react"
import { useAccount } from "../../../services/AuthContext"
import type { AdminPage } from "../../../types/account"
import { OguriSpinner } from "../../OguriSpinner"
import { ScreenHeader } from "../../ScreenHeader"
import { ADMIN_PANEL_PATH, ADMIN_SCHEDULE_PATH, adminPages, adminSections, isSiteAdmin } from "../adminRoutes"
// The admin's roles, parts and marks (also imported by AdminChrome): the panel
// can open with Admin view off, when that chunk draws nothing.
import "../admin.css"
import { HistoryPage } from "./HistoryPage"
import { LibraryLayout } from "./LibraryLayout"
import { LibraryTable } from "./LibraryTable"
import { PartsPage } from "./PartsPage"
import { RecordPage } from "./RecordPage"
import { ScheduleBoard } from "./ScheduleBoard"
import { TodayPage } from "./TodayPage"

const PAGE_TABS: Record<AdminPage, { label: string; icon: LucideIcon }> = {
	today: { label: "Today", icon: CalendarCheck },
	schedule: { label: "Schedule", icon: CalendarRange },
	library: { label: "Library", icon: Boxes },
	people: { label: "People", icon: Users },
	history: { label: "History", icon: History },
}

/** The sections that hold tables, each with the Library's routes. */
const TABLE_SECTIONS = ["content", "site", "people"] as const

/** Which page an address belongs to. */
function pageOf(pathname: string): AdminPage {
	const rest = pathname.slice(ADMIN_PANEL_PATH.length).replace(/^\//, "")
	if (rest === "") return "today"
	if (rest === "content/schedule") return "schedule"
	if (rest === "history" || rest.startsWith("history/")) return "history"
	if (rest === "people" || rest.startsWith("people/")) return "people"
	return "library"
}

const AdminPanel = () => {
	const { account, status } = useAccount()
	const { pathname } = useLocation()
	const navigate = useNavigate()
	if (status === "loading") {
		return (
			<div className="flex min-h-[40vh] items-center justify-center">
				<OguriSpinner />
			</div>
		)
	}
	if (!isSiteAdmin(account)) return <Navigate to="/app" replace />
	const pages = adminPages(account)
	const sections = adminSections(account)
	// Where each page's tab goes: its first address.
	const first: Record<AdminPage, string> = {
		today: ADMIN_PANEL_PATH,
		schedule: ADMIN_SCHEDULE_PATH,
		library: `${ADMIN_PANEL_PATH}/${sections.includes("content") ? "content" : "site"}`,
		people: `${ADMIN_PANEL_PATH}/people`,
		history: `${ADMIN_PANEL_PATH}/history`,
	}
	const open = pageOf(pathname)
	return (
		<>
			<ScreenHeader
				kind="buttons"
				title="Admin"
				icon={Wrench}
				label="Admin panel"
				column="max-w-[76rem]"
				tabs={pages.map((page) => ({ id: page, ...PAGE_TABS[page] }))}
				// A page a tab does not name (the parts page) lights none.
				active={pages.includes(open) ? open : pages[0]}
				onSelect={(page) => navigate(first[page])}
			/>
			<div className="mx-auto w-full max-w-[76rem] px-4 py-6">
				<Routes>
					{pages.includes("today") && <Route index element={<TodayPage />} />}
					{pages.includes("history") && <Route path="history" element={<HistoryPage />} />}
					{/* Every admin part on one page, for checking a theme. Linked from nowhere. */}
					<Route path="parts" element={<PartsPage />} />
					{/* The whole width, with no list beside it: a calendar wants the room. */}
					{pages.includes("schedule") && <Route path="content/schedule" element={<ScheduleBoard />} />}
					{TABLE_SECTIONS.filter((section) => sections.includes(section)).map((section) => (
						<Route key={section} path={section} element={<LibraryLayout section={section} />}>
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
