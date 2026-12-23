/**
 * A player's results on their gallery post (notes/gallery-winner-plan.md). A
 * Finals win: the trophy beside the winner's name and the one line that names
 * the group; the thin edge round her tile is `data-won` in pvp.css, and the
 * other two umas are never dimmed. Win rates: "Won 12 of 20" under each uma.
 * And the button that shows either of them or hides it.
 */

import type { ReactNode } from "react"
import { ChartColumn, Trophy } from "lucide-react"
import { toast } from "sonner"
import { ACTION_BUTTON } from "./galleryStyles"
import { failureText, useShowResults } from "../../../services/galleryQueries"
import { winPlace, winRateText } from "../../../utils/galleryWin"
import type { GalleryWin, GalleryWinRates, ShownResults } from "../../../types/gallery"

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

/** "Won 12 of 20" under an uma, on a card and on the open post; nothing without rates on show. */
export function WinRate({ rates, uma }: { rates: GalleryWinRates | null | undefined; uma: number }) {
	const text = winRateText(rates, uma)
	return text && <span className="whitespace-nowrap text-xs tabular-nums text-gray-300">{text}</span>
}

const RESULT_ICONS = { show_win: Trophy, show_win_rates: ChartColumn }

/**
 * Show one of the player's results on their own post, or take it off; the
 * other stays as it is. A refusal is the server's own sentence. `saving`: a
 * run is still on its way to it.
 */
export function ShowResultButton({ publicId, result, show, saving = false, className = ACTION_BUTTON, onDone, children }: {
	publicId: string
	result: keyof ShownResults
	show: boolean
	saving?: boolean
	className?: string
	onDone?: () => void
	children: ReactNode
}) {
	const showResults = useShowResults()
	const Icon = RESULT_ICONS[result]
	return (
		<button
			type="button"
			disabled={saving || showResults.isPending}
			// The promise, not mutate's callbacks: those are dropped when the button
			// leaves the page, which is what a win now on show does to it in CM Runs.
			onClick={() =>
				void showResults
					.mutateAsync({ publicId, shown: { [result]: show } })
					.then(onDone, (error) => toast.error(failureText(error, "That didn't save. Try again in a moment.")))
			}
			className={className}
		>
			<Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
			{children}
		</button>
	)
}
