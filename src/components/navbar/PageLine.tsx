import { useLayoutEffect, useRef } from "react"
import { watchPageWait } from "../../services/pageWait"

/** How long a page may take before it needs a sign. Most are there well before. */
export const PAGE_LINE_AFTER_MS = 500

/**
 * The thin line under the bar while a pressed page is still on its way (index.css,
 * "LOADING"), and never beside a page's loader. It lies over the page, so nothing makes
 * room for it.
 *
 * It is in the page all along, see-through, and shown by hand rather than by a state.
 * On a second visit the code is here and the wait is React drawing the new page in
 * the background: a state set halfway would make it throw that away and start over.
 * See-through and not `hidden`, because then showing it lays nothing out and paints
 * nothing: the sign that a page is coming must not hold the page up.
 */
export const PageLine = () => {
	const line = useRef<HTMLDivElement>(null)
	useLayoutEffect(() => {
		const element = line.current
		if (!element) return
		let timer: ReturnType<typeof setTimeout> | undefined
		let isDue = false
		let isCovered = false
		const draw = () => {
			if (isDue && !isCovered) element.removeAttribute("aria-hidden")
			else if (!element.hasAttribute("aria-hidden")) element.setAttribute("aria-hidden", "true")
		}
		const stop = watchPageWait(({ isWaiting, hasLoader }) => {
			isCovered = hasLoader
			if (!isWaiting) {
				clearTimeout(timer)
				timer = undefined
				isDue = false
			} else {
				// From the first press on, whatever else changes meanwhile.
				timer ??= setTimeout(() => {
					isDue = true
					draw()
				}, PAGE_LINE_AFTER_MS)
			}
			draw()
		})
		return () => {
			stop()
			clearTimeout(timer)
		}
	}, [])
	return (
		<div ref={line} role="status" aria-hidden="true" className="page-line">
			<span className="sr-only">Loading the page</span>
		</div>
	)
}
