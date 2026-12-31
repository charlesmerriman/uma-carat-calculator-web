/**
 * The editor (notes/admin-overhaul-plan.md, "The editor's side"): what a click
 * in Admin view opens. A window down one side of the screen, from under the
 * navbar to above the admin bar, holding that record's editor: the same form
 * the Admin panel draws (RecordForm), as tabs, saved through the one `publish`.
 * One of the bar's adds opens it with the add form; a tool with a screen of
 * its own (Confirm dates) opens here too. On a phone it covers the screen.
 *
 * WHICH SIDE. The first build opened a card beside the click, on the side with
 * room, which in practice landed on top of the record being edited. The window
 * has one place per side and opens AWAY from the click: a record on the left
 * half of the screen opens it on the right. One button moves it across, and
 * that choice is remembered on the device and used from then on. It floats and
 * never pushes the page (admin.css `.admin-editor`).
 *
 * ONE EDITOR FOR A WINDOW AND ITS BANNERS. A banner window's form lists its
 * banners as rows; "Open" on a row steps into that banner's own form (its
 * featured umas and cards are its rows), and Back returns. So the window, its
 * banners and their featured cards are edited in one place, one record at a
 * time, each saved as itself.
 *
 * After a save the page behind redraws with the saved values: the calculator's
 * catalogue is fetched again (services/catalogueRefresh.ts).
 *
 * STEPPING. Opened from the page, the editor has Previous and Next (K and J):
 * the record of the same kind before or after it on the page, in page order
 * (adminTargets.ts). Escape closes it. Every one of these, and any other way
 * the selection changes, asks first when there are unsaved edits: the editor
 * registers its guard with the selection store.
 *
 * X-RAY (notes/data-lab-plan.md, PR 7). A selection made with the bar's X-ray
 * switch on is flagged `xray` (adminSelection.ts), and this window then holds
 * what the record is made of (XrayWindow.tsx), read-only, in place of its form.
 *
 * THE HEADER holds what is done to the record as a whole. The things done
 * often have buttons (step, move the window, close); the rest are under More
 * (open it in the panel or the Django admin, delete it), so Delete is never
 * one slip away from Close.
 */

import { useEffect, useRef, useState, type ReactNode } from "react"
import { Link, useNavigate } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { ChevronDown, ChevronLeft, ChevronUp, Ellipsis, ExternalLink, LayoutDashboard, PanelLeft, PanelRight, X } from "lucide-react"
import { OguriLoading } from "../OguriLoading"
import { refreshPageBehind, useRecord, useSiteAdminSchema } from "../../services/siteAdminQueries"
import { adminKey } from "./adminKeys"
import { closeAdminEditor, registerEditorGuard, useAdminSelection, type AdminSelection, type ScreenBox } from "./adminSelection"
import { adminNeighbour, stepAdminTarget } from "./adminTargets"
import { ADMIN_PANEL_PATH, djangoAdminUrl } from "./adminRoutes"
import { DeleteRecord } from "./form/DeleteRecord"
import { RecordAttention } from "./form/RecordAttention"
import { RecordForm } from "./form/RecordForm"
import { encyclopediaHref, type EncyclopediaPageKind } from "../../utils/encyclopediaRoutes"
import { ADMIN_BUTTON, ADMIN_ICON, ADMIN_QUIET, ADMIN_SMALL, capitalize } from "./form/adminStyles"
import { ConfirmDatesTool } from "./tools/ConfirmDatesTool"
import { TraceCard } from "./TraceCard"
import { XrayWindow } from "./XrayWindow"
import { GameFilesTool } from "./tools/GameFilesTool"

type Side = "left" | "right"

/** The side the editor was last moved to, on this device. Absent until the button is used. */
const SIDE_KEY = "uma-planner-admin-editor-side"

/** A header's icon button. */
const HEAD_BUTTON = `${ADMIN_QUIET} ${ADMIN_SMALL} ${ADMIN_ICON}`

/** The records with an Encyclopedia page: after an add, the new page opens. */
const PAGE_KIND: Record<string, EncyclopediaPageKind> = { uma: "uma", supportcard: "card", skill: "skill" }

function savedSide(): Side | null {
	try {
		const side = localStorage.getItem(SIDE_KEY)
		return side === "left" || side === "right" ? side : null
	} catch {
		return null
	}
}

/**
 * Where the editor opens: where it was last moved to, else the side away from
 * what was clicked, else the right (an add or a tool has no click to avoid).
 */
function sideFor(rect: ScreenBox | null): Side {
	const saved = savedSide()
	if (saved) return saved
	if (!rect) return "right"
	return rect.left + rect.width / 2 > window.innerWidth / 2 ? "left" : "right"
}

const TOOLS: Record<string, { title: string; Screen: () => React.ReactElement }> = {
	"confirm-dates": { title: "Confirm Global Dates", Screen: ConfirmDatesTool },
	"game-files": { title: "From the Game Files", Screen: GameFilesTool },
}

