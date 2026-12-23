/**
 * A Finals win on a gallery post (notes/gallery-winner-plan.md): the trophy
 * beside the winner's name, the one line that names the group, and the button
 * that shows the win or hides it. The thin edge round her tile is
 * `data-won` in pvp.css. The other two umas are never dimmed.
 */

import type { ReactNode } from "react"
import { Trophy } from "lucide-react"
import { toast } from "sonner"
import { ACTION_BUTTON } from "./galleryStyles"
import { failureText, useShowWin } from "../../../services/galleryQueries"
import { winPlace } from "../../../utils/galleryWin"
import type { GalleryWin } from "../../../types/gallery"

/**
 * Beside the name of the uma who won. Named for a screen reader: the edge round
 * her says nothing to one. `inline` puts it in the name's own text, so a name
 * on two lines stays centred.
 */
export function WinnerTrophy({ inline = false }: { inline?: boolean }) {
	return <Trophy role="img" aria-label="Won the Finals" className={`h-3.5 w-3.5 shrink-0 text-brand ${inline ? "mr-1 inline align-[-0.15em]" : ""}`} />
}

/** "Won Group A" on a card and on the open post; nothing without a win. */
export function WinLine({ win }: { win: GalleryWin | null | undefined }) {
	if (!win) return null
	return <p className="text-sm font-semibold text-brand">Won {winPlace(win.group)}</p>
}

/**
 * Show the player's Finals win on their own post, or take it off. A refusal is
 * the server's own sentence. `saving`: the Finals are still on their way to it.
 */
export function WinButton({ publicId, show, saving = false, className = ACTION_BUTTON, onDone, children }: {
	publicId: string
	show: boolean
	saving?: boolean
	className?: string
	onDone?: () => void
	children: ReactNode
}) {
	const showWin = useShowWin()
	return (
		<button
			type="button"
			disabled={saving || showWin.isPending}
			// The promise, not mutate's callbacks: those are dropped when the button
			// leaves the page, which is what a win now on show does to it in CM Runs.
			onClick={() =>
				void showWin
					.mutateAsync({ publicId, show })
					.then(onDone, (error) => toast.error(failureText(error, "That didn't save. Try again in a moment.")))
			}
			className={className}
		>
			<Trophy className="h-4 w-4 shrink-0" aria-hidden="true" />
			{children}
		</button>
	)
}
