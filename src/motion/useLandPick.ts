import { useCallback, useEffect, useLayoutEffect, useRef } from "react"
import { useMotionCode } from "./play"

const loadLandPick = () => import("./landPick")

/**
 * For a picker and the slot it fills (landPick.ts). Call `lift` with the tile as it
 * is pressed, and with where its slot is to be found once the pick is drawn.
 */
export function useLandPick() {
	const motion = useMotionCode(loadLandPick)
	const pending = useRef<(() => void) | null>(null)
	useLayoutEffect(() => {
		const land = pending.current
		pending.current = null
		land?.()
	})
	useEffect(() => () => motion?.landPicks(), [motion])
	return useCallback((tile: HTMLElement, slotOf: () => HTMLElement | null, hostOf?: () => HTMLElement | null): void => {
		const land = motion?.liftPick(tile)
		pending.current = land ? () => land(slotOf(), hostOf?.() ?? undefined) : null
	}, [motion])
}
