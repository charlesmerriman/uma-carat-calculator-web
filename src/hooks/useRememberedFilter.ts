/**
 * A list filter that the tab remembers (team board "Encyclopedia Filter
 * Memory", 2026-11-13: browsing Global SSR Wit cards, the filter reset on
 * every page change).
 *
 * WHY sessionStorage, not the address bar: a player leaves a list by a tile,
 * then comes back by the Back button, the Encyclopedia's tabs or a page's
 * breadcrumb. Only the Back button would restore filters kept in the URL.
 * sessionStorage is the tab's: every way back finds the same filters, and a
 * new tab (or a visit tomorrow) starts clean, which is what a filter should do.
 * The address holds a COPY since 2026-12-22, so a list can be linked to
 * (hooks/useListAddress.ts); this is still where a filter lives.
 *
 * WHY an external store (useSyncExternalStore), as services/rankingsPinStore.ts
 * does: /app is prerendered and a render that reads storage throws in Node
 * (frontend-ui.md). The server snapshot is "nothing remembered", so the first
 * render uses the default and the remembered value lands right after.
 *
 * A stored value that is no longer one of `allowed` (a chip renamed or
 * removed since it was saved) reads as the default, never as a filter that
 * matches nothing.
 */

import { useCallback, useMemo, useSyncExternalStore } from "react"

const PREFIX = "enc-filter:"

// Every hook instance listens here; a write tells them all, so two lists on one
// screen (none today) would still agree.
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

// Storage can throw (a private window, blocked site data), so both sides are
// wrapped: a failure only means the filter isn't remembered.
function read(key: string): string | null {
	try {
		return sessionStorage.getItem(PREFIX + key)
	} catch {
		return null
	}
}

function write(key: string, value: string, fallback: string): void {
	try {
		// The default isn't stored, so "All" leaves nothing behind.
		if (value === fallback) sessionStorage.removeItem(PREFIX + key)
		else sessionStorage.setItem(PREFIX + key, value)
	} catch {
		// Not remembered this time; the filter still works.
	}
	listeners.forEach((listener) => listener())
}

const serverSnapshot = () => null

/** What `key` holds right now, or null for its default. For an effect or a handler, never a render. */
export function readRememberedFilter(key: string): string | null {
	return read(key)
}

/** Several filters set in one go, "" putting one back to its default: a link's whole list (useListAddress). */
export function setRememberedFilters(values: Record<string, string>): void {
	try {
		for (const [key, value] of Object.entries(values)) {
			if (value) sessionStorage.setItem(PREFIX + key, value)
			else sessionStorage.removeItem(PREFIX + key)
		}
	} catch {
		// Not remembered this time, as in write().
	}
	listeners.forEach((listener) => listener())
}

/** One string that changes whenever any of `keys` does, for an effect to depend on. */
export function useRememberedSnapshot(keys: readonly string[]): string {
	return useSyncExternalStore(subscribe, () => keys.map((key) => read(key) ?? "").join("\n"), () => "")
}

/** Tests only (test/setup.ts, after each): forget every remembered filter, so one test's chips don't leak into the next. */
export function forgetRememberedFilters(): void {
	try {
		for (const key of Object.keys(sessionStorage)) if (key.startsWith(PREFIX)) sessionStorage.removeItem(key)
	} catch {
		// No storage in this environment (a Node test): nothing to forget.
	}
}

/**
 * `[value, setValue]` like useState, remembered for the tab under `key`
 * ("cards:type"). `allowed` lists the values a chip filter may hold; leave it
 * out for free text (the search box).
 */
export function useRememberedFilter<T extends string>(
	key: string,
	fallback: T,
	allowed?: readonly T[]
): [T, (value: T) => void] {
	const stored = useSyncExternalStore(subscribe, () => read(key), serverSnapshot)
	const value = stored !== null && (!allowed || allowed.includes(stored as T)) ? (stored as T) : fallback
	const setValue = useCallback((next: T) => write(key, next, fallback), [key, fallback])
	return [value, setValue]
}

/**
 * A filter that holds several picks at once (team board "Allow
 * Encyclopedia Filtering to select multiple items", 2026-11-17: Speed and Wit
 * skills together, Turf A and Dirt C). `[picks, setPicks]`; no picks means
 * "All". Kept as one comma-separated string under `key`, so the empty default
 * leaves nothing behind and Reset clears it like any other filter. A pick no
 * longer in `allowed` is dropped, so a value saved by an older version (a
 * single chip, or "all") reads as the default or as that one pick.
 */
export function useRememberedPicks<T extends string>(key: string, allowed: readonly T[]): [T[], (picks: T[]) => void] {
	const [stored, setStored] = useRememberedFilter<string>(key, "")
	// The array is rebuilt only when the stored text changes, so a memo that depends on it holds.
	const picks = useMemo(
		() => (stored ? stored.split(",").filter((pick): pick is T => allowed.includes(pick as T)) : []),
		// `allowed` is a fresh array on most renders; its contents never change, so the stored text decides.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[stored]
	)
	const setPicks = useCallback((next: T[]) => setStored([...new Set(next)].join(",")), [setStored])
	return [picks, setPicks]
}

/**
 * True while any filter in `scope` ("cards", "umas", "skills") holds a
 * non-default value: write() never stores a default, so "something stored
 * under the scope" is exactly "something to reset". The board's "Filter
 * Reset Button" (2026-11-14) shows only then.
 */
export function useHasRememberedFilters(scope: string): boolean {
	return useSyncExternalStore(subscribe, () => hasStored(scope), () => false)
}

function hasStored(scope: string): boolean {
	try {
		return Object.keys(sessionStorage).some((key) => key.startsWith(`${PREFIX}${scope}:`))
	} catch {
		return false
	}
}

/** Put every filter, sort and the search box in `scope` back to its default. */
export function resetRememberedFilters(scope: string): void {
	try {
		for (const key of Object.keys(sessionStorage)) if (key.startsWith(`${PREFIX}${scope}:`)) sessionStorage.removeItem(key)
	} catch {
		// No storage: nothing was remembered, so nothing to reset.
	}
	listeners.forEach((listener) => listener())
}
