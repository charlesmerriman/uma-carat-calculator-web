/**
 * The editor card (notes/admin-mode-plan.md, Design 7 and 9): what a click
 * opens in Admin view. It floats beside the thing clicked, on the side with
 * room, and holds that record's editor, the same form the Admin panel draws
 * (RecordForm), saved through the one `publish`. A window tool's add opens it
 * in the middle of the screen with the add form; a tool with a screen of its
 * own (Confirm dates) opens here too. On a phone it covers the screen.
 *
 * ONE EDITOR FOR A WINDOW AND ITS BANNERS. A banner window's form lists its
 * banners as rows; "Open" on a row steps into that banner's own form (its
 * featured umas and cards are its rows), and Back returns. So the window, its
 * banners and their featured cards are edited in one card, one record at a
 * time, each saved as itself.
 *
 * After a save the page behind redraws with the saved values: the calculator's
 * catalogue is fetched again (services/catalogueRefresh.ts).
 */

import { useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { ChevronLeft, ExternalLink, LayoutDashboard, X } from "lucide-react"
import { refreshCatalogueIfMounted } from "../../services/catalogueRefresh"
import { useRecord, useSiteAdminSchema } from "../../services/siteAdminQueries"
import { OguriSpinner } from "../OguriSpinner"
import { closeAdminEditor, useAdminSelection, type AdminSelection, type ScreenBox } from "./adminSelection"
import { ADMIN_PANEL_PATH, djangoAdminUrl } from "./adminRoutes"
import { DeleteRecord } from "./form/DeleteRecord"
import { RecordForm } from "./form/RecordForm"
import { encyclopediaHref, type EncyclopediaPageKind } from "../../utils/encyclopediaRoutes"
import { capitalize } from "./form/adminStyles"
import { ConfirmDatesTool } from "./tools/ConfirmDatesTool"

const WIDTH = 480
const GAP = 12

/** The records with an Encyclopedia page: after an add, the new page opens. */
const PAGE_KIND: Record<string, EncyclopediaPageKind> = { uma: "uma", supportcard: "card", skill: "skill" }

/** Beside the clicked box, on the side with room; else the middle. */
function placeBeside(rect: ScreenBox | null): React.CSSProperties {
	if (typeof window === "undefined" || !rect) return { left: "50%", top: 72, transform: "translateX(-50%)" }
	const right = rect.left + rect.width + GAP
	const left = right + WIDTH + GAP <= window.innerWidth ? right : Math.max(GAP, rect.left - WIDTH - GAP)
	const top = Math.min(Math.max(72, rect.top), Math.max(72, window.innerHeight - 320))
	return { left, top }
}

const TOOLS: Record<string, { title: string; Screen: () => React.ReactElement }> = {
	"confirm-dates": { title: "Confirm global dates", Screen: ConfirmDatesTool },
}

const RecordEditor = ({ selection }: { selection: Extract<AdminSelection, { kind: "record" }> }) => {
	const [stack, setStack] = useState<Array<{ resource: string; id: string | null }>>([
		{ resource: selection.resource, id: selection.id },
	])
	const [dirty, setDirty] = useState(false)
	const top = stack[stack.length - 1]
	// The first step's add form carries the tool's prefill (the next CM number).
	const record = useRecord(top.resource, top.id, stack.length === 1 ? selection.initial : undefined)
	const queryClient = useQueryClient()
	const navigate = useNavigate()
	const schema = useSiteAdminSchema()
	const meta = schema.data?.resources.find((resource) => resource.name === top.resource)
	const okToLeave = () => !dirty || window.confirm("Leave without saving your changes?")

	return (
		<>
			<div className="flex items-center gap-2 border-b border-gray-700 px-3 py-2">
				{stack.length > 1 && (
					<button
						type="button"
						aria-label="Back"
						onClick={() => okToLeave() && setStack((prev) => prev.slice(0, -1))}
						className="rounded p-1 text-gray-400 hover:bg-gray-700 hover:text-gray-100"
					>
						<ChevronLeft className="h-4 w-4" />
					</button>
				)}
				<div className="min-w-0 flex-1">
					<div className="text-xs text-gray-400">{capitalize(meta?.label ?? top.resource)}</div>
					<div className="truncate font-semibold text-gray-100">
						{top.id === null ? "New" : record.data?.label ?? `#${top.id}`}
					</div>
				</div>
				{top.id !== null && meta?.section && (
					<Link
						to={`${ADMIN_PANEL_PATH}/${meta.section}/${top.resource}/${top.id}`}
						title="Open in the Admin panel"
						aria-label="Open in the Admin panel"
						className="rounded p-1 text-gray-400 hover:bg-gray-700 hover:text-gray-100"
					>
						<LayoutDashboard className="h-4 w-4" />
					</Link>
				)}
				{top.id !== null && record.data?.can.delete && (
					<DeleteRecord
						compact
						resource={top.resource}
						id={Number(top.id)}
						label={record.data.label}
						// A skill the game files list comes back with the next deploy's import.
						note={top.resource === "skill" && record.data.values.game_id ? "The next deploy's import brings this skill back." : undefined}
						onDeleted={() => {
							void refreshCatalogueIfMounted()
							void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "site-admin" })
							if (stack.length > 1) setStack((prev) => prev.slice(0, -1))
							else closeAdminEditor()
						}}
					/>
				)}
				{top.id !== null && (
					<a
						href={djangoAdminUrl(top.resource, top.id)}
						target="_blank"
						rel="noopener noreferrer"
						title="Open in the Django admin"
						aria-label="Open in the Django admin"
						className="rounded p-1 text-gray-400 hover:bg-gray-700 hover:text-gray-100"
					>
						<ExternalLink className="h-4 w-4" />
					</a>
				)}
				<button
					type="button"
					aria-label="Close the editor"
					onClick={() => okToLeave() && closeAdminEditor()}
					className="rounded p-1 text-gray-400 hover:bg-gray-700 hover:text-gray-100"
				>
					<X className="h-4 w-4" />
				</button>
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto p-3">
				{record.isPending ? (
					<OguriSpinner />
				) : record.isError ? (
					<p role="alert" className="text-sm text-red-300">{record.error.message}</p>
				) : (
					<RecordForm
						key={`${top.resource}-${top.id ?? "new"}`}
						record={record.data}
						onDirty={setDirty}
						onOpenRow={(resource, id) => okToLeave() && setStack((prev) => [...prev, { resource, id: String(id) }])}
						onSaved={(saved) => {
							void refreshCatalogueIfMounted()
							// The page's own caches too (a PvP guide's event, an Encyclopedia
							// page): everything but the admin's, which the save refreshed.
							void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "site-admin" })
							if (top.id === null && saved.id !== null) {
								setStack((prev) => [...prev.slice(0, -1), { resource: top.resource, id: String(saved.id) }])
								// A new uma, card or skill: its own page opens, in Admin view.
								const kind = PAGE_KIND[top.resource]
								const gameId = saved.values.game_id
								if (kind && typeof gameId === "number") navigate(encyclopediaHref(kind, gameId))
							}
						}}
					/>
				)}
				{top.id === null && PAGE_KIND[top.resource] && (
					<p className="mt-3 text-xs text-gray-400">Search engines see its page after the next rebuild.</p>
				)}
			</div>
		</>
	)
}

