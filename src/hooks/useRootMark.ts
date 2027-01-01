import { useLayoutEffect } from "react"

/**
 * An attribute on <html> for as long as something is on the page, for the scroll
 * padding, which only counts on the root. Never `html:has(…)` in its place: with
 * one such rule the browser styles the WHOLE page again each time anything,
 * anywhere, is added or taken away (28 ms on a planner of 30 banners, in the
 * very frame that answers a press).
 */
const counts = new Map<string, number>()
export function useRootMark(name: `data-${string}`, isOn: boolean): void {
	useLayoutEffect(() => {
		if (!isOn) return
		// Counted: on the way from one page to the next, both can be there.
		const add = (by: number) => {
			const count = (counts.get(name) ?? 0) + by
			counts.set(name, count)
			document.documentElement.toggleAttribute(name, count > 0)
		}
		add(1)
		return () => add(-1)
	}, [name, isOn])
}
