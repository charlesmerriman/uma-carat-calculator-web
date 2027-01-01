/**
 * The site's pop-up: a box with a name and a Close over a darker page (.popup,
 * pieces.css). It is the browser's own modal <dialog>, opened with showModal().
 *
 * WHY THE NATIVE ELEMENT. showModal() puts the box in the top layer, above
 * every z-index, so nothing clips it and no portal is needed; it makes the
 * rest of the page inert, so Tab stays inside and screen readers see only the
 * dialog; and Escape goes to the TOP dialog alone, so a dialog opened over
 * another closes by itself. A hand-built overlay had to fake each of those,
 * and its document-wide Escape listener closed both at once.
 *
 * Two consequences to keep in mind:
 *   - Toasts render below the top layer, so a dialog shows its own errors
 *     inline. A toast fired as it closes is fine.
 *   - Focus goes back to whatever opened it when it closes.
 *
 * Rendered only on interaction, never at load, so touching `document` here
 * is safe on the prerendered /app/pvp.
 */

import { useLayoutEffect, useRef, type ReactNode } from "react"
import { X } from "lucide-react"
import { growFromPress } from "../../../utils/growFrom"

export function GalleryModal({ title, onClose, wide = false, action, overlay, footer, children }: {
	title: string
	/** Beside Close: a control for the whole window (the simulators' Simple switch). */
	action?: ReactNode
	/**
	 * Drawn over everything under the title bar, scrolled or not, which stays in
	 * reach above it. The dialog is its containing block. It must not take the pointer.
	 */
	overlay?: ReactNode
	/**
	 * Buttons pressed again and again while the content grows (the simulators').
	 * They stay in one place: the window is its full height from the start, the bar
	 * is below the scroller instead of in it, and the scrollbar's room is kept free.
	 */
	footer?: ReactNode
	/** For a list whose rows carry their own buttons. */
	wide?: boolean
	onClose: () => void
	children: ReactNode
}) {
	const dialogRef = useRef<HTMLDialogElement>(null)
	const headingRef = useRef<HTMLHeadingElement>(null)

	// Layout effect so the cleanup runs while the element is still in the
	// document: close() there is what hands the top layer back.
	useLayoutEffect(() => {
		const dialog = dialogRef.current
		if (!dialog) return
		const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
		if (!dialog.open) dialog.showModal()
		growFromPress(dialog, "window")
		return () => {
			if (dialog.open) dialog.close()
			if (opener?.isConnected) opener.focus({ preventScroll: true })
		}
	}, [])
	// Opened, or moved on to its next question (umadump/OverwriteQuestions.tsx).
	useLayoutEffect(() => headingRef.current?.focus(), [title])

	return (
		<dialog
			ref={dialogRef}
			aria-label={title}
			// Escape: the browser's cancel event, sent to the top dialog only.
			// Default prevented so React, not the browser, decides it is closed.
			onCancel={(cancel) => {
				cancel.preventDefault()
				onClose()
			}}
			// Keeps Escape from reaching a panel this dialog was opened over
			// (GalleryPostPanel closes on Escape too). React events bubble
			// through the component tree, not the DOM's.
			onKeyDown={(key) => {
				if (key.key === "Escape") key.stopPropagation()
			}}
			// A press on the backdrop lands on the <dialog> itself, since the
			// box inside fills it. mousedown, so a text selection dragged out
			// of the box does not close it.
			onMouseDown={(mouse) => {
				if (mouse.target === mouse.currentTarget) onClose()
			}}
			className={`m-auto ${footer ? "h-[calc(100dvh-2rem)]" : ""} max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] ${wide ? "max-w-2xl" : "max-w-lg"} popup p-0`}
		>
			<div className={`flex ${footer ? "h-full" : "max-h-[calc(100dvh-2rem)]"} flex-col`}>
				<header className={`popup__head ${overlay ? "relative z-20 bg-gray-800" : ""}`}>
					<h2 ref={headingRef} tabIndex={-1} className="popup__title min-w-0 flex-1 outline-none">
						{title}
					</h2>
					{action}
					<button
						type="button"
						aria-label="Close"
						onClick={onClose}
						className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-gray-400 transition hover:bg-gray-700 hover:text-gray-100"
					>
						<X className="h-5 w-5" />
					</button>
				</header>
				{/* Sideways is hidden with a footer: a card flying in reaches past the edge for a moment, and would bring up a second scrollbar. */}
				<div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 ${footer ? "overflow-x-hidden [scrollbar-gutter:stable]" : ""}`}>{children}</div>
				{footer && <div className="flex min-h-17 shrink-0 gap-2 border-t border-gray-700 px-4 py-3">{footer}</div>}
			</div>
			{overlay}
		</dialog>
	)
}
