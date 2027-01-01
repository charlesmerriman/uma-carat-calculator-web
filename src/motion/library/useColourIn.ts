import { useLayoutEffect, useRef, type RefObject } from "react"
import { useMotionCode } from "../play"
import type { createColouring } from "./colourIn"

const loadColourIn = () => import("./colourIn")

/**
 * What a player gets turns from grey to colour in the Collection's
 * grid. No tile knows of it: they are found by `data-tile`, their id.
 *
 * `isImporting` while the import panel is open over the grid.
 */
export function useColourIn(list: RefObject<HTMLElement | null>, owned: ReadonlyMap<number, { source: string }>, isImporting: boolean): void {
	const motion = useMotionCode(loadColourIn)
	const colouring = useRef<ReturnType<typeof createColouring> | null>(null)
	useLayoutEffect(() => {
		if (!motion || !list.current) return
		const made = (colouring.current = motion.createColouring(list.current))
		return () => {
			made.stop()
			colouring.current = null
		}
	}, [motion, list])
	useLayoutEffect(() => colouring.current?.follow(owned, isImporting), [motion, owned, isImporting])
}
