interface WatchScrollOptions {
	/** Window events that move things the way a scroll does. */
	alsoOn?: readonly string[]
	/** Measure first in a frame, not at once: for a line that a parent's effect sets, which runs after this one's. */
	waitForFrame?: boolean
}

/**
 * Runs `measure` now and again, at most once a frame, while anything scrolls or
 * the window is resized. Returns the stop, so an effect hands it straight back:
 *
 *     useEffect(() => watchScroll(() => setPast(...)), [])
 *
 * A function and not a hook, so each caller's effect keeps a dependency list
 * the linter can read.
 */
export function watchScroll(measure: () => void, { alsoOn = [], waitForFrame = false }: WatchScrollOptions = {}): () => void {
	let frame = 0
	const run = () => {
		frame = 0
		measure()
	}
	const later = () => {
		if (!frame) frame = requestAnimationFrame(run)
	}
	const moves = ["resize", ...alsoOn]
	// Capture: the desktop shell scrolls an inner box, and a scroll doesn't bubble.
	window.addEventListener("scroll", later, { capture: true, passive: true })
	for (const name of moves) window.addEventListener(name, later)
	if (waitForFrame) later()
	else measure()
	return () => {
		cancelAnimationFrame(frame)
		window.removeEventListener("scroll", later, { capture: true })
		for (const name of moves) window.removeEventListener(name, later)
	}
}
