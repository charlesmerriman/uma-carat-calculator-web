/**
 * The Calculator screen's pages (owner, 2026-11-24): the calculator itself,
 * Selectors and the Pull Plan Library, switched by the bar at the top of the
 * screen (CalculatorTabs.tsx). Plain data, so the navbar can ask "is this the
 * Calculator screen?" without importing a component.
 *
 * Every reader gets every tab. The Pull Plan Library was early access until
 * the opening release (2026-11-30, notes/pull-plan-database-plan.md PR 5).
 */

import { planPostIdOf } from "../../utils/galleryPost"

export interface CalculatorTab {
	/** The route, which is also how the bar knows which page is open. */
	to: "/app" | "/app/selectors" | "/app/plans"
	label: string
	/** What a phone shows when the full label won't fit; the full one stays its name. */
	short?: string
}

export const CALCULATOR_TABS: readonly CalculatorTab[] = [
	{ to: "/app", label: "Calculator" },
	{ to: "/app/selectors", label: "Selectors" },
	{ to: "/app/plans", label: "Pull Plan Library", short: "Library" },
]

/**
 * Whether `pathname` belongs to the Calculator place, which is what lights it in
 * the navbar: the screen's pages, and a Library plan's own page, which wears no
 * screen header (it has a way back to the Library instead, as an
 * Encyclopedia page has its breadcrumb).
 */
export function isCalculatorPlace(pathname: string): boolean {
	return isCalculatorScreen(pathname) || planPostIdOf(pathname) !== null
}

/**
 * Whether `pathname` is one of the screen's pages, the ones with its header. The bare `/app/` counts
 * (AppShell treats it as the calculator too).
 */
export function isCalculatorScreen(pathname: string): boolean {
	const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname
	return CALCULATOR_TABS.some((tab) => tab.to === path)
}
