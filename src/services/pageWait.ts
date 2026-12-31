/**
 * Does the reader need a sign that a page is coming? While the page they asked for
 * isn't on screen in any state (itself, its loader, its error), and no page's loader
 * is up either: the page being left may still have one. views/SiteRouter.tsx says the
 * first, components/OguriLoading.tsx the second, and navbar/PageLine.tsx shows the sign.
 *
 * Told and not rendered, on purpose. As a React state it was one more render in every
 * press; and "no loader anywhere" as a `:has()` in the stylesheet had the browser look
 * through the whole page for one at every change, which made each press on a computer
 * 5 to 9 ms slower, slow page or not (measured 2026-12-31).
 */
export interface PageWait {
	/** A page was asked for and isn't up yet. */
	isWaiting: boolean
	/** A page's loader is up, or hopping off. */
	hasLoader: boolean
}
type Watcher = (wait: PageWait) => void

let isWaiting = false
let loaders = 0
const watchers = new Set<Watcher>()

const now = (): PageWait => ({ isWaiting, hasLoader: loaders > 0 })
const tell = () => {
	for (const watch of watchers) watch(now())
}

export function setPageWait(next: boolean): void {
	if (next === isWaiting) return
	isWaiting = next
	tell()
}

/** A page's loader has come up. Gives back what to call when it is gone. */
export function pageLoaderUp(): () => void {
	loaders++
	tell()
	return () => {
		loaders--
		tell()
	}
}

/** Tells `watch` how it is now and at every change. Gives back the way to stop. */
export function watchPageWait(watch: Watcher): () => void {
	watchers.add(watch)
	watch(now())
	return () => {
		watchers.delete(watch)
	}
}
