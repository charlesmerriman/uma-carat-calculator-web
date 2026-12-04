/**
 * Marks an element as an editable record in Admin view, in one line:
 *
 *     <article {...useAdminTarget("bannertimeline", banner.id)}>
 *
 * With Admin view off (always, for a player, a build-time render and the
 * first hydrating render) it returns nothing, so the markup is unchanged byte
 * for byte and no layout check can tell the difference. With it on, it
 * returns `data-admin="bannertimeline:123"` and `tabIndex`, so the target can
 * be reached with Tab; the admin layer (components/admin/AdminLayer.tsx)
 * opens its editor on a click or on Enter. The innermost target under a
 * click wins: a featured card inside a banner opens the card.
 *
 * `resource` is the backend's resource name: the model name, lower case
 * (site_admin/registry.py), the same word as the API's /site-admin/<resource>.
 *
 * `{ off: true }` for a tile that is a choice being made rather than a record
 * being shown (a picker's tiles): it stays what it is in Admin view.
 * notes/admin-mode-plan.md, Design 7.
 */

import { useAdminXray } from "../components/admin/adminXray"
import { useAdminView } from "../services/adminModeStore"

export interface AdminTargetProps {
	"data-admin"?: string
	tabIndex?: number
}

const NONE: AdminTargetProps = {}

export function useAdminTarget(
	resource: string,
	id: number | string | null | undefined,
	options?: { off?: boolean },
): AdminTargetProps {
	const view = useAdminView()
	if (!view || options?.off || id === null || id === undefined) return NONE
	return { "data-admin": `${resource}:${id}`, tabIndex: 0 }
}

/** Whether a click may open X-ray here: Admin view and the bar's X-ray switch, both on. */
export function useXrayOn(): boolean {
	const view = useAdminView()
	const xray = useAdminXray()
	return view && xray
}

/**
 * Marks a FIGURE, not a record: something X-ray can open and the editor
 * cannot (the monthly income tiles' breakdown, `trace:monthly`). So it exists
 * only while Admin view AND the bar's X-ray switch are on
 * (components/admin/adminXray.ts); otherwise nothing, like useAdminTarget.
 */
export function useXrayTarget(resource: string, id: string): AdminTargetProps {
	if (!useXrayOn()) return NONE
	return { "data-admin": `${resource}:${id}`, tabIndex: 0 }
}

export interface AdminLockedProps {
	"data-admin-locked"?: string
	title?: string
}

const NOT_LOCKED: AdminLockedProps = {}
const LOCKED: AdminLockedProps = { "data-admin-locked": "", title: "From the game files" }

/**
 * Marks a block the game files own (an uma's aptitudes and stats, a card's
 * effects, a skill's condition): in Admin view it is outlined in grey and
 * says "From the game files", and opens nothing, because the import writes
 * it on every deploy. Nothing at all while Admin view is off.
 */
export function useAdminLocked(): AdminLockedProps {
	return useAdminView() ? LOCKED : NOT_LOCKED
}

/** Reads a `data-admin` value back: { resource, id }, or null for anything else. */
export function parseAdminTarget(value: string | null | undefined): { resource: string; id: string } | null {
	if (!value) return null
	const split = value.lastIndexOf(":")
	if (split <= 0 || split === value.length - 1) return null
	return { resource: value.slice(0, split), id: value.slice(split + 1) }
}
