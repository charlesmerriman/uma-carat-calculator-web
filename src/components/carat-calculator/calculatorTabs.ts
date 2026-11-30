/**
 * The Calculator screen's pages (owner, 2026-11-24): the calculator itself,
 * Selectors and the Pull Plan Library, switched by the bar at the top of the
 * screen (CalculatorTabs.tsx). Plain data, so the navbar can ask "is this the
 * Calculator screen?" without importing a component.
 *
 * Every reader gets every tab. The Pull Plan Library was early access until
 * the opening release (2026-11-30, notes/pull-plan-database-plan.md PR 5).
 */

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
 * Whether `pathname` is one of the screen's pages. The bare `/app/` counts
 * (AppShell treats it as the calculator too).
 */
export function isCalculatorScreen(pathname: string): boolean {
	const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname
	return CALCULATOR_TABS.some((tab) => tab.to === path)
}