/** The two buttons every screen of the editor ends its header with. */
const SideAndClose = ({ side, onSwap, closeLabel }: { side: Side; onSwap: () => void; closeLabel: string }) => (
	<>
		<button
			type="button"
			aria-label={side === "right" ? "Move the editor to the left" : "Move the editor to the right"}
			title={side === "right" ? "Move to the left" : "Move to the right"}
			onClick={onSwap}
			className={`${HEAD_BUTTON} admin-editor__swap`}
		>
			{side === "right" ? <PanelLeft aria-hidden="true" /> : <PanelRight aria-hidden="true" />}
		</button>
		<button type="button" aria-label={closeLabel} title="Close (Esc)" onClick={() => closeAdminEditor()} className={HEAD_BUTTON}>
			<X aria-hidden="true" />
		</button>
	</>
)

/** The header's More: what is done to the record as a whole, and rarely. Closes on a press elsewhere. */
const More = ({ children }: { children: ReactNode }) => {
	const [open, setOpen] = useState(false)
	const ref = useRef<HTMLDivElement>(null)
	useEffect(() => {
		if (!open) return
		const onDown = (event: PointerEvent) => {
			// A dialog a row opened (Delete's preview) is drawn inside the menu: a press in it is not "elsewhere".
			if (!ref.current?.contains(event.target as Node)) setOpen(false)
		}
		document.addEventListener("pointerdown", onDown, true)
		return () => document.removeEventListener("pointerdown", onDown, true)
	}, [open])
	return (
		<div ref={ref} className="relative">
			<button type="button" aria-label="More" title="More" aria-expanded={open} onClick={() => setOpen(!open)} className={HEAD_BUTTON}>
				<Ellipsis aria-hidden="true" />
			</button>
			{open && <div className="admin-menu">{children}</div>}
		</div>
	)
}

interface ScreenProps {
	side: Side
	onSwap: () => void
}

