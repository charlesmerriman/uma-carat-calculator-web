import { useEffect, useState } from "react"
import { motionMode, useMaxMotion, useNormalMotion, type MotionMode } from "../services/motionStore"

/**
 * What the pieces in this folder share. How to add an animation, and the rules
 * each one keeps: docs/ui-conventions.md, "Animation".
 */

/** The curve everything here lands on: quick off the mark, then settling. */
export const EASE_OUT = "cubic-bezier(0.2, 0.8, 0.2, 1)"

/** One thing that goes from here to there, or comes in where it belongs. */
export const MOVE_MS = 240
/** Many at once, or two that trade places. */
export const GLIDE_MS = 340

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

/** The frames until a slow computer has the answer on the screen, its own the first. */
const SHOWN = 4

/**
 * Run something once the answer to a press is on the screen, 50 ms after it: for a layer that is
 * dear to make, or many. In the frame right after the answer a slow computer is still putting that
 * one up, and waits for what is made then: 20 to 35 ms, slowed six times. Returns how to call it off.
 */
export function onceShown(start: () => void): () => void {
	let frame = 0
	const wait = (left: number) => {
		frame = requestAnimationFrame(() => (left > 1 ? wait(left - 1) : start()))
	}
	wait(SHOWN)
	return () => cancelAnimationFrame(frame)
}

/** Safari has no idle callback; a moment later does there. Returns how to call it off. */
export const whenIdle = (work: () => void): (() => void) => {
	if (typeof requestIdleCallback === "function") {
		const waiting = requestIdleCallback(work)
		return () => cancelIdleCallback(waiting)
	}
	const waiting = setTimeout(work, 200)
	return () => clearTimeout(waiting)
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

/** Fetch it before what uses it is on the page, for `useMotionCode` to have it from the first draw. */
export async function fetchMotionCode<Module>(load: () => Promise<Module>): Promise<Module> {
	const loaded = await load()
	arrived.set(load, loaded)
	return loaded
}

/**
 * The same code for something there are dozens of on a page, which a hook that
 * draws each of them again when it arrives would be too dear for: what is here
 * by the time of a press, or null (and always null under None).
 */
export const motionCodeNow = <Module>(load: () => Promise<Module>): Module | null =>
	motionMode() === "none" ? null : ((arrived.get(load) as Module | undefined) ?? null)

function useCodeWhile<Module>(plays: boolean, asked: (mode: MotionMode) => boolean, load: () => Promise<Module>): Module | null {
	const [module, setModule] = useState<Module | null>(() => (arrived.get(load) as Module | undefined) ?? null)
	useEffect(() => {
		// Asked again here: a prerendered page's first draw is the default mode's, and None fetches nothing.
		if (!plays || !asked(motionMode())) return
		let wanted = true
		fetchMotionCode(load).then((loaded) => {
			if (wanted) setModule(() => loaded)
		}, () => {})
		return () => {
			wanted = false
		}
	}, [plays, asked, load])
	return plays ? module : null
}

const isNormal = (mode: MotionMode) => mode !== "none"
const isMax = (mode: MotionMode) => mode === "max"

/**
 * The code of an animation: null until it is here, and always null under None,
 * which never fetches it. `load` is a module-scope `() => import("…")`. A failed
 * fetch leaves the page as it is without it.
 */
export const useMotionCode = <Module>(load: () => Promise<Module>): Module | null => useCodeWhile(useNormalMotion(), isNormal, load)

/** The same for an animation of src/motion/max/: under Normal too it is null and never fetched. */
export const useMaxCode = <Module>(load: () => Promise<Module>): Module | null => useCodeWhile(useMaxMotion(), isMax, load)
