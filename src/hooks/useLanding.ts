import { useEffect, useLayoutEffect, useRef, type RefObject } from "react"
import { fetchMotionCode, useMotionCode, whenIdle } from "../motion/play"
import { motionMode } from "../services/motionStore"

const loadLanding = () => import("../motion/landing")

/**
 * WHAT A LINK OPENED. Its green edge draws itself once the page has come to rest
 * on it (motion/landing.ts). `focus` names it in the address: null while there is
 * none, or while it isn't on the page. The edge is the box's own or one within.
 *
 * Only with the code here as the box is first drawn. Later than that, the edge is
 * already showing and stays as it is.
 */
export function useLanding(target: RefObject<HTMLElement | null>, focus: string | number | null): void {
	const landing = useMotionCode(loadLanding)
	const code = useRef(landing)
	useLayoutEffect(() => {
		code.current = landing
	}, [landing])
	useLayoutEffect(() => {
		const box = target.current
		if (focus === null || !box) return
		const edge = box.matches(".outline-brand") ? box : box.querySelector<HTMLElement>(".outline-brand")
		return edge ? code.current?.landOn(edge) : undefined
	}, [target, focus])
}

/**
 * The heading a jump goes to: a ring round its words once the page is there, gone
 * again after a moment. Call it at the press; the page is still on its way while
 * the code is fetched.
 */
export function markLanding(heading: HTMLElement): void {
	if (motionMode() === "none") return
	fetchMotionCode(loadLanding).then((landing) => landing.markHeading(heading), () => {})
}

/** Fetched before the first link is pressed: what one opens is drawn at once. */
export function useLandingAhead(): void {
	useEffect(() => whenIdle(() => {
		if (motionMode() !== "none") fetchMotionCode(loadLanding).catch(() => {})
	}), [])
}
