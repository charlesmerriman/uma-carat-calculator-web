/**
 * A WINDOW AT THE SIDE OF THE SCREEN (the team window, umadump, the pinned
 * Rankings, the builder's drawers, a guide's help): it comes 24 px from its own
 * edge, clear long before it is there (the page is read through it until then),
 * and goes back out of it in half the time. A window in the
 * middle grows from its button instead, and is gone at once (utils/growFrom.ts):
 * this one is a big piece of the screen and would blink away.
 *
 * Spread over a `motion` element inside an `AnimatePresence`. Under None it is
 * simply there and gone.
 */
export function sideWindow(edge: "left" | "right", noMotion: boolean) {
	if (noMotion) return { initial: false as const, exit: { opacity: 0, transition: { duration: 0 } } }
	const away = { opacity: 0, x: edge === "left" ? -24 : 24 }
	return {
		initial: away,
		animate: { opacity: 1, x: 0, transition: { duration: 0.24, ease: [0.2, 0.8, 0.2, 1] as const, opacity: { duration: 0.08 } } },
		exit: { ...away, transition: { duration: 0.12, ease: [0.4, 0, 1, 1] as const } },
	}
}