const ToolScreen = ({ tool }: { tool: string }) => {
	const entry = TOOLS[tool]
	return (
		<>
			<div className="flex items-center gap-2 border-b border-gray-700 px-3 py-2">
				<div className="min-w-0 flex-1 truncate font-semibold text-gray-100">{entry?.title ?? tool}</div>
				<button type="button" aria-label="Close" onClick={closeAdminEditor} className="rounded p-1 text-gray-400 hover:bg-gray-700 hover:text-gray-100">
					<X className="h-4 w-4" />
				</button>
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto p-3">{entry ? <entry.Screen /> : null}</div>
		</>
	)
}

export const EditorCard = () => {
	const selection = useAdminSelection()
	if (!selection) return null
	const place = selection.kind === "record" ? placeBeside(selection.rect) : placeBeside(null)
	return (
		<div
			data-admin-chrome=""
			role="dialog"
			aria-modal="false"
			aria-label="Editor"
			style={{ ...place, width: WIDTH, maxHeight: `calc(100dvh - ${typeof place.top === "number" ? place.top : 72}px - ${GAP}px)` }}
			className="fixed z-[61] flex flex-col overflow-hidden rounded-xl border border-admin/60 bg-gray-900 text-sm text-gray-200 shadow-2xl max-sm:inset-0! max-sm:top-0! max-sm:left-0! max-sm:h-dvh! max-sm:max-h-none! max-sm:w-auto! max-sm:transform-none! max-sm:rounded-none"
		>
			{selection.kind === "record" ? <RecordEditor selection={selection} /> : <ToolScreen tool={selection.tool} />}
		</div>
	)
}
