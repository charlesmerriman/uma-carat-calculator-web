import { useSyncExternalStore } from "react"

/**
 * One choice of two, remembered on this device: `fallback` unless storage
 * holds `other`. An external store (useSyncExternalStore) because /app is
 * prerendered and a render that reads localStorage throws in Node
 * (frontend-ui.md). `reset` is for tests: it drops the cached read, so one
 * test's choice never shows in the next.
 */
export function choiceStore<T extends string>(key: string, fallback: T, other: T) {
	const listeners = new Set<() => void>()
	// The read is cached so a render doesn't hit storage; null = not read yet.
	let snapshot: T | null = null

	const read = (): T => {
		try {
			return localStorage.getItem(key) === other ? other : fallback
		} catch {
			// Storage blocked: the default, and a choice lasts this page's life.
			return fallback
		}
	}
	const subscribe = (listener: () => void) => {
		listeners.add(listener)
		return () => listeners.delete(listener)
	}

	const use = (): T => useSyncExternalStore(subscribe, () => (snapshot ??= read()), () => fallback)
	const set = (choice: T) => {
		snapshot = choice
		try {
			localStorage.setItem(key, choice)
		} catch {
			// Storage blocked: the choice lasts this page's life.
		}
		listeners.forEach((listener) => listener())
	}
	const reset = () => {
		snapshot = null
	}
	return { use, set, reset }
}
