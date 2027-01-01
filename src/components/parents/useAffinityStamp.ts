import { useLayoutEffect, useRef, type RefObject } from "react"
import { useMotionCode } from "../../motion/play"

const loadStamp = () => import("../../motion/pvp/affinityStamp")

/** A parent's own record can come in a moment after she is picked, and that change is the pick's too. */
const PICK_MS = 3000

/**
 * The affinity of a pair on the page (motion/pvp/affinityStamp.ts): it plays when one
 * of the two was changed, and never for records still coming in or another uma's pair.
 * `mark` is "" while there is none; `band` orders them.
 */
export function useAffinityStamp(number: RefObject<HTMLElement | null>, markOn: RefObject<HTMLElement | null>, { pair, text, mark, band }: { pair: string; text: string; mark: string; band: number }): void {
	const motion = useMotionCode(loadStamp)
	const last = useRef({ pair, text, mark, band })
	/** The last change of a parent, and the mark there was before it. */
	const pick = useRef({ at: -Infinity, band: 0 })
	useLayoutEffect(() => {
		const was = last.current
		last.current = { pair, text, mark, band }
		const now = performance.now()
		if (was.pair !== pair) pick.current = { at: now, band: was.mark ? was.band : 0 }
		const figure = number.current
		if (!motion || !figure) return
		if (now - pick.current.at > PICK_MS) return motion.shows(figure)
		if (was.text === text && was.mark === mark) return
		const isBetter = mark !== "" && band > pick.current.band
		motion.picked(figure, markOn.current, isBetter ? { was: was.mark, band: was.band } : null)
	}, [motion, number, markOn, pair, text, mark, band])
	useLayoutEffect(() => {
		const figure = number.current
		return () => { if (figure) motion?.shows(figure) }
	}, [motion, number])
}
