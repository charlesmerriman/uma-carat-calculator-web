import { useEffect, useState } from "react"
import { useFullMotion } from "../services/motionStore"

/**
 * What the pieces in this folder share. How to add an animation, and the rules
 * each one keeps: docs/ui-conventions.md, "Animation".
 */

/** The curve everything here lands on: quick off the mark, then settling. */
export const EASE_OUT = "cubic-bezier(0.2, 0.8, 0.2, 1)"

/** A browser (or the test DOM) with no way to animate draws the finished page and nothing else. */
export const canPlay = (): boolean => typeof Element.prototype.animate === "function" && !document.hidden

/**
 * Run something in the frame AFTER the one that answers a press, which is the
 * one a player feels: a layer handed to the browser in it makes the answer late.
 * The first frame asked for from a layout effect is still the answer's own.
 * Returns how to call it off.
 */
export function afterAnswer(start: (now: number) => void): () => void {
	let frame = requestAnimationFrame(() => {
		frame = requestAnimationFrame(start)
	})
	return () => cancelAnimationFrame(frame)
}

/** Safari has no idle callback; a moment later does there. */
export const whenIdle = (work: () => void): void => {
	if (typeof requestIdleCallback === "function") requestIdleCallback(work)
	else setTimeout(work, 200)
}

/**
 * Whether any of it is in the window. A box that isn't drawn at all has no width.
 * Ask before writing to the page: the window's size is a read that lays it out again.
 */
export const inWindow = (box: DOMRect): boolean =>
	box.width > 0 && box.bottom > 0 && box.top < window.innerHeight && box.right > 0 && box.left < window.innerWidth

/**
 * What has arrived, by what fetched it. Without this a page opened again starts
 * with nothing, is handed code that is already here, and is drawn a second time
 * inside the very press that opened it.
 */
const arrived = new Map<() => Promise<unknown>, unknown>()

/** Fetch it before what uses it is on the page, for `useFullOnly` to have it from the first draw. */
export async function fetchFull<Module>(load: () => Promise<Module>): Promise<Module> {
	const loaded = await load()
	arrived.set(load, loaded)
	return loaded
}

/**
 * The code of an animation only Full has: null until it is here, and always
 * null under None and Some, which never fetch it. `load` is a module-scope
 * `() => import("…")`. A failed fetch leaves the page as it is without it.
 */
export function useFullOnly<Module>(load: () => Promise<Module>): Module | null {
	const full = useFullMotion()
	const [module, setModule] = useState<Module | null>(() => (arrived.get(load) as Module | undefined) ?? null)
	useEffect(() => {
		if (!full) return
		let wanted = true
		fetchFull(load).then((loaded) => {
			if (wanted) setModule(() => loaded)
		}, () => {})
		return () => {
			wanted = false
		}
	}, [full, load])
	return full ? module : null
}
