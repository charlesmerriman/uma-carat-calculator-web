import { useCallback, useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from "react"
import { flushSync } from "react-dom"
import { motionCodeNow } from "../motion/play"
import { askForFold, loadFold } from "./foldCode"

/**
 * The part a small arrow opens, on every page that has one. It is on the page
 * in one step and what moves is laid over it (motion/fold.ts): what is below
 * slides down while the part clears, and back in half the time. On Max it is
 * uncovered from under its head.
 * Under None, and until that code is here, it is simply there or gone.
 *
 *   <button aria-expanded={open} …>Comments <ChevronDown className="fold-arrow …" /></button>
 *   <Fold isOpen={open} className="mt-3">…</Fold>
 *
 * `.fold-arrow` (pieces.css) turns the arrow in the same time. What is opened on
 * the page's first draw doesn't play: only a change of `isOpen` does.
 */

interface FoldProps extends Omit<HTMLAttributes<HTMLElement>, "children"> {
	isOpen: boolean
	/** A function for what is dear to put together: it isn't called while this is shut. */
	children: ReactNode | (() => ReactNode)
	as?: "div" | "ul"
	/** Shut, it stays on the page with no height, for a form that is dear to draw again. */
	isKept?: boolean
}

export function Fold({ isOpen, children, as: Tag = "div", isKept = false, className = "", ...rest }: FoldProps) {
	const body = useRef<HTMLElement | null>(null)
	/** The last one there was, which what it moves goes by. */
	const last = useRef<HTMLElement | null>(null)
	const stop = useRef<((element: HTMLElement) => void) | null>(null)
	const setBody = useCallback((element: HTMLElement | null) => {
		body.current = element
	}, [])
	// Gone from the page halfway: nothing it moved may stay moved.
	useLayoutEffect(() => () => { if (last.current) stop.current?.(last.current) }, [])
	const [wasOpen, setWasOpen] = useState(isOpen)
	// Shut, but still on its way out.
	const [isLeaving, setLeaving] = useState(false)
	if (wasOpen !== isOpen) {
		setWasOpen(isOpen)
		setLeaving(!isOpen && motionCodeNow(loadFold) !== null)
	}

	useEffect(askForFold, [isOpen])

	const shown = useRef(isOpen)
	const slideUp = useRef<(() => void) | null>(null)
	useLayoutEffect(() => {
		if (shown.current === isOpen) return
		shown.current = isOpen
		const code = motionCodeNow(loadFold)
		slideUp.current = null
		if (!code || !body.current) return setLeaving(false)
		stop.current = code.stopFold
		if (isOpen) code.openFold(body.current, last.current ?? undefined)
		else {
			// Gone in the same frame as its last one, or the page would be seen open again.
			slideUp.current = code.shutFold(body.current, () => flushSync(() => setLeaving(false)))
			if (slideUp.current) setLeaving(false)
		}
		last.current = body.current
	}, [isOpen])
	// Drawn again without the body, still before the browser paints.
	useLayoutEffect(() => {
		if (isLeaving) return
		slideUp.current?.()
		slideUp.current = null
	}, [isLeaving])
	const isHere = isOpen || isLeaving
	if (!isHere && !isKept) return null
	return (
		<Tag ref={setBody} className={isHere ? className : `${className} fold-shut`} {...(!isHere && { "aria-hidden": true })} {...rest}>
			{typeof children === "function" ? children() : children}
		</Tag>
	)
}
