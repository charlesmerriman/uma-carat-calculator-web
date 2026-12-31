/**
 * One record's page in the Admin panel (`.../<resource>/<id>`, or `/new`),
 * across the whole width (notes/admin-overhaul-plan.md): its editor on the
 * left (RecordForm, a card per section), and beside it what is ABOUT the
 * record and is not a field: how it reads on the Timeline, what needs
 * attention on it, and its last changes with Undo. The panel's own links ask
 * before leaving with unsaved edits.
 *
 * STEP THROUGH (PR 9). Opened from the Library, the page has Previous and Next
 * (K and J) through the rows that list showed: a snapshot of their ids handed
 * over in the link's state, not the list read again, so a record fixed out of
 * its filter does not vanish from under the step. A reload loses the state,
 * and the buttons with it.
 *
 * "ON THE TIMELINE" (the three tables the Timeline draws: banner windows,
 * Champions Meetings, League of Heroes). The panel has no page behind it, so
 * "see it before you save" has nothing to redraw here. The card shows the
 * record's art, name and dates as the Timeline has them, with the form's
 * unsaved name and picture laid over. The dates are the site's own (confirmed
 * or predicted, from the calculator's catalogue), never worked out here: a
 * date edit shows its effect under "What this save changes".
 */

import { useCallback, useEffect, useState } from "react"
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom"
import { ChevronDown, ChevronRight, ChevronUp, ExternalLink, Eye } from "lucide-react"
import { OguriLoading } from "../../OguriLoading"
import { useCalculatorDataSafe } from "../../../services/CalculatorContext"
import { useRecord, useSiteAdminSchema } from "../../../services/siteAdminQueries"
import type { WireValue } from "../../../types/siteAdmin"
import { bannerLinkPath } from "../../../utils/appRoutes"
import { formatDate } from "../../../utils/dateFormat"
import PredictedBadge from "../../PredictedBadge"
import { DeleteRecord } from "../form/DeleteRecord"
import { RecordAttention } from "../form/RecordAttention"
import { RecordForm } from "../form/RecordForm"
import { ADMIN_BUTTON, ADMIN_CARD, ADMIN_ICON, ADMIN_QUIET, ADMIN_SMALL, adminCount, capitalize } from "../form/adminStyles"
import { adminKey } from "../adminKeys"
import { djangoAdminUrl } from "../adminRoutes"
import { currentAdminSelection, type EditorSeed } from "../adminSelection"
import { ChangeList } from "./ChangeList"

/** The tables the Timeline draws, by the tag its rows carry. */
const TIMELINE_KIND: Record<string, string> = {
	bannertimeline: "banner_timeline",
	championsmeeting: "champions_meeting",
	leagueofheroes: "league_of_heroes",
}

/** What the form holds unsaved, as far as the preview draws it. */
interface Unsaved {
	name?: string
	picture?: string | null
}

/** How the record reads on the Timeline: its art, name and dates, with the unsaved name and picture laid over. */
const OnTheTimeline = ({ resource, id, unsaved }: { resource: string; id: number; unsaved: Unsaved }) => {
	const calculator = useCalculatorDataSafe()
	const row = calculator?.organizedTimelineData.find((event) => event.event_type === TIMELINE_KIND[resource] && event.id === id)
	if (!row) return null
	const picture = unsaved.picture !== undefined ? unsaved.picture : row.image
	const edited = unsaved.name !== undefined || unsaved.picture !== undefined
	return (
		<section className={`${ADMIN_CARD} flex flex-col gap-2 p-3`} aria-label="On the Timeline">
			<div className="flex items-center gap-2">
				<h3 className="font-display mr-auto text-base font-semibold">On the Timeline</h3>
				{edited && <span className="admin-chip admin-chip--warn">Not saved</span>}
			</div>
			<div className="admin-preview">
				{picture && <img src={picture} alt="" />}
				<div className="flex flex-col gap-1 px-3 py-2.5">
					<span className="font-display text-base font-semibold text-gray-100">{unsaved.name ?? row.name}</span>
					<span className="flex flex-wrap items-center gap-2 text-xs text-gray-300">
						{formatDate(row.start_date)} through {formatDate(row.end_date)}
						{row.is_predicted && <PredictedBadge />}
					</span>
				</div>
			</div>
			{resource === "bannertimeline" && (
				<Link to={bannerLinkPath(id)} className={`${ADMIN_BUTTON} ${ADMIN_SMALL} self-start`}>
					<Eye aria-hidden="true" />
					See it on the Timeline
				</Link>
			)}
		</section>
	)
}

