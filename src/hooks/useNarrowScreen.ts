import { useSyncExternalStore } from "react"

/**
 * A question about the screen's width, read through useSyncExternalStore with a
 * server snapshot of `false`, never at render, so a prerendered page paints the
 * wide layout first and a phone switches right after hydration (the pattern of
 * useCoarsePointer).
 */
function screenQuery(text: string) {
	const subscribe = (onChange: () => void): (() => void) => {
		if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {}
		const query = window.matchMedia(text)
		query.addEventListener?.("change", onChange)
		return () => query.removeEventListener?.("change", onChange)
	}
	const getSnapshot = (): boolean => typeof window.matchMedia === "function" && window.matchMedia(text).matches
	return { subscribe, getSnapshot }
}

const getServerSnapshot = () => false
const narrow = screenQuery("(max-width: 39.99rem)")
const belowTablet = screenQuery("(max-width: 47.99rem)")
const belowDesktopNav = screenQuery("(max-width: 63.99rem)")

/** True below Tailwind's `sm` (40rem): a phone held upright. */
export function useNarrowScreen(): boolean {
	return useSyncExternalStore(narrow.subscribe, narrow.getSnapshot, getServerSnapshot)
}

/** True below Tailwind's `md` (48rem): any phone. */
export function useBelowTablet(): boolean {
	return useSyncExternalStore(belowTablet.subscribe, belowTablet.getSnapshot, getServerSnapshot)
}

/** True below `desktop-nav` (64rem): where the navbar is the phone's. */
export function useBelowDesktopNav(): boolean {
	return useSyncExternalStore(belowDesktopNav.subscribe, belowDesktopNav.getSnapshot, getServerSnapshot)
}