const RecordEditor = ({ selection, side, onSwap }: ScreenProps & { selection: Extract<AdminSelection, { kind: "record" }> }) => {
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
	// Every change of selection (another click, a key, a tool, close) asks first.
	useEffect(() => registerEditorGuard(() => dirty), [dirty])
	// Previous and Next: only for a record opened from the page, at its top step.
	const steps = selection.rect !== null && stack.length === 1
	// The record's own picture, when it has one (a banner window's or an event's
	// art). Never an uma's or a card's: those are drawn in the site's frames
	// wherever the site draws one (FramedUma, FramedCard), and a bare crop here
	// would be an uma drawn without hers. Her picture is in the form, as a file.
	const picture = PAGE_KIND[top.resource] ? null : record.data?.display.image
	const thumb = picture && typeof picture === "object" ? picture.image : null

	return (
		<>
			<div className="admin-editor__head">
				{stack.length > 1 && (
					<button type="button" aria-label="Back" title="Back" onClick={() => okToLeave() && setStack((prev) => prev.slice(0, -1))} className={HEAD_BUTTON}>
						<ChevronLeft aria-hidden="true" />
					</button>
				)}
				{thumb && <img src={thumb} alt="" className="admin-editor__thumb" />}
				<div className="min-w-0 flex-1">
					<div className="admin-heading">{capitalize(meta?.label ?? top.resource)}</div>
					<div className="admin-editor__title">{top.id === null ? "New" : record.data?.label ?? `#${top.id}`}</div>
				</div>
				{steps && (
					<>
						<button type="button" aria-label="Previous" title="Previous (K)" disabled={!adminNeighbour(-1)} onClick={() => stepAdminTarget(-1)} className={`${ADMIN_BUTTON} ${ADMIN_SMALL} ${ADMIN_ICON}`}>
							<ChevronUp aria-hidden="true" />
						</button>
						<button type="button" aria-label="Next" title="Next (J)" disabled={!adminNeighbour(1)} onClick={() => stepAdminTarget(1)} className={`${ADMIN_BUTTON} ${ADMIN_SMALL} ${ADMIN_ICON}`}>
							<ChevronDown aria-hidden="true" />
						</button>
					</>
				)}
				{top.id !== null && (
					<More>
						{meta?.section && (
							<Link to={`${ADMIN_PANEL_PATH}/${meta.section}/${top.resource}/${top.id}`} className="admin-menu__row">
								<LayoutDashboard aria-hidden="true" />
								Open in the Admin Panel
							</Link>
						)}
						<a href={djangoAdminUrl(top.resource, top.id)} target="_blank" rel="noopener noreferrer" className="admin-menu__row">
							<ExternalLink aria-hidden="true" />
							Open in the Django admin
						</a>
						{record.data?.can.delete && (
							<DeleteRecord
								row
								resource={top.resource}
								id={Number(top.id)}
								label={record.data.label}
								// A skill the game files list comes back with the next deploy's import.
								note={top.resource === "skill" && record.data.values.game_id ? "The next deploy's import brings this skill back." : undefined}
								onDeleted={() => {
									refreshPageBehind(queryClient)
									if (stack.length > 1) setStack((prev) => prev.slice(0, -1))
									// The record is gone: nothing left to ask about.
									else closeAdminEditor(true)
								}}
							/>
						)}
					</More>
				)}
				<SideAndClose side={side} onSwap={onSwap} closeLabel="Close the editor" />
			</div>
			{record.isPending ? (
				<div className="admin-editor__body"><OguriLoading in="panel" className="min-h-40 grow">Loading the record</OguriLoading></div>
			) : record.data === undefined ? (
				// Only with nothing to show. A re-read in the background can fail too
				// (isError with data still held), and swapping the form for the message
				// would throw away what was typed.
				<div className="admin-editor__body"><p role="alert" className="admin-error text-sm">{record.error?.message}</p></div>
			) : (
				<RecordForm
					key={`${top.resource}-${top.id ?? "new"}`}
					variant="window"
					record={record.data}
					seed={stack.length === 1 ? selection.seed : undefined}
					above={
						<>
							{top.id !== null && <RecordAttention resource={top.resource} id={Number(top.id)} />}
							{top.id === null && PAGE_KIND[top.resource] && (
								<p className="admin-help">Search engines see its page after the next rebuild.</p>
							)}
						</>
					}
					onDirty={setDirty}
					onOpenRow={(resource, id) => okToLeave() && setStack((prev) => [...prev, { resource, id: String(id) }])}
					onSaved={(saved) => {
						// The calculator, and the page's own caches (a PvP guide's event,
						// an Encyclopedia page): everything but the admin's.
						refreshPageBehind(queryClient)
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
		</>
	)
}

/** A screen that is not a record's form: a title, and its own content in the window's body. */
const PlainScreen = ({ title, side, onSwap, children }: ScreenProps & { title: string; children: ReactNode }) => (
	<>
		<div className="admin-editor__head items-center border-b border-(--admin-line)">
			<div className="admin-editor__title min-w-0 flex-1">{title}</div>
			<SideAndClose side={side} onSwap={onSwap} closeLabel="Close" />
		</div>
		<div className="admin-editor__body">{children}</div>
	</>
)

export const EditorCard = () => {
	const selection = useAdminSelection()
	const open = selection !== null
	// Read at first render, which is safe HERE alone: the editor never renders
	// on a server or during hydration (AdminMount draws nothing until the
	// account has loaded in the browser), so there is always a window to ask.
	// The component is keyed by the selection (AdminChrome), so each record
	// opened from the page picks its own side.
	const [side, setSide] = useState<Side>(() => sideFor(selection?.kind === "record" ? selection.rect : null))
	const swap = () => {
		const next: Side = side === "right" ? "left" : "right"
		setSide(next)
		try {
			localStorage.setItem(SIDE_KEY, next)
		} catch {
			// Remembered for this page only.
		}
	}
	useEffect(() => {
		if (!open) return
		// Escape closes the editor when the key is the editor's or the page's own,
		// not a menu's or a picker's that happens to be open beside it.
		const onKeyDown = (event: KeyboardEvent) => {
			if (adminKey(event) !== "Escape") return
			const target = event.target
			const mine = target instanceof Element && target.closest("[data-admin-editor]")
			if (!mine && target !== document.body && target !== document.documentElement) return
			if (closeAdminEditor()) event.preventDefault()
		}
		document.addEventListener("keydown", onKeyDown)
		return () => document.removeEventListener("keydown", onKeyDown)
	}, [open])
	if (!selection) return null
	return (
		<div data-admin-chrome="" data-admin-editor="" data-side={side} role="dialog" aria-modal="false" aria-label="Editor" className="admin-editor">
			{selection.kind === "record" && selection.resource === "trace" ? (
				// A planner row's "where this comes from" (PR 16): the trace, not a record.
				<PlainScreen title={selection.id === "monthly" ? "Average Monthly Income" : "Where This Comes From"} side={side} onSwap={swap}>
					<TraceCard id={selection.id} />
				</PlainScreen>
			) : selection.kind === "record" && selection.xray && selection.id !== null ? (
				<XrayWindow selection={{ ...selection, id: selection.id }} controls={<SideAndClose side={side} onSwap={swap} closeLabel="Close" />} />
			) : selection.kind === "record" ? (
				<RecordEditor selection={selection} side={side} onSwap={swap} />
			) : (
				<PlainScreen title={TOOLS[selection.tool]?.title ?? selection.tool} side={side} onSwap={swap}>
					{(() => {
						const Screen = TOOLS[selection.tool]?.Screen
						return Screen ? <Screen /> : null
					})()}
				</PlainScreen>
			)}
		</div>
	)
}
