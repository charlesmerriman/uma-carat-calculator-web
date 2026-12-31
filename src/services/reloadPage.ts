/**
 * A full page load, as a function of its own.
 *
 * Only so a test can replace it: jsdom's `window.location.reload` is neither
 * implemented nor replaceable, and CalculatorProvider reloads when the sign-in
 * state changes underneath a tab (see `loadedAsRef` there).
 */
export function reloadPage(): void {
	window.location.reload()
}

/** How long the fetches below may hold the reload up, in ms. */
const REFETCH_LIMIT = 3000

/**
 * Loads the open page again when some of its code never came
 * (views/PageErrorBoundary.tsx). A plain reload isn't enough, twice over:
 *
 *   - Safari's engine remembers a file that failed, for as long as the tab lives,
 *     and a reload doesn't ask for it again. Fetching the files past the cache
 *     first does (checked in WebKit, 2026-12-31).
 *   - The host's edge can hold a page for a day, so a reload may bring back the
 *     same old page. A throwaway query always gets the current one; index.html's
 *     script takes it off the address again, and knows by it not to reload once more.
 */
export async function reloadFreshPage(): Promise<void> {
	const files = [...document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"]')]
	await Promise.race([
		Promise.allSettled(files.map((file) => fetch(file.href, { cache: "reload" }))),
		new Promise((resolve) => setTimeout(resolve, REFETCH_LIMIT)),
	])
	const { origin, pathname, search, hash } = window.location
	window.location.replace(`${origin}${pathname}${search ? `${search}&` : "?"}_fresh=${Date.now().toString(36)}${hash}`)
}
