/**
 * How Admin mode's editor asks the calculator to fetch its catalogue again
 * after a save (notes/admin-mode-plan.md, Design 6), without being inside the
 * calculator's provider: the editor mounts at the app root, beside every
 * route, while CalculatorProvider wraps /app alone. The provider registers its
 * refresh while it is mounted; outside /app there is nothing to refresh, and
 * the call does nothing.
 */

let current: (() => Promise<void>) | null = null

/** Called by CalculatorProvider; returns the unregister for its effect. */
export function registerCatalogueRefresh(refresh: () => Promise<void>): () => void {
	current = refresh
	return () => {
		if (current === refresh) current = null
	}
}

/** Refresh the calculator's catalogue if a calculator is on the page. */
export function refreshCatalogueIfMounted(): Promise<void> {
	return current ? current().catch(() => {}) : Promise.resolve()
}
