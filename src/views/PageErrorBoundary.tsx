import { Component, type ReactNode } from "react"
import { useLocation } from "react-router-dom"
import { reloadFreshPage } from "../services/reloadPage"
import { PageLoadError } from "./lazyPage"

interface Props {
	pathname: string
	children: ReactNode
}

/**
 * Says so when one page's code doesn't arrive: a dropped connection, or a tab
 * older than the files the site keeps (scripts/carry-assets.mjs). The shell's own
 * (ApplicationViews) leaves the bar, the footer and the other pages up; App.tsx's
 * covers the pages outside /app. Opening another page clears it. A built page that
 * is still on screen isn't replaced by this: main.tsx leaves it to be read.
 *
 * Reload and not "try again": some browsers remember a file that failed and never
 * ask for it a second time. It is the reader's press, because what they staged on
 * the planner lives only in this tab.
 *
 * Any other error goes on up to the site's ErrorBoundary, as it always has.
 */
class Boundary extends Component<Props, { error: Error | null }> {
	state = { error: null as Error | null }

	static getDerivedStateFromError(error: Error) {
		return { error }
	}

	componentDidUpdate(previous: Props) {
		if (this.state.error && previous.pathname !== this.props.pathname) this.setState({ error: null })
	}

	render() {
		const { error } = this.state
		if (error === null) return this.props.children
		if (!(error instanceof PageLoadError)) throw error
		return (
			<div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center text-gray-100">
				<h1 className="card-heading text-2xl">This page didn't load</h1>
				<p className="text-gray-400">Check your connection, then reload.</p>
				<button type="button" className="btn btn-main" onClick={() => void reloadFreshPage()}>
					Reload page
				</button>
			</div>
		)
	}
}

export function PageErrorBoundary({ children }: { children: ReactNode }) {
	const { pathname } = useLocation()
	return <Boundary pathname={pathname}>{children}</Boundary>
}
