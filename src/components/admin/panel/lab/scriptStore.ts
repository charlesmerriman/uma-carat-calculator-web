/**
 * The Lab's scripts, kept on the device for the account (notes/data-lab-plan.md,
 * PR 10), like the changes tray: the one being written, and the ones saved by
 * name before the team's list existed. Nothing here runs one.
 *
 * Since PR 13 Save keeps a script on the server (services/labScripts.ts), so
 * nothing is ADDED to `saved` any more: it is what an earlier release left on
 * this device, offered once to move across (`offered`) and listed until then.
 */

export interface SavedScript {
	name: string
	source: string
}

export interface ScriptShelf {
	/** The script in the editor, kept as it is typed. */
	draft: string
	saved: SavedScript[]
	/** True once the editor answered the offer to move `saved` to the team's list. */
	offered?: boolean
}

const KEY_PREFIX = "uma-planner-lab-scripts:"

export function loadShelf(handle: string | null): ScriptShelf {
	try {
		const raw = handle ? localStorage.getItem(`${KEY_PREFIX}${handle}`) : null
		const held = raw ? (JSON.parse(raw) as Partial<ScriptShelf>) : {}
		return {
			draft: typeof held.draft === "string" ? held.draft : "",
			saved: Array.isArray(held.saved)
				? held.saved.filter((item): item is SavedScript => typeof item?.name === "string" && typeof item?.source === "string")
				: [],
			offered: held.offered === true,
		}
	} catch {
		return { draft: "", saved: [] }
	}
}

export function storeShelf(handle: string | null, shelf: ScriptShelf): void {
	if (!handle) return
	try {
		localStorage.setItem(`${KEY_PREFIX}${handle}`, JSON.stringify(shelf))
	} catch {
		// Kept for this page only.
	}
}

export function withoutSaved(shelf: ScriptShelf, name: string): ScriptShelf {
	return { ...shelf, saved: shelf.saved.filter((item) => item.name !== name) }
}
