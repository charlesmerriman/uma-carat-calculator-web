/**
 * The admin bar (notes/admin-overhaul-plan.md, "One bar"): one bar along the
 * bottom of the screen while Admin view is on. It holds what has nothing to
 * click on the page: the page's own adds and tools (adminTools.ts, registered
 * by each page), what on this page needs attention, the changes set aside
 * (the tray), the command bar, and the way to the Admin panel.
 *
 * IT REPLACED THE FLOATING WINDOW. The window sat on the page it was there to
 * help edit: over the first banner on a computer, over everything under the
 * filters on a phone. The bar is one row and its lists open upward, so the
 * record being edited stays in view. It floats (admin.css `.admin-bar`): it
 * never docks and never pushes the page aside. On a phone it is a strip on
 * the bottom edge and a list opens as a sheet over the lower half.
 *
 * WHAT IS AN ADD AND WHAT IS A TOOL. A page registers one list. A tool that
 * names the table it adds to (`adds`) goes under Add, and the bar hides it
 * from an account that may not add to that table; every other tool goes
 * under Tools. So a page says each tool once and the bar sorts them. A tool
 * with an `on` is a switch: its row is ticked while it is on.
 *
 * EDIT MANY. While tiles are picked on the page (Shift-click, adminPicks.ts)
 * the middle of the bar is the bulk controls, the same component the Library
 * uses above a table, and Clear brings the usual bar back.
 *
 * ON THIS PAGE. Every kind of record the page draws that this account may
 * open, with how many of each (read from the page's own marks, adminTargets.ts,
 * when the bar draws, when the list opens and a moment after a scroll). A row
 * opens the first of its kind; J and K step on from there.
 *
 * FIGURES AND PUBLISH (notes/admin-overhaul-plan.md, PR 7). "Figures" is a
 * switch, off by default and remembered: the dots and counts FiguresLayer.tsx
 * draws on the page. "Publish" shows beside Changes while edits wait, and
 * sends them as the tray's own "Publish all" does (publishTray.ts); a send
 * that writes nothing opens the list, where the reason is. A phone's strip
 * has room for neither: the list still publishes there.
 *
 * "Enter code" shows after a Cancel in the authenticator dialog, when nothing
 * else here can load. On the panel, the panel has the button instead.
 *
 * A "Live" chip says when a dev server is talking to the real site
 * (`npm run dev:live`), since an edit there edits production.
 */

import { useEffect, useRef, useState, type ReactNode } from "react"
import { Link, useLocation } from "react-router-dom"
import { ChartNoAxesColumn, Check, ChevronUp, KeyRound, Layers, LayoutDashboard, List, MousePointerClick, Plus, ScanSearch, Search, Send, TriangleAlert, Wrench, X, type LucideIcon } from "lucide-react"
import { isRemoteBackend } from "../../config/apiSource"
import { setAdminView } from "../../services/adminModeStore"
import { useTray } from "../../services/adminTray"
import { useAdminCode, waitForAdminCode } from "../../services/adminUnlock"
import { useSiteAdminSchema } from "../../services/siteAdminQueries"
import { ChangesTray } from "./ChangesTray"
import { OnThisPage } from "./OnThisPage"
import { openCommandBar } from "./adminCommand"
import { setAdminFigures, useAdminFigures } from "./adminFigures"
import { setAdminXray, useAdminXray } from "./adminXray"
import { RESOURCE_ICONS, resourceIcon } from "./adminIcons"
import { adminPlaceName } from "./adminPlace"
import { clearPicks, useAdminPicks } from "./adminPicks"
import { ADMIN_PANEL_PATH, isAdminPath } from "./adminRoutes"
import { confirmLeaveEditor } from "./adminSelection"
import { pageKinds, selectRecordOnPage } from "./adminTargets"
import { useRegisteredAdminTools, type AdminTool } from "./adminTools"
import { usePageAttention } from "./pageAttention"
import { usePublishTray } from "./publishTray"
import { BulkBar } from "./form/BulkBar"
import { ADMIN_ACCENT, ADMIN_ICON, ADMIN_KBD, ADMIN_QUIET, ADMIN_SMALL, adminChip, adminCount, capitalize } from "./form/adminStyles"

type Menu = "add" | "tools" | "page" | "attention" | "changes"

/**
 * "Add a banner window" under an Add heading reads "Banner window". The whole
 * label stays the button's name for a screen reader and for search.
 */
function withoutAdd(label: string): string {
	const rest = label.replace(/^Add an? /, "")
	return rest === label ? label : rest.charAt(0).toUpperCase() + rest.slice(1)
}

interface SlotProps {
	id: Menu
	open: Menu | null
	toggle: (id: Menu) => void
	icon: LucideIcon
	label: string
	/** A count beside the word. */
	badge?: ReactNode
	/** The heading over the list. */
	title: string
	/** Opens leftward: for a slot near the bar's right end. */
	end?: boolean
	/** Not on a phone's strip, which holds five items. */
	wide?: boolean
	/**
	 * A long word's short form. With one, the word is hidden (not removed) in a
	 * narrow window, where the icon and the count say it, and a phone's strip
	 * shows the short form under the icon.
	 */
	short?: string
	children: ReactNode
}

