import { Flag } from "lucide-react"

/**
 * The flag of an uma marked on Legend Races, where it is only shown: with a
 * number on a line that stands for several umas, alone beside one's name.
 * Draws nothing at 0, so a caller hands it the count and asks nothing itself.
 */
export const MarkFlag = ({ count, showCount = true, size = "md" }: {
	count: number
	showCount?: boolean
	size?: "md" | "xs"
}) =>
	count === 0 ? null : (
		<span className={`inline-flex shrink-0 items-center gap-1 font-semibold text-legend-race ${size === "xs" ? "text-xs" : "text-sm"}`}>
			<Flag className={`fill-current ${size === "xs" ? "h-3 w-3" : "h-3.5 w-3.5"}`} aria-hidden="true" />
			{showCount && <span aria-hidden="true">{count}</span>}
			{/* A comma first: a name reads its parts run together, "races 2" as "races2". */}
			<span className="sr-only">, {showCount && `${count} `}marked</span>
		</span>
	)
