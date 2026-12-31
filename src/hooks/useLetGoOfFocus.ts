import { useEffect } from "react"

/** What React takes away when an Encyclopedia list or one of its pages is left. */
const GOING = ".enc-listwrap, .enc-page"

const plain = (path: string) => path.replace(/\/+$/, "")
const listOf = (page: string) => page.slice(0, page.lastIndexOf("/"))

/**
 * Opening a page from its list, and going back, with no focus left in what goes.
 *
 * The link that was pressed has the focus. Taking a focused link off the page makes the
 * browser work out every style on it first, and by then React has changed enough of it
 * that this is the whole list, about to be gone: a fifth of a second on a slowed
 * device. Let go of as the browser sets off, while nothing has changed, it costs
 * nothing, and it ends with no focus either way. A keyboard's focus shows, so it stays
 * until the page goes.
 *
 * `navigate` is the browser's own event. One without it works as it always has.
 */
export function useLetGoOfFocus(): void {
	useEffect(() => {
		const { navigation } = window as { navigation?: EventTarget }
		const leaves = (event: Event) => {
			const { navigationType, destination } = event as Event & { navigationType: string; destination: { url: string } }
			if (navigationType !== "push" && navigationType !== "traverse") return
			const { origin, pathname } = new URL(destination.url)
			const [from, to] = [plain(location.pathname), plain(pathname)]
			// Only a list and its own page: from one uma's page to another's the page stays, and so does the focus in it.
			if (origin !== location.origin || (listOf(from) !== to && listOf(to) !== from)) return
			const focused = document.activeElement
			if (focused instanceof HTMLElement && focused.closest(GOING) && !focused.matches(":focus-visible")) focused.blur()
		}
		navigation?.addEventListener("navigate", leaves)
		return () => navigation?.removeEventListener("navigate", leaves)
	}, [])
}
