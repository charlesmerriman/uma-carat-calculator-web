import { useLayoutEffect, useRef, type RefObject } from "react"
import { useMotionCode } from "../../motion/play"

const loadMakeAce = () => import("../../motion/pvp/makeAce")

/**
 * Unless Animations are on None, Make Ace passes the two runners over each other
 * (motion/pvp/makeAce.ts). Call what this returns with the slot, just before the edit.
 */
export function useMakeAceMotion(lanes: RefObject<HTMLElement | null>): (slot: number) => void {
	const motion = useMotionCode(loadMakeAce)
	const play = useRef<(() => void) | null>(null)
	// The first render after the press is the edit's.
	useLayoutEffect(() => {
		play.current?.()
		play.current = null
	})
	return (slot) => {
		play.current = (lanes.current && motion?.beforeMakeAce(lanes.current, slot)) ?? null
	}
}
