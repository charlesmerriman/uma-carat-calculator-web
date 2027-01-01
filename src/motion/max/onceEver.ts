/**
 * What a card has already been shown for, on this device: the same win or the same
 * uma never gets a second one. Kept as a list under one key, so a list of fifty is
 * one thing to read.
 */

/** What a browser refused to keep: shown once for this page's life. */
const shown = new Map<string, Set<string>>()

function seenIn(key: string): Set<string> {
	const here = shown.get(key) ?? []
	try {
		const kept: unknown = JSON.parse(localStorage.getItem(key) ?? "[]")
		return new Set([...here, ...(Array.isArray(kept) ? kept.map(String) : [])])
	} catch {
		return new Set(here)
	}
}

/** Whether it hasn't had its card. Asking uses nothing up. */
export const isNew = (key: string, name: string): boolean => !seenIn(key).has(name)

export function remember(key: string, names: readonly string[]): void {
	const seen = new Set([...seenIn(key), ...names])
	try {
		localStorage.setItem(key, JSON.stringify([...seen]))
	} catch {
		shown.set(key, seen)
	}
}

/** Tests only. */
export const forgetShown = (): void => shown.clear()
