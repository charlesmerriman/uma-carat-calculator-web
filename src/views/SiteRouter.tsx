/**
 * React Router's BrowserRouter, which also says when a page is on its way
 * (services/pageWait.ts).
 *
 * WHY NOT BrowserRouter ITSELF
 *
 * A press moves the address at once, but the page follows in a transition: React
 * keeps the old one up until the new one can be drawn, which on a slow phone takes
 * seconds. BrowserRouter starts that transition inside itself and tells nobody, and
 * useLocation() answers with the OLD page until it is over. So this is the same
 * router, line for line, plus the comparison: the browser's address against the
 * page that is up. While the two differ, somebody is waiting.
 *
 * The wait ends in a layout effect, so in the same frame that brings the new page.
 * Comparing, and not counting presses, also comes out right for a second press
 * halfway, a press back to where one is, a redirect, and a page whose code never
 * arrives (its error card is a page like any other).
 *
 * Only the path counts. A filter or a tab kept in the address (?view=) is the same page.
 */
import { startTransition, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { Router, UNSAFE_createBrowserHistory as createBrowserHistory } from "react-router-dom"
import { setPageWait } from "../services/pageWait"

export function SiteRouter({ children }: { children: ReactNode }) {
	// v5Compat is what makes it tell its listener about a press, not only about Back.
	const [history] = useState(() => createBrowserHistory({ v5Compat: true }))
	const [shown, setShown] = useState({ action: history.action, location: history.location })
	const pathUp = useRef(shown.location.pathname)

	useLayoutEffect(() => history.listen(({ action, location }) => {
		setPageWait(location.pathname !== pathUp.current)
		startTransition(() => setShown({ action, location }))
	}), [history])

	useLayoutEffect(() => {
		pathUp.current = shown.location.pathname
		// The address again, not simply "over": another press may have moved it on meanwhile.
		setPageWait(history.location.pathname !== pathUp.current)
	}, [history, shown])

	return (
		<Router location={shown.location} navigationType={shown.action} navigator={history}>
			{children}
		</Router>
	)
}
