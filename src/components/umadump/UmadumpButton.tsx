/**
 * The one small button a page that reads umadump's files draws (Team Trials'
 * bar, CM Runs beside its save state, the Collection's header), in the save
 * state's look. It opens the
 * umadump panel, where the watch is started, switched and stopped, and says in
 * a word how this page's reader is doing. Not drawn where the watch can't work.
 */

import { FolderSync } from "lucide-react"
import type { ReaderKey } from "../../services/umadumpWatch/reader"
import { closeUmadumpPanel, openUmadumpPanel, useUmadumpPanel } from "../../services/umadumpWatch/panelStore"
import { useWatchSign } from "../../services/umadumpWatch/useWatchSign"
import { SignDot } from "./SignDot"

/** The save state's look, on the bars of Team Trials and CM Runs. The Collection's header passes the shared button instead. */
const QUIET =
	"flex min-h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-edge px-2 text-xs font-medium text-gray-300 hover:border-gray-500 hover:text-gray-100"

export function UmadumpButton({ reader, className = QUIET }: { reader: ReaderKey; className?: string }) {
	const { available, sign } = useWatchSign(reader)
	const { open } = useUmadumpPanel()
	if (!available) return null
	return (
		<button
			type="button"
			aria-expanded={open}
			aria-controls="umadump-panel"
			aria-label={sign ? `Umadump: ${sign.word}` : undefined}
			onClick={(click) => (open ? closeUmadumpPanel() : openUmadumpPanel(click.currentTarget))}
			className={className}
		>
			{sign ? <SignDot needsPlayer={sign.needsPlayer} paused={sign.paused} /> : <FolderSync className="h-4 w-4" aria-hidden="true" />}
			{sign ? sign.word : "Umadump"}
		</button>
	)
}
