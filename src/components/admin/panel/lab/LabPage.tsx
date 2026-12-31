/**
 * The Lab, /app/admin/lab (notes/data-lab-plan.md): the Admin panel's page for
 * work that spans records. Where the Library opens one record, the Lab reads
 * every content table at once (services/labSnapshot.ts) and lays the whole of
 * it out: a table as a sheet, and in later PRs every date and where it comes
 * from, the income ledger, checks, and scripts.
 *
 * Its tools are a row under the panel's tabs, each with an address of its own:
 *
 *   lab                      Overview
 *   lab/sheet[/<resource>]   Sheet: one table, every row
 *   lab/ledger[/days]        Ledger: each banner's income by source, or each day's
 *   lab/dates                Dates: every dated row, and the working behind its date
 *   lab/checks               Checks: what in the data cannot both be true
 *   lab/scripts              Scripts: JavaScript, run in a cage, that works out changes
 *   lab/review               Review: the changes staged in the Lab, checked, then published
 *
 * A PAST DAY (PR 15, LabPastDay.tsx): the nav's picker puts the whole Lab on
 * the data as it stood at the end of a day. Overview, Sheet, Dates and Checks
 * then read that day; the Ledger (which reads today's catalogue), Scripts and
 * Review leave the nav and their addresses go to the Overview, since nothing
 * may be staged against the past. The page clears the day when it unmounts.
 *
 * A tool is listed here only once it exists; nothing is drawn greyed out.
 * Lazy (its own chunk and stylesheet), staff only like the rest of the panel.
 */

import { useEffect, useMemo } from "react"
import { NavLink, Navigate, Route, Routes } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { CalendarSearch, ClipboardCheck, Coins, FileCode2, LayoutGrid, ListChecks, RefreshCw, Table2, type LucideIcon } from "lucide-react"
import { OguriLoading } from "../../../OguriLoading"
import { useAccount } from "../../../../services/AuthContext"
import { refreshCatalogueIfMounted } from "../../../../services/catalogueRefresh"
import { bindLabChanges, countLabRecords, useLabChanges } from "../../../../services/labChanges"
import { setLabDay, useLabDay } from "../../../../services/labDay"
import { refreshLab, useLabDates, useLabFreshness, useLabSnapshot } from "../../../../services/labSnapshot"
import { formatDate, formatTime, localZoneName } from "../../../../utils/dateFormat"
import { ADMIN_LAB_PATH } from "../../adminRoutes"
import { ADMIN_BUTTON, ADMIN_ICON, ADMIN_SMALL, adminCount } from "../../form/adminStyles"
import { runChecks } from "./checks"
import type { StepFormat } from "./datesModel"
import { LabChecks } from "./LabChecks"
import { LabDates } from "./LabDates"
import { LabLedger } from "./LabLedger"
import { LabOverview } from "./LabOverview"
import { LabDayPicker, MovedSince, PastDayGaps } from "./LabPastDay"
import { LabReview } from "./LabReview"
import { LabScripts } from "./LabScripts"
import { LabSheet } from "./LabSheet"
import "./lab.css"

interface Tool {
	path: string
	label: string
	icon: LucideIcon
	/** Lit on this address alone, not on the ones under it (Overview is the Lab's index). */
	end?: boolean
}

/** The tools that read. The ones that change come after a divider (release B). */
const LOOK: readonly Tool[] = [
	{ path: "", label: "Overview", icon: LayoutGrid, end: true },
	{ path: "sheet", label: "Sheet", icon: Table2 },
	{ path: "ledger", label: "Ledger", icon: Coins },
	{ path: "dates", label: "Dates", icon: CalendarSearch },
	{ path: "checks", label: "Checks", icon: ListChecks },
]

/** How a check's note writes a date: the screen's own formatters. */
const CHECK_FORMAT: StepFormat = {
	day: (iso) => (iso ? formatDate(iso) : "–"),
	instant: (iso) => (iso ? `${formatDate(iso)} ${formatTime(iso)}` : "–"),
	zone: (iso) => localZoneName(iso),
}