/** One item of the bar and the list it opens above itself. */
const Slot = ({ id, open, toggle, icon: Icon, label, badge, title, end = false, wide = false, short, children }: SlotProps) => (
	<div className={`admin-bar__slot ${wide ? "admin-bar__slot--wide" : ""}`}>
		<button type="button" className="admin-bar__item" title={label} aria-expanded={open === id} onClick={() => toggle(id)}>
			<Icon aria-hidden="true" />
			<span className={short ? "admin-bar__label admin-bar__word" : "admin-bar__label"}>{label}</span>
			{short && <span className="admin-bar__short" aria-hidden="true">{short}</span>}
			{badge}
			<ChevronUp aria-hidden="true" />
		</button>
		{open === id && (
			<div className={`admin-bar__pop ${end ? "admin-bar__pop--end" : ""}`} role="group" aria-label={title}>
				<h3 className="admin-heading">{title}</h3>
				{children}
			</div>
		)}
	</div>
)

export const AdminBar = () => {
	const { pathname } = useLocation()
	const tools = useRegisteredAdminTools()
	const schema = useSiteAdminSchema()
	const picks = useAdminPicks()
	const tray = useTray()
	const attention = usePageAttention()
	const figures = useAdminFigures()
	const xray = useAdminXray()
	const publishing = usePublishTray()
	const code = useAdminCode()
	// Which list is open, and on which page it was opened: a list belongs to
	// the page it was opened on, so moving to another page closes it with no
	// effect to do the closing.
	const [opened, setOpened] = useState<{ menu: Menu; pathname: string } | null>(null)
	const open = opened?.pathname === pathname ? opened.menu : null
	const setOpen = (menu: Menu | null) => setOpened(menu ? { menu, pathname } : null)
	const barRef = useRef<HTMLDivElement>(null)
	const page = adminPlaceName(pathname)
	const onPanel = isAdminPath(pathname)

	// An add shows only if this account may add to that table.
	const mayAdd = (tool: AdminTool) =>
		Boolean(schema.data?.resources.find((resource) => resource.name === tool.adds)?.can.add)
	const adds = tools.filter((tool) => tool.adds && mayAdd(tool))
	const others = tools.filter((tool) => !tool.adds)

	const toggle = (id: Menu) => {
		// Opening a list of what the page draws reads the page again: the Timeline draws more cards as it scrolls.
		if (id === "attention" || id === "page") attention.reread()
		setOpen(open === id ? null : id)
	}
	const run = (tool: AdminTool) => {
		setOpen(null)
		tool.run()
	}

	// A list closes on a press anywhere else and on Escape.
	useEffect(() => {
		if (!open) return
		const onDown = (event: PointerEvent) => {
			if (!barRef.current?.contains(event.target as Node)) setOpened(null)
		}
		// Capture, and it stops there: this Escape is the list's, not the editor's.
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return
			event.stopPropagation()
			setOpened(null)
		}
		document.addEventListener("pointerdown", onDown, true)
		document.addEventListener("keydown", onKey, true)
		return () => {
			document.removeEventListener("pointerdown", onDown, true)
			document.removeEventListener("keydown", onKey, true)
		}
	}, [open])

	const picking = picks.ids.length > 0
	// What the page draws, by kind: only tables this account may open, named as the admin names them.
	const kinds = onPanel ? [] : pageKinds().flatMap((kind) => {
		const resource = schema.data?.resources.find((entry) => entry.name === kind.resource)
		return resource ? [{ ...kind, label: capitalize(resource.label) }] : []
	})
	const onPage = kinds.reduce((sum, kind) => sum + kind.count, 0)

	return (
		<div ref={barRef} data-admin-chrome="" role="toolbar" aria-label="Admin" className="admin-bar">
			<span className="admin-bar__mode">
				<MousePointerClick aria-hidden="true" />
				<span>
					<small>Admin view</small>
					{page}
				</span>
			</span>
			{import.meta.env.DEV && isRemoteBackend && <span className={adminChip("bad")}>Live site</span>}
			{code.needed && !onPanel && (
				<button type="button" className={`${ADMIN_ACCENT} ${ADMIN_SMALL}`} onClick={() => void waitForAdminCode()}>
					<KeyRound aria-hidden="true" />
					Enter code
				</button>
			)}

			{picking ? (
				// Edit many: the picked tiles' controls take the bar's middle.
				<>
					<BulkBar inBar resource={picks.resource} ids={picks.ids} onDone={clearPicks} />
					<button type="button" className={`${ADMIN_QUIET} ${ADMIN_SMALL}`} onClick={clearPicks}>Clear</button>
				</>
			) : (
				<>
					{adds.length > 0 && (
						<Slot id="add" open={open} toggle={toggle} icon={Plus} label="Add" title={`Add to ${page}`}>
							{adds.map((tool) => {
								const Icon = RESOURCE_ICONS[tool.adds ?? ""] ?? Plus
								return (
									<button key={tool.id} type="button" aria-label={tool.label} className="admin-bar__row" onClick={() => run(tool)}>
										<Icon aria-hidden="true" />
										{withoutAdd(tool.label)}
									</button>
								)
							})}
						</Slot>
					)}
					{others.length > 0 && (
						<Slot id="tools" open={open} toggle={toggle} icon={Wrench} label="Tools" title={`Tools for ${page}`}>
							{others.map((tool) => {
								const Icon = tool.icon ?? Wrench
								return (
									<button key={tool.id} type="button" className="admin-bar__row" aria-pressed={tool.on} onClick={() => run(tool)}>
										<Icon aria-hidden="true" />
										{tool.label}
										{tool.on && <Check aria-hidden="true" className="ml-auto" />}
									</button>
								)
							})}
						</Slot>
					)}
					{kinds.length > 0 && (
						<Slot
							id="page" open={open} toggle={toggle} icon={List} label="On this page" title="On this page" short="Page" wide
							badge={<span className={adminCount()}>{onPage}</span>}
						>
							{kinds.map((kind) => {
								const Icon = resourceIcon(kind.resource)
								return (
									<button
										key={kind.resource}
										type="button"
										className="admin-bar__row"
										title="Open the first one"
										onClick={() => {
											setOpen(null)
											selectRecordOnPage(kind.resource, kind.first)
										}}
									>
										<Icon aria-hidden="true" />
										<span className="mr-auto">{kind.label}</span>
										<span className={adminCount()}>{kind.count}</span>
									</button>
								)
							})}
						</Slot>
					)}
					{!onPanel && attention.total > 0 && (
						<Slot
							id="attention" open={open} toggle={toggle} icon={TriangleAlert} label="Needs attention" title="Needs attention on this page" short="Check"
							badge={<span className={adminCount("warn")}>{attention.total}</span>}
						>
							<OnThisPage groups={attention.groups} onPick={() => setOpen(null)} />
						</Slot>
					)}
					<span className="admin-bar__sep" />
					<Slot
						id="changes" open={open} toggle={toggle} icon={Layers} label="Changes" title="Changes waiting" end
						badge={<span className={adminCount(tray.length > 0 ? "accent" : undefined)} aria-label={`${tray.length} changes waiting`}>{tray.length}</span>}
					>
						{tray.length > 0 ? <ChangesTray publishing={publishing} /> : <p className="admin-ink-2 px-2.5 py-2 text-sm">Nothing set aside</p>}
					</Slot>
					{tray.length > 0 && (
						<button
							type="button"
							className={`${ADMIN_ACCENT} ${ADMIN_SMALL} admin-bar__publish`}
							disabled={publishing.busy}
							// A send that wrote nothing opens the list: the reason is there, on the edit it is about.
							onClick={() => void publishing.publishAll().then((published) => !published && setOpen("changes"))}
						>
							<Send aria-hidden="true" />
							{publishing.busy ? "Publishing" : "Publish"}
						</button>
					)}
				</>
			)}

			<span className="admin-bar__sep" />
			{!onPanel && (
				<button
					type="button"
					className="admin-bar__item admin-bar__figures"
					aria-pressed={figures}
					title="Figures on the page"
					onClick={() => setAdminFigures(!figures)}
				>
					<ChartNoAxesColumn aria-hidden="true" />
					<span className="admin-bar__word">Figures</span>
				</button>
			)}
			{!onPanel && (
				// X-ray (notes/data-lab-plan.md, PR 7): on, a click opens what the record is made of.
				<button
					type="button"
					className="admin-bar__item admin-bar__figures"
					aria-pressed={xray}
					title="X-ray: a click opens what it is made of"
					onClick={() => setAdminXray(!xray)}
				>
					<ScanSearch aria-hidden="true" />
					<span className="admin-bar__word">X-ray</span>
				</button>
			)}
			<button type="button" className="admin-bar__item admin-bar__wide" onClick={openCommandBar}>
				<Search aria-hidden="true" />
				<span>Find</span>
				<kbd className={ADMIN_KBD}>Ctrl</kbd>
				<kbd className={ADMIN_KBD}>K</kbd>
			</button>
			{!onPanel && (
				<Link to={ADMIN_PANEL_PATH} className="admin-bar__item" title="Admin panel">
					<LayoutDashboard aria-hidden="true" />
					<span className="admin-bar__label">Panel</span>
				</Link>
			)}
			<button
				type="button"
				aria-label="Turn off Admin view"
				title="Turn off Admin view"
				className={`${ADMIN_QUIET} ${ADMIN_ICON} admin-bar__close`}
				onClick={() => confirmLeaveEditor() && setAdminView(false)}
			>
				<X aria-hidden="true" />
			</button>
		</div>
	)
}
