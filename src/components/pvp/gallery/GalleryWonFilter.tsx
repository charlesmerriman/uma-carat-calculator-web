/**
 * The feed's "Won the Finals" switch: only teams that show a Champions Meeting
 * Finals win. With an uma picked too, only teams where SHE won (backend
 * gallery_filters.py, "WON, WITH AN UMA").
 *
 * A switch in a field's shape rather than a GalleryFilterField: there is
 * nothing to choose, so a dialog would be one press too many. The track is the
 * one CM Runs draws ("Log places"): a white knob on brand, since the grey
 * scale flips on the light themes.
 */

import { Trophy } from "lucide-react"

export function GalleryWonFilter({ won, onFilter, className = "" }: {
	won: boolean
	onFilter: (won: boolean) => void
	/** Where it sits in the toolbar's grid. */
	className?: string
}) {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={won}
			onClick={() => onFilter(!won)}
			// h-9.5 is a field's height with its border: 2.25rem and a pixel each side.
			className={`flex h-9.5 min-w-0 items-center gap-2 rounded-md border border-gray-600 bg-gray-900 pl-1.5 pr-2 text-left text-sm text-gray-100 outline-none transition hover:border-gray-500 focus-visible:border-brand ${className}`}
		>
			<span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded bg-gray-800 ${won ? "text-brand" : "text-gray-400"}`}>
				<Trophy className="h-4 w-4" aria-hidden="true" />
			</span>
			<span className="min-w-0 truncate">Won the Finals</span>
			<span aria-hidden="true" className={`relative ml-auto h-5 w-9 shrink-0 rounded-full border transition ${won ? "border-brand bg-brand" : "border-gray-600 bg-gray-700"}`}>
				<span className={`absolute top-px size-4 rounded-full transition-all ${won ? "left-4.25 bg-white" : "left-px bg-gray-300"}`} />
			</span>
		</button>
	)
}
