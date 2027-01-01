import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, type RefObject } from "react"
import { useMotionCode } from "../../motion/play"
import type { PvpRun } from "../../types/pvpRun"

/** A tap's change is on the page well within this. */
const TAP_MS = 500

const loadLogRace = () => import("../../motion/pvp/logRace")

/**
 * Unless Animations are on None, a logged race plays on its ticket and the figures it
 * changes (motion/pvp/logRace.ts), and a finished day pays out. `event` names whose runs these are: another
 * event's are never a change to these. `page` goes on the view's box. `tapped`, when the
 * player logs something: a race without it came in by itself, and turns its square over. One that
 * comes in while the tab is hidden does that when the player is back.
 */
export function useLogRaceMotion(event: string, runs: readonly PvpRun[] | undefined): { page: RefObject<HTMLDivElement | null>; tapped: () => void } {
	const page = useRef<HTMLDivElement>(null)
	const motion = useMotionCode(loadLogRace)
	const last = useRef<{ event: string; runs: readonly PvpRun[] } | null>(null)
	const tappedAt = useRef(-Infinity)
	const drawn = useEffectEvent(() => {
		if (!motion || !page.current || !runs || document.hidden) return
		const was = last.current?.event === event ? last.current.runs : runs
		last.current = { event, runs }
		motion.runsDrawn(page.current, was, runs, performance.now() - tappedAt.current < TAP_MS)
	})
	// After every draw: another day's tab puts other figures in the same boxes.
	useLayoutEffect(() => drawn())
	useEffect(() => {
		const back = () => drawn()
		document.addEventListener("visibilitychange", back)
		return () => document.removeEventListener("visibilitychange", back)
	}, [])
	useEffect(() => () => motion?.runsGone(), [motion])
	const tapped = useCallback(() => { tappedAt.current = performance.now() }, [])
	return { page, tapped }
}
