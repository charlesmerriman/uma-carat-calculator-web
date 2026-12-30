import { useSyncExternalStore } from "react"
import type { ShelfColumns } from "../utils/paidShelf"

/**
 * How many paid banner pictures stand side by side: 4 from Tailwind's `md`, 2 below.
 *
 * In code and not only in CSS, because a pressed picture's panel opens under its
 * ROW, so the rows have to exist. Read like useNarrowScreen, the other breakpoint
 * a layout asks for: a store with a server snapshot, never `window` at render.
 */
const QUERY = "(max-width: 47.99rem)"

function subscribe(onChange: () => void): () => void {
	if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {}
	const query = window.matchMedia(QUERY)
	query.addEventListener?.("change", onChange)
	return () => query.removeEventListener?.("change", onChange)
}

const getSnapshot = (): ShelfColumns => (typeof window.matchMedia === "function" && window.matchMedia(QUERY).matches ? 2 : 4)
const getServerSnapshot = (): ShelfColumns => 4

export const useShelfColumns = (): ShelfColumns => useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
