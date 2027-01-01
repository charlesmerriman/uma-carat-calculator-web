import { useEffect, useLayoutEffect, useRef, type RefObject } from "react"
import { useMaxCode, useMotionCode } from "../play"

const loadRail = () => import("./rail")
const loadSwell = () => import("../max/railSwell")

/** The Encyclopedia's letters (rail.ts, and on Max railSwell.ts). `here` is the one you are at, which the page marks with `aria-current`. */
export function useRail(nav: RefObject<HTMLElement | null>, here: string | null): void {
	const motion = useMotionCode(loadRail)
	const swell = useMaxCode(loadSwell)
	const last = useRef<HTMLElement | null>(null)
	useLayoutEffect(() => {
		const from = last.current
		const to = (last.current = nav.current?.querySelector<HTMLElement>("[aria-current]") ?? null)
		if (motion && from?.isConnected && to && from !== to) motion.glideTint(from, to)
	}, [motion, nav, here])
	useEffect(() => (swell && nav.current ? swell.swellUnderPointer(nav.current) : undefined), [swell, nav])
}
