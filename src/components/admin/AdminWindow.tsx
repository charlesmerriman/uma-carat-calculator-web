/**
 * The admin window (notes/admin-mode-plan.md, Design 9): a small window that
 * floats over the page while Admin view is on. It holds what has nothing to
 * click on the page: the page's own tools (adminTools.ts, registered by each
 * page), the record last clicked, and the way to the Admin panel.
 *
 * Bottom-left, because the team window is on the right and the pinned Rankings
 * panel left of centre. Dragged by its header and folded to a pill; where it
 * sits and whether it is folded are remembered per device. It never dims or
 * traps the page. On a phone it is a sheet
 * along the bottom edge and does not drag.
 *
 * A "Live" chip says when a dev server is talking to the real site
 * (`npm run dev:live`), since an edit there edits production.
 */

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react"
import { Link, useLocation } from "react-router-dom"
import { ChevronDown, ChevronUp, LayoutDashboard, Wrench, X } from "lucide-react"
import { isRemoteBackend } from "../../config/apiSource"
import { setAdminView } from "../../services/adminModeStore"
import { useSiteAdminSchema } from "../../services/siteAdminQueries"
import { OnThisPage } from "./OnThisPage"
import { ChangesTray } from "./ChangesTray"
import { useTray } from "../../services/adminTray"
import { BulkBar } from "./form/BulkBar"
import { clearPicks, useAdminPicks } from "./adminPicks"
import { confirmLeaveEditor, useAdminSelection } from "./adminSelection"
import { useRegisteredAdminTools } from "./adminTools"
import { ADMIN_PANEL_PATH, isAdminPath } from "./adminRoutes"

const PLACE_KEY = "uma-planner-admin-window"
const EDGE = 12

interface Place {
	x: number
	y: number
	folded: boolean
}

function readPlace(): Place | null {
	try {
		const raw = localStorage.getItem(PLACE_KEY)
		if (!raw) return null
		const place = JSON.parse(raw) as Partial<Place>
		if (typeof place.x !== "number" || typeof place.y !== "number") return null
		return { x: place.x, y: place.y, folded: Boolean(place.folded) }
	} catch {
		return null
	}
}

function writePlace(place: Place): void {
	try {
		localStorage.setItem(PLACE_KEY, JSON.stringify(place))
	} catch {
		// Remembered for this page only.
	}
}

/** Keep the window's corner on screen when the window or the screen changes size. */
function clamp(place: Place, box: DOMRect | undefined): Place {
	const width = box?.width ?? 288
	const height = box?.height ?? 120
	return {
		...place,
		x: Math.min(Math.max(EDGE, place.x), Math.max(EDGE, window.innerWidth - width - EDGE)),
		y: Math.min(Math.max(EDGE, place.y), Math.max(EDGE, window.innerHeight - height - EDGE)),
	}
}

