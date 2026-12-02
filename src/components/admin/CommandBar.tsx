/**
 * The command bar (notes/admin-mode-plan.md, PR 12, extra e): Ctrl+K (Cmd+K
 * on a Mac) anywhere while Admin mode is on. Type a name: the page's own admin
 * tools that match, then records from every table this account may open, each
 * found by its own Django admin search (GET /site-admin/search). Up and Down
 * move, Enter opens: a record in the editor card with Admin view on, or on
 * its panel page with it off; a tool runs.
 *
 * CTRL+K IS ALSO THE SITE SEARCH'S (hooks/useSiteSearch.ts). With Admin mode
 * on, the command bar takes the key, caught in the capture phase before the
 * site search hears it; the site search keeps its navbar button. With the
 * mode off nothing here is mounted, and Ctrl+K is the site search's again.
 */

import { OPEN_COMMAND_BAR } from "./adminCommand"
import { useEffect, useId, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { Search } from "lucide-react"
import { useAdminView } from "../../services/adminModeStore"
import { searchRecords, siteAdminKeys } from "../../services/siteAdminQueries"
import { openAdminEditor } from "./adminSelection"
import { useRegisteredAdminTools } from "./adminTools"
import { ADMIN_INPUT } from "./form/adminStyles"

const SETTLE_MS = 250
const MIN_LENGTH = 2

interface Item {
	key: string
	label: string
	hint: string
	run: () => void
}

const CommandDialog = ({ onClose }: { onClose: () => void }) => {
	const ref = useRef<HTMLDialogElement>(null)
	const listId = useId()
	const navigate = useNavigate()
	const view = useAdminView()
	const tools = useRegisteredAdminTools()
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

	const typed = query.trim().toLowerCase()
	const items: Item[] = [
		// A tool opens the editor card, which shows only in Admin view.
		...(view && typed ? tools.filter((tool) => tool.label.toLowerCase().includes(typed)) : []).map((tool) => ({
			key: `tool-${tool.id}`, label: tool.label, hint: "Tool", run: tool.run,
		})),
		...(settled === query.trim() ? (found.data?.groups ?? []) : []).flatMap((group) =>
			group.results.map((result) => ({
				key: `${group.resource}-${result.id}`,
				label: result.label,
				hint: group.label,
				run: () => {
					if (view) openAdminEditor(group.resource, String(result.id))
					else if (group.section) navigate(`/app/admin/${group.section}/${group.resource}/${result.id}`)
				},
			})),
		),
	]
	const at = Math.min(active, Math.max(items.length - 1, 0))
	const choose = (item: Item | undefined) => {
		if (!item) return
		onClose()
		item.run()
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
			className="mx-auto mt-[12vh] w-[min(36rem,calc(100vw-2rem))] rounded-xl border border-admin bg-(--admin-card) p-0 text-(--admin-ink) backdrop:bg-black/50"
		>
			<div className="relative border-b border-(--admin-line) p-2">
				<Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-(--admin-ink-3)" aria-hidden="true" />
				<input
					autoFocus
					role="combobox"
					aria-expanded={items.length > 0}
					aria-controls={listId}
					aria-activedescendant={items[at] ? `${listId}-${items[at].key}` : undefined}
					aria-label="Find a record or a tool"
					placeholder="Find a record or a tool"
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
							choose(items[at])
						}
					}}
					className={`${ADMIN_INPUT} admin-field--icon`}
				/>
			</div>
			<ul id={listId} role="listbox" aria-label="Results" className="max-h-[50vh] overflow-y-auto p-1">
				{items.map((item, index) => (
					<li
						key={item.key}
						id={`${listId}-${item.key}`}
						role="option"
						aria-selected={index === at}
						onMouseEnter={() => setActive(index)}
						onClick={() => choose(item)}
						className={`flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-sm ${index === at ? "bg-(--admin-tint) text-(--admin-ink)" : "text-(--admin-ink-2)"}`}
					>
						<span className="min-w-0 flex-1 truncate">{item.label}</span>
						<span className="shrink-0 text-xs text-(--admin-ink-3)">{item.hint}</span>
					</li>
				))}
				{items.length === 0 && settled.length >= MIN_LENGTH && settled === query.trim() && !found.isFetching && (
					<li className="px-2.5 py-1.5 text-sm text-(--admin-ink-3)">Nothing found</li>
				)}
			</ul>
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