export const RecordPage = ({ section }: { section: string }) => {
	const { resource = "", id } = useParams()
	const adding = id === undefined
	// An add can come prefilled (`?game_id=&name=` from Today's missing cards),
	// as the Django admin's add page takes `?field=value`.
	const [search] = useSearchParams()
	const record = useRecord(resource, adding ? null : id, adding ? Object.fromEntries(search) : undefined)
	const schema = useSiteAdminSchema()
	const meta = schema.data?.resources.find((item) => item.name === resource)
	const navigate = useNavigate()
	const [dirty, setDirty] = useState(false)
	const [unsaved, setUnsaved] = useState<Unsaved>({})
	const listPath = `/app/admin/${section}/${resource}`
	// A stable function: the form calls it from an effect keyed on it.
	const noteUnsaved = useCallback((fields: Record<string, WireValue>, pictures: Record<string, string | null>) => {
		setUnsaved({
			...(typeof fields.name === "string" ? { name: fields.name } : {}),
			...("image" in pictures ? { picture: pictures.image } : {}),
		})
	}, [])

	const leave = (event: React.MouseEvent) => {
		if (dirty && !window.confirm("Leave without saving your changes?")) event.preventDefault()
	}

	// The Library rows this page was opened from (LibraryTable's link state),
	// and values to start the draft with ("Fill the dates", PR 15).
	const routeState = useLocation().state as { step?: number[]; seed?: EditorSeed } | null
	const step = routeState?.step
	const seed = routeState?.seed
	const at = step && id !== undefined ? step.indexOf(Number(id)) : -1
	const previousId = step && at > 0 ? step[at - 1] : null
	const nextId = step && at >= 0 && at < step.length - 1 ? step[at + 1] : null
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			const key = adminKey(event)
			// The editor, when open over the panel, steps instead.
			if ((key !== "j" && key !== "k") || currentAdminSelection()) return
			const target = key === "j" ? nextId : previousId
			if (target === null) return
			event.preventDefault()
			if (dirty && !window.confirm("Leave without saving your changes?")) return
			navigate(`${listPath}/${target}`, { state: { step } })
		}
		document.addEventListener("keydown", onKeyDown)
		return () => document.removeEventListener("keydown", onKeyDown)
	}, [dirty, listPath, navigate, nextId, previousId, step])

	if (record.isPending) return <OguriLoading in="page">Loading the record</OguriLoading>
	// Only with nothing to show: a failed re-read in the background keeps the open
	// form, and what was typed in it.
	if (record.data === undefined) return <p role="alert" className="admin-error text-sm">{record.error?.message}</p>
	const data = record.data
	const onTimeline = !adding && data.id !== null && TIMELINE_KIND[resource] !== undefined
	const changes = !adding && data.changes && data.changes.length > 0 ? data.changes : null

	return (
		<div className="flex min-w-0 flex-col gap-4 text-(--admin-ink)">
			<div className="flex flex-wrap items-center gap-2">
				<nav aria-label="Where this is" className="mr-auto flex items-center gap-1 text-sm font-semibold text-(--admin-ink-2)">
					<Link to={listPath} onClick={leave} className="hover:text-(--admin-ink) hover:underline">
						{capitalize(meta?.label_plural ?? resource)}
					</Link>
					<ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
				</nav>
				{step && at >= 0 && (
					<nav aria-label="Step through the list" className="flex items-center gap-1">
						{[
							{ to: previousId, label: "Previous", key: "K", Icon: ChevronUp },
							{ to: nextId, label: "Next", key: "J", Icon: ChevronDown },
						].map(({ to, label, key, Icon }) =>
							to === null ? (
								// The end of the list: a dashed edge, the arrow as readable as any other.
								<span key={label} aria-disabled="true" aria-label={label} className={`${ADMIN_BUTTON} ${ADMIN_SMALL} ${ADMIN_ICON} cursor-not-allowed border-dashed bg-transparent! shadow-none`}>
									<Icon aria-hidden="true" />
								</span>
							) : (
								<Link key={label} to={`${listPath}/${to}`} state={{ step }} onClick={leave} aria-label={label} title={`${label} (${key})`} className={`${ADMIN_BUTTON} ${ADMIN_SMALL} ${ADMIN_ICON}`}>
									<Icon aria-hidden="true" />
								</Link>
							),
						)}
						<span className="px-1 text-xs text-(--admin-ink-2) tabular-nums">{at + 1} of {step.length}</span>
					</nav>
				)}
				{!adding && (
					<a href={djangoAdminUrl(resource, data.id ?? undefined)} target="_blank" rel="noopener noreferrer" className={ADMIN_QUIET}>
						<ExternalLink aria-hidden="true" />
						Open in the Django admin
					</a>
				)}
				{!adding && data.can.delete && data.id !== null && (
					<DeleteRecord resource={resource} id={data.id} label={data.label} onDeleted={() => navigate(listPath, { replace: true })} />
				)}
			</div>

			<h2 className="font-display text-2xl font-semibold">{adding ? `New ${meta?.label ?? resource}` : data.label}</h2>

			<div className={onTimeline || changes ? "admin-record" : ""}>
				<div className="flex min-w-0 flex-col gap-4">
					{!adding && data.id !== null && <RecordAttention resource={resource} id={data.id} />}
					<RecordForm
						key={`${resource}-${id ?? "new"}-${seed ? "seeded" : ""}`}
						seed={seed}
						record={data}
						onDirty={setDirty}
						onUnsaved={noteUnsaved}
						onSaved={(saved) => {
							if (adding && saved.id !== null) navigate(`${listPath}/${saved.id}`, { replace: true })
						}}
					/>
				</div>
				{(onTimeline || changes) && (
					<aside className="admin-record__side">
						{onTimeline && data.id !== null && <OnTheTimeline resource={resource} id={data.id} unsaved={unsaved} />}
						{changes && (
							<section className={`${ADMIN_CARD} flex flex-col gap-2 p-3`}>
								<div className="flex items-center gap-2">
									<h3 className="font-display mr-auto text-base font-semibold">Last Changes</h3>
									<span className={adminCount()}>{changes.length}</span>
								</div>
								<ChangeList changes={changes} />
							</section>
						)}
					</aside>
				)}
			</div>
		</div>
	)
}
