/**
 * The Admin panel, /app/admin (notes/admin-overhaul-plan.md): the jobs that
 * belong to no one page of the site. Its pages are the screen header's tabs,
 * named for the job, one per page this account may open (`site_admin.pages`
 * on GET /account, from the account's own Django admin permissions):
 *
 *   Today     what is coming up, what needs attention, the latest changes
 *   Schedule  banner windows, Champions Meetings and League of Heroes on one calendar
 *   Library   every table, listed by job, and each record's editor
 *   Lab       work that spans records: a table as a sheet, dates, checks (lab/LabPage.tsx)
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
 *   lab, lab/<tool>                  Lab (its own chunk)
 *   history                          History
 *   parts                            every admin part, for checking a theme (linked from nowhere)
 */

import { lazy, Suspense } from "react"
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom"
import { KeyRound, Wrench } from "lucide-react"
import { OguriLoading } from "../../OguriLoading"
import { useAccount } from "../../../services/AuthContext"
import { useAdminCode, waitForAdminCode } from "../../../services/adminUnlock"
import type { AdminPage } from "../../../types/account"
import { ScreenHeader } from "../../ScreenHeader"
import { ADMIN_PANEL_PATH, adminPages, adminSections, isSiteAdmin } from "../adminRoutes"
import { ADMIN_ACCENT } from "../form/adminStyles"
import { PAGE_TABS, pagePaths } from "../panelPages"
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

// The Lab is its own chunk: its sheet, and later its ledger and its script
// editor, load only for someone who opens it.
const LabPage = lazy(() => import("./lab/LabPage"))

/** The sections that hold tables, each with the Library's routes. */
const TABLE_SECTIONS = ["content", "site", "people"] as const

/** Which page an address belongs to. */
function pageOf(pathname: string): AdminPage {
	const rest = pathname.slice(ADMIN_PANEL_PATH.length).replace(/^\//, "")
	if (rest === "") return "today"
	if (rest === "content/schedule") return "schedule"
	if (rest === "history" || rest.startsWith("history/")) return "history"
	if (rest === "lab" || rest.startsWith("lab/")) return "lab"
	if (rest === "people" || rest.startsWith("people/")) return "people"
	return "library"
}

const AdminPanel = () => {
	const { account, status } = useAccount()
	const { pathname } = useLocation()
	const navigate = useNavigate()
	const code = useAdminCode()
	if (status === "loading") {
		return (
			<OguriLoading in="page">Loading your account…</OguriLoading>
		)
	}
	if (!isSiteAdmin(account)) return <Navigate to="/app" replace />
	const pages = adminPages(account)
	const sections = adminSections(account)
	// Where each page's tab goes: its first address.
	const first = pagePaths(sections)
	const open = pageOf(pathname)
	return (
		<>
			<ScreenHeader
				kind="buttons"
				title="Admin"
				icon={Wrench}
				label="Admin Panel"
				column="max-w-[76rem]"
				tabs={pages.map((page) => ({ id: page, ...PAGE_TABS[page] }))}
				// A page a tab does not name (the parts page) lights none.
				active={pages.includes(open) ? open : pages[0]}
				onSelect={(page) => navigate(first[page])}
			/>
			<div className="mx-auto w-full max-w-[76rem] px-4 py-6">
				{/* After a Cancel in the authenticator dialog: the way back to it. */}
				{code.needed && (
					<button type="button" className={`${ADMIN_ACCENT} mb-4`} onClick={() => void waitForAdminCode()}>
						<KeyRound aria-hidden="true" className="size-4" />
						Enter code
					</button>
				)}
				<Routes>
					{pages.includes("today") && <Route index element={<TodayPage />} />}
					{pages.includes("history") && <Route path="history" element={<HistoryPage />} />}
					{/* Every admin part on one page, for checking a theme. Linked from nowhere. */}
					<Route path="parts" element={<PartsPage />} />
					{/* The whole width, with no list beside it: a calendar wants the room. */}
					{pages.includes("schedule") && <Route path="content/schedule" element={<ScheduleBoard />} />}
					{pages.includes("lab") && (
						<Route path="lab/*" element={<Suspense fallback={<OguriLoading in="page">Loading the Lab</OguriLoading>}><LabPage /></Suspense>} />
					)}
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
