import { useSyncExternalStore } from "react"
import { MotionGlobalConfig } from "framer-motion"

/**
 * How much of the site moves: None, Normal or Max (the menu's Animations row).
 *
 *   none    nothing at all
 *   normal  everything that passed the speed gate (scripts/motion-gate.mjs)
 *   max     that, plus the animations a slow device can feel (src/motion/max/)
 *
 * An external store for the reasons services/themeStore.ts gives (prerendered
 * pages can't read localStorage while rendering), and like the theme it is a
 * setting of the device, guests included. index.html's second script puts the
 * answer on <html data-motion> before first paint; motionStore.test.ts holds
 * the two together.
 *
 * WHO WINS. A pick always does, in both directions: someone whose device asks
 * for less motion and who picks Max gets Max. So nothing on the site may ask
 * the device itself (`prefers-reduced-motion`, framer-motion's
 * useReducedMotion). Everything asks here, and motionSwitch.test.ts fails on
 * anything that doesn't. With no pick, a device that asks for less motion gets
 * None and any other gets DEFAULT_MOTION. A default is never saved, or the
 * next change of it would reach nobody.
 *
 * The modes used to be None, Some and Full. Either old word still in somebody's
 * browser reads as Normal, and stays there until the next pick.
 */

export type MotionMode = "none" | "normal" | "max"

export const MOTION_MODES: MotionMode[] = ["none", "normal", "max"]
export const MOTION_STORAGE_KEY = "uma-planner-motion"
/** What someone who has never picked gets. index.html's script repeats it. */
export const DEFAULT_MOTION: MotionMode = "normal"

const LESS_MOTION = "(prefers-reduced-motion: reduce)"

/** What the words of the three older modes mean now. index.html's script repeats it. */
const OLD_MODES: Record<string, MotionMode> = { some: "normal", full: "normal" }

const isMode = (value: string | null): value is MotionMode => MOTION_MODES.some((mode) => mode === value)

const listeners = new Set<() => void>()
// Cached: the hooks below are read by things a page draws hundreds of (hover
// details), and a storage read per draw adds up. Null means not read yet.
let current: MotionMode | null = null

function pickedMode(): MotionMode | null {
	try {
		const stored = localStorage.getItem(MOTION_STORAGE_KEY)
		return isMode(stored) ? stored : (OLD_MODES[stored ?? ""] ?? null)
	} catch {
		return null
	}
}

const deviceWantsLess = () => typeof window.matchMedia === "function" && window.matchMedia(LESS_MOTION).matches

/** The mode in force now. For handlers and effects; a render uses the hooks. */
export const motionMode = (): MotionMode => (current ??= pickedMode() ?? (deviceWantsLess() ? "none" : DEFAULT_MOTION))

/**
 * Put the mode in force where React doesn't reach: the attribute the stylesheets
 * read, and framer-motion's own switch, which finishes every one of its
 * animations at once (heights, fades and layout too, where `reducedMotion` stops
 * transforms only). main.tsx calls this before the first render: a prerendered
 * page hydrates as DEFAULT_MOTION, and its first animations start before React
 * has read the real mode.
 */
export function applyMotion(): void {
	document.documentElement.setAttribute("data-motion", motionMode())
	MotionGlobalConfig.skipAnimations = motionMode() === "none"
}

function changed(): void {
	applyMotion()
	for (const listener of listeners) listener()
}

export function setMotionMode(mode: MotionMode): void {
	current = mode
	try {
		localStorage.setItem(MOTION_STORAGE_KEY, mode)
	} catch {
		// Storage blocked: the pick lasts this page's life.
	}
	changed()
}

/** The device's setting was changed with the page open. It counts for as long as nobody has picked. */
function onDeviceChange(): void {
	if (pickedMode() !== null) return
	current = null
	changed()
}

function subscribe(listener: () => void): () => void {
	const device = typeof window.matchMedia === "function" ? window.matchMedia(LESS_MOTION) : null
	if (listeners.size === 0) device?.addEventListener?.("change", onDeviceChange)
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
		if (listeners.size === 0) device?.removeEventListener?.("change", onDeviceChange)
	}
}

export const useMotionMode = (): MotionMode => useSyncExternalStore(subscribe, motionMode, () => DEFAULT_MOTION)

/** True under None: change at once, with no movement and no fade. */
export const useNoMotion = (): boolean => useMotionMode() === "none"

/** True under Normal and Max: "may this play" for what is built on src/motion/. */
export const useNormalMotion = (): boolean => !useNoMotion()

/** True under Max alone: the same question for what is in src/motion/max/. */
export const useMaxMotion = (): boolean => useMotionMode() === "max"

/** For scrollIntoView and scrollTo. An explicit "smooth" beats any stylesheet, so each call has to ask. */
export const scrollBehavior = (): ScrollBehavior => (motionMode() === "none" ? "auto" : "smooth")

/**
 * Tests only, before each (test/setup.ts): None, and nothing saved. The test DOM
 * can't draw or measure what Normal's animations ask it to, so a test of one picks its mode.
 */
export function startStill(): void {
	current = "none"
}

/** Tests only: forget the mode, so one test's pick never shows in the next. */
export function forgetMotionMode(): void {
	current = null
}
