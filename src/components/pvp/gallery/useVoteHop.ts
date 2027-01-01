import { useLayoutEffect, useRef, type RefObject } from "react"
import { useMotionCode } from "../../../motion/play"

const loadVoteHop = () => import("../../../motion/pvp/voteHop")

/** What a vote on a post or a comment does to its arrow and its score (motion/pvp/voteHop.ts). */
export function useVoteHop(score: number): {
	/** The score's element, drawn `data-figure` with `{score}{null}`. */
	scoreRef: RefObject<HTMLSpanElement | null>
	/** With the press. */
	hop: (button: HTMLElement, choice: "up" | "down", takesBack: boolean) => void
} {
	const motion = useMotionCode(loadVoteHop)
	const scoreRef = useRef<HTMLSpanElement>(null)
	useLayoutEffect(() => {
		if (scoreRef.current) motion?.scored(scoreRef.current)
	}, [motion, score])
	return { scoreRef, hop: (...press) => motion?.hop(...press) }
}
