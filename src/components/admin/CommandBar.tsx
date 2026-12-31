/**
 * The command bar (notes/admin-mode-plan.md, PR 12, extra e; its look and its
 * opening list: notes/admin-overhaul-plan.md, PR 7): Ctrl+K (Cmd+K on a Mac)
 * anywhere while Admin mode is on, or the admin bar's Find.
 *
 * BEFORE A LETTER IS TYPED it lists what is nearest to hand: this page's own
 * tools, the records this account changed lately (the change trail's own
 * rows, so they outlast a reload), and the Admin panel's pages.
 *
 * TYPED, it lists the page's tools and the panel's pages that match, then
 * records from every table this account may open, each found by its own
 * Django admin search (GET /site-admin/search), under a heading per table.
 *
 * Up and Down move, Enter opens: a record in the editor window with Admin
 * view on, or on its panel page with it off; a tool runs; a page opens.
 * Ctrl+Enter opens a record on its panel page whichever way the view is.
 *
 * CTRL+K IS ALSO THE SITE SEARCH'S (hooks/useSiteSearch.ts). With Admin mode
 * on, the command bar takes the key, caught in the capture phase before the
 * site search hears it; the site search keeps its navbar button. With the
 * mode off nothing here is mounted, and Ctrl+K is the site search's again.
 */

import { useEffect, useId, useRef, useState } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { Plus, Search, Wrench, type LucideIcon } from "lucide-react"
import { useAccount } from "../../services/AuthContext"
import { useAdminView } from "../../services/adminModeStore"
import { searchRecords, siteAdminKeys, useChanges, useSiteAdminSchema } from "../../services/siteAdminQueries"
import { OPEN_COMMAND_BAR } from "./adminCommand"
import { RESOURCE_ICONS, resourceIcon } from "./adminIcons"
import { adminPlaceName } from "./adminPlace"
import { adminPages, adminSections } from "./adminRoutes"
import { openAdminEditor } from "./adminSelection"
import { useRegisteredAdminTools } from "./adminTools"
import { ADMIN_KBD, capitalize } from "./form/adminStyles"
import { PAGE_TABS, pagePaths, recordPanelPath } from "./panelPages"

const SETTLE_MS = 250
const MIN_LENGTH = 2
/** How many of this account's latest records the opening list shows. */
const LATELY = 5
/** How many of the page's tools the opening list shows: the Timeline has eleven, and they would push the rest off the screen. A typed word finds them all. */
const TOOLS_SHOWN = 4
/** A table whose rows are drawn framed everywhere else (FramedUma, FramedCard): its row shows the table's icon, never a bare thumbnail. */
const FRAMED = new Set(["uma", "supportcard"])

interface Item {
	key: string
	label: string
	/** What it is, at the row's end: the table's name, the place, "Admin panel". */
	hint: string
	icon: LucideIcon
	image?: string | null
	run: () => void
	/** Ctrl+Enter: the record's own page in the panel. */
	panel?: () => void
}

interface Group {
	title: string
	items: Item[]
}

/** `text` with the typed letters marked where they first appear. */
const Marked = ({ text, find }: { text: string; find: string }) => {
	const at = find ? text.toLowerCase().indexOf(find) : -1
	if (at < 0) return <>{text}</>
	return (
		<>
			{text.slice(0, at)}
			<mark>{text.slice(at, at + find.length)}</mark>
			{text.slice(at + find.length)}
		</>
	)
}

