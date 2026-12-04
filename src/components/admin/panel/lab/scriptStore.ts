/**
 * The Lab's scripts, kept on the device for the account (notes/data-lab-plan.md,
 * PR 10), like the changes tray: the one being written, and the ones saved by
 * name. A script is the editor's own text and is sent nowhere; nothing here
 * runs one, and none runs by itself.
 */

export interface SavedScript {
	name: string
	source: string
}

export interface ScriptShelf {
	/** The script in the editor, kept as it is typed. */
	draft: string
	saved: SavedScript[]
}

const KEY_PREFIX = "uma-planner-lab-scripts:"
const MOST_SAVED = 50

export function loadShelf(handle: string | null): ScriptShelf {
	try {
		const raw = handle ? localStorage.getItem(`${KEY_PREFIX}${handle}`) : null
		const held = raw ? (JSON.parse(raw) as Partial<ScriptShelf>) : {}
		return {
			draft: typeof held.draft === "string" ? held.draft : "",
			saved: Array.isArray(held.saved)
				? held.saved.filter((item): item is SavedScript => typeof item?.name === "string" && typeof item?.source === "string")
				: [],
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

/** The shelf with this script saved under its name, in place of any earlier one of that name. */
export function withSaved(shelf: ScriptShelf, name: string, source: string): ScriptShelf {
	const saved = [{ name, source }, ...shelf.saved.filter((item) => item.name !== name)].slice(0, MOST_SAVED)
	return { ...shelf, saved }
}

export function withoutSaved(shelf: ScriptShelf, name: string): ScriptShelf {
	return { ...shelf, saved: shelf.saved.filter((item) => item.name !== name) }
}
