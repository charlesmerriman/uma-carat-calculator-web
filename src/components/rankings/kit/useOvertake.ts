import { createContext, useContext, useLayoutEffect, useRef, type RefObject } from "react"
import type { WasAt } from "../../../motion/pvp/overtake"
import { useMotionCode } from "../../../motion/play"
import type { MovementValue } from "./Movement"

const loadOvertake = () => import("../../../motion/pvp/overtake")

/** The page fetches the code before its lists are drawn: a list already read in today's order never goes back. */
export const useOvertakeCode = () => useMotionCode(loadOvertake)
/** Null anywhere but on the Rankings page, so the pinned window's lists stay still. */
export const OvertakeContext = createContext<ReturnType<typeof useOvertakeCode>>(null)

/**
 * Unless Animations are on None, a list opens in the order it had a week ago and its rows
 * overtake into today's (motion/pvp/overtake.ts). `moves` is each row's arrow, in
 * today's order; left out, the list has no older order to open in. What it returns
 * says whether this list is about to.
 */
export function useOvertake(list: RefObject<HTMLElement | null>, name: string, moves: Array<MovementValue | null> | undefined): () => boolean {
	const motion = useContext(OvertakeContext)
	// As text, so the same list drawn again is the same.
	const order = moves?.some((move) => typeof move === "number") ? moves.join() : ""
	const drawn = useRef("")
	useLayoutEffect(() => {
		const opened = `${name}:${order}`
		if (drawn.current === opened) return
		drawn.current = opened
		if (!motion || !order || !list.current) return
		const rows = order.split(",")
		const was = rows.map((move, index): WasAt => {
			const place = move === "new" ? rows.length : index + Number(move)
			return place < rows.length ? place : null
		})
		const land = motion.overtake(list.current, name, was)
		return () => {
			land()
			drawn.current = ""
		}
	}, [list, motion, name, order])
	return () => motion !== null && order !== "" && !motion.hasPlayed(name)
}