const CommandDialog = ({ onClose }: { onClose: () => void }) => {
	const ref = useRef<HTMLDialogElement>(null)
	const listId = useId()
	const navigate = useNavigate()
	const { pathname } = useLocation()
	const { account } = useAccount()
	const view = useAdminView()
	const tools = useRegisteredAdminTools()
	const schema = useSiteAdminSchema()
	const [query, setQuery] = useState("")
	const [settled, setSettled] = useState("")
	const [active, setActive] = useState(0)
	useEffect(() => {
		const dialog = ref.current
		if (dialog && !dialog.open && typeof dialog.showModal === "function") dialog.showModal()
		return () => dialog?.close()
	}, [])
	useEffect(() => {
		const timer = window.setTimeout(() => setSettled(query.trim()), SETTLE_MS)
		return () => window.clearTimeout(timer)
	}, [query])
	const found = useQuery({
		queryKey: siteAdminKeys.search(settled),
		queryFn: ({ signal }) => searchRecords(settled, signal),
		enabled: settled.length >= MIN_LENGTH,
		staleTime: 30 * 1000,
	})
	// This account's latest changes. `by` narrows the trail on the overhaul's
	// API; an older one ignores it, and `is_you` below does the narrowing.
	const mine = useChanges(account?.username ? `by=${encodeURIComponent(account.username)}` : "")

	const typed = query.trim()
	const find = typed.toLowerCase()
	const matches = (label: string) => !find || label.toLowerCase().includes(find)
	const resources = schema.data?.resources ?? []
	const resourceOf = (name: string) => resources.find((resource) => resource.name === name)
	const place = adminPlaceName(pathname)

	// A tool opens the editor window, which shows only in Admin view. An add
	// shows only if this account may add to that table, as in the bar.
	const toolItems: Item[] = (view ? tools : [])
		.filter((tool) => matches(tool.label) && (!tool.adds || resourceOf(tool.adds)?.can.add))
		.map((tool) => ({
			key: `tool-${tool.id}`,
			label: tool.label,
			hint: tool.on === undefined ? place : tool.on ? "On" : "Off",
			icon: tool.adds ? (RESOURCE_ICONS[tool.adds] ?? Plus) : (tool.icon ?? Wrench),
			run: tool.run,
		}))

	const paths = pagePaths(adminSections(account))
	const pageItems: Item[] = adminPages(account)
		.filter((page) => matches(PAGE_TABS[page].label))
		.map((page) => ({
			key: `page-${page}`,
			label: PAGE_TABS[page].label,
			hint: "Admin Panel",
			icon: PAGE_TABS[page].icon,
			run: () => navigate(paths[page]),
		}))

	/** A record's row: Enter opens it here (the view on) or in the panel; Ctrl+Enter always the panel. */
	const recordItem = (resource: string, id: string | number, label: string, section: string | null, image?: string | null): Item => {
		const panel = section ? () => navigate(recordPanelPath(section, resource, id)) : undefined
		return {
			key: `${resource}-${id}`,
			label,
			hint: capitalize(resourceOf(resource)?.label ?? resource),
			icon: resourceIcon(resource),
			image: FRAMED.has(resource) ? null : image,
			run: () => {
				if (view) openAdminEditor(resource, String(id))
				else panel?.()
			},
			panel,
		}
	}

	const groups: Group[] = []
	if (toolItems.length > 0) groups.push({ title: "On This Page", items: typed ? toolItems : toolItems.slice(0, TOOLS_SHOWN) })
	if (!typed) {
		// One row a record, its latest change first; a deleted record has nothing to open.
		const seen = new Set<string>()
		const lately: Item[] = []
		for (const change of mine.data?.results ?? []) {
			if (!change.is_you || !change.resource) continue
			const key = `${change.resource}:${change.object_id}`
			if (seen.has(key) || !resourceOf(change.resource)) continue
			// Seen before the delete is skipped: the record's older rows must not list what is gone.
			seen.add(key)
			if (change.action === "delete") continue
			lately.push(recordItem(change.resource, change.object_id, change.label, resourceOf(change.resource)?.section ?? null))
			if (lately.length === LATELY) break
		}
		if (lately.length > 0) groups.push({ title: "You Changed Lately", items: lately })
	}
	if (pageItems.length > 0) groups.push({ title: "Go To", items: pageItems })
	const searched = typed.length >= MIN_LENGTH && settled === typed
	if (searched) {
		for (const group of found.data?.groups ?? []) {
			groups.push({
				title: group.label,
				items: group.results.map((result) => recordItem(group.resource, result.id, result.label, group.section, result.image)),
			})
		}
	}

	const items = groups.flatMap((group) => group.items)
	const at = Math.min(active, Math.max(items.length - 1, 0))
	const activeId = items[at] ? `${listId}-${items[at].key}` : undefined
	// The lit row stays in view as the keys move it.
	useEffect(() => {
		if (activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: "nearest" })
	}, [activeId])
	const choose = (item: Item | undefined, inPanel = false) => {
		if (!item) return
		onClose()
		if (inPanel && item.panel) item.panel()
		else item.run()
	}

	return (
		<dialog
			ref={ref}
			data-admin-chrome=""
			aria-label="Command bar"
			onCancel={(event) => {
				event.preventDefault()
				onClose()
			}}
			className="admin-command"
		>
			<div className="admin-command__head">
				<Search aria-hidden="true" />
				<input
					autoFocus
					role="combobox"
					aria-expanded={items.length > 0}
					aria-controls={listId}
					aria-activedescendant={activeId}
					aria-label="Find a record or a tool"
					placeholder="Find a record or a tool"
					autoComplete="off"
					spellCheck={false}
					value={query}
					onChange={(event) => {
						setQuery(event.target.value)
						setActive(0)
					}}
					onKeyDown={(event) => {
						if (event.key === "ArrowDown") {
							event.preventDefault()
							setActive(Math.min(at + 1, items.length - 1))
						} else if (event.key === "ArrowUp") {
							event.preventDefault()
							setActive(Math.max(at - 1, 0))
						} else if (event.key === "Enter") {
							event.preventDefault()
							choose(items[at], event.ctrlKey || event.metaKey)
						}
					}}
				/>
				<kbd className={ADMIN_KBD} aria-hidden="true">Esc</kbd>
			</div>
			<div id={listId} role="listbox" aria-label="Results" className="admin-command__list">
				{groups.map((group) => (
					<div key={group.title} role="group" aria-label={group.title}>
						<div className="admin-heading" aria-hidden="true">{group.title}</div>
						{group.items.map((item) => {
							const Icon = item.icon
							const lit = item === items[at]
							return (
								<div
									key={item.key}
									id={`${listId}-${item.key}`}
									role="option"
									aria-selected={lit}
									onMouseEnter={() => setActive(items.indexOf(item))}
									onClick={(event) => choose(item, event.ctrlKey || event.metaKey)}
									className="admin-command__row"
								>
									<span className="admin-command__icon" aria-hidden="true">
										{item.image ? <img src={item.image} alt="" loading="lazy" /> : <Icon />}
									</span>
									<span className="min-w-0 flex-1 truncate"><Marked text={item.label} find={find} /></span>
									<span className="admin-command__hint">{item.hint}</span>
									{lit && <kbd className={ADMIN_KBD} aria-hidden="true">Enter</kbd>}
								</div>
							)
						})}
					</div>
				))}
				{items.length === 0 && searched && !found.isFetching && (
					<p className="px-3 py-2 text-sm text-(--admin-ink-2)">Nothing found</p>
				)}
			</div>
			<div className="admin-command__foot" aria-hidden="true">
				<span><kbd className={ADMIN_KBD}>↑</kbd><kbd className={ADMIN_KBD}>↓</kbd>Move</span>
				<span><kbd className={ADMIN_KBD}>Enter</kbd>{view ? "Open here" : "Open"}</span>
				{view && <span><kbd className={ADMIN_KBD}>Ctrl</kbd><kbd className={ADMIN_KBD}>Enter</kbd>Open in the panel</span>}
				{searched && !found.isFetching && items.length > 0 && <span className="ml-auto tabular-nums">{items.length} found</span>}
			</div>
		</dialog>
	)
}

export const CommandBar = () => {
	const [open, setOpen] = useState(false)
	useEffect(() => {
		// The admin bar's Find button (adminCommand.ts): the one way in besides Ctrl+K.
		const onOpen = () => setOpen(true)
		document.addEventListener(OPEN_COMMAND_BAR, onOpen)
		return () => document.removeEventListener(OPEN_COMMAND_BAR, onOpen)
	}, [])
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "k") return
			// Before the site search's own Ctrl+K (see the top of this file).
			event.preventDefault()
			event.stopImmediatePropagation()
			setOpen((was) => !was)
		}
		document.addEventListener("keydown", onKeyDown, true)
		return () => document.removeEventListener("keydown", onKeyDown, true)
	}, [])
	return open ? <CommandDialog onClose={() => setOpen(false)} /> : null
}
