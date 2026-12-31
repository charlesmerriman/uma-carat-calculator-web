/**
 * Fetches the code of the pages a reader may open next, so opening one shows
 * nothing in between (views/pages.ts says which file each page is).
 *
 * TWO WAYS, for the two kinds of link:
 *   - useLinkedPages: the page behind any link the reader points at, focuses or
 *     touches. One listener on the document, so a new link needs nothing.
 *   - usePagesAhead: the likely ones, one at a time, while the open page sits
 *     idle. Never on a connection with data saving on.
 *
 * A page that fails here is quiet: opening it tries again.
 */
import { useEffect } from "react"
import { pagesAfter, pagesFor } from "../views/pages"

const POINTED = ["pointerover", "pointerdown", "focusin"] as const

export function useLinkedPages(): void {
	useEffect(() => {
		const fetchLinked = (event: Event) => {
			const link = event.target instanceof Element ? event.target.closest("a") : null
			if (!link || link.origin !== window.location.origin) return
			for (const page of pagesFor(link.pathname)) page.load().catch(() => {})
		}
		for (const type of POINTED) document.addEventListener(type, fetchLinked, { passive: true })
		return () => {
			for (const type of POINTED) document.removeEventListener(type, fetchLinked)
		}
	}, [])
}

/** Safari has no requestIdleCallback. */
export function whenIdle(run: () => void): () => void {
	if (typeof requestIdleCallback === "function") {
		const id = requestIdleCallback(run)
		return () => cancelIdleCallback(id)
	}
	const id = setTimeout(run, 200)
	return () => clearTimeout(id)
}

function savesData(): boolean {
	const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } }
	return connection?.saveData === true
}

/** @param ready Whether the open page has what it needs: its own downloads come first. */
export function usePagesAhead(pathname: string, ready: boolean): void {
	useEffect(() => {
		if (!ready || savesData()) return
		let stop = () => {}
		let left = false
		const queue = pagesAfter(pathname)
		const next = () => {
			const page = queue.shift()
			if (!page || left) return
			stop = whenIdle(() => {
				page.load().then(next, next)
			})
		}
		// The page's pictures and fonts first.
		const start = () => next()
		if (document.readyState === "complete") start()
		else window.addEventListener("load", start, { once: true })
		return () => {
			left = true
			stop()
			window.removeEventListener("load", start)
		}
	}, [pathname, ready])
}