const LabPage = () => {
	const queryClient = useQueryClient()
	const snapshot = useLabSnapshot()
	// Read with the page, not with its tool: the Overview shows the factor and each offset's reach.
	const dates = useLabDates()
	useLabFreshness()
	// The day on screen, or null for now. Gone with the page: nothing outside the Lab is ever on a past day.
	const day = useLabDay()
	useEffect(() => () => setLabDay(null), [])
	// Today's dates beside a past day's, for "Moved since". Asked only while a day is on.
	const nowDates = useLabDates({ live: true })
	const look = day ? LOOK.filter((tool) => tool.path !== "ledger") : LOOK
	// The staged changes are this account's, kept on this device (services/labChanges.ts).
	const { account } = useAccount()
	const handle = account?.username ?? null
	useEffect(() => bindLabChanges(handle), [handle])
	const waiting = countLabRecords(useLabChanges())
	// The checks run once per read of the data; the tool, the Overview and this row's count share the answer.
	const checks = useMemo(
		() => (snapshot.data && dates.data ? runChecks({ snapshot: snapshot.data, dates: dates.data.rows, format: CHECK_FORMAT }) : null),
		[snapshot.data, dates.data],
	)
	const failing = checks?.filter((result) => result.items.length > 0).length ?? 0
	return (
		<div className="lab">
			<nav className="lab-nav" aria-label="Lab tools">
				<span className="admin-heading">Look</span>
				{look.map((tool) => (
					<NavLink key={tool.path} to={tool.path ? `${ADMIN_LAB_PATH}/${tool.path}` : ADMIN_LAB_PATH} end={tool.end} className="lab-nav__item">
						<tool.icon aria-hidden="true" />
						{tool.label}
						{tool.path === "checks" && failing > 0 && <span className={adminCount("warn")}>{failing}</span>}
					</NavLink>
				))}
				{!day && (
					<>
						<span className="lab-nav__sep" aria-hidden="true" />
						<span className="admin-heading">Change</span>
						<NavLink to={`${ADMIN_LAB_PATH}/scripts`} className="lab-nav__item">
							<FileCode2 aria-hidden="true" />
							Scripts
						</NavLink>
						<NavLink to={`${ADMIN_LAB_PATH}/review`} className="lab-nav__item">
							<ClipboardCheck aria-hidden="true" />
							Review
							{waiting > 0 && <span className={adminCount()}>{waiting}</span>}
						</NavLink>
					</>
				)}
				<span className="lab-nav__status">
					<LabDayPicker />
					{!day && snapshot.dataUpdatedAt > 0 && (
						<>
						Data as of {formatTime(new Date(snapshot.dataUpdatedAt).toISOString())}
						<button
							type="button"
							aria-label="Read it again"
							title="Read it again"
							className={`${ADMIN_BUTTON} ${ADMIN_SMALL} ${ADMIN_ICON}`}
							disabled={snapshot.isFetching}
							onClick={() => {
								void refreshLab(queryClient)
								// The Ledger reads the calculator's own catalogue, so that is read again too.
								void refreshCatalogueIfMounted()
							}}
						>
							<RefreshCw aria-hidden="true" />
						</button>
						</>
					)}
				</span>
			</nav>
			{day && snapshot.data?.replay && <PastDayGaps replay={snapshot.data.replay} />}
			{snapshot.isPending && <OguriLoading in="page">Loading the Lab</OguriLoading>}
			{snapshot.isError && <p role="alert" className="admin-error text-sm">{snapshot.error.message}</p>}
			{snapshot.data && (
				<Routes>
					<Route index element={<LabOverview snapshot={snapshot.data} dates={dates.data} checks={checks ?? undefined} />} />
					<Route path="sheet" element={<LabSheet snapshot={snapshot.data} />} />
					<Route path="sheet/:resource" element={<LabSheet snapshot={snapshot.data} />} />
					{!day && <Route path="ledger" element={<LabLedger view="banner" />} />}
					{!day && <Route path="ledger/days" element={<LabLedger view="day" />} />}
					<Route
						path="dates"
						element={dates.data
							? (
								<>
									{day && <MovedSince then={dates.data} now={nowDates.data} />}
									<LabDates dates={dates.data} snapshot={snapshot.data} />
								</>
							)
							: dates.isError ? <p role="alert" className="admin-error text-sm">{dates.error.message}</p> : <OguriLoading in="page">Loading the dates</OguriLoading>}
					/>
					<Route
						path="checks"
						element={checks
							? <LabChecks results={checks} snapshot={snapshot.data} readAt={snapshot.dataUpdatedAt} />
							: dates.isError ? <p role="alert" className="admin-error text-sm">{dates.error.message}</p> : <OguriLoading in="page">Loading the dates</OguriLoading>}
					/>
					{!day && <Route path="scripts" element={<LabScripts snapshot={snapshot.data} />} />}
					{!day && <Route path="review" element={<LabReview snapshot={snapshot.data} dates={dates.data?.rows} checks={checks ?? undefined} format={CHECK_FORMAT} />} />}
					<Route path="*" element={<Navigate to={ADMIN_LAB_PATH} replace />} />
				</Routes>
			)}
		</div>
	)
}

export default LabPage
