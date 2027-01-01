import { useEffect, useLayoutEffect, useRef, type RefObject } from "react"
import { useMotionCode } from "../../motion/play"
import type { PvpRun } from "../../types/pvpRun"

const loadLogRace = () => import("../../motion/pvp/logRace")

/**
 * Unless Animations are on None, a logged race plays on its ticket and the figures it
 * changes (motion/pvp/logRace.ts), and a finished day pays out. `event` names whose runs these are: another
 * event's are never a change to these. The ref goes on the view's box.
 */
export function useLogRaceMotion(event: string, runs: readonly PvpRun[] | undefined): RefObject<HTMLDivElement | null> {
	const page = useRef<HTMLDivElement>(null)
	const motion = useMotionCode(loadLogRace)
	const last = useRef<{ event: string; runs: readonly PvpRun[] } | null>(null)
	// After every draw: another day's tab puts other figures in the same boxes.
	useLayoutEffect(() => {
		if (!motion || !page.current || !runs) return
		const was = last.current?.event === event ? last.current.runs : runs
		last.current = { event, runs }
		motion.runsDrawn(page.current, was, runs)
	})
	useEffect(() => () => motion?.runsGone(), [motion])
	return page
}
