/**
 * A help button and the small window it opens, with the "you type / it shows"
 * rows such a window is made of.
 *
 * WHY A FLOATING WINDOW, NOT A DIALOG
 * A writer reads it while typing, so it is non-modal: the editor behind it
 * stays live, and it stays open until closed (the button again, its X, or
 * Escape). It floats in a corner and never pushes the page (the owner's rule
 * for side panels), portalled to <body> so the editor strip's sticky stacking
 * context cannot put it under the navbar. It renders only after a click, so
 * nothing here runs during a build (the PvP page is behind the /app gate).
 */

import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { AnimatePresence, motion } from "framer-motion"
import { CircleHelp, X } from "lucide-react"
import { useNoMotion } from "../../../services/motionStore"
import { sideWindow } from "../../sideWindow"
import { ICON_BUTTON } from "./editorStyles"

/** One "You type" / "It shows" pair. */
export function Example({ typed, children }: { typed: string; children: ReactNode }) {
	return (
		<div className="grid grid-cols-1 items-center gap-1.5 border-t border-gray-700/70 py-2 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-3">
			<code className="break-words rounded bg-gray-950/60 px-2 py-1 font-mono text-xs text-gray-200">{typed}</code>
			<div className="min-w-0 text-sm text-gray-300">{children}</div>
		</div>
	)
}

export function HelpWindow({ className, label, iconOnly = false, side = "right", children }: {
	/** The button's look. */
	className: string
	/** The button's words, and the window's title. */
	label: string
	/** Draw the button as its icon alone, in a row of tools. */
	iconOnly?: boolean
	/** The corner it floats in on a wide screen: the one the text box isn't in. */
	side?: "left" | "right"
	children: ReactNode
}) {
	const [open, setOpen] = useState(false)
	// On the page until it has gone back out of its edge.
	const [isHere, setIsHere] = useState(false)
	if (open && !isHere) setIsHere(true)
	const noMotion = useNoMotion()
	const button = useRef<HTMLButtonElement>(null)
	const close = useRef<HTMLButtonElement>(null)
	const titleId = useId()

	useEffect(() => {
		if (!open) return
		close.current?.focus()
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return
			setOpen(false)
			button.current?.focus()
		}
		window.addEventListener("keydown", onKey)
		return () => window.removeEventListener("keydown", onKey)
	}, [open])

	return (
		<>
			<button ref={button} type="button" className={className} aria-expanded={open} {...(iconOnly && { "aria-label": label, title: label })} onClick={() => setOpen((was) => !was)}>
				<CircleHelp className="h-4 w-4" aria-hidden="true" />
				{!iconOnly && label}
			</button>
			{isHere &&
				createPortal(
					<AnimatePresence onExitComplete={() => setIsHere(false)}>
						{open && (
							<motion.div
								{...sideWindow(side, noMotion)}
								role="dialog"
								aria-modal="false"
								aria-labelledby={titleId}
								// Above the ad bar, which lies over everything at the foot of the screen (as BackToTop is).
								className={`fixed inset-x-2 bottom-28 z-40 flex max-h-[min(44rem,calc(100dvh-14rem))] [.ad-free-member_&]:bottom-2 sm:[.ad-free-member_&]:bottom-4 popup flex-col bg-gray-900 sm:inset-x-auto sm:w-[34rem] ${side === "left" ? "sm:left-4" : "sm:right-4"}`}
							>
								<div className="popup__head">
									<h2 id={titleId} className="popup__title">
										{label}
									</h2>
									<button
										ref={close}
										type="button"
										className={`${ICON_BUTTON} ml-auto`}
										aria-label={`Close ${label.toLowerCase()}`}
										onClick={() => {
											setOpen(false)
											button.current?.focus()
										}}
									>
										<X className="h-4 w-4" />
									</button>
								</div>
								<div className="overflow-y-auto px-4 py-3">
									{children}
								</div>
							</motion.div>
						)}
					</AnimatePresence>,
					document.body
				)}
		</>
	)
}
