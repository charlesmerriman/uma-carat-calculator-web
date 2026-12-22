/**
 * The profile menu's "Umadump" row (notes/umadump-watch-plan.md): the watch's
 * one place that is on every page. Inside /app it opens the panel. The watch
 * doesn't run on the other pages, so there it is a link to the calculator, with
 * the panel open on arrival, and says nothing of how the watch is doing.
 */

import { Link } from "react-router-dom"
import { FolderSync } from "lucide-react"
import { openUmadumpPanel, useUmadumpPanel } from "../../services/umadumpWatch/panelStore"
import { useWatchSign } from "../../services/umadumpWatch/useWatchSign"
import { SignDot } from "./SignDot"

export function UmadumpMenuRow({ className, trigger, onPick }: {
	/** The menu's own row look. */
	className: string
	/** The menu's button: the focus goes back there when the panel closes. */
	trigger: () => HTMLElement | null
	/** Close the menu. */
	onPick: () => void
}) {
	const { available, sign } = useWatchSign()
	const { hosted } = useUmadumpPanel()
	if (!available) return null
	const pick = () => {
		onPick()
		openUmadumpPanel(trigger())
	}
	if (!hosted) {
		return (
			<Link role="menuitem" to="/app" onClick={pick} className={className}>
				<FolderSync className="h-4 w-4" aria-hidden="true" />
				Umadump
			</Link>
		)
	}
	return (
		<button type="button" role="menuitem" onClick={pick} className={className}>
			<FolderSync className="h-4 w-4" aria-hidden="true" />
			<span className="flex-1">Umadump</span>
			{sign && (
				<span className={`flex items-center gap-1.5 text-xs ${sign.needsPlayer ? "font-semibold text-gray-100" : "text-gray-400"}`}>
					<SignDot needsPlayer={sign.needsPlayer} paused={sign.paused} />
					{sign.word}
				</span>
			)}
		</button>
	)
}