export const AdminWindow = () => {
	const { pathname } = useLocation()
	const selection = useAdminSelection()
	const tools = useRegisteredAdminTools()
	const schema = useSiteAdminSchema()
	const picks = useAdminPicks()
	const tray = useTray()
	// A tool that adds a record shows only if this account may add one.
	const shownTools = tools.filter((tool) => {
		if (!tool.adds) return true
		return Boolean(schema.data?.resources.find((resource) => resource.name === tool.adds)?.can.add)
	})
	const boxRef = useRef<HTMLDivElement>(null)
	// Where it was left, or null for the CSS's bottom-left. Read at first
	// render, which is safe HERE alone: this window never renders on a server
	// or during hydration (AdminMount draws nothing until the account has
	// loaded in the browser), so there is always a localStorage to read.
	const [place, setPlace] = useState<Place | null>(() => {
		const stored = readPlace()
		return stored ? clamp(stored, undefined) : null
	})
	const drag = useRef<{ dx: number; dy: number } | null>(null)

	const folded = place?.folded ?? false
	const setFolded = (next: boolean) => {
		const box = boxRef.current?.getBoundingClientRect()
		const updated = { x: place?.x ?? box?.left ?? EDGE, y: place?.y ?? box?.top ?? EDGE, folded: next }
		setPlace(updated)
		writePlace(updated)
	}

	const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
		// A phone's sheet doesn't drag; nor does a press on one of the header's buttons.
		if (window.matchMedia("(max-width: 639px)").matches) return
		if ((event.target as Element).closest("button, a")) return
		const box = boxRef.current?.getBoundingClientRect()
		if (!box) return
		drag.current = { dx: event.clientX - box.left, dy: event.clientY - box.top }
		event.currentTarget.setPointerCapture(event.pointerId)
	}
	const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
		if (!drag.current) return
		setPlace(clamp(
			{ x: event.clientX - drag.current.dx, y: event.clientY - drag.current.dy, folded },
			boxRef.current?.getBoundingClientRect(),
		))
	}
	const onPointerUp = () => {
		if (drag.current && place) writePlace(place)
		drag.current = null
	}

	const placed = place ? { left: place.x, top: place.y, bottom: "auto" } : undefined
	return (
		<div
			ref={boxRef}
			data-admin-chrome=""
			role="dialog"
			aria-modal="false"
			aria-label="Admin"
			style={placed}
			className="admin-window fixed bottom-3 left-3 z-[60] w-72 rounded-xl border border-admin/60 bg-gray-800 text-sm text-gray-200 shadow-xl max-sm:right-0! max-sm:bottom-0! max-sm:left-0! max-sm:top-auto! max-sm:w-auto max-sm:rounded-b-none"
		>
			<div
				onPointerDown={onPointerDown}
				onPointerMove={onPointerMove}
				onPointerUp={onPointerUp}
				className="flex cursor-grab items-center gap-2 border-b border-gray-700 px-3 py-2 active:cursor-grabbing max-sm:cursor-default"
			>
				<Wrench className="h-4 w-4 text-admin" aria-hidden="true" />
				<span className="font-semibold text-gray-100">Admin</span>
				{tray.length > 0 && (
					<span aria-label={`${tray.length} changes waiting`} className="rounded-full bg-admin px-1.5 text-[11px] font-bold text-white">
						{tray.length}
					</span>
				)}
				{import.meta.env.DEV && isRemoteBackend && (
					<span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-red-300">
						Live
					</span>
				)}
				<span className="flex-1" />
				<button
					type="button"
					aria-label={folded ? "Open the admin window" : "Fold the admin window"}
					onClick={() => setFolded(!folded)}
					className="rounded p-1 text-gray-400 transition hover:bg-gray-700 hover:text-gray-100"
				>
					{folded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
				</button>
				<button
					type="button"
					aria-label="Turn off Admin view"
					title="Turn off Admin view"
					onClick={() => confirmLeaveEditor() && setAdminView(false)}
					className="rounded p-1 text-gray-400 transition hover:bg-gray-700 hover:text-gray-100"
				>
					<X className="h-4 w-4" />
				</button>
			</div>

			{!folded && (
				<div className="flex flex-col gap-2 p-3">
					<p className="text-xs text-gray-400">
						{selection?.kind === "record"
							? selection.resource === "trace"
								// A planner row's trace (PR 16) is not a record: no table, no id worth showing.
								? "Where a number comes from"
								: `${selection.id === null ? "Adding" : "Editing"} ${
									// The table's own name ("champions meeting"), never its key ("championsmeeting").
									schema.data?.resources.find((resource) => resource.name === selection.resource)?.label ?? "a record"
								}${selection.id === null ? "" : ` #${selection.id}`}`
							: selection?.kind === "tool"
								? "A tool is open"
								: "Nothing selected"}
					</p>

					{shownTools.length > 0 && (
						<div className="flex flex-col gap-1">
							{shownTools.map((tool) => (
								<button
									key={tool.id}
									type="button"
									onClick={tool.run}
									className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left transition hover:bg-gray-700"
								>
									{tool.icon && <tool.icon className="h-4 w-4 text-admin" aria-hidden="true" />}
									{tool.label}
								</button>
							))}
						</div>
					)}

					<ChangesTray />

					{picks.ids.length > 0 && (
						<div className="flex flex-col gap-1">
							<BulkBar resource={picks.resource} ids={picks.ids} onDone={clearPicks} />
							<button type="button" className="self-start text-xs text-gray-400 hover:text-gray-100" onClick={clearPicks}>
								Clear the picks
							</button>
						</div>
					)}

					{!isAdminPath(pathname) && <OnThisPage />}

					{!isAdminPath(pathname) && (
						<Link
							to={ADMIN_PANEL_PATH}
							className="flex items-center justify-center gap-1.5 rounded-md border border-gray-600 px-2 py-1.5 font-medium transition hover:border-gray-500 hover:bg-gray-700"
						>
							<LayoutDashboard className="h-4 w-4" aria-hidden="true" />
							Admin panel
						</Link>
					)}
				</div>
			)}
		</div>
	)
}
