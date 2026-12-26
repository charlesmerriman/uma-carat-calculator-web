/**
 * The admin bar's tools for the page you are on (notes/admin-mode-plan.md,
 * Design 1: "a thing that makes or changes several records at once is a window
 * tool on the page it shows up on"). A page registers its tools while it is
 * mounted, with `useAdminTools`, and the bar lists them: one that names the table it adds to (`adds`) under Add, the rest under Tools. Nothing is
 * registered while Admin view is off: the hook is a no-op then, so a player's
 * page does no admin work at all.
 */

import { useEffect, useSyncExternalStore } from "react"
import type { LucideIcon } from "lucide-react"
import { useAdminView } from "../../services/adminModeStore"

export interface AdminTool {
	id: string
	label: string
	icon?: LucideIcon
	run: () => void
	/** The resource the tool adds: the bar lists it under Add, and hides it unless this account may add one. */
	adds?: string
	/**
	 * A switch, not an action: whether it is on now. The bar's row and the
	 * command bar's then say which way it is, and `run` flips it.
	 */
	on?: boolean
}

const byOwner = new Map<string, readonly AdminTool[]>()
let list: readonly AdminTool[] = []
const listeners = new Set<() => void>()

function publish(): void {
	// Switches after the actions. A page and the admin chunk mount in either
	// order, and the command bar's first tool is the one Enter runs.
	list = [...byOwner.values()].flat().sort((a, b) => Number(a.on !== undefined) - Number(b.on !== undefined))
	listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

const now = () => list
const empty: readonly AdminTool[] = []
const none = () => empty

/** The tools every mounted page has registered, in mount order, switches last. */
export function useRegisteredAdminTools(): readonly AdminTool[] {
	return useSyncExternalStore(subscribe, now, none)
}

/**
 * Registers `tools` under `owner` while the calling page is mounted and Admin
 * view is on. Pass a stable array (useMemo), or the window redraws each render.
 */
export function useAdminTools(owner: string, tools: readonly AdminTool[]): void {
	const view = useAdminView()
	useEffect(() => {
		if (!view) return
		byOwner.set(owner, tools)
		publish()
		return () => {
			byOwner.delete(owner)
			publish()
		}
	}, [view, owner, tools])
}
