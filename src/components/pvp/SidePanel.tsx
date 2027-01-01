/**
 * The two placements of a panel beside the team builder, shared by Guide
 * picks (left) and Recommended skills (right).
 *
 *   DockedPanel  a column of the My team view's grid, sticky under the
 *                control band, scrolling on its own. Shown only from the
 *                side's breakpoint up, and collapsible.
 *   SideDrawer   below that breakpoint: comes in over the page from the
 *                panel's own edge and goes back out of it, with a backdrop. Escape, the backdrop or
 *                the close button put it away.
 *
 * The breakpoints differ because both columns plus the builder need room:
 * the left column docks from xl (1280px), the right from 2xl (1536px). CSS
 * alone decides, so nothing measures the screen, and a drawer left open
 * when the window widens hides itself where the docked column takes over.
 */

import { useEffect, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { AnimatePresence, motion } from "framer-motion"
import { PanelLeftClose, PanelRightClose, X } from "lucide-react"
import { useNoMotion } from "../../services/motionStore"
import { sideWindow } from "../sideWindow"

export type PanelSide = "left" | "right"

// Literal class strings per side, so Tailwind sees every one of them. Docked
// 1rem under the PvP page's pinned View tabs and no taller than what is left
// of the screen below that; both measured (hooks/usePvpStickyOffsets.ts).
const DOCK_CLASSES: Record<PanelSide, string> = {
	left: "hidden xl:sticky xl:top-[calc(var(--pvp-below-tabs,3.5rem)+1rem)] xl:flex xl:max-h-[calc(var(--pvp-viewport-h,100dvh)-var(--pvp-below-tabs,3.5rem)-2rem)] xl:flex-col",
	right: "hidden 2xl:sticky 2xl:top-[calc(var(--pvp-below-tabs,3.5rem)+1rem)] 2xl:flex 2xl:max-h-[calc(var(--pvp-viewport-h,100dvh)-var(--pvp-below-tabs,3.5rem)-2rem)] 2xl:flex-col",
}
const DRAWER_CLASSES: Record<PanelSide, { root: string; sheet: string }> = {
	left: {
		root: "xl:hidden",
		sheet: "left-0 border-r",
	},
	right: {
		root: "2xl:hidden",
		sheet: "right-0 border-l",
	},
}

const ICON_BUTTON =
	"flex h-8 w-8 items-center justify-center rounded-md text-gray-400 transition hover:bg-gray-700 hover:text-gray-100"

interface PanelChrome {
	side: PanelSide
	title: string
	children: ReactNode
}

/** The docked column. The caller renders it only while it is open. */
export function DockedPanel({ side, title, onCollapse, children }: PanelChrome & { onCollapse: () => void }) {
	const CollapseIcon = side === "left" ? PanelLeftClose : PanelRightClose
	return (
		<aside aria-label={title} className={`card-panel self-start ${DOCK_CLASSES[side]}`}>
			<header className="flex items-center justify-between border-b border-gray-700 py-1.5 pl-3 pr-1.5">
				<h2 className="card-heading">{title}</h2>
				<button type="button" aria-label={`Hide ${title.toLowerCase()}`} title={`Hide ${title.toLowerCase()}`} onClick={onCollapse} className={ICON_BUTTON}>
					<CollapseIcon className="h-4 w-4" />
				</button>
			</header>
			<div className="min-h-0 overflow-y-auto p-3">{children}</div>
		</aside>
	)
}

/** The retracted panel, sliding in from its side. */
export function SideDrawer({ side, title, open, onClose, children }: PanelChrome & { open: boolean; onClose: () => void }) {
	useEffect(() => {
		if (!open) return
		const closeOnEscape = (keydown: KeyboardEvent) => {
			if (keydown.key === "Escape") onClose()
		}
		window.addEventListener("keydown", closeOnEscape)
		return () => window.removeEventListener("keydown", closeOnEscape)
	}, [open, onClose])

	const noMotion = useNoMotion()
	// On the page until it has gone back out of its edge.
	const [isHere, setIsHere] = useState(open)
	if (open && !isHere) setIsHere(true)
	if (!isHere) return null
	const classes = DRAWER_CLASSES[side]
	return createPortal(
		<AnimatePresence onExitComplete={() => setIsHere(false)}>
			{open && (
				<motion.div
					key="drawer"
					className={`fixed inset-0 z-60 ${classes.root}`}
					exit={{ opacity: 0, transition: { duration: noMotion ? 0 : 0.12 } }}
				>
					<div className="popup-backdrop absolute inset-0" onMouseDown={onClose} aria-hidden="true" />
					<motion.section
						{...sideWindow(side, noMotion)}
						role="dialog"
						aria-modal="true"
						aria-label={title}
						className={`absolute inset-y-0 flex w-[min(20rem,88vw)] flex-col border-edge bg-gray-800 shadow-2xl ${classes.sheet}`}
					>
						<header className="flex items-center justify-between border-b border-gray-700 py-1.5 pl-3 pr-1.5">
							<h2 className="card-heading">{title}</h2>
							<button type="button" aria-label={`Close ${title.toLowerCase()}`} onClick={onClose} className={ICON_BUTTON}>
								<X className="h-4 w-4" />
							</button>
						</header>
						<div className="min-h-0 flex-1 overflow-y-auto p-3">{children}</div>
					</motion.section>
				</motion.div>
			)}
		</AnimatePresence>,
		document.body
	)
}
