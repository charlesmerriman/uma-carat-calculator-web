/**
 * Today: the panel's first page (notes/admin-overhaul-plan.md). Across the
 * top, what is coming up and whether it is ready (StartsSoon, "Up next");
 * under it, what needs attention on the left (AttentionList, in two groups)
 * and on the right the latest changes with their Undo and the Discord bot's
 * next posts (BotPreview). The adds the team makes most are one New menu.
 */

import { useEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { CalendarRange, ChevronDown, ChevronRight, Plus } from "lucide-react"
import { OguriLoading } from "../../OguriLoading"
import { useChanges, useSiteAdminSchema } from "../../../services/siteAdminQueries"
import { ADMIN_PANEL_PATH, ADMIN_SCHEDULE_PATH } from "../adminRoutes"
import { ADMIN_BUTTON, ADMIN_CARD, ADMIN_PRIMARY, ADMIN_QUIET, ADMIN_SMALL, capitalize } from "../form/adminStyles"
import { AttentionList } from "./AttentionList"
import { BotPreview } from "./BotPreview"
import { ChangeList } from "./ChangeList"
import { StartsSoon } from "./StartsSoon"

/** The adds the team makes most, in the order they come up. */
const QUICK_ADDS = ["bannertimeline", "championsmeeting", "leagueofheroes", "uma", "supportcard", "skill"]

/** How many of the latest changes Today shows; History has them all. */
const LATEST = 5

export const TodayPage = () => {
	const schema = useSiteAdminSchema()
	const changes = useChanges("")
	const [adding, setAdding] = useState(false)
	const menuRef = useRef<HTMLDivElement>(null)
	const adds = (schema.data?.resources ?? []).filter(
		(resource) => QUICK_ADDS.includes(resource.name) && resource.can.add && resource.section,
	)
	adds.sort((a, b) => QUICK_ADDS.indexOf(a.name) - QUICK_ADDS.indexOf(b.name))
	const canSchedule = (schema.data?.resources ?? []).some((resource) => resource.name === "bannertimeline")

	// The New menu closes on a press anywhere else and on Escape.
	useEffect(() => {
		if (!adding) return
		const onDown = (event: PointerEvent) => {
			if (!menuRef.current?.contains(event.target as Node)) setAdding(false)
		}
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") setAdding(false)
		}
		document.addEventListener("pointerdown", onDown, true)
		document.addEventListener("keydown", onKey)
		return () => {
			document.removeEventListener("pointerdown", onDown, true)
			document.removeEventListener("keydown", onKey)
		}
	}, [adding])

	return (
		<div className="flex flex-col gap-5 text-(--admin-ink)">
			<div className="flex flex-wrap items-center justify-end gap-2">
				{canSchedule && (
					<Link to={ADMIN_SCHEDULE_PATH} className={ADMIN_BUTTON}>
						<CalendarRange aria-hidden="true" />
						Schedule
					</Link>
				)}
				{adds.length > 0 && (
					<div ref={menuRef} className="relative">
						<button type="button" className={ADMIN_PRIMARY} aria-expanded={adding} onClick={() => setAdding(!adding)}>
							<Plus aria-hidden="true" />
							New
							<ChevronDown aria-hidden="true" />
						</button>
						{adding && (
							<div className="admin-menu" role="group" aria-label="Add">
								{adds.map((resource) => (
									<Link key={resource.name} to={`${ADMIN_PANEL_PATH}/${resource.section}/${resource.name}/new`} className="admin-menu__row">
										<Plus aria-hidden="true" />
										{capitalize(resource.label)}
									</Link>
								))}
							</div>
						)}
					</div>
				)}
			</div>
			<StartsSoon />
			<div className="admin-two">
				<AttentionList />
				<div className="flex min-w-0 flex-col gap-4">
					<section className={`${ADMIN_CARD} flex flex-col`} aria-labelledby="latest-changes">
						<div className="flex items-center gap-2 px-3 py-2.5">
							<h2 id="latest-changes" className="font-display mr-auto text-lg font-semibold">Latest Changes</h2>
							<Link to={`${ADMIN_PANEL_PATH}/history`} className={`${ADMIN_QUIET} ${ADMIN_SMALL}`}>
								All history
								<ChevronRight aria-hidden="true" />
							</Link>
						</div>
						<div className="px-2 pb-2">
							{changes.isPending ? (
								<OguriLoading in="panel">Loading the latest changes</OguriLoading>
							) : changes.isError ? (
								<p role="alert" className="admin-error px-1 text-sm">{changes.error.message}</p>
							) : changes.data.results.length === 0 ? (
								<p className="px-1 text-sm text-(--admin-ink-2)">No changes yet</p>
							) : (
								<ChangeList changes={changes.data.results.slice(0, LATEST)} />
							)}
						</div>
					</section>
					<BotPreview />
				</div>
			</div>
		</div>
	)
}
