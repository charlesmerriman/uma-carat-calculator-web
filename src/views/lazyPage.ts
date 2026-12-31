/**
 * A page whose code is a file of its own, fetched when the page is first needed
 * instead of with the rest of the site (notes/code-improvements-plan.md, C7).
 *
 * WHY NOT React.lazy ALONE
 *
 * A prerendered page has to draw the same markup on the browser's first render
 * as the build did, or React throws the page away and draws it again. lazy()
 * always waits a moment the first time, even for code that is already here. This
 * one draws straight away once `load()` has finished, so the build
 * (entry-server.ts) and the first load (main.tsx) call `load()` for the open
 * page, wait, and then render.
 *
 * Rendered before its code is here, it suspends like lazy() does.
 *
 * A FILE THAT DOESN'T ARRIVE throws PageLoadError, which PageErrorBoundary turns
 * into a card in the page's place (main.tsx leaves a built page as it is). It
 * stays failed until something calls `load()` again (pointing at a link does), so
 * a render never retries in a loop.
 *
 * latePiece() is the same for a window over the page, which has nothing to match
 * and must never take the page down: it draws nothing until its code is here, and
 * nothing if it never comes.
 *
 * `file` is the module's path from the repo's root, for the build: the prerender
 * looks its built name up and has the document ask for it at once
 * (scripts/prerender.mjs). A path that isn't a page's file fails the build.
 */
import { createElement, use, useEffect, useState, type ComponentType, type FunctionComponent } from "react"

export class PageLoadError extends Error {
	constructor(cause: unknown) {
		super("A page's code didn't load", { cause })
		this.name = "PageLoadError"
	}
}

/** What use() writes on a promise it has seen settle. Written here first, use() reads it without waiting. */
type ReadPromise = Promise<void> & { status?: "fulfilled" | "rejected"; reason?: unknown }

interface Code<P extends object> {
	/** The component, once it is here. */
	current: ComponentType<P> | null
	/** Fetches it, once; again after a failure. Rejects with a PageLoadError. */
	load: () => Promise<void>
	/** The fetch as it stands, failed or not, without starting another after a failure. */
	pending: () => Promise<void>
}

function codeOf<P extends object>(fetchCode: () => Promise<ComponentType<P>>): Code<P> {
	let loading: ReadPromise | null = null
	let failed = false
	const code: Code<P> = {
		current: null,
		load: () => {
			if (loading === null || failed) {
				failed = false
				const fetching: ReadPromise = fetchCode().then(
					(component) => {
						code.current = component
						fetching.status = "fulfilled"
					},
					(cause: unknown) => {
						failed = true
						fetching.status = "rejected"
						fetching.reason = new PageLoadError(cause)
						throw fetching.reason
					},
				)
				// Whoever waits gets the error; a fetch ahead of time has nobody waiting.
				fetching.catch(() => {})
				loading = fetching
			}
			return loading
		},
		pending: () => loading ?? code.load(),
	}
	return code
}

export interface LazyPage<P extends object = object> extends FunctionComponent<P> {
	load: () => Promise<void>
	file: string
}

export function lazyPage<P extends object = object>(file: string, fetchCode: () => Promise<ComponentType<P>>): LazyPage<P> {
	const code = codeOf(fetchCode)
	function Page(props: P) {
		// Every time, not only while waiting: React warns when a retry skips it.
		use(code.pending())
		return code.current && createElement(code.current, props)
	}
	return Object.assign(Page, { load: code.load, file })
}

export interface LatePiece<P extends object = object> extends FunctionComponent<P & { onLoadError?: () => void }> {
	load: () => Promise<void>
}

export function latePiece<P extends object = object>(fetchCode: () => Promise<ComponentType<P>>): LatePiece<P> {
	const code = codeOf(fetchCode)
	function Piece({ onLoadError, ...props }: P & { onLoadError?: () => void }) {
		const [here, setHere] = useState(code.current !== null)
		useEffect(() => {
			if (here) return
			let left = false
			code.load().then(
				() => {
					if (!left) setHere(true)
				},
				() => {
					if (!left) onLoadError?.()
				},
			)
			return () => {
				left = true
			}
			// Once per mount: a new handler is not a reason to fetch again.
			// eslint-disable-next-line react-hooks/exhaustive-deps
		}, [here])
		return here && code.current ? createElement(code.current, props as unknown as P) : null
	}
	return Object.assign(Piece, { load: code.load })
}
