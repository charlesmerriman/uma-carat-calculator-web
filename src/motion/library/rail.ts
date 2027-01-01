import { EASE_OUT, canPlay } from "../play"

/**
 * THE LETTERS DOWN THE SIDE of the Encyclopedia's lists (useRail.ts). The tint behind the
 * one you are at glides there from the one before. On Max they also swell under the
 * pointer (motion/max/railSwell.ts).
 */

const GLIDE_MS = 300

/** The tint under `to` comes from under `from`: it stretches over the way and closes up where it stops. */
export function glideTint(from: HTMLElement, to: HTMLElement): void {
	if (!canPlay()) return
	const way = from.offsetTop - to.offsetTop
	const stretch = 1 + (Math.abs(way) / (to.offsetHeight || 1)) * 0.45
	to.animate(
		[{ transform: `translateY(${way}px)` }, { transform: `translateY(${way / 2}px) scaleY(${stretch})`, offset: 0.4 }, { transform: "none" }],
		{ duration: GLIDE_MS, easing: EASE_OUT, pseudoElement: "::before" }
	)
}
