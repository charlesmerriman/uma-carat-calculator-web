import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { useMotionCode } from "../../motion/play"
import { onPlanSaved } from "../../services/savedSignal"
import { OguriSpinner } from "../OguriSpinner"
import { TickMark } from "../TickMark"
import { NAV_SAVE_BUTTON } from "./navStyles"

const loadTurnOver = () => import("../../motion/savedTick")

/** How long the tick stands. */
export const TICK_STAYS_MS = 850

/**
 * A save on its way, in the bar: Oguri turns until it is done, and a press saves
 * now. When it went well she turns over into a green tick for a moment
 * (motion/savedTick.ts); under None the tick is simply there. One that failed or
 * was called off shows no tick, and the message says what happened.
 */
export function SaveButton({ pending, onSave, className = "" }: { pending: boolean; onSave: () => void; className?: string }) {
	const [isSaved, setIsSaved] = useState(false)
	const coin = useRef<HTMLSpanElement>(null)
	const motion = useMotionCode(loadTurnOver)

	useEffect(() => onPlanSaved(() => setIsSaved(true)), [])
	// A new edit while the tick stands: the next save is waiting, and that is what it says.
	const [wasPending, setWasPending] = useState(pending)
	if (wasPending !== pending) {
		setWasPending(pending)
		if (pending) setIsSaved(false)
	}

	useLayoutEffect(() => {
		if (!isSaved || !coin.current) return
		const gone = () => setIsSaved(false)
		const stop = motion?.turnOver(coin.current, TICK_STAYS_MS, gone)
		if (stop) return stop
		const leaves = setTimeout(gone, TICK_STAYS_MS)
		return () => clearTimeout(leaves)
	}, [isSaved, motion])

	if (!pending && !isSaved) return null
	return (
		<button
			type="button"
			onClick={onSave}
			disabled={isSaved}
			aria-label={isSaved ? "Saved" : "Save now"}
			title={isSaved ? "Saved" : "Click to save now"}
			className={`${NAV_SAVE_BUTTON} ${className}`}
		>
			<span ref={coin} className="saved-coin" data-saved={isSaved ? "" : undefined}>
				<OguriSpinner size="sm" />
				{isSaved && <TickMark className="saved-coin__tick" />}
			</span>
		</button>
	)
}
